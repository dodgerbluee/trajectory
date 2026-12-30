import { vi } from 'vitest';

interface Call {
  path: string;
  method: string;
  headers: Headers;
  body: BodyInit | null | undefined;
}

type Answer = Response | Promise<Response>;

export const ok = (data: unknown) => Response.json({ data });
export const fail = (statusCode: number, message = 'Nope', field?: string) =>
  Response.json({ error: { message, type: 'Error', statusCode, field } }, { status: statusCode });
export const unreachable = () => Promise.reject(new TypeError('Failed to fetch'));

/** Stands in for the server. Keys are like "GET /api/people"; anything not listed is a 404. */
export function fakeServer(routes: Record<string, (call: Call) => Answer>): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    const call = { path, method: init.method ?? 'GET', headers: new Headers(init.headers), body: init.body };
    calls.push(call);
    const answer = routes[`${call.method} ${path.split('?')[0]}`];
    return answer ? answer(call) : fail(404, `No route for ${call.method} ${path}`);
  });
  return calls;
}

/** What was sent as JSON to each call of `route`, such as "POST /api/people". */
export const sentTo = (calls: Call[], route: string) =>
  calls.filter((c) => `${c.method} ${c.path}` === route).map((c) => JSON.parse(String(c.body)));

/** jsdom has no object URLs. Returns the ones that are still open. */
export function trackObjectUrls(): Set<string> {
  const open = new Set<string>();
  let next = 1;
  URL.createObjectURL = () => {
    const url = `blob:${next++}`;
    open.add(url);
    return url;
  };
  URL.revokeObjectURL = (url) => void open.delete(url);
  return open;
}
