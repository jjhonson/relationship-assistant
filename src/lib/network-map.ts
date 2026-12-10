import type {DirectoryPerson} from "./network-directory";

/** Public city reference points only, separated from contact records. */
export type DirectoryMapCity={id:number;latitude:number;longitude:number};
export type MapCityGroup={id:number;label:string;x:number;y:number;people:DirectoryPerson[]};
export type MapViewport={x:number;y:number;width:number;aspect:number};
export type MapCluster={key:string;x:number;y:number;cities:MapCityGroup[];count:number};
export const MAP_WIDTH = 1000;
const wrap = (x:number) => ((x % 360) + 360) % 360;
const MIN_WIDTH=4;
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
export function mapPoint(city:DirectoryMapCity){
  if(!Number.isFinite(city.latitude)||!Number.isFinite(city.longitude)||Math.abs(city.latitude)>90||Math.abs(city.longitude)>180)return null;
  const latitude = clamp(city.latitude, -85.05112878, 85.05112878) * Math.PI / 180;
  return {x:city.longitude + 180, y:clamp(180 - Math.asinh(Math.tan(latitude)) * 180 / Math.PI, 0, 360)};
}
export function groupNetworkMap(people:readonly DirectoryPerson[],cityPoints:readonly DirectoryMapCity[]){
  const points=new Map(cityPoints.map(c=>[c.id,mapPoint(c)]));
  const groups=new Map<number,MapCityGroup>();
  const unmapped:DirectoryPerson[]=[];
  for(const person of people){
    const home=person.homeStatus==="recorded" || person.homeStatus==="possible" ? person.home : null;
    const point=home?points.get(home.id):null;
    if(!home||!point){unmapped.push(person);continue;}
    const group=groups.get(home.id);
    if(group)group.people.push(person);
    else groups.set(home.id,{id:home.id,label:home.label,...point,people:[person]});
  }
  return {cities:[...groups.values()].sort((a,b)=>a.label.localeCompare(b.label)||a.id-b.id),unmapped};
}
// Keep a small vertical margin for marker touch targets at the polar limit.
export const maxMapWidth = (aspect:number) => Math.max(360, 380 * aspect);
function clampMapViewport(x:number, y:number, width:number, aspect:number):MapViewport {
  const height = width / aspect;
  return {x:wrap(x), y:clamp(y, -10, 370-height), width, aspect};
}
export function fitNetworkMap(cities:readonly MapCityGroup[], aspect=2):MapViewport {
  if (!cities.length) return clampMapViewport(0, 160-180/aspect, 360, aspect);
  const xs = cities.map(c => wrap(c.x)).sort((a,b) => a-b);
  // The shortest arc containing every city is the complement of the largest gap.
  let gap = -1, left = 0;
  for (let i=0; i<xs.length; i++) {
    const next = i+1 === xs.length ? xs[0]+360 : xs[i+1];
    if (next-xs[i] > gap) { gap=next-xs[i]; left=next; }
  }
  const span = 360-gap;
  const ys = cities.map(c => c.y);
  const top = Math.min(...ys), bottom = Math.max(...ys);
  const width = Math.min(maxMapWidth(aspect), Math.max(12, span*1.25, (bottom-top)*aspect*1.25));
  return clampMapViewport(left+(span-width)/2, (top+bottom-width/aspect)/2, width, aspect);
}
export function zoomNetworkMap(view:MapViewport,factor:number):MapViewport {
  const width = clamp(view.width*factor, MIN_WIDTH, maxMapWidth(view.aspect));
  const delta = (view.width-width)/2;
  return clampMapViewport(view.x+delta, view.y+delta/view.aspect, width, view.aspect);
}
export function panNetworkMap(view:MapViewport,dx:number,dy:number):MapViewport {
  return clampMapViewport(view.x+dx, view.y+dy, view.width, view.aspect);
}
export function screenMapPoint(city:Pick<MapCityGroup,"x"|"y">,view:MapViewport) {
  const center = view.x + view.width/2;
  const offset = wrap(city.x - center + 180) - 180;
  const scale = MAP_WIDTH / view.width;
  return {x:MAP_WIDTH/2 + offset*scale, y:(city.y-view.y)*scale};
}
/** Cluster neighboring markers in screen space, not a claim of geographic
 * proximity. A cluster retains the exact public cities and relationship IDs. */
export function clusterNetworkMap(cities:readonly MapCityGroup[],view:MapViewport,pixelWidth=800){
  const visible=cities.map(city=>({city,...screenMapPoint(city,view)}))
    .filter(p=>p.x>=0&&p.x<=MAP_WIDTH&&p.y>=0&&p.y<=MAP_WIDTH/view.aspect);
  const threshold=44*MAP_WIDTH/Math.max(200,pixelWidth);
  const parent=visible.map((_,i)=>i);
  function root(i:number):number{
    while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}
    return i;
  }
  for(let i=0;i<visible.length;i++)for(let j=0;j<i;j++){
    if(Math.hypot(visible[i].x-visible[j].x,visible[i].y-visible[j].y)<=threshold)parent[root(i)]=root(j);
  }
  const sets=new Map<number,typeof visible>();
  for(let i=0;i<visible.length;i++){const key=root(i);const group=sets.get(key);if(group)group.push(visible[i]);else sets.set(key,[visible[i]]);}
  const clusters:MapCluster[]=[...sets.values()].map(group=>{
    const cities=group.map(p=>p.city).sort((a,b)=>a.id-b.id);
    return {key:cities.map(c=>c.id).join(":"),cities,
      x:group.reduce((n,p)=>n+p.x,0)/group.length,y:group.reduce((n,p)=>n+p.y,0)/group.length,
      count:cities.reduce((n,c)=>n+c.people.length,0)};
  });
  return {clusters,offscreen: cities.reduce((n,c)=>n+c.people.length,0)-visible.reduce((n,p)=>n+p.city.people.length,0)};
}
