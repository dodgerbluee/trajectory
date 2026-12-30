import { describe, expect, it } from 'vitest';
import { loadSecrets } from '../secrets.js';

const A = 'a1'.repeat(32);
const B = 'b2'.repeat(32);
const load = (access?: string, refresh?: string) =>
  loadSecrets({ NODE_ENV: 'production', JWT_SECRET: access, JWT_REFRESH_SECRET: refresh });

describe('loadSecrets in production', () => {
  it('accepts two long random values', () => {
    expect(load(A, B)).toEqual({ access: A, refresh: B });
  });

  it.each([
    ['missing', undefined, B, /JWT_SECRET is not set/],
    ['missing refresh', A, ' ', /JWT_REFRESH_SECRET is not set/],
    ['short', 'abc123', B, /at least 32/],
    ['the same', A, A, /different/],
    ['the old example', 'CHANGE_THIS_USE_STRONG_RANDOM_SECRET', B, /example value/],
    ['the old dev example', 'change-me-in-production-use-strong-random-secret', B, /example value/],
  ])('refuses %s', (_name, access, refresh, message) => {
    expect(() => load(access, refresh)).toThrow(message);
  });

  it('does not need any in development', () => {
    expect(loadSecrets({ NODE_ENV: 'development' }).access).toBeTruthy();
  });
});
