/** Normalize only explicitly qualified place text. This is not a gazetteer:
 * no assertion that a named city exists in a region, no inferred residence,
 * street address or geographic coordinates. Bare/ambiguous names stay open.
 */
const US="AL:Alabama|AK:Alaska|AZ:Arizona|AR:Arkansas|CA:California|CO:Colorado|CT:Connecticut|DE:Delaware|DC:District of Columbia|FL:Florida|GA:Georgia|HI:Hawaii|ID:Idaho|IL:Illinois|IN:Indiana|IA:Iowa|KS:Kansas|KY:Kentucky|LA:Louisiana|ME:Maine|MD:Maryland|MA:Massachusetts|MI:Michigan|MN:Minnesota|MS:Mississippi|MO:Missouri|MT:Montana|NE:Nebraska|NV:Nevada|NH:New Hampshire|NJ:New Jersey|NM:New Mexico|NY:New York|NC:North Carolina|ND:North Dakota|OH:Ohio|OK:Oklahoma|OR:Oregon|PA:Pennsylvania|RI:Rhode Island|SC:South Carolina|SD:South Dakota|TN:Tennessee|TX:Texas|UT:Utah|VT:Vermont|VA:Virginia|WA:Washington|WV:West Virginia|WI:Wisconsin|WY:Wyoming";
const CA="AB:Alberta|BC:British Columbia|MB:Manitoba|NB:New Brunswick|NL:Newfoundland and Labrador|NS:Nova Scotia|NT:Northwest Territories|NU:Nunavut|ON:Ontario|PE:Prince Edward Island|QC:Quebec|SK:Saskatchewan|YT:Yukon";
function regionIndex(list:string){
  const map=new Map<string,string>();
  for(const item of list.split("|")){
    const [code,name]=item.split(":");
    map.set(code.toLowerCase(),code);map.set(name.toLowerCase(),code);
  }
  return map;
}
const us=regionIndex(US),ca=regionIndex(CA);
const keyText=(s:string)=>s.trim().toLowerCase().replace(/\s+/g," ");
const aliases:Record<string,string>={"us":"United States","usa":"United States","u.s.":"United States","u.s.a.":"United States","united states of america":"United States","uk":"United Kingdom","u.k.":"United Kingdom","great britain":"United Kingdom"};
let names:Map<string,string>|undefined;
function countryLabel(value:string){
  const key=keyText(value);
  if(Object.hasOwn(aliases,key))return aliases[key];
  // Use runtime region-name data only for explicitly named countries or
  // territories, not for discovering or validating a person's location.
  if(!names){
    names=new Map<string,string>();
    const display=new Intl.DisplayNames(["en"],{type:"region",fallback:"none"});
    for(let a=65;a<=90;a++)for(let b=65;b<=90;b++){
      const code=String.fromCharCode(a,b);
      const label=display.of(code);
      if(label&&label!==code&&label!=="Unknown Region"&&code!=="ZZ")names.set(keyText(label),label);
    }
  }
  return names.get(key);
}
export type PlaceProjection={display:string;key:string;resolution:"unresolved"|"country-only"|"qualified";city?:string;region?:string;country?:string};
export function normalizePlace(raw:string):PlaceProjection{
  const text=raw.trim();
  const unresolved:PlaceProjection={display:text,key:keyText(text),resolution:"unresolved"};
  if(!text||text.length>120||/[\r\n;]/.test(text)||/^(?:lives?|resides?|based|works?|moving|formerly|previously)\b/i.test(text))return unresolved;
  const parts=text.split(",").map(part=>part.trim());
  if(parts.length<2||parts.length>3||parts.some(part=>!part||part.length>80))return unresolved;
  const city=parts[0];
  if(!/^[\p{L}\p{M}][\p{L}\p{M} .'\u2019-]*$/u.test(city))return unresolved;
  const regionText=parts[1].replace(/\.$/,"");
  const regionKey=keyText(regionText).normalize("NFKD").replace(/\p{M}/gu, "");
  const explicitCountry=parts.length===3?countryLabel(parts[2].replace(/\.$/,"")):undefined;
  if(parts.length===3&&!explicitCountry)return unresolved;
  // A conventional North American region designation. "Georgia" can be a
  // country or US state; only an explicitly qualified country resolves it.
  const usRegion=us.get(regionKey),caRegion=ca.get(regionKey);
  let country=explicitCountry,region:string|undefined;
  if(explicitCountry==="United States"){
    if(!usRegion)return unresolved;
    region=usRegion;
  }else if(explicitCountry==="Canada"){
    if(!caRegion)return unresolved;
    region=caRegion;
  }else if(explicitCountry){
    region=regionText;
  }else{
    if(regionKey==="georgia"||(usRegion&&caRegion))return unresolved;
    if(usRegion){region=usRegion;country="United States";}
    else if(caRegion){region=caRegion;country="Canada";}
    else country=countryLabel(regionText);
  }
  if(!country)return unresolved;
  const display=region
    ? city+", "+region+(country==="United States"?"":", "+country)
    : city+", "+country;
  return {display,key:"place:"+keyText(country)+":"+keyText(region??"")+":"+keyText(city),
    resolution:region?"qualified":"country-only",city,...(region?{region}:{}),country};
}
