/**
 * Admin CRUD routes for OAuth/OIDC providers. Instance admin only.
 * Mounted at /api/admin/oauth-providers.
 */

import { Router, Response, NextFunction } from 'express';
import { authenticate, requireInstanceAdmin, type AuthRequest } from '../middleware/auth.js';
import { asyncHandler, BadRequestError, NotFoundError, ValidationError } from '../middleware/error-handler.js';
import { limitAdminPasswords } from '../middleware/rate-limit.js';
import { validatePositiveInteger } from '../middleware/validation.js';
import { createResponse } from '../types/api.js';
import {
  getAllOAuthProviders,
  getOAuthProviderById,
  createOAuthProviderRow,
  newProviderName,
  updateOAuthProviderRow,
  deleteOAuthProviderRow,
  type OAuthProviderRow,
} from '../db/oauth.js';
import { createProvider, reloadOAuthProviders } from '../features/auth/service/oauth/index.js';
import { callbackUrl, issuerOf } from '../features/auth/service/oauth/addresses.js';
import { requireAdminPassword } from '../features/auth/service/reauth.js';
import { unseal } from '../features/auth/service/secret-box.js';
import { getUserById } from '../db/oauth.js';

export const oauthAdminRouter = Router();

oauthAdminRouter.use(authenticate);
oauthAdminRouter.use(requireInstanceAdmin);

const SUPPORTED_TYPES = new Set(['authentik', 'generic_oidc']);

interface ProviderInput {
  name?: string;
  displayName?: string;
  providerType?: string;
  clientId?: string;
  clientSecret?: string;
  issuerUrl?: string;
  scopes?: string;
  autoRegister?: boolean;
  enabled?: boolean;
}

function shapeForResponse(row: OAuthProviderRow): Record<string, unknown> {
  return {
    id: row.id,
    name: row.name,
    displayName: row.display_name,
    providerType: row.provider_type,
    clientId: row.client_id,
    issuerUrl: row.issuer_url,
    scopes: row.scopes,
    autoRegister: row.auto_register,
    enabled: row.enabled,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
    // client_secret intentionally omitted from responses
    hasClientSecret: !!row.client_secret && unseal(row.client_secret) !== null,
  };
}

oauthAdminRouter.get(
  '/',
  asyncHandler(async (_req: AuthRequest, res: Response) => {
    const rows = await getAllOAuthProviders();
    res.json(createResponse(rows.map(shapeForResponse)));
  })
);

/**
 * POST /api/admin/oauth-providers/test: { id?, providerType, issuerUrl, clientId, clientSecret? }
 * Tries settings that need not be saved. The saved secret is used for a blank one, but only at the
 * address it was saved for, so it never goes to another server. `works` is null when the client ID
 * and secret could not be checked.
 */
oauthAdminRouter.post(
  '/test',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const body = parseInput(req.body);
    const issuerUrl = parseIssuer(body.issuerUrl);
    const id = req.body.id == null ? null : validatePositiveInteger(req.body.id, 'id');
    const saved = id === null ? null : await getOAuthProviderById(id);
    if (id !== null && !saved) throw new NotFoundError('OAuth provider');
    const sameAddress = saved !== null && issuerOf(saved.issuer_url) === issuerOf(issuerUrl);
    const savedSecret = sameAddress ? unseal(saved.client_secret) : null;
    const provider = createProvider({
      type: body.providerType ?? 'generic_oidc',
      name: 'test',
      clientId: (body.clientId ?? '').trim(),
      clientSecret: body.clientSecret || savedSecret || '',
      issuerUrl,
    });
    if (!provider) throw new BadRequestError('providerType must be one of: authentik, generic_oidc');
    if (sameAddress && savedSecret === null && !body.clientSecret) {
      res.json(createResponse({ works: false, reason: 'The saved client secret can’t be read any more. Enter it again.' }));
      return;
    }
    res.json(createResponse(await provider.check(callbackUrl(req))));
  })
);

/** Refuses anything of the wrong type, and leaves out what is not sent. */
function parseInput(body: Record<string, unknown>): ProviderInput {
  const sent = (names: readonly (keyof ProviderInput)[], type: 'string' | 'boolean') =>
    names
      .filter((name) => body[name] != null)
      .map((name) => {
        if (typeof body[name] !== type) throw new ValidationError(`${name} must be a ${type}`, name);
        return [name, body[name]];
      });
  return Object.fromEntries([
    ...sent(['name', 'displayName', 'providerType', 'clientId', 'clientSecret', 'issuerUrl', 'scopes'], 'string'),
    ...sent(['autoRegister', 'enabled'], 'boolean'),
  ]) as ProviderInput;
}

