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
  await pool.query('TRUNCATE users, families, instance_settings RESTART IDENTITY CASCADE');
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
    await login(other.username).expect(403);
    await login(other.username, 'nope').expect(401);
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

  it('is refused while the account is locked, and other mistakes do not count', async () => {
    const [someone, other] = [await user(), await user()];
    for (let i = 0; i < 7; i++) {
      await someone.put('/api/auth/profile', { username: other.username, currentPassword: PASSWORD }).expect(409);
    }
    await pool.query('UPDATE users SET failed_login_attempts = 9 WHERE id = $1', [someone.id]);
    await someone.put('/api/auth/profile', { username: 'new', currentPassword: 'nope' }).expect(400);
    const locked = await someone.put('/api/auth/profile', { username: 'new', currentPassword: PASSWORD }).expect(400);
    expect(locked.body.error.message).toMatch(/15 minutes/);
    await login(someone.username).expect(401);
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

  it('does not need it for someone else', async () => {
    const [admin, someone] = [await user({ admin: true }), await user()];
    await admin.put(`/api/users/${someone.id}`, { username: 'renamed', password: 'long enough' }).expect(200);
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
