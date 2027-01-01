import { createServer } from 'http';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import { pool } from '../../db/connection.js';
import { reloadOAuthProviders } from '../../features/auth/service/oauth/index.js';
import { seal, unseal } from '../../features/auth/service/secret-box.js';
import { as, createUser, PASSWORD, type TestUser } from '../../test/helpers.js';
import { CLIENT, startProvider } from '../../test/oidc-provider.js';

let sso: Awaited<ReturnType<typeof startProvider>>;
let other: Awaited<ReturnType<typeof startProvider>>;
let app: ReturnType<typeof createApp>;
let admin: TestUser;
let providerId: number;

const settings = () => ({
  name: 'home',
  displayName: 'Home login',
  providerType: 'generic_oidc',
  clientId: CLIENT.id,
  clientSecret: CLIENT.secret,
  issuerUrl: `${sso.issuer}/`,
  currentPassword: PASSWORD,
});
const PROVIDERS = '/api/admin/oauth-providers';

beforeAll(async () => {
  [sso, other] = [await startProvider(), await startProvider()];
});
afterAll(() => {
  sso.close();
  other.close();
});
beforeEach(async () => {
  await pool.query('TRUNCATE users, oauth_states, oauth_providers RESTART IDENTITY CASCADE');
  app = createApp();
  const { id, username } = await createUser({ admin: true });
  admin = as(id, username, app);
  sso.received.length = other.received.length = 0;
  providerId = (await admin.post(PROVIDERS, settings()).expect(201)).body.data.id;
});

const fresh = async () => {
  const { id, username } = await createUser();
  return as(id, username, app);
};
const cookieOf = (res: request.Response) => String(res.headers['set-cookie']).split(';')[0];
/** Come back from the provider in the browser that left for it. */
const comeBack = (address: string, cookie: string) => {
  const { pathname, search } = new URL(address);
  return request(app).get(pathname + search).set('Cookie', cookie).expect(302);
};
const connect = async (user: TestUser, sub: string, body: object = { currentPassword: PASSWORD }) => {
  const res = await user.post('/api/auth/oauth/connect', { provider: 'home', ...body }).expect(200);
  return (await comeBack(sso.approve(res.body.data.url, { sub }), cookieOf(res))).headers.location;
};
const signIn = async (claims: { sub: string; preferred_username?: string }) => {
  const res = await request(app).get('/api/auth/oauth/login?provider=home').expect(302);
  return comeBack(sso.approve(res.headers.location, claims), cookieOf(res));
};
const rawCookie = (res: request.Response, name: string) =>
  [res.headers['set-cookie'] ?? []].flat().find((cookie) => cookie.startsWith(`${name}=`)) ?? '';
/** One cookie from an answer, as a browser would send it back. */
const sent = (res: request.Response, name: string) => rawCookie(res, name).split(';')[0];
/** What the page gets when it picks up the session the callback started. */
const arrive = async (res: request.Response) =>
  (await request(app).post('/api/auth/oauth/complete').set('Cookie', sent(res, 'trajectory_sso_session')).expect(200)).body.data as {
    user: { id: number; username: string };
    accessToken: string;
    refreshToken: string;
  };
