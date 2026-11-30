"use client";

import Link from "next/link";
import { useState } from "react";
import InterfaceIcon from "@/app/InterfaceIcon";
import { defaultDirectoryFilters,directoryFacets,filterNetworkDirectory,type DirectoryFilters,type DirectoryPerson,type DirectorySort } from "@/lib/network-directory";

const selectClass="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 focus-visible:outline-2 focus-visible:outline-stone-500";

export default function RelationshipDirectory({ people }: { people: DirectoryPerson[] }) {
  const [filters,setFilters]=useState<DirectoryFilters>(defaultDirectoryFilters);
  const [expanded,setExpanded]=useState(false);
  function set<K extends keyof DirectoryFilters>(key:K,value:DirectoryFilters[K]){
    setFilters(previous=>({...previous,[key]:value}));
  }
  const rows=filterNetworkDirectory(people,filters);
  const facets=directoryFacets(people);
  const active=[filters.title,filters.location,filters.context,filters.recency].filter(Boolean).length;
  const changed=!!filters.query.trim()||active>0||filters.sort!==defaultDirectoryFilters.sort;
  return (
    <section aria-label="Saved relationships" className="space-y-3">
      <div className="flex items-center gap-3 rounded-xl border border-stone-300 bg-white px-4 py-3 focus-within:ring-2 focus-within:ring-stone-200">
        <InterfaceIcon name="search" className="size-5 shrink-0 text-stone-500" />
        <label htmlFor="relationship-search" className="sr-only">Search relationships by name, company, title or home location</label>
        <input id="relationship-search" type="search" value={filters.query} onChange={event=>set("query",event.target.value)}
          placeholder="Search names, companies, titles or cities" autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-sm text-stone-900 outline-none placeholder:text-stone-500" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-expanded={expanded} aria-controls="network-filters" onClick={()=>setExpanded(!expanded)}
          className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">
          Filters{active?" ("+active+")":""}
        </button>
        <label className="flex items-center gap-2 text-sm text-stone-600">
          Sort
          <select title="Name ordering is based on the saved display name." value={filters.sort} onChange={event=>set("sort",event.target.value as DirectorySort)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800">
            <option value="last-name">Last name (A–Z)</option>
            <option value="first-name">First name (A–Z)</option>
            <option value="recent">Most recent contact</option>
            <option value="oldest">Longest since contact</option>
          </select>
        </label>
        {changed&&<button type="button" onClick={()=>setFilters(defaultDirectoryFilters)}
          className="ml-auto text-sm text-stone-600 underline-offset-4 hover:underline">Clear all</button>}
      </div>
      <div id="network-filters" hidden={!expanded} className="rounded-xl border border-stone-200 bg-white p-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-stone-700">Recorded job title
            <select className={selectClass} value={filters.title} onChange={event=>set("title",event.target.value)}>
              <option value="">All titles</option>
              {facets.titles.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
              <option value="review">Conflicting title evidence</option><option value="unknown">Title not recorded</option>
            </select>
          </label>
          <label className="text-sm font-medium text-stone-700">Home location
            <select className={selectClass} value={filters.location} onChange={event=>set("location",event.target.value)}>
              <option value="">All locations</option>
              {facets.cities.length>0&&<optgroup label="Cities">{facets.cities.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>}
              {facets.regions.length>0&&<optgroup label="Regions">{facets.regions.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>}
              {facets.countries.length>0&&<optgroup label="Countries">{facets.countries.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>}
              <option value="review">Home city needs review</option><option value="unknown">Home location not recorded</option>
            </select>
          </label>
          <label className="text-sm font-medium text-stone-700">Relationship context
            <select className={selectClass} value={filters.context} onChange={event=>set("context",event.target.value)}>
              <option value="">All contexts</option>
              {facets.contexts.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
              <option value="unknown">Context not recorded</option>
            </select>
          </label>
          <label className="text-sm font-medium text-stone-700">Last recorded contact
            <select className={selectClass} value={filters.recency} onChange={event=>set("recency",event.target.value)}>
              <option value="">Any time</option>
              <option value="recent">Within 30 days</option><option value="older">31–90 days ago</option>
              <option value="long">More than 90 days ago</option><option value="unknown">Date not recorded</option>
            </select>
          </label>
        </div>
        <p className="mt-3 text-xs text-stone-500">Filters use saved evidence, not verified current employment or residence. Suggested context is marked.</p>
      </div>
      <p role="status" className="text-xs text-stone-500">
        {rows.length!==people.length||changed?rows.length+" of "+people.length:people.length} {people.length===1?"person":"people"}
      </p>
      {rows.length?(
        <ul className="divide-y divide-stone-100 overflow-hidden rounded-xl border border-stone-200 bg-white">
          {rows.map(person=>{
            const initials=person.label.replace(/\s*\(fictional\)$/i,"").split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0].toUpperCase()).join("");
            const detail=[person.title,person.company].filter(Boolean).join(" · ");
            const context=person.contexts.slice(0,2).map(c=>c.value+(c.suggested?" (suggested)":"")).join(" · ");
            const secondary=[person.home?person.home.label:person.homeStatus==="review"?"Home city needs review":"",context].filter(Boolean).join(" · ");
            const review=[person.titleNeedsReview?"Title needs review":"",person.companyNeedsReview?"Company needs review":""].filter(Boolean).join(" · ");
            return (
              <li key={person.id}>
                <Link href={"/relationships/"+encodeURIComponent(person.id)}
                  className="group flex items-center gap-3 px-4 py-3 hover:bg-stone-50 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-stone-500">
                  <div aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-stone-100 text-sm font-medium text-stone-600">{initials||"?"}</div>
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-medium text-stone-900">{person.label}</p>
                    {detail&&<p className="break-words text-xs text-stone-600">{detail}</p>}
                    {secondary&&<p className="mt-0.5 break-words text-xs text-stone-500">{secondary}</p>}
                    {review&&<p className="mt-0.5 text-xs text-stone-600">{review}</p>}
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
