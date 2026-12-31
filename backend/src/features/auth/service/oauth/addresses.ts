import type { Request } from 'express';

/** The address the browser used. Forwarded headers only count when TRUST_PROXY is set. */
export function baseUrl(req: Request): string {
  const forwardedHost = req.app.get('trust proxy') ? req.get('x-forwarded-host')?.split(',')[0].trim() : undefined;
  return `${req.protocol}://${forwardedHost || req.get('host')}`;
}

/** Where providers send people back to. An admin has to allow this address at the provider. */
export const callbackUrl = (req: Request): string => `${baseUrl(req)}/api/auth/oauth/callback`;

/** The same issuer however its address was typed. Accounts are tied to this. */
export function issuerOf(issuerUrl: string): string {
  return issuerUrl
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/\.well-known\/openid-configuration$/, '')
    .replace(/\/+$/, '');
}
