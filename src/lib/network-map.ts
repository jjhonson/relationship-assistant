import type {DirectoryPerson} from "./network-directory";

/** Public city reference points only, separated from contact records. */
export type DirectoryMapCity={id:number;latitude:number;longitude:number};
export type MapCityGroup={id:number;label:string;x:number;y:number;people:DirectoryPerson[]};
export type MapViewport={x:number;y:number;width:number};
export type MapCluster={key:string;x:number;y:number;cities:MapCityGroup[];count:number};
export const MAP_WIDTH=1000,MAP_HEIGHT=500;
const MIN_WIDTH=4;
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
export function mapPoint(city:DirectoryMapCity){
  if(!Number.isFinite(city.latitude)||!Number.isFinite(city.longitude)||Math.abs(city.latitude)>90||Math.abs(city.longitude)>180)return null;
  return {x:city.longitude+180,y:90-city.latitude};
}
export function groupNetworkMap(people:readonly DirectoryPerson[],cityPoints:readonly DirectoryMapCity[]){
  const points=new Map(cityPoints.map(c=>[c.id,mapPoint(c)]));
  const groups=new Map<number,MapCityGroup>();
  const unmapped:DirectoryPerson[]=[];
  for(const person of people){
    const home=person.homeStatus==="recorded"?person.home:null;
    const point=home?points.get(home.id):null;
    if(!home||!point){unmapped.push(person);continue;}
    const group=groups.get(home.id);
    if(group)group.people.push(person);
    else groups.set(home.id,{id:home.id,label:home.label,...point,people:[person]});
  }
  return {cities:[...groups.values()].sort((a,b)=>a.label.localeCompare(b.label)||a.id-b.id),unmapped};
}
export function clampMapViewport(x:number,y:number,width:number):MapViewport{
  width=clamp(width,MIN_WIDTH,360);
  return {x:clamp(x,0,360-width),y:clamp(y,0,180-width/2),width};
}
export function fitNetworkMap(cities:readonly MapCityGroup[]):MapViewport{
  if(!cities.length)return {x:0,y:0,width:360};
  const xs=cities.map(c=>c.x),ys=cities.map(c=>c.y);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  const width=clamp(Math.max(12,(right-left)*1.25,(bottom-top)*2.5),MIN_WIDTH,360);
  return clampMapViewport((left+right-width)/2,(top+bottom-width/2)/2,width);
}
export function zoomNetworkMap(view:MapViewport,factor:number):MapViewport{
  const width=clamp(view.width*factor,MIN_WIDTH,360);
  return clampMapViewport(view.x+(view.width-width)/2,view.y+(view.width-width)/4,width);
}
export function panNetworkMap(view:MapViewport,dx:number,dy:number):MapViewport{
  return clampMapViewport(view.x+dx,view.y+dy,view.width);
}
export function screenMapPoint(city:Pick<MapCityGroup,"x"|"y">,view:MapViewport){
  const scale=MAP_WIDTH/view.width;
  return {x:(city.x-view.x)*scale,y:(city.y-view.y)*scale};
}
/** Cluster neighboring markers in screen space, not a claim of geographic
 * proximity. A cluster retains the exact public cities and relationship IDs. */
export function clusterNetworkMap(cities:readonly MapCityGroup[],view:MapViewport,pixelWidth=800){
  const visible=cities.map(city=>({city,...screenMapPoint(city,view)}))
    .filter(p=>p.x>=0&&p.x<=MAP_WIDTH&&p.y>=0&&p.y<=MAP_HEIGHT);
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
