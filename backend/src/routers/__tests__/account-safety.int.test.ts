import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import { pool, transaction } from '../../db/connection.js';
import { hashPassword } from '../../features/auth/service/auth.js';
import { reloadOAuthProviders } from '../../features/auth/service/oauth/index.js';
import { resetPassword } from '../../features/auth/service/reset-password.js';
import { createSession, endUserSessions } from '../../features/auth/service/sessions.js';
import { as, createFamily, createUser, PASSWORD, type TestUser } from '../../test/helpers.js';

let app: ReturnType<typeof createApp>;
beforeEach(async () => {
  app = createApp();
  // Ids are not used again, because the limits go by them and outlast a test
  await pool.query('TRUNCATE users, families, instance_settings, oauth_providers CASCADE');
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await reloadOAuthProviders();
});

const login = (username: string, password = PASSWORD) => request(app).post('/api/auth/login').send({ username, password });
const user = async (options?: { admin: boolean }) => {
  const { id, username } = await createUser(options);
  return as(id, username, app);
};
const hashOf = async (id: number) =>
  (await pool.query('SELECT password_hash FROM users WHERE id = $1', [id])).rows[0].password_hash as string;

describe('an invite someone kept', () => {
  const scene = async () => {
    const [admin, owner, parent] = [await user({ admin: true }), await user(), await user()];
    const familyId = await createFamily([[owner, 'owner'], [parent, 'parent']]);
    const { token } = (await parent.post(`/api/families/${familyId}/invites`, { role: 'parent' }).expect(201)).body.data;
    const comeBack = () =>
      request(app).post('/api/auth/register').send({ username: 'back', password: PASSWORD, inviteToken: token });
    return { admin, owner, parent, familyId, token, comeBack };
  };
  const ways: [string, (s: { admin: TestUser; owner: TestUser; parent: TestUser; familyId: number }) => request.Test][] = [
    ['an admin deletes them', ({ admin, parent }) => admin.del(`/api/users/${parent.id}`)],
    ['an admin disables them', ({ admin, parent }) => admin.put(`/api/users/${parent.id}`, { disabled: true })],
    ['they delete their account', ({ parent }) => parent.del('/api/me', { currentPassword: PASSWORD })],
    ['they are removed', ({ owner, parent, familyId }) => owner.del(`/api/families/${familyId}/members/${parent.id}`)],
    ['they become read-only', ({ owner, parent, familyId }) => owner.patch(`/api/families/${familyId}/members/${parent.id}`, { role: 'read_only' })],
  ];

  it.each(ways)('does not let them back in after %s', async (_what, leave) => {
    const all = await scene();
    expect((await leave(all)).status).toBeLessThan(300);
    expect((await pool.query('SELECT 1 FROM family_invites')).rows).toEqual([]);
    await all.comeBack().expect(403);
    await (await user()).post('/api/invites/accept', { token: all.token }).expect(400);
  });

  it('stops working even if it was made just as they were disabled', async () => {
    const { parent, token, comeBack } = await scene();
    await pool.query('UPDATE users SET disabled = TRUE WHERE id = $1', [parent.id]);
    await comeBack().expect(403);
    await (await user()).post('/api/invites/accept', { token }).expect(400);
  });

  it('works while they are still a parent', async () => {
    await (await scene()).comeBack().expect(201);
  });
});

describe('with password sign-in turned off', () => {
  beforeEach(async () => {
    vi.stubEnv('OAUTH_PROVIDER', 'generic_oidc');
    vi.stubEnv('OAUTH_CLIENT_ID', 'id');
    vi.stubEnv('OAUTH_CLIENT_SECRET', 'not-real');
    vi.stubEnv('OAUTH_ISSUER_URL', 'http://127.0.0.1:1');
    vi.stubEnv('OAUTH_ALLOW_LOCAL_LOGIN', 'false');
    await reloadOAuthProviders();
  });

  it('still lets administrators in, also with a password reset on the server', async () => {
    const [admin, other] = [await user({ admin: true }), await user()];
    await login(admin.username).expect(200);
    const [right, wrong] = [await login(other.username).expect(401), await login(other.username, 'nope').expect(401)];
    expect(right.body.error).toEqual(wrong.body.error);
    expect(right.headers['set-cookie']).toBeUndefined();
    const { password, admin: isAdmin } = await resetPassword(admin.username);
    expect(isAdmin).toBe(true);
    await login(admin.username, password).expect(200);
  });
});

