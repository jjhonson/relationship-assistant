import "server-only";
import { isDeepStrictEqual } from "node:util";
import { assertDatasetPurpose, getDatasetMode, prepareDatasetForWrite, resolveDatasetProfile, type DatasetProfile } from "../../scripts/dataset-profile.mjs";

type Snapshot = { revision: number; document: unknown };
class Conflict extends Error {}
class UnconfirmedWrite extends Error {
  constructor() { super("The save could not be confirmed. Check the saved record before retrying this submission."); }
}
export function isSupabaseStorageEnabled(): boolean {
  const purpose = getDatasetMode();
  if (purpose === "personal" && process.env.NODE_ENV !== "production")
    throw new Error("Personal storage is available only in the reviewed production runtime.");
  const mode = process.env.RA_STORAGE_BACKEND;
  if (!mode || mode === "json") return false;
  if (mode === "supabase") return true;
  throw new Error("Unsupported relationship storage backend.");
}
function settings(): DatasetProfile {
  if (!isSupabaseStorageEnabled()) throw new Error("Private database is not configured.");
  return resolveDatasetProfile();
}
type RpcName = "ra_store_read" | "ra_store_write";
const rpcDeadlineMs = 15_000;

async function rpc(profile: DatasetProfile, name: RpcName, body: object): Promise<unknown> {
  const controller = new AbortController();
  const deadline = Promise.withResolvers<never>();
  const timer = setTimeout(() => {
    deadline.reject(name === "ra_store_write" ? new UnconfirmedWrite() : new Error("Private database read timed out."));
    controller.abort();
  }, rpcDeadlineMs);
  try {
    // Race the entire exchange, including the response body. Abort the socket
    // as well so a stalled peer cannot retain the worker's transport resources.
    return await Promise.race([request(profile,name,body,controller.signal),deadline.promise]);
  } finally {
    clearTimeout(timer);
  }
}
async function request(profile: DatasetProfile, name: RpcName, body: object, signal: AbortSignal): Promise<unknown> {
  const { base, secret } = profile;
  let response: Response;
  try {
    response = await fetch(base + "/rest/v1/rpc/" + name, {
      method: "POST", signal,
      headers: { apikey: secret, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body), cache: "no-store",
    });
  } catch {
    if (name === "ra_store_write") throw new UnconfirmedWrite();
    throw new Error("Private database unavailable during read.");
  }
  if (!response.ok) {
    let code = "";
    try {
      const data: unknown = await response.json();
      if (data && typeof data === "object" && "code" in data &&
          typeof data.code === "string") code = data.code;
    } catch { /* Do not expose provider errors or credentials. */ }
    if (code === "40001" || code === "23505") throw new Conflict();
    if (name === "ra_store_write" && (response.status >= 500 || response.status === 408)) throw new UnconfirmedWrite();
    throw new Error(name === "ra_store_write" ? "Private database rejected the write. Nothing was saved." : "Private database read failed.");
  }
  try { return await response.json() as unknown; }
  catch {
    if (name === "ra_store_write") throw new UnconfirmedWrite();
    throw new Error("Invalid private database response.");
  }
}
async function read(profile: DatasetProfile): Promise<Snapshot | null> {
  const result = await rpc(profile, "ra_store_read", { p_owner_id: profile.ownerId });
  if (result === null) return null;
  if (!result || typeof result !== "object" ||
      !("revision" in result) || !("document" in result) ||
      typeof result.revision !== "number" ||
      !Number.isSafeInteger(result.revision) || result.revision < 0)
    throw new Error("Invalid private database revision.");
  assertDatasetPurpose(result.document, profile.mode);
  return { revision: result.revision, document: result.document };
}
export async function readSupabaseDocument(): Promise<Snapshot | null> {
  return read(settings());
}
async function write(profile: DatasetProfile, document: unknown, previous: number) {
  const prepared = prepareDatasetForWrite(document, profile.mode, previous);
  try {
    const result = await rpc(profile, "ra_store_write", {
      p_owner_id: profile.ownerId, p_expected_revision: previous, p_document: prepared,
    });
    if (result !== previous + 1) throw new UnconfirmedWrite();
  } catch (error) {
    if (!(error instanceof UnconfirmedWrite)) throw error;
    // A lost response can follow COMMIT. Read only, using the same project,
    // purpose and owner. Never replay an indeterminate write automatically.
    const receipt = await read(profile).catch(() => null);
    if (receipt?.revision !== previous + 1 ||
        !isDeepStrictEqual(receipt.document, JSON.parse(JSON.stringify(prepared)))) throw error;
  }
}
/** Rebase each domain mutation against fresh data on a concurrent write. */
export async function mutateSupabaseDocument<TDoc, TResult>(
  normalize: (source: unknown) => TDoc,
  mutate: (document: TDoc) => TResult | Promise<TResult>,
  beforeCommit?:()=>void,
): Promise<TResult> {
  const profile = settings();
  for (let attempt = 0; attempt < 4; attempt++) {
    const snapshot = await read(profile);
    const document = normalize(snapshot?.document);
    const result = await mutate(document);
    try {
      beforeCommit?.();
      await write(profile, document, snapshot?.revision ?? -1);
      return result;
    } catch (error) {
      if (error instanceof Conflict && attempt < 3) continue;
      if (error instanceof Conflict)
        throw new Error("Relationship memory changed repeatedly; please retry.");
      throw error;
    }
  }
  throw new Error("Could not save relationship memory.");
}
