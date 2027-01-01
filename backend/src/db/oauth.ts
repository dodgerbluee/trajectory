/**
 * OAuth-related database queries: state records, OAuth user lookup/creation,
 * and provider configuration CRUD.
 */

import { isSealed, seal } from '../features/auth/service/secret-box.js';
import { pool, query, type Queryable } from './connection.js';

export interface OAuthStateRow {
  state: string;
  code_verifier: string;
  nonce: string;
  redirect_uri: string | null;
  provider_name: string | null;
  link_user_id: number | null;
  session_id: number | null;
  confirms: boolean;
  started_at: Date;
}

export interface StoredOAuthState {
  codeVerifier: string;
  nonce: string;
  redirectUri: string | null;
  providerName: string | null;
  /** The signed-in user who is connecting SSO, or null for a sign-in. */
  linkUserId: number | null;
  sessionId: number | null;
  /** They are not connecting SSO, but showing that the account is theirs. */
  confirms: boolean;
  startedAt: Date;
}

/** The signed-in user a trip to the provider is for. */
export interface SsoErrand {
  userId: number;
  sessionId: number | null;
  confirms: boolean;
}

const OAUTH_STATE_TTL_MINUTES = 10;

export async function createOAuthState(
  state: string,
  codeVerifier: string,
  nonce: string,
  redirectUri: string,
  providerName: string,
  errand: SsoErrand | null = null
): Promise<void> {
  await cleanExpiredOAuthStates();
  await query(
    `INSERT INTO oauth_states (state, code_verifier, nonce, redirect_uri, provider_name, link_user_id, session_id, confirms)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [state, codeVerifier, nonce, redirectUri, providerName, errand?.userId ?? null, errand?.sessionId ?? null, errand?.confirms ?? false]
  );
}

/**
 * Atomically delete and return the state row. Single-use: a second call with
 * the same state returns null. Expired rows are treated as missing.
 */
export async function consumeOAuthState(state: string): Promise<StoredOAuthState | null> {
  const result = await query<OAuthStateRow>(
    `DELETE FROM oauth_states
     WHERE state = $1 AND created_at > NOW() - INTERVAL '${OAUTH_STATE_TTL_MINUTES} minutes'
     RETURNING state, code_verifier, nonce, redirect_uri, provider_name, link_user_id, session_id, confirms,
       clock_timestamp() - (NOW()::timestamp - created_at) AS started_at`,
    [state]
  );
  if (result.rows.length === 0) return null;
  const row = result.rows[0];
  return {
    codeVerifier: row.code_verifier,
    nonce: row.nonce,
    redirectUri: row.redirect_uri,
    providerName: row.provider_name,
    linkUserId: row.link_user_id,
    sessionId: row.session_id,
    confirms: row.confirms,
    startedAt: row.started_at,
  };
}

async function cleanExpiredOAuthStates(): Promise<void> {
  await query(
    `DELETE FROM oauth_states WHERE created_at <= NOW() - INTERVAL '${OAUTH_STATE_TTL_MINUTES} minutes'`
  );
}

const USER_COLUMNS = `id, email, username, password_hash, is_instance_admin,
  disabled, oauth_provider, oauth_issuer, oauth_provider_id, onboarding_completed`;

export interface OAuthUserRow {
  id: number;
  email: string | null;
  username: string;
  password_hash: string | null;
  is_instance_admin: boolean;
  disabled: boolean;
  oauth_provider: string | null;
  oauth_issuer: string | null;
  oauth_provider_id: string | null;
  onboarding_completed: boolean;
}

/** Who someone is at a provider. The issuer is the server that vouches for them, `provider` only its name here. */
export interface OAuthIdentity {
  provider: string;
  issuer: string;
  subject: string;
}

export async function getUserByOAuthId(
  { provider, issuer, subject }: OAuthIdentity,
  db: Queryable = pool
): Promise<OAuthUserRow | null> {
  const result = await db.query<OAuthUserRow>(
    `SELECT ${USER_COLUMNS} FROM users WHERE oauth_issuer = $1 AND oauth_provider_id = $2
     ORDER BY oauth_provider = $3 DESC, id LIMIT 1`,
    [issuer, subject, provider]
  );
  return result.rows[0] ?? null;
}

export async function getUserByEmailForOAuth(email: string): Promise<OAuthUserRow | null> {
  const result = await query<OAuthUserRow>(
    `SELECT ${USER_COLUMNS} FROM users WHERE email = $1`,
    [email.toLowerCase()]
  );
  return result.rows[0] ?? null;
}

export async function getUserByUsernameForOAuth(username: string): Promise<OAuthUserRow | null> {
  const result = await query<OAuthUserRow>(
    `SELECT ${USER_COLUMNS} FROM users WHERE LOWER(username) = LOWER($1)`,
    [username]
  );
  return result.rows[0] ?? null;
}

/** False when the account was disabled, or got another password than the one that was checked. */
export async function linkOAuthToUser(
  db: Queryable,
  userId: number,
  { provider, issuer, subject }: OAuthIdentity,
  passwordHash?: string
): Promise<boolean> {
  const linked = await db.query(
    `UPDATE users SET oauth_provider = $1, oauth_issuer = $2, oauth_provider_id = $3
     WHERE id = $4 AND NOT disabled AND ($5::text IS NULL OR password_hash = $5)`,
    [provider, issuer, subject, userId, passwordHash ?? null]
  );
  return !!linked.rowCount;
}

export async function unlinkOAuth(userId: number, db: Queryable = pool): Promise<void> {
  await db.query('UPDATE users SET oauth_provider = NULL, oauth_issuer = NULL, oauth_provider_id = NULL WHERE id = $1', [userId]);
}

/** Accounts from before issuers were stored belong to the one their provider has now. */
export async function fillInIssuer(provider: string, issuer: string): Promise<void> {
  await query('UPDATE users SET oauth_issuer = $1 WHERE oauth_provider = $2 AND oauth_issuer IS NULL', [issuer, provider]);
}

/** Encrypt secrets that were saved before they were encrypted. */
export async function sealSavedSecrets(): Promise<void> {
  for (const row of await getAllOAuthProviders()) {
    if (!row.client_secret || isSealed(row.client_secret)) continue;
    await query('UPDATE oauth_providers SET client_secret = $1 WHERE id = $2 AND client_secret = $3', [
      seal(row.client_secret),
      row.id,
      row.client_secret,
    ]);
  }
}

export async function createOAuthUser(db: Queryable, params: {
  username: string;
  email: string | null;
  displayName: string | null;
  identity: OAuthIdentity;
  isInstanceAdmin: boolean;
}): Promise<OAuthUserRow> {
  const { username, email, displayName, identity, isInstanceAdmin } = params;
  const result = await db.query<OAuthUserRow>(
    `INSERT INTO users (username, email, oauth_provider, oauth_issuer, oauth_provider_id, is_instance_admin, email_verified, display_name)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING ${USER_COLUMNS}`,
    [username, email?.toLowerCase() ?? null, identity.provider, identity.issuer, identity.subject, isInstanceAdmin, !!email, displayName?.slice(0, 255) ?? null]
  );
  return result.rows[0];
}

export async function getUserById(id: number): Promise<OAuthUserRow | null> {
  const result = await query<OAuthUserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
  return result.rows[0] ?? null;
}

export async function updateLastLogin(userId: number): Promise<void> {
  await query(
    'UPDATE users SET last_login_at = NOW(), failed_login_attempts = 0, locked_until = NULL WHERE id = $1',
    [userId]
  );
}

export interface OAuthProviderRow {
  id: number;
  name: string;
  display_name: string;
  provider_type: string;
  client_id: string;
  /** Encrypted. Read it with `unseal`. */
  client_secret: string;
  issuer_url: string;
  scopes: string;
  auto_register: boolean;
  enabled: boolean;
  created_at: Date;
  updated_at: Date;
}

export async function getAllOAuthProviders(): Promise<OAuthProviderRow[]> {
  const result = await query<OAuthProviderRow>('SELECT * FROM oauth_providers ORDER BY id');
  return result.rows;
}

export async function getOAuthProviderById(id: number): Promise<OAuthProviderRow | null> {
  const result = await query<OAuthProviderRow>('SELECT * FROM oauth_providers WHERE id = $1', [id]);
  return result.rows[0] ?? null;
}

/**
 * A short name for links and for the accounts of a provider, made from the name on its button. Skips
 * names of accounts from before issuers were stored: they would become accounts of this provider.
 */
export async function newProviderName(displayName: string): Promise<string> {
  const base = displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-|-$/g, '') || 'sso';
  const { rows } = await query<{ name: string }>(
    'SELECT name FROM oauth_providers UNION SELECT oauth_provider FROM users WHERE oauth_provider IS NOT NULL AND oauth_issuer IS NULL'
  );
  const taken = new Set(rows.map((row) => row.name.toLowerCase()));
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base}-${n}`;
  return name;
}

export async function createOAuthProviderRow(input: {
  name: string;
  displayName: string;
  providerType: string;
  clientId: string;
  clientSecret: string;
  issuerUrl: string;
  scopes: string;
  autoRegister: boolean;
  enabled: boolean;
}): Promise<OAuthProviderRow> {
  const result = await query<OAuthProviderRow>(
    `INSERT INTO oauth_providers
       (name, display_name, provider_type, client_id, client_secret, issuer_url, scopes, auto_register, enabled)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      input.name,
      input.displayName,
      input.providerType,
      input.clientId,
      seal(input.clientSecret),
      input.issuerUrl,
      input.scopes,
      input.autoRegister,
      input.enabled,
    ]
  );
  return result.rows[0];
}

export async function updateOAuthProviderRow(
  id: number,
  input: {
    displayName?: string;
    providerType?: string;
    clientId?: string;
    clientSecret?: string;
    issuerUrl?: string;
    scopes?: string;
    autoRegister?: boolean;
    enabled?: boolean;
  }
): Promise<OAuthProviderRow | null> {
  const fields: string[] = [];
  const values: unknown[] = [];
  const map: Record<string, string> = {
    displayName: 'display_name',
    providerType: 'provider_type',
    clientId: 'client_id',
    clientSecret: 'client_secret',
    issuerUrl: 'issuer_url',
    scopes: 'scopes',
    autoRegister: 'auto_register',
    enabled: 'enabled',
  };
  for (const [key, column] of Object.entries(map)) {
    const value = (input as Record<string, unknown>)[key];
    if (value !== undefined) {
      // Skip secret if it's empty (allows updates that don't rotate the secret)
      if (key === 'clientSecret' && value === '') continue;
      fields.push(`${column} = $${fields.length + 1}`);
      values.push(key === 'clientSecret' ? seal(String(value)) : value);
    }
  }
  if (fields.length === 0) {
    return getOAuthProviderById(id);
  }
  values.push(id);
  const result = await query<OAuthProviderRow>(
    `UPDATE oauth_providers SET ${fields.join(', ')} WHERE id = $${fields.length + 1} RETURNING *`,
    values
  );
  return result.rows[0] ?? null;
}

export async function deleteOAuthProviderRow(id: number): Promise<boolean> {
  const result = await query('DELETE FROM oauth_providers WHERE id = $1', [id]);
  return (result.rowCount ?? 0) > 0;
}
