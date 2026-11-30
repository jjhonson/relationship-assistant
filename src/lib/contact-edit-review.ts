import {parseContactAssertions,type ContactAssertion} from "./contact-assertions";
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
  return /\b(?:company|employer|title|role|linkedin|home city|home location|residence|lives? in|works? (?:at|for)|co-founder|cofounded|founded|founder)\b/i.test(text);
}

/** Model output is a read-only proposal, not an authorized write. Values
 * must be verbatim excerpts of the submission and pass the same deterministic
 * field validator used for direct confirmation. Never include model prose or
 * source quotes in the final write. */
export function validateContactEditReview(text:string,personLabel:string,raw:unknown):ContactEditReview|null{
  if(!mayProposeContactEdit(text)||!Array.isArray(raw)||raw.length<1||raw.length>4)return null;
  const updates:ContactAssertion[]=[];
  for(const item of raw){
    if(!item||typeof item!=="object"||!["Company","Title","Location","LinkedIn"].includes(item.field)||
       typeof item.value!=="string"||item.value!==item.value.trim()||!item.value||
       typeof item.quote!=="string"||!item.quote||item.quote.length>600||
       !text.includes(item.quote)||!item.quote.includes(item.value)||
       /[\r\n\x00-\x1f\x7f]/.test(item.value))return null;
    updates.push({field:item.field,value:item.value});
  }
  if(new Set(updates.map(item=>item.field)).size!==updates.length)return null;
  const confirmationText=updates.map(item=>(item.field==="Location"?"Home location":item.field)+": "+item.value).join("\n");
  const checked=parseContactAssertions(confirmationText,personLabel);
  if(checked.kind!=="assertions"||JSON.stringify(checked.assertions)!==JSON.stringify(updates))return null;
  return {state:"contact-review",personLabel,updates,confirmationText};
}
