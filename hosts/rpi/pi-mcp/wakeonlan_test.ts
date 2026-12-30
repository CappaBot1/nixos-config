import { wake } from "./wakeonlan.ts";

// a stand-in for Whipstaff, so a test never wakes the real PC
async function run(key: string, status = 200, body = "0") {
  const keyFile = await Deno.makeTempFile();
  await Deno.writeTextFile(keyFile, key);
  const seen: string[] = [];
  const server = Deno.serve({ hostname: "127.0.0.1", port: 0, onListen: () => {} }, (req) => {
    seen.push(`${req.method} ${new URL(req.url).pathname} ${req.headers.get("authorization")}`);
    return new Response(body, { status });
  });
  const result = await wake(`http://127.0.0.1:${server.addr.port}`, keyFile);
  await server.shutdown();
  await Deno.remove(keyFile);
  return { ...result, seen };
}

Deno.test("posts to /wakeonlan with the key", async () => {
  const r = await run("whip_abc\n");
  if (!r.ok || r.seen.join() !== "POST /wakeonlan Bearer whip_abc") throw new Error(r.message);
});
Deno.test("no key set up, nothing sent", async () => {
  const r = await run("missing");
  if (r.ok || r.seen.length !== 0) throw new Error(r.message);
});
Deno.test("refused key fails", async () => {
  if ((await run("whip_abc", 401, "Unauthorized")).ok) throw new Error();
});
Deno.test("failed wake command fails", async () => {
  if ((await run("whip_abc", 200, "1")).ok) throw new Error();
  if ((await run("whip_abc", 200, "yeah but no")).ok) throw new Error();
});
