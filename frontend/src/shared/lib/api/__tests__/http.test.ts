import { beforeEach, describe, expect, it } from 'vitest';
import { fail, fakeServer, ok, sentTo, unreachable } from '@/test/server';
import { getAccessToken, getRefreshToken, getUser, setTokens, startSession } from '@lib/session';
import { authApi, peopleApi, visitsApi } from '..';

const user = { id: 1, email: null, username: 'sam' };
const file = new File(['x'], 'a.png', { type: 'image/png' });

/** Only lets the "new" token through, which is what refreshing gives. */
const expiredToken = (call: { headers: Headers }) =>
  call.headers.get('Authorization') === 'Bearer new' ? ok([]) : fail(401, 'Token expired');
const refreshed = () => ok({ accessToken: 'new', refreshToken: 'refresh-2' });

beforeEach(async () => {
  localStorage.clear();
  await startSession(user, 'old', 'refresh-1');
});

describe('errors', () => {
  it('carry the server’s message, status and field', async () => {
    fakeServer({ 'PUT /api/people/1': () => fail(400, 'Name is too long', 'name') });
    await expect(peopleApi.update(1, { name: 'x' })).rejects.toMatchObject({
      message: 'Name is too long',
      statusCode: 400,
      field: 'name',
    });
  });

  it('are readable when a proxy answers with a web page', async () => {
    fakeServer({ 'GET /api/people': () => new Response('<h1>Bad gateway</h1>', { status: 502 }) });
    await expect(peopleApi.getAll()).rejects.toMatchObject({
      statusCode: 502,
      message: expect.stringContaining('problem (502)'),
    });
  });

  it('are readable when the server can’t be reached', async () => {
    fakeServer({ 'GET /api/people': unreachable });
    await expect(peopleApi.getAll()).rejects.toMatchObject({
      statusCode: 0,
      message: expect.stringContaining('Can’t reach the server'),
    });
  });
});

describe('an expired access token', () => {
  it('is refreshed once for requests that fail together, which are then sent again', async () => {
    const calls = fakeServer({
      'GET /api/people': expiredToken,
      'GET /api/visits': expiredToken,
      'POST /api/auth/refresh': refreshed,
    });
    await Promise.all([peopleApi.getAll(), visitsApi.getAll({ limit: 5 })]);
    expect(sentTo(calls, 'POST /api/auth/refresh')).toEqual([{ refreshToken: 'refresh-1' }]);
    expect([getAccessToken(), getRefreshToken()]).toEqual(['new', 'refresh-2']);
  });

  it('is refreshed for uploads too', async () => {
    fakeServer({ 'POST /api/people/1/avatar': expiredToken, 'POST /api/auth/refresh': refreshed });
    await expect(peopleApi.uploadAvatar(1, file)).resolves.toBeDefined();
  });

  it('is replaced by the one another tab already got', async () => {
    const calls = fakeServer({
      'GET /api/people': (call) => {
        if (getAccessToken() === 'old') setTokens('new', 'refresh-2');
        return expiredToken(call);
      },
    });
    await peopleApi.getAll();
    expect(calls.map((c) => c.path)).toEqual(['/api/people', '/api/people']);
  });

  it('does not sign out when another tab used the refresh token first', async () => {
    fakeServer({
      'GET /api/people': expiredToken,
      'POST /api/auth/refresh': () => {
        setTokens('new', 'refresh-2');
        return fail(401, 'Refresh token already used');
      },
    });
    await expect(peopleApi.getAll()).resolves.toBeDefined();
    expect(getUser()).toEqual(user);
  });

  it('signs out when the refresh token is rejected', async () => {
    fakeServer({ 'GET /api/people': expiredToken, 'POST /api/auth/refresh': () => fail(401) });
    await expect(peopleApi.getAll()).rejects.toMatchObject({ statusCode: 401 });
    expect(getUser()).toBeNull();
    expect(getAccessToken()).toBeNull();
  });

  it.each([
    ['answers with an error', () => fail(503)],
    ['can’t be reached', unreachable],
  ])('keeps the session when the server %s', async (_, answer) => {
    fakeServer({ 'GET /api/people': expiredToken, 'POST /api/auth/refresh': answer });
    await expect(peopleApi.getAll()).rejects.toBeDefined();
    expect(getUser()).toEqual(user);
    expect(getRefreshToken()).toBe('refresh-1');
  });

  it('never repeats a request as somebody else', async () => {
    const calls = fakeServer({
      'POST /api/people': async (call) => {
        await startSession({ id: 2, email: null, username: 'kim' }, 'new', 'kims-refresh');
        return expiredToken(call);
      },
    });
    await expect(
      peopleApi.create({ name: 'A', date_of_birth: '2020-01-01', gender: 'male' })
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(calls).toHaveLength(1);
    expect(getUser()?.id).toBe(2);
  });

  it('sends the current refresh token when changing the password needs a second try', async () => {
    const calls = fakeServer({
      'PUT /api/auth/update-password': expiredToken,
      'POST /api/auth/refresh': refreshed,
    });
    await authApi.updatePassword('old-pass', 'new-pass');
    expect(sentTo(calls, 'PUT /api/auth/update-password')[1]).toMatchObject({ refreshToken: 'refresh-2' });
  });
});
