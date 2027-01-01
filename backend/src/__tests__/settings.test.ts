import { describe, expect, it, vi } from 'vitest';
import { checkSettings } from '../settings.js';

const DATABASE_URL = 'postgresql://sam@db.example.com/records';

describe('checkSettings', () => {
  it('takes what people have', () => {
    expect(checkSettings({ DATABASE_URL })).toEqual({ port: 5017 });
    expect(checkSettings({ DATABASE_URL, APP_PORT: ' 3007 ', TRUST_PROXY: 'loopback, 10.0.0.0/8', TZ: 'Europe/Berlin' })).toEqual({ port: 3007 });
  });

  it.each([
    ['APP_PORT', 'web'],
    ['APP_PORT', '70000'],
    ['TRUST_PROXY', 'my-proxy'],
    ['DATABASE_URL', ''],
  ])('names %s when it is %j', (name, value) => {
    expect(() => checkSettings({ DATABASE_URL, [name]: value })).toThrow(name);
  });

  it('starts with an unknown TZ, and says so', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    expect(checkSettings({ DATABASE_URL, TZ: 'Nowhere' }).port).toBe(5017);
    expect(String(warn.mock.calls)).toContain("TZ is 'Nowhere'");
    warn.mockRestore();
    vi.unstubAllEnvs();
  });
});
