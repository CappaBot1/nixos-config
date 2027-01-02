# NixOS module for pi-mcp: the service, and its route on a Cloudflare tunnel.
# Import it and set the options, e.g. from hosts/rpi/pi-mcp.nix:
#   imports = [ ./pi-mcp/module.nix ];
#   services.pi-mcp = {
#     enable = true;
#     src = ./pi-mcp;
#     accessTeamDomain = "yourteam.cloudflareaccess.com";
#     accessAud = "the Access application's AUD tag";
#     tunnel.id = "the ID of a tunnel already set up in services.cloudflared";
#   };
{ config, lib, pkgs, ... }:
let
  cfg = config.services.pi-mcp;
in
{
  options.services.pi-mcp = {
    enable = lib.mkEnableOption "pi-mcp, a small MCP server for Claude";
    src = lib.mkOption {
      type = lib.types.path;
      description = "Folder holding main.ts, deno.json and deno.lock.";
    };
    port = lib.mkOption {
      type = lib.types.port;
      default = 56703;
      description = "Port on 127.0.0.1 that cloudflared forwards to.";
    };
    accessTeamDomain = lib.mkOption {
      type = lib.types.str;
      example = "yourteam.cloudflareaccess.com";
      description = "Your Cloudflare Zero Trust team domain.";
    };
    accessAud = lib.mkOption {
      type = lib.types.str;
      description = "AUD tag of the Cloudflare Access application for this hostname.";
    };
    whipstaff = {
      url = lib.mkOption {
        type = lib.types.str;
        default = "http://127.0.0.1:56701";
        description = "Where the Whipstaff backend listens, for the Whipstaff tools.";
      };
      keyFile = lib.mkOption {
        type = lib.types.str; # a path type would copy the key into the world-readable store
        default = "/etc/pi-mcp/whipstaff-key";
        description = "File on the Pi holding a Whipstaff mcp key. Only root needs to read it.";
      };
    };
    pcAddress = lib.mkOption {
      type = lib.types.nullOr lib.types.str;
      default = null;
      example = "192.168.1.20";
      description = "IP address or host name of the PC that pc_online pings.";
    };
    tunnel = {
      id = lib.mkOption {
        type = lib.types.str;
        description = "ID of the tunnel in services.cloudflared to add the route to.";
      };
      hostname = lib.mkOption {
        type = lib.types.str;
        default = "pi-mcp.cappabot.com";
        description = "Public hostname the tunnel forwards to pi-mcp.";
      };
    };
  };

  config = lib.mkIf cfg.enable {
    # Merged with whatever else the tunnel already routes.
    services.cloudflared.tunnels.${cfg.tunnel.id}.ingress.${cfg.tunnel.hostname} =
      "http://127.0.0.1:${toString cfg.port}";

    systemd.services.pi-mcp = {
      description = "pi-mcp MCP server for Claude";
      wantedBy = [ "multi-user.target" ];
      wants = [ "network-online.target" ];
      after = [ "network-online.target" ];
      path = [
        pkgs.coreutils # df, for pi_status
        pkgs.iputils # ping, for pc_online
      ];
      environment = {
        PI_MCP_PORT = toString cfg.port;
        PI_MCP_ACCESS_TEAM_DOMAIN = cfg.accessTeamDomain;
        PI_MCP_ACCESS_AUD = cfg.accessAud;
        PI_MCP_WHIPSTAFF_URL = cfg.whipstaff.url;
        PI_MCP_WHIPSTAFF_KEY_FILE = "%d/whipstaff-key"; # %d: the credentials folder
        DENO_DIR = "/var/lib/pi-mcp/deno"; # npm packages are cached here on first start
        DENO_NO_UPDATE_CHECK = "1";
      } // lib.optionalAttrs (cfg.pcAddress != null) {
        PI_MCP_PC_ADDRESS = cfg.pcAddress;
      };
      serviceConfig = {
        ExecStart = lib.concatStringsSep " " [
          "${pkgs.deno}/bin/deno run --frozen --config ${cfg.src}/deno.json"
          "--allow-net=127.0.0.1:${toString cfg.port},${cfg.accessTeamDomain},${lib.removePrefix "http://" cfg.whipstaff.url}"
          "--allow-read=%d"
          "--allow-env=PI_MCP_PORT,PI_MCP_DEV_NO_AUTH,PI_MCP_ACCESS_TEAM_DOMAIN,PI_MCP_ACCESS_AUD,PI_MCP_WHIPSTAFF_URL,PI_MCP_WHIPSTAFF_KEY_FILE,PI_MCP_PC_ADDRESS"
          "--allow-sys=hostname,osUptime,loadavg,systemMemoryInfo"
          "--allow-run=df,ping"
          "${cfg.src}/main.ts"
        ];
        DynamicUser = true;
        # systemd reads the key as root and hands the service a private copy.
        # SetCredential is the fallback, so a missing file doesn't stop the service.
        LoadCredential = "whipstaff-key:${cfg.whipstaff.keyFile}";
        SetCredential = "whipstaff-key:missing";
        StateDirectory = "pi-mcp";
        Restart = "on-failure";
        RestartSec = 5;
        MemoryMax = "256M";
        NoNewPrivileges = true;
        ProtectSystem = "strict";
        ProtectHome = true;
        PrivateTmp = true;
        PrivateDevices = true;
        RestrictAddressFamilies = [ "AF_INET" "AF_INET6" "AF_UNIX" ];
      };
    };
  };
}
