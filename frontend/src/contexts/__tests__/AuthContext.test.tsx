import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fail, fakeServer, ok, sentTo, trackObjectUrls, unreachable } from '@/test/server';
import { loadAvatar } from '@lib/avatars';
import { startSession } from '@lib/session';
import { AuthProvider, useAuth } from '../AuthContext';

const sam = { id: 1, email: null, username: 'sam' };
const kim = { id: 2, email: null, username: 'kim' };
let auth: ReturnType<typeof useAuth>;

function Probe() {
  auth = useAuth();
  return <p>{auth.isLoading ? 'Loading' : (auth.user?.username ?? 'Signed out')}</p>;
}

const open = () =>
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>
  );

const deleted: string[] = [];

beforeEach(async () => {
  localStorage.clear();
  vi.stubGlobal('caches', { delete: async (name: string) => deleted.push(name) });
  await startSession(sam, 'access', 'refresh');
  deleted.length = 0;
});
afterEach(() => vi.unstubAllGlobals());

describe('opening the app', () => {
  it.each([
    ['can’t be reached', unreachable],
    ['has a problem', () => fail(500)],
  ])('keeps the user signed in when the server %s', async (_, answer) => {
    const calls = fakeServer({ 'GET /api/auth/me': answer });
    open();
    await waitFor(() => expect(calls).toHaveLength(1));
    await act(async () => undefined);
    expect(screen.getByText('sam')).toBeInTheDocument();
    expect(deleted).toEqual([]);
  });

  it('signs out when the server rejects the session', async () => {
    fakeServer({ 'GET /api/auth/me': () => fail(401), 'POST /api/auth/refresh': () => fail(401) });
    open();
    expect(await screen.findByText('Signed out')).toBeInTheDocument();
    expect(deleted.sort()).toEqual(['api-core-entities', 'api-images']);
  });
});

describe('signing in and out', () => {
  it('removes every trace of the records on signing out', async () => {
    const urls = trackObjectUrls();
    const calls = fakeServer({
      'GET /api/auth/me': () => ok(sam),
      'GET /api/avatars/a.jpg': () => new Response('photo'),
      'POST /api/auth/logout': () => new Response(null, { status: 204 }),
    });
    open();
    await loadAvatar('a.jpg');
    expect(urls.size).toBe(1);

    await act(() => auth.logout());
    expect(screen.getByText('Signed out')).toBeInTheDocument();
    expect(localStorage).toHaveLength(0);
    expect(urls.size).toBe(0);
    expect(deleted.sort()).toEqual(['api-core-entities', 'api-images']);
    expect(sentTo(calls, 'POST /api/auth/logout')).toEqual([{ refreshToken: 'refresh' }]);
  });

  it('signs out without a connection', async () => {
    fakeServer({ 'GET /api/auth/me': unreachable, 'POST /api/auth/logout': unreachable });
    open();
    await act(() => auth.logout());
    expect(screen.getByText('Signed out')).toBeInTheDocument();
  });

  it('starts clean when somebody else signs in', async () => {
    fakeServer({
      'GET /api/auth/me': () => ok(sam),
      'POST /api/auth/login': () => ok({ user: kim, accessToken: 'a', refreshToken: 'r' }),
    });
    open();
    await act(() => auth.login('kim', 'secret'));
    expect(screen.getByText('kim')).toBeInTheDocument();
    expect(deleted.sort()).toEqual(['api-core-entities', 'api-images']);
  });

  it('stays signed out when signing in fails', async () => {
    localStorage.clear();
    fakeServer({ 'POST /api/auth/login': () => fail(401, 'Invalid credentials') });
    open();
    await expect(auth.login('kim', 'wrong')).rejects.toMatchObject({ message: 'Invalid credentials' });
    expect(screen.getByText('Signed out')).toBeInTheDocument();
  });
});

describe('photos', () => {
  it('download once however many times they are shown, with the token in a header', async () => {
    trackObjectUrls();
    const calls = fakeServer({ 'GET /api/avatars/b.jpg': () => new Response('photo') });
    const urls = await Promise.all([loadAvatar('b.jpg'), loadAvatar('b.jpg')]);
    expect(urls[0]).toBe(urls[1]);
    expect(calls).toHaveLength(1);
    expect(calls[0].path).toBe('/api/avatars/b.jpg');
    expect(calls[0].headers.get('Authorization')).toBe('Bearer access');
  });
});
