#!/usr/bin/env bash
# Package the release binary built by npm run package:arch.
set -euo pipefail

cd "$(dirname "$0")/.."
root=$PWD
version=$(node -p "require('./src-tauri/tauri.conf.json').version")
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Invalid package version: $version" >&2; exit 1; }
binary="${CARGO_TARGET_DIR:-src-tauri/target}/release/ftorium"
desktop-file-validate packaging/ftorium.desktop
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
install -m755 "$binary" "$work/ftorium"
install -m644 packaging/ftorium.{desktop,svg} "$work/"
sed "s/@VERSION@/$version/" packaging/arch/PKGBUILD.in > "$work/PKGBUILD"

cd "$work"
export PKGDEST=$work SRCDEST=$work BUILDDIR=$work PKGEXT=.pkg.tar.zst
makepkg --geninteg >> PKGBUILD
makepkg --clean --nosign
package=$(makepkg --packagelist)
pacman -Qp "$package"
output="$root/packages/${package##*/}"
install -Dm644 "$package" "$output"
printf 'Install with: sudo pacman -U %q\n' "$output"
