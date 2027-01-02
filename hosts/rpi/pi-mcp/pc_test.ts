import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { checkPc, type Ping } from "./pc.ts";
import { registerTools } from "./tools.ts";

// A stand-in for ping and the clock, so a test takes no time and pings nothing.
async function run(waitSeconds: number, answersOn = Infinity, address = "192.0.2.1") {
  if (address) Deno.env.set("PI_MCP_PC_ADDRESS", address);
  else Deno.env.delete("PI_MCP_PC_ADDRESS");
  let time = 0;
  const at: number[] = [];
  const result = await checkPc(waitSeconds, {
    ping: (): Promise<Ping> => {
      at.push(time / 1000);
      time += 2000; // how long a ping with no reply takes
      return Promise.resolve(
        at.length >= answersOn ? { online: true, ms: 1.5 } : { online: false },
      );
    },
    wait: (ms) => {
      time += ms;
      return Promise.resolve();
    },
    now: () => time,
  });
  return { result, at };
}

function check(condition: boolean, about: unknown) {
  if (!condition) throw new Error(JSON.stringify(about));
}

Deno.test("pings once by default", async () => {
  const r = await run(0);
  check(r.result.ok && !r.result.online && r.result.tries === 1, r);
});

Deno.test("pings every 5 seconds until the time is up", async () => {
  const r = await run(12);
  check(r.at.join() === "0,5,10", r);
});

Deno.test("stops when the PC answers", async () => {
  const r = await run(60, 3);
  check(r.result.ok && r.result.online && r.result.ms === 1.5 && r.result.tries === 3, r);
});

Deno.test("never pings more than 24 times", async () => {
  const r = await run(120);
  check(r.at.length === 24 && r.at.at(-1) === 115, r);
});

Deno.test("fails without an address, or with one that looks like an option", async () => {
  for (const address of ["", "-f"]) {
    const r = await run(0, 1, address);
    check(!r.result.ok && r.at.length === 0, r);
  }
});

Deno.test("a ping that can't run is an error", async () => {
  Deno.env.set("PI_MCP_PC_ADDRESS", "192.0.2.1");
  const r = await checkPc(60, { ping: () => Promise.reject(new Error("ping is not installed.")) });
  check(!r.ok && r.message === "ping is not installed.", r);
});

Deno.test("is listed as read-only and takes only wait_seconds", async () => {
  Deno.env.delete("PI_MCP_PC_ADDRESS");
  const mcp = new McpServer({ name: "test", version: "0" });
  registerTools(mcp);
  const client = new Client({ name: "test", version: "0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await mcp.connect(serverSide);
  await client.connect(clientSide);
  try {
    const tool = (await client.listTools()).tools.find((t: { name: string }) => t.name === "pc_online");
    check(tool?.annotations?.readOnlyHint === true, tool);
    check(tool?.inputSchema.additionalProperties === false, tool);
    check(!tool?.inputSchema.required?.length, tool);
    for (const args of [{ wait_seconds: 121 }, { wait_seconds: 1.5 }, { address: "x" }, {}]) {
      const r = await client.callTool({ name: "pc_online", arguments: args });
      check(r.isError === true, { args, r });
    }
    console.log(JSON.stringify(tool?.inputSchema));
  } finally {
    await client.close();
  }
});
