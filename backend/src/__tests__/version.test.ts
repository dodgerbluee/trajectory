import { describe, expect, it } from 'vitest';
import { releaseNumber } from '../version.js';

describe('releaseNumber', () => {
  it('takes a release number, with or without a v', () => {
    expect(releaseNumber('1.4.2')).toBe('1.4.2');
    expect(releaseNumber('v1.4.2')).toBe('1.4.2');
  });

  it('never passes a commit or a date off as a release', () => {
    for (const raw of [undefined, '', 'dev', 'latest', 'dev-20261229-5c0eec3', '5c0eec3']) {
      expect(releaseNumber(raw)).toBe('dev');
    }
  });
});
