{ ... }:

{
  imports = [ ./pi-mcp/module.nix ];

  services.pi-mcp = {
    enable = true;
    src = ./pi-mcp;
    accessTeamDomain = "cappabot.cloudflareaccess.com";
    accessAud = "441b7849b9175d54612cbbcc800fe7c48138a52d9b4613acbbc72385dd712ec7";
    pcAddress = "192.168.88.64"; # CameronThe3rd, for pc_online
    tunnel.id = "4e26c2c9-8f94-4182-9a1d-d5230d2b93eb";
  };
}
