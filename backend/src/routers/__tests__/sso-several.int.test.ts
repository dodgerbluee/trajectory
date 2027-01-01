/** Several providers, several connections for each person, and removing a provider. */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import { pool } from '../../db/connection.js';
import { createSession } from '../../features/auth/service/sessions.js';
import { as, createUser, PASSWORD, type TestUser } from '../../test/helpers.js';
import { CLIENT, startProvider } from '../../test/oidc-provider.js';

type Provider = Awaited<ReturnType<typeof startProvider>>;
const PROVIDERS = '/api/admin/oauth-providers';
let servers: Record<string, Provider>;
let ids: Record<string, number>;
let app: ReturnType<typeof createApp>;
let admin: TestUser;

const add = async (name: string, more: object = {}) =>
  admin.post(PROVIDERS, {
    displayName: name,
    clientId: CLIENT.id,
    clientSecret: CLIENT.secret,
    issuerUrl: servers[name]?.issuer,
    currentPassword: PASSWORD,
    ...more,
  });

beforeAll(async () => {
  servers = { home: await startProvider(), work: await startProvider() };
});
afterAll(() => Object.values(servers).forEach((server) => server.close()));
beforeEach(async () => {
  await pool.query('TRUNCATE users, oauth_states, oauth_providers RESTART IDENTITY CASCADE');
  app = createApp();
  admin = await fresh({ admin: true });
  ids = { home: (await add('home')).body.data.id, work: (await add('work')).body.data.id };
});

const fresh = async (options?: { admin: boolean }) => {
  const { id, username } = await createUser(options);
  return as(id, username, app);
};
const cookieOf = (res: request.Response) => String(res.headers['set-cookie']).split(';')[0];
const comeBack = (address: string, cookie: string) => {
  const { pathname, search } = new URL(address);
  return request(app).get(pathname + search).set('Cookie', cookie).expect(302);
};
const begin = async (provider: string) => request(app).get(`/api/auth/oauth/login?provider=${provider}`).expect(302);
const signIn = async (provider: string, sub: string, username = `new-${provider}-${sub}`) => {
  const res = await begin(provider);
  return comeBack(servers[provider].approve(res.headers.location, { sub, preferred_username: username }), cookieOf(res));
};
/** One cookie from an answer, as a browser would send it back. */
const sent = (res: request.Response, name: string) =>
  ([res.headers['set-cookie'] ?? []].flat().find((cookie) => cookie.startsWith(`${name}=`)) ?? '').split(';')[0];
/** Who the callback signed in, as the page that follows finds out. */
const idIn = async (res: request.Response) =>
  (await request(app).post('/api/auth/oauth/complete').set('Cookie', sent(res, 'trajectory_sso_session')).expect(200)).body.data.user.id as number;
/** Enter the password in the browser that a sign-in left waiting for it. */
const enterPassword = (res: request.Response, password = PASSWORD) =>
  request(app).post('/api/auth/oauth/link').set('Cookie', sent(res, 'trajectory_connect')).send({ password });
const waiting = async () => (await pool.query('SELECT provider_id FROM oauth_pending_connections')).rows;
const connect = async (user: TestUser, provider: string, sub: string) => {
  const res = await user.post('/api/auth/oauth/connect', { provider, currentPassword: PASSWORD }).expect(200);
  return (await comeBack(servers[provider].approve(res.body.data.url, { sub }), cookieOf(res))).headers.location;
};
interface Connection { id: number; provider: string; lastUsedAt: string | null; connectedAt: string | null; enabled: boolean }
const connectionsOf = async (user: TestUser) => (await user.get('/api/auth/me').expect(200)).body.data.ssoConnections as Connection[];
const names = async (user: TestUser) => (await connectionsOf(user)).map((c) => c.provider);
const noPassword = (user: TestUser) => pool.query('UPDATE users SET password_hash = NULL WHERE id = $1', [user.id]);
const removal = async (provider: string) => (await admin.get(`${PROVIDERS}/${ids[provider]}/removal`).expect(200)).body.data;

