/**
 * Who signs in with which single sign-on provider. People can connect several, each once.
 *
 * A connection is a provider, its address when the connection was made, and its id for the person. A
 * provider only vouches for connections made at the address it has now: others don't sign anyone in and
 * are left out of every list here.
 */

import { pool, transaction, type Queryable } from '../../../db/connection.js';
import type { OAuthProviderRow, OAuthUserRow } from '../../../db/oauth.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../../middleware/error-handler.js';
import type { BaseProvider } from './oauth/BaseProvider.js';
import { issuerOf } from './oauth/addresses.js';
import { getProviderById, isLocalLoginAllowedWithout } from './oauth/index.js';

/** Who someone is at a provider. */
export interface SsoIdentity {
  /** Null for the provider from OAUTH_PROVIDER, which has no row. */
  providerId: number | null;
  issuer: string;
  subject: string;
}

export const identityOf = (provider: BaseProvider, subject: string): SsoIdentity => ({
  providerId: provider.id,
  issuer: issuerOf(provider.issuerUrl),
  subject,
});

/** Use with parameters $1 to $3 from `identityValues`. */
const IS_IDENTITY = 'c.provider_id IS NOT DISTINCT FROM $1::int AND c.issuer = $2 AND c.subject = $3';
const identityValues = ({ providerId, issuer, subject }: SsoIdentity) => [providerId, issuer, subject];

/** What the pages show of a connection. */
export interface SsoConnection {
  id: number;
  providerId: number | null;
  /** The provider's identifier, as in links. */
  provider: string;
  displayName: string;
  /** False while an administrator has turned the provider off. */
  enabled: boolean;
  /** Null for connections from before this was recorded. */
  connectedAt: string | null;
  lastUsedAt: string | null;
}

interface ConnectionRow {
  id: number;
  user_id: number;
  provider_id: number | null;
  issuer: string;
  connected_at: Date | null;
  last_used_at: Date | null;
  name: string | null;
  display_name: string | null;
  enabled: boolean | null;
  issuer_url: string | null;
}

/** The connections of these people, or of everyone, by user id. In the order the providers were added. */
export async function connectionsByUser(userIds?: number[], db: Queryable = pool): Promise<Map<number, SsoConnection[]>> {
  const { rows } = await db.query<ConnectionRow>(
    `SELECT c.id, c.user_id, c.provider_id, c.issuer, c.connected_at, c.last_used_at,
       p.name, p.display_name, p.enabled, p.issuer_url
     FROM sso_connections c LEFT JOIN oauth_providers p ON p.id = c.provider_id
     WHERE $1::int[] IS NULL OR c.user_id = ANY($1)
     ORDER BY c.provider_id NULLS LAST`,
    [userIds ?? null]
  );
  const fromEnv = getProviderById(null);
  const found = new Map<number, SsoConnection[]>();
  for (const row of rows) {
    const provider =
      row.provider_id !== null
        ? { name: row.name!, displayName: row.display_name!, enabled: row.enabled!, issuerUrl: row.issuer_url! }
        : fromEnv && { name: fromEnv.name, displayName: fromEnv.displayName, enabled: true, issuerUrl: fromEnv.issuerUrl };
    if (!provider || issuerOf(provider.issuerUrl) !== row.issuer) continue;
    const connection: SsoConnection = {
      id: row.id,
      providerId: row.provider_id,
      provider: provider.name,
      displayName: provider.displayName,
      enabled: provider.enabled,
      connectedAt: row.connected_at?.toISOString() ?? null,
      lastUsedAt: row.last_used_at?.toISOString() ?? null,
    };
    found.set(row.user_id, [...(found.get(row.user_id) ?? []), connection]);
  }
  return found;
}

export async function connectionsOf(userId: number, db: Queryable = pool): Promise<SsoConnection[]> {
  return (await connectionsByUser([userId], db)).get(userId) ?? [];
}

/** Whether people can sign in with it right now: it is on, and its settings can be read. */
export const isUsable = ({ providerId }: SsoConnection): boolean => getProviderById(providerId) !== null;

export async function getUserByIdentity(identity: SsoIdentity, db: Queryable = pool): Promise<OAuthUserRow | null> {
  const result = await db.query<OAuthUserRow>(
    `SELECT u.id, u.email, u.username, u.password_hash, u.is_instance_admin, u.disabled, u.onboarding_completed
     FROM sso_connections c JOIN users u ON u.id = c.user_id WHERE ${IS_IDENTITY}`,
    identityValues(identity)
  );
  return result.rows[0] ?? null;
}

