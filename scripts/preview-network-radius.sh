#!/usr/bin/env bash
# Mac-only, isolated fictional network radius acceptance harness. No real-data access.
set -eu
CS="${1:?Specify the existing private Codespace name}"
REPO=jjhonson/relationship-assistant
PORT=3002
RUN="network-radius-preview-$$-$(date +%s)"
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
LOG="$(mktemp -t relationship-directory-preview)"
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
dir=/workspaces/relationship-agent-directory-preview-92
if [ -d "$dir" ] && [ "$(git -C "$dir" rev-parse HEAD)" = 3d0df552e9d0a719829b0e69c295757e669970cb ]; then
  RA_PID_FILE=/tmp/relationship-agent-directory-preview-92.pid \
    RA_LOG_FILE=/tmp/relationship-agent-directory-preview-92.log \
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
dir=/workspaces/relationship-agent-directory-preview-92
head=3d0df552e9d0a719829b0e69c295757e669970cb
cd "$repo"
GIT_TERMINAL_PROMPT=0 git fetch --quiet --no-tags origin refs/heads/feature/network-radius </dev/null
git cat-file -e "$head^{commit}"
[ "$(git rev-parse FETCH_HEAD)" = "$head" ] || { echo "The tested preview head has changed; stop." >&2; exit 1; }
# Dedicated network fixture checkout on the existing Codespace; never copy private files.
[ -z "$(ss -H -ltn 'sport = :3002')" ] || {
  echo "An earlier preview is still running. Close its Terminal with Control+C first." >&2; exit 1;
}
[ ! -L "$dir" ] || { echo "Unexpected preview path; refusing to run." >&2; exit 1; }
if [ ! -e "$dir" ]; then
  git worktree add --detach "$dir" "$head"
fi
[ ! -L "$dir" ] && [ "$(git -C "$dir" rev-parse --show-toplevel)" = "$dir" ] || {
  echo "Unexpected preview checkout; nothing was overwritten." >&2; exit 1;
}
cd "$dir"
prior="$(git rev-parse HEAD)"
case "$prior" in
  "$head"|3b8c2c2efba3c53931057850f4bad5fde26ae8c9|06036d88a5d314318e30a2ffd597baca30cc69fc|2db5836d06e254eed0bcdf10e8975cbed3679414|26c09cfa186569a89f0ac5c4cde8916bf03e6c58|8873871451bc9d8d3be184302dbfa844a376e83c|c9069f5121f299cae680ec664c2c6bb51dbe520e) ;;
  *) echo "Unexpected network preview version; nothing was overwritten." >&2; exit 1 ;;
esac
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
[ ! -e /tmp/relationship-agent-directory-preview-92.pid ] && [ ! -L /tmp/relationship-agent-directory-preview-92.pid ] && [ ! -e /tmp/relationship-agent-directory-preview-92.pid.lock ] && [ ! -L /tmp/relationship-agent-directory-preview-92.pid.lock ] || { echo "A prior preview lifecycle record remains; refusing to switch or start." >&2; exit 1; }
if [ "$prior" != "$head" ]; then
  git -c core.hooksPath=/dev/null switch --detach --no-overwrite-ignore "$head"
