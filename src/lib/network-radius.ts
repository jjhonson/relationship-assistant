import type {RelationshipRecord} from "./relationship-record";
import type {CityLookup, GeoCity} from "./geonames-lookup";
import type {DirectoryQuestionResult} from "./network-directory";
import {projectDirectoryEntry} from "./network-directory-projection";
import {mapPoint,type DirectoryMapCity} from "./network-map";
import {parseNetworkRadiusQuery} from "./network-query-intent";
export {parseNetworkRadiusQuery};

/** Mean spherical Earth approximation, using city reference points, not
 * addresses or driving distances. Handles antimeridian crossings. */
export function cityDistanceKm(a:DirectoryMapCity,b:DirectoryMapCity):number|null{
  if(!mapPoint(a)||!mapPoint(b))return null;
  const radians=Math.PI/180;
  const latA=a.latitude*radians,latB=b.latitude*radians;
  const dlat=(b.latitude-a.latitude)*radians,dlon=(b.longitude-a.longitude)*radians;
  const h=Math.sin(dlat/2)**2+Math.cos(latA)*Math.cos(latB)*Math.sin(dlon/2)**2;
  return 6371.0088*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
}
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
  const matches:{id:string;distance:number}[]=[],unknownIds:string[]=[];
  for(const record of records){
    const entry=projectDirectoryEntry(record,today,lookup);
    const km=entry.person.homeStatus==="recorded"&&entry.cityPoint?cityDistanceKm(origin,entry.cityPoint):null;
    if(km===null){unknownIds.push(entry.person.id);continue;}
    const distance=query.unit==="mi"?km/1.609344:km;
    if(distance<=query.distance)matches.push({id:entry.person.id,distance});
  }
  return {state:"applied",criterion:{kind:"radius",key:"radius:"+origin.id+":"+query.distance+":"+query.unit,
    label:"Within "+query.distance+" "+query.unit+" of "+origin.display,origin:{id:origin.id,label:origin.display},
    distance:query.distance,unit:query.unit,matches,unknownIds}};
}
