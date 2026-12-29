#!/usr/bin/env bash

# Same as build-for-rpi.sh, but for Linux Mint, which doesn't come with nixos-rebuild.
# Gets nixos-rebuild from the nixpkgs in flake.lock.
# Uses .#rpi-image instead of .#rpi because .#rpi was broken.

nix --extra-experimental-features "nix-command flakes" \
  shell --inputs-from . nixpkgs#nixos-rebuild-ng --command \
  nixos-rebuild switch --target-host cappabot@192.168.88.67 --flake .#rpi-image --sudo --ask-elevate-password --no-reexec