describe('an old password longer than bcrypt reads', () => {
  const long = `${'x'.repeat(80)}end`;
  const typo = `${'x'.repeat(80)}emd`;

  it('is not replaced by what was typed at sign-in', async () => {
    const someone = await user();
    const old = await bcrypt.hash(long, 4);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [old, someone.id]);
    await login(someone.username, typo).expect(200);
    expect(await hashOf(someone.id)).toBe(old);
    await login(someone.username, long).expect(200);
    await someone.put('/api/auth/update-password', { currentPassword: long, newPassword: long }).expect(200);
    expect(await hashOf(someone.id)).toMatch(/^\$argon2id\$/);
    await login(someone.username, typo).expect(401);
  });

  it('is counted in bytes, not letters', async () => {
    const someone = await user();
    const old = await bcrypt.hash('é'.repeat(37), 4);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [old, someone.id]);
    await login(someone.username, 'é'.repeat(37)).expect(200);
    expect(await hashOf(someone.id)).toBe(old);
  });
});

it('lets two devices in that sign in with an old password at the same moment', async () => {
  const someone = await user();
  await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [await bcrypt.hash(PASSWORD, 4), someone.id]);
  const answers = await Promise.all([login(someone.username), login(someone.username), login(someone.username)]);
  expect(answers.map((res) => res.status)).toEqual([200, 200, 200]);
});

describe('a sign-in under way', () => {
  const req = { get: () => undefined, ip: '127.0.0.1' } as never;
  const sessions = async () => (await pool.query('SELECT 1 FROM user_sessions')).rows.length;

  it.each([
    ['another password', async (id: number) => void (await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [await hashPassword('something else'), id]))],
    ['a disable', async (id: number) => void (await pool.query('UPDATE users SET disabled = TRUE WHERE id = $1', [id]))],
  ])('is refused after %s', async (_what, change) => {
    const someone = await user();
    const passwordHash = await hashOf(someone.id);
    await change(someone.id);
    await expect(createSession({ id: someone.id, email: null }, req, { passwordHash })).rejects.toThrow(/changed while/);
    expect(await sessions()).toBe(0);
  });

  it('waits for a reset that has not been saved yet, and is then refused', async () => {
    const someone = await user();
    const passwordHash = await hashOf(someone.id);
    let attempt: Promise<unknown> = Promise.resolve();
    await transaction(async (db) => {
      await db.query("UPDATE users SET password_hash = 'new' WHERE id = $1", [someone.id]);
      attempt = createSession({ id: someone.id, email: null }, req, { passwordHash }).then(() => 'in', () => 'refused');
      await new Promise((go) => setTimeout(go, 200));
      await endUserSessions(db, someone.id);
    });
    expect(await attempt).toBe('refused');
    expect(await sessions()).toBe(0);
  });
});

describe('guessing the password of someone who is signed in', () => {
  it('stops after five tries, whatever else is sent, and counts towards the lock', async () => {
    const [someone, other] = [await user(), await user()];
    const guess = (i: number) => someone.put('/api/auth/profile', { username: `guess${i}`, currentPassword: `wrong${i}` });
    for (let i = 0; i < 5; i++) await guess(i).expect(400);
    await guess(5).expect(429);
    await someone.put('/api/auth/update-password', { currentPassword: 'x', newPassword: 'long enough' }).expect(429);
    await other.put('/api/auth/profile', { username: 'fine', currentPassword: PASSWORD }).expect(200);
    const { rows } = await pool.query('SELECT failed_login_attempts AS n FROM users WHERE id = $1', [someone.id]);
    expect(rows[0].n).toBe(5);
  });

  it('works while the account is locked, and other mistakes do not count', async () => {
    const [someone, other] = [await user(), await user()];
    for (let i = 0; i < 7; i++) {
      await someone.put('/api/auth/profile', { username: other.username, currentPassword: PASSWORD }).expect(409);
    }
    await pool.query('UPDATE users SET failed_login_attempts = 9 WHERE id = $1', [someone.id]);
    await someone.put('/api/auth/profile', { username: 'new', currentPassword: 'nope' }).expect(400);
    await login(someone.username).expect(401);
    await someone.put('/api/auth/profile', { username: 'new', currentPassword: PASSWORD }).expect(200);
    await login('new').expect(401);
  });
});

