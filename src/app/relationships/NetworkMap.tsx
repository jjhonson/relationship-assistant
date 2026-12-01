"use client";

import Link from "next/link";
import {useEffect,useRef,useState,type KeyboardEvent,type PointerEvent} from "react";
import {radiusDistanceLabel,type DirectoryPerson,type DirectoryRadiusCriterion} from "@/lib/network-directory";
import {networkBasemap} from "@/lib/network-map-basemap";
import {clusterNetworkMap,fitNetworkMap,groupNetworkMap,panNetworkMap,zoomNetworkMap,MAP_WIDTH,MAP_HEIGHT,
  type DirectoryMapCity,type MapViewport} from "@/lib/network-map";

const control="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 shadow-sm hover:bg-stone-50 disabled:opacity-40";
function PersonLinks({people,showCity=false,radii=[]}:{people:DirectoryPerson[];showCity?:boolean;radii?:DirectoryRadiusCriterion[]}){
  return <ul className="divide-y divide-stone-100">{people.map(person=><li key={person.id} className="py-2">
    <Link className="text-sm font-medium text-stone-900 underline-offset-4 hover:underline"
      href={"/relationships/"+encodeURIComponent(person.id)}>{person.label}</Link>
    <p className="text-xs text-stone-500">{[person.title,person.company,showCity?person.home?.label:"",person.lastContact].filter(Boolean).join(" · ")}</p>
    {radii.map(radius=><p key={radius.key} className="text-xs text-stone-500">{radiusDistanceLabel(radius,person.id)}</p>)}
    {(person.titleNeedsReview||person.companyNeedsReview)&&<p className="text-xs text-stone-500">Professional details need review</p>}
  </li>)}</ul>;
}

