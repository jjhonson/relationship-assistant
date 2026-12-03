#!/usr/bin/env bash
# Mac-only, isolated fictional Home attention acceptance harness. No real-data access.
set -eu
CS="${1:?Specify the existing private Codespace name}"
REPO=jjhonson/relationship-assistant
PORT=3002
RUN="home-attention-compact-preview-$$-$(date +%s)"
FORWARD=""
REMOTE_ATTEMPTED=0
PREVIEW_READY=0
command -v gh >/dev/null
command -v open >/dev/null
command -v lsof >/dev/null
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -Fp >/dev/null 2>&1; then
  echo "Local preview port 3002 is already in use. Close its existing preview first." >&2
  exit 1
fi
umask 077
LOG="$(mktemp -t relationship-attention-compact-preview)"
cleanup() {
  status=$?
  trap - EXIT INT TERM HUP
  if [ -n "$FORWARD" ] && jobs -pr | grep -Fxq "$FORWARD"; then
    kill -TERM "$FORWARD" 2>/dev/null || true
    wait "$FORWARD" 2>/dev/null || true
  fi
  if [ "$REMOTE_ATTEMPTED" = 1 ]; then
    state="$(gh codespace list --repo "$REPO" --json name,state --jq ".[] | select(.name == \"$CS\") | .state" 2>/dev/null || true)"
    if [ "$state" = Available ]; then
      gh codespace ssh -c "$CS" -- bash -s -- "$RUN" <<'STOP_REMOTE' || echo "Preview cleanup could not be verified. Personal server was not stopped." >&2
set -eu
dir=/workspaces/relationship-agent-attention-compact-preview-104
if [ -d "$dir" ] && [ "$(git -C "$dir" rev-parse HEAD)" = 664396c3acae2c60066b41451dbdf3c95092090f ]; then
  RA_PID_FILE=/tmp/relationship-agent-attention-compact-preview-104.pid \
    RA_LOG_FILE=/tmp/relationship-agent-attention-compact-preview-104.log \
    bash "$dir/scripts/remote-dev.sh" stop-start "$dir" 3002 0 "$1"
fi
STOP_REMOTE
    fi
  fi
  if [ "$PREVIEW_READY" = 1 ]; then
    echo "Preview closed. Your personal application and saved data were not modified."
  else
    echo "Preview did not start. Your personal application and saved data were not modified." >&2
    [ "$status" != 0 ] || status=1
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

echo "[Preview] Waking the existing private Codespace..."
ready=0
for attempt in 1 2 3 4 5 6; do
  if gh codespace ssh -c "$CS" -- true </dev/null >/dev/null 2>&1; then ready=1; break; fi
  echo "[Preview] SSH is not ready yet ($attempt/6)"
  sleep 5
done
[ "$ready" = 1 ] || { echo "Could not wake the existing Codespace." >&2; exit 1; }

check_private_port() {
  visibility="$(gh codespace ports -c "$CS" --json sourcePort,visibility --jq '[.[] | select(.sourcePort == 3002) | (.visibility // "unknown" | ascii_downcase)] | if length == 0 then "absent" elif all(. == "private") then "private" else "unsafe" end' </dev/null 2>/dev/null)" || return 1
  [ "$visibility" = private ] || [ "$visibility" = absent ]
}
check_private_port || { echo "Preview port privacy could not be verified." >&2; exit 1; }

echo "[Preview] Preparing isolated fictional checkout..."
REMOTE_ATTEMPTED=1
gh codespace ssh -c "$CS" -- bash -s -- "$RUN" <<'START_REMOTE'
set -eu
run="$1"
repo=/workspaces/relationship-assistant
dir=/workspaces/relationship-agent-attention-compact-preview-104
head=664396c3acae2c60066b41451dbdf3c95092090f
cd "$repo"
GIT_TERMINAL_PROMPT=0 git fetch --quiet --no-tags origin refs/heads/feature/home-attention-feedback </dev/null
git cat-file -e "$head^{commit}"
[ "$(git rev-parse FETCH_HEAD)" = "$head" ] || { echo "The tested preview head has changed; stop." >&2; exit 1; }
# Dedicated attention fixture checkout on the existing Codespace; never copy private files.
[ -z "$(ss -H -ltn 'sport = :3002')" ] || {
  echo "An earlier preview is still running. Close its Terminal with Control+C first." >&2; exit 1;
}
[ ! -L "$dir" ] || { echo "Unexpected preview path; refusing to run." >&2; exit 1; }
if [ ! -e "$dir" ]; then
  git -c core.hooksPath=/dev/null worktree add --detach "$dir" "$head"
fi
[ ! -L "$dir" ] && [ "$(git -C "$dir" rev-parse --show-toplevel)" = "$dir" ] || {
  echo "Unexpected preview checkout; nothing was overwritten." >&2; exit 1;
}
cd "$dir"
prior="$(git rev-parse HEAD)"
[ "$prior" = "$head" ] || { echo "Unexpected attention preview version; nothing was overwritten." >&2; exit 1; }
if git symbolic-ref -q HEAD >/dev/null; then
  echo "Preview checkout is no longer detached; nothing was overwritten." >&2; exit 1
fi
git diff --quiet --cached HEAD --
git diff --quiet HEAD -- . ':(exclude)next-env.d.ts'
[ -z "$(git ls-files --others --exclude-standard)" ] || {
  echo "Unexpected preview working-tree edits; nothing was overwritten." >&2; exit 1;
}
if ! git diff --quiet HEAD -- next-env.d.ts; then
  git show HEAD:next-env.d.ts | cmp -s - <(sed 's#\.next/dev/types/#.next/types/#g' next-env.d.ts) ||
    { echo "Unexpected generated-file edits; nothing was overwritten." >&2; exit 1; }
fi
# No personal .env file, network storage or model credentials in the preview.
for file in .env .env.local .env.development .env.development.local .env.production .env.production.local .data/personal.env; do
  [ ! -e "$file" ] && [ ! -L "$file" ] || { echo "Unexpected preview configuration; refusing to run." >&2; exit 1; }
done
[ ! -e /tmp/relationship-agent-attention-compact-preview-104.pid ] && [ ! -L /tmp/relationship-agent-attention-compact-preview-104.pid ] && [ ! -e /tmp/relationship-agent-attention-compact-preview-104.pid.lock ] && [ ! -L /tmp/relationship-agent-attention-compact-preview-104.pid.lock ] || { echo "A prior preview lifecycle record remains; refusing to switch or start." >&2; exit 1; }
[ "$(git rev-parse HEAD)" = "$head" ] || exit 1
export RELATIONSHIP_USER_LABEL=User RELATIONSHIP_USER_TIME_ZONE=America/Denver
export RA_DATASET_MODE=fictional RA_STORAGE_BACKEND=json OPENAI_API_KEY="" RA_PERSONAL_GMAIL_ENABLED=no RA_PERSONAL_GMAIL_MODEL_APPROVED=no
unset RA_PERSONAL_DATA_ENABLED RA_PERSONAL_DB_OWNER_ID RA_PERSONAL_SUPABASE_URL RA_PERSONAL_SUPABASE_SECRET_KEY
unset RA_DB_OWNER_ID RA_SUPABASE_URL RA_SUPABASE_SECRET_KEY NODE_ENV
unset GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GOOGLE_REDIRECT_URI SESSION_SECRET RA_PERSONAL_GMAIL_REDIRECT_URI
umask 077
[ ! -L .data ] || exit 1
mkdir -p .data
[ ! -L .data/relationships.json ] || exit 1
echo "[Preview] Preparing invented attention fixtures (no private records)..."
node --input-type=module <<'ATTENTION_FIXTURE'
import { existsSync, lstatSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// Invented acceptance data only. Run in a new isolated checkout's working directory.
const file = path.resolve(process.argv[2] || ".data/relationships.json");
const today = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());
const ago = (days) => new Date(Date.parse(today + "T00:00:00Z") - days * 86400000).toISOString().slice(0, 10);
const rows = [
  ["Avery Zed", "CFO", "Example Labs", "Denver, CO", 4, "Former colleague", "Energy infrastructure and long-term investment"],
  ["Maya", "Research director", "Sample Works", "Boston, MA", 8, "Professional contact", "Community workshops"],
  ["Rowan Able", "Co-founder", "Sample Works", "Boston, MA", 180, "Professional contact", "Learning classical guitar"],
  ["Alexandria Catherine de la Cruz-Montgomery", "Chief Financial Officer", "Example Labs", "Boulder, CO", 42, "Former colleague", "A neighborhood conservation project with a very long working title"],
  ["Éva Müller", "VP of Engineering", "Sample Works", "Denver, CO", 1, "Current coworker", "Weekend trail running"],
  ["Ng, Alex", "Chief Executive Officer", "Example Labs", "Boston, MA", 18, "Former colleague", ""],
  ["Riley Ellis", "", "", "Springfield", null, "Recruiter", ""],
  ["Jordan Wilson", "Co-founder", "Sample Works", "", null, "Professional contact", ""],
  ["Casey Park", "Chief Marketing Officer", "Example Systems", "Seattle, WA", 75, "Former colleague", "Photography"],
  ["Sam Porter", "", "", "", null, "", ""],
];
const idFor = (i) => "00000000-0000-4000-8000-0000000104" + String(i).padStart(2, "0");
const captureIdFor = (i) => "00000000-0000-4000-8000-0000000204" + String(i).padStart(2, "0");
const commitments = [
  "Share the energy infrastructure reading we discussed",
  "Send the community workshop outline",
  "Share the guitar practice notes",
  "Follow up about the neighborhood conservation project with the proposed dates and a detailed summary of the discussion",
];
const captureIds = commitments.slice(0, 2).map((_, i) => captureIdFor(i));
const marker = "home-attention-compact-104-v1";
const parent = path.dirname(file);
if (!existsSync(parent) || !lstatSync(parent).isDirectory() || lstatSync(parent).isSymbolicLink()) {
  throw new Error("Create a real, private preview data directory first.");
}
if (existsSync(file)) {
  if (!lstatSync(file).isFile() || lstatSync(file).isSymbolicLink()) throw new Error("Unexpected preview data path.");
  const store = JSON.parse(readFileSync(file, "utf8"));
  if (store.version !== 1 || store.raDatasetPurpose !== "fictional" || store.raPreviewFixture !== marker ||
      !Array.isArray(store.relationships) || store.relationships.length !== rows.length ||
      !rows.every((row, i) => store.relationships.some((p) => p.id === idFor(i) && p.personLabel === row[0] + " (fictional)")) ||
      !Array.isArray(store.captures) || store.captures.length !== captureIds.length ||
      !captureIds.every((id) => store.captures.some((c) => c.id === id)) ||
      store.moments?.length || store.connectionJourneys?.length) {
    throw new Error("Unexpected existing preview data; no file changed.");
  }
  console.log("Existing fictional attention preview preserved.");
} else {
  const captures = [];
  const relationships = rows.map(([name, title, company, home, days, context, interest], i) => {
    const id = idFor(i);
    const last = typeof days === "number" ? ago(days) : null;
    const observed = last ?? ago(35);
    const source = i < captureIds.length ? "capture:" + captureIdFor(i) : i < commitments.length ? "pasted:attention-fictional-" + i : "manual:attention-fictional-" + i;
    const facts = [];
    const add = (category, label, value) => {
      if (value) facts.push({ id: source + ":" + label, category, label, value,
        sourceIds: [source], firstObservedAt: observed, lastObservedAt: observed });
    };
    add("Work", "Title", title); add("Work", "Company", company); add("Location", "Home city", home);
    add("Interest", "Interest", interest);
    if (i === 7) add("Work", "Work city", "Boston, MA");
    if (i < captureIds.length) {
      captures.push({
        id: captureIdFor(i), capturedAt: observed + "T18:00:00.000Z", reportedInteractionAt: observed,
        source: "user-text", note: "Fictional acceptance note: I spoke with " + name +
          ". I offered to " + commitments[i].charAt(0).toLowerCase() + commitments[i].slice(1) + ".",
        contextRelationshipId: id, status: "interpreted",
        summary: "An invented conversation for the Home attention preview.",
        people: [{ name: name + " (fictional)", email: "", phone: "", company, jobTitle: title,
          city: "", linkedin: "", facts: [], resolution: "linked", relationshipId: id, candidateIds: [] }],
        sharedDetails: [], householdDetails: [], connections: [], otherPeople: [],
        commitments: [{ owner: "User", description: commitments[i] }],
      });
    }
    return {
      id, personLabel: name + " (fictional)", personLabelAuthority: "user-confirmed",
      createdAt: ago(400) + "T12:00:00Z", updatedAt: observed + "T12:00:00Z", lastInteractionAt: last,
      classification: "Professional contact", relationshipContexts: context ? [context] : [], relationshipRoles: [],
      intention: null, labelAuthority: "user-confirmed", inferredRelationshipContexts: [], inferredRelationshipRoles: [],
      disposition: "Relationship worth managing", currentState: last ? "Active" : "Unclear", tags: [],
      history: { earliestObservedMeaningfulInteraction: last ?? "", latestObservedMeaningfulInteraction: last ?? "",
        pattern: "Invented attention preview; no real relationship history.", evidenceIds: last ? [source] : [] },
      openLoops: i < commitments.length
        ? [{ commitment: commitments[i], owner: "User", status: "Open", sourceIds: [source], userConfirmed: true }] : [],
      actionableMemoryFeedback: [], dismissedConnectionSubjects: [], reasonsToEngage: [],
      unknowns: last ? [] : ["Historical relationship evidence has not been reconstructed yet."],
      confidence: "Low", identities: [], durableFacts: facts, activeThreads: [], stewardshipOpportunities: [],
      sources: [{ id: source, source: i < captureIds.length ? "capture" : "manual", observedAt: observed,
        label: i >= captureIds.length && i < commitments.length ? "Manually pasted fictional meeting" : last ? "Your note about a reported conversation" : "Fictional directory evidence" }],
    };
  });
  writeFileSync(file, JSON.stringify({ version: 1, raDatasetPurpose: "fictional", raPreviewFixture: marker,
    relationships, captures, moments: [], connectionJourneys: [] }, null, 2), { flag: "wx", mode: 0o600 });
  console.log("Created ten invented people, four sourced commitments, two saved notes, and a later catch-up suggestion.");
}
ATTENTION_FIXTURE
echo "[Preview] Preparing public local city reference..."
python3 -B scripts/geonames_install.py --if-missing
if [ ! -d node_modules ] || [ ! -f node_modules/.ra-preview-deps ]; then
  echo "[Preview] Installing locked dependencies for the separate checkout (first use only)..."
  npm ci </dev/null
  touch node_modules/.ra-preview-deps
fi
echo "[Preview] Starting the fictional application on port 3002..."
RA_PID_FILE=/tmp/relationship-agent-attention-compact-preview-104.pid \
  RA_LOG_FILE=/tmp/relationship-agent-attention-compact-preview-104.log \
  RA_REMOTE_SHELL_FLAGS=-c \
  bash "$dir/scripts/remote-dev.sh" start "$dir" 3002 0 "$run"
START_REMOTE

check_private_port || { echo "Preview port privacy could not be verified." >&2; exit 1; }
echo "[Preview] Connecting your Mac to the isolated application..."
gh codespace ports forward "$PORT:$PORT" -c "$CS" >"$LOG" 2>&1 </dev/null &
FORWARD=$!
ready=0
for attempt in {1..30}; do
  if ! kill -0 "$FORWARD" 2>/dev/null; then
    echo "Preview tunnel exited. Its local log is at $LOG" >&2; exit 1
  fi
  listeners="$(lsof -nP -a -iTCP:"$PORT" -sTCP:LISTEN -Fp 2>/dev/null | sed -n 's/^p//p' | sort -u || true)"
  if [ "$listeners" = "$FORWARD" ] &&
     [ "$(curl --noproxy '*' -s -o /dev/null -m 8 -w '%{http_code}' "http://127.0.0.1:$PORT/" || true)" = 200 ]; then
    ready=1; break
  fi
  sleep 2
done
[ "$ready" = 1 ] || { echo "Could not verify the preview browser connection." >&2; exit 1; }
check_private_port || { echo "Preview port privacy could not be verified." >&2; exit 1; }
PREVIEW_READY=1
echo "Fictional preview ready: http://localhost:3002"
echo "Ten invented people. Review Home attention, evidence links and completion history."
echo "Try the question-mark explanation, Done and one-click Dismiss; Undo and optional feedback appear after dismissal. No email or AI service is connected."
echo "Leave this Terminal open during the preview. Press Control+C here when finished."
open "http://localhost:3002/"
wait "$FORWARD"

