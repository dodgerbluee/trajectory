import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { pool } from '../../db/connection.js';
import { signLinkToken } from '../../features/auth/service/auth.js';
import { reloadOAuthProviders } from '../../features/auth/service/oauth/index.js';
import { app, createUser, PASSWORD } from '../../test/helpers.js';
import { resolveOAuthUser } from '../oauth.js';

const ISSUER = 'https://sso.example.com';
const identity = { id: 'sso-1', username: 'greta', email: 'greta@example.com', name: 'Greta' } as never;

beforeEach(async () => {
  await pool.query('TRUNCATE users, oauth_states RESTART IDENTITY CASCADE');
  vi.stubEnv('OAUTH_PROVIDER', 'generic_oidc');
  vi.stubEnv('OAUTH_CLIENT_ID', 'id');
  vi.stubEnv('OAUTH_CLIENT_SECRET', 'not-real');
  vi.stubEnv('OAUTH_ISSUER_URL', `${ISSUER}/`);
  await reloadOAuthProviders();
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await reloadOAuthProviders();
});

describe('signing in with SSO', () => {
  it('cannot claim a new server while password sign-in is on', async () => {
    await expect(resolveOAuthUser('generic_oidc', identity)).rejects.toThrow(/setup code/);
  });

  it('makes the first user the admin when SSO is the only way in', async () => {
    vi.stubEnv('OAUTH_ALLOW_LOCAL_LOGIN', 'false');
    expect(await resolveOAuthUser('generic_oidc', identity)).toMatchObject({ isInstanceAdmin: true });
    expect(await resolveOAuthUser('generic_oidc', identity)).toMatchObject({ username: 'greta' });
  });

  it('creates ordinary accounts after that', async () => {
    await createUser();
    expect(await resolveOAuthUser('generic_oidc', identity)).toMatchObject({ isInstanceAdmin: false });
  });

  it.each(['email', 'username'])('asks for the password when an account has the same %s', async (field) => {
    const user = await createUser({ admin: true });
    const value = field === 'email' ? `${user.username}@example.com` : user.username;
    const result = await resolveOAuthUser('generic_oidc', { ...(identity as object), [field]: value } as never);
    expect(result).toMatchObject({ linkRequired: true, existingUser: { id: user.id } });
  });

  it('never takes over an account without a password', async () => {
    await pool.query("INSERT INTO users (username, oauth_provider, oauth_provider_id) VALUES ('greta', 'other', '9')");
    await expect(resolveOAuthUser('generic_oidc', identity)).rejects.toThrow(/another sign-in/);
  });

  it('asks for the password again when the provider gives out a new id', async () => {
    const user = await createUser();
    await pool.query("UPDATE users SET oauth_provider = 'generic_oidc', oauth_provider_id = 'old' WHERE id = $1", [user.id]);
    const result = await resolveOAuthUser('generic_oidc', { ...(identity as object), username: user.username } as never);
    expect(result).toMatchObject({ linkRequired: true });
  });

  it('refuses to link a locked account, and counts failures towards the lock', async () => {
    const user = await createUser();
    const linkToken = signLinkToken({ providerName: 'generic_oidc', issuer: ISSUER, oauthId: 'sso-1', targetUserId: user.id });
    const link = (password: string) => request(app).post('/api/auth/oauth/link').send({ linkToken, password });
    await pool.query('UPDATE users SET failed_login_attempts = 9 WHERE id = $1', [user.id]);
    await link('nope').expect(401);
    await link(PASSWORD).expect(401);
  });

  it('links after the right password only', async () => {
    const user = await createUser();
    const linkToken = signLinkToken({ providerName: 'generic_oidc', issuer: ISSUER, oauthId: 'sso-1', targetUserId: user.id });
    const link = (body: object) => request(app).post('/api/auth/oauth/link').send(body);
    await link({ linkToken, password: 'nope' }).expect(401);
    await link({ linkToken: 'forged', password: PASSWORD }).expect(400);
    await link({ linkToken, password: PASSWORD }).expect(200);
    expect(await resolveOAuthUser('generic_oidc', identity)).toMatchObject({ id: user.id });
  });

  it('refuses a callback in a browser that did not start the sign-in', async () => {
    await pool.query(
      "INSERT INTO oauth_states (state, code_verifier, nonce, provider_name) VALUES ('abc', 'v', 'n', 'generic_oidc')"
    );
    const res = await request(app).get('/api/auth/oauth/callback?code=x&state=abc').expect(302);
    expect(decodeURIComponent(res.headers.location)).toContain('Invalid or expired login session');
    const { rows } = await pool.query('SELECT 1 FROM oauth_states');
    expect(rows).toHaveLength(1);
  });
});

it('turns password sign-in off on the server, not just in the page', async () => {
  const user = await createUser();
  vi.stubEnv('OAUTH_ALLOW_LOCAL_LOGIN', 'false');
  await request(app).post('/api/auth/login').send({ username: user.username, password: PASSWORD }).expect(403);
});
