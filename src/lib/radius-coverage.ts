import type { DirectoryPerson, DirectoryRadiusCriterion } from "./network-directory";
import { mapPoint, type DirectoryMapCity } from "./network-map";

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

/** Radius membership follows the current recorded home, including after a map save. */
export function radiusCoverage(criterion: Pick<DirectoryRadiusCriterion, "origin" | "distance" | "unit">,
  people: readonly DirectoryPerson[], points: readonly DirectoryMapCity[]) {
  const byCity = new Map(points.map(point => [point.id, point]));
  const matches: DirectoryRadiusCriterion["matches"] = [];
  const unknownIds: string[] = [];
  for (const person of people) {
    const home = person.homeStatus === "recorded" && person.home ? byCity.get(person.home.id) : undefined;
    const km = home ? cityDistanceKm(criterion.origin, home) : null;
    if (km === null) {unknownIds.push(person.id); continue;}
    const distance = criterion.unit === "mi" ? km/1.609344 : km;
    if (distance <= criterion.distance) matches.push({id:person.id, distance});
  }
  return {matches, unknownIds};
}