describe('several connections', () => {
  it('all sign in to the same account, each with its own dates', async () => {
    const user = await fresh();
    await connect(user, 'work', 'greta');
    await connect(user, 'home', 'greta');
    expect(await names(user)).toEqual(['home', 'work']);
    expect(await idIn(await signIn('work', 'greta'))).toBe(user.id);
    const [home, work] = await connectionsOf(user);
    expect([home.lastUsedAt, work.lastUsedAt]).toEqual([null, expect.any(String)]);
    expect(await idIn(await signIn('home', 'greta'))).toBe(user.id);
  });

  it('tell two people with the same id at different providers apart', async () => {
    const [greta, robin] = [await fresh(), await fresh()];
    await connect(greta, 'home', '1');
    expect(await connect(robin, 'work', '1')).toMatch(/sso=connected$/);
    expect(await idIn(await signIn('home', '1'))).toBe(greta.id);
    expect(await idIn(await signIn('work', '1'))).toBe(robin.id);
  });

  it('are told apart even for one address with two clients', async () => {
    await add('twin', { issuerUrl: servers.home.issuer }).then((res) => expect(res.status).toBe(201));
    servers.twin = servers.home;
    const greta = await fresh();
    await connect(greta, 'home', '1');
    expect(await idIn(await signIn('twin', '1'))).not.toBe(greta.id);
    delete servers.twin;
  });

  it('refuse an answer that says it is from another provider', async () => {
    const answer = async (from: string) => {
      const res = await begin('home');
      const back = servers.home.approve(res.headers.location, { sub: 'iss', preferred_username: 'iss' });
      return (await comeBack(`${back}&iss=${encodeURIComponent(from)}`, cookieOf(res))).headers.location;
    };
    expect(await answer(servers.work.issuer)).toContain('another%20sign-in%20service');
    expect(await answer(servers.home.issuer)).not.toContain('error=');
  });

  it('are replaced when the same provider is connected again', async () => {
    const user = await fresh();
    await connect(user, 'home', 'old');
    await connect(user, 'home', 'new');
    expect(await names(user)).toEqual(['home']);
    expect(await idIn(await signIn('home', 'new'))).toBe(user.id);
    expect(await idIn(await signIn('home', 'old'))).not.toBe(user.id);
  });

  it('are disconnected one at a time, by yourself and by an administrator', async () => {
    const [user, other] = [await fresh(), await fresh()];
    for (const provider of ['home', 'work']) await connect(user, provider, 'greta');
    const [home, work] = await connectionsOf(user);
    const body = { currentPassword: PASSWORD };
    await other.del(`/api/auth/oauth/connections/${home.id}`, body).expect(404);
    await admin.del(`/api/users/${other.id}/sso/${home.id}`).expect(404);
    await user.del(`/api/auth/oauth/connections/${home.id}`, body).expect(204);
    expect(await names(user)).toEqual(['work']);
    await connect(user, 'home', 'greta');
    await admin.del(`/api/users/${user.id}/sso/${work.id}`).expect(204);
    expect(await names(user)).toEqual(['home']);
  });

  it('are listed for administrators, and say when a provider is off', async () => {
    const user = await fresh();
    for (const provider of ['home', 'work']) await connect(user, provider, 'greta');
    await admin.put(`${PROVIDERS}/${ids.work}`, { enabled: false }).expect(200);
    const listed = (await admin.get('/api/users').expect(200)).body.data.find((u: { id: number }) => u.id === user.id);
    expect(listed.sso_connections).toMatchObject([{ provider: 'home', enabled: true }, { provider: 'work', enabled: false }]);
    expect((await admin.get(`/api/users/${user.id}`)).body.data.sso_connections).toHaveLength(2);
  });

  it('stop counting when the provider moves to another address', async () => {
    const user = await fresh();
    await connect(user, 'home', 'greta');
    await admin.put(`${PROVIDERS}/${ids.home}`, { issuerUrl: servers.work.issuer, clientSecret: CLIENT.secret, currentPassword: PASSWORD }).expect(200);
    expect(await names(user)).toEqual([]);
    expect(await removal('home')).toEqual({ connected: 0, stranded: 0 });
  });

  it('can be added with the password by signing in, next to one they have', async () => {
    const user = await fresh();
    await connect(user, 'home', 'greta');
    const back = await signIn('work', 'greta', user.username);
    expect(back.headers.location).toMatch(/\/auth\/oauth\/connect$/);
    await enterPassword(back, 'nope').expect(401);
    await enterPassword(back).expect(200);
    await enterPassword(back).expect(400);
    expect(await names(user)).toEqual(['home', 'work']);
    expect((await connectionsOf(user))[1].lastUsedAt).not.toBeNull();
  });

  it('let someone without a password choose where to confirm that it is them', async () => {
    const user = await fresh();
    for (const provider of ['home', 'work']) await connect(user, provider, `greta-${provider}`);
    await noPassword(user);
    const { rows } = await pool.query("INSERT INTO user_sessions (user_id, token_hash, expires_at) VALUES ($1, 't', NOW() + INTERVAL '1 day') RETURNING id", [user.id]);
    const { generateAccessToken } = await import('../../features/auth/service/auth.js');
    const token = `Bearer ${generateAccessToken(user.id, '', rows[0].id)}`;
    const confirm = (body: object) => request(app).post('/api/auth/oauth/confirm').set('Authorization', token).send(body);
    expect((await confirm({}).expect(200)).body.data.url).toContain(servers.home.issuer);
    await confirm({ provider: 'nowhere' }).expect(400);
    const res = await confirm({ provider: 'work' }).expect(200);
    const auth_time = Math.floor(Date.now() / 1000);
    const back = await comeBack(servers.work.approve(res.body.data.url, { sub: 'greta-work', auth_time }), cookieOf(res));
    const proof = /trajectory_confirmed=[^;]+/.exec(String(back.headers['set-cookie']))![0];
    await request(app).delete('/api/me').set('Authorization', token).set('Cookie', proof).expect(204);
    expect((await pool.query('SELECT 1 FROM sso_connections')).rows).toEqual([]);
  });
});

