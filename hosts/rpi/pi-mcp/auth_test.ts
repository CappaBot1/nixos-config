import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { makeAccessVerifier } from "./auth.ts";

const team = "example.cloudflareaccess.com";
const aud = "test-aud";
const good = await generateKeyPair("RS256");
const evil = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(good.publicKey)), kid: "k1", alg: "RS256" };
globalThis.fetch = (() =>
  Promise.resolve(new Response(JSON.stringify({ keys: [jwk] }), {
    headers: { "content-type": "application/json" },
  }))) as typeof fetch;

const sign = (key: CryptoKey, claims: { aud: string; iss: string }) =>
  new SignJWT({ email: "me@example.com" }).setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(claims.iss).setAudience(claims.aud).setIssuedAt().setExpirationTime("5m").sign(key);
const req = (t?: string) =>
  new Request("http://x/mcp", { headers: t ? { "cf-access-jwt-assertion": t } : {} });
const verify = makeAccessVerifier(team, aud);
const iss = `https://${team}`;

Deno.test("valid token passes", async () => {
  if (await verify(req(await sign(good.privateKey, { aud, iss }))) !== "me@example.com") throw 1;
});
Deno.test("missing header fails", async () => {
  if (await verify(req()) !== null) throw 1;
});
Deno.test("wrong audience fails", async () => {
  if (await verify(req(await sign(good.privateKey, { aud: "other", iss }))) !== null) throw 1;
});
Deno.test("wrong issuer fails", async () => {
  if (await verify(req(await sign(good.privateKey, { aud, iss: "https://evil.example" }))) !== null) throw 1;
});
Deno.test("wrong key fails", async () => {
  if (await verify(req(await sign(evil.privateKey, { aud, iss }))) !== null) throw 1;
});