describe('someone else guessing', () => {
  const cookiesOf = (res: request.Response) => String(res.headers['set-cookie']).split(';')[0];
  const lock = (id: number) => pool.query("UPDATE users SET locked_until = NOW() + INTERVAL '15 minutes' WHERE id = $1", [id]);
  const from = (cookie: string, username: string, password = PASSWORD) => login(username, password).set('Cookie', cookie);

  it('does not keep the owner out on a device they signed in on before, and the lock stays', async () => {
    const someone = await user();
    const first = await login(someone.username).expect(200);
    expect(String(first.headers['set-cookie'])).toMatch(/trajectory_device_.*HttpOnly.*SameSite=Strict/);
    await lock(someone.id);
    await login(someone.username).expect(401);
    await from(cookiesOf(first), someone.username).expect(200);
    await login(someone.username).expect(401);
  });

  it('gives a device five wrong tries, also all at once', async () => {
    const someone = await user();
    const device = cookiesOf(await login(someone.username).expect(200));
    await lock(someone.id);
    // Another app has fresh limits per address, as someone with many addresses would
    const guess = (password: string) =>
      request(createApp()).post('/api/auth/login').set('Cookie', device).send({ username: someone.username, password });
    await Promise.all(Array.from({ length: 6 }, (_, i) => guess(`wrong${i}`).expect(401)));
    await guess(PASSWORD).expect(401);
  });

  it('gets nothing from a mark for another account, another password or another purpose', async () => {
    const [someone, other] = [await user(), await user()];
    const mark = cookiesOf(await login(someone.username).expect(200)).split('=')[1];
    await lock(other.id);
    await from(`trajectory_device_${other.id}=${mark}`, other.username).expect(401);
    const { accessToken } = (await login(someone.username).expect(200)).body.data;
    await lock(someone.id);
    await from(`trajectory_device_${someone.id}=${accessToken}`, someone.username).expect(401);
    await request(app).get('/api/auth/me').set('Authorization', `Bearer ${mark}`).expect(401);
    const changed = await hashPassword('something else');
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [changed, someone.id]);
    await from(`trajectory_device_${someone.id}=${mark}`, someone.username, 'something else').expect(401);
  });

  it('is forgotten after 15 minutes, and does not make a lock longer', async () => {
    const someone = await user();
    const state = async () =>
      (await pool.query('SELECT failed_login_attempts AS n, locked_until AS until FROM users WHERE id = $1', [someone.id])).rows[0];
    await login(someone.username, 'nope').expect(401);
    await pool.query(
      "UPDATE users SET failed_login_attempts = 9, login_failures_since = NOW() - INTERVAL '16 minutes' WHERE id = $1",
      [someone.id]
    );
    await login(someone.username, 'nope').expect(401);
    expect(await state()).toEqual({ n: 1, until: null });
    await lock(someone.id);
    const before = await state();
    await login(someone.username, 'nope').expect(401);
    expect(await state()).toEqual(before);
  });
});

describe('an admin changing their own sign-in under Users', () => {
  it('gives the current password, as in Settings', async () => {
    const admin = await user({ admin: true });
    const change = (body: object) => admin.put(`/api/users/${admin.id}`, body);
    await change({ username: admin.username, display_name: 'Boss' }).expect(200);
    for (const body of [{ username: 'boss' }, { email: 'boss@example.com' }, { password: 'long enough' }]) {
      expect((await change(body).expect(400)).body.error.field).toBe('currentPassword');
    }
    await change({ password: 'long enough', currentPassword: 'nope' }).expect(400);
    await admin.post(`/api/users/${admin.id}/change-password`, { newPassword: 'long enough' }).expect(400);
    await change({ username: 'boss', password: 'long enough', currentPassword: PASSWORD }).expect(200);
    await login('boss', 'long enough').expect(200);
  });

});