function parseIssuer(value: unknown): string {
  const issuerUrl = typeof value === 'string' ? value.trim() : '';
  if (!/^https?:$/.test(URL.parse(issuerUrl)?.protocol ?? '')) {
    throw new ValidationError('issuerUrl must be a valid URL', 'issuerUrl');
  }
  return issuerUrl;
}

/** Refuse a change that would leave the admin making it with no way to sign in. */
async function requireOwnWayIn(req: AuthRequest, provider: OAuthProviderRow): Promise<void> {
  const me = await getUserById(req.userId!);
  if (me && !me.password_hash && me.oauth_provider === provider.name) {
    throw new BadRequestError('You sign in with this provider and have no password. Have another administrator set one for you first.');
  }
}

/** POST /api/admin/oauth-providers. Without a name or type it makes them itself. Takes your own currentPassword, because a provider decides who people are. */
oauthAdminRouter.post(
  '/',
  limitAdminPasswords,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const body = parseInput(req.body);
    const displayName = (body.displayName ?? '').trim();
    const providerType = (body.providerType ?? 'generic_oidc').trim().toLowerCase();
    const clientId = (body.clientId ?? '').trim();
    const clientSecret = body.clientSecret ?? '';
    const issuerUrl = parseIssuer(body.issuerUrl);
    const scopes = (body.scopes ?? 'openid,profile,email').trim();

    if (!displayName) throw new BadRequestError('displayName is required');
    if (!SUPPORTED_TYPES.has(providerType))
      throw new BadRequestError('providerType must be one of: authentik, generic_oidc');
    if (!clientId) throw new BadRequestError('clientId is required');
    if (!clientSecret) throw new BadRequestError('clientSecret is required');
    await requireAdminPassword(req);
    const row = await createOAuthProviderRow({
      name: body.name?.trim() || (await newProviderName(displayName)),
      displayName,
      providerType,
      clientId,
      clientSecret,
      issuerUrl,
      scopes,
      autoRegister: body.autoRegister ?? true,
      enabled: body.enabled ?? true,
    });

    await reloadOAuthProviders();
    res.status(201).json(createResponse(shapeForResponse(row)));
  })
);

/**
 * PUT /api/admin/oauth-providers/:id: any of the settings. A new address, client ID or secret, or turning
 * it on, also takes your own currentPassword.
 */
oauthAdminRouter.put(
  '/:id',
  limitAdminPasswords,
  asyncHandler(async (req: AuthRequest, res: Response, _next: NextFunction) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) throw new BadRequestError('Invalid provider id');

    const existing = await getOAuthProviderById(id);
    if (!existing) throw new NotFoundError('OAuth provider');

    const body = parseInput(req.body);
    if (body.providerType && !SUPPORTED_TYPES.has(body.providerType.toLowerCase())) {
      throw new BadRequestError('providerType must be one of: authentik, generic_oidc');
    }
    if (body.clientId?.trim() === '') throw new ValidationError('clientId is required', 'clientId');
    const issuerUrl = body.issuerUrl ? parseIssuer(body.issuerUrl) : undefined;
    const moved = issuerUrl !== undefined && issuerOf(issuerUrl) !== issuerOf(existing.issuer_url);
    if (moved && !body.clientSecret) {
      throw new ValidationError('Enter the client secret again, because the address changed', 'clientSecret');
    }
    const newClient = (body.clientId !== undefined && body.clientId !== existing.client_id) || !!body.clientSecret;
    if (moved || newClient || (body.enabled && !existing.enabled)) await requireAdminPassword(req);
    if (moved || (body.enabled === false && existing.enabled)) await requireOwnWayIn(req, existing);

    const updated = await updateOAuthProviderRow(id, {
      displayName: body.displayName,
      providerType: body.providerType?.toLowerCase(),
      clientId: body.clientId,
      clientSecret: body.clientSecret,
      issuerUrl,
      scopes: body.scopes,
      autoRegister: body.autoRegister,
      enabled: body.enabled,
    });
    if (!updated) throw new NotFoundError('OAuth provider');

    await reloadOAuthProviders();
    res.json(createResponse(shapeForResponse(updated)));
  })
);

oauthAdminRouter.delete(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) throw new BadRequestError('Invalid provider id');
    const existing = await getOAuthProviderById(id);
    if (existing) await requireOwnWayIn(req, existing);
    const deleted = await deleteOAuthProviderRow(id);
    if (!deleted) throw new NotFoundError('OAuth provider');
    await reloadOAuthProviders();
    res.status(204).send();
  })
);
