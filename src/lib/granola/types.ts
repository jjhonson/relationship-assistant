export type GranolaRange = {from:string; to:string};
export type GranolaSpan = GranolaRange & {claim:string; turn:string};
export type GranolaReceipt = {
  scope:string; noteId:string; relationshipId:string; version:string; importedAt:string;
  digest:string; speakerReview:"named-pair" | "confirmed-pair"; range:GranolaRange | null;
  url:string | null; spans:GranolaSpan[];
};
