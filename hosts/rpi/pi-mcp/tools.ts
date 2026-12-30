// Tools Claude can call. Add a new tool by adding another register...()
// function here and calling it from registerTools().
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { wake } from "./wakeonlan.ts";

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
    async (extra: { authInfo?: { extra?: Record<string, unknown> } }) => {
      const who = (extra.authInfo?.extra?.caller as string | undefined) ?? "unknown";
      const result = await wake(
        Deno.env.get("PI_MCP_WHIPSTAFF_URL") ?? "http://127.0.0.1:56701",
        Deno.env.get("PI_MCP_WHIPSTAFF_KEY_FILE"),
      );
      console.log(`[wakeonlan] from ${who}: ${result.message}`);
      return { ...text(result.message), isError: !result.ok };
    },
  );
}

export function registerTools(server: McpServer) {
  registerPiStatus(server);
  registerSayHello(server);
  registerWakeonlan(server);
}
