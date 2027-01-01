import { issuerOf } from './addresses.js';

/** What OAUTH_PROVIDER and OAUTH_ISSUER_URL say, blank when they are not set. */
export function envProvider(): { name: string; issuer: string } {
  return {
    name: (process.env.OAUTH_PROVIDER ?? '').trim().toLowerCase(),
    issuer: issuerOf(process.env.OAUTH_ISSUER_URL ?? ''),
  };
}
