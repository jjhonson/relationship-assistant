#!/usr/bin/env bash
# Run locally from a clone containing the reviewed commit. Port 3002 is reserved
# for fictional previews in the project's earlier private launchers.
set -euo pipefail
umask 077
revision=${1:?Supply the full release commit from PR 107}
[[ "$revision" =~ ^[0-9a-f]{40}$ ]] && [[ "$(git rev-parse --verify "$revision^{commit}")" = "$revision" ]] || {
  echo "The specified release commit is unavailable." >&2; exit 1;
}
[[ "$(git hash-object "${BASH_SOURCE[0]}")" = "$(git rev-parse "$revision:scripts/preview-release.sh")" ]] || {
  echo "Use the preview launcher from the specified commit." >&2; exit 1;
}
[[ "$(node -p 'process.versions.node.split(".")[0]')" = 24 ]] || { echo "Node 24 is required." >&2; exit 1; }
node -e 'const s=require("node:net").createServer(); s.once("error",()=>{console.error("Preview port 3002 is unavailable");process.exit(1)}); s.listen(3002,"127.0.0.1",()=>s.close())'
preview_dir="$(mktemp -d "${TMPDIR:-/tmp}/ra-release.XXXXXXXX")"
trap 'rm -rf -- "$preview_dir"' EXIT
git archive "$revision" | tar -x -C "$preview_dir"
cd "$preview_dir"
# The archive has tracked source only. Start each process with an allowlist.
clean=(env -i "PATH=$PATH" "TMPDIR=$preview_dir/tmp" "XDG_CONFIG_HOME=$preview_dir/config"
  "NEXT_TELEMETRY_DISABLED=1" "RA_DATASET_MODE=fictional" "RA_STORAGE_BACKEND=json" "RA_RELEASE_PREVIEW=fictional")
mkdir -m 700 tmp
# Keep the host's configured network transport for the public lockfile install only.
transport=()
for name in HTTPS_PROXY HTTP_PROXY NO_PROXY https_proxy http_proxy no_proxy NODE_EXTRA_CA_CERTS SSL_CERT_FILE; do
  if [[ -n "${!name:-}" ]]; then transport+=("$name=${!name}"); fi
done
"${clean[@]}" ${transport[@]+"${transport[@]}"} npm ci --cache "$preview_dir/npm-cache" --userconfig /dev/null --no-audit --no-fund
"${clean[@]}" node scripts/seed-release-preview.mjs
echo "Fictional release $revision · http://127.0.0.1:3002/relationships"
echo "Use a private browser window. Press Control+C in this terminal to close the preview."
"${clean[@]}" node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3002
