/** How every request to the server is sent: tokens, refreshing them, and errors. */

import type { ApiError, ApiResponse } from '../../types/api';
import { API_BASE_URL } from '../env';
import { endSession, getAccessToken, getRefreshToken, getUser, setTokens } from '../session';

export class ApiClientError extends Error {
  constructor(
    message: string,
    /** 0 when the server never answered. */
    public statusCode: number,
    /** The form field at fault, when the server names one. */
    public field?: string
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

/** What to tell the person: the server's own words when it had any. */
export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiClientError && err.message ? err.message : fallback;
}

export const hasStatus = (err: unknown, status: number): boolean =>
  err instanceof ApiClientError && err.statusCode === status;

const signedOut = () => new ApiClientError('You were signed out. Sign in and try again.', 401);

async function errorFrom(response: Response): Promise<ApiClientError> {
  // A proxy in front of the server may answer with a web page
  const body = (await response.json().catch(() => null)) as Partial<ApiError> | null;
  const message = body?.error?.message ?? `The server had a problem (${response.status}). Please try again.`;
  return new ApiClientError(message, response.status, body?.error?.field);
}

async function send(path: string, init: RequestInit, accessToken?: string | null): Promise<Response> {
  const headers = new Headers(init.headers);
  if (typeof init.body === 'string') headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiClientError('Can’t reach the server. Check your connection and try again.', 0);
  }
  if (!response.ok) throw await errorFrom(response);
  return response;
}

async function readJson<T>(response: Response): Promise<ApiResponse<T>> {
  if (response.status === 204) return { data: undefined as T };
  try {
    return await response.json();
  } catch {
    throw new ApiClientError('The server sent something unexpected. Please try again.', response.status);
  }
}

// ---------------------------------------------------------------- Refreshing

let refreshing: Promise<string> | null = null;

/** A new access token to use after `rejected`. Requests that fail together share one refresh. */
function refreshAccessToken(rejected: string): Promise<string> {
  refreshing ??= inOneTabAtATime(() => exchangeRefreshToken(rejected)).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** Each refresh token works once, so two tabs must not send the same one. */
async function inOneTabAtATime<T>(task: () => Promise<T>): Promise<T> {
  // Browsers only offer locks over HTTPS or on localhost
  return navigator.locks ? navigator.locks.request('trajectory-refresh', task) : task();
}

async function exchangeRefreshToken(rejected: string): Promise<string> {
  const current = getAccessToken();
  if (current && current !== rejected) return current;

  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    await endSession();
    throw signedOut();
  }
  try {
    const { data } = await requestPublic<{ accessToken: string; refreshToken: string }>(
      '/api/auth/refresh',
      json('POST', { refreshToken })
    );
    // Someone signed out or in while we waited
    if (getRefreshToken() !== refreshToken) throw signedOut();
    setTokens(data.accessToken, data.refreshToken);
    return data.accessToken;
  } catch (err) {
    if (!hasStatus(err, 401)) throw err;
    // Without locks, another tab may have used this refresh token first
    const newer = getAccessToken();
    if (newer && getRefreshToken() !== refreshToken) return newer;
    await endSession();
    throw err;
  }
}

/**
 * Sends a request as the signed-in user. Pass `init` as a function when it holds
 * the refresh token, which changes if the first try has to refresh.
 */
async function sendSignedIn(path: string, init: RequestInit | (() => RequestInit) = {}): Promise<Response> {
  const build = typeof init === 'function' ? init : () => init;
  const accessToken = getAccessToken();
  const userId = getUser()?.id;
  try {
    return await send(path, build(), accessToken);
  } catch (err) {
    if (!accessToken || !hasStatus(err, 401)) throw err;
    const newToken = await refreshAccessToken(accessToken);
    // The new token may belong to someone who signed in from another tab
    if (getUser()?.id !== userId) throw signedOut();
    return send(path, build(), newToken);
  }
}

// ---------------------------------------------------------------- For the API modules

export async function request<T>(path: string, init?: RequestInit | (() => RequestInit)): Promise<ApiResponse<T>> {
  return readJson<T>(await sendSignedIn(path, init));
}

/** For signing in and signing up, before there is a session. */
export async function requestPublic<T>(path: string, init: RequestInit = {}): Promise<ApiResponse<T>> {
  return readJson<T>(await send(path, init));
}

/** For photos and files. Keeps them out of the browser's own cache, which signing out can't clear. */
export async function requestFile(path: string): Promise<{ blob: Blob; headers: Headers }> {
  const response = await sendSignedIn(path, { cache: 'no-store' });
  return { blob: await response.blob(), headers: response.headers };
}

export function json(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', body: unknown): RequestInit {
  return { method, body: JSON.stringify(body) };
}

export function upload<T>(path: string, fields: Record<string, string | File>): Promise<ApiResponse<T>> {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  return request<T>(path, { method: 'POST', body });
}

type QueryValue = string | number | boolean | undefined;

/** "?a=1&b=2", leaving out what is undefined. A list repeats its name. */
export function queryString(params: Record<string, QueryValue | QueryValue[]>): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    for (const one of [value].flat()) if (one !== undefined) search.append(name, String(one));
  }
  const text = search.toString();
  return text && `?${text}`;
}
