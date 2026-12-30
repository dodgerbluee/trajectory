import { describe, expect, it } from 'vitest';
import { validateEmail } from '../auth.js';

describe('validateEmail', () => {
  it('accepts an ordinary address and refuses a malformed one', () => {
    expect(validateEmail('sam@example.com')).toBe(true);
    expect(validateEmail('sam@example')).toBe(false);
  });

  it('refuses a huge address at once instead of freezing the server', () => {
    const started = performance.now();
    expect(validateEmail(`!@${'!.'.repeat(50_000)}@`)).toBe(false);
    expect(performance.now() - started).toBeLessThan(100);
  });
});
