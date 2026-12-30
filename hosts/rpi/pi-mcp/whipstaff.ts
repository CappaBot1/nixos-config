// Talks to Whipstaff's MCP routes, signed in with a Whipstaff mcp key read
// from a file. Whipstaff defines the tools, so they can change without a Pi
// deploy.
export type Reply = { ok: true; data: unknown } | { ok: false; message: string };

const maxResponseBytes = 256 * 1024;

const fail = (message: string): Reply => ({ ok: false, message });

// Returns null if the body is over the limit.
async function readLimited(res: Response): Promise<string | null> {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.byteLength;
    if (size > maxResponseBytes) return null; // leaving the loop cancels the body
    chunks.push(chunk);
  }
  return await new Blob(chunks).text();
}

// GETs the path, or POSTs args to it as JSON if they are given.
async function request(path: string, args?: Record<string, unknown>): Promise<Reply> {
  const baseUrl = Deno.env.get("PI_MCP_WHIPSTAFF_URL") ?? "http://127.0.0.1:56701";
  const keyFile = Deno.env.get("PI_MCP_WHIPSTAFF_KEY_FILE");
  if (!keyFile) return fail("PI_MCP_WHIPSTAFF_KEY_FILE is not set.");

  let key: string;
  try {
    key = (await Deno.readTextFile(keyFile)).trim();
  } catch {
    return fail("Could not read the Whipstaff key file.");
  }
  // whip_ is how every Whipstaff key starts
  if (!key.startsWith("whip_")) return fail("No Whipstaff key has been set up on the Pi.");

  let status: number;
  let body: string | null;
  try {
    const res = await fetch(new URL(path, baseUrl), {
      method: args === undefined ? "GET" : "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: args === undefined ? undefined : JSON.stringify(args),
      redirect: "manual", // never send the key anywhere else
      signal: AbortSignal.timeout(15_000),
    });
    status = res.status;
    body = await readLimited(res);
  } catch {
    return fail("Could not reach the Whipstaff backend.");
  }

  if (status === 401 || status === 403) {
    return fail("Whipstaff refused the key. It needs to be a current mcp key.");
  }
  if (status === 404) {
    return fail(
      args === undefined
        ? "Whipstaff has no MCP tools. It may need to be updated."
        : "Whipstaff has no tool by that name. List them with whipstaff_list_tools.",
    );
  }
  if (body === null) return fail("Whipstaff's reply was too big.");

  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    data = undefined;
  }
  if (status === 200 && data !== undefined) return { ok: true, data };

  const error = (data as { error?: unknown } | undefined)?.error;
  if (typeof error === "string") return fail(error);
  return fail(`Unexpected reply from Whipstaff (HTTP ${status}: ${body.slice(0, 100)}).`);
}

export function listTools(): Promise<Reply> {
  return request("/mcp");
}

export const toolName = /^[a-z0-9_]+$/; // so a name can't reach another path

export async function callTool(
  name: string,
  args: Record<string, unknown>,
): Promise<{ ok: boolean; message: string }> {
  if (!toolName.test(name)) return { ok: false, message: "That is not a tool name." };

  const reply = await request(`/mcp/${name}`, args);
  if (!reply.ok) return reply;

  const text = (reply.data as { text?: unknown } | null)?.text;
  return typeof text === "string"
    ? { ok: true, message: text }
    : { ok: false, message: "Unexpected reply from Whipstaff." };
}
