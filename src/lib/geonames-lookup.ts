import { normalizePlace, type PlaceProjection } from "./location-normalization";
import { residencePrefix } from "./location-meaning";

export const GEO_ATTRIBUTION={provider:"GeoNames",url:"https://www.geonames.org/",license:"CC BY 4.0",licenseUrl:"https://creativecommons.org/licenses/by/4.0/"} as const;
type CityRow=[number,string,string,string,string,string,string,string,string,string,string,number,number,number];
export type GeoCity={id:number;city:string;countryCode:string;country:string;region:string;district:string;display:string;latitude:number;longitude:number};
export type GeoMatch =
  | {kind:"unavailable"|"unsupported"|"no-match"|"conflict"}
  | {kind:"qualified"|"suggested"|"ambiguous";candidates:GeoCity[];total:number;downloadedAt:string};
// Qualifiers are explicitly labeled observations about the same residence.
export type HomeQualifier = { kind: "region" | "country"; value: string };
export type CityLookup=(value:string, qualifiers?:readonly HomeQualifier[])=>GeoMatch;
const key=(text:string)=>text.normalize("NFKD").replace(/\p{M}/gu,"").trim().toLowerCase().replace(/\s+/g," ").replace(/[’‘]/g,"'");
const plain=(value:unknown,max=200):value is string=>typeof value==="string"&&value.length<=max&&!/[\x00-\x1f\x7f]/.test(value);
function validRow(row:unknown):row is CityRow {
  if(!Array.isArray(row)||row.length!==14)return false;
  const [id,name,ascii,countryCode,country,country3,regionCode,region,regionAscii,district,districtAscii,lat,lon,pop]=row;
  return Number.isSafeInteger(id)&&id>0&&plain(name)&&!!name&&plain(ascii)&&!!ascii&&
    /^[A-Z]{2}$/.test(countryCode)&&plain(country)&&!!country&&/^[A-Z]{3}$/.test(country3)&&
    plain(regionCode,20)&&plain(region)&&plain(regionAscii)&&plain(district)&&plain(districtAscii)&&
    typeof lat==="number"&&Number.isFinite(lat)&&Math.abs(lat)<=90&&typeof lon==="number"&&Number.isFinite(lon)&&Math.abs(lon)<=180&&Number.isSafeInteger(pop)&&pop>=0;
}
function candidate(r:CityRow):GeoCity{
  const [id,city,,countryCode,country,,,region,,district,,latitude,longitude]=r;
  const north=countryCode==="US"||countryCode==="CA";
  const text=city+(region?", "+region:"")+", "+country;
  const canonical:PlaceProjection=normalizePlace(text);
  const display=north&&canonical.resolution==="qualified"?canonical.display:text;
  return {id,city,countryCode,country,region,district,display,latitude,longitude};
}
const countryAliases:Record<string,string[]>={US:["usa","u.s.","u.s.a.","united states of america"],GB:["uk","u.k.","great britain"],CZ:["czech republic"]};
function countries(r:CityRow){
  return [r[3],r[4],r[5],...(countryAliases[r[3]]??[])].map(key);
}
function regions(r:CityRow) {
  // Admin1 FIPS codes are not universal postal/ISO codes.
  const postal = r[3] === "US" || r[3] === "CA" ? normalizePlace(candidate(r).display).region : undefined;
  return [r[7], r[8], postal ?? ""].filter(Boolean).map(key);
}
function matchesQualifier(row:CityRow, qualifier:HomeQualifier) {
  const options = qualifier.kind === "country" ? countries(row) : regions(row);
  return options.includes(key(qualifier.value));
}
/** Only separate a supplementary place phrase from an already qualified city.
 * The metro name is checked independently in the same reference region. It
 * can never supply a missing city/qualifier or choose between candidate rows.
 */
