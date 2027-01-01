/**
 * OAuth/OIDC SSO routes.
 * Mounted at /api/auth/oauth.
 */

import express from 'express';
import type { Request, Response } from 'express';
import { asyncHandler, AppError, BadRequestError, ForbiddenError, NotFoundError, UnauthorizedError } from '../middleware/error-handler.js';
import { createAuthLimiters, createPasswordLimiter } from '../middleware/rate-limit.js';
import { log, logAction } from '../middleware/error-logger.js';
import { createResponse } from '../types/api.js';
import { pool, transaction } from '../db/connection.js';
import { validatePositiveInteger } from '../middleware/validation.js';
import { readCookie } from '../features/auth/service/cookies.js';
import { checkSignIn, rememberDevice } from '../features/auth/service/known-device.js';
import { baseUrl, callbackUrl } from '../features/auth/service/oauth/addresses.js';
import {
  connectionsOf,
  disconnect,
  getUserByIdentity,
  identityOf,
  isUsable,
  markUsed,
  saveConnection,
  type SsoIdentity,
} from '../features/auth/service/sso-connections.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import {
  forgetConfirmation,
  rememberConfirmation,
  requireCurrentPassword,
  requireOwner,
} from '../features/auth/service/reauth.js';
import { hasAnyUsers, lockFirstUser } from '../features/auth/service/registration.js';
import { createSession, rotateSession } from '../features/auth/service/sessions.js';
import {
  cancelConnection,
  finishConnection,
  offerConnection,
  pendingConnection,
  requireConnectable,
} from '../features/auth/service/sso-connect.js';
import {
  BaseProvider,
  NoSignInTime,
  type NormalizedOAuthUser,
} from '../features/auth/service/oauth/BaseProvider.js';
import {
  getProvider,
  getProviderById,
  getConfiguredProviders,
  getProviderSettings,
  isLocalLoginAllowed,
} from '../features/auth/service/oauth/index.js';
import {
  createOAuthState,
  consumeOAuthState,
  getUserById,
  getUserByEmailForOAuth,
  getUserByUsernameForOAuth,
  createOAuthUser,
  updateLastLogin,
  type OAuthUserRow,
  type SsoErrand,
  type StoredOAuthState,
} from '../db/oauth.js';

export const oauthRouter = express.Router();

/** Ties a sign-in to the browser that started it, so a callback link sent to someone else is useless. */
const STATE_COOKIE = 'trajectory_oauth_state';
const STATE_COOKIE_PATH = '/api/auth/oauth';

/** The session of someone who just signed in, for the page that finishes it. Scripts can't read it, and it works once. */
const SESSION_COOKIE = 'trajectory_sso_session';

const UNREACHABLE = 'The sign-in service cannot be reached. Try again later.';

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
 * Initiates OAuth: persists state/PKCE/nonce, redirects to provider. A browser opens this, so when the
 * provider does not answer it goes to the page that says so.
 */
oauthRouter.get(
  '/login',
  asyncHandler(async (req: Request, res: Response) => {
    const providerName = typeof req.query.provider === 'string' ? req.query.provider : '';
    let address: string;
    try {
      address = await startFlow(req, res, providerName);
    } catch (error) {
      if (!(error instanceof AppError) || error.statusCode < 500) throw error;
      address = `${baseUrl(req)}/auth/oauth/complete?error=${encodeURIComponent(error.message)}`;
    }
    res.redirect(address);
  })
);

/** Remember this sign-in and return the provider's page for it. */
async function startFlow(req: Request, res: Response, providerName: string, errand: SsoErrand | null = null): Promise<string> {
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
  await createOAuthState(state, codeVerifier, nonce, redirectUri, provider.id, errand);

  let authorizationUrl: string;
  try {
    authorizationUrl = await provider.getAuthorizationUrl({
      state,
      codeChallenge,
      nonce,
      redirectUri,
      signInAgain: errand?.confirms,
    });
  } catch (error) {
    log.error(`Could not start single sign-on with ${provider.displayName}: ${error instanceof Error ? error.message : String(error)}`);
    throw new AppError(502, UNREACHABLE);
  }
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
 * callback then comes back to Settings. Accounts without a password first sign in at the provider
 * they have now, with POST /confirm.
 */
oauthRouter.post(
  '/connect',
  authenticate,
  createPasswordLimiter(),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    await requireOwner(req);
    const providerName = typeof req.body.provider === 'string' ? req.body.provider : '';
    const url = await startFlow(req, res, providerName, {
      userId: req.userId!,
      sessionId: req.sessionId ?? null,
      confirms: false,
    });
    forgetConfirmation(res);
    res.json(createResponse({ url }));
  })
);

/**
 * POST /api/auth/oauth/confirm: { provider? }
 * For an account without a password: returns the page to sign in on again, of the connected provider
 * they name or else the first. That shows for a few minutes, in this browser, that the account is theirs.
 */
