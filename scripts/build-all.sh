#!/usr/bin/env bash
# Build unificado: hub en / y cada juego en /<juego>, todo en ./build (un solo deploy estático).
set -euo pipefail
cd "$(dirname "$0")/.."
pnpm exec vite build
for dir in games/*/; do
  game=$(basename "$dir")
  echo "→ $game"
  (cd "$dir" && BASE_PATH="/$game" pnpm exec vite build >/dev/null)
  rm -rf "build/$game"
  cp -r "$dir/build" "build/$game"
done
