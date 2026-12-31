import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import { pool } from '../../db/connection.js';
import { as, createFamily, createPerson, createUser, PASSWORD, PNG } from '../../test/helpers.js';

let api: ReturnType<typeof request>;
beforeEach(async () => {
  api = request(createApp());
  await pool.query('TRUNCATE users, families, instance_settings RESTART IDENTITY CASCADE');
});

const login = async (username: string, password = PASSWORD) =>
  (await api.post('/api/auth/login').send({ username, password })).body.data as { accessToken: string; refreshToken: string };
const me = (accessToken: string) => api.get('/api/auth/me').set('Authorization', `Bearer ${accessToken}`);
const count = async (table: string) => (await pool.query(`SELECT COUNT(*)::int AS n FROM ${table}`)).rows[0].n as number;
const stored = (kind: 'UPLOAD_DIR' | 'AVATAR_DIR') => {
  const dir = path.resolve(process.env[kind]!);
  return fs.existsSync(dir) ? fs.readdirSync(dir).length : 0;
};

describe('your profile', () => {
  it('changes your name freely, and your username or email with the password', async () => {
    const user = await createUser();
    const profile = { username: user.username, email: `${user.username}@example.com`, displayName: 'Greta Vale' };
    const saved = await user.put('/api/auth/profile', profile).expect(200);
    expect(saved.body.data).toMatchObject({ displayName: 'Greta Vale', username: user.username, hasPassword: true, sso: null });

    const renamed = { ...profile, username: 'greta', email: '' };
    const refused = await user.put('/api/auth/profile', renamed).expect(400);
    expect(refused.body.error.field).toBe('currentPassword');
    await user.put('/api/auth/profile', { ...renamed, currentPassword: 'nope' }).expect(400);
    const res = await user.put('/api/auth/profile', { ...renamed, currentPassword: PASSWORD }).expect(200);
    expect(res.body.data).toMatchObject({ username: 'greta', email: null });
  });

  it('says which of the two is taken', async () => {
    const [user, other] = [await createUser(), await createUser()];
    const taken = (change: object) =>
      user.put('/api/auth/profile', { username: user.username, email: null, currentPassword: PASSWORD, ...change }).expect(409);
    expect((await taken({ username: other.username.toUpperCase() })).body.error.field).toBe('username');
    expect((await taken({ email: `${other.username}@EXAMPLE.com` })).body.error.field).toBe('email');
  });

  it('has a photo that only you, your family and admins can open', async () => {
    const [user, relative, stranger] = [await createUser(), await createUser(), await createUser()];
    const admin = await createUser({ admin: true });
    await createFamily([[user, 'owner'], [relative, 'read_only']]);
    const { avatar } = (await user.upload('/api/me/avatar', 'avatar', PNG, 'a.png', 'image/png').expect(200)).body.data;
    for (const viewer of [user, relative, admin]) await viewer.get(`/api/avatars/${avatar}`).expect(200);
    await stranger.get(`/api/avatars/${avatar}`).expect(404);
    await user.del('/api/me/avatar').expect(204);
    await user.get(`/api/avatars/${avatar}`).expect(404);
    expect(stored('AVATAR_DIR')).toBe(0);
  });

  it('says until when this device is signed in', async () => {
    const { accessToken } = await login((await createUser()).username);
    const res = await api.get('/api/auth/session').set('Authorization', `Bearer ${accessToken}`).expect(200);
    const days = (Date.parse(res.body.data.expiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThan(7.1);
  });
});

describe('managing accounts', () => {
  it('adds one that can sign in, and refuses weak or taken details', async () => {
    const admin = await createUser({ admin: true });
    const body = { username: 'nora', display_name: 'Nora', password: 'plain long words' };
    await admin.post('/api/users', { ...body, password: 'short' }).expect(400);
    const res = await admin.post('/api/users', body).expect(201);
    expect(res.body.data).toMatchObject({ username: 'nora', display_name: 'Nora', is_instance_admin: false, disabled: false });
    expect(JSON.stringify(res.body)).not.toMatch(/argon2|hash/);
    await admin.post('/api/users', { ...body, username: 'NORA' }).expect(409);
    expect(await login('nora', body.password)).toHaveProperty('accessToken');
  });

  it.each([
    ['a new password', { password: 'another long one', currentPassword: PASSWORD }],
    ['a disable', { disabled: true }],
    ['new rights', { is_instance_admin: true, currentPassword: PASSWORD }],
  ])('signs someone out at once after %s', async (_what, change) => {
    const [admin, user] = [await createUser({ admin: true }), await createUser()];
    const { accessToken, refreshToken } = await login(user.username);
    await admin.put(`/api/users/${user.id}`, { display_name: 'Only a name' }).expect(200);
    await me(accessToken).expect(200);
    await admin.put(`/api/users/${user.id}`, change).expect(200);
    await me(accessToken).expect(401);
    await api.post('/api/auth/refresh').send({ refreshToken }).expect(401);
  });

  it('keeps a disabled account out without saying why, until it is enabled', async () => {
    const [admin, user] = [await createUser({ admin: true }), await createUser()];
    await admin.put(`/api/users/${user.id}`, { disabled: true }).expect(200);
    const refused = await api.post('/api/auth/login').send({ username: user.username, password: PASSWORD }).expect(401);
    expect(refused.body.error.message).toBe('Invalid username or password');
    await admin.put(`/api/users/${user.id}`, { disabled: false }).expect(200);
    expect(await login(user.username)).toHaveProperty('accessToken');
  });

  it('never leaves the server without an enabled admin', async () => {
    const [admin, second] = [await createUser({ admin: true }), await createUser({ admin: true })];
    await admin.put(`/api/users/${admin.id}`, { disabled: true }).expect(400);
    await admin.put(`/api/users/${second.id}`, { disabled: true }).expect(200);
    await admin.put(`/api/users/${admin.id}`, { is_instance_admin: false }).expect(400);
    await admin.del('/api/me', { currentPassword: PASSWORD }).expect(400);
    await admin.put(`/api/users/${second.id}`, { disabled: false }).expect(200);

    const results = await Promise.all([
      admin.put(`/api/users/${admin.id}`, { is_instance_admin: false }),
      second.put(`/api/users/${second.id}`, { is_instance_admin: false }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    expect((await pool.query('SELECT 1 FROM users WHERE is_instance_admin AND NOT disabled')).rows).toHaveLength(1);
  });
});

describe('deleting an account', () => {
  it('takes families only you are in, with their records and files, and leaves everyone else’s', async () => {
    const [user, other] = [await createUser(), await createUser()];
    const alone = await createFamily([[user, 'owner']]);
    const theirs = await createFamily([[other, 'owner'], [user, 'parent']]);
    const child = await createPerson(alone);
    const kept = await createPerson(theirs, 'Miguel');
    await user.upload(`/api/people/${child}/attachments`, 'file', PNG, 'a.png', 'image/png').expect(201);
    await user.upload(`/api/people/${child}/avatar`, 'avatar', PNG, 'a.png', 'image/png').expect(200);
    await user.upload('/api/me/avatar', 'avatar', PNG, 'a.png', 'image/png').expect(200);
    await user.post('/api/visits', { person_id: child, visit_date: '2024-05-01', visit_type: 'wellness' }).expect(201);
    await user.post('/api/me/self-record', { name: 'Me', date_of_birth: '1990-01-01', gender: 'male', family_id: theirs }).expect(201);
    await user.post('/api/visits', { person_id: kept, visit_date: '2024-05-01', visit_type: 'wellness' }).expect(201);

    const plan = (await user.get('/api/me/deletion').expect(200)).body.data;
    expect(plan).toEqual({
      families: [{ id: alone, name: 'Test family', people: 1 }],
      handedOver: [],
      stuck: [],
      ownRecord: true,
    });

    await user.del('/api/me').expect(400);
    await user.del('/api/me', { currentPassword: 'nope' }).expect(400);
    expect(await count('users')).toBe(2);
    await user.del('/api/me', { currentPassword: PASSWORD }).expect(204);

    await user.get('/api/people').expect(401);
    const left = (await other.get('/api/people').expect(200)).body.data as { name: string }[];
    expect(left.map((p) => p.name)).toEqual(['Miguel']);
    expect((await other.get('/api/visits').expect(200)).body.data).toHaveLength(1);
    expect([await count('users'), await count('families'), await count('visits'), await count('audit_events')]).toEqual([1, 1, 1, 1]);
    expect([stored('UPLOAD_DIR'), stored('AVATAR_DIR')]).toEqual([0, 0]);
  });

  it('hands a shared family to a parent, and refuses when nobody can take it', async () => {
    const admin = await createUser({ admin: true });
    const [owner, viewer] = [await createUser(), await createUser()];
    const family = await createFamily([[owner, 'owner'], [viewer, 'read_only']]);
    await createPerson(family);
    expect((await admin.get(`/api/users/${owner.id}/deletion`).expect(200)).body.data.stuck).toHaveLength(1);
    const refused = await admin.del(`/api/users/${owner.id}`).expect(400);
    expect(refused.body.error.message).toContain('Test family would have no owner');

    await owner.patch(`/api/families/${family}/members/${viewer.id}`, { role: 'parent' }).expect(200);
    await admin.del(`/api/users/${owner.id}`).expect(204);
    expect((await viewer.get('/api/families')).body.data).toMatchObject([{ id: family, role: 'owner' }]);
    expect((await viewer.get('/api/people')).body.data).toHaveLength(1);
  });

  it('is for yourself or an admin, and an admin deletes their own in Settings', async () => {
    const [admin, user] = [await createUser({ admin: true }), await createUser()];
    await user.del(`/api/users/${admin.id}`).expect(403);
    await admin.del(`/api/users/${admin.id}`).expect(400);
    await admin.del('/api/users/999').expect(404);
    await as(user.id, user.username).del('/api/me', { currentPassword: PASSWORD }).expect(204);
  });
});
