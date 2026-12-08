export function validateRecordCollections(document: {
  relationships: unknown[]; captures?: unknown[]; moments?: unknown[]; connectionJourneys?: unknown[]; roleAcceptances?: unknown[];
}): void;
export function validSourceReference(value: unknown): value is string;

export function validGranolaLink(value:unknown): value is string;

export function validatePastedObservations(source:unknown): void;
