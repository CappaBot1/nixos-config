import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerTools } from "./tools.ts";

type Result = { isError?: boolean; content: { text: string }[] };

// Calls a tool the way Claude would, with a stand-in for Whipstaff, so a test
// never wakes the real PC.
async function run(
  tool: string,
  args: Record<string, unknown>,
  { key = "whip_abc\n", status = 200, body = '{"text":"done"}', location = "" } = {},
) {
  const keyFile = await Deno.makeTempFile();
  await Deno.writeTextFile(keyFile, key);
  const seen: string[] = [];
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen: () => {} },
    async (req) => {
      const path = new URL(req.url).pathname;
      seen.push(
        `${req.method} ${path} ${req.headers.get("authorization")} ${await req.text()}`.trim(),
      );
      return new Response(body, { status, headers: location ? { location } : {} });
    },
  );
  Deno.env.set("PI_MCP_WHIPSTAFF_URL", `http://127.0.0.1:${server.addr.port}`);
  Deno.env.set("PI_MCP_WHIPSTAFF_KEY_FILE", keyFile);

  const mcp = new McpServer({ name: "test", version: "0" });
  registerTools(mcp);
  const client = new Client({ name: "test", version: "0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await mcp.connect(serverSide);
  await client.connect(clientSide);
  try {
    const result = await client.callTool({ name: tool, arguments: args }) as Result;
    return { ok: !result.isError, text: result.content[0].text, seen };
  } finally {
    await client.close();
    await server.shutdown();
    await Deno.remove(keyFile);
  }
}

function check(condition: boolean, about: unknown) {
  if (!condition) throw new Error(JSON.stringify(about));
}

const call = { name: "set_claude_page", arguments: { text: "hi" } };

Deno.test("lists Whipstaff's tools", async () => {
  const r = await run("whipstaff_list_tools", {}, { body: '[{"name":"set_claude_page"}]' });
  check(r.ok && r.text.includes("set_claude_page"), r);
  check(r.seen.join() === "GET /mcp Bearer whip_abc", r);
});
Deno.test("calls a tool with its arguments", async () => {
  const r = await run("whipstaff_call_tool", call);
  check(r.ok && r.text === "done", r);
  check(r.seen.join() === 'POST /mcp/set_claude_page Bearer whip_abc {"text":"hi"}', r);
});
Deno.test("arguments can be left out", async () => {
  const r = await run("whipstaff_call_tool", { name: "wakeonlan" });
  check(r.ok && r.seen.join() === "POST /mcp/wakeonlan Bearer whip_abc {}", r);
});
Deno.test("wakeonlan calls Whipstaff's tool", async () => {
  const r = await run("wakeonlan", {});
  check(r.ok && r.seen.join() === "POST /mcp/wakeonlan Bearer whip_abc {}", r);
});
Deno.test("passes on a tool's error", async () => {
  for (const status of [400, 500]) {
    const r = await run("whipstaff_call_tool", call, { status, body: '{"error":"no good"}' });
    check(!r.ok && r.text === "no good", r);
  }
});
Deno.test("unknown tools and an old Whipstaff are explained", async () => {
  const missing = { status: 404, body: "Not found" };
  const tool = await run("whipstaff_call_tool", call, missing);
  check(!tool.ok && tool.text.includes("no tool by that name"), tool);
  const list = await run("whipstaff_list_tools", {}, missing);
  check(!list.ok && list.text.includes("updated"), list);
});
Deno.test("refused key fails", async () => {
  for (const status of [401, 403]) {
    const r = await run("whipstaff_call_tool", call, { status, body: "Forbidden" });
    check(!r.ok && r.text.includes("refused the key"), r);
  }
});
Deno.test("no key set up, nothing sent", async () => {
  const r = await run("whipstaff_call_tool", call, { key: "missing" });
  check(!r.ok && r.seen.length === 0, r);
});
Deno.test("invalid names are refused, nothing sent", async () => {
  for (const name of ["../wakeonlan", "a/b", "a?b", "%2e%2e", "A", ""]) {
    const r = await run("whipstaff_call_tool", { name });
    check(!r.ok && r.seen.length === 0, { name, ...r });
  }
});
Deno.test("redirects are not followed", async () => {
  const r = await run("whipstaff_call_tool", call, { status: 307, location: "/elsewhere" });
  check(!r.ok && r.seen.length === 1, r);
});
Deno.test("oversized and odd replies fail", async () => {
  const big = JSON.stringify({ text: "a".repeat(300_000) });
  for (const body of [big, "not json", "null", "{}"]) {
    const r = await run("whipstaff_call_tool", call, { body });
    check(!r.ok, { body: body.slice(0, 20), text: r.text });
  }
});