it('never finishes a sign-in with the answer of another provider', async () => {
  const user = await fresh();
  await connect(user, 'work', 'greta');
  const res = await begin('home');
  const back = await comeBack(servers.work.approve(res.headers.location, { sub: 'greta' }), cookieOf(res));
  expect(back.headers.location).toContain('error=');
  expect(sent(back, 'trajectory_sso_session')).toBe('');
});

describe('names', () => {
  it('belong to one provider each', async () => {
    const taken = (await add('Home ', { issuerUrl: servers.home.issuer })).body.error;
    expect(taken).toMatchObject({ statusCode: 409, field: 'displayName' });
    expect((await add('Other', { name: 'HOME', issuerUrl: servers.home.issuer })).body.error).toMatchObject({ statusCode: 409, field: 'name' });
    const renamed = await admin.put(`${PROVIDERS}/${ids.work}`, { displayName: 'HOME' }).expect(409);
    expect(renamed.body.error.field).toBe('displayName');
  });

  it('that two share already do not stop other changes', async () => {
    await pool.query("UPDATE oauth_providers SET display_name = 'same'");
    await admin.put(`${PROVIDERS}/${ids.work}`, { displayName: 'same', autoRegister: false }).expect(200);
  });
});

describe('removing a provider', () => {
  const remove = (provider: string) => admin.del(`${PROVIDERS}/${ids[provider]}`);

  it('deletes everyone’s connection to it and nothing else, and adding it again connects nobody', async () => {
    const [greta, robin] = [await fresh(), await fresh()];
    await connect(greta, 'home', 'greta');
    await connect(greta, 'work', 'greta');
    await connect(robin, 'home', 'robin');
    await signIn('home', 'greta');
    const sessions = async () => (await pool.query('SELECT 1 FROM user_sessions')).rows.length;
    const before = await sessions();
    expect(before).toBeGreaterThan(0);

    await remove('home').expect(204);
    await remove('home').expect(404);
    expect([await names(greta), await names(robin), await sessions()]).toEqual([['work'], [], before]);
    expect(await idIn(await signIn('work', 'greta'))).toBe(greta.id);

    expect((await add('home')).body.data.name).toBe('home');
    expect(await names(greta)).toEqual(['work']);
    expect(await idIn(await signIn('home', 'greta'))).not.toBe(greta.id);
  });

  it('ends what is half finished, even when the provider is added again', async () => {
    const user = await fresh();
    const connecting = await user.post('/api/auth/oauth/connect', { provider: 'home', currentPassword: PASSWORD }).expect(200);
    const signing = await begin('home');
    const elsewhere = await begin('work');
    const [atHome] = [await signIn('home', 'x', user.username), await signIn('work', 'z', user.username)];

    await remove('home').expect(204);
    expect((await pool.query('SELECT provider_id FROM oauth_states')).rows).toEqual([{ provider_id: ids.work }]);
    expect(await waiting()).toEqual([{ provider_id: ids.work }]);
    await add('home');
    await comeBack(servers.home.approve(connecting.body.data.url, { sub: 'x' }), cookieOf(connecting));
    const back = await comeBack(servers.home.approve(signing.headers.location, { sub: 'x' }), cookieOf(signing));
    expect(back.headers.location).toContain('error=');
    await enterPassword(atHome).expect(400);
    expect((await pool.query('SELECT 1 FROM sso_connections')).rows).toEqual([]);
    const done = await comeBack(servers.work.approve(elsewhere.headers.location, { sub: 'y', preferred_username: 'y' }), cookieOf(elsewhere));
    expect(await idIn(done)).toBeGreaterThan(user.id);
  });

  it('leaves nothing behind when someone enters their password at that moment', async () => {
    app.set('trust proxy', 1);
    const user = await fresh();
    for (let round = 0; round < 5; round++) {
      const back = await signIn('home', 'x', user.username);
      const [entered, removed] = await Promise.all([enterPassword(back).set('X-Forwarded-For', `192.0.2.${round}`), remove('home')]);
      expect([200, 400, 403]).toContain(entered.status);
      expect(removed.status).toBe(204);
      expect(await names(user)).toEqual([]);
      ids.home = (await add('home')).body.data.id;
    }
  });

  it('says first how many are connected, and who would be locked out', async () => {
    const [greta, robin, sam] = [await fresh(), await fresh(), await fresh()];
    expect(await removal('home')).toEqual({ connected: 0, stranded: 0 });
    for (const user of [admin, greta, robin, sam]) await connect(user, 'home', `at-home-${user.id}`);
    await connect(robin, 'work', 'robin');
    for (const user of [robin, sam]) await noPassword(user);
    expect(await removal('home')).toEqual({ connected: 4, stranded: 1 });

    // A provider that is off lets nobody in
    await admin.put(`${PROVIDERS}/${ids.work}`, { enabled: false }).expect(200);
    expect(await removal('home')).toEqual({ connected: 4, stranded: 2 });
    await admin.put(`${PROVIDERS}/${ids.work}`, { enabled: true, currentPassword: PASSWORD }).expect(200);

    // Without password sign-in, only administrators have a password that counts
    vi.stubEnv('OAUTH_ALLOW_LOCAL_LOGIN', 'false');
    expect(await removal('home')).toEqual({ connected: 4, stranded: 2 });
    vi.unstubAllEnvs();
    await admin.get(`${PROVIDERS}/999/removal`).expect(404);
  });

  it('refuses a sign-in that was checked just before', async () => {
    const user = await fresh();
    await connect(user, 'home', 'greta');
    const db = await pool.connect();
    await db.query('BEGIN');
    await db.query('DELETE FROM oauth_providers WHERE id = $1', [ids.home]);
    const session = createSession({ id: user.id, email: null }, { get: () => undefined, ip: '::1' } as never, {
      providerId: ids.home,
      issuer: servers.home.issuer,
      subject: 'greta',
    });
    const refused = expect(session).rejects.toThrow(/changed while you signed in/);
    await new Promise((done) => setTimeout(done, 200));
    await db.query('COMMIT');
    db.release();
    await refused;
  });
});