describe('giving someone lasting access', () => {
  const routes: [string, (who: TestUser, id: number, body: object) => request.Test][] = [
    ['adding an administrator', (who, _id, body) => who.post('/api/users', { username: 'fresh', password: 'long enough', is_instance_admin: true, ...body })],
    ['making someone an administrator', (who, id, body) => who.put(`/api/users/${id}`, { is_instance_admin: true, display_name: 'Changed', ...body })],
    ['making someone an administrator on the short route', (who, id, body) => who.put(`/api/users/${id}/instance-admin`, { is_instance_admin: true, ...body })],
    ["setting someone's password", (who, id, body) => who.put(`/api/users/${id}`, { password: 'long enough', display_name: 'Changed', ...body })],
    ["setting someone's password on the short route", (who, id, body) => who.post(`/api/users/${id}/change-password`, { newPassword: 'long enough', ...body })],
  ];
  /** Everything a refusal must leave as it was. The one asking has their failures counted. */
  const state = async (asking: number) => [
    (await pool.query('SELECT * FROM users WHERE id <> $1 ORDER BY id', [asking])).rows,
    (await pool.query('SELECT * FROM user_sessions ORDER BY id')).rows,
  ];

  it.each(routes)('takes your own password for %s', async (_what, act) => {
    const [admin, someone] = [await user({ admin: true }), await user()];
    await login(someone.username).expect(200);
    const before = await state(admin.id);
    for (const body of [{}, { currentPassword: '' }, { currentPassword: 5 }, { currentPassword: 'nope' }]) {
      expect((await act(admin, someone.id, body).expect(400)).body.error.field).toBe('currentPassword');
    }
    expect(await state(admin.id)).toEqual(before);
    expect((await act(admin, someone.id, { currentPassword: PASSWORD })).status).toBeLessThan(300);
    expect(await state(admin.id)).not.toEqual(before);
  });

  it.each(routes)('refuses %s by an administrator without a password', async (_what, act) => {
    const [admin, someone] = [await user({ admin: true }), await user()];
    await pool.query('UPDATE users SET password_hash = NULL WHERE id = $1', [admin.id]);
    const before = await state(admin.id);
    for (const body of [{}, { currentPassword: PASSWORD }]) {
      expect((await act(admin, someone.id, body).expect(403)).body.error.message).toMatch(/no password.*reset-password/);
    }
    expect(await state(admin.id)).toEqual(before);
  });

  it.each(routes)('stops %s after five wrong passwords', async (_what, act) => {
    const [admin, someone] = [await user({ admin: true }), await user()];
    const before = await state(admin.id);
    for (let i = 0; i < 5; i++) await act(admin, someone.id, { currentPassword: `wrong${i}` }).expect(400);
    await act(admin, someone.id, { currentPassword: PASSWORD }).expect(429);
    expect(await state(admin.id)).toEqual(before);
  });

  it('shares the tries between these routes, and counts each session apart', async () => {
    const [admin, someone] = [await user({ admin: true }), await user()];
    const signedIn = async () => (await login(admin.username).expect(200)).body.data.accessToken as string;
    const [stolen, own] = [await signedIn(), await signedIn()];
    const reset = (token: string, currentPassword: string) =>
      request(app).put(`/api/users/${someone.id}`).set('Authorization', `Bearer ${token}`).send({ password: 'long enough', currentPassword });
    for (let i = 0; i < 5; i++) await reset(stolen, 'nope').expect(400);
    await request(app).post(`/api/users/${someone.id}/change-password`).set('Authorization', `Bearer ${stolen}`)
      .send({ newPassword: 'long enough', currentPassword: PASSWORD }).expect(429);
    await reset(own, PASSWORD).expect(200);
  });

  it('refuses before it hashes the new password', async () => {
    const [admin, someone] = [await user({ admin: true }), await user()];
    const hash = vi.spyOn(crypto, 'argon2');
    for (const [, act] of routes) await act(admin, someone.id, {}).expect(400);
    expect(hash).not.toHaveBeenCalled();
    await routes[0][1](admin, someone.id, { currentPassword: 'nope' }).expect(400);
    expect(hash).toHaveBeenCalledTimes(1);
    hash.mockRestore();
  });

  it('asks nothing for ordinary accounts, for taking rights away or for disabling', async () => {
    const [admin, someone, second] = [await user({ admin: true }), await user(), await user({ admin: true })];
    await admin.post('/api/users', { username: 'plain', password: 'long enough' }).expect(201);
    await admin.put(`/api/users/${someone.id}`, { username: 'renamed', is_instance_admin: false }).expect(200);
    await admin.put(`/api/users/${someone.id}`, { disabled: true }).expect(200);
    await admin.put(`/api/users/${second.id}`, { display_name: 'Still one', is_instance_admin: true }).expect(200);
    await admin.put(`/api/users/${second.id}/instance-admin`, { is_instance_admin: false }).expect(200);
  });

  it('is not something a family invite can do', async () => {
    const owner = await user({ admin: true });
    const familyId = await createFamily([[owner, 'owner']]);
    for (const role of ['admin', 'instance_admin', 'owner']) {
      await owner.post(`/api/families/${familyId}/invites`, { role }).expect(400);
    }
    const { token } = (await owner.post(`/api/families/${familyId}/invites`, { role: 'parent', is_instance_admin: true }).expect(201)).body.data;
    await request(app).post('/api/auth/register').send({ username: 'joiner', password: PASSWORD, inviteToken: token, is_instance_admin: true }).expect(201);
    expect((await pool.query("SELECT is_instance_admin AS admin FROM users WHERE username = 'joiner'")).rows[0].admin).toBe(false);
  });
});

