import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { isContributorCode } from '../contributor-code.js';

const hash = createHash('sha256').update('TRAJABCD2345').digest('hex');

describe('isContributorCode', () => {
  it.each(['TRAJ-ABCD-2345', 'traj abcd 2345', ' trajabcd2345\n'])('accepts %j however it was typed', (code) => {
    expect(isContributorCode(code, hash)).toBe(true);
  });

  it.each(['', 'TRAJ-ABCD-2346', 'TRAJ-ABCD', hash])('refuses %j', (code) => {
    expect(isContributorCode(code, hash)).toBe(false);
  });
});
