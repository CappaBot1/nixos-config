{
  description = "CappaBot NixOS Configs";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

    cappaos.url = "github:CappaBot1/CappaOS-Nix";
  };

  outputs =
    {
      self,
      nixpkgs,
      cappaos,
      ...
    }:

    let
      rpiModules = [
        ./common.nix
        ./hosts/rpi
        ./hosts/rpi/cloudflare-tunnel.nix
        ./hosts/rpi/whipstaff.nix
        ./hosts/rpi/caddy.nix
        ./hosts/rpi/pi-mcp.nix

        ./users/cappabot.nix

        cappaos.nixosModules.base
        cappaos.nixosModules.taskwarrior
        cappaos.nixosModules.flake-support
      ];

    in
    {
      nixosConfigurations = {
        CameronThe3rd = nixpkgs.lib.nixosSystem {
          system = "x86_64-linux";

          modules = [
            ./common.nix
            ./hosts/CameronThe3rd

            ./users/cappabot.nix

            cappaos.nixosModules.cinnamon
            cappaos.nixosModules.lightdm

            cappaos.nixosModules.inside-virtual-machine

            cappaos.nixosModules.base
            cappaos.nixosModules.base-graphical
            cappaos.nixosModules.taskwarrior
            cappaos.nixosModules.flake-support

            cappaos.nixosModules.development
            cappaos.nixosModules.school
            cappaos.nixosModules.gaming
            cappaos.nixosModules.creator
          ];
        };

        laptop = nixpkgs.lib.nixosSystem {
          system = "x86_64-linux";

          modules = [
            ./common.nix
            ./hosts/claptop

            ./users/cappabot.nix

            cappaos.nixosModules.base
            cappaos.nixosModules.base-graphical
            cappaos.nixosModules.taskwarrior
            cappaos.nixosModules.flake-support
            cappaos.nixosModules.development
            #cappaos.nixosModules.driftwm TODO: do this
            cappaos.nixosModules.cinnamon
            cappaos.nixosModules.lightdm
          ];
        };

        silver = nixpkgs.lib.nixosSystem {
          system = "x86_64-linux";

          modules = [
            ./common.nix
            ./hosts/silver

            ./users/cappabot.nix

            #cappaos.nixosModules.i3 # flameshot is broken so I'm not going to use i3
            #cappaos.nixosModules.ly # TODO: fix the error messages covering the password field
            cappaos.nixosModules.cinnamon
            cappaos.nixosModules.lightdm

            cappaos.nixosModules.base
            cappaos.nixosModules.base-graphical
            cappaos.nixosModules.taskwarrior
            cappaos.nixosModules.flake-support
          ];
        };

        rpi = nixpkgs.lib.nixosSystem {
          system = "aarch64-linux";
          modules = rpiModules;
        };

        # Bootable Raspberry Pi image
        rpi-image = nixpkgs.lib.nixosSystem {
          system = "aarch64-linux";

          modules = [
            "${nixpkgs}/nixos/modules/installer/sd-card/sd-image-aarch64.nix"

            ({ lib, ... }: {
              boot.supportedFilesystems.zfs = lib.mkForce false;
            })
          ]
          ++ rpiModules;
        };

        usb = nixpkgs.lib.nixosSystem {
          system = "x86_64-linux";

          modules = [
            ./common.nix
            ./hosts/usb

            ./users/cappabot.nix
            ./users/guest.nix

            cappaos.nixosModules.cinnamon
            cappaos.nixosModules.lightdm

            cappaos.nixosModules.base
            cappaos.nixosModules.base-graphical
            cappaos.nixosModules.taskwarrior
            cappaos.nixosModules.flake-support
            cappaos.nixosModules.development
            cappaos.nixosModules.school
          ];
        };
      };
    };
}
