/**
 * JWT signing secrets. In production the app refuses to start unless both are
 * set, long, different from each other, and not copied from an example file.
 */

const MIN_LENGTH = 32;
const PLACEHOLDER = /change|example|placeholder|your[_-]/i;

export function checkSecret(name: string, value: string | undefined): string {
  const secret = (value ?? '').trim();
  const fix = 'Generate one with: openssl rand -hex 32';
  if (!secret) throw new Error(`${name} is not set. ${fix}`);
  if (PLACEHOLDER.test(secret)) throw new Error(`${name} is still the example value. ${fix}`);
  if (secret.length < MIN_LENGTH) throw new Error(`${name} must be at least ${MIN_LENGTH} characters. ${fix}`);
  return secret;
}

export function loadSecrets(env: NodeJS.ProcessEnv): { access: string; refresh: string } {
  if (env.NODE_ENV !== 'production') {
    return {
      access: env.JWT_SECRET?.trim() || 'development-access',
      refresh: env.JWT_REFRESH_SECRET?.trim() || 'development-refresh',
    };
  }
  const access = checkSecret('JWT_SECRET', env.JWT_SECRET);
  const refresh = checkSecret('JWT_REFRESH_SECRET', env.JWT_REFRESH_SECRET);
  if (access === refresh) throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be different.');
  return { access, refresh };
}
