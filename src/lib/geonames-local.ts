import "server-only";
import { lstatSync, readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { createGeoNamesLookup, type CityLookup, type HomeQualifier, type GeoMatch } from "./geonames-lookup";

const MAX_COMPRESSED=35*1024**2,MAX_JSON=100*1024**2;
let previewLookup: CityLookup | undefined;
let cached:{stamp:string;lookup:CityLookup}|undefined;

export function usesPreviewCityReference(): boolean {
  return process.env.NODE_ENV === "development" && process.env.RA_RELEASE_PREVIEW === "fictional" &&
    process.env.RA_DATASET_MODE === "fictional" && process.env.RA_STORAGE_BACKEND === "json";
}

/** Reference only, never loads a relationship record or makes a network call.
 * Missing or malformed data fails closed. The normal build installs it once.
 * No runtime refresh, logging of lookup values, or client bundle of the index.
 */
export function localCityLookup(value:string, qualifiers?: readonly HomeQualifier[]):GeoMatch{
  try{
    if (usesPreviewCityReference()) {
      previewLookup ??= createGeoNamesLookup(JSON.parse(readFileSync(path.join(process.cwd(), "fixtures", "release-cities.json"), "utf8")));
      return previewLookup(value, qualifiers);
    }
    const directory=path.join(process.cwd(),".data","geography");
    if(lstatSync(path.dirname(directory)).isSymbolicLink()||lstatSync(directory).isSymbolicLink())return {kind:"unavailable"};
    const file=path.join(directory,"cities500-v1.json.gz");
    const stat=lstatSync(file);
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size<=0||stat.size>MAX_COMPRESSED)return {kind:"unavailable"};
    const stamp=stat.ino+":"+stat.size+":"+stat.mtimeMs;
    if(cached?.stamp!==stamp){
      const raw=gunzipSync(readFileSync(file),{maxOutputLength:MAX_JSON});
      const lookup=createGeoNamesLookup(JSON.parse(raw.toString("utf8")),true);
      cached={stamp,lookup};
    }
    return cached.lookup(value, qualifiers);
  }catch{return {kind:"unavailable"};}
}
