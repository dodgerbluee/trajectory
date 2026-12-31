/** A pretend OpenID Connect provider that signs in whoever a test asks for. */

import { createServer } from 'http';
import type { AddressInfo } from 'net';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

export const CLIENT = { id: 'trajectory', secret: 'a-client-secret' };

export async function startProvider(port = 0) {
  const keys = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(keys.publicKey)), kid: 'k', alg: 'RS256' };
  const codes = new Map<string, { nonce: string; claims: object }>();
  /** Everything sent to the token address, to see which secrets went out. */
  const received: URLSearchParams[] = [];
  let issuer = '';

  const server = createServer((req, res): void => {
    const answer = (status: number, body: object): void => {
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    };
    const url = new URL(req.url!, issuer);
    if (url.pathname === '/.well-known/openid-configuration') {
      return answer(200, {
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/jwks`,
      });
    }
    if (url.pathname === '/jwks') return answer(200, { keys: [jwk] });
    if (url.pathname === '/authorize') {
      // Signs in at once, as the person named in the `as` cookie or as Greta.
      const as = /as=(\w+)/.exec(req.headers.cookie ?? '')?.[1] ?? 'greta';
      res.writeHead(302, { Location: approve(url.href, { sub: `${as}-1`, preferred_username: as, auth_time: Math.floor(Date.now() / 1000) }) }).end();
      return;
    }
    if (url.pathname !== '/token') return answer(404, {});

    let text = '';
    req.on('data', (chunk) => (text += chunk));
    req.on('end', async (): Promise<void> => {
      const form = new URLSearchParams(text);
      received.push(form);
      if (form.get('client_id') !== CLIENT.id || form.get('client_secret') !== CLIENT.secret) {
        return answer(401, { error: 'invalid_client', error_description: 'Unknown client' });
      }
      const login = codes.get(form.get('code') ?? '');
      if (!login) return answer(400, { error: 'invalid_grant' });
      const id_token = await new SignJWT({ nonce: login.nonce, ...login.claims })
        .setProtectedHeader({ alg: 'RS256', kid: 'k' })
        .setIssuer(issuer)
        .setAudience(CLIENT.id)
        .setIssuedAt()
        .setExpirationTime('5m')
        .sign(keys.privateKey);
      answer(200, { access_token: 'a', id_token });
    });
  });
  await new Promise<void>((done) => server.listen(port, '127.0.0.1', done));
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  /** Sign someone in on the page the app sent them to. Returns the address they are sent back to. */
  function approve(authorizationUrl: string, claims: { sub: string; [claim: string]: unknown }): string {
    const { searchParams } = new URL(authorizationUrl);
    const code = `code-${codes.size}`;
    codes.set(code, { nonce: searchParams.get('nonce')!, claims });
    return `${searchParams.get('redirect_uri')}?${new URLSearchParams({ code, state: searchParams.get('state')! })}`;
  }

  return { issuer, approve, received, close: () => server.close() };
}