/** A server that answers whatever a test asks for. */
const serve = async (answer: (url: string) => [number, string]) => {
  const server = createServer((req, res) => {
    const [status, body] = answer(req.url!);
    res.writeHead(status).end(body);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return { address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => server.close() };
};
const connectionsOf = async (user: TestUser) => (await mine(user)).ssoConnections as { id: number; provider: string }[];
const mine = async (user: TestUser) => (await user.get('/api/auth/me').expect(200)).body.data;

describe('connecting SSO while signed in', () => {
  it('needs the password, and then signs in as that account', async () => {
    const user = await fresh();
    await user.post('/api/auth/oauth/connect', { provider: 'home' }).expect(400);
    await user.post('/api/auth/oauth/connect', { provider: 'home', currentPassword: 'nope' }).expect(400);
    expect(await connect(user, 'greta-1')).toMatch(/\/settings\/account\?sso=connected$/);
    expect(await connectionsOf(user)).toEqual([
      { id: expect.any(Number), providerId, provider: 'home', displayName: 'Home login', enabled: true, connectedAt: expect.any(String), lastUsedAt: null },
    ]);

    const signedIn = await signIn({ sub: 'greta-1', preferred_username: 'someone-else' });
    expect((await arrive(signedIn)).user.id).toBe(user.id);
  });

  it('never takes a login that belongs to someone else', async () => {
    const [user, second] = [await fresh(), await fresh()];
    await connect(user, 'greta-1');
    expect(await connect(second, 'greta-1')).toMatch(/\?sso=used$/);
    expect(await connectionsOf(second)).toEqual([]);
    expect(await connectionsOf(user)).toHaveLength(1);
  });

  it('does nothing in a browser that did not start it', async () => {
    const user = await fresh();
    const res = await user.post('/api/auth/oauth/connect', { provider: 'home', currentPassword: PASSWORD }).expect(200);
    await comeBack(sso.approve(res.body.data.url, { sub: 'greta-1' }), 'a=b');
    expect(await connectionsOf(user)).toEqual([]);
  });

  it('can be undone, but not when it is the only way in', async () => {
    const user = await fresh();
    await connect(user, 'greta-1');
    const [{ id }] = await connectionsOf(user);
    const undo = (body?: object, connection = id) => user.del(`/api/auth/oauth/connections/${connection}`, body);
    await undo({ currentPassword: 'nope' }).expect(400);
    vi.stubEnv('OAUTH_ALLOW_LOCAL_LOGIN', 'false');
    await undo({ currentPassword: PASSWORD }).expect(400);
    vi.unstubAllEnvs();
    await undo({ currentPassword: PASSWORD }).expect(204);
    expect(await connectionsOf(user)).toEqual([]);

    await connect(user, 'greta-1');
    await pool.query('UPDATE users SET password_hash = NULL WHERE id = $1', [user.id]);
    const [again] = await connectionsOf(user);
    expect((await undo({}, again.id).expect(400)).body.error.message).toContain('can’t be disconnected');
  });

  it('keeps a disabled account out', async () => {
    const user = await fresh();
    await connect(user, 'greta-1');
    await admin.put(`/api/users/${user.id}`, { disabled: true }).expect(200);
    const res = await signIn({ sub: 'greta-1' });
    expect(decodeURIComponent(res.headers.location)).toContain('turned off');
    expect(sent(res, 'trajectory_sso_session')).toBe('');
  });
});

describe('disconnecting someone else’s SSO', () => {
  const path = (user: { id: number }, connection = 1) => `/api/users/${user.id}/sso/${connection}`;
  const idOf = async (user: TestUser) => (await connectionsOf(user))[0].id;

  it('is for admins, signs the person out, and lets them connect again with their password', async () => {
    const user = await fresh();
    await admin.del(path(user)).expect(404);
    await connect(user, 'greta-1');
    const id = await idOf(user);
    const { refreshToken } = await arrive(await signIn({ sub: 'greta-1' }));
    await (await fresh()).del(path(user, id)).expect(403);
    await admin.del(path(user, id)).expect(204);

    await request(app).post('/api/auth/refresh').send({ refreshToken }).expect(401);
    const { rows } = await pool.query(
      `SELECT (SELECT COUNT(*)::int FROM sso_connections WHERE user_id = $1) AS connections,
         (SELECT COUNT(*)::int FROM user_sessions WHERE user_id = $1) AS sessions`,
      [user.id]
    );
    expect(rows[0]).toEqual({ connections: 0, sessions: 0 });
    await connect(user, 'greta-1');
  });

  it('is refused for your own account and for someone without a password', async () => {
    await connect(admin, 'boss');
    const own = await admin.del(path(admin, await idOf(admin))).expect(400);
    expect(JSON.stringify(own.body)).toContain('Settings, under Account');

    const user = await fresh();
    await connect(user, 'greta-1');
    const id = await idOf(user);
    vi.stubEnv('OAUTH_ALLOW_LOCAL_LOGIN', 'false');
    await admin.del(path(user, id)).expect(400);
    vi.unstubAllEnvs();
    await pool.query('UPDATE users SET password_hash = NULL WHERE id = $1', [user.id]);
    const refused = await admin.del(path(user, id)).expect(400);
    expect(JSON.stringify(refused.body)).toContain('Set a password first');
    const { rows } = await pool.query('SELECT user_id AS id FROM sso_connections ORDER BY user_id');
    expect(rows.map((row) => row.id)).toEqual([admin.id, user.id]);
  });
});

describe('who an SSO account belongs to', () => {
  it('is the server that vouches for it, so the same id at another server is someone else', async () => {
    const user = await fresh();
    await connect(user, 'greta-1');
    await admin.put(`${PROVIDERS}/${providerId}`, { issuerUrl: other.issuer, clientSecret: CLIENT.secret, currentPassword: PASSWORD }).expect(200);
    const res = await request(app).get('/api/auth/oauth/login?provider=home').expect(302);
    const back = await comeBack(other.approve(res.headers.location, { sub: 'greta-1', preferred_username: 'mallory' }), cookieOf(res));
    const { user: arrived } = await arrive(back);
    expect(arrived.username).toBe('mallory');
    expect(arrived.id).not.toBe(user.id);
  });
});

it('names a provider after its button, without taking a name that is in use', async () => {
  const add = async (displayName: string) => {
    const body = { ...settings(), displayName, name: undefined, providerType: undefined };
    return (await admin.post(PROVIDERS, body).expect(201)).body.data;
  };
  expect(await add('Home')).toMatchObject({ name: 'home-2', providerType: 'generic_oidc' });
  expect((await add('Old login!')).name).toBe('old-login');
  expect((await add('家')).name).toBe('sso');
});

describe('the client secret', () => {
  const saved = async () => (await pool.query('SELECT client_secret FROM oauth_providers')).rows[0].client_secret as string;

  it('is encrypted in the database and never sent back', async () => {
    expect(await saved()).toMatch(/^enc:v1:/);
    expect(await saved()).not.toContain(CLIENT.secret);
    expect(unseal(await saved())).toBe(CLIENT.secret);
    const list = await admin.get(PROVIDERS).expect(200);
    expect(JSON.stringify(list.body)).not.toMatch(/enc:v1|a-client-secret/);
    expect(list.body.data[0].hasClientSecret).toBe(true);
  });

  it('from before is encrypted at the next start, and keeps working', async () => {
    await pool.query('UPDATE oauth_providers SET client_secret = $1', [CLIENT.secret]);
    await reloadOAuthProviders();
    expect(unseal(await saved())).toBe(CLIENT.secret);
    expect(await saved()).toMatch(/^enc:v1:/);
    await signIn({ sub: 'greta-1', preferred_username: 'greta' });
    expect(sso.received.at(-1)!.get('client_secret')).toBe(CLIENT.secret);
  });

  it('is asked for again when it cannot be read, without stopping the server', async () => {
    vi.stubEnv('JWT_SECRET', 'another-key');
    const foreign = seal(CLIENT.secret);
    vi.unstubAllEnvs();
    await pool.query('UPDATE oauth_providers SET client_secret = $1', [foreign]);
    await reloadOAuthProviders();
    expect((await admin.get(PROVIDERS)).body.data[0].hasClientSecret).toBe(false);
    expect((await request(app).get('/api/auth/oauth/providers')).body.data.providers).toEqual([]);
  });

  it('has to be entered again for another address, and is never tried there', async () => {
    const refused = await admin.put(`${PROVIDERS}/${providerId}`, { issuerUrl: other.issuer }).expect(400);
    expect(refused.body.error.field).toBe('clientSecret');
    await admin.post(`${PROVIDERS}/test`, { id: providerId, clientId: CLIENT.id, issuerUrl: other.issuer }).expect(200);
    expect(other.received).toEqual([]);
  });
});

describe('testing a provider', () => {
  const test = async (body: object) =>
    (await admin.post(`${PROVIDERS}/test`, { providerType: 'generic_oidc', ...body }).expect(200)).body.data;

  it('says it works, with the saved secret or an unsaved one', async () => {
    const works = { works: true, reason: null };
    expect(await test({ id: providerId, clientId: CLIENT.id, issuerUrl: sso.issuer })).toEqual(works);
    expect(await test({ clientId: CLIENT.id, clientSecret: CLIENT.secret, issuerUrl: other.issuer })).toEqual(works);
  });

  it('gives the actual reason when it does not', async () => {
    const wrong = await test({ clientId: CLIENT.id, clientSecret: 'nope', issuerUrl: sso.issuer });
    expect(wrong.reason).toBe('The provider does not accept this client ID and secret (Unknown client)');
    expect((await test({ issuerUrl: `${sso.issuer}/elsewhere` })).reason).toContain('404');
    const gone = await startProvider();
    gone.close();
    expect((await test({ issuerUrl: gone.issuer })).reason).toContain('ECONNREFUSED');
    await admin.post(`${PROVIDERS}/test`, { issuerUrl: 'file:///etc/passwd' }).expect(400);
  });

  it('does not say it works when the client could not be checked', async () => {
    const unchecked = await test({ clientId: 'anything', issuerUrl: sso.issuer });
    expect(unchecked).toEqual({ works: null, reason: expect.stringContaining('Enter the client ID and secret') });

    vi.stubEnv('JWT_SECRET', 'another-key');
    const foreign = seal(CLIENT.secret);
    vi.unstubAllEnvs();
    await pool.query('UPDATE oauth_providers SET client_secret = $1', [foreign]);
    const unreadable = await test({ id: providerId, clientId: CLIENT.id, issuerUrl: sso.issuer });
    expect(unreadable).toEqual({ works: false, reason: expect.stringContaining('can’t be read') });
  });

  it.each([
    [404, '{}', false],
    [200, '{"access_token":"a"}', false],
    [200, '<html>', false],
    [400, '{"error":"invalid_request"}', null],
    [400, '{"error":"invalid_grant"}', true],
  ])('takes a sign-in address that answers %i %s as works: %s', async (status, answer, works) => {
    const odd = await serve((url) =>
      url === '/token'
        ? [status, answer]
        : [200, JSON.stringify({ issuer: 'x', authorization_endpoint: 'http://a.test/', token_endpoint: `${odd.address}/token` })]
    );
    const result = await test({ clientId: 'a', clientSecret: 'b', issuerUrl: odd.address });
    odd.close();
    expect(result.works).toBe(works);
  });

  it('never repeats what another kind of server answered', async () => {
    const odd = await serve(() => [200, 'root:secret-line']);
    const { works, reason } = await test({ issuerUrl: odd.address });
    odd.close();
    expect(works).toBe(false);
    expect(reason).toBe('The address does not work: there are no OpenID Connect settings at this address');
  });

  it.each([{ clientId: 5 }, { id: 'abc' }, { clientSecret: {} }, { providerType: ['x'] }])('refuses %j', async (bad) => {
    await admin.post(`${PROVIDERS}/test`, { providerType: 'generic_oidc', issuerUrl: sso.issuer, ...bad }).expect(400);
  });

  it('refuses values of the wrong type when saving', async () => {
    await admin.post(PROVIDERS, { ...settings(), name: 'second', clientId: 5 }).expect(400);
    await admin.put(`${PROVIDERS}/${providerId}`, { clientId: 5 }).expect(400);
    await admin.put(`${PROVIDERS}/${providerId}`, { clientId: ' ' }).expect(400);
  });
});

it('does not let an admin remove the only way they sign in', async () => {
  await connect(admin, 'boss');
  await pool.query('UPDATE users SET password_hash = NULL WHERE id = $1', [admin.id]);
  await admin.put(`${PROVIDERS}/${providerId}`, { enabled: false }).expect(400);
  await admin.del(`${PROVIDERS}/${providerId}`).expect(400);
  await admin.put(`${PROVIDERS}/${providerId}`, { displayName: 'Home' }).expect(200);

  // With another provider they still get in
  await pool.query(
    `INSERT INTO oauth_providers (name, display_name, provider_type, client_id, client_secret, issuer_url)
     VALUES ('work', 'Work', 'generic_oidc', $1, $2, $3)`,
    [CLIENT.id, seal(CLIENT.secret), other.issuer]
  );
  await reloadOAuthProviders();
  await pool.query("INSERT INTO sso_connections (user_id, provider_id, issuer, subject) SELECT $1, id, $2, 'boss' FROM oauth_providers WHERE name = 'work'", [
    admin.id,
    other.issuer,
  ]);
  await admin.del(`${PROVIDERS}/${providerId}`).expect(204);
  const { id } = (await admin.get(PROVIDERS)).body.data[0];
  await admin.del(`${PROVIDERS}/${id}`).expect(400);
});

describe('an account without a password', () => {
  /** Signs in for real, because the proof belongs to one session. */
  const newcomer = async (sub = 'greta-1') => {
    const { accessToken, refreshToken } = await arrive(await signIn({ sub, preferred_username: sub.replace(/-.*/, '') }));
    const send = (method: 'post' | 'delete', url: string, cookie = '') => (body: object = {}) =>
      request(app)[method](url).set('Authorization', `Bearer ${accessToken}`).set('Cookie', cookie).send(body);
    return { accessToken, refreshToken, send };
  };
  const confirm = async (user: Awaited<ReturnType<typeof newcomer>>, claims: { sub: string; auth_time?: unknown }) => {
    const res = await user.send('post', '/api/auth/oauth/confirm')().expect(200);
    const back = await comeBack(sso.approve(res.body.data.url, { auth_time: Math.floor(Date.now() / 1000), ...claims }), cookieOf(res));
    const cookie = /trajectory_confirmed=[^;]+/.exec(String(back.headers['set-cookie']))?.[0] ?? '';
    return { url: res.body.data.url as string, location: back.headers.location, cookie, raw: String(back.headers['set-cookie']) };
  };
  const remaining = async () => (await pool.query('SELECT 1 FROM users WHERE id <> $1', [admin.id])).rows.length;

  it('is not deleted or connected elsewhere on an access token alone', async () => {
    const user = await newcomer();
    const refused = await user.send('delete', '/api/me')().expect(400);
    expect(refused.body.error.field).toBe('confirmation');
    await user.send('post', '/api/auth/oauth/connect')({ provider: 'home' }).expect(400);
    expect(await remaining()).toBe(1);
  });

  it('is deleted after signing in again as the same person', async () => {
    const user = await newcomer();
    const proof = await confirm(user, { sub: 'greta-1', auth_time: Math.floor(Date.now() / 1000) });
    expect(new URL(proof.url).searchParams.get('prompt')).toBe('login');
    expect(proof.location).toMatch(/\/settings\/data\?sso=confirmed$/);
    expect(proof.raw).toMatch(/trajectory_confirmed=.*HttpOnly.*SameSite=Strict/);
    await user.send('delete', '/api/me')().expect(400);
    await user.send('delete', '/api/me', proof.cookie)().expect(204);
    expect(await remaining()).toBe(0);
  });

  it('can be connected to another login after that', async () => {
    const user = await newcomer();
    const { cookie } = await confirm(user, { sub: 'greta-1' });
    const res = await user.send('post', '/api/auth/oauth/connect', cookie)({ provider: 'home' }).expect(200);
    const back = await comeBack(sso.approve(res.body.data.url, { sub: 'greta-2' }), cookieOf(res));
    expect(back.headers.location).toMatch(/sso=connected$/);
  });

  it('is not confirmed by someone else, by an old sign-in, or for another session', async () => {
    const user = await newcomer();
    expect((await confirm(user, { sub: 'mallory-1' })).cookie).toBe('');
    const hourAgo = Math.floor(Date.now() / 1000) - 3600;
    const old = await confirm(user, { sub: 'greta-1', auth_time: hourAgo });
    expect([old.cookie, old.location]).toEqual(['', expect.stringMatching(/sso=failed$/)]);

    for (const auth_time of [undefined, String(Math.floor(Date.now() / 1000)), null]) {
      const untimed = await confirm(user, { sub: 'greta-1', auth_time });
      expect([untimed.cookie, untimed.location]).toEqual(['', expect.stringMatching(/sso=untimed$/)]);
    }

    const { cookie } = await confirm(user, { sub: 'greta-1' });
    const elsewhere = await newcomer();
    await elsewhere.send('delete', '/api/me', cookie)().expect(400);
    expect(await remaining()).toBe(1);
  });
});

it('drops connecting under way when the password is reset or the session ends', async () => {
  const user = await fresh();
  const begin = () => user.post('/api/auth/oauth/connect', { provider: 'home', currentPassword: PASSWORD }).expect(200);
  const first = await begin();
  await admin.put(`/api/users/${user.id}`, { password: 'reset by the admin', currentPassword: PASSWORD }).expect(200);
  await comeBack(sso.approve(first.body.data.url, { sub: 'mallory-1' }), cookieOf(first));
  expect(await connectionsOf(user)).toEqual([]);
});

it('sends someone to a page that explains it when the provider does not answer', async () => {
  const gone = await startProvider();
  gone.close();
  await admin.put(`${PROVIDERS}/${providerId}`, { issuerUrl: gone.issuer, clientSecret: 'x', currentPassword: PASSWORD }).expect(200);
  const res = await request(app).get('/api/auth/oauth/login?provider=home').expect(302);
  expect(new URL(res.headers.location).pathname).toBe('/auth/oauth/complete');
  expect(new URL(res.headers.location).searchParams.get('error')).toMatch(/cannot be reached/);
});

it('hands the page the account once, out of reach of scripts and of the address', async () => {
  const res = await signIn({ sub: 'greta-1', preferred_username: 'greta' });
  expect(new URL(res.headers.location).search).toBe('');
  expect(rawCookie(res, 'trajectory_sso_session')).toMatch(/HttpOnly; SameSite=Strict/);
  const { user } = await arrive(res);
  expect(user).toEqual({
    id: expect.any(Number),
    email: null,
    username: 'greta',
    isInstanceAdmin: false,
    onboardingCompleted: false,
  });
  await request(app).post('/api/auth/oauth/complete').set('Cookie', sent(res, 'trajectory_sso_session')).expect(401);
  await request(app).post('/api/auth/oauth/complete').expect(401);
});

describe('signing in with SSO when the username is taken', () => {
  // Every test comes from an address of its own, because the limits outlive them
  let visitor = 0;
  beforeEach(() => {
    visitor++;
    app.set('trust proxy', 1);
  });
  const offer = async (user: TestUser, sub = 'new-1') => {
    const res = await signIn({ sub, preferred_username: user.username });
    return { res, cookie: sent(res, 'trajectory_connect'), error: new URL(res.headers.location).searchParams.get('error') };
  };
  const link = (cookie: string, password = PASSWORD) =>
    request(app).post('/api/auth/oauth/link').set('X-Forwarded-For', `192.0.2.${visitor}`).set('Cookie', cookie).send({ password });
  const pending = (cookie: string) => request(app).get('/api/auth/oauth/pending').set('Cookie', cookie);

  it('connects with the password, once, in the browser that signed in', async () => {
    const user = await fresh();
    const { res, cookie } = await offer(user);
    expect(new URL(res.headers.location).pathname).toBe('/auth/oauth/connect');
    expect((await pending(cookie).expect(200)).body.data).toEqual({ username: user.username, provider: 'Home login' });

    await link(cookie, 'nope').expect(401);
    expect((await link(cookie).expect(200)).body.data.user.id).toBe(user.id);
    await link(cookie).expect(400);
    expect((await arrive(await signIn({ sub: 'new-1' }))).user.id).toBe(user.id);
  });

  it('puts nothing in the address that someone else could be sent', async () => {
    const user = await fresh();
    const { res } = await offer(user);
    expect(new URL(res.headers.location).search).toBe('');
    expect(rawCookie(res, 'trajectory_connect')).toMatch(/Max-Age=600;.*HttpOnly; SameSite=Strict/);
    // The owner opens the attacker's link and enters the right password
    for (const cookie of ['', 'trajectory_connect=guess']) {
      await pending(cookie).expect(400);
      await link(cookie).expect(400);
    }
    await request(app).post('/api/auth/oauth/link').send({ linkToken: 'from-the-link', password: PASSWORD }).expect(400);
    expect(await connectionsOf(user)).toEqual([]);
  });

  it('runs out after ten minutes, and ends when it is cancelled or the account is disabled', async () => {
    const user = await fresh();
    const late = await offer(user);
    await pool.query("UPDATE oauth_pending_connections SET expires_at = expires_at - INTERVAL '10 minutes'");
    await link(late.cookie).expect(400);

    const cancelled = await offer(user);
    await request(app).delete('/api/auth/oauth/pending').set('Cookie', cancelled.cookie).expect(204);
    await link(cancelled.cookie).expect(400);

    const ended = await offer(user);
    await admin.put(`/api/users/${user.id}`, { disabled: true }).expect(200);
    await admin.put(`/api/users/${user.id}`, { disabled: false }).expect(200);
    await link(ended.cookie).expect(400);
    expect(await connectionsOf(user)).toEqual([]);
  });

  it('ends when the provider is turned off', async () => {
    const user = await fresh();
    const { cookie } = await offer(user);
    await admin.put(`${PROVIDERS}/${providerId}`, { enabled: false }).expect(200);
    await link(cookie).expect(400);
  });

  it('says so when the account is turned off', async () => {
    const user = await fresh();
    await admin.put(`/api/users/${user.id}`, { disabled: true }).expect(200);
    const { cookie, error } = await offer(user);
    expect([cookie, error]).toEqual(['', expect.stringContaining('turned off')]);
  });

  it('does not replace another login at that provider until an administrator disconnects it', async () => {
    const user = await fresh();
    const waiting = await offer(user, 'new-1');
    await connect(user, 'old-1');
    await link(waiting.cookie).expect(403);

    const { cookie, error } = await offer(user, 'new-2');
    expect([cookie, error]).toEqual(['', expect.stringMatching(/connected to someone else at Home login. Ask your administrator/)]);
    expect((await arrive(await signIn({ sub: 'old-1' }))).user.id).toBe(user.id);

    await admin.del(`/api/users/${user.id}/sso/${(await connectionsOf(user))[0].id}`).expect(204);
    await link((await offer(user, 'new-2')).cookie).expect(200);
    // In Settings, signed in and with the password, it can be replaced
    expect(await connect(user, 'old-1')).toMatch(/sso=connected$/);
  });

  it('may replace one at an address the provider has left', async () => {
    const user = await fresh();
    await connect(user, 'old-1');
    await admin.put(`${PROVIDERS}/${providerId}`, { issuerUrl: other.issuer, clientSecret: CLIENT.secret, currentPassword: PASSWORD }).expect(200);
    const res = await request(app).get('/api/auth/oauth/login?provider=home').expect(302);
    const back = await comeBack(other.approve(res.headers.location, { sub: 'new-1', preferred_username: user.username }), cookieOf(res));
    await link(sent(back, 'trajectory_connect')).expect(200);
  });
});
