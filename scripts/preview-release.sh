#!/usr/bin/env bash
# Run in the temporary Codespace checkout or a local development clone.
set -euo pipefail
umask 077
revision=${1:?Supply the full release commit from the release PR}
[[ "$revision" =~ ^[0-9a-f]{40}$ ]] && [[ "$(git rev-parse --verify "$revision^{commit}")" = "$revision" ]] || {
  echo "The specified release commit is unavailable." >&2; exit 1;
}
[[ "$(git hash-object "${BASH_SOURCE[0]}")" = "$(git rev-parse "$revision:scripts/preview-release.sh")" ]] || {
  echo "Use the preview launcher from the specified commit." >&2; exit 1;
}
preview_mode=${2:-full}
[[ "$preview_mode" == full || "$preview_mode" == granola-read-only || "$preview_mode" == granola-personal-import || "$preview_mode" == conversation-memory || "$preview_mode" == relationship-depth || "$preview_mode" == people-map || "$preview_mode" == connected-context || "$preview_mode" == workspace-review ]] || exit 1
fixture_args=()
if [[ "$preview_mode" == workspace-review ]]; then fixture_args+=(RA_WORKSPACE_REVIEW_FIXTURE=yes); fi
if [[ "$preview_mode" == connected-context || "$preview_mode" == workspace-review ]]; then fixture_args+=(RA_CONNECTED_CONTEXT_FIXTURE=yes RA_GRANOLA_IMPORT_FIXTURE=selected-memory); fi
if [[ "$preview_mode" == people-map ]]; then fixture_args+=(RA_PEOPLE_MAP_FIXTURE=yes); fi
if [[ "$preview_mode" == granola-read-only ]]; then fixture_args+=(RA_GRANOLA_PILOT_FIXTURE=yes); fi
if [[ "$preview_mode" == granola-personal-import ]]; then fixture_args+=(RA_GRANOLA_IMPORT_FIXTURE=selected-import); fi
if [[ "$preview_mode" == relationship-depth ]]; then fixture_args+=(RA_RELATIONSHIP_DEPTH_FIXTURE=yes); fi
if [[ "$preview_mode" == conversation-memory || "$preview_mode" == relationship-depth ]]; then fixture_args+=(RA_GRANOLA_IMPORT_FIXTURE=selected-memory); fi
preview_dir="$(mktemp -d "${TMPDIR:-/tmp}/ra-release.XXXXXXXX")"
preview_pid=
cleanup() {
  if [[ -n "$preview_pid" ]]; then
    kill -TERM "$preview_pid" 2>/dev/null || true
    wait "$preview_pid" 2>/dev/null || true
  fi
  rm -rf -- "$preview_dir"
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir -m 700 "$preview_dir"/{app,home,tmp}
git archive "$revision" | tar -x -C "$preview_dir/app"
cd "$preview_dir/app"
preview_env=(env -i "HOME=$preview_dir/home" "TMPDIR=$preview_dir/tmp" "XDG_CONFIG_HOME=$preview_dir/home/config" \
    NEXT_TELEMETRY_DISABLED=1 RA_DATASET_MODE=fictional RA_STORAGE_BACKEND=json RA_RELEASE_PREVIEW=fictional ${fixture_args[@]+"${fixture_args[@]}"})
isolated() { "${preview_env[@]}" "PATH=$PATH" "$@"; }
# Keep the host's network transport only for downloads from the public registry.
transport=()
for name in HTTPS_PROXY HTTP_PROXY NO_PROXY https_proxy http_proxy no_proxy NODE_EXTRA_CA_CERTS SSL_CERT_FILE; do
  if [[ -n "${!name:-}" ]]; then transport+=("$name=${!name}"); fi
done
private_npm() {
  isolated ${transport[@]+"${transport[@]}"} npm --cache "$preview_dir/npm-cache" --userconfig /dev/null \
    --globalconfig "$preview_dir/global.npmrc" --registry https://registry.npmjs.org --no-audit --no-fund "$@"
}
# The existing Codespace may use another Node major for the personal application.
if [[ "$(isolated node -p 'process.versions.node.split(".")[0]')" != 24 ]]; then
  platform=$(isolated node -p 'process.platform + "-" + process.arch')
  private_npm install --prefix "$preview_dir/runtime" --ignore-scripts --no-save --no-package-lock "node-$platform@24.14.0"
  [[ -x "$preview_dir/runtime/node_modules/.bin/node" ]] || { echo "Could not install the preview runtime." >&2; exit 1; }
  export PATH="$preview_dir/runtime/node_modules/.bin:$PATH"
fi
isolated node -e 'const s=require("node:net").createServer(); s.once("error",()=>{console.error("Preview port 3002 is unavailable");process.exit(1)}); s.listen(3002,"127.0.0.1",()=>s.close())'
private_npm ci
isolated node scripts/seed-release-preview.mjs
echo "Fictional release $revision"
preview_path=/relationships
if [[ "$preview_mode" != full && "$preview_mode" != people-map ]]; then preview_path=/; fi
if [[ -z "${RA_PREVIEW_OVER_SSH:-}" ]]; then
  echo "After the readiness check, open http://127.0.0.1:3002$preview_path in a private window. Control+C closes the preview."
fi
"${preview_env[@]}" "PATH=$PATH" node scripts/serve-release-preview.mjs "$preview_path" &
preview_pid=$!
wait "$preview_pid"
preview_pid=
