// The local stand-in for the external authorization server, shared by the demo scripts: it only publishes the JWKS.
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

export const LOOPBACK = '127.0.0.1';

// The MCP's resource URL must carry its port before the server starts, so a probe picks a free one.
// shortcut: the probed port can be taken between the probe and the bind, fine for a local demo.
export const freePort = async (): Promise<number> => {
  const probe = Bun.serve({
    port: 0,
    hostname: LOOPBACK,
    fetch: () => new Response(''),
  });
  const port = probe.port as number;
  await probe.stop(true);
  return port;
};

export type LocalIssuer = {
  issuer: string;
  jwksUri: string;
  mint(scope: string, audience: string, expiresIn?: string): Promise<string>;
  stop(): Promise<void>;
};

export async function startLocalIssuer(): Promise<LocalIssuer> {
  const { privateKey, publicKey } = await generateKeyPair('ES256', {
    extractable: true,
  });
  const kid = 'demo-key';
  const jwk = {
    ...(await exportJWK(publicKey)),
    kid,
    alg: 'ES256',
    use: 'sig',
  };
  const server = Bun.serve({
    port: 0,
    hostname: LOOPBACK,
    fetch(request) {
      if (new URL(request.url).pathname === '/jwks.json')
        return Response.json({ keys: [jwk] });
      return new Response('not found', { status: 404 });
    },
  });
  const issuer = `http://${LOOPBACK}:${server.port}`;
  return {
    issuer,
    jwksUri: `${issuer}/jwks.json`,
    mint: (scope, audience, expiresIn = '5m') =>
      new SignJWT({ scope, client_id: 'demo-client' })
        .setProtectedHeader({ alg: 'ES256', kid })
        .setIssuer(issuer)
        .setAudience(audience)
        .setIssuedAt()
        .setExpirationTime(expiresIn)
        .sign(privateKey),
    stop: () => server.stop(true),
  };
}
