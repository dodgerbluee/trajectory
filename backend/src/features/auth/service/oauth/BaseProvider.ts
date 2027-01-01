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
  /** Its row, or null for the one from OAUTH_PROVIDER, which has none. */
  id?: number | null;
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
  if (error instanceof ProviderProblem) return error.message;
  // The rest of what it says may quote the answer
  const { code } = (error.cause ?? error) as { code?: unknown };
  return typeof code === 'string' ? code : 'it could not be reached';
}

const DISCOVERY_CACHE_MS = 60 * 60 * 1000;

/** Told to the admin word for word, unlike what the address sent, which may be a page of another server. */
class ProviderProblem extends Error {}

const isWebAddress = (value: unknown): boolean =>
  typeof value === 'string' && /^https?:$/.test(URL.parse(value)?.protocol ?? '');

export interface ProviderCheck {
  /** Null when the address answers, but the client ID and secret could not be checked. */
  works: boolean | null;
  reason: string | null;
}

/** Without the time someone signed in, an old sign-in can't be told from a new one. */
export class NoSignInTime extends Error {
  constructor() {
    super('The sign-in service does not say when you signed in.');
  }
}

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
  readonly id: number | null;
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
    this.id = config.id ?? null;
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
        throw new ProviderProblem(`it answered with status ${response.status}`);
      }
      const doc = (await response.json().catch(() => null)) as DiscoveryDoc | null;
      if (!doc) throw new ProviderProblem('there are no OpenID Connect settings at this address');
      const required: (keyof DiscoveryDoc)[] = ['authorization_endpoint', 'token_endpoint', 'issuer'];
      for (const field of required) {
        if (!doc[field]) {
          throw new ProviderProblem(`its OpenID Connect settings have no ${field}`);
        }
      }
      if (![doc.authorization_endpoint, doc.token_endpoint, doc.jwks_uri ?? doc.token_endpoint].every(isWebAddress)) {
        throw new ProviderProblem('its OpenID Connect settings have an address that is not valid');
      }
      this.discoveryDoc = doc;
      this.discoveryFetchedAt = Date.now();
      if (doc.jwks_uri) {
        this.jwks = createRemoteJWKSet(new URL(doc.jwks_uri));
      }
      return doc;
    } catch (error: unknown) {
      throw new Error(`SSO provider unavailable: ${reasonFor(error)}`, { cause: error });
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Tries the settings without anyone signing in. A made-up code shows whether the provider knows the
   * client: it checks the client first, so only a complaint about the code means that the rest is right.
   */
  async check(redirectUri: string): Promise<ProviderCheck> {
    try {
      await this.discover();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return { works: false, reason: reason.replace(/^SSO provider unavailable: /, 'The address does not work: ') };
    }
    if (!this.clientId || !this.clientSecret) {
      return { works: null, reason: 'The address works. Enter the client ID and secret to check those too.' };
    }
    try {
      await this.exchangeCode({ code: 'trajectory-test', codeVerifier: BaseProvider.generatePKCE().codeVerifier, redirectUri });
    } catch (error) {
      if (!(error instanceof ProviderRefusal)) return { works: false, reason: `The sign-in address did not answer: ${reasonFor(error)}` };
      if (error.code === 'invalid_grant') return { works: true, reason: null };
      if (error.code === 'invalid_client' || error.code === 'unauthorized_client' || error.status === 401) {
        return { works: false, reason: `The provider does not accept this client ID and secret (${error.detail.slice(0, 200)})` };
      }
      if (error.code) {
        return {
          works: null,
          reason: `The address works, but the client ID and secret could not be checked. The provider answered “${error.code.slice(0, 60)}”.`,
        };
      }
      return { works: false, reason: `The sign-in address gave an answer that makes no sense, with status ${error.status}` };
    }
    return { works: false, reason: 'The sign-in address accepted a code that does not exist, so something is wrong with it' };
  }

  /** Whether this is what the provider calls itself. Some say so in the answer (RFC 9207). */
  async isIssuer(name: string): Promise<boolean> {
    return (await this.discover()).issuer === name;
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
    /** Even if the provider still remembers them. */
    signInAgain?: boolean;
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
      ...(params.signInAgain ? { prompt: 'login', max_age: '0' } : {}),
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
      throw new Error(`ID token validation failed: ${msg}`, { cause: error });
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
   * (OpenID Connect Core, section 5.3.2). With `since`, it must also say that they
   * signed in after that.
   */
  async identify(tokens: TokenResponse, expectedNonce: string, since?: Date): Promise<NormalizedOAuthUser> {
    if (!tokens.id_token) {
      throw new Error('ID token validation failed: the provider sent no ID token');
    }
    const claims = await this.validateIdToken(tokens.id_token, expectedNonce);
    if (since && typeof claims.auth_time !== 'number') throw new NoSignInTime();
    // Its clock may differ a little
    if (since && Number(claims.auth_time) * 1000 < since.getTime() - 60_000) {
      throw new Error('ID token validation failed: the provider did not ask them to sign in again');
    }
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