oauthRouter.post(
  '/confirm',
  authenticate,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = await getUserById(req.userId!);
    if (user?.password_hash) throw new BadRequestError('This account has a password. Use that instead.');
    const mine = user ? (await connectionsOf(user.id)).filter(isUsable) : [];
    const { provider: wanted } = req.body as { provider?: unknown };
    const provider = wanted === undefined ? mine[0] : mine.find((connection) => connection.provider === wanted);
    if (!user || !provider) {
      throw new BadRequestError('Your single sign-on is no longer set up here. Ask your administrator to set a password for you.');
    }
    if (req.sessionId === undefined) throw new UnauthorizedError('Sign out and in again first.');
    const url = await startFlow(req, res, provider.provider, { userId: user.id, sessionId: req.sessionId, confirms: true });
    res.json(createResponse({ url }));
  })
);

/**
 * DELETE /api/auth/oauth/connections/:id: { currentPassword }. Your others stay. Refused when you could
 * not sign in with a password afterwards.
 */
oauthRouter.delete(
  '/connections/:id',
  authenticate,
  createPasswordLimiter(),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const connectionId = validatePositiveInteger(req.params.id, 'id');
    const user = await getUserById(req.userId!);
    if (!user?.password_hash || !(user.is_instance_admin || isLocalLoginAllowed())) {
      throw new BadRequestError('You can’t sign in with a password, so single sign-on can’t be disconnected.');
    }
    const connection = (await connectionsOf(user.id)).find((c) => c.id === connectionId);
    if (!connection) throw new NotFoundError('Single sign-on connection');
    await requireCurrentPassword(req);
    await disconnect(pool, connectionId);
    logAction(req, user.username, `disconnected ${connection.displayName}`);
    res.status(204).send();
  })
);

/**
 * GET /api/auth/oauth/callback
 * Provider callback. Exchanges code, resolves user and starts a session, which the page it redirects
 * to picks up with POST /complete.
 */
