import crypto from 'crypto';
import { readFileSync } from 'fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../../app.js';
import { pool } from '../../db/connection.js';
import { announceSetupCode, clearSetupCode, setRegistrationOpen } from '../../features/auth/service/registration.js';
import { resetPassword } from '../../features/auth/service/reset-password.js';
import { as, createFamily, createUser, PASSWORD } from '../../test/helpers.js';

// The real code is only in the thank-you message
vi.mock('../../features/shared/service/contributor-code.js', () => ({
  isContributorCode: (code: string) => code === 'THE-CODE',
}));

// Each test gets a fresh app, and with it fresh rate limits.
let api: ReturnType<typeof request>;
beforeEach(async () => {
  api = request(createApp());
  await pool.query('TRUNCATE users, families, instance_settings RESTART IDENTITY CASCADE');
  clearSetupCode();
});

function readSetupCode(): string {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  announceSetupCode();
  const code = /[A-Z0-9]{4}(-[A-Z0-9]{4}){2}/.exec(String(log.mock.calls[0][0]))![0];
  log.mockRestore();
  return code;
}

const signup = (extra: object = {}) =>
  api.post('/api/auth/register').send({ username: 'greta', password: PASSWORD, ...extra });
const login = (username: string, password = PASSWORD) => api.post('/api/auth/login').send({ username, password });

