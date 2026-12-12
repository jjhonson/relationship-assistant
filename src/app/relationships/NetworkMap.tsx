"use client";

import {useDirectorySession} from "./DirectorySession";
import Link from "next/link";
import MapHomeCityEditor from "./MapHomeCityEditor";
import {useEffect,useRef,useState,type KeyboardEvent,type PointerEvent,type ReactNode} from "react";
import {homeReasonLabels,radiusDistanceLabel,type DirectoryPerson,type DirectoryRadiusCriterion} from "@/lib/network-directory";
import {networkBasemap} from "@/lib/network-map-basemap";
import {clusterNetworkMap,fitNetworkMap,groupNetworkMap,panNetworkMap,zoomNetworkMap,MAP_WIDTH,maxMapWidth,
  type DirectoryMapCity,type MapViewport} from "@/lib/network-map";

const control="min-h-11 min-w-11 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 shadow-sm hover:bg-stone-50 disabled:opacity-40";
function PersonLinks({people,showCity=false,radii=[],homeAction}:{people:DirectoryPerson[];showCity?:boolean;radii?:DirectoryRadiusCriterion[];homeAction:(person:DirectoryPerson)=>ReactNode}){
  return <ul className="divide-y divide-stone-100">{people.map(person=><li key={person.id} className="py-2">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
    <Link className="text-sm font-medium text-stone-900 underline-offset-4 hover:underline"
      href={"/relationships/"+encodeURIComponent(person.id)+(person.homeStatus==="recorded"?"":"?review=home#home-city")}>{person.label}</Link>
    {homeAction(person)}
    </div>
    <p className="text-xs text-stone-500">{[person.title,person.company,showCity?person.home?.label:"",person.homeStatus==="possible"?"Possible city":"",person.lastContact].filter(Boolean).join(" · ")}</p>
    {radii.map(radius=><p key={radius.key} className="text-xs text-stone-500">{radiusDistanceLabel(radius,person.id)}</p>)}
    {(person.titleNeedsReview||person.companyNeedsReview)&&<p className="text-xs text-stone-500">Professional details need review</p>}
  </li>)}</ul>;
}

