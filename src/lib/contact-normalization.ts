/** Small, deliberately conservative projection vocabulary. Never rewrite the
 * stored observation. Broader role classification, employment associations,
 * and geographic resolution require separately attributed evidence. */
const roles = [
  {code:"CFO",title:"Chief Financial Officer",function:"Finance"},
  {code:"CEO",title:"Chief Executive Officer",function:"Executive leadership"},
  {code:"COO",title:"Chief Operating Officer",function:"Operations"},
  {code:"CTO",title:"Chief Technology Officer",function:"Technology"},
  {code:"CMO",title:"Chief Marketing Officer",function:"Marketing"},
  {code:"CHRO",title:"Chief Human Resources Officer",function:"People"},
  {code:"CRO-revenue",title:"Chief Revenue Officer",function:"Revenue"},
  {code:"CRO-risk",title:"Chief Risk Officer",function:"Risk"},
  {code:"CCO-commercial",title:"Chief Commercial Officer",function:"Commercial"},
  {code:"CCO-customer",title:"Chief Customer Officer",function:"Customer"},
  {code:"CCO-compliance",title:"Chief Compliance Officer",function:"Compliance"},
  {code:"CIO-information",title:"Chief Information Officer",function:"Technology"},
  {code:"CIO-investment",title:"Chief Investment Officer",function:"Investments"},
] as const;

type Role = typeof roles[number];
export type ProfessionalRole = Role & {seniority:"C-suite";status:"current"|"former"|"unspecified"};
const compact = (value:string)=>value.trim().replace(/\s+/g," ");
const lower=(value:string)=>compact(value).toLowerCase();

/** Remove a prose full stop only from a short, field-like value, not a URL,
 * abbreviation, initial, numeric value or longer descriptive sentence. */
export function compactFieldText(value:string) {
  const text=compact(value);
  if(text.length>90||text.split(/\s+/).length>6||!text.endsWith(".")||
     /[.!?;:]/.test(text.slice(0,-1))||/\d/.test(text)||
     /(?:\b(?:inc|ltd|corp|co|jr|sr|st|dr|mr|ms|vs)|\b[A-Z])\.$/i.test(text)||
     /\b(?:lives in|based in|works at|used to|previously|currently|has been)\b/i.test(text))return text;
  return text.slice(0,-1);
}

export function professionalRole(value:string):ProfessionalRole|null {
  let text=compact(value).replace(/\.$/,"");
  let status:ProfessionalRole["status"]="unspecified";
  if(/^(?:former|previously|retired)\s+/i.test(text)){
    status="former";
    text=text.replace(/^(?:former|previously|retired)\s+/i,"");
  }else if(/^current(?:ly)?\s+/i.test(text)){
    status="current";
    text=text.replace(/^current(?:ly)?\s+/i,"");
  }
  for(const role of roles){
    const name=role.title.toLowerCase();
    const acronym=role.code.split("-")[0];
    const unambiguous=role.code===acronym;
    const equivalent=lower(text)===name ||
      lower(text)===name+" ("+acronym.toLowerCase()+")" ||
      (unambiguous && lower(text)===acronym.toLowerCase());
    if(equivalent)return {...role,seniority:"C-suite",status};
    // Recognize a narrowly formatted CURRENT profile experience sentence.
    // Past or speculative roles, multiple roles and unknown employers stay distinct.
    if(status!=="former"&&lower(text).startsWith(name+" at ") &&
       /^.+,\s*(?:full-time|part-time|contract),\s*[A-Za-z]{3,9} \d{4}\s*[-–—]\s*Present(?:\s+as listed in the profile)?$/i.test(text.slice(role.title.length+4))) {
      return {...role,seniority:"C-suite",status:"current"};
    }
  }
  return null;
}

export function normalizedContactValue(field:string,raw:string):{key:string;value:string} {
  const value=raw.trim();
  if(field==="Email")return {key:value.toLowerCase(),value};
  if(field==="Title"){
    const role=professionalRole(value);
    if(role&&role.status!=="former")return {key:"role:"+role.code,value:role.title};
    const display=compactFieldText(value);
    return {key:lower(display),value:display};
  }
  if(field==="Location"){
    const display=compactFieldText(value);
    return {key:lower(display),value:display};
  }
  return {key:value,value};
}

/** Suppress only narrow, standalone courtesies. Do not silently suppress a
 * substantive action containing the same words. Confirmed reminders override. */
export function isRoutineCourtesy(value:string) {
  const text=compact(value).replace(/[.!]$/,"");
  if(/\b(?:and|then|along with|as well as|also|by|before|after|send|email|call|book|schedule|introduce|deliver|share|document|report|update|review)\b/i.test(text))return false;
  return /^(?:(?:please |i (?:will|'ll) )?(?:say hi|say hello|give (?:my|their|his|her) regards|pass (?:along )?(?:[\p{L}\p{M} '-]{1,40}'s |my |their |his |her )?(?:hello|greetings|regards)(?: along)?)(?: to [\p{L}\p{M} .'-]{1,60})?|tell [\p{L}\p{M} .'-]{1,60} (?:i|he|she|they) said (?:hi|hello)|(?:let's|let us) catch up(?: sometime| soon)?|don't be a stranger)$/iu.test(text);
}
