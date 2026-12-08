import "server-only";
import { createHash } from "node:crypto";
import { validGranolaLink } from "../../../scripts/store-collections.mjs";
import { safeContactEmail } from "../contact-assertions";

export class GranolaError extends Error {}
function invalid(): never { throw new GranolaError("Granola returned an unsupported response. Reopen the meeting to retry."); }
export function noteId(value: unknown) {
  if (typeof value !== "string" || !/^not_[a-z0-9]{14}$/i.test(value)) return invalid();
  return value.toLowerCase();
}
export function instant(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)) return invalid();
  const date = new Date(value);
  if (!Number.isFinite(+date) || date.toISOString().slice(0,19) !== value.slice(0,19)) return invalid();
  return date.toISOString();
}
export function validDay(day: unknown): day is string {
  return typeof day === "string" && /^\d{4}-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().startsWith(day+"T");
}
function object(value: unknown): Record<string,unknown> {
  if (typeof value !== "object" || !value || Array.isArray(value)) return invalid();
  return value as Record<string,unknown>;
}
function short(value: unknown, max: number) {
  if (typeof value !== "string" || !value.trim() || value.length > max || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)) return invalid();
  return value.trim();
}
function address(value: unknown) {
  const person = object(value);
  const email = typeof person.email === "string" ? person.email.trim().toLowerCase() : "";
  return {email:safeContactEmail(email) ? email : "", name:person.name == null ? "" : short(person.name,160)};
}
function metadata(value: unknown) {
  const item = object(value);
  if (item.object !== "note" || !Object.hasOwn(item,"deleted_at")) return invalid();
  const created=instant(item.created_at), version=instant(item.updated_at);
  if (version<created) return invalid();
  return {id:noteId(item.id), owner:address(item.owner), title:item.title == null ? "Untitled meeting" : short(item.title,500),
    created,version,deleted:item.deleted_at !== null};
}
export type NoteMeta = ReturnType<typeof metadata>;
export type Window = {from:string; to:string};
export type Turn = ReturnType<typeof turn>;
function turn(value: unknown) {
  const item = object(value), speaker = object(item.speaker);
  const start = item.start_time == null ? null : instant(item.start_time);
  const end = item.end_time == null ? null : instant(item.end_time);
  if (start && end && end < start) return invalid();
  if (typeof item.text !== "string" || !item.text.trim() || item.text.length > 80_000 || item.text.includes("\0")) return invalid();
  return {text:item.text, start,end, source:short(speaker.source,32), role:short(speaker.attribution,32),
    name:speaker.name == null ? "" : short(speaker.name,160), label:speaker.diarization_label == null ? "" : short(speaker.diarization_label,80)};
}
function next(page: Record<string,unknown>, seen: Set<string>) {
  if (page.hasMore === false && page.cursor === null) return null;
  if (page.hasMore !== true || typeof page.cursor !== "string" || !/^[\x21-\x7e]{1,1024}$/.test(page.cursor) || seen.has(page.cursor)) return invalid();
  return page.cursor;
}
export class TooLarge extends GranolaError {}
const choosePassage = () => new TooLarge("This meeting exceeds the import limit. Choose a timed five-minute passage.");
export class GranolaReader {
  constructor(private readonly owner: string, private readonly key: string, private readonly transport: typeof fetch, private readonly signal?:AbortSignal, private readonly check?:()=>void, private readonly pace?:(signal:AbortSignal)=>Promise<void>, private readonly ownerAliases:readonly string[] = []) {}
  withSignal(signal:AbortSignal, check=this.check, pace=this.pace) { return new GranolaReader(this.owner,this.key,this.transport,signal,check,pace,this.ownerAliases); }
  private async get(path: string, query: URLSearchParams, deadline?:AbortSignal) {
    this.check?.();
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(),8000);
    try {
      const url = new URL("https://public-api.granola.ai/v1/notes"+path);
      url.search = query.toString();
      const signal=AbortSignal.any([controller.signal,...(this.signal?[this.signal]:[]),...(deadline?[deadline]:[])]);
      signal.throwIfAborted();
      if (this.pace) await this.pace(signal);
      this.check?.();
      const res = await this.transport(url, {method:"GET",headers:{Authorization:"Bearer "+this.key},cache:"no-store",redirect:"error",signal});
      if (!res.ok) {
        await res.body?.cancel();
        const message: Record<number,string> = {401:"Granola credentials expired or were revoked.",403:"Granola denied access to this note or transcript.",
          404:"This meeting or its transcript is unavailable.",410:"This meeting was deleted.",429:"Granola rate limit reached. Try again later."};
        throw new GranolaError(message[res.status] ?? "Granola is unavailable. Try again later.");
      }
      const reader = res.body?.getReader();
      if (!reader) return invalid();
      const abort=()=>{void reader.cancel().catch(()=>{});};
      signal.addEventListener("abort",abort,{once:true});
      try {
        const chunks: Uint8Array[] = [];
        let size = 0;
        for (;;) {
          signal.throwIfAborted();
          const part = await reader.read();
          signal.throwIfAborted();
          if (part.done) break;
          size += part.value.byteLength;
          if (size > 512_000) { await reader.cancel(); if (path.endsWith("/transcript")) throw choosePassage(); return invalid(); }
          chunks.push(part.value);
        }
        this.check?.();
        return object(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks))));
      } finally {signal.removeEventListener("abort",abort);reader.releaseLock();}
    } catch (error) {
      if (error instanceof GranolaError) throw error;
      throw new GranolaError(controller.signal.aborted || deadline?.aborted ? "Granola timed out. Try again later." : "Granola could not return a valid response.");
    } finally { clearTimeout(timer); }
  }
  async list(before: string, cursors: string[] = []) {
    if (before && !validDay(before)) throw new GranolaError("Choose a valid creation date.");
    const query = new URLSearchParams({page_size:"5"});
    if (before) query.set("created_before",before);
    if (cursors.length) query.set("cursor",cursors.at(-1)!);
    const page = await this.get("",query);
    if (!Array.isArray(page.notes) || page.notes.length>5) return invalid();
    const items = page.notes.map(metadata);
    if (new Set(items.map(n=>n.id)).size !== items.length) return invalid();
    return {items:items.filter(n=>!n.deleted && n.owner.email === this.owner),cursor:next(page,new Set(cursors))};
  }
  async note(id: string, version: string) {
    const item = await this.get("/"+noteId(id),new URLSearchParams());
    const meta = metadata(item);
    if (meta.deleted) throw new GranolaError("This meeting was deleted.");
    if (meta.id !== id || meta.owner.email !== this.owner) throw new GranolaError("Only meetings owned by the configured account are eligible.");
    if (meta.version !== version) throw new GranolaError("The meeting changed. Open a new review.");
    // Attendance is optional. Ownership above always requires the primary account.
    const rows = item.attendees ?? [];
    if (!Array.isArray(rows) || rows.length > 10) throw new GranolaError("Multiple participants or unsupported attendee metadata. Import withheld.");
    const attendees = rows.map(address);
    const others = attendees.filter(a => a.email !== this.owner && !this.ownerAliases.includes(a.email) &&
      !(!a.email && a.name && a.name.toLowerCase() === meta.owner.name.toLowerCase()));
    if (others.length > 1) throw new GranolaError("Multiple possible correspondents. Choose a one-to-one meeting.");
    const other = others[0] ?? {email:"", name:""};
    const attendance = createHash("sha256").update(JSON.stringify(attendees)).digest("hex");
    const event = item.calendar_event == null ? null : object(item.calendar_event);
    const scheduled = event?.scheduled_start_time == null ? null : instant(event.scheduled_start_time);
    const url = validGranolaLink(item.web_url) ? item.web_url : null;
    return {...meta,other,attendance,scheduled,url};
  }
  async transcript(id: string, window: Window | null, selectedMemory=false) {
    const path = "/"+noteId(id)+"/transcript";
    if (window && (instant(window.to) <= instant(window.from) || Date.parse(window.to)-Date.parse(window.from)>300_000)) return invalid();
    const seen = new Set<string>(), pageDigests = new Set<string>(), turns: Turn[] = [];
    let cursor: string | null = null, size = 0, previous = "";
    const pages=selectedMemory ? 10 : 8;
    const deadline=selectedMemory ? AbortSignal.timeout(45_000) : undefined;
    for (let i=0; i<pages; i++) {
      const query = new URLSearchParams({page_size:"50"});
      if (cursor) query.set("cursor",cursor);
      else if (window) query.set("from_time",window.from);
      const page = await this.get(path,query,deadline);
      if (!Array.isArray(page.transcript) || page.transcript.length>50 || (!page.transcript.length && page.hasMore)) return invalid();
      cursor = next(page,seen);
      let ended = false;
      const batch=page.transcript.map(turn);
      const pageDigest=createHash("sha256").update(JSON.stringify(batch)).digest("hex");
      if (pageDigests.has(pageDigest)) return invalid();
      pageDigests.add(pageDigest);
      for (const item of batch) {
        if (item.start && item.start < previous) return invalid();
        if (item.start) previous = item.start;
        if (window) {
          if (!item.start || !item.end) throw new GranolaError("Reliable timing is unavailable for this passage.");
          if (item.start >= window.to) { ended = true; continue; }
          if (item.start < window.from || item.end > window.to) continue;
        }
        size += item.text.length + 8;
        if (size > 80_000) throw choosePassage();
        turns.push(item);
      }
      if (!cursor || ended) {
        if (!turns.length) throw new GranolaError("No transcript turns are available for this selection.");
        return turns;
      }
      seen.add(cursor);
    }
    throw choosePassage();
  }
}
export type Note = Awaited<ReturnType<GranolaReader["note"]>>;
