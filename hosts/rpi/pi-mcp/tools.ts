// Tools Claude can call. Add a new tool by adding another register...()
// function here and calling it from registerTools().
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { checkPc } from "./pc.ts";
import { callTool, listTools, toolName } from "./whipstaff.ts";

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });

function registerPiStatus(server: McpServer) {
  server.registerTool(
    "pi_status",
    {
      title: "Pi status",
      description:
        "Read-only health check of the Raspberry Pi: hostname, uptime, load, memory and free disk space.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const mem = Deno.systemMemoryInfo();
      const gb = (b: number) => (b / 1024 ** 3).toFixed(2) + " GB";
      const up = Deno.osUptime();
      const df = await new Deno.Command("df", { args: ["-h", "--output=avail,size,target", "/"] })
        .output()
        .then((o) => new TextDecoder().decode(o.stdout).trim())
        .catch(() => "df unavailable");
      return text(
        [
          `host: ${Deno.hostname()}`,
          `time: ${new Date().toISOString()}`,
          `uptime: ${Math.floor(up / 3600)}h ${Math.floor((up % 3600) / 60)}m`,
          `load: ${Deno.loadavg().map((n) => n.toFixed(2)).join(" ")}`,
          `memory: ${gb(mem.available)} free of ${gb(mem.total)}`,
          `disk:\n${df}`,
        ].join("\n"),
      );
    },
  );
}

function registerSayHello(server: McpServer) {
  server.registerTool(
    "say_hello",
    {
      title: "Say hello on the Pi",
      description:
        "Test tool: prints a short message in the Pi's service log, so the owner can see it arrive with journalctl.",
      inputSchema: { message: z.string().max(200).describe("Short message to print") },
    },
    (
      { message }: { message: string },
      extra: { authInfo?: { extra?: Record<string, unknown> } },
    ) => {
      const who = (extra.authInfo?.extra?.caller as string | undefined) ?? "unknown";
      // Strip control characters so a message can't mess with the log.
      const clean = message.replace(/[\u0000-\u001f\u007f]/g, " ");
      console.log(`[say_hello] from ${who}: ${clean}`);
      return text(`Printed on ${Deno.hostname()} at ${new Date().toISOString()}: ${clean}`);
    },
  );
}

type Extra = { authInfo?: { extra?: Record<string, unknown> } };
const caller = (extra: Extra) => (extra.authInfo?.extra?.caller as string | undefined) ?? "unknown";

const result = (r: { ok: boolean; message: string }) => ({ ...text(r.message), isError: !r.ok });

function registerWhipstaff(server: McpServer) {
  server.registerTool(
    "whipstaff_list_tools",
    {
      title: "List Whipstaff tools",
      description:
        "List the tools of Whipstaff, the owner's home control system: each one's name, description, argument schema and whether it is read-only. The list changes as Whipstaff gets new features. Run one with whipstaff_call_tool.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const reply = await listTools();
      return result(
        reply.ok ? { ok: true, message: JSON.stringify(reply.data, null, 2) } : reply,
      );
    },
  );

  server.registerTool(
    "whipstaff_call_tool",
    {
      title: "Call a Whipstaff tool",
      description:
        "Run one of Whipstaff's tools. Call whipstaff_list_tools first to get the names and the arguments each one takes.",
      inputSchema: {
        name: z.string().regex(toolName).describe("Name of the tool"),
        arguments: z.record(z.string(), z.unknown()).default({}).describe(
          "Arguments matching the tool's inputSchema",
        ),
      },
      annotations: { readOnlyHint: false },
    },
    async (
      { name, arguments: args }: { name: string; arguments: Record<string, unknown> },
      extra: Extra,
    ) => {
      const r = await callTool(name, args);
      // not the arguments, they could be anything
      console.log(
        `[whipstaff_call_tool] from ${caller(extra)}: ${name}: ${r.ok ? "ok" : "failed"}`,
      );
      return result(r);
    },
  );
}

function registerWakeonlan(server: McpServer) {
  server.registerTool(
    "wakeonlan",
    {
      title: "Wake the PC",
      description:
        "Turn on the owner's PC by asking Whipstaff to send a Wake-on-LAN packet. Success means the packet was sent, not that the PC has finished booting.",
      inputSchema: {},
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async (_args: unknown, extra: Extra) => {
      const r = await callTool("wakeonlan", {});
      console.log(`[wakeonlan] from ${caller(extra)}: ${r.message}`);
      return result(r);
    },
  );
}

function registerPcOnline(server: McpServer) {
  server.registerTool(
    "pc_online",
    {
      title: "Is the PC online",
      description:
        "Check whether the owner's PC is online by pinging it. Read-only: sends no wake and saves nothing.",
      inputSchema: z.strictObject({
        wait_seconds: z.number().int().min(0).max(120).default(0).describe(
          "0 pings once. Above 0, ping every 5 seconds until the PC answers or this long has passed.",
        ),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ wait_seconds }: { wait_seconds: number }) => {
      const r = await checkPc(wait_seconds);
      if (!r.ok) return result(r);
      return text(
        [
          `status: ${r.online ? "online" : "offline"}`,
          ...(r.ms === null ? [] : [`round-trip: ${r.ms} ms`]),
          `tries: ${r.tries}`,
          `checked: ${r.checkedAt}`,
        ].join("\n"),
      );
    },
  );
}

export function registerTools(server: McpServer) {
  registerPiStatus(server);
  registerSayHello(server);
  registerWakeonlan(server);
  registerPcOnline(server);
  registerWhipstaff(server);
}
