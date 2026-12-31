/**
 * OAuth/OIDC SSO routes.
 * Mounted at /api/auth/oauth.
 */

import express from 'express';
import type { Request, Response } from 'express';
import { asyncHandler, AppError, BadRequestError, ForbiddenError, UnauthorizedError } from '../middleware/error-handler.js';
import { createAuthLimiters } from '../middleware/rate-limit.js';
import { createResponse } from '../types/api.js';
import { transaction } from '../db/connection.js';
import { signLinkToken, verifyLinkToken, type LinkToken } from '../features/auth/service/auth.js';
import { acceptsPassword } from '../features/auth/service/account-lock.js';
import { baseUrl, callbackUrl, issuerOf } from '../features/auth/service/oauth/addresses.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { requireCurrentPassword } from './auth.js';
import { hasAnyUsers, lockFirstUser } from '../features/auth/service/registration.js';
import { createSession } from '../features/auth/service/sessions.js';
import {
  BaseProvider,
  type NormalizedOAuthUser,
} from '../features/auth/service/oauth/BaseProvider.js';
import {
  getProvider,
  getConfiguredProviders,
  getProviderSettings,
  isLocalLoginAllowed,
} from '../features/auth/service/oauth/index.js';
import {
  createOAuthState,
  consumeOAuthState,
  getUserById,
  getUserByOAuthId,
  getUserByEmailForOAuth,
  getUserByUsernameForOAuth,
  linkOAuthToUser,
  unlinkOAuth,
  createOAuthUser,
  updateLastLogin,
  type OAuthIdentity,
  type OAuthUserRow,
} from '../db/oauth.js';

export const oauthRouter = express.Router();

/** Ties a sign-in to the browser that started it, so a callback link sent to someone else is useless. */
const STATE_COOKIE = 'trajectory_oauth_state';
const STATE_COOKIE_PATH = '/api/auth/oauth';

function readCookie(req: Request, name: string): string | null {
  const pair = (req.headers.cookie ?? '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return pair ? pair.slice(name.length + 1) : null;
}

/**
 * GET /api/auth/oauth/providers
 * Public. Lists configured providers and whether password login is allowed.
 */
oauthRouter.get(
  '/providers',
  asyncHandler(async (_req: Request, res: Response) => {
    res.json(
      createResponse({
        providers: getConfiguredProviders(),
        allowLocalLogin: isLocalLoginAllowed(),
      })
    );
  })
);

/**
 * GET /api/auth/oauth/login?provider=<name>
 * Initiates OAuth: persists state/PKCE/nonce, redirects to provider.
 */
oauthRouter.get(
  '/login',
  asyncHandler(async (req: Request, res: Response) => {
    res.redirect(await startFlow(req, res, typeof req.query.provider === 'string' ? req.query.provider : ''));
  })
);

/** Remember this sign-in and return the provider's page for it. */
async function startFlow(req: Request, res: Response, providerName: string, linkUserId: number | null = null): Promise<string> {
  if (!providerName) {
    throw new BadRequestError('Provider parameter is required');
  }
  const provider = getProvider(providerName);
  if (!provider) {
    throw new BadRequestError(`OAuth provider '${providerName}' is not configured`);
  }

  const { codeVerifier, codeChallenge } = BaseProvider.generatePKCE();
  const state = BaseProvider.generateState();
  const nonce = BaseProvider.generateNonce();
  const redirectUri = callbackUrl(req);
  await createOAuthState(state, codeVerifier, nonce, redirectUri, providerName, linkUserId);

  const authorizationUrl = await provider.getAuthorizationUrl({ state, codeChallenge, nonce, redirectUri });
  res.cookie(STATE_COOKIE, state, {
    httpOnly: true,
    secure: req.secure,
    sameSite: 'lax',
    path: STATE_COOKIE_PATH,
    maxAge: 10 * 60 * 1000,
  });
  return authorizationUrl;
}

/**
 * POST /api/auth/oauth/connect: { provider, currentPassword? }
 * Connects SSO to the signed-in account. Returns the provider's page to go to; the
 * callback then comes back to Settings. Accounts without a password leave it out.
 */
oauthRouter.post(
  '/connect',
  authenticate,
  createAuthLimiters(),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = await getUserById(req.userId!);
    if (user?.password_hash) await requireCurrentPassword(req);
    const providerName = typeof req.body.provider === 'string' ? req.body.provider : '';
    let url: string;
    try {
      url = await startFlow(req, res, providerName, req.userId!);
    } catch (error) {
      if (error instanceof AppError) throw error;
      console.error('Could not start connecting SSO:', error instanceof Error ? error.message : error);
      throw new AppError(502, 'The sign-in service cannot be reached. Try again later.');
    }
    res.json(createResponse({ url }));
  })
);