function qualifiedDescription(raw: string) {
  if (raw.length > 240 || /[\r\n;:!?@/\\\d]/.test(raw)) return null;
  const text = raw.trim();
  const suffix = /^([^()]+?)\s*\(([^()]+)\)\.?$/u.exec(text)
    ?? /^(.+?)(?:\s+[–—-]\s+|,?\s+in (?:the )?)([^,()]+?)\.?$/iu.exec(text)
    ?? /^(.+),\s*([^,()]+?)\.?$/u.exec(text);
  if (!suffix || !suffix[1].includes(",")) return null;
  const context = suffix[2].trim();
  const metro = /^(?:greater )?([\p{L}\p{M} .'’-]+?) (?:metro(?:politan)?(?: area)?|metroplex)$/iu.exec(context)
    ?? /^greater ([\p{L}\p{M} .'’-]+?)(?: area)?$/iu.exec(context);
  const neighborhood = /^[\p{L}\p{M} .'’-]+ neighbou?rhood$/iu.test(context);
  if ((!metro && !neighborhood) || /\b(?:and|or|office|work|former|previous|moving|near|but|from|to)\b/i.test(context)) return null;
  return { core: suffix[1].trim(), metro: metro?.[1] };
}

/** Pure exact-city-name lookup. No fuzzy matches, largest-city wins,
 * profile/work-to-home inference, street addresses or remote requests. */
export function createGeoNamesLookup(doc:unknown, requireFull=false):CityLookup{
  if(!doc||typeof doc!=="object")throw Error("Invalid reference");
  const d=doc as Record<string,unknown>;
  if(d.version!==1||d.provider!=="GeoNames"||d.dataset!=="cities500"||d.license!=="CC-BY-4.0"||
      typeof d.downloadedAt!=="string"||!Number.isFinite(Date.parse(d.downloadedAt))||
      !Array.isArray(d.records)||!d.records.length||d.records.length>500000||
      (requireFull&&d.records.length<100000))throw Error("Invalid reference");
  const index=new Map<string,CityRow[]>(),seen=new Set<number>();
  for(const row of d.records){
    if(!validRow(row)||seen.has(row[0]))throw Error("Invalid reference record");
    seen.add(row[0]);
    for(const spelling of new Set([key(row[1]),key(row[2])])){
      const list=index.get(spelling);
      if(list)list.push(row);else index.set(spelling,[row]);
    }
  }
  if(requireFull&&index.size<50000)throw Error("Incomplete city reference");
  const downloadedAt=d.downloadedAt;
  const exact: CityLookup = (raw, qualifiers = [])=>{
    const value=raw.trim();
    if(!value||value.length>120||/[\r\n;:!?@\/\\\d]/.test(value)||/^(?:lives?|resides?|based|works?|moving|formerly|previously|near|visiting|travel(?:ing|ling)?|might|may|plans?|used to)\b/i.test(value))
      return {kind:"unsupported"};
    const parts=value.split(",").map(s=>s.trim());
    // Pasted place names can contain horizontal whitespace; key() folds it for matching.
    if(parts.length>3||parts.some(part=>!part||!/^[\p{L}\p{M}\p{Zs}\t.'\u2019-]+$/u.test(part)))return {kind:"unsupported"};
    let rows=index.get(key(parts[0].replace(/\.$/,"")))??[];
    if(parts.length===2){
      const qualifier=key(parts[1]);
      rows=rows.filter(r=>countries(r).includes(qualifier)||regions(r).includes(qualifier)||[r[9],r[10]].map(key).includes(qualifier));
    }else if(parts.length===3){
      const region=key(parts[1]),country=key(parts[2]);
      rows=rows.filter(r=>countries(r).includes(country)&&(regions(r).includes(region)||[r[9],r[10]].map(key).includes(region)));
    }
    if (qualifiers.length && rows.length) {
      const compatible = rows.filter(row => qualifiers.every(q => matchesQualifier(row,q)));
      if (!compatible.length && (parts.length > 1 || qualifiers.every(q => rows.some(row => matchesQualifier(row,q))))) {
        return {kind:"conflict"};
      }
      rows = compatible;
    }
    if(!rows.length)return {kind:"no-match"};
    // Population is used to order suggestions, never to select a winner.
    const candidates=[...rows].sort((a,b)=>b[13]-a[13]||a[0]-b[0]).slice(0,5).map(candidate);
    return {kind:rows.length>1?"ambiguous":parts.length===1&&!qualifiers.length?"suggested":"qualified",
      candidates,total:rows.length,downloadedAt};
  };
  return (raw, qualifiers) => {
    if (raw.length > 240 || /[\r\n]/.test(raw)) return {kind:"unsupported"};
    const original = raw.trim().replace(residencePrefix, "");
    const text = original.replace(/\.$/, "");
    let direct = exact(original, qualifiers);
    if (original !== text && !("candidates" in direct) && direct.kind !== "conflict") direct = exact(text, qualifiers);
    if ("candidates" in direct || direct.kind === "conflict") return direct;

    // Require an explicit upper-case postal code, and try the whole name first.
    const postal = /^([\p{L}\p{M} .'’-]+?)\s+([A-Z]{2})$/u.exec(text);
    if (postal && normalizePlace(postal[1] + ", " + postal[2]).region) {
      return exact(postal[1], [...(qualifiers ?? []), {kind:"region", value:postal[2]}]);
    }
    const description = qualifiedDescription(text);
    if (!description) return direct;
    const match = exact(description.core, qualifiers);
    if (match.kind !== "qualified" || match.total !== 1) return direct;
    if (description.metro) {
      const city = match.candidates[0];
      const metroCities = index.get(key(description.metro)) ?? [];
      if (!city.region || !metroCities.some(row => row[3] === city.countryCode && key(row[7]) === key(city.region))) return direct;
    }
    return match;
  };
}
