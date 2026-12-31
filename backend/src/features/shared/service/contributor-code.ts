import { createHash } from 'node:crypto';

/**
 * SHA-256 of the code supporters get in the Buy Me a Coffee thank-you message, in capitals without
 * dashes. The code is long and random, so the hash does not give it away. To change the code, replace
 * this: accounts that already have the badge keep it.
 */
const CODE_HASH = '2862e3cd271f45a8dd3e960372304958fe3fe3ec79d1a9e77c4d106dde657d3f';

/** Whether this is the supporters' code. Capitals, spaces and dashes don't matter. */
export function isContributorCode(code: string, hash = CODE_HASH): boolean {
  const plain = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return createHash('sha256').update(plain).digest('hex') === hash;
}
