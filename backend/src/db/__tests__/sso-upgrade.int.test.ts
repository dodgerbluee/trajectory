/** Upgrades a database in which each person had one single sign-on connection, in columns of users. */

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import { resolveOAuthUser } from '../../routers/oauth.js';
import { reloadOAuthProviders } from '../../features/auth/service/oauth/index.js';
import { pool } from '../connection.js';
import { runMigrations } from '../migrations.js';

const MIGRATION = '20270101-000003-sso-connections.sql';
const HOME = 'https://home.example.com';
const WORK = 'https://work.example.com/app';
const ENV = 'https://env.example.com';

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  await pool.query('TRUNCATE users, oauth_providers RESTART IDENTITY CASCADE');
  await pool.query('DROP TABLE IF EXISTS sso_connections');
  await pool.query('DELETE FROM migrations WHERE name = $1', [MIGRATION]);
  await pool.query(`
    ALTER TABLE users ADD COLUMN oauth_provider VARCHAR(100), ADD COLUMN oauth_provider_id VARCHAR(255), ADD COLUMN oauth_issuer TEXT;
    CREATE UNIQUE INDEX idx_users_oauth_identity_unique ON users (oauth_provider, COALESCE(oauth_issuer, ''), oauth_provider_id)
      WHERE oauth_provider IS NOT NULL AND oauth_provider_id IS NOT NULL;
    ALTER TABLE oauth_states DROP COLUMN provider_id, ADD COLUMN provider_name VARCHAR(100);
    ALTER TABLE oauth_pending_connections DROP COLUMN provider_id, ADD COLUMN provider_name VARCHAR(100) NOT NULL;
    INSERT INTO oauth_states (state, code_verifier, nonce, provider_name) VALUES ('s', 'v', 'n', 'home');`);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await reloadOAuthProviders();
});

const provider = async (name: string, address: string, enabled = true) =>
  (
    await pool.query(
      `INSERT INTO oauth_providers (name, display_name, provider_type, client_id, client_secret, issuer_url, enabled)
       VALUES ($1, $1, 'generic_oidc', 'id', 'secret', $2, $3) RETURNING id`,
      [name, address, enabled]
    )
  ).rows[0].id as number;
const person = async (username: string, name: string | null, issuer: string | null, subject: string | null) =>
  (
    await pool.query('INSERT INTO users (username, oauth_provider, oauth_issuer, oauth_provider_id) VALUES ($1, $2, $3, $4) RETURNING id', [
      username,
      name,
      issuer,
      subject,
    ])
  ).rows[0].id as number;
const withEnv = (issuer = `${ENV}/`) => {
  vi.stubEnv('OAUTH_PROVIDER', 'Authentik');
  vi.stubEnv('OAUTH_CLIENT_ID', 'id');
  vi.stubEnv('OAUTH_CLIENT_SECRET', 'secret');
  vi.stubEnv('OAUTH_ISSUER_URL', issuer);
};
const upgrade = async () => {
  await runMigrations();
  await reloadOAuthProviders();
};
const connections = async () =>
  (
    await pool.query(
      `SELECT u.username, p.name AS provider, c.subject FROM sso_connections c
       JOIN users u ON u.id = c.user_id LEFT JOIN oauth_providers p ON p.id = c.provider_id ORDER BY u.id, c.provider_id`
    )
  ).rows.map((row) => `${row.username} ${row.provider} ${row.subject}`);
const signsInAs = async (name: string, id: string) =>
  (await resolveOAuthUser(name, { id, username: `new-${id}`, email: null, displayName: null, groups: [] })) as { id: number };

it('moves every connection that works, and drops those of providers that are gone', async () => {
  withEnv();
  await provider('home', ` ${HOME}/.well-known/openid-configuration/ `);
  await provider('work', `${WORK}//`, false);
  const ids = {
    greta: await person('greta', 'home', HOME, '1'),
    // Never started since issuers were stored
    nora: await person('nora', 'work', null, '1'),
    env: await person('env', 'authentik', ENV, '1'),
    oldEnv: await person('old-env', 'authentik', null, '2'),
  };
  await person('gone', 'removed', 'https://gone.example.com', '1');
  await person('plain', null, null, null);

  await pool.query(
    `INSERT INTO oauth_pending_connections (token_hash, user_id, provider_name, issuer, subject, expires_at)
     VALUES ('t', $1, 'home', $2, '9', NOW() + INTERVAL '1 minute')`,
    [ids.greta, HOME]
  );

  await upgrade();
  expect((await pool.query('SELECT 1 FROM oauth_states UNION ALL SELECT 1 FROM oauth_pending_connections')).rows).toEqual([]);
  expect(await connections()).toEqual(['greta home 1', 'nora work 1', 'env null 1', 'old-env null 2']);
  const { rows } = await pool.query('SELECT 1 FROM sso_connections WHERE connected_at IS NOT NULL OR last_used_at IS NOT NULL');
  expect(rows).toEqual([]);
  const columns = await pool.query("SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name LIKE 'oauth%'");
  expect(columns.rows).toEqual([]);

  expect((await signsInAs('home', '1')).id).toBe(ids.greta);
  expect((await signsInAs('authentik', '1')).id).toBe(ids.env);
  expect((await signsInAs('authentik', '2')).id).toBe(ids.oldEnv);

  // A later start, and the file run by hand, change nothing
  const before = await connections();
  await upgrade();
  await pool.query('DELETE FROM migrations WHERE name = $1', [MIGRATION]);
  await upgrade();
  expect(await connections()).toEqual(before);
});

it('keeps people who connected to a removed provider, when another has the same address', async () => {
  const home = await provider('home-2', HOME);
  const twin = await provider('twin', HOME);
  // Both had the id 1 there. Each provider let in its own person, or else the oldest account.
  const old = await person('old', 'home', HOME, '1');
  const own = await person('own', 'twin', HOME, '1');
  await upgrade();
  expect((await signsInAs('home-2', '1')).id).toBe(old);
  expect((await signsInAs('twin', '1')).id).toBe(own);
  expect(home).toBeLessThan(twin);
});

it('gives a provider’s row its people, and not the environment variables with the same identifier', async () => {
  withEnv(HOME);
  await provider('authentik', HOME);
  await person('greta', 'authentik', HOME, '1');
  await upgrade();
  expect(await connections()).toEqual(['greta authentik 1']);
});

it('keeps connections to the environment’s provider while it is not set, without showing them', async () => {
  withEnv();
  await person('env', 'authentik', ENV, '1');
  await upgrade();
  vi.unstubAllEnvs();
  await upgrade();
  expect(await connections()).toEqual(['env null 1']);
  withEnv();
  await reloadOAuthProviders();
  const { body } = await request(createApp()).get('/api/auth/oauth/providers').expect(200);
  expect(body.data.providers).toEqual([{ name: 'authentik', displayName: 'Authentik' }]);
  expect(await signsInAs('authentik', '1')).toMatchObject({ username: 'env' });
});