export default function NetworkMap({people,cityPoints,radii=[]}:{people:DirectoryPerson[];cityPoints:DirectoryMapCity[];radii?:DirectoryRadiusCriterion[]}){
  const {cities,unmapped}=groupNetworkMap(people,cityPoints);
  const signature=cities.map(c=>c.id).join(":");
  const [manual,setManual]=useState<{signature:string;view:MapViewport}|null>(null);
  const [selected,setSelected]=useState<number[]>([]);
  const [pixelWidth,setPixelWidth]=useState(800);
  const surface=useRef<HTMLDivElement>(null);
  const drag=useRef<{x:number;y:number;view:MapViewport}|null>(null);
  const fit=fitNetworkMap(cities);
  const view=manual?.signature===signature?manual.view:fit;
  const {clusters,offscreen}=clusterNetworkMap(cities,view,pixelWidth);
  const plotted=people.length-unmapped.length;
  const chosen=cities.filter(c=>selected.includes(c.id));
  const chosenIds=new Set(chosen.flatMap(c=>c.people.map(p=>p.id)));
  const chosenPeople=people.filter(p=>chosenIds.has(p.id));
  const setView=(next:MapViewport)=>setManual({signature,view:next});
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
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <p className="text-sm font-medium text-stone-800">{plotted} of {people.length} {people.length===1?"person":"people"} mapped{cities.length>0?" · "+cities.length+(cities.length===1?" city":" cities"):""}</p>
      <p className="text-xs text-stone-500">Recorded home cities only</p>
    </div>
    <div ref={surface} tabIndex={0} onKeyDown={keyboard} aria-label="Map viewport. Drag to pan, or use arrow keys and plus or minus to zoom."
      className="relative aspect-[2/1] overflow-hidden rounded-xl border border-stone-200 bg-stone-100 outline-none focus-visible:ring-2 focus-visible:ring-stone-500">
      <svg className="absolute inset-0 h-full w-full cursor-grab touch-none active:cursor-grabbing" viewBox={"0 0 "+MAP_WIDTH+" "+MAP_HEIGHT}
        aria-hidden="true" onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
        <g transform={"scale("+(MAP_WIDTH/view.width)+") translate("+(-view.x)+" "+(-view.y)+")"}>
          <path d={networkBasemap.land} fill="#e2e0da" fillRule="evenodd" stroke="#b6b3ab" strokeWidth="0.7" vectorEffect="non-scaling-stroke"/>
          <path d={networkBasemap.lakes} fill="#f5f5f4" fillRule="evenodd"/>
          <path d={networkBasemap.countries} fill="none" stroke="#b8b5ad" strokeWidth="0.65" vectorEffect="non-scaling-stroke"/>
          <path d={networkBasemap.regions} fill="none" stroke="#c8c5bf" strokeWidth="0.55" vectorEffect="non-scaling-stroke"/>
        </g>
      </svg>
      {clusters.map(cluster=>{
        const ids=cluster.cities.map(c=>c.id);
        const active=ids.length===chosen.length&&ids.every(id=>chosen.some(c=>c.id===id));
        const location=cluster.cities.length===1?cluster.cities[0].label:cluster.cities.length+" cities";
        const label=cluster.count+" "+(cluster.count===1?"person":"people")+" · "+location;
        return <button type="button" key={cluster.key} aria-label={label} aria-pressed={active} title={label}
          onClick={()=>setSelected(ids)}
          style={{left:Math.max(2,Math.min(98,100*cluster.x/MAP_WIDTH))+"%",top:Math.max(4,Math.min(96,100*cluster.y/MAP_HEIGHT))+"%"}}
          className={"absolute flex h-9 min-w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white px-1.5 text-xs font-semibold text-white shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-800 "+(active?"bg-stone-950 ring-2 ring-stone-600":"bg-stone-700 hover:bg-stone-950")}>
          {cluster.count}
        </button>;
      })}
      <div className="absolute right-2 top-2 flex gap-1" aria-label="Map controls">
        <button type="button" className={control} onClick={()=>setView(zoomNetworkMap(view,0.5))} disabled={view.width<=4} aria-label="Zoom in">+</button>
        <button type="button" className={control} onClick={()=>setView(zoomNetworkMap(view,2))} disabled={view.width>=360} aria-label="Zoom out">−</button>
        <button type="button" className={control} onClick={()=>setManual(null)}>Fit people</button>
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
      <span>City reference points, not addresses. Drag to explore; choose a marker to see people.</span>
      {offscreen>0&&<button type="button" className="underline underline-offset-2" onClick={()=>setManual(null)}>{offscreen} outside view · Fit people</button>}
    </div>
    {cities.length>0&&<div className="rounded-xl border border-stone-200 bg-white p-3">
      <label className="flex flex-wrap items-center gap-2 text-sm font-medium text-stone-700">Explore a city
        <select className="min-w-0 flex-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-sm"
          value={chosen.length===1?String(chosen[0].id):""} onChange={event=>{
            const city=cities.find(c=>String(c.id)===event.target.value);
            setSelected(city?[city.id]:[]);
            if(city)setView(fitNetworkMap([city]));
          }}>
          <option value="">Choose a city</option>
          {cities.map(city=><option key={city.id} value={city.id}>{city.label} ({city.people.length})</option>)}
        </select>
      </label>
      {chosen.length>0?<div className="mt-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-stone-900">{chosen.length===1?chosen[0].label:chosen.length+" selected cities"} · {chosenPeople.length} {chosenPeople.length===1?"person":"people"}</h2>
          <button type="button" className="text-xs text-stone-500 underline underline-offset-2" onClick={()=>setSelected([])}>Clear selection</button>
        </div>
        <PersonLinks people={chosenPeople} showCity={chosen.length>1} radii={radii}/>
      </div>:<p className="mt-2 text-xs text-stone-500">Select a marker or city to see the matching relationships.</p>}
    </div>}
    {!cities.length&&<p className="rounded-xl border border-stone-200 bg-white p-3 text-sm text-stone-600">{people.length?"None of these relationships has a uniquely resolved home city yet.":"No matching relationships."}</p>}
    {unmapped.length>0&&<details className="rounded-xl border border-stone-200 bg-white p-3">
      <summary className="cursor-pointer text-sm font-medium text-stone-700">Not on the map ({unmapped.length})</summary>
      <div className="mt-2 space-y-2">{(["review","unknown","recorded"] as const).map(status=>{
        const group=unmapped.filter(p=>p.homeStatus===status);
        return group.length>0?<div key={status}>
          <h3 className="text-xs font-medium text-stone-500">{status==="review"?"Home city needs review":status==="unknown"?"Home location not recorded":"City reference unavailable"}</h3>
          <PersonLinks people={group}/>
        </div>:null;
      })}</div>
    </details>}
    <p className="text-xs text-stone-500">Made with Natural Earth (1:110m overview). City reference: GeoNames, CC BY 4.0. Recorded locations may have changed. Not a navigation map.</p>
  </section>;
}
