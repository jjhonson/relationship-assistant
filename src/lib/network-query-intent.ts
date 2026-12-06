/** Client-safe, syntax-only intent detection. No relationship records, model
 * calls or capture writes. The server independently uses the same matchers. */
export function matchNetworkRoleQuestion(text:string){
  const line=text.trim();
  if(!line||line.length>180||/[\r\n]/.test(line))return null;
  const which=/^(?:which|what)\s+(.+?)\s+(?:do i know|are in my (?:network|contacts|relationships)|are among my contacts|have i met)\??$/i.exec(line);
  const who=/^who\s+(?:(?:in my (?:network|contacts|relationships))|(?:do i know (?:who|that)))\s+(is|are|was|were|has been|have been)\s+(?:(?:a|an|the)\s+)?(.+?)\??$/i.exec(line);
  const contracted=/^who\s+do i know\s+(?:who|that)['’]s\s+(?:(?:a|an|the)\s+)?(.+?)\??$/i.exec(line);
  const any=/^(?:(?:do i know|are there)\s+(?:any|a|an)|any|find(?: me)?|show me)\s+(.+?)\??$/i.exec(line);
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
type RadiusQuery={destination:string;distance:number;unit:"mi"|"km"};
type ParsedRadius=RadiusQuery|{message:string};
const example="Ask, for example, Who do I know within 50 miles of Denver, CO?";
const distanceUnit="(?:miles?|mi|kilomet(?:ers?|res?)|km)";
const radiusWords=new RegExp("\\b(?:within|in)\\s+(?:a\\s+)?[+-]?\\d[\\d.]*\\s*(?:-\\s*)?"+distanceUnit+"\\b","i");
const radiusPattern=new RegExp("^(.*?)\\b(?:within|in)\\s+(?:a\\s+)?(\\d+(?:\\.\\d+)?)\\s*(?:-\\s*)?("+distanceUnit+")(?:\\s+radius)?\\s+(?:of|from)\\s+(.+)$","i");
const prefixPattern=/^(?:who (?:do i know(?: (?:who|that) (?:live|lives|is|are))?|lives?|in my (?:network|contacts|relationships)(?: (?:is|are|live|lives))?)|which of (?:these|those)(?: people| contacts| relationships)?(?: (?:are|live))?|how many(?: of (?:these|those)(?: people| contacts| relationships)?)?(?: (?:are|live))?|show me(?: people| contacts| relationships)?|find me(?: people| contacts| relationships)?|people|contacts|relationships)?$/i;

export function parseNetworkRadiusQuery(text:string):ParsedRadius|null{
  const line=text.trim().replace(/\?$/,"").trim();
  if(!line||line.length>180||/[\r\n]/.test(line))return null;
  const match=radiusPattern.exec(line);
  if(!match){
    if(radiusWords.test(line)||/^(?:who do i know|which of (?:these|those)|how many of (?:these|those))\b.*\b(?:near|around)\b/i.test(line))
      return {message:"Please specify a distance and destination city. "+example};
    return null;
  }
  if(!prefixPattern.test(match[1].trim()))
    return {message:"Add the role, company or other criterion separately, then ask for a radius. "+example};
  const distance=Number(match[2]);
  const unit=/^(?:mi|mile)/i.test(match[3])?"mi":"km";
  const destination=match[4].trim();
  if(!Number.isFinite(distance)||distance<=0||distance>5000)
    return {message:"Enter a radius greater than zero and no more than 5,000 miles or kilometers."};
  if(/^(?:me|here|my (?:home|location|current location)|where i (?:am|live))$/i.test(destination))
    return {message:"Use a city as the center of the search, such as Erie, CO. This app does not use your live location."};
  return {destination,distance,unit};
}

export function memorySearchIntent(text: string) {
  const line = text.trim().replace(/\?$/, "");
  if (line.length > 180 || /[\r\n]/.test(text)) return null;
  const interest = /^(?:who(?: in my network| do i know who)?|(?:anyone|anybody|do i know anyone)(?: who| that)?) (?:enjoys?|likes?|is interested in|is into) (.+)$/i.exec(line);
  const work = /^(?:who(?: in my network| do i know who)?|(?:anyone|anybody|do i know anyone)(?: who| that)?) (?:has experience (?:with|in)|has worked on|worked on|has led|led) (.+)$/i.exec(line);
  const topic = (interest ?? work)?.[1].trim();
  if (!topic || topic.length > 64 || !/^[\p{L}\p{N}][\p{L}\p{N} -]*$/u.test(topic) ||
      /\b(?:and|or|near|within|except|available|doesn.t|not|without)\b/i.test(topic)) return null;
  return {kind: interest ? "interest" as const : "experience" as const, topic, leadership: /\bled /i.test(line)};
}

export function isNetworkQuestion(text:string):boolean{
  if(matchNetworkEmployerQuestion(text)||matchNetworkRoleQuestion(text)||memorySearchIntent(text))return true;
  const line=text.trim();
  if(!line||line.length>180||/[\r\n]/.test(line))return false;
  const radius = parseNetworkRadiusQuery(line);
  if (radius && !("message" in radius)) return true;
  return /^(?:who\s+(?:do i know|in my (?:network|contacts|relationships))\b|do i know\s+(?:anyone|anybody|any)\b|which\s+(?:people|contacts|relationships)\s+(?:do i know|in my (?:network|contacts|relationships))\b)/i.test(line);
}
