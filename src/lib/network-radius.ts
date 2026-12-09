import type {RelationshipRecord} from "./relationship-record";
import type {CityLookup, GeoCity} from "./geonames-lookup";
import type {DirectoryQuestionResult} from "./network-directory";
import {projectDirectoryEntry} from "./network-directory-projection";
import {mapPoint} from "./network-map";
import {parseNetworkRadiusQuery} from "./network-query-intent";
import { radiusCoverage } from "./radius-coverage";
export { cityDistanceKm } from "./radius-coverage";
export {parseNetworkRadiusQuery};

// Common search centers only. A bare name outside this bounded list always
// needs a choice, even when a small preview reference returns only one hit.
const commonCenters = new Map([
  ["denver", "Denver, CO, US"], ["boston", "Boston, MA, US"],
  ["seattle", "Seattle, WA, US"], ["chicago", "Chicago, IL, US"],
]);
const unsupported=(message:string):DirectoryQuestionResult=>({state:"unsupported",message});
export function resolveNetworkRadiusQuery(text:string,records:readonly RelationshipRecord[],today:string,lookup?:CityLookup,selectedCityId?:number):DirectoryQuestionResult|null{
  const query=parseNetworkRadiusQuery(text);
  if(!query)return null;
  if("message" in query)return unsupported(query.message);
  if(!lookup)return unsupported("Radius search is not available in this view.");
  const destination = query.destination.replace(/\.$/, "").trim();
  let result = lookup(destination);
  // Accept an explicit postal qualifier without a comma, e.g. "Denver CO".
  if (result.kind === "no-match") {
    const qualified = /^([^,]+)\s+([a-z]{2})$/i.exec(destination);
    if (qualified) result = lookup(qualified[1] + ", " + qualified[2]);
  }
  if(result.kind==="unavailable")return unsupported("The local city reference is unavailable. No criteria changed.");
  if(!("candidates" in result))return unsupported("I couldn't resolve that destination. Use a city and state or country, such as Boston, MA.");
  let origin: GeoCity | undefined;
  if (selectedCityId !== undefined) {
    origin = result.candidates.find(city => city.id === selectedCityId);
    if (!origin) return unsupported("That city choice is no longer available. Search again.");
  } else if (result.kind === "qualified" && result.total === 1) {
    origin = result.candidates[0];
  } else {
    const reference = commonCenters.get(destination.toLowerCase());
    const common = reference && lookup(reference);
    if (common && common.kind === "qualified" && common.total === 1) origin = common.candidates[0];
  }
  if (!origin) {
    const options = result.candidates.filter(city => mapPoint(city)).map(city => ({
      id: city.id, label: result.candidates.some(other => other.id !== city.id && other.display === city.display)
        ? [city.display, city.district, "GeoNames " + city.id].filter(Boolean).join(" · ") : city.display,
    }));
    if (!options.length) return unsupported("No usable city reference was found for that destination.");
    return {state:"choose-city", options, message:"Which city should center the " + query.distance + " " + query.unit +
      " search?" + (result.total > options.length ? " More places match. Enter a state or country to narrow the choices." : "")};
  }
  if(!mapPoint(origin))return unsupported("The destination has no usable city reference. No criteria changed.");
  const entries = records.map(record => projectDirectoryEntry(record,today,lookup));
  const center = {id:origin.id, label:origin.display, latitude:origin.latitude, longitude:origin.longitude};
  const coverage = radiusCoverage({origin:center, distance:query.distance, unit:query.unit},
    entries.map(entry => entry.person), entries.flatMap(entry => entry.cityPoint ? [entry.cityPoint] : []));
  return {state:"applied",criterion:{kind:"radius",key:"radius:"+origin.id+":"+query.distance+":"+query.unit,
    label:"Within "+query.distance+" "+query.unit+" of "+origin.display,origin:center,
    distance:query.distance,unit:query.unit,...coverage}};
}