fi
[ "$(git rev-parse HEAD)" = "$head" ] || exit 1
export RA_DATASET_MODE=fictional RA_STORAGE_BACKEND=json OPENAI_API_KEY="" RA_PERSONAL_GMAIL_ENABLED=no RA_PERSONAL_GMAIL_MODEL_APPROVED=no
unset RA_PERSONAL_DATA_ENABLED RA_PERSONAL_DB_OWNER_ID RA_PERSONAL_SUPABASE_URL RA_PERSONAL_SUPABASE_SECRET_KEY
unset RA_DB_OWNER_ID RA_SUPABASE_URL RA_SUPABASE_SECRET_KEY NODE_ENV
umask 077
[ ! -L .data ] || exit 1
mkdir -p .data
[ ! -L .data/relationships.json ] || exit 1
echo "[Preview] Preparing invented network fixtures (no private records)..."
node --input-type=module <<'NETWORK_FIXTURE'
import {existsSync,readFileSync,writeFileSync} from "node:fs";
const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Denver",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const ago=n=>new Date(Date.parse(today+"T00:00:00Z")-n*86400000).toISOString().slice(0,10);
const rows=[
  ["Avery Zed","CFO","Example Labs","Denver, CO",4,"Former colleague"],
  ["Rowan Able","Co-founder","Sample Works","Boston, MA",180,"Professional contact"],
  ["Jamie Morgan, Jr.","Chief Financial Officer","Example Labs","Boulder, CO",42,"Former colleague"],
  ["Casey Park","VP of Engineering","Sample Works","Denver, CO",1,"Current coworker"],
  ["Taylor de la Cruz","CTO","Example Systems","San Francisco, CA",120,"Professional contact"],
  ["Ng, Alex","Chief Executive Officer","Example Labs","Boston, MA",18,"Former colleague"],
  ["Riley Ellis","","","Springfield",null,"Recruiter"],
  ["Jordan Wilson","Co-founder","Sample Works","",null,"Professional contact"],
  ["Casey Park","Chief Marketing Officer","Example Systems","Seattle, WA",75,"Former colleague"],
  ["Sam Porter","","","","",""],
];
const idFor=i=>"00000000-0000-4000-8000-0000000092"+String(i).padStart(2,"0");
const file=".data/relationships.json";
if(existsSync(file)){
  const store=JSON.parse(readFileSync(file,"utf8"));
  if(store.version!==1||store.raDatasetPurpose!=="fictional"||!Array.isArray(store.relationships)||
     store.relationships.length!==rows.length||
     !rows.every((r,i)=>store.relationships.some(p=>p.id===idFor(i)&&p.personLabel===r[0]+" (fictional)"))||
     store.captures?.length||store.moments?.length||store.connectionJourneys?.length)
    throw new Error("Unexpected existing preview data; no file changed.");
}else{
  const relationships=rows.map(([name,title,company,home,days,context],i)=>{
    const id=idFor(i),last=typeof days==="number"?ago(days):null,observed=last??ago(35),older=ago(400),source="manual:network-fictional-"+i;
    const facts=[];
    const add=(category,label,value)=>{if(value)facts.push({id:source+":"+label,category,label,value,sourceIds:[source],firstObservedAt:observed,lastObservedAt:observed});};
    add("Work","Title",title);add("Work","Company",company);add("Location","Home city",home);
    if(i===7)add("Work","Work city","Boston, MA");
    return {id,personLabel:name+" (fictional)",personLabelAuthority:"user-confirmed",
      createdAt:older+"T12:00:00Z",updatedAt:observed+"T12:00:00Z",lastInteractionAt:last,
      classification:"Professional contact",relationshipContexts:context?[context]:[],relationshipRoles:[],intention:null,
      labelAuthority:"user-confirmed",inferredRelationshipContexts:[],inferredRelationshipRoles:[],
      disposition:"Relationship worth managing",currentState:"Active",tags:[],
      history:{earliestObservedMeaningfulInteraction:last??"",latestObservedMeaningfulInteraction:last??"",pattern:"Fictional preview",evidenceIds:last?[source]:[]},
      openLoops:[],actionableMemoryFeedback:[],dismissedConnectionSubjects:[],reasonsToEngage:[],
      unknowns:[],confidence:"Low",identities:[],durableFacts:facts,activeThreads:[],stewardshipOpportunities:[],
      sources:[{id:source,source:"manual",observedAt:observed,label:"Fictional directory evidence"}]};
  });
  writeFileSync(file,JSON.stringify({version:1,raDatasetPurpose:"fictional",relationships,captures:[],moments:[],connectionJourneys:[]},null,2),{flag:"wx",mode:0o600});
}
NETWORK_FIXTURE
echo "[Preview] Preparing public local city reference..."
python3 -B scripts/geonames_install.py --if-missing
if [ ! -d node_modules ] || [ ! -f node_modules/.ra-preview-deps ]; then
  echo "[Preview] Installing locked dependencies for the separate checkout (first use only)..."
  npm ci </dev/null
  touch node_modules/.ra-preview-deps
fi
echo "[Preview] Starting the fictional application on port 3002..."
RA_PID_FILE=/tmp/relationship-agent-directory-preview-92.pid \
  RA_LOG_FILE=/tmp/relationship-agent-directory-preview-92.log \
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
echo "Ten invented relationships. Ask who you know within 50 miles of Denver, CO; try cumulative CFO criteria and Map. Read-only searches only."
echo "Leave this Terminal open during the preview. Press Control+C here when finished."
open "http://localhost:3002/relationships"
wait "$FORWARD"
