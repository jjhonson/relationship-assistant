import "server-only";
import { resolveDatasetProfile } from "../../scripts/dataset-profile.mjs";
import { CapturePipelineError } from "./capture-failure";

type Receipt = {relationshipId:string;sourceId:string};
const active = new Map<string, {binding:string; result:Promise<Receipt>}>();

// A lease exists only while an already-authorized action runs in this worker.
// Durable identity and conflict checks still belong to the store transaction.
export function runManualSubmission(id:string | undefined, binding:string, work:() => Promise<Receipt>) {
  if (!id) return work();
  let dataset: string[];
  if (process.env.RA_STORAGE_BACKEND === "supabase") {
    const {mode,base,ownerId} = resolveDatasetProfile();
    dataset = [mode,base,ownerId];
  } else {
    dataset = ["fictional","json",process.cwd()];
  }
  const key = JSON.stringify([...dataset,id.toLowerCase()]);
  const existing = active.get(key);
  if (existing) {
    if (existing.binding !== binding) throw new CapturePipelineError("validate");
    return existing.result;
  }
  const result = Promise.resolve().then(work).finally(() => active.delete(key));
  active.set(key,{binding,result});
  return result;
}