describe('the first account', () => {
  it('needs the code from the server log, and becomes the admin', async () => {
    const registrationCode = readSetupCode();
    await signup().expect(401);
    await signup({ registrationCode: 'AAAA-AAAA-AAAA' }).expect(401);
    const res = await signup({ registrationCode: registrationCode.toLowerCase() }).expect(201);
    expect(res.body.data.user.isInstanceAdmin).toBe(true);
    // Signing up also signs in, so Admin must not say "Never signed in".
    expect(res.body.data.user.lastLoginAt).not.toBeNull();
    await api.get('/api/auth/me').set('Authorization', `Bearer ${res.body.data.accessToken}`).expect(200);
  });

  it('never sends the code to the browser, and asking again does not change it', async () => {
    const code = readSetupCode();
    const res = await api.post('/api/auth/generate-registration-code').expect(200);
    expect(JSON.stringify(res.body)).not.toContain(code);
    expect(readSetupCode()).toBe(code);
  });

  it('can only be created once when two people race for it', async () => {
    const registrationCode = readSetupCode();
    const results = await Promise.all([
      signup({ registrationCode, username: 'one' }),
      signup({ registrationCode, username: 'two' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 403]);
  });
});

describe('signing up', () => {
  it.each(['a', 'x'.repeat(256), 'gre\u0000ta', 'gre\tta', 'greta\u0085x'])('refuses the username %j', async (username) => {
    const res = await signup({ username, registrationCode: readSetupCode() }).expect(400);
    expect(res.body.error.field).toBe('username');
  });

  it('hashes nothing for someone who is refused', async () => {
    const hash = vi.spyOn(crypto, 'argon2');
    await signup({ registrationCode: 'AAAA-AAAA-AAAA' }).expect(401);
    await createUser();
    await signup().expect(403);
    expect(hash).not.toHaveBeenCalled();
    hash.mockRestore();
  });
});

describe('later accounts', () => {
  it('are refused while registration is closed, which is the default', async () => {
    await createUser();
    await signup().expect(403);
    const res = await api.get('/api/auth/registration-code-required').expect(200);
    expect(res.body.data).toEqual({ requiresCode: false, registrationOpen: false });
  });

  it('are allowed once an admin opens registration', async () => {
    const admin = await createUser({ admin: true });
    await admin.put('/api/admin/config', { registration_open: true }).expect(200);
    const res = await signup().expect(201);
    expect(res.body.data.user.isInstanceAdmin).toBe(false);
  });

  it('are allowed with an invite, which then works once', async () => {
    const owner = await createUser();
    const familyId = await createFamily([[owner, 'owner']]);
    const invite = await owner.post(`/api/families/${familyId}/invites`, { role: 'read_only' }).expect(201);
    const { token } = invite.body.data;

    const joined = await signup({ inviteToken: token }).expect(201);
    expect(joined.body.data.family).toMatchObject({ family_id: familyId, role: 'read_only' });
    const guest = as(joined.body.data.user.id, 'greta');
    expect((await guest.get('/api/families')).body.data).toMatchObject([{ id: familyId, role: 'read_only' }]);

    await signup({ inviteToken: token, username: 'late' }).expect(403);
    await (await createUser()).post('/api/invites/accept', { token }).expect(400);
  });

  it('let only one person use an invite when two try at once', async () => {
    const [owner, a, b] = [await createUser(), await createUser(), await createUser()];
    const familyId = await createFamily([[owner, 'owner']]);
    const { token } = (await owner.post(`/api/families/${familyId}/invites`, { role: 'parent' })).body.data;
    const results = await Promise.all([a, b].map((user) => user.post('/api/invites/accept', { token })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it('give one account per invite when several sign up at once', async () => {
    const owner = await createUser();
    const familyId = await createFamily([[owner, 'owner']]);
    const { token } = (await owner.post(`/api/families/${familyId}/invites`, { role: 'parent' })).body.data;
    const results = await Promise.all(['ann', 'bob', 'cat'].map((username) => signup({ inviteToken: token, username })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 403, 403]);
    expect((await pool.query("SELECT 1 FROM users WHERE username IN ('ann', 'bob', 'cat')")).rows).toHaveLength(1);
  });

  it('cannot reuse a name in a different case', async () => {
    await createUser();
    await setRegistrationOpen(true);
    const { rows } = await pool.query('SELECT username FROM users');
    await signup({ username: rows[0].username.toUpperCase() }).expect(409);
  });
});

describe('how long a session lasts', () => {
  const refresh = (refreshToken: string) => api.post('/api/auth/refresh').send({ refreshToken });
  const begin = async () => {
    const user = await createUser();
    return (await login(user.username).expect(200)).body.data as { refreshToken: string; accessToken: string };
  };
  const hoursLeft = async () =>
    Number((await pool.query('SELECT EXTRACT(EPOCH FROM expires_at - NOW()) / 3600 AS hours FROM user_sessions')).rows[0].hours);

  it('is 12 hours, and using it moves that forward', async () => {
    const { refreshToken } = await begin();
    expect(await hoursLeft()).toBeCloseTo(12, 1);
    await pool.query("UPDATE user_sessions SET created_at = NOW() - INTERVAL '1 day', expires_at = NOW() + INTERVAL '1 minute'");
    await refresh(refreshToken).expect(200);
    expect(await hoursLeft()).toBeCloseTo(12, 1);
  });

  it('is never more than 7 days from signing in, however much it is used', async () => {
    const { refreshToken, accessToken } = await begin();
    await pool.query("UPDATE user_sessions SET created_at = NOW() - INTERVAL '167 hours'");
    const next = (await refresh(refreshToken).expect(200)).body.data.refreshToken;
    expect(await hoursLeft()).toBeCloseTo(1, 1);
    await pool.query("UPDATE user_sessions SET created_at = created_at - INTERVAL '1 hour', expires_at = expires_at - INTERVAL '1 hour'");
    await refresh(next).expect(401);
    await api.get('/api/auth/me').set('Authorization', `Bearer ${accessToken}`).expect(401);
  });

  it('is cut to the same limits for sessions from before, which keep working until then', async () => {
    const old = await begin();
    const limits = readFileSync(new URL('../../../migrations/20270101-000002-session-limits.sql', import.meta.url), 'utf8');
    // Used an hour ago, six and a half days after signing in
    await pool.query(`UPDATE user_sessions SET created_at = NOW() - INTERVAL '157 hours',
      last_used_at = NOW() - INTERVAL '1 hour', expires_at = NOW() + INTERVAL '167 hours'`);
    await pool.query(limits);
    expect(await hoursLeft()).toBeCloseTo(11, 1);
    await refresh(old.refreshToken).expect(200);
    expect(await hoursLeft()).toBeCloseTo(11, 1);

    await pool.query("UPDATE user_sessions SET last_used_at = NOW() - INTERVAL '13 hours', expires_at = NOW() + INTERVAL '155 hours'");
    await pool.query(limits);
    expect(await hoursLeft()).toBeCloseTo(-1, 1);
  });
});

describe('signing in', () => {
  it('gives the same answer for a wrong password, an unknown user and an SSO-only user', async () => {
    const user = await createUser();
    await pool.query("INSERT INTO users (username) VALUES ('sso-only')");
    const answers = [await login(user.username, 'nope'), await login('nobody'), await login('sso-only')];
    for (const res of answers) {
      expect(res.status).toBe(401);
      expect(res.body.error.message).toBe('Invalid username or password');
    }
  });

  it('limits guesses per account without blocking others at the same address', async () => {
    const [target, other] = [await createUser(), await createUser()];
    for (let i = 0; i < 5; i++) await login(target.username, 'nope').expect(401);
    const blocked = await login(target.username).expect(429);
    expect(blocked.body.error.message).toMatch(/Too many attempts/);
    await login(other.username).expect(200);
  });

  it('counts every spelling of the address as the same one', async () => {
    const { username } = await createUser();
    const paths = ['login', 'LOGIN', 'login/', 'Login', 'loGin/'];
    const guess = (path: string) => api.post(`/api/auth/${path}`).send({ username, password: 'nope' });
    for (const path of paths) await guess(path).expect(401);
    for (const path of paths) await guess(path).expect(429);
  });

  it('locks the account after ten failures, and starts counting again after the lock', async () => {
    const user = await createUser();
    await pool.query('UPDATE users SET failed_login_attempts = 9 WHERE id = $1', [user.id]);
    await login(user.username, 'nope').expect(401);
    await login(user.username).expect(401);

    await pool.query("UPDATE users SET locked_until = NOW() - INTERVAL '1 minute' WHERE id = $1", [user.id]);
    await login(user.username, 'nope').expect(401);
    await login(user.username).expect(200);
  });
});

describe('sessions', () => {
  const refresh = (refreshToken: string) => api.post('/api/auth/refresh').send({ refreshToken });

  it('swap each refresh token once', async () => {
    const first = (await login((await createUser()).username)).body.data.refreshToken;
    const second = (await refresh(first).expect(200)).body.data.refreshToken;
    expect(second).not.toBe(first);
    await refresh(first).expect(401);
    await refresh(second).expect(200);
  });

  it('end at logout', async () => {
    const { refreshToken } = (await login((await createUser()).username)).body.data;
    await api.post('/api/auth/logout').send({ refreshToken }).expect(204);
    await refresh(refreshToken).expect(401);
  });

  it('end elsewhere, but not here, when the password changes', async () => {
    const user = await createUser();
    const here = (await login(user.username)).body.data.refreshToken;
    const elsewhere = (await login(user.username)).body.data.refreshToken;
    const change = { newPassword: 'Another-horse-2', refreshToken: here };
    const wrong = await user.put('/api/auth/update-password', { ...change, currentPassword: 'nope' }).expect(400);
    expect(wrong.body.error.field).toBe('currentPassword');
    await user.put('/api/auth/update-password', { ...change, currentPassword: PASSWORD }).expect(200);
    await refresh(elsewhere).expect(401);
    await refresh(here).expect(200);
  });

  it('all end when an admin sets a new password', async () => {
    const [admin, user] = [await createUser({ admin: true }), await createUser()];
    const { refreshToken } = (await login(user.username)).body.data;
    await admin.post(`/api/users/${user.id}/change-password`, { newPassword: 'Another-horse-2', currentPassword: PASSWORD }).expect(200);
    await refresh(refreshToken).expect(401);
    await login(user.username, 'Another-horse-2').expect(200);
  });
});

describe('passwords', () => {
  const hashOf = async (id: number) =>
    (await pool.query('SELECT password_hash FROM users WHERE id = $1', [id])).rows[0].password_hash as string;

  it('need ten characters, of any kind', async () => {
    await createUser();
    await setRegistrationOpen(true);
    await signup({ password: 'Ab1!Ab1!x' }).expect(400);
    const { user } = (await signup({ password: 'correct horse' }).expect(201)).body.data;
    expect(await hashOf(user.id)).toMatch(/^\$argon2id\$/);
    await login('greta', 'correct horse').expect(200);
    await login('greta', 'correct horsf').expect(401);
  });

  it('from before keep working, and are hashed again at the next sign-in', async () => {
    const user = await createUser();
    const old = await bcrypt.hash('Old-one1', 4);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [old, user.id]);
    await login(user.username, 'nope').expect(401);
    expect(await hashOf(user.id)).toBe(old);
    await login(user.username, 'Old-one1').expect(200);
    expect(await hashOf(user.id)).toMatch(/^\$argon2id\$/);
    await login(user.username, 'Old-one1').expect(200);
  });

  it('can be reset from the command line, which ends sessions and lifts a lock', async () => {
    const user = await createUser({ admin: true });
    const { refreshToken } = (await login(user.username)).body.data;
    await pool.query("UPDATE users SET locked_until = NOW() + INTERVAL '1 hour' WHERE id = $1", [user.id]);
    const { password } = await resetPassword(user.username.toUpperCase());
    await api.post('/api/auth/refresh').send({ refreshToken }).expect(401);
    await login(user.username).expect(401);
    await login(user.username, password).expect(200);
    await expect(resetPassword('nobody')).rejects.toThrow('no account called nobody');
  });
});

describe('an access token', () => {
  const me = (accessToken: string) => api.get('/api/auth/me').set('Authorization', `Bearer ${accessToken}`);

  it('stops working at once when its session ends', async () => {
    const user = await createUser();
    const { accessToken, refreshToken } = (await login(user.username)).body.data;
    await me(accessToken).expect(200);
    await api.post('/api/auth/logout').send({ refreshToken }).expect(204);
    await me(accessToken).expect(401);
  });

  it('keeps working after a refresh, and stops for a disabled or deleted account', async () => {
    const user = await createUser();
    const { accessToken, refreshToken } = (await login(user.username)).body.data;
    await api.post('/api/auth/refresh').send({ refreshToken }).expect(200);
    await me(accessToken).expect(200);
    await pool.query('UPDATE users SET disabled = TRUE WHERE id = $1', [user.id]);
    await me(accessToken).expect(401);
    await user.get('/api/people').expect(401);
    await pool.query('DELETE FROM users WHERE id = $1', [user.id]);
    await user.get('/api/people').expect(401);
  });
});

describe('instance admins', () => {
  it('cannot remove the last one', async () => {
    const [admin, user] = [await createUser({ admin: true }), await createUser()];
    await admin.put(`/api/users/${admin.id}/instance-admin`, { is_instance_admin: false }).expect(400);
    await admin.put(`/api/users/${user.id}/instance-admin`, { is_instance_admin: false }).expect(200);
    await admin.put(`/api/users/${user.id}/instance-admin`, { is_instance_admin: true, currentPassword: PASSWORD }).expect(200);
    await admin.put(`/api/users/${admin.id}/instance-admin`, { is_instance_admin: false }).expect(200);
  });
});

describe('preferences', () => {
  it('are saved, and refuse unknown values', async () => {
    const user = await createUser();
    const before = await user.get('/api/users/me/preferences').expect(200);
    expect(before.body.data).toMatchObject({ accent: null, units: null });
    await user.patch('/api/users/me/preferences', { accent: 'neon' }).expect(400);
    await user.patch('/api/users/me/preferences', { units: 'stone' }).expect(400);
    await user.patch('/api/users/me/preferences', { accent: 'jade', theme: 'dark', units: 'metric' }).expect(200);
    const after = await user.get('/api/users/me/preferences').expect(200);
    expect(after.body.data).toMatchObject({ accent: 'jade', theme: 'dark', units: 'metric' });
  });
});

describe('the contributor badge', () => {
  it('needs the code, goes to that user alone, and gives them nothing else', async () => {
    const [user, other] = [await createUser(), await createUser()];
    const badge = async (who: typeof user) => (await who.get('/api/users/me/preferences').expect(200)).body.data.contributor;
    await api.post('/api/users/me/contributor').send({ code: 'THE-CODE' }).expect(401);
    for (const code of ['wrong', '', null, true, { $ne: '' }, undefined]) {
      await user.post('/api/users/me/contributor', { code }).expect(400);
    }
    await user.patch('/api/users/me/preferences', { contributor: true }).expect(200);
    expect(await badge(user)).toBe(false);

    await user.post('/api/users/me/contributor', { code: 'THE-CODE', is_instance_admin: true, id: other.id }).expect(200);
    expect([await badge(user), await badge(other)]).toEqual([true, false]);
    await user.get('/api/users').expect(403);

    await user.del('/api/users/me/contributor').expect(200);
    expect(await badge(user)).toBe(false);
  });
});
