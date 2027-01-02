# pi-mcp

A small MCP server for Claude on the Pi. Claude reaches it at
`https://pi-mcp.cappabot.com/mcp` through your Cloudflare tunnel, and
Cloudflare Access checks the sign-in before anything reaches the Pi.

Tools so far:
- `pi_status`: read-only. Hostname, uptime, load, memory, free disk.
- `say_hello`: prints a message in the service log, so you can watch it arrive.
- `whipstaff_list_tools`: read-only. The tools Whipstaff offers.
- `whipstaff_call_tool`: runs one of those tools.
- `pc_online`: read-only. Pings the PC (`pcAddress` in `pi-mcp.nix`), and can
  wait up to 120 s for it to answer.
- `wakeonlan`: turns on the PC, a shortcut to Whipstaff's tool of that name.

`whipstaff_list_tools`, `whipstaff_call_tool` and `wakeonlan` need a Whipstaff key, see below.

A new feature for Whipstaff is a tool in Whipstaff itself (see its README), so
it needs no change here. "Always allow" on `whipstaff_call_tool` also covers
every tool added later.

Add a tool to the Pi: write a `register...()` function in `tools.ts` and call it
from `registerTools()`.

## 1. Try it on the PC first (no Cloudflare, no auth)

```sh
deno task dev     # listens on 127.0.0.1:56703, Access check OFF
deno task test    # checks the Access token check and the Whipstaff tools
npx @modelcontextprotocol/inspector   # connect to http://127.0.0.1:56703/mcp (Streamable HTTP)
```

## 2. Cloudflare Access (Zero Trust dashboard)

1. Access > Applications > Add an application > Self-hosted.
2. Domain: `pi-mcp.cappabot.com`. Login method: One-time PIN (or Google/GitHub).
3. Policy: Allow, Include > Emails > your own address only.
4. Advanced settings: turn on **Managed OAuth**. If it asks for allowed
   redirect URIs, add `https://claude.ai/api/mcp/auth_callback`.
5. Save, then copy the application's **AUD tag** and your team domain
   (`yourteam.cloudflareaccess.com`).

## 3. NixOS service and tunnel route

In `nixos-config`, this folder lives at `hosts/rpi/pi-mcp`, and
`hosts/rpi/pi-mcp.nix` (listed in `rpiModules` in `flake.nix`) sets the options
shown at the top of `module.nix`. The module runs the service and adds
`pi-mcp.cappabot.com` to the existing tunnel's `ingress`, so
`cloudflare-tunnel.nix` needs no change. `git add` new files (a flake ignores
untracked ones), then run `./build-for-rpi-mint.sh`.

Set up the Access application (step 2) first, then create the DNS record, once,
on the Pi:

```sh
cloudflared tunnel route dns 4e26c2c9-8f94-4182-9a1d-d5230d2b93eb pi-mcp.cappabot.com
```

No firewall port is needed: the service only listens on 127.0.0.1. The first
start downloads the npm packages into `/var/lib/pi-mcp`, so it needs internet.

It is deliberately not part of `whipstaff.target`, so `pi_status` keeps
working when Whipstaff is broken or stopped.

Check it: `journalctl -fu pi-mcp`. A request that didn't come through
Access gets 403.

## The Whipstaff key

On the Whipstaff dashboard's auth page, create an **mcp** key named `pi-mcp`.
Then, on the Pi, save it where only root can read it (paste the key, press
Enter, then Ctrl-D):

```sh
sudo install -D -m 600 /dev/stdin /etc/pi-mcp/whipstaff-key
sudo systemctl restart pi-mcp
```

An mcp key can only list and call Whipstaff's tools. Revoke it on the auth page
if the Pi's MCP server is ever in doubt.

To try the tools with `deno task dev`, put a key in `.dev-whipstaff-key` in this
folder (git ignores it). It needs Whipstaff's backend on `127.0.0.1:56701`.

## 4. Add it to Claude

Settings > Connectors > Add custom connector, URL
`https://pi-mcp.cappabot.com/mcp`. Claude opens the Cloudflare sign-in;
log in, and the tools show up. Then ask Claude to run `say_hello` and watch
the journal.

To cut access: disconnect the connector in Claude, or revoke the session in
Zero Trust > My Team > Users.
