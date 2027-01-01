/**
 * OAuth provider registry.
 *
 * Loads providers from the database first; falls back to env-var configuration
 * if no DB providers exist or if the DB hasn't been initialized.
 */

import { BaseProvider, type OAuthProviderConfig } from './BaseProvider.js';
import { AuthentikProvider } from './AuthentikProvider.js';
import { GenericOIDCProvider } from './GenericOIDCProvider.js';
import { fillInIssuer, getAllOAuthProviders, sealSavedSecrets, type OAuthProviderRow } from '../../../../db/oauth.js';
import { unseal } from '../secret-box.js';
import { issuerOf } from './addresses.js';

const providers = new Map<BaseProvider['name'], BaseProvider>();
const providerSettings = new Map<string, { autoRegister: boolean }>();

type ProviderType = 'authentik' | 'generic_oidc';

function resolveProviderClass(providerType: string): (new (cfg: OAuthProviderConfig) => BaseProvider) | null {
  switch (providerType.toLowerCase() as ProviderType) {
    case 'authentik':
      return AuthentikProvider;
    case 'generic_oidc':
      return GenericOIDCProvider;
    default:
      return null;
  }
}

/** One that is not registered, for trying settings out. Null for an unknown type. */
export function createProvider({ type, ...config }: OAuthProviderConfig & { type: string }): BaseProvider | null {
  const ProviderClass = resolveProviderClass(type);
  return ProviderClass && new ProviderClass(config);
}

function registerProvider(provider: BaseProvider, settings: { autoRegister: boolean }): void {
  providers.set(provider.name, provider);
  providerSettings.set(provider.name, settings);
}

export function getProvider(name: string): BaseProvider | null {
  return providers.get(name) ?? null;
}

/** Whether a provider here, turned on or not, is at this address. */
export async function isIssuerSetUp(issuer: string): Promise<boolean> {
  if ([...providers.values()].some((provider) => issuerOf(provider.issuerUrl) === issuer)) return true;
  return (await getAllOAuthProviders()).some((row) => issuerOf(row.issuer_url) === issuer);
}

export function getConfiguredProviders(): { name: string; displayName: string }[] {
  return Array.from(providers.values()).map((p) => ({
    name: p.name,
    displayName: p.displayName,
  }));
}

export function isOAuthEnabled(): boolean {
  return providers.size > 0;
}

export function getProviderSettings(name: string): { autoRegister: boolean } {
  return (
    providerSettings.get(name) ?? {
      autoRegister: parseBool(process.env.OAUTH_AUTO_REGISTER, true),
    }
  );
}

function parseBool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw === '') return fallback;
  return !['false', '0', 'no', 'off'].includes(raw.trim().toLowerCase());
}

async function initializeFromDB(rows: OAuthProviderRow[]): Promise<void> {
  for (const row of rows) {
    await fillInIssuer(row.name, issuerOf(row.issuer_url));
    if (!row.enabled) continue;
    if (!row.client_id || !row.client_secret || !row.issuer_url) {
      console.warn(`OAuth provider '${row.name}' is missing required fields, skipping`);
      continue;
    }
    try {
      new URL(row.issuer_url);
    } catch {
      console.warn(`OAuth provider '${row.name}' has invalid issuer URL, skipping`);
      continue;
    }

    const clientSecret = unseal(row.client_secret);
    if (clientSecret === null) {
      console.warn(`The client secret of '${row.name}' cannot be read, because JWT_SECRET changed. Enter it again in Admin > Sign-in.`);
      continue;
    }

    const ProviderClass = resolveProviderClass(row.provider_type);
    if (!ProviderClass) {
      console.warn(`Unknown OAuth provider type '${row.provider_type}' for '${row.name}', skipping`);
      continue;
    }

    const scopes = (row.scopes || 'openid,profile,email')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const provider = new ProviderClass({
      name: row.name,
      displayName: row.display_name,
      clientId: row.client_id,
      clientSecret,
      issuerUrl: row.issuer_url,
      scopes,
    });

    registerProvider(provider, { autoRegister: row.auto_register });
    console.log(`Registered OAuth provider: ${provider.name} (${provider.displayName})`);
  }
}

async function initializeFromEnv(): Promise<void> {
  const providerType = (process.env.OAUTH_PROVIDER || '').trim().toLowerCase();
  if (!providerType) return;

  const clientId = process.env.OAUTH_CLIENT_ID || '';
  const clientSecret = process.env.OAUTH_CLIENT_SECRET || '';
  const issuerUrl = process.env.OAUTH_ISSUER_URL || '';
  if (!clientId || !clientSecret || !issuerUrl) {
    console.warn('OAUTH_CLIENT_ID, OAUTH_CLIENT_SECRET, OAUTH_ISSUER_URL must all be set to enable env-var OAuth');
    return;
  }

  try {
    new URL(issuerUrl);
  } catch {
    console.warn('OAUTH_ISSUER_URL is not a valid URL, skipping env-var provider');
    return;
  }

  if (providers.has(providerType)) {
    return;
  }
  await fillInIssuer(providerType, issuerOf(issuerUrl));

  const ProviderClass = resolveProviderClass(providerType);
  if (!ProviderClass) {
    console.warn(`OAUTH_PROVIDER '${providerType}' is unsupported. Use: authentik, generic_oidc`);
    return;
  }

  const scopes = (process.env.OAUTH_SCOPES || 'openid,profile,email')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const provider = new ProviderClass({
    name: providerType,
    clientId,
    clientSecret,
    issuerUrl,
    scopes,
  });

  registerProvider(provider, { autoRegister: parseBool(process.env.OAUTH_AUTO_REGISTER, true) });
  console.log(`Registered OAuth provider from env: ${provider.name} (${provider.displayName})`);
}

export async function initializeOAuthProviders(): Promise<void> {
  try {
    await sealSavedSecrets();
    await initializeFromDB(await getAllOAuthProviders());
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    console.warn(`Could not load OAuth providers from DB, falling back to env: ${msg}`);
  }

  await initializeFromEnv();

  if (providers.size === 0) {
    console.log('No OAuth providers configured');
  }
}

export async function reloadOAuthProviders(): Promise<void> {
  providers.clear();
  providerSettings.clear();
  await initializeOAuthProviders();
}

/** What the server's settings say about password sign-in. */
export const isPasswordSignInOn = (): boolean => parseBool(process.env.OAUTH_ALLOW_LOCAL_LOGIN, true);

/**
 * Password sign-in can only be turned off while there is an SSO provider to sign in with, and never
 * for administrators: someone has to be able to repair a provider that stopped working.
 */
export function isLocalLoginAllowed(): boolean {
  return providers.size === 0 || isPasswordSignInOn();
}
