import type { DurableRelationshipFact, RelationshipSource } from "./relationship-record";

export type LocationMeaning = "home" | "work" | "profile" | "unspecified";
type LocationFact = Pick<DurableRelationshipFact,"label"|"category"|"value">;
type DatedLocationFact = LocationFact & Pick<DurableRelationshipFact,"sourceIds"|"lastObservedAt">;
const home = new Set(["home","home city","home location","home area","residence","current residence","place of residence","residential location","where they live","lives in","current home city","current home","city of residence","residence city","residential city"]);
const work = new Set(["work location","work city","workplace location","office location","office city","company location","company city","job location","job city","employment location","employer location","role location"]);
const profile = new Set(["profile location","linkedin location","profile city","linkedin city","profile region"]);
const unspecified = new Set(["city","location","current location","current city","based in","location (unspecified)","location (meaning unclear)"]);

// A present-tense statement about the subject. Strip only this anchored prefix.
export const residencePrefix = /^(?:(?:he|she|they)\s+)?(?:currently\s+)?(?:lives?|resides?)\s+in\s+/i;

export function homeQualifier(fact: LocationFact): "region" | "country" | undefined {
  if (fact.category !== "Location") return;
  const label = fact.label.trim().toLowerCase();
  if (/^(?:home|residence) (?:state|region|province)$/.test(label)) return "region";
  if (/^(?:home|residence) country$/.test(label)) return "country";
}

/** Semantic location labels are independent of how recently they were observed.
 * An office location or profile region is not evidence of where someone lives. */
export function explicitLocationMeaning(fact:LocationFact):LocationMeaning | null {
  const label=fact.label.trim().toLowerCase().replace(/\s+/g," ");
  if(fact.category==="Location"&&home.has(label))return "home";
  if((fact.category==="Location"||fact.category==="Work")&&work.has(label))return "work";
  if(fact.category==="Location"&&profile.has(label))return "profile";
  if(fact.category==="Location"&&unspecified.has(label))return "unspecified";
  return null;
}

/** Earlier conversation extraction explicitly defined the canonical City
 * label as current home city/area. Retain that legacy contract only for an
 * attributed conversation observation, not ordinary notes/photos/metadata.
 * A generic "Location" has never established a specific meaning. */
export function locationMeaning(fact:DatedLocationFact,sources:ReadonlyMap<string,RelationshipSource>):LocationMeaning|null {
  const meaning=explicitLocationMeaning(fact);
  if(meaning!=="unspecified")return meaning;
  const label=fact.label.trim().toLowerCase();
  // A legacy general label may contain an explicit residence statement.
  // Do not infer this from an unqualified city name or "based in".
  if (residencePrefix.test(fact.value.trim()) &&
      !/\b(?:used to|formerly|previously|no longer|moving|plans to|might|may|used|until)\b/i.test(fact.value)) return "home";
  if(label==="city"){
    const observations=fact.sourceIds.map(id=>sources.get(id)).filter(source=>source?.observedAt===fact.lastObservedAt);
    if(observations.length&&observations.every(source=>source?.source==="transcript"||source?.id.startsWith("pasted:")))return "home";
  }
  return "unspecified";
}

export function locationDisplayLabel(meaning:LocationMeaning):string {
  return {home:"Home location",work:"Work location",profile:"Profile location",unspecified:"Location (meaning unclear)"}[meaning];
}