/** DELETE /api/auth/oauth/connection: { currentPassword }. Refused when SSO is the only way in. */
oauthRouter.delete(
  '/connection',
  authenticate,
  createAuthLimiters(),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = await getUserById(req.userId!);
    if (!user?.password_hash || !isLocalLoginAllowed()) {
      throw new BadRequestError('Single sign-on is the only way into this account, so it cannot be disconnected.');
    }
    await requireCurrentPassword(req);
    await unlinkOAuth(user.id);
    res.status(204).send();
  })
);

/**
 * GET /api/auth/oauth/callback
 * Provider callback. Exchanges code, resolves user, issues session tokens via cookies,
 * then redirects to the frontend completion page.
 */
oauthRouter.get(
  '/callback',
  asyncHandler(async (req: Request, res: Response) => {
    const frontendBase = baseUrl(req);
    const completeUrl = `${frontendBase}/auth/oauth/complete`;

    let connecting = false;
    // Settings gets a code, not the text, so that a link cannot put words in the app's mouth.
    const redirectError = (msg: string, code = 'failed'): void => {
      if (connecting) return res.redirect(`${frontendBase}/settings/account?sso=${code}`);
      res.redirect(`${completeUrl}?error=${encodeURIComponent(msg)}`);
    };

    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
    const errorDescription =
      typeof req.query.error_description === 'string' ? req.query.error_description : '';

    const startedHere = readCookie(req, STATE_COOKIE) === state;
    const stored = state && startedHere ? await consumeOAuthState(state) : null;
    if (startedHere) res.clearCookie(STATE_COOKIE, { path: STATE_COOKIE_PATH });
    connecting = stored?.linkUserId != null;

    if (oauthError) {
      let msg = errorDescription || oauthError;
      if (oauthError === 'access_denied') msg = 'Sign-in was cancelled.';
      else if (oauthError === 'unauthorized_client')
        msg = 'Sign-in service configuration error. Please contact your administrator.';
      else if (oauthError === 'server_error' || oauthError === 'temporarily_unavailable')
        msg = 'Sign-in service is temporarily unavailable. Please try again later.';
      console.warn(`OAuth callback error: ${oauthError} - ${msg}`);
      redirectError(msg, oauthError === 'access_denied' ? 'cancelled' : 'failed');
      return;
    }

    if (!code || !state) {
      redirectError('Missing authorization code or state parameter');
      return;
    }

    if (!stored) {
      redirectError('Invalid or expired login session. Please try again.');
      return;
    }

    const providerName = stored.providerName ?? '';
    const provider = providerName ? getProvider(providerName) : null;
    if (!provider) {
      redirectError('OAuth provider not available');
      return;
    }

    try {
      const tokenResponse = await provider.exchangeCode({
        code,
        codeVerifier: stored.codeVerifier,
        redirectUri: stored.redirectUri ?? callbackUrl(req),
      });

      if (!tokenResponse.access_token) {
        redirectError('Failed to obtain access token from provider');
        return;
      }

      const normalizedUser = await provider.identify(tokenResponse, stored.nonce);

      if (stored.linkUserId !== null) {
        await connectAccount(stored.linkUserId, identityOf(provider, normalizedUser.id));
        res.redirect(`${frontendBase}/settings/account?sso=connected`);
        return;
      }

      const result = await resolveOAuthUser(providerName, normalizedUser);

      if ('linkRequired' in result) {
        const linkToken = signLinkToken({
          providerName,
          issuer: issuerOf(provider.issuerUrl),
          oauthId: normalizedUser.id,
          targetUserId: result.existingUser.id,
        });
        const params = new URLSearchParams({
          linkRequired: 'true',
          linkToken,
          username: result.existingUser.username,
        });
        res.redirect(`${completeUrl}?${params.toString()}`);
        return;
      }

      const { accessToken, refreshToken } = await createSession(result, req);
      await updateLastLogin(result.id);

      // Short-lived cookies bridge the redirect flow. The frontend
      // OAuthCallback page reads them, persists to localStorage, and clears them.
      const cookieOpts = {
        httpOnly: false,
        secure: req.secure,
        sameSite: 'lax' as const,
        maxAge: 60 * 1000,
      };
      res.cookie('trajectory_access_token', accessToken, cookieOpts);
      res.cookie('trajectory_refresh_token', refreshToken, cookieOpts);
      res.cookie(
        'trajectory_user',
        JSON.stringify({
          id: result.id,
          email: result.email,
          username: result.username,
          isInstanceAdmin: result.isInstanceAdmin,
          onboardingCompleted: result.onboardingCompleted,
        }),
        cookieOpts
      );

      res.redirect(completeUrl);
    } catch (error: unknown) {
      if (error instanceof AppError) {
        redirectError(error.message, 'used');
        return;
      }
      const raw = error instanceof Error ? error.message : String(error);
      console.error('OAuth callback failed:', raw);
      let userMessage = 'Authentication failed. Please try again or contact your administrator.';
      if (raw.includes('Token exchange failed')) {
        userMessage =
          'Unable to complete sign-in. The sign-in service may be experiencing issues. Please try again.';
      } else if (raw.includes('ID token validation failed')) {
        userMessage =
          'Sign-in verification failed. Please try again or contact your administrator.';
      } else if (raw.includes('SSO provider unavailable')) {
        userMessage = 'Sign-in service is currently unavailable. Please try again later.';
      }
      redirectError(userMessage);
    }
  })
);

