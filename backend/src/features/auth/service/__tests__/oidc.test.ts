import { createServer } from 'http';
import type { AddressInfo } from 'net';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GenericOIDCProvider } from '../oauth/GenericOIDCProvider.js';

let issuer: string;
let keys: Awaited<ReturnType<typeof generateKeyPair>>;
let jwk: object;
let userInfo: object | null;

/** A provider that serves its settings, its keys, and whatever user info a test asks for. */
const server = createServer((req, res) => {
  const answers: Record<string, object | null> = {
    '/.well-known/openid-configuration': {
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
      jwks_uri: `${issuer}/jwks`,
      userinfo_endpoint: `${issuer}/userinfo`,
    },
    '/jwks': { keys: [jwk] },
    '/userinfo': userInfo,
  };
  const body = answers[req.url!];
  res.writeHead(body ? 200 : 500, { 'Content-Type': 'application/json' }).end(JSON.stringify(body ?? {}));
});

beforeAll(async () => {
  keys = await generateKeyPair('RS256');
  jwk = { ...(await exportJWK(keys.publicKey)), kid: 'k', alg: 'RS256' };
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
});
beforeEach(() => {
  userInfo = null;
});

const provider = (scopes?: string[]) =>
  new GenericOIDCProvider({ name: 'sso', clientId: 'app', clientSecret: 'not-real', issuerUrl: issuer, scopes });

const idToken = (claims: object = {}, key = keys.privateKey) =>
  new SignJWT({ nonce: 'n', preferred_username: 'greta', ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'k' })
    .setSubject('g-1')
    .setIssuer(issuer)
    .setAudience('app')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(key);

describe('who signed in', () => {
  it('comes from the ID token, with details from the user info', async () => {
    userInfo = { sub: 'g-1', email: 'greta@example.com' };
    const tokens = { access_token: 'a', id_token: await idToken() };
    expect(await provider().identify(tokens, 'n')).toMatchObject({ id: 'g-1', username: 'greta', email: 'greta@example.com' });
  });

  it('still works when the provider has no user info', async () => {
    expect(await provider().identify({ access_token: 'a', id_token: await idToken() }, 'n')).toMatchObject({ id: 'g-1' });
  });

  it('is refused without an ID token', async () => {
    userInfo = { sub: 'g-1' };
    await expect(provider().identify({ access_token: 'a' }, 'n')).rejects.toThrow(/no ID token/);
  });

  it('is refused when the user info is about someone else', async () => {
    userInfo = { sub: 'admin-1', preferred_username: 'admin' };
    await expect(provider().identify({ access_token: 'a', id_token: await idToken() }, 'n')).rejects.toThrow(/someone else/);
  });

  it('ignores user info that does not say who it is about', async () => {
    userInfo = { preferred_username: 'admin', email: 'admin@example.com' };
    const user = await provider().identify({ access_token: 'a', id_token: await idToken() }, 'n');
    expect(user).toMatchObject({ id: 'g-1', username: 'greta', email: null });
  });

  it('is refused for a token from another sign-in or signed by someone else', async () => {
    await expect(provider().identify({ id_token: await idToken({ nonce: 'other' }) }, 'n')).rejects.toThrow(/nonce/);
    const forged = await idToken({}, (await generateKeyPair('RS256')).privateKey);
    await expect(provider().identify({ id_token: forged }, 'n')).rejects.toThrow(/validation failed/);
  });
});

it('always asks for an ID token, even if the scopes in the settings leave it out', () => {
  expect(provider(['profile', 'groups']).scopes).toEqual(['openid', 'profile', 'groups']);
  expect(provider(['profile', 'openid']).scopes.filter((s) => s === 'openid')).toHaveLength(1);
});
