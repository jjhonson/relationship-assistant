import type {RelationshipRecord} from "./relationship-record";
import type {CityLookup} from "./geonames-lookup";
import type {DirectoryQuestionResult} from "./network-directory";
import {projectDirectoryEntry} from "./network-directory-projection";
import {mapPoint,type DirectoryMapCity} from "./network-map";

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
const unsupported=(message:string):DirectoryQuestionResult=>({state:"unsupported",message});
export function resolveNetworkRadiusQuery(text:string,records:readonly RelationshipRecord[],today:string,lookup?:CityLookup):DirectoryQuestionResult|null{
  const query=parseNetworkRadiusQuery(text);
  if(!query)return null;
  if("message" in query)return unsupported(query.message);
  if(!lookup)return unsupported("Radius search is not available in this view.");
  const result=lookup(query.destination);
  if(result.kind==="unavailable")return unsupported("The local city reference is unavailable. No criteria changed.");
  if(!("candidates" in result))return unsupported("I couldn't resolve that destination. Use a city and state or country, such as Boston, MA.");
  if(result.kind!=="qualified"||result.total!==1||result.candidates.length!==1){
    const labels=[...new Set(result.candidates.map(c=>c.display))].join("; ");
    return unsupported("Please specify the intended city with its state or country before applying the radius."+(labels?" Possible matches: "+labels+".":"")+" No criteria changed.");
  }
  const origin=result.candidates[0];
  if(!mapPoint(origin))return unsupported("The destination has no usable city reference. No criteria changed.");
  const matches:{id:string;distance:number}[]=[],unknownIds:string[]=[];
  for(const record of records){
    const entry=projectDirectoryEntry(record,today,lookup);
    const km=entry.cityPoint?cityDistanceKm(origin,entry.cityPoint):null;
    if(km===null){unknownIds.push(entry.person.id);continue;}
    const distance=query.unit==="mi"?km/1.609344:km;
    if(distance<=query.distance)matches.push({id:entry.person.id,distance});
  }
  return {state:"applied",criterion:{kind:"radius",key:"radius:"+origin.id+":"+query.distance+":"+query.unit,
    label:"Within "+query.distance+" "+query.unit+" of "+origin.display,origin:{id:origin.id,label:origin.display},
    distance:query.distance,unit:query.unit,matches,unknownIds}};
}
