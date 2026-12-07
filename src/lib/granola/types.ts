export type GranolaRange = {from:string; to:string};
export type GranolaSpan = GranolaRange & {claim:string; turn:string; factId?:string};
export type GranolaReceipt = {
  scope:string; noteId:string; relationshipId:string; version:string; importedAt:string;
  digest:string; speakerReview:"named-pair" | "confirmed-pair"; range:GranolaRange | null;
  encounterDateReview?:"owner-confirmed";
  correspondentReview?:"owner-confirmed";
  observations?:GranolaObservations;
  url:string | null; spans:GranolaSpan[];
};

// Omitted on receipts written before reversible retention was introduced.
export type GranolaObservations = {
  metadata: string;
  threads: {topic:string; state:string}[];
  promises: {commitment:string; owner:string}[];
};
