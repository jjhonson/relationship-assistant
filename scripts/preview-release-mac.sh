#!/usr/bin/env bash
# Run in Mac Terminal with the GitHub CLI used by the private Codespace workflow.
set -euo pipefail
fail() { printf '%s\n' "$*" >&2; exit 1; }
revision=${1:-}
[[ "$revision" =~ ^[0-9a-f]{40}$ ]] || fail "Supply the full release commit from the release PR."
preview_mode=${2:-full}
[[ "$preview_mode" == full || "$preview_mode" == granola-read-only || "$preview_mode" == granola-personal-import || "$preview_mode" == conversation-memory || "$preview_mode" == relationship-depth || "$preview_mode" == people-map || "$preview_mode" == connected-context || "$preview_mode" == workspace-review ]] || fail "Unknown fictional preview mode."
repo=jjhonson/relationship-assistant
names=$(gh codespace list --repo "$repo" --json name --jq '.[].name')
space=${RA_CODESPACE:-$names}
[[ "$space" =~ ^[A-Za-z0-9._-]+$ ]] || fail "Select one existing repository Codespace with RA_CODESPACE."
grep -Fxq -- "$space" <<<"$names" || fail "The selected Codespace does not belong to $repo."

# gh creates a key if it cannot find one. Use only an existing identity.
key=${RA_CODESPACE_SSH_KEY:-}
if [[ -z "$key" ]]; then
  while IFS= read -r candidate; do
    candidate=${candidate/#\~/$HOME}
    if [[ -f "$candidate" && -f "$candidate.pub" ]]; then key=$candidate; break; fi
  done < <(printf '%s\n' "$HOME/.ssh/codespaces.auto" "$HOME/.ssh/codespaces"
           ssh -G localhost 2>/dev/null | sed -n 's/^identityfile //p')
fi
[[ -f "$key" && -f "$key.pub" ]] || fail "Set RA_CODESPACE_SSH_KEY to the identity used by your existing Codespace workflow."
connect=(gh codespace ssh -c "$space" -- -i "$key" -o ForwardAgent=no)
"${connect[@]}" true </dev/null
private_port() {
  local visibility
  visibility=$(gh codespace ports -c "$space" --json sourcePort,visibility --jq \
  '[.[] | select(.sourcePort == 3002) | (.visibility // "unknown" | ascii_downcase)] | if length == 0 then "absent" elif all(. == "private") then "private" else "unsafe" end') || return 1
  [[ "$visibility" == private || "$visibility" == absent ]]
}
private_port || fail "Could not verify that Codespace port 3002 is private."

# The remote terminal owns both the foreground process and the SSH forward.
# Fetch the public commit in /tmp independently of the running app's checkout.
bootstrap=$(cat <<'REMOTE'
set -eu
umask 077
work=$(mktemp -d /tmp/ra-codespace-preview.XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
cd "$work"
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0
git init -q --bare source.git
cd source.git
git -c credential.helper= fetch -q --no-tags --depth=1 https://github.com/jjhonson/relationship-assistant.git "$revision" </dev/null
test "$(git rev-parse FETCH_HEAD)" = "$revision"
git show "$revision:scripts/preview-release.sh" > "$work/runner.sh"
TMPDIR="$work" RA_PREVIEW_OVER_SSH=1 bash "$work/runner.sh" "$revision" "$preview_mode"
REMOTE
)
echo "Starting the fictional preview on $space. Keep this Terminal open."
umask 077
state=$(mktemp -d /tmp/ra-mac-preview.XXXXXXXX)
close_tunnel() {
  if [[ -S "$state/control" ]]; then
    ssh -S "$state/control" -O exit localhost </dev/null >/dev/null 2>&1 || true
  fi
}
trap 'close_tunnel; rm -rf -- "$state"' EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
"${connect[@]}" -t -M -S "$state/control" -o ControlPersist=no -o ExitOnForwardFailure=yes \
  -L 127.0.0.1:3002:127.0.0.1:3002 "revision=$revision; preview_mode=$preview_mode; $bootstrap" |
  while IFS= read -r line; do
    printf '%s\n' "$line"
    if [[ "${line%$'\r'}" == "Fictional preview ready /" || "${line%$'\r'}" == "Fictional preview ready /relationships" ]]; then
      if ! private_port; then
        close_tunnel
        fail "Port privacy could not be verified after startup. Closing the preview."
      fi
      if [[ "$preview_mode" == granola-read-only ]]; then
        echo "Open http://127.0.0.1:3002/ in a private window and choose Preview a Granola conversation."
      elif [[ "$preview_mode" == workspace-review ]]; then
        echo "Open http://127.0.0.1:3002/ in a private window for the integrated fictional workspace."
      elif [[ "$preview_mode" == connected-context ]]; then
        echo "Open http://127.0.0.1:3002/ in a private window. On Home, choose Remember something and type a short plan."
      elif [[ "$preview_mode" != full && "$preview_mode" != people-map ]]; then
        echo "Open http://127.0.0.1:3002/ in a private window and choose Import a Granola conversation."
      else
        echo "Open http://127.0.0.1:3002/relationships in a private browser window."
      fi
      echo "Press Control+C here to close the preview."
    fi
  done
