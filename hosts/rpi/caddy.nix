# HTTPS for whipstaff at https://rpi.local, so browsers allow things like Wake Lock.
#
# Caddy makes its own certificate authority (CA) on first start and renews the
# certificates it signs by itself. Each device has to trust the CA once:
# install http://rpi.local/root.crt
#
# The CA's private key stays on the pi, in /var/lib/caddy. Anyone who gets it can
# impersonate any website to the devices that trust the CA. Deleting that folder
# makes a new CA, which has to be installed on every device again.
{ config, ... }:

{
  services.caddy = {
    enable = true;

    # only sign certificates, don't try to edit the pi's own trust store
    globalConfig = ''
      skip_install_trust
    '';

    virtualHosts."https://rpi.local".extraConfig = ''
      tls internal

      # whipstaff's frontend uses /api when it is opened over https
      handle_path /api/* {
        reverse_proxy 127.0.0.1:56701
      }

      handle {
        reverse_proxy 127.0.0.1:56700
      }
    '';

    virtualHosts."http://rpi.local".extraConfig = ''
      # the public half of the CA. root.key is in the same folder, so only ever
      # serve this one file
      handle /root.crt {
        root * ${config.services.caddy.dataDir}/.local/share/caddy/pki/authorities/local
        header Content-Type application/x-x509-ca-cert
        file_server
      }

      handle {
        redir https://rpi.local{uri}
      }
    '';
  };

  networking.firewall.allowedTCPPorts = [ 80 443 ];
}
