"use client";

import PersonAvatar from "@/app/PersonAvatar";
import Link from "next/link";
import {useDirectorySession} from "./DirectorySession";
import NetworkMap from "./NetworkMap";
import type { DirectoryMapCity } from "@/lib/network-map";
import { useEffect,useMemo,useRef,useState } from "react";
import { radiusCoverage } from "@/lib/radius-coverage";
import { searchDirectoryQuestion } from "./directory-search-actions";
import { addDirectoryCriterion,isDirectoryQuestionDraft,keywordCriterion } from "@/lib/directory-query-input";
import InterfaceIcon from "@/app/InterfaceIcon";
import { homeReasonLabels,defaultDirectoryFilters,directoryFacets,filterNetworkDirectory,radiusDistanceLabel,type DirectoryQuestionResult,type DirectoryRadiusCriterion,type DirectoryCriterion,type DirectoryFilters,type DirectoryPerson,type DirectorySort } from "@/lib/network-directory";

const selectClass="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus-visible:outline-2 focus-visible:outline-stone-500";

export default function RelationshipDirectory({ people,cityPoints,revision }: { revision:string; people: DirectoryPerson[];cityPoints:DirectoryMapCity[] }) {
  const session = useDirectorySession();
  const [restored] = useState(() => session?.read().directory?.revision === revision ? session.read().directory : undefined);
  const [view,setView]=useState<"list"|"map">(restored?.view ?? "list");
  const [filters,setFilters]=useState<DirectoryFilters>(restored?.filters ?? defaultDirectoryFilters);
  const [expanded,setExpanded]=useState(restored?.expanded ?? false);
  const [submittedCriteria,setCriteria]=useState<DirectoryCriterion[]>(restored?.criteria ?? []);
  const [lastRevision,setLastRevision] = useState(revision);
  if (lastRevision !== revision) {
    setLastRevision(revision);
    setCriteria(submittedCriteria.filter(item => item.kind !== "recorded"));
  }
  useEffect(() => {
    session?.remember({directory: {revision, filters, criteria:submittedCriteria, expanded, view}});
  }, [session, revision, filters, submittedCriteria, expanded, view]);
  const criteria = useMemo(() => submittedCriteria.map(criterion => criterion.kind === "radius"
    ? {...criterion, ...radiusCoverage(criterion,people,cityPoints)} : criterion), [submittedCriteria,people,cityPoints]);
  const [searching,setSearching]=useState(false);
  const inFlight=useRef(false);
  const searchInput=useRef<HTMLInputElement>(null);
  const firstCity=useRef<HTMLButtonElement>(null);
  const [cityChoice,setCityChoice]=useState<Extract<DirectoryQuestionResult,{state:"choose-city"}> | null>(null);
  const [notice,setNotice]=useState("");
  useEffect(() => {
    if (cityChoice && !searching) firstCity.current?.focus();
  }, [cityChoice, searching]);
  function set<K extends keyof DirectoryFilters>(key:K,value:DirectoryFilters[K]){
    setFilters(previous=>({...previous,[key]:value}));
  }
  const questionDraft=isDirectoryQuestionDraft(filters.query);
  const rows=filterNetworkDirectory(people,{...filters,query:questionDraft?"":filters.query},criteria);
  const filterKey = JSON.stringify([questionDraft ? "" : filters.query, filters.title, filters.location,
    filters.context, filters.recency, criteria.map(item => item.key)]);
  const facets=directoryFacets(people);
  const radii=criteria.filter((item):item is DirectoryRadiusCriterion=>item.kind==="radius");
  const radiusUnknownIds=new Set(radii.flatMap(item=>item.unknownIds));
  const unknownRadiusCount=radii.length?filterNetworkDirectory(people,{...filters,query:questionDraft?"":filters.query},
    criteria.filter(item=>item.kind!=="radius")).filter(person=>radiusUnknownIds.has(person.id)).length:0;
  const selections=[
    {key:"title" as const,value:filters.title,label:facets.titles.find(o=>o.value===filters.title)?.label??(filters.title==="review"?"Title needs review":"Title not recorded")},
    {key:"location" as const,value:filters.location,label:[...facets.cities,...facets.regions,...facets.countries].find(o=>o.value===filters.location)?.label??(filters.location==="possible"?"Possible city":filters.location==="review"?"Home city needs review":"Home not recorded")},
    {key:"context" as const,value:filters.context,label:facets.contexts.find(o=>o.value===filters.context)?.label??"Context not recorded"},
    {key:"recency" as const,value:filters.recency,label:filters.recency==="recent"?"Within 30 days":filters.recency==="older"?"31–90 days ago":filters.recency==="long"?"More than 90 days ago":"Contact date not recorded"},
  ].filter(item=>item.value);
  const active=selections.length+criteria.length;
  const changed=!!filters.query.trim()||active>0||filters.sort!==defaultDirectoryFilters.sort;
  function removeCriterion(key:string){
    setCriteria(previous=>previous.filter(item=>item.key!==key));
    setNotice("");
  }
  async function applySearch(selectedCityId?:number){
    const text=filters.query.trim();
    if(!text||inFlight.current)return;
    setNotice("");
    if(!isDirectoryQuestionDraft(text)){
      setCriteria(previous=>addDirectoryCriterion(previous,keywordCriterion(text)));
      set("query","");
      return;
    }
    inFlight.current=true;
    setSearching(true);
    try{
      const result=await searchDirectoryQuestion(text,selectedCityId);
      if(result.state==="choose-city"){setCityChoice(result);return;}
      setCityChoice(null);
      if(result.state==="unsupported"){setNotice(result.message);return;}
      setCriteria(previous=>addDirectoryCriterion(previous,result.criterion));
      set("query","");
      setNotice(result.note??"");
      if (selectedCityId !== undefined) searchInput.current?.focus();
    }catch{
      setNotice("Search could not be completed. Your existing criteria are unchanged.");
    }finally{
      inFlight.current=false;
      setSearching(false);
    }
  }
  return (
    <section aria-label="Saved relationships" className="space-y-3">
      <form onSubmit={event=>{event.preventDefault();void applySearch();}} className="flex items-center gap-3 rounded-xl border border-stone-300 bg-white px-4 py-3 focus-within:ring-2 focus-within:ring-stone-200">
        <InterfaceIcon name="search" className="size-5 shrink-0 text-stone-500" />
        <label htmlFor="relationship-search" className="sr-only">Search or ask about your network</label>
        <input ref={searchInput} id="relationship-search" type="search" value={filters.query} readOnly={searching}
          onChange={event=>{set("query",event.target.value);setCityChoice(null);setNotice("");}}
          placeholder="Search or ask about your network" autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-sm text-stone-900 outline-none placeholder:text-stone-500" />
        <button type="submit" aria-label="Add search criterion" aria-busy={searching} disabled={searching||!filters.query.trim()}
          className="rounded-lg bg-stone-900 px-3 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-40">
          {searching?"Searching…":<span aria-hidden="true" className="text-lg leading-none">↑</span>}
        </button>
      </form>
      {questionDraft&&!searching&&!cityChoice&&<p className="px-1 text-xs text-stone-500">Press Enter to add this question as a filter.</p>}
      {cityChoice && <fieldset className="rounded-xl border border-stone-300 bg-white p-3">
        <legend className="px-1 text-sm font-medium" aria-live="polite">{cityChoice.message}</legend>
        <div className="flex flex-wrap items-center gap-2">
          {cityChoice.options.map((option, index) => <button ref={index === 0 ? firstCity : undefined} key={option.id} type="button" disabled={searching}
            className="rounded-lg border border-stone-300 px-3 min-h-11 text-sm" onClick={() => void applySearch(option.id)}>
            {option.label}
          </button>)}
          <button type="button" disabled={searching} className="px-2 min-h-11 text-sm underline" onClick={() => {
            setCityChoice(null); set("query",""); setNotice("City search cancelled."); searchInput.current?.focus();
          }}>Cancel</button>
        </div>
      </fieldset>}
      {notice&&<p role="status" className="px-1 text-xs text-stone-600">{notice}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-expanded={expanded} aria-controls="network-filters" onClick={()=>setExpanded(!expanded)}
          className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">
          Filters{active?" ("+active+")":""}
        </button>
        <label className="flex items-center gap-2 text-sm text-stone-600">
          <span id="directory-sort">Sort</span>
          <select aria-labelledby="directory-sort" title="Name ordering is based on the saved display name." value={filters.sort} onChange={event=>set("sort",event.target.value as DirectorySort)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800">
            <option value="last-name">Last name (A–Z)</option>
            <option value="first-name">First name (A–Z)</option>
            <option value="recent">Most recent contact</option>
            <option value="oldest">Longest since contact</option>
          </select>
        </label>
        {changed&&<button type="button" disabled={searching} onClick={()=>{setFilters(defaultDirectoryFilters);setCriteria([]);setCityChoice(null);setNotice("");}}
          className="text-sm text-stone-600 underline-offset-4 hover:underline">Clear all</button>}
      </div>
      {active>0&&<div aria-label="Active search criteria" className="flex flex-wrap gap-2">
        {criteria.map(item=><button type="button" key={item.key} onClick={()=>removeCriterion(item.key)}
          aria-label={"Remove "+item.label} className="rounded-full border border-stone-300 bg-stone-50 px-3 py-1 text-xs text-stone-700 hover:bg-stone-100">
          {item.label} <span aria-hidden="true">×</span>
        </button>)}
        {selections.map(item=><button type="button" key={item.key} onClick={()=>{set(item.key,"");setNotice("");}}
          aria-label={"Remove "+item.label} className="rounded-full border border-stone-300 bg-stone-50 px-3 py-1 text-xs text-stone-700 hover:bg-stone-100">
          {item.label} <span aria-hidden="true">×</span>
        </button>)}
      </div>}
      <div id="network-filters" hidden={!expanded} className="rounded-xl border border-stone-200 bg-white p-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-stone-700"><span id="directory-title">Recorded job title</span>
            <select aria-labelledby="directory-title" className={selectClass} value={filters.title} onChange={event=>set("title",event.target.value)}>
              <option value="">All titles</option>
              {facets.titles.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
              <option value="review">Conflicting title evidence</option><option value="unknown">Title not recorded</option>
            </select>
          </label>
          <label className="text-sm font-medium text-stone-700"><span id="directory-location">Home location</span>
            <select aria-labelledby="directory-location" className={selectClass} value={filters.location} onChange={event=>set("location",event.target.value)}>
              <option value="">All locations</option>
              {facets.cities.length>0&&<optgroup label="Cities">{facets.cities.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>}
              {facets.regions.length>0&&<optgroup label="Regions">{facets.regions.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>}
              {facets.countries.length>0&&<optgroup label="Countries">{facets.countries.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>}
              <option value="possible">Possible city</option><option value="review">Home city needs review</option><option value="unknown">Home location not recorded</option>
            </select>
          </label>
          <label className="text-sm font-medium text-stone-700"><span id="directory-context">Relationship context</span>
            <select aria-labelledby="directory-context" className={selectClass} value={filters.context} onChange={event=>set("context",event.target.value)}>
              <option value="">All contexts</option>
              {facets.contexts.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
              <option value="unknown">Context not recorded</option>
            </select>
          </label>
          <label className="text-sm font-medium text-stone-700"><span id="directory-recency">Last recorded contact</span>
            <select aria-labelledby="directory-recency" className={selectClass} value={filters.recency} onChange={event=>set("recency",event.target.value)}>
              <option value="">Any time</option>
              <option value="recent">Within 30 days</option><option value="older">31–90 days ago</option>
              <option value="long">More than 90 days ago</option><option value="unknown">Date not recorded</option>
            </select>
          </label>
        </div>
        <p className="mt-3 text-xs text-stone-500">Filters use saved evidence, not verified current employment or residence. Suggested context is marked.</p>
      </div>
      {criteria.some(item=>item.kind==="recorded")&&<p className="px-1 text-xs text-stone-500">All criteria must match the same saved person. Latest recorded facts are not independently verified as current; historical criteria do not establish that a role and employer coincided.</p>}
      {radii.length>0&&<p className="px-1 text-xs text-stone-500">Approximate straight-line distances between recorded home city centers and the destination, not driving distances or exact addresses.
        {unknownRadiusCount>0?" "+unknownRadiusCount+" otherwise matching "+(unknownRadiusCount===1?"person has":"people have")+" no usable home city and cannot be assessed.":""}</p>}
      <div className="flex items-center justify-between gap-3">
        <p role="status" className="text-xs text-stone-500">
        {rows.length!==people.length||changed?rows.length+" of "+people.length:people.length} {people.length===1?"person":"people"}
        </p>
        <div role="group" aria-label="Relationship view" className="ml-auto inline-flex overflow-hidden rounded-lg border border-stone-300 bg-white text-sm">
          {(["list","map"] as const).map(mode=><button type="button" key={mode} aria-pressed={view===mode}
            className={"ra-focus-inset px-3 py-2 font-medium "+(view===mode?"bg-stone-800 text-white":"text-stone-600 hover:bg-stone-50")}
            onClick={()=>setView(mode)}>{mode==="list"?"List":"Map"}</button>)}
        </div>
      </div>
      {view==="map"?<NetworkMap filterKey={filterKey} people={rows} cityPoints={cityPoints} radii={radii}/>:rows.length?(
        <ul className="divide-y divide-stone-100 overflow-hidden rounded-xl border border-stone-200 bg-white">
          {rows.map(person=>{
            const detail=[person.title,person.company].filter(Boolean).join(" · ");
            const context=person.contexts.slice(0,2).map(c=>c.value+(c.suggested?" (suggested)":"")).join(" · ");
            const secondary=[person.home ? (person.homeStatus==="possible"?"Possible city · ":"")+person.home.label : person.homeStatus==="review" && person.homeReason ? homeReasonLabels[person.homeReason] : "",context].filter(Boolean).join(" · ");
            const historical=criteria.flatMap(item=>item.kind==="recorded"&&item.mode!=="latest"?
              item.matches.filter(match=>match.id===person.id).map(match=>({key:item.key,text:match.value+" · "+match.status+" · "+match.observedAt})):[]);
            const review=[person.titleNeedsReview?"Title needs review":"",person.companyNeedsReview?"Company needs review":""].filter(Boolean).join(" · ");
            return (
              <li key={person.id}>
                <Link href={"/relationships/"+encodeURIComponent(person.id)}
                  className="ra-focus-inset group flex items-center gap-3 px-4 py-3 hover:bg-stone-50">
                  <PersonAvatar id={person.id} name={person.label} />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-medium text-stone-900">{person.label}</p>
                    {detail&&<p className="break-words text-xs text-stone-600">{detail}</p>}
                    {secondary&&<p className="mt-0.5 break-words text-xs text-stone-500">{secondary}</p>}
                    {review&&<p className="mt-0.5 text-xs text-stone-600">{review}</p>}
                    {historical.map(match=><p key={match.key} className="mt-0.5 text-xs text-stone-600">{match.text}</p>)}
                    {radii.map(radius=><p key={radius.key} className="mt-0.5 text-xs text-stone-600">{radiusDistanceLabel(radius,person.id)}</p>)}
                    <p className="mt-0.5 text-xs text-stone-500 sm:hidden">{person.lastContact}</p>
                  </div>
                  <span className="hidden shrink-0 text-xs text-stone-500 sm:inline">{person.lastContact}</span>
                  <InterfaceIcon name="chevron" className="size-4 shrink-0 text-stone-400 group-hover:text-stone-700" />
                </Link>
              </li>
            );
          })}
        </ul>
      ):(
        <p className="rounded-xl border border-stone-200 bg-white p-4 text-sm text-stone-500">{people.length?"No matching relationships. Try clearing a filter.":"No relationships saved yet."}</p>
      )}
    </section>
  );
}