oauthRouter.get(
  '/callback',
  asyncHandler(async (req: Request, res: Response) => {
    const frontendBase = baseUrl(req);
    const completeUrl = `${frontendBase}/auth/oauth/complete`;

    /** The settings page that sent them, for someone who was signed in. */
    let settings: string | null = null;
    // Settings gets a code, not the text, so that a link cannot put words in the app's mouth.
    const redirectError = (msg: string, code = 'failed'): void => {
      if (settings) return res.redirect(`${frontendBase}/settings/${settings}?sso=${code}`);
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
    if (stored?.linkUserId != null) settings = stored.confirms ? 'data' : 'account';

    if (oauthError) {
      let msg = errorDescription || oauthError;
      if (oauthError === 'access_denied') msg = 'Sign-in was cancelled.';
      else if (oauthError === 'unauthorized_client')
        msg = 'Sign-in service configuration error. Please contact your administrator.';
      else if (oauthError === 'server_error' || oauthError === 'temporarily_unavailable')
        msg = 'Sign-in service is temporarily unavailable. Please try again later.';
      // Only the code: anyone can put words in the description
      log.warn(`Single sign-on was not finished: the provider answered ${/^[a-z_]{1,40}$/.test(oauthError) ? oauthError : 'with an error'}`);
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

    // Only the one it was started with may answer
    const provider = getProviderById(stored.providerId);
    if (!provider) {
      redirectError('OAuth provider not available');
      return;
    }

    try {
      // Another provider's code is never sent on
      if (req.query.iss !== undefined && !(await provider.isIssuer(String(req.query.iss)))) {
        log.warn('Single sign-on was refused: another provider answered');
        redirectError('The answer came from another sign-in service. Please try again.');
        return;
      }

      const tokenResponse = await provider.exchangeCode({
        code,
        codeVerifier: stored.codeVerifier,
        redirectUri: stored.redirectUri ?? callbackUrl(req),
      });

      if (!tokenResponse.access_token) {
        redirectError('Failed to obtain access token from provider');
        return;
      }

      const normalizedUser = await provider.identify(
        tokenResponse,
        stored.nonce,
        stored.confirms ? stored.startedAt : undefined
      );
      const identity = identityOf(provider, normalizedUser.id);

      if (stored.confirms) {
        await confirmOwner(req, res, stored, identity);
        res.redirect(`${frontendBase}/settings/data?sso=confirmed`);
        return;
      }
      if (stored.linkUserId !== null) {
        await connectAccount(stored.linkUserId, stored.sessionId, identity);
        res.redirect(`${frontendBase}/settings/account?sso=connected`);
        return;
      }

      const result = await resolveOAuthUser(provider.name, normalizedUser);

      if ('connect' in result) {
        await offerConnection(req, res, result.connect, identity);
        res.redirect(`${frontendBase}/auth/oauth/connect`);
        return;
      }

      const { refreshToken } = await createSession(result, req, identity);
      await updateLastLogin(result.id);
      await markUsed(identity);
      res.cookie(SESSION_COOKIE, refreshToken, {
        httpOnly: true,
        secure: req.secure,
        sameSite: 'strict',
        path: STATE_COOKIE_PATH,
        maxAge: 60 * 1000,
      });
      res.redirect(completeUrl);
    } catch (error: unknown) {
      if (error instanceof AppError) {
        log.warn(`Single sign-on with ${provider.displayName} was refused: ${error.message}`);
        redirectError(error.message, 'used');
        return;
      }
      if (error instanceof NoSignInTime) return redirectError(error.message, 'untimed');
      const raw = error instanceof Error ? error.message : String(error);
      log.error(`Single sign-on with ${provider.displayName} failed: ${raw}`);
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

/** POST /api/auth/oauth/complete: the session of whoever just came back from the provider in this browser. */
oauthRouter.post(
  '/complete',
  asyncHandler(async (req: Request, res: Response) => {
    const refreshToken = readCookie(req, SESSION_COOKIE);
    res.clearCookie(SESSION_COOKIE, { path: STATE_COOKIE_PATH });
    const session = refreshToken ? await rotateSession(refreshToken) : null;
    const user = session && (await getUserById(session.userId));
    if (!session || !user) throw new UnauthorizedError('Sign-in did not complete. Please try again.');
    logAction(req, user.username, 'signed in with single sign-on');
    const { accessToken, refreshToken: next } = session;
    res.json(createResponse({ user: toResolved(user), accessToken, refreshToken: next }));
  })
);

/** GET /api/auth/oauth/pending: the account that waits in this browser to be connected. */
oauthRouter.get(
  '/pending',
  asyncHandler(async (req: Request, res: Response) => {
    const { user, providerName } = await pendingConnection(req, res);
    res.json(createResponse({ username: user.username, provider: providerName }));
  })
);

/** DELETE /api/auth/oauth/pending */
oauthRouter.delete(
  '/pending',
  asyncHandler(async (req: Request, res: Response) => {
    await cancelConnection(req, res);
    res.status(204).send();
  })
);

/**
 * POST /api/auth/oauth/link: { password }
 * Connects the login that waits in this browser to the account it found, and signs in. A wrong
 * password leaves it waiting; the sign-in limits count those.
 */
oauthRouter.post(
  '/link',
  createAuthLimiters(),
  asyncHandler(async (req: Request, res: Response) => {
    const { password } = req.body as { password?: unknown };
    if (typeof password !== 'string' || !password) throw new BadRequestError('Password is required');

    const { user, identity, providerName } = await pendingConnection(req, res);
    await requireConnectable(user, identity);
    // Passwords are saved without surrounding spaces, so compare the same way.
    const hash = await checkSignIn(req, user, password.trim());
    if (hash === null) throw new UnauthorizedError('Incorrect password');
    await finishConnection(req, res, hash);
    const tokens = await createSession(user, req, { passwordHash: hash });
    rememberDevice(req, res, user.id, hash);
    await updateLastLogin(user.id);
    logAction(req, user.username, `connected ${providerName} and signed in`);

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

/** The account that has to be connected first, with its password. */
interface ConnectFirst {
  connect: number;
}

/** Tie an SSO login to the account of the person who asked for it while signed in. */
async function connectAccount(userId: number, sessionId: number | null, identity: SsoIdentity): Promise<void> {
  await transaction(async (db) => {
    // Waits for a password reset or a disable under way, which ends the session.
    const owner = await db.query('SELECT 1 FROM users WHERE id = $1 AND NOT disabled FOR UPDATE', [userId]);
    if (owner.rows.length === 0) throw new Error('The account is disabled');
    const session = await db.query('SELECT 1 FROM user_sessions WHERE id = $1', [sessionId]);
    if (sessionId !== null && session.rows.length === 0) throw new Error('The session that asked has ended');
    await saveConnection(db, userId, identity);
  });
}

/** Only a login the account is connected to now will do. */
async function confirmOwner(
  req: Request,
  res: Response,
  { linkUserId, sessionId }: StoredOAuthState,
  identity: SsoIdentity
): Promise<void> {
  const user = await getUserByIdentity(identity);
  if (!user || user.id !== linkUserId || sessionId === null) {
    throw new ForbiddenError('That is not the login this account belongs to.');
  }
  rememberConfirmation(req, res, { userId: user.id, sessionId, ...identity });
}

/**
 * Resolve an SSO identity to a local user.
 *
 *   1. Already connected, by the provider, its address and its id for the person: that user.
 *   2. An account with the same email or username exists: never link it on the
 *      provider's word alone. Its owner confirms with the account's password.
 *   3. Otherwise create an account, if the provider allows it.
 */
export async function resolveOAuthUser(
  providerName: string,
  identity: NormalizedOAuthUser
): Promise<ResolvedOAuthUser | ConnectFirst> {
  const provider = getProvider(providerName);
  if (!provider) throw new BadRequestError(`OAuth provider '${providerName}' is not configured`);
  const sso = identityOf(provider, identity.id);
  const linked = await getUserByIdentity(sso);
  if (linked?.disabled) throw new ForbiddenError('This account is turned off. Ask your administrator to turn it on.');
  if (linked) return toResolved(linked);

  const existing =
    (identity.email ? await getUserByEmailForOAuth(identity.email) : null) ??
    (await getUserByUsernameForOAuth(identity.username));
  if (existing) {
    await requireConnectable(existing, sso);
    return { connect: existing.id };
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
      isInstanceAdmin: isFirstUser,
    });
    await saveConnection(db, created.id, sso);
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
