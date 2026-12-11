import "server-only";
import { randomBytes } from "node:crypto";
import { checkEvaluation, claimEvaluation, evaluationScope, type EvaluationGrant } from "../../scripts/local-evaluation-grant.mjs";
import { readSupabaseDocument } from "./supabase-document-store";
import { parseObservationLink, selectedEvaluation, type EvaluationSelection, type EvaluationDocument } from "./local-evaluation";
import { relationshipToday } from "./relationship-cadence";

const closed = () => Error("This private review has ended. Start a fresh review in Moments.");
type Review = {grant:EvaluationGrant; session:string; handle:string; revision:number; basis:string; selection:EvaluationSelection};
// A spent ticket cannot migrate to another worker. Only opaque references are
// retained until a decision, timeout or process restart.
let pending:Review | undefined;
let cleanup:ReturnType<typeof setTimeout> | undefined;
function forget() {
  clearTimeout(cleanup);
  pending = undefined;
}
export function evaluationEnabled() {
  try { evaluationScope(); return true; } catch { return false; }
}
async function readSelection(selection:EvaluationSelection) {
  const snapshot = await readSupabaseDocument();
  if (!snapshot) throw closed();
  return {revision:snapshot.revision, ...selectedEvaluation(snapshot.document as EvaluationDocument, selection, relationshipToday())};
}
export async function openEvaluation(code:string, momentId:string, day:string, links:string[]) {
  evaluationScope();
  if (links.length < 1 || links.length > 2) throw closed();
  const selection = {momentId, day, observations:links.map(parseObservationLink)};
  const grant = await claimEvaluation(code);
  const state = await readSelection(selection);
  await checkEvaluation(grant);
  const session = randomBytes(24).toString("base64url");
  const handle = randomBytes(24).toString("base64url");
  forget();
  pending = {grant,session,handle,revision:state.revision,basis:state.basis,selection};
  cleanup = setTimeout(forget, Math.max(0,grant.until-Date.now()));
  cleanup.unref();
  return {session, offer:{handle,until:grant.until,...state.review}};
}
export async function decideEvaluation(session:string|undefined, handle:string, approve:boolean) {
  evaluationScope();
  const offer = pending;
  if (!offer || !session || session !== offer.session || handle !== offer.handle) throw closed();
  // Consume synchronously before the first await; racing submissions cannot both assess.
  forget();
  if (approve !== true) return null;
  await checkEvaluation(offer.grant);
  const state = await readSelection(offer.selection);
  if (state.revision !== offer.revision || state.basis !== offer.basis) throw closed();
  const item = state.assess();
  await checkEvaluation(offer.grant);
  return item;
}
