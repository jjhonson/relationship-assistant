import {isNetworkQuestion} from "./network-query-intent";
import type {DirectoryCriterion} from "./network-directory";

/** Keep a question draft from being interpreted as a literal keyword query.
 * This is only presentation intent; server-side parsing is authoritative. */
export function isDirectoryQuestionDraft(text:string):boolean{
  const line=text.trim();
  return isNetworkQuestion(line)||/^(?:(?:who|which|what|where|how)(?:\s|$)|do i(?:\s|$)|show me(?:\s|$)|find me(?:\s|$)|within(?:\s|$)|in a \d)/i.test(line)||line.endsWith("?");
}
export function keywordCriterion(text:string):DirectoryCriterion{
  const query=text.trim().replace(/\s+/g," ");
  return {kind:"keyword",key:"keyword:"+query.normalize("NFKC").toLowerCase(),label:query,query};
}
export function addDirectoryCriterion(criteria:readonly DirectoryCriterion[],criterion:DirectoryCriterion):DirectoryCriterion[]{
  // An identical criterion refreshes its result; different criteria combine.
  return [...criteria.filter(item=>item.key!==criterion.key),criterion];
}