export default function NetworkMap({people,cityPoints,radii=[],filterKey}:{people:DirectoryPerson[];cityPoints:DirectoryMapCity[];radii?:DirectoryRadiusCriterion[];filterKey:string}){
  const {cities,unmapped}=groupNetworkMap(people,cityPoints);
  const [editing, setEditing] = useState<DirectoryPerson | null>(null);
  const [notice, setNotice] = useState("");
  const receipt = useRef<HTMLParagraphElement>(null);
  const session = useDirectorySession();
  const [restored] = useState(() => session?.read().map?.filterKey === filterKey ? session.read().map : undefined);
  const [manual,setManual]=useState<{filterKey:string;view:MapViewport}|null>(restored?.manual ?? null);
  const [selected,setSelected]=useState<number[]>(restored?.selected ?? []);
  useEffect(() => {
    session?.remember({map: {filterKey,manual,selected}});
  }, [session,filterKey,manual,selected]);
  const [pixelWidth,setPixelWidth]=useState(800);
  const surface=useRef<HTMLDivElement>(null);
  const drag=useRef<{x:number;y:number;view:MapViewport}|null>(null);
  const aspect = pixelWidth < 550 ? 1.15 : 1.85;
  const mapHeight = MAP_WIDTH / aspect;
  const fit=fitNetworkMap(cities, aspect);
  const view=manual?.filterKey===filterKey && manual.view.aspect===aspect?manual.view:fit;
  const {clusters,offscreen}=clusterNetworkMap(cities,view,pixelWidth);
  const possible = cities.reduce((count,city) => count + city.people.filter(person => person.homeStatus === "possible").length, 0);
  const recorded = people.length - unmapped.length - possible;
  const unknown = unmapped.filter(person => person.homeReason === "unknown").length;
  const worldStart = view.x + view.width/2 - 180;
  const firstWorld = Math.floor(worldStart/360)*360;
  const chosen=cities.filter(c=>selected.includes(c.id));
  const chosenIds=new Set(chosen.flatMap(c=>c.people.map(p=>p.id)));
  const chosenPeople=people.filter(p=>chosenIds.has(p.id));
  const setView=(next:MapViewport)=>setManual({filterKey,view:next});
  useEffect(()=>{
    const node=surface.current;
    if(!node)return;
    const observer=new ResizeObserver(entries=>{
      const width=entries[0]?.contentRect.width;
      if(width>0)setPixelWidth(width);
    });
    observer.observe(node);
    return ()=>observer.disconnect();
  },[]);
  function homeAction(person: DirectoryPerson) {
    if (!person.homeEditVersion) return null;
    if (editing?.id === person.id && editing.homeEditVersion) {
      return <div className="w-full"><MapHomeCityEditor
        target={{id:editing.id,label:editing.label,version:editing.homeEditVersion}}
        possible={editing.homeStatus==="possible" ? editing.home : null}
        onSubmit={() => setView(view)}
        onDone={message => {
          setEditing(current => current?.id === person.id ? null : current);
          if (message) setNotice(message);
          requestAnimationFrame(() => {
            const focus = message ? receipt.current : document.getElementById("edit-home-"+person.id);
            focus?.focus({preventScroll:true});
          });
        }}/></div>;
    }
    const action = person.homeStatus === "possible" ? "Confirm city" : "Add home city";
    return <button type="button" id={"edit-home-"+person.id} aria-label={action+" for "+person.label}
      className="min-h-11 text-xs font-medium text-stone-700 underline underline-offset-2"
      onClick={() => {setNotice(""); setEditing(person);}}>{action}</button>;
  }
  function begin(event:PointerEvent<SVGSVGElement>){
    if(event.button!==0)return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current={x:event.clientX,y:event.clientY,view};
  }
  function move(event:PointerEvent<SVGSVGElement>){
    const start=drag.current;
    if(!start)return;
    const width=event.currentTarget.getBoundingClientRect().width;
    if(width<=0)return;
    setView(panNetworkMap(start.view,(start.x-event.clientX)*start.view.width/width,(start.y-event.clientY)*start.view.width/width));
  }
  function end(){drag.current=null;}
  function keyboard(event:KeyboardEvent<HTMLDivElement>){
    if(event.target!==event.currentTarget)return;
    const step=view.width/8;
    const moves:Record<string,[number,number]>={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]};
    if(moves[event.key]){event.preventDefault();setView(panNetworkMap(view,...moves[event.key]));}
    else if(event.key==="+"||event.key==="="){event.preventDefault();setView(zoomNetworkMap(view,0.5));}
    else if(event.key==="-"){event.preventDefault();setView(zoomNetworkMap(view,2));}
  }
  return <section aria-label="Network map" className="space-y-3">
    <div className="ra-map-header">
      <div>
        <h2>Home cities</h2>
        <p>{recorded+possible} of {people.length} mapped · {cities.length} {cities.length === 1 ? "city" : "cities"}</p>
      </div>
      <div className="ra-map-legend" aria-label="Location coverage">
        <span><i aria-hidden="true" />{recorded} recorded</span>
        <span><i aria-hidden="true" className="possible" />{possible} possible</span>
        <span>{unmapped.length} unmapped</span>
      </div>
    </div>
    <div ref={surface} tabIndex={0} onKeyDown={keyboard} role="group" aria-label="Map viewport. Drag to pan, or use arrow keys and plus or minus to zoom."
      style={{aspectRatio:aspect}} className="ra-map-surface relative overflow-hidden rounded-xl focus-visible:outline-2">
      <svg className="absolute inset-0 h-full w-full cursor-grab touch-none active:cursor-grabbing" viewBox={"0 0 "+MAP_WIDTH+" "+mapHeight}
        aria-hidden="true" onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
        <defs>
          <g id="people-basemap">
            <path d={networkBasemap.land} fill="var(--map-land)" fillRule="evenodd" stroke="var(--map-coast)" strokeWidth="0.85" vectorEffect="non-scaling-stroke"/>
            <path d={networkBasemap.lakes} fill="var(--map-water)" fillRule="evenodd"/>
            <path d={networkBasemap.countries} fill="none" stroke="var(--map-border)" strokeWidth="0.85" vectorEffect="non-scaling-stroke"/>
            <path d={networkBasemap.regions} fill="none" stroke="var(--map-border)" strokeWidth="0.6" strokeDasharray="3 2" vectorEffect="non-scaling-stroke"/>
          </g>
          <clipPath id="people-world"><rect x={worldStart} y={0} width={360} height={360}/></clipPath>
        </defs>
        <g transform={"scale("+(MAP_WIDTH/view.width)+") translate("+(-view.x)+" "+(-view.y)+")"}>
          <g clipPath="url(#people-world)">
            <use href="#people-basemap" x={firstWorld}/>
            <use href="#people-basemap" x={firstWorld+360}/>
          </g>
        </g>
      </svg>
      {clusters.map(cluster=>{
        const ids=cluster.cities.map(c=>c.id);
        const active=ids.length===chosen.length&&ids.every(id=>chosen.some(c=>c.id===id));
        const location=cluster.cities.length===1?cluster.cities[0].label:cluster.cities.length+" cities";
        const possibleCount = cluster.cities.reduce((n, city) => n+city.people.filter(p=>p.homeStatus==="possible").length,0);
        const markerKind = !possibleCount ? "recorded" : possibleCount === cluster.count ? "possible" : "mixed";
        const label=cluster.count+" "+(cluster.count===1?"person":"people")+" · "+location+" · "+(cluster.count-possibleCount)+" recorded, "+possibleCount+" possible";
        return <button type="button" key={cluster.key} aria-label={label} aria-pressed={active} title={label}
          onClick={()=>setSelected(ids)}
          style={{left:(100*cluster.x/MAP_WIDTH)+"%",top:(100*cluster.y/mapHeight)+"%"}}
          className={"ra-city-marker "+markerKind}>
          {cluster.count}
        </button>;
      })}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs text-stone-600">City centers · Select a marker to see people.</p>
      <div className="flex gap-1" role="group" aria-label="Map controls">
        <button type="button" className={control} onClick={()=>setView(zoomNetworkMap(view,0.5))} disabled={view.width<=4} aria-label="Zoom in">+</button>
        <button type="button" className={control} onClick={()=>setView(zoomNetworkMap(view,2))} disabled={view.width>=maxMapWidth(aspect)} aria-label="Zoom out">−</button>
        <button type="button" className={control} onClick={()=>setManual(null)}>Fit people{offscreen>0?" ("+offscreen+" outside view)":""}</button>
      </div>
    </div>
    {notice && <p ref={receipt} tabIndex={-1} role="status" className="text-sm text-stone-700">{notice}</p>}
    {cities.length>0&&<div className="rounded-xl border border-stone-200 bg-white p-3">
      <label className="flex flex-wrap items-center gap-2 text-sm font-medium text-stone-700"><span id="map-city-choice">Explore a city</span>
        <select aria-labelledby="map-city-choice" className="min-w-0 flex-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-sm"
          value={chosen.length===1?String(chosen[0].id):""} onChange={event=>{
            const city=cities.find(c=>String(c.id)===event.target.value);
            setSelected(city?[city.id]:[]);
            if(city)setView(fitNetworkMap([city],aspect));
          }}>
          <option value="">Choose a city</option>
          {cities.map(city=><option key={city.id} value={city.id}>{city.label} ({city.people.length}{city.people.some(p=>p.homeStatus==="possible")?" · includes possible":""})</option>)}
        </select>
      </label>
      {chosen.length>0?<div className="mt-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-stone-900">{chosen.length===1?chosen[0].label:chosen.length+" selected cities"} · {chosenPeople.length} {chosenPeople.length===1?"person":"people"}</h2>
          <button type="button" className="text-xs text-stone-500 underline underline-offset-2" onClick={()=>setSelected([])}>Clear selection</button>
        </div>
        <PersonLinks homeAction={homeAction} people={chosenPeople} showCity={chosen.length>1} radii={radii}/>
      </div>:<p className="mt-2 text-xs text-stone-500">Select a marker or city to see the matching relationships.</p>}
    </div>}
    {!cities.length&&<p className="rounded-xl border border-stone-200 bg-white p-3 text-sm text-stone-600">{people.length?"None of these relationships has a uniquely resolved home city yet.":"No matching relationships."}</p>}
    {unmapped.length>0&&<details className="ra-map-coverage">
      <summary>Not on the map ({unmapped.length}) <span>{unmapped.length-unknown} to clarify · {unknown} without a home location</span></summary>
      {Object.entries(homeReasonLabels).map(([reason,label])=>{
        const group=unmapped.filter(p=>(p.homeStatus==="possible" || p.homeStatus==="recorded" ? "unavailable" : p.homeReason)===reason);
        return group.length>0?<div key={reason} className="mt-3">
          <h3 className="text-sm font-semibold">{label} ({group.length})</h3><PersonLinks homeAction={homeAction} people={group}/>
        </div>:null;
      })}
    </details>}
    <p className="text-xs text-stone-600">Natural Earth · GeoNames (CC BY 4.0). A possible city has one local match and needs a region or country.</p>
  </section>;
}
