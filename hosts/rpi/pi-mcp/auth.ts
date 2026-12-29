// Checks that a request came through Cloudflare Access.
// Access adds a signed JWT in the Cf-Access-Jwt-Assertion header to every
// request it lets through. We check its signature, issuer and audience, so a
// request that reaches this port some other way is refused.
import { createRemoteJWKSet, jwtVerify } from "jose";

export type Verifier = (req: Request) => Promise<string | null>;

export function makeAccessVerifier(teamDomain: string, aud: string): Verifier {
  const issuer = `https://${teamDomain}`;
  const jwks = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
  return async (req) => {
    const token = req.headers.get("cf-access-jwt-assertion");
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, jwks, { issuer, audience: aud });
      // email is set for people; service tokens have common_name instead.
      return String(payload.email ?? payload.common_name ?? payload.sub ?? "unknown");
    } catch {
      return null;
    }
  };
}
