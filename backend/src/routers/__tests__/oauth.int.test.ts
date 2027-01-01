import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { pool } from '../../db/connection.js';
import { hashToken } from '../../features/auth/service/auth.js';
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
    expect(result).toEqual({ connect: user.id });
  });

  it('never takes over an account without a password', async () => {
    await pool.query("INSERT INTO users (username) VALUES ('greta')");
    await expect(resolveOAuthUser('generic_oidc', identity)).rejects.toThrow(/another sign-in/);
  });

  it('does not connect a new id from the same provider while the old one is connected', async () => {
    const user = await createUser();
    await pool.query("INSERT INTO sso_connections (user_id, issuer, subject) VALUES ($1, $2, 'old')", [user.id, ISSUER]);
    const again = () => resolveOAuthUser('generic_oidc', { ...(identity as object), username: user.username } as never);
    await expect(again()).rejects.toThrow(/ask your administrator/i);
    // One made at an address the provider no longer has lets nobody in, so it is not in the way
    await pool.query("UPDATE sso_connections SET issuer = 'https://before.example.com'");
    expect(await again()).toEqual({ connect: user.id });
  });

  /** As the callback leaves it, for a login that waits for the account's password. */
  const waiting = async (userId: number) => {
    await pool.query(
      `INSERT INTO oauth_pending_connections (token_hash, user_id, issuer, subject, expires_at)
       VALUES ($1, $2, $3, 'sso-1', NOW() + INTERVAL '1 minute')`,
      [hashToken('token'), userId, ISSUER]
    );
    return (password: string) =>
      request(app).post('/api/auth/oauth/link').set('Cookie', 'trajectory_connect=token').send({ password });
  };

  it('refuses to connect a locked account, and counts failures towards the lock', async () => {
    const user = await createUser();
    const link = await waiting(user.id);
    await pool.query('UPDATE users SET failed_login_attempts = 9 WHERE id = $1', [user.id]);
    await link('nope').expect(401);
    await link(PASSWORD).expect(401);
  });

  it('connects once when two answers arrive together', async () => {
    const user = await createUser();
    const link = await waiting(user.id);
    const both = await Promise.all([link(PASSWORD), link(PASSWORD)]);
    expect(both.map((res) => res.status).sort()).toEqual([200, 400]);
    expect(await resolveOAuthUser('generic_oidc', identity)).toMatchObject({ id: user.id });
  });

  it('refuses a callback in a browser that did not start the sign-in', async () => {
    await pool.query(
      "INSERT INTO oauth_states (state, code_verifier, nonce) VALUES ('abc', 'v', 'n')"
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
  await request(app).post('/api/auth/login').send({ username: user.username, password: PASSWORD }).expect(401);
});
