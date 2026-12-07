import {parseContactAssertion,parseContactAssertions,type ContactAssertion} from "./contact-assertions";
export type ContactEditReview={
  state:"contact-review";
  personLabel:string;
  updates:ContactAssertion[];
  confirmationText:string;
};
/** A bounded possibility of user-authored contact maintenance. The intent
 * classifier, scope gate and explicit review all still apply. No quote,
 * deletion, ambiguous historical claim or external action becomes authority.
 */
export function mayProposeContactEdit(raw:string):boolean{
  const text=raw.trim();
  if(!text||text.length>2000||/^[>"'“‘]|(?:^|\n)\s*(?:>|from:|to:|subject:|transcript:|meeting title:|forwarded message|---)/i.test(text)||
     /\b(?:delete|remove|retire|forget|erase|no longer|used to|formerly|previously|not sure|maybe|perhaps|probably|possibly|might be|could be|i think|i guess|instead of|rather than|not|would be)\b/i.test(text))return false;
  return /\b(?:company|employer|title|role|linkedin|email|home city|home location|residence|lives? in|works? (?:at|for)|co-founder|cofounded|founded|founder)\b/i.test(text);
}

/** Model output is a read-only proposal, not an authorized write. Values
 * must be verbatim excerpts of the submission and pass the same deterministic
 * field validator used for direct confirmation. Never include model prose or
 * source quotes in the final write. */
export function validateContactEditReview(text:string,personLabel:string,raw:unknown):ContactEditReview|null{
  if(!mayProposeContactEdit(text)||!Array.isArray(raw)||raw.length<1||raw.length>5)return null;
  const updates:ContactAssertion[]=[];
  for(const item of raw){
    if(!item||typeof item!=="object"||!["Company","Title","Location","LinkedIn","Email"].includes(item.field)||
       typeof item.value!=="string"||item.value!==item.value.trim()||!item.value||
       typeof item.quote!=="string"||!item.quote||item.quote.length>600||
       !text.includes(item.quote)||!item.quote.includes(item.value)||
       /[\r\n\x00-\x1f\x7f]/.test(item.value))return null;
    updates.push({field:item.field,value:item.value});
  }
  if(new Set(updates.map(item=>item.field)).size!==updates.length)return null;
  // Do not let a semantic proposal silently omit or repair an explicit
  // line in an email-containing mixed batch. Keep the whole draft for review.
  if(/\bemail\b/i.test(text)||text.includes("@")){
    const direct=text.trim().split(/\r?\n/).map(line=>parseContactAssertion(line,personLabel));
    if(direct.some(item=>item.kind==="invalid"||
      (item.kind==="assertion"&&!updates.some(update=>update.field===item.field&&update.value===item.value))))return null;
  }
  const confirmationText=updates.map(item=>(item.field==="Location"?"Home location":item.field)+": "+item.value).join("\n");
  const checked=parseContactAssertions(confirmationText,personLabel);
  if(checked.kind!=="assertions"||JSON.stringify(checked.assertions)!==JSON.stringify(updates))return null;
  return {state:"contact-review",personLabel,updates,confirmationText};
}

/** One plain, person-scoped statement can be reviewed offline. Never parse
 * mixed clauses into a partial edit. Named subjects must match the full record. */
export function localContactProposal(text:string,personLabel:string) {
  if (text.length>180 || /[\r\n?!:"“”]/.test(text)) return null;
  const match = /^([\p{L}\p{M}'’-]+(?: [\p{L}\p{M}'’-]+){0,3}?) (?:now )?(works? (?:at|for)|lives? in) ([\p{Lu}][\p{L}\p{M}\p{N} ,&.'’-]{0,85})\.?$/u.exec(text.trim());
  if (!match || (!/^(?:they|he|she)$/i.test(match[1]) && match[1].toLowerCase()!==personLabel.toLowerCase()) ||
      /\b(?:and|but|while|since|near|with|where|until|temporarily|for|during|on|according|sometimes|as|if|instead|next|before|after)\b/i.test(match[3]) ||
      /[.]\s/.test(match[3])) return null;
  const value = match[3].replace(/\.$/,"");
  // A bounded proper name or qualified city. Leave free prose for clarification.
  if (value.split(/[ ,]+/).some(w=>w!=="&" && !/^[\p{Lu}\p{N}]/u.test(w))) return null;
  return validateContactEditReview(text,personLabel,[{field:match[2].startsWith("live")?"Location":"Company",value,quote:text.trim()}]);
}
