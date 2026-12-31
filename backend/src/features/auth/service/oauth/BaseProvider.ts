/**
 * Abstract OAuth2/OpenID Connect provider.
 *
 * Implements the generic OIDC flow: discovery, PKCE/state/nonce generation,
 * authorization URL construction, code exchange, ID token validation, and
 * userinfo fetching. Concrete providers override normalizeUserInfo().
 */

import crypto from 'crypto';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';

export interface OAuthProviderConfig {
  name: string;
  displayName?: string;
  clientId: string;
  clientSecret: string;
  issuerUrl: string;
  scopes?: string[];
}

export interface NormalizedOAuthUser {
  id: string;
  username: string;
  email: string | null;
  displayName: string | null;
  groups: string[];
}

interface DiscoveryDoc {
  authorization_endpoint: string;
  token_endpoint: string;
  issuer: string;
  jwks_uri?: string;
  userinfo_endpoint?: string;
}

interface TokenResponse {
  access_token?: string;
  id_token?: string;
  refresh_token?: string;
  token_type?: string;
  expires_in?: number;
}

/** The reason behind "fetch failed", such as ENOTFOUND. */
function reasonFor(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  if (error.name === 'AbortError') return 'it did not answer in time';
  return error.cause instanceof Error && error.cause.message ? error.cause.message : error.message;
}

const DISCOVERY_CACHE_MS = 60 * 60 * 1000;

/** The provider answered, and said no. */
class ProviderRefusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly detail: string
  ) {
    super(`Token exchange failed: ${detail}`);
  }
}

export abstract class BaseProvider {
  readonly name: string;
  readonly displayName: string;
  readonly clientId: string;
  protected readonly clientSecret: string;
  readonly issuerUrl: string;
  readonly scopes: string[];

  private discoveryDoc: DiscoveryDoc | null = null;
  private discoveryFetchedAt = 0;
  private jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

  constructor(config: OAuthProviderConfig) {
    this.name = config.name;
    this.displayName = config.displayName || config.name;
    this.clientId = config.clientId;
    this.clientSecret = config.clientSecret;
    this.issuerUrl = config.issuerUrl;
    // Without `openid` the provider sends no ID token, and there is no sign-in without one.
    this.scopes = config.scopes?.length ? [...new Set(['openid', ...config.scopes])] : ['openid', 'profile', 'email'];
  }

  static generatePKCE(): { codeVerifier: string; codeChallenge: string } {
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
    return { codeVerifier, codeChallenge };
  }