/**
 * POST /api/auth/oauth/link
 * Completes account linking when a user signs in with OAuth but their existing
 * account has a password — they confirm by providing the password.
 */
oauthRouter.post(
  '/link',
  createAuthLimiters(),
  asyncHandler(async (req: Request, res: Response) => {
    const { linkToken, password } = req.body as { linkToken?: unknown; password?: unknown };
    if (typeof linkToken !== 'string' || typeof password !== 'string' || !linkToken || !password) {
      throw new BadRequestError('Link token and password are required');
    }

    let link: LinkToken;
    try {
      link = verifyLinkToken(linkToken);
    } catch {
      throw new BadRequestError('This linking session has expired. Please try signing in with SSO again.');
    }

    const user = await getUserById(link.targetUserId);
    // Passwords are saved without surrounding spaces, so compare the same way.
    if (!user || user.disabled || !(await acceptsPassword(user, password.trim()))) {
      throw new UnauthorizedError('Incorrect password');
    }
    await linkOAuthToUser(user.id, { provider: link.providerName, issuer: link.issuer, subject: link.oauthId });
    const tokens = await createSession(user, req);
    await updateLastLogin(user.id);

    res.json(createResponse({ user: toResolved(user), ...tokens }));
  })
);

interface ResolvedOAuthUser {
  id: number;
  username: string;
  email: string | null;
  isInstanceAdmin: boolean;
  onboardingCompleted: boolean;
}

interface LinkRequiredResult {
  linkRequired: true;
  existingUser: { id: number; username: string };
}

const identityOf = (provider: BaseProvider, subject: string): OAuthIdentity => ({
  provider: provider.name,
  issuer: issuerOf(provider.issuerUrl),
  subject,
});

/** Tie an SSO login to the account of the person who asked for it while signed in. */
async function connectAccount(userId: number, identity: OAuthIdentity): Promise<void> {
  const owner = await getUserByOAuthId(identity);
  if (owner && owner.id !== userId) {
    throw new ForbiddenError('That single sign-on login already belongs to another account here.');
  }
  await linkOAuthToUser(userId, identity);
}

/**
 * Resolve an SSO identity to a local user.
 *
 *   1. Already linked, by the provider's address and its id for the person: that user.
 *   2. An account with the same email or username exists: never link it on the
 *      provider's word alone. Its owner confirms with the account's password.
 *   3. Otherwise create an account, if the provider allows it.
 */
export async function resolveOAuthUser(
  providerName: string,
  identity: NormalizedOAuthUser
): Promise<ResolvedOAuthUser | LinkRequiredResult> {
  const provider = getProvider(providerName);
  if (!provider) throw new BadRequestError(`OAuth provider '${providerName}' is not configured`);
  const sso = identityOf(provider, identity.id);
  const linked = await getUserByOAuthId(sso);
  if (linked?.disabled) throw new ForbiddenError('This account is turned off. Ask your administrator to turn it on.');
  if (linked) return toResolved(linked);

  const existing =
    (identity.email ? await getUserByEmailForOAuth(identity.email) : null) ??
    (await getUserByUsernameForOAuth(identity.username));
  if (existing) {
    // An account linked before may be linked again: providers give out new ids after a reinstall.
    if (!existing.password_hash) {
      throw new ForbiddenError(
        'An account with this email or username already uses another sign-in. Ask your administrator to set a password for it, then try again.'
      );
    }
    return { linkRequired: true, existingUser: { id: existing.id, username: existing.username } };
  }

  if (!getProviderSettings(providerName).autoRegister) {
    throw new ForbiddenError('There is no account for you here yet. Ask your administrator to create one.');
  }

  return transaction(async (db) => {
    await lockFirstUser(db);
    const isFirstUser = !(await hasAnyUsers(db));
    // Whoever signs in first would become the admin, so ask for proof of access to the
    // server. Without password sign-in there is no other way to create that account.
    if (isFirstUser && isLocalLoginAllowed()) {
      throw new ForbiddenError('Create the first account with the setup code from the server log, then use SSO.');
    }
    const created = await createOAuthUser(db, {
      username: identity.username,
      email: identity.email,
      displayName: identity.displayName,
      identity: sso,
      isInstanceAdmin: isFirstUser,
    });
    return toResolved(created);
  });
}

function toResolved(row: OAuthUserRow): ResolvedOAuthUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    isInstanceAdmin: row.is_instance_admin,
    onboardingCompleted: row.onboarding_completed,
  };
}
