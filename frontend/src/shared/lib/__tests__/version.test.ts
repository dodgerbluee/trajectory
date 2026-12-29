import { describe, expect, it } from 'vitest';
import { formatVersion } from '../version';

describe('formatVersion', () => {
  it('prefixes releases, leaves dev tags alone and names unversioned builds', () => {
    expect(formatVersion('1.2.1')).toBe('v1.2.1');
    expect(formatVersion('dev-20261229-5c0eec3')).toBe('dev-20261229-5c0eec3');
    expect(formatVersion('')).toBe('local build');
    expect(formatVersion(undefined)).toBe('local build');
  });
});