  static generateState(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  static generateNonce(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  async discover(): Promise<DiscoveryDoc> {
    if (this.discoveryDoc && Date.now() - this.discoveryFetchedAt < DISCOVERY_CACHE_MS) {
      return this.discoveryDoc;
    }

    const url = this.buildDiscoveryUrl();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`Discovery request returned ${response.status}`);
      }
      const doc = (await response.json()) as DiscoveryDoc;
      const required: (keyof DiscoveryDoc)[] = ['authorization_endpoint', 'token_endpoint', 'issuer'];
      for (const field of required) {
        if (!doc[field]) {
          throw new Error(`Discovery document missing required field: ${field}`);
        }
      }
      this.discoveryDoc = doc;
      this.discoveryFetchedAt = Date.now();
      if (doc.jwks_uri) {
        this.jwks = createRemoteJWKSet(new URL(doc.jwks_uri));
      }
      return doc;
    } catch (error: unknown) {
      throw new Error(`SSO provider unavailable: ${reasonFor(error)}`);
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Tries the settings without anyone signing in. Throws with the reason when they do not work.
   * A made-up code tells whether the provider knows the client: it refuses the client first, the code only after that.
   */
  async check(redirectUri: string): Promise<void> {
    await this.discover();
    if (!this.clientId || !this.clientSecret) return;
    try {
      await this.exchangeCode({ code: 'trajectory-test', codeVerifier: BaseProvider.generatePKCE().codeVerifier, redirectUri });
    } catch (error) {
      if (!(error instanceof ProviderRefusal)) throw new Error(`The sign-in address did not answer: ${reasonFor(error)}`);
      if (error.code === 'invalid_client' || error.code === 'unauthorized_client' || error.status === 401) {
        throw new Error(`The provider does not accept this client ID and secret (${error.detail})`);
      }
    }
  }

  private buildDiscoveryUrl(): string {
    const trimmed = this.issuerUrl.replace(/\/+$/, '');
    if (trimmed.endsWith('/.well-known/openid-configuration')) {
      return trimmed;
    }
    return `${trimmed}/.well-known/openid-configuration`;
  }

  async getAuthorizationUrl(params: {
    state: string;
    codeChallenge: string;
    nonce: string;
    redirectUri: string;
  }): Promise<string> {
    const discovery = await this.discover();
    const search = new URLSearchParams({
      response_type: 'code',
      client_id: this.clientId,
      redirect_uri: params.redirectUri,
      scope: this.scopes.join(' '),
      state: params.state,
      nonce: params.nonce,
      code_challenge: params.codeChallenge,
      code_challenge_method: 'S256',
    });
    return `${discovery.authorization_endpoint}?${search.toString()}`;
  }

  async exchangeCode(params: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<TokenResponse> {
    const discovery = await this.discover();
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code: params.code,
      redirect_uri: params.redirectUri,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      code_verifier: params.codeVerifier,
    });

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    try {
      const response = await fetch(discovery.token_endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: controller.signal,
      });

      const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok) {
        const detail =
          (typeof data.error_description === 'string' && data.error_description) ||
          (typeof data.error === 'string' && data.error) ||
          `HTTP ${response.status}`;
        throw new ProviderRefusal(response.status, typeof data.error === 'string' ? data.error : '', detail);
      }
      return data as TokenResponse;
    } finally {
      clearTimeout(timeout);
    }
  }

  async validateIdToken(idToken: string, expectedNonce: string): Promise<JWTPayload> {
    const discovery = await this.discover();
    if (!this.jwks) {
      throw new Error('JWKS not available - discovery may have failed');
    }

    try {
      const { payload } = await jwtVerify(idToken, this.jwks, {
        issuer: discovery.issuer,
        audience: this.clientId,
      });
      if (payload.nonce !== expectedNonce) {
        throw new Error('ID token nonce mismatch');
      }
      return payload;
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new Error(`ID token validation failed: ${msg}`);
    }
  }

  async getUserInfo(accessToken: string): Promise<Record<string, unknown>> {
    const discovery = await this.discover();
    if (!discovery.userinfo_endpoint) {
      return {};
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch(discovery.userinfo_endpoint, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: controller.signal,
      });
      if (!response.ok) {
        return {};
      }
      return (await response.json()) as Record<string, unknown>;
    } catch {
      return {};
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Who signed in. The ID token is signed and tied to this sign-in, so it decides.
   * The user info only adds to it, and only when it is about the same person
   * (OpenID Connect Core, section 5.3.2).
   */
  async identify(tokens: TokenResponse, expectedNonce: string): Promise<NormalizedOAuthUser> {
    if (!tokens.id_token) {
      throw new Error('ID token validation failed: the provider sent no ID token');
    }
    const claims = await this.validateIdToken(tokens.id_token, expectedNonce);
    const userInfo = tokens.access_token ? await this.getUserInfo(tokens.access_token) : {};
    if (userInfo.sub !== undefined && userInfo.sub !== claims.sub) {
      throw new Error('ID token validation failed: the user info is about someone else');
    }
    return this.normalizeUserInfo(userInfo.sub === undefined ? {} : userInfo, claims);
  }

  protected abstract normalizeUserInfo(
    userInfo: Record<string, unknown>,
    idTokenClaims: JWTPayload
  ): NormalizedOAuthUser;
}

export function sanitizeUsername(raw: string): string {
  let sanitized = raw.replace(/[^a-zA-Z0-9_.-]/g, '_');
  sanitized = sanitized.replace(/_+/g, '_');
  sanitized = sanitized.replace(/^_+|_+$/g, '');
  if (sanitized.length < 3) {
    sanitized = sanitized.padEnd(3, '_');
  }
  return sanitized;
}