/**
 * Connect the account, in place of what it had at the same provider. Pass the transaction that
 * checked whose account it is.
 */
export async function saveConnection(db: Queryable, userId: number, identity: SsoIdentity): Promise<void> {
  try {
    await db.query(
      `INSERT INTO sso_connections (provider_id, issuer, subject, user_id, connected_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (user_id, COALESCE(provider_id, 0)) DO UPDATE
       SET issuer = EXCLUDED.issuer, subject = EXCLUDED.subject, connected_at = EXCLUDED.connected_at, last_used_at = NULL`,
      [...identityValues(identity), userId]
    );
  } catch (error) {
    const { code } = error as { code?: string };
    if (code === '23505') throw new ForbiddenError('That single sign-on login already belongs to another account here.');
    if (code === '23503') throw new ForbiddenError('This single sign-on was removed meanwhile.');
    throw error;
  }
}

export async function markUsed(identity: SsoIdentity): Promise<void> {
  await pool.query(`UPDATE sso_connections c SET last_used_at = NOW() WHERE ${IS_IDENTITY}`, identityValues(identity));
}

/** Remove one connection. The person's others stay. */
export async function disconnect(db: Queryable, connectionId: number): Promise<void> {
  await db.query('DELETE FROM sso_connections WHERE id = $1', [connectionId]);
}

export interface ProviderRemoval {
  /** People connected to it. */
  connected: number;
  /** Those of them who could not get in any more. */
  stranded: number;
}

/** What removing the provider means for people. */
export async function planProviderRemoval(provider: OAuthProviderRow): Promise<ProviderRemoval> {
  const isOther = (connection: SsoConnection) => connection.providerId !== provider.id;
  const affected = [...(await connectionsByUser())].filter(([, connections]) => !connections.every(isOther));
  const accounts = await pool.query<{ id: number; has_password: boolean; is_instance_admin: boolean }>(
    'SELECT id, password_hash IS NOT NULL AS has_password, is_instance_admin FROM users WHERE id = ANY($1::int[])',
    [affected.map(([userId]) => userId)]
  );
  const withPassword = new Set(
    accounts.rows
      .filter((user) => user.has_password && (user.is_instance_admin || isLocalLoginAllowedWithout(provider.id)))
      .map((user) => user.id)
  );
  return {
    connected: affected.length,
    stranded: affected.filter(([userId, all]) => !withPassword.has(userId) && !all.some((c) => isOther(c) && isUsable(c))).length,
  };
}

/** Refuse a change to a provider that would leave the administrator making it with no way to sign in. */
export async function requireOwnWayIn(userId: number, providerId: number, db: Queryable = pool): Promise<void> {
  const me = await db.query('SELECT 1 FROM users WHERE id = $1 AND password_hash IS NULL', [userId]);
  if (me.rows.length === 0) return;
  const mine = await connectionsOf(userId, db);
  const isThis = (connection: SsoConnection) => connection.providerId === providerId;
  if (mine.some(isThis) && !mine.some((connection) => !isThis(connection) && isUsable(connection))) {
    throw new BadRequestError('You sign in with this provider and have no password. Have another administrator set one for you first.');
  }
}

/**
 * Delete a provider with everyone's connection to it and every sign-in or connection half-finished with it, so that adding it again
 * connects nobody. Accounts, sessions and other connections stay. Returns how many connections went.
 */
export async function removeProvider(providerId: number, removedBy: number): Promise<{ displayName: string; connections: number }> {
  return transaction(async (db) => {
    await db.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [removedBy]);
    // Anyone connecting at this moment waits, and is then refused
    const provider = await db.query<OAuthProviderRow>('SELECT * FROM oauth_providers WHERE id = $1 FOR UPDATE', [providerId]);
    if (provider.rows.length === 0) throw new NotFoundError('OAuth provider');
    await requireOwnWayIn(removedBy, providerId, db);
    const connections = await db.query('DELETE FROM sso_connections WHERE provider_id = $1', [providerId]);
    await db.query('DELETE FROM oauth_states WHERE provider_id = $1', [providerId]);
    await db.query('DELETE FROM oauth_pending_connections WHERE provider_id = $1', [providerId]);
    await db.query('DELETE FROM oauth_providers WHERE id = $1', [providerId]);
    return { displayName: provider.rows[0].display_name, connections: connections.rowCount ?? 0 };
  });
}
