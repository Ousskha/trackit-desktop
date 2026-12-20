#!/usr/bin/env bash
# Builds Trackit Client with the PUBLIC key of a freshly generated Master, then runs the cross-app E2E. Linux dev only.
set -euo pipefail
cd "$(dirname "$0")/.."
N="node --experimental-strip-types --disable-warning=ExperimentalWarning"
$N e2e/cross-app.e2e.mjs setup
PK=$(cat "${E2E_DIR:-/tmp/e2e}/xm/pub.txt")
TRACKIT_BUILD_KIND=release VITE_TRACKIT_PUBKEY=$PK node scripts/build-desktop.mjs >/dev/null
TRACKIT_BUILD_KIND=release TRACKIT_PUBKEY=$PK cargo build -p trackit --features tauri/custom-protocol 2>&1 | tail -1
$N e2e/cross-app.e2e.mjs activate
