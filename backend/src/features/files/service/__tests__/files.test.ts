import { describe, expect, it } from 'vitest';
import { storedPath } from '../files.js';

describe('storedPath', () => {
  it('resolves a plain file name', () => {
    expect(storedPath('avatar', 'avatar-1.png')).toMatch(/\/avatar-1\.png$/);
  });

  it.each(['../secret', '/etc/passwd', 'a/b.png', '..', '.env', 'a\\b', 'a\0b', ''])('refuses %j', (name) => {
    expect(storedPath('attachment', name)).toBeNull();
  });
});
