// pi-mcp: a small MCP server for Claude, meant to sit behind a Cloudflare
// tunnel and Cloudflare Access on the Pi.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { makeAccessVerifier, type Verifier } from "./auth.ts";
import { registerTools } from "./tools.ts";

const port = Number(Deno.env.get("PI_MCP_PORT") ?? "56703");
const devNoAuth = Deno.env.get("PI_MCP_DEV_NO_AUTH") === "1";
const team = Deno.env.get("PI_MCP_ACCESS_TEAM_DOMAIN"); // e.g. yourteam.cloudflareaccess.com
const aud = Deno.env.get("PI_MCP_ACCESS_AUD"); // the Access application's AUD tag

let verify: Verifier;
if (devNoAuth) {
  console.warn("PI_MCP_DEV_NO_AUTH=1: Access check is OFF. Only use this for local testing.");
  verify = () => Promise.resolve("local-dev");
} else if (team && aud) {
  verify = makeAccessVerifier(team, aud);
} else {
  console.error(
    "Set PI_MCP_ACCESS_TEAM_DOMAIN and PI_MCP_ACCESS_AUD (or PI_MCP_DEV_NO_AUTH=1 for local testing).",
  );
  Deno.exit(1);
}

function newServer() {
  const server = new McpServer({ name: "pi-mcp", version: "0.1.0" });
  registerTools(server);
  return server;
}

Deno.serve({ hostname: "127.0.0.1", port }, async (req) => {
  const url = new URL(req.url);
  if (url.pathname !== "/mcp") return new Response("Not found", { status: 404 });

  const caller = await verify(req);
  if (!caller) return new Response("Forbidden", { status: 403 });

  // Stateless: a fresh server and transport for each request, nothing kept in memory.
  const server = newServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(req, {
    authInfo: { token: "", clientId: caller, scopes: [], extra: { caller } },
  });
});
