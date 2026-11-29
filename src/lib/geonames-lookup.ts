import { normalizePlace, type PlaceProjection } from "./location-normalization";

export const GEO_ATTRIBUTION={provider:"GeoNames",url:"https://www.geonames.org/",license:"CC BY 4.0",licenseUrl:"https://creativecommons.org/licenses/by/4.0/"} as const;
type CityRow=[number,string,string,string,string,string,string,string,string,string,string,number,number,number];
export type GeoCity={id:number;city:string;countryCode:string;country:string;region:string;district:string;display:string;latitude:number;longitude:number};
export type GeoMatch =
  | {kind:"unavailable"|"unsupported"|"no-match"}
  | {kind:"qualified"|"suggested"|"ambiguous";candidates:GeoCity[];total:number;downloadedAt:string};
export type CityLookup=(value:string)=>GeoMatch;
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
function regions(r:CityRow){
  // Admin1 FIPS codes are not universal postal/ISO codes. Only use known
  // US/Canadian postal abbreviations obtained from the explicit normalizer.
  const c=candidate(r);
  const normalized=normalizePlace(c.display);
  return [r[7],r[8],r[9],r[10],
    ...(r[3]==="US"||r[3]==="CA"?[normalized.region??""]:[])].filter(Boolean).map(key);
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
  return raw=>{
    const value=raw.trim();
    if(!value||value.length>120||/[\r\n;:!?@\/\\\d]/.test(value)||/^(?:lives?|resides?|based|works?|moving|formerly|previously)\b/i.test(value))
      return {kind:"unsupported"};
    const parts=value.split(",").map(s=>s.trim());
    if(parts.length>3||parts.some(part=>!part||!/^[\p{L}\p{M} .'\u2019-]+$/u.test(part)))return {kind:"unsupported"};
    let rows=index.get(key(parts[0].replace(/\.$/,"")))??[];
    if(parts.length===2){
      const qualifier=key(parts[1]);
      rows=rows.filter(r=>countries(r).includes(qualifier)||regions(r).includes(qualifier));
    }else if(parts.length===3){
      const region=key(parts[1]),country=key(parts[2]);
      rows=rows.filter(r=>countries(r).includes(country)&&regions(r).includes(region));
    }
    if(!rows.length)return {kind:"no-match"};
    // Population is used to order suggestions, never to select a winner.
    const candidates=[...rows].sort((a,b)=>b[13]-a[13]||a[0]-b[0]).slice(0,5).map(candidate);
    return {kind:rows.length>1?"ambiguous":parts.length===1?"suggested":"qualified",
      candidates,total:rows.length,downloadedAt};
  };
}
