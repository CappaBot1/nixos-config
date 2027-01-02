// Checks whether the owner's PC answers a ping. Its address comes from the
// service's settings, never from a tool's input.
const intervalMs = 5_000;
const maxTries = 24;

export type Ping = { online: true; ms: number | null } | { online: false };

export type PcCheck =
  | { ok: true; online: boolean; ms: number | null; tries: number; checkedAt: string }
  | { ok: false; message: string };

// no leading dash, so the address can't be read as an option
const address = /^[A-Za-z0-9][A-Za-z0-9.:-]*$/;

// Throws with a message for the caller if ping couldn't do its job.
async function systemPing(target: string): Promise<Ping> {
  let out: Deno.CommandOutput;
  try {
    out = await new Deno.Command("ping", {
      args: ["-c", "1", "-W", "2", target],
      signal: AbortSignal.timeout(4_000), // -W doesn't limit looking up a name
    }).output();
  } catch (e) {
    throw new Error(
      e instanceof Deno.errors.NotFound ? "ping is not installed." : "Could not run ping.",
    );
  }
  if (out.code === 0) {
    const time = new TextDecoder().decode(out.stdout).match(/time[=<]([\d.]+) ms/);
    return { online: true, ms: time ? Number(time[1]) : null };
  }
  if (out.code === 1) return { online: false }; // no reply
  const error = new TextDecoder().decode(out.stderr).trim().slice(0, 200);
  throw new Error(`ping failed: ${error || `exit code ${out.code}`}`);
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Pings once, then every 5 seconds until the PC answers or waitSeconds is up.
export async function checkPc(
  waitSeconds: number,
  { ping = systemPing, wait = sleep, now = () => performance.now() } = {},
): Promise<PcCheck> {
  const target = Deno.env.get("PI_MCP_PC_ADDRESS");
  if (!target) return { ok: false, message: "The PC's address (PI_MCP_PC_ADDRESS) is not set." };
  if (!address.test(target)) {
    return { ok: false, message: "PI_MCP_PC_ADDRESS is not an IP address or host name." };
  }

  const start = now();
  for (let tries = 1;; tries++) {
    let reply: Ping;
    try {
      reply = await ping(target);
    } catch (e) {
      return { ok: false, message: (e as Error).message };
    }

    const next = tries * intervalMs; // when the next ping is due, after start
    if (reply.online || next > waitSeconds * 1000 || tries >= maxTries) {
      return {
        ok: true,
        online: reply.online,
        ms: reply.online ? reply.ms : null,
        tries,
        checkedAt: new Date().toISOString(),
      };
    }
    await wait(Math.max(0, start + next - now()));
  }
}
