import type { RelationshipRecord } from "./relationship-record";
import type { CityLookup } from "./geonames-lookup";
import { relationshipContactFields,lastContactDescription } from "./relationship-overview";
import { professionalRoles } from "./contact-normalization";
import { validPastDate } from "./connection-journey";
import { locationMeaning, homeQualifier } from "./location-meaning";
import type { DirectoryPerson, HomeReason } from "./network-directory";
import type { DirectoryMapCity } from "./network-map";

export function projectDirectoryEntry(record:RelationshipRecord,today:string,lookup:CityLookup):{person:DirectoryPerson;cityPoint:DirectoryMapCity|null}{
  let cityPoint:DirectoryMapCity|null=null;
  const fields=relationshipContactFields(record,today,lookup);
  const title=fields.find(f=>f.label==="Title");
  const company=fields.find(f=>f.label==="Company");
  const location=fields.find(f=>f.label==="Location");
  const review=(field:typeof title)=>!!field?.newerContradiction||!!(field?.values.length&&!field.primary);
  const titleNeedsReview=review(title),companyNeedsReview=review(company);
  const titleText=title?.primary?.value??"";
  const roles=titleText?professionalRoles(titleText):[];
  const titleFacets=titleText&&!titleNeedsReview
    ?roles.length?roles.filter(r=>r.status!=="former").map(r=>r.title):[titleText]:[];
  const known = new Map(record.sources.map(source => [source.id, source]));
  let home: DirectoryPerson["home"] = null;
  let homeStatus: DirectoryPerson["homeStatus"] = "unknown";
  let homeReason: HomeReason | undefined;
  const primary = location?.primary;
  const match = primary?.geography;
  if (!location?.values.length) {
    const datedPlaces = record.durableFacts.filter(fact => fact.category === "Location" &&
      validPastDate(fact.lastObservedAt, today) && fact.sourceIds.some(id => validPastDate(known.get(id)?.observedAt ?? "", today)));
    if (datedPlaces.some(fact => homeQualifier(fact))) homeReason = "missing-city";
    else homeReason = datedPlaces.some(fact => locationMeaning(fact, known) === "unspecified") ? "meaning" : "unknown";
    if (homeReason !== "unknown") homeStatus = "review";
  } else {
    homeStatus = "review";
    if (location.newerContradiction || (!primary && location.values.length > 1)) homeReason = "conflict";
    else if (!primary || !primary.observations.some(obs => obs.attribution === "value" && !obs.uncertain && obs.observedAt === primary.observedAt)) homeReason = "uncertain";
    else if (match && "candidates" in match) {
      const explicit = primary.observations.some(obs => obs.explicitResidence && !obs.uncertain &&
        obs.attribution === "value" && obs.observedAt === primary.observedAt);
      if (match.kind === "ambiguous" || match.total !== 1 || match.candidates.length !== 1) homeReason = "ambiguous";
      else if (match.kind === "suggested" && !explicit) homeReason = "unqualified";
      else {
        const city = match.candidates[0];
        home = {id:city.id, city:city.city, label:city.display, region:city.region, country:city.country};
        homeStatus = match.kind === "qualified" ? "recorded" : "possible";
        if (homeStatus === "possible") homeReason = "unqualified";
        cityPoint = {id:city.id, latitude:city.latitude, longitude:city.longitude};
      }
    } else homeReason = match?.kind ?? "unavailable";
  }
  const confirmed=record.labelAuthority==="user-confirmed"
    ?[...record.relationshipContexts,...record.relationshipRoles]:[];
  const inferred=[...(record.inferredRelationshipContexts??[]),...(record.inferredRelationshipRoles??[])]
    .filter(s=>validPastDate(s.lastSuggestedAt,today)&&s.sourceIds.some(id=>{
      const source=known.get(id);return !!source&&validPastDate(source.observedAt,today);
    }))
    .sort((a,b)=>b.lastSuggestedAt.localeCompare(a.lastSuggestedAt));
  // Explicit labels take precedence; old unverified labels alone are not
  // promoted. Suggested context remains visibly marked and never written.
  const contexts=confirmed.length?[...new Set(confirmed)].map(value=>({value,suggested:false}))
    :[...new Set(inferred.map(c=>c.value))].map(value=>({value,suggested:true}));
  const last=record.lastInteractionAt;
  const daysSinceContact=last&&validPastDate(last,today)
    ?Math.round((Date.parse(today+"T00:00:00Z")-Date.parse(last+"T00:00:00Z"))/86400000):null;
  const elapsed=lastContactDescription(record,today).elapsed;
  return {person:{id:record.id,label:record.personLabel,title:titleText,company:company?.primary?.value??"",
    titleFacets,titleNeedsReview,companyNeedsReview,home,homeStatus,homeReason,contexts,
    lastContact:elapsed?"Last contact "+elapsed.toLowerCase():"Contact date not recorded",daysSinceContact},cityPoint};
}

/** Keep the directory person projection free of coordinates. The map receives
 * a separate, deduplicated set of public city reference points. */
export function projectDirectoryPerson(record:RelationshipRecord,today:string,lookup:CityLookup):DirectoryPerson{
  return projectDirectoryEntry(record,today,lookup).person;
}