it('exports the own record of someone who may only read the family', async () => {
  const [owner, viewer] = [await user(), await user()];
  const familyId = await createFamily([[owner, 'owner'], [viewer, 'read_only']]);
  await viewer.get('/api/export').expect(403);
  await pool.query(
    "INSERT INTO people (family_id, user_id, name, date_of_birth, gender) VALUES ($1, $2, 'Me', '1990-01-01', 'male')",
    [familyId, viewer.id]
  );
  await viewer.get('/api/export').expect(200);
});

describe('changing where people sign in', () => {
  const PROVIDERS = '/api/admin/oauth-providers';
  const settings = {
    name: 'home', displayName: 'Home', providerType: 'generic_oidc', clientId: 'app', clientSecret: 'first', issuerUrl: 'https://sso.example.com/',
  };
  const scene = async (saved: object = {}) => {
    const admin = await user({ admin: true });
    const { id } = (await admin.post(PROVIDERS, { ...settings, ...saved, currentPassword: PASSWORD }).expect(201)).body.data;
    return { admin, url: `${PROVIDERS}/${id}` };
  };
  const rows = async () => (await pool.query('SELECT * FROM oauth_providers ORDER BY id')).rows;
  type Act = (admin: TestUser, url: string, body: object) => request.Test;
  const changes: [string, Act, object?][] = [
    ['adding a provider', (admin, _url, body) => admin.post(PROVIDERS, { ...settings, name: 'second', displayName: 'Second', ...body })],
    ['a new address', (admin, url, body) => admin.put(url, { issuerUrl: 'https://other.example.com', clientSecret: 'x', ...body })],
    ['a new client ID', (admin, url, body) => admin.put(url, { clientId: 'other', ...body })],
    ['a new client secret', (admin, url, body) => admin.put(url, { clientSecret: 'other', ...body })],
    ['turning it on', (admin, url, body) => admin.put(url, { enabled: true, ...body }), { enabled: false }],
  ];

  it.each(changes)('takes your own password for %s', async (_what, act, saved) => {
    const { admin, url } = await scene(saved);
    const before = await rows();
    for (const body of [{}, { currentPassword: 'nope' }]) {
      expect((await act(admin, url, body).expect(400)).body.error.field).toBe('currentPassword');
    }
    expect(await rows()).toEqual(before);
    expect((await act(admin, url, { currentPassword: PASSWORD })).status).toBeLessThan(300);
    expect(await rows()).not.toEqual(before);
  });

  it.each(changes)('refuses %s by an administrator without a password', async (_what, act, saved) => {
    const { admin, url } = await scene(saved);
    await pool.query('UPDATE users SET password_hash = NULL WHERE id = $1', [admin.id]);
    const before = await rows();
    for (const body of [{}, { currentPassword: PASSWORD }]) {
      expect((await act(admin, url, body).expect(403)).body.error.message).toMatch(/no password.*reset-password/);
    }
    expect(await rows()).toEqual(before);
  });

  it('stops after five wrong passwords, counted together with those for users', async () => {
    const { admin, url } = await scene();
    const someone = await user();
    const before = await rows();
    for (let i = 0; i < 3; i++) await admin.put(url, { clientId: 'other', currentPassword: `wrong${i}` }).expect(400);
    for (let i = 0; i < 2; i++) await admin.put(`/api/users/${someone.id}`, { is_instance_admin: true, currentPassword: 'no' }).expect(400);
    await admin.put(url, { clientId: 'other', currentPassword: PASSWORD }).expect(429);
    await admin.post(PROVIDERS, { ...settings, name: 'second', currentPassword: PASSWORD }).expect(429);
    expect(await rows()).toEqual(before);
  });

  it('asks nothing to rename it, save it unchanged, turn it off or remove it', async () => {
    const { admin, url } = await scene();
    const { clientId, issuerUrl, providerType } = settings;
    await admin.put(url, { clientId, issuerUrl, providerType, displayName: 'New name', enabled: true }).expect(200);
    await admin.put(url, { enabled: false }).expect(200);
    await admin.del(url).expect(204);
  });
});
