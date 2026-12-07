import type { RelationshipRecord } from "./relationship-record";

const escape = (text:string) => text.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
const agreement: Record<string,string> = {is:"are",was:"were",has:"have",does:"do",receives:"receive",enjoys:"enjoy",
  likes:"like",plans:"plan",wants:"want",knows:"know",works:"work",lives:"live",helps:"help",visits:"visit",needs:"need",prefers:"prefer"};

/** Apply the reader's perspective only in presentation. Keep quoted spans,
 * namesakes, and names recorded as facts intact. */
export function relationshipVoice(record: RelationshipRecord, userName=process.env.RELATIONSHIP_USER_LABEL ?? "Jason") {
  const name = userName.trim();
  const nameToken = name ? new RegExp("(?<![\\p{L}\\p{M}])"+escape(name)+"(?![\\p{L}\\p{M}])","iu") : null;
  const collision = !!nameToken && (nameToken.test(record.personLabel) ||
    record.durableFacts.some(f => f.category === "Family" && nameToken.test(f.value)));
  return function wording(value: string, ownerContext=false): string {
    const useName = nameToken && !collision && (name.includes(" ") || ownerContext) && value.trim() !== name;
    const subject = new RegExp("(?<![\\p{L}\\p{M}])(?:the owner(?! of\\b)"+(useName ? "|"+escape(name) : "")+")(?![\\p{L}\\p{M}])(['’]s)?","giu");
    // An incomplete quotation has no trustworthy boundary.
    const quoted = /"[^"]*"|“[^”]*”|(?:^|(?<=\s))'[^'\n]+'(?=\s|[.,!?]|$)|‘[^’]*’/g;
    if (/["“”‘]/.test(value.replace(quoted,"")) || /(?:^|\s)'[\p{L}]/u.test(value.replace(quoted,""))) return value;
    function prose(part:string, offset:number) {
      return part.replace(subject,(match:string,possessive:string|undefined,index:number) => {
        const after = part.slice(index+match.length);
        // A single name within a longer proper name is not an identity match.
        if (match.toLowerCase() !== "the owner" && !possessive &&
            (/^\s+\p{Lu}[\p{L}\p{M}]+/u.test(after) || /^\s*(?::|(?:said|wrote|asked)\b)/i.test(after))) return match;
        const capital = /(?:^|[.!?]\s+)$/.test(value.slice(0,offset+index));
        return possessive ? (capital ? "Your" : "your") : (capital ? "You" : "you");
      }).replace(/\b(you) (is|was|has|does|receives|enjoys|likes|plans|wants|knows|works|lives|helps|visits|needs|prefers)\b/gi,
        (_,you:string,verb:string) => you+" "+agreement[verb.toLowerCase()]);
    }
    let result="", cursor=0;
    for (const quote of value.matchAll(quoted)) {
      result += prose(value.slice(cursor,quote.index),cursor)+quote[0];
      cursor = quote.index+quote[0].length;
    }
    return result+prose(value.slice(cursor),cursor);
  };
}
