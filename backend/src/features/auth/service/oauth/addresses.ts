import type { Request } from 'express';

/** The address the browser used. Forwarded headers only count when TRUST_PROXY is set. */
export function baseUrl(req: Request): string {
  const forwardedHost = req.app.get('trust proxy') ? req.get('x-forwarded-host')?.split(',')[0].trim() : undefined;
  return `${req.protocol}://${forwardedHost || req.get('host')}`;
}

/** Where providers send people back to. An admin has to allow this address at the provider. */
export const callbackUrl = (req: Request): string => `${baseUrl(req)}/api/auth/oauth/callback`;

const DISCOVERY = '/.well-known/openid-configuration';

function withoutEndSlashes(address: string): string {
  let end = address.length;
  while (address[end - 1] === '/') end--;
  return address.slice(0, end);
}

/** The same issuer however its address was typed. Accounts are tied to this. */
export function issuerOf(issuerUrl: string): string {
  const address = withoutEndSlashes(issuerUrl.trim());
  return address.endsWith(DISCOVERY) ? withoutEndSlashes(address.slice(0, -DISCOVERY.length)) : address;
}
