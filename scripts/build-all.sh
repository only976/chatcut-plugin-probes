#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
CHATCUT_REPO="${CHATCUT_REPO:-/Users/only976/code/chatcut}"
DIST_DIR="$ROOT_DIR/dist"

mkdir -p "$DIST_DIR"

for dir in "$ROOT_DIR"/plugins/*/; do
  [ -f "${dir}plugin.json" ] || continue
  name="$(basename "$dir")"
  echo "==> Building $name"
  pnpm --dir "$CHATCUT_REPO/apps/desktop" plugin:author build "$dir" --out "$DIST_DIR/${name}.chatcutplugin"
done

ls -lh "$DIST_DIR"
