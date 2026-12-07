import { createHash } from "node:crypto";
import type {RelationshipRecord} from "./relationship-record";

function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map((item) => canonical(item)).join(",") + "]";
  if (value !== null && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return "{" + Object.keys(object).sort().filter((key) => object[key] !== undefined)
      .map((key) => JSON.stringify(key) + ":" + canonical(object[key])).join(",") + "}";
  }
  return JSON.stringify(value) ?? "null";
}
export function relationshipMemoryVersion(record: RelationshipRecord) {
  return createHash("sha256").update(canonical(record)).digest("hex");
}
