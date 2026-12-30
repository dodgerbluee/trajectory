/** Who is signed in on this device. Kept in localStorage, so every tab shares it. */

import type { User } from '../types/api';
import { API_CACHE, IMAGE_CACHE } from './cache-names';
import { releaseObjectUrls } from './object-urls';

const ACCESS_TOKEN = 'trajectory_access_token';
const REFRESH_TOKEN = 'trajectory_refresh_token';
const USER = 'trajectory_user';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export const getAccessToken = () => localStorage.getItem(ACCESS_TOKEN);
export const getRefreshToken = () => localStorage.getItem(REFRESH_TOKEN);

export function setTokens(accessToken: string, refreshToken: string): void {
  localStorage.setItem(ACCESS_TOKEN, accessToken);
  localStorage.setItem(REFRESH_TOKEN, refreshToken);
}

let parsed: { raw: string | null; user: User | null } = { raw: null, user: null };

/** The same object until the stored user changes, as useSyncExternalStore needs. */
export function getUser(): User | null {
  const raw = getAccessToken() && localStorage.getItem(USER);
  if (raw !== parsed.raw) {
    try {
      parsed = { raw, user: raw ? JSON.parse(raw) : null };
    } catch {
      parsed = { raw, user: null };
    }
  }
  return parsed.user;
}

/** Does nothing once signed out, so a late answer can't bring the user back. */
export function updateUser(user: User): void {
  if (!getAccessToken()) return;
  localStorage.setItem(USER, JSON.stringify(user));
  notify();
}

export async function startSession(user: User, accessToken: string, refreshToken: string): Promise<void> {
  await forgetRecords();
  setTokens(accessToken, refreshToken);
  updateUser(user);
}

export async function endSession(): Promise<void> {
  for (const key of [ACCESS_TOKEN, REFRESH_TOKEN, USER]) localStorage.removeItem(key);
  notify();
  await forgetRecords();
}

/** Runs `listener` when someone signs in or out, here or in another tab, or their details change. */
export function onSessionChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

window.addEventListener('storage', (e) => {
  // The key is null when all of localStorage was cleared
  if (e.key !== null && e.key !== USER) return;
  if (!getUser()) releaseObjectUrls();
  notify();
});

// A request still running when someone signed out may have been cached after the clean-up
if (!getAccessToken()) void forgetRecords();

/** Removes every copy of the family's records from this device. */
async function forgetRecords(): Promise<void> {
  releaseObjectUrls();
  // Browsers only offer caches over HTTPS or on localhost
  if ('caches' in window) await Promise.all([API_CACHE, IMAGE_CACHE].map((name) => caches.delete(name)));
}
