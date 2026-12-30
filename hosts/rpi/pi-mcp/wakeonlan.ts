// Wakes the PC through Whipstaff's POST /wakeonlan, signed in with a
// Whipstaff dashboard key read from a file.
export type WakeResult = { ok: boolean; message: string };

const fail = (message: string): WakeResult => ({ ok: false, message });

export async function wake(baseUrl: string, keyFile: string | undefined): Promise<WakeResult> {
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
  let body: string;
  try {
    const res = await fetch(new URL("/wakeonlan", baseUrl), {
      method: "POST",
      headers: { authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(15_000),
    });
    status = res.status;
    body = await res.text();
  } catch {
    return fail("Could not reach the Whipstaff backend.");
  }

  if (status === 401 || status === 403) {
    return fail("Whipstaff refused the key. It needs to be a current dashboard key.");
  }
  // the body is the exit code of the wake command
  if (status !== 200 || body !== "0") {
    return fail(`Whipstaff could not send the wake packet (HTTP ${status}: ${body.slice(0, 100)}).`);
  }
  return { ok: true, message: "Wake-on-LAN packet sent to the PC." };
}
