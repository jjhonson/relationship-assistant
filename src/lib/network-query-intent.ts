/** Client-safe, syntax-only intent detection. No relationship records, model
 * calls or capture writes. The server independently uses the same matchers. */
export function matchNetworkRoleQuestion(text:string){
  const line=text.trim();
  if(!line||line.length>180||/[\r\n]/.test(line))return null;
  const which=/^(?:which|what)\s+(.+?)\s+(?:do i know|are in my (?:network|contacts|relationships)|are among my contacts|have i met)\??$/i.exec(line);
  const who=/^who\s+(?:(?:in my (?:network|contacts|relationships))|(?:do i know (?:who|that)))\s+(is|are|was|were|has been|have been)\s+(?:(?:a|an|the)\s+)?(.+?)\??$/i.exec(line);
  const contracted=/^who\s+do i know\s+(?:who|that)['’]s\s+(?:(?:a|an|the)\s+)?(.+?)\??$/i.exec(line);
  const any=/^do i know\s+(?:any|a|an)\s+(.+?)\??$/i.exec(line);
  if(!which&&!who&&!contracted&&!any)return null;
  return {which,who,contracted,any};
}
export function matchNetworkEmployerQuestion(text:string){
  const line=text.trim().replace(/\?$/,"").trim();
  if(!line||line.length>180||/[\r\n]/.test(line))return null;
  const direct=/^(?:who\s+do i know|who\s+in my (?:network|contacts|relationships)|which\s+(?:people|contacts|relationships)(?:\s+(?:do i know|in my (?:network|contacts|relationships)))?)\s+(?:(?:who|that)\s+)?(works?|worked|used to work|has worked|have worked|is|are|was|were)?\s*(?:at|for)\s+(.+)$/i.exec(line);
  const plain=/^who\s+(works?|worked|used to work|has worked|have worked)\s+(?:at|for)\s+(.+)$/i.exec(line);
  const any=/^do i know\s+(?:anyone|anybody|any people|any contacts)\s+(?:(?:who|that)\s+)?(works?|worked|used to work|has worked|have worked)?\s*(?:at|for)\s+(.+)$/i.exec(line);
  const match=direct??plain??any;
  if(!match)return null;
  return match;
}
export function isNetworkQuestion(text:string):boolean{
  if(matchNetworkEmployerQuestion(text)||matchNetworkRoleQuestion(text))return true;
  const line=text.trim();
  if(!line||line.length>180||/[\r\n]/.test(line))return false;
  return /^(?:who\s+(?:do i know|in my (?:network|contacts|relationships))\b|do i know\s+(?:anyone|anybody|any)\b|which\s+(?:people|contacts|relationships)\s+(?:do i know|in my (?:network|contacts|relationships))\b)/i.test(line);
}
