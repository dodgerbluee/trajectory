import { describe, expect, it } from 'vitest';
import { formatVersion, releaseUrl } from '../version';

describe('formatVersion', () => {
  it('prefixes releases, leaves dev tags alone and names unversioned builds', () => {
    expect(formatVersion('1.2.1')).toBe('v1.2.1');
    expect(formatVersion('dev-20261229-5c0eec3')).toBe('dev-20261229-5c0eec3');
    expect(formatVersion('')).toBe('local build');
    expect(formatVersion(undefined)).toBe('local build');
  });
});

describe('releaseUrl', () => {
  it('opens the release itself, or the list for other builds', () => {
    const releases = 'https://github.com/trajectoryapp/trajectory/releases';
    expect(releaseUrl('v0.2.1')).toBe(`${releases}/tag/v0.2.1`);
    expect(releaseUrl('dev-20261229-5c0eec3')).toBe(releases);
    expect(releaseUrl('local build')).toBe(releases);
  });
});
