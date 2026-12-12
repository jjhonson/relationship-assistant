import type { ContactField, ContactObservation, ContactValue } from "@/lib/relationship-overview";
import { homeInteractionDate } from "@/lib/home-date";
import { normalizePlace } from "@/lib/location-normalization";
import { GEO_ATTRIBUTION, type GeoMatch } from "@/lib/geonames-lookup";
import { AskHere } from "@/app/ConversationEntry";
import InterfaceIcon, { type InterfaceIconName } from "@/app/InterfaceIcon";

function sourceType(source: ContactObservation) {
  return { gmail: "Email metadata", transcript: "Conversation", manual: "Saved context", capture: "Saved note or photo" }[source.source];
}

function ValueEvidence({ value, primary, confirmed }: { value: ContactValue; primary: boolean; confirmed?: boolean }) {
  const observed = value.observations.filter((source) => source.attribution === "value");
  const earlier = value.observations.filter((source) => source.attribution === "earlier-context");
  return (
    <li className="space-y-2 border-t border-stone-200 py-3 first:border-t-0 first:pt-0 last:pb-0">
      <p className="break-words text-sm font-medium text-stone-900">{value.value}</p>
      <p className="text-xs text-stone-600">
        {confirmed ? "Confirmed by you" : primary ? "Most recently recorded" : "Also recorded"} · {homeInteractionDate(value.observedAt)}
        {value.confirmed ? " · Identity confirmed" : ""}
      </p>
      <ul className="space-y-1.5 text-xs text-stone-600">
        {observed.map((source) => (
          <li key={source.id} className="border-l-2 border-stone-200 pl-2">
            <span className="font-medium">{sourceType(source)} · {homeInteractionDate(source.observedAt)}</span>
            <span className="block">{source.label}{source.uncertain ? " · Attribution or date uncertain" : ""}</span>
            {source.homeQualifiers?.map(q => <span key={q.kind+q.value} className="block">Recorded home {q.kind} · {q.value}</span>)}
            {(source.originalValues?.length||source.originalValue) && <span className="block text-stone-500">Recorded as: {source.originalValues?.join(" · ")||source.originalValue}</span>}
          </li>
        ))}
      </ul>
      {earlier.length > 0 && (
        <details className="text-xs text-stone-500">
          <summary className="cursor-pointer">Earlier linked context ({earlier.length})</summary>
          <p className="mt-1">These sources may describe an earlier version of the fact, not this exact value.</p>
          <ul className="mt-2 space-y-1.5">
            {earlier.map((source) => <li key={source.id}>{sourceType(source)} · {homeInteractionDate(source.observedAt)} · {source.label}</li>)}
          </ul>
        </details>
      )}
    </li>
  );
}

const fieldIcons: Record<ContactField["label"], InterfaceIconName> = {
  Company: "work", Title: "work", Location: "pin", Email: "mail", Phone: "phone", LinkedIn: "link", Birthday: "cake",
};

function ContactSlot({ field, geography, expanded }: { field: ContactField; geography?: GeoMatch; expanded?: boolean }) {
  const { primary, values } = field;
  const multiple = values.length > 1;
  const conflict = !primary && multiple;
  const confirmed=!!field.userConfirmedOn;
  const place=field.label==="Location"&&primary?normalizePlace(primary.value):null;
  const matched=geography?.kind==="qualified"?geography.candidates[0]:undefined;
  const alternatives=geography?.kind==="suggested"||geography?.kind==="ambiguous"?geography.candidates:undefined;
  const incompletePlace=!matched&&!!place&&(place.resolution==="unresolved"||
    (place.resolution==="country-only"&&["United States","Canada"].includes(place.country??"")));
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-xs font-medium text-stone-500">
        <InterfaceIcon name={fieldIcons[field.label]} className="size-3.5" />{field.label === "Location" ? "Lives in" : field.label}
      </dt>
      <dd id={field.label==="Location"?"home-city":undefined} className="mt-1 min-w-0">
        {values.length ? (
          <details className="group" open={expanded || undefined}>
            <summary className="flex cursor-pointer list-none items-start gap-1.5 rounded text-sm font-medium leading-relaxed text-stone-900 outline-offset-4 hover:underline focus-visible:outline-2 [&::-webkit-details-marker]:hidden"
              title={conflict ? "Multiple values on the latest date" : multiple ? values.length + " recorded values" : "View supporting evidence"}>
              <span className="min-w-0 break-words">{matched?.display ?? primary?.value ?? (multiple ? "Multiple values" : "Evidence needs clarification")}</span>
              {multiple && <span className={"mt-0.5 flex shrink-0 items-center gap-0.5 " + (conflict ? "text-amber-700" : "text-stone-500")}>
                <InterfaceIcon name={conflict ? "alert" : "layers"} className="size-3.5" />
                <span className="sr-only">{conflict ? "Unresolved alternatives" : values.length + " recorded values"}</span>
              </span>}
              <span className="sr-only">; show {field.label.toLowerCase()} evidence</span>
            </summary>
            <div className="mt-2 rounded-lg border border-stone-200 bg-stone-50 p-3">
              {conflict && <p className="mb-3 text-xs text-stone-600">More than one value was recorded on the latest date. No single value is selected.</p>}
              {confirmed && <p className="mb-3 text-xs text-stone-600">Confirmed by you · {homeInteractionDate(field.userConfirmedOn!)}. Other observations are retained.
                {field.newerContradiction?" Newer evidence differs; confirm again if the situation has changed.":""}
              </p>}
              {multiple && primary && !confirmed && <p className="mb-3 text-xs text-stone-600">Latest recorded value shown. Earlier values may still be valid.</p>}
              {matched && <p className="mb-3 text-xs text-stone-600">City-level reference: {matched.city}{matched.district?", "+matched.district:""}, {matched.region?matched.region+", ":""}{matched.country}. This is not a verified residence or street address.</p>}
              {alternatives && <div className="mb-3 space-y-2 text-xs text-stone-600">
                <p>{geography?.kind==="suggested"?"One likely city match. Confirm if correct:":"More than one city matches. Confirm the intended place:"}</p>
                <ul className="list-disc space-y-1 pl-4">{alternatives.map(city=><li key={city.id}>{city.display}{city.district?" ("+city.district+")":""}</li>)}</ul>
                {geography?.kind==="ambiguous"&&geography.total>alternatives.length&&<p>Showing {alternatives.length} of {geography.total} matches.</p>}
                <p>Use the relationship input to confirm, for example: Home location: City, Region, Country.</p>
              </div>}
              {incompletePlace && !alternatives && <p className="mb-3 text-xs text-stone-600">State, region or country needs clarification. You can confirm it in the relationship input, for example: Home location: City, Region, Country.</p>}
              {geography?.kind==="conflict"&&<p className="mb-3 text-xs text-stone-600">The recorded home city and its qualifiers need clarification.</p>}
              {geography?.kind==="no-match"&&<p className="mb-3 text-xs text-stone-600">No exact city match in the local reference. The place may still be valid.</p>}
              {geography?.kind==="unavailable"&&<p className="mb-3 text-xs text-stone-500">Local geographic reference not available.</p>}
              {(matched||alternatives||geography?.kind==="no-match")&&<p className="mb-3 text-xs text-stone-500">Geographic reference: <a className="underline" href={GEO_ATTRIBUTION.url} target="_blank" rel="noreferrer">GeoNames</a> · <a className="underline" href={GEO_ATTRIBUTION.licenseUrl} target="_blank" rel="noreferrer">{GEO_ATTRIBUTION.license}</a>. Transformed local city dataset.</p>}
              {field.label === "Location" && <AskHere homeCity>Confirm or correct home city</AskHere>}
              <ul>{values.map((value) => <ValueEvidence key={value.value} value={value} primary={primary?.value === value.value} confirmed={confirmed&&primary?.value===value.value} />)}</ul>
              {field.label === "LinkedIn" && primary && <a href={primary.value} target="_blank" rel="noreferrer"
                className="mt-3 inline-flex items-center gap-1 text-xs font-medium underline underline-offset-2">Open profile <InterfaceIcon name="arrow" className="size-3" /></a>}
            </div>
          </details>
        ) : <p className="text-sm text-stone-400">{field.label === "Location" ? "Home not recorded" : "Not recorded"}</p>}
        {field.label === "Location" && !values.length && <AskHere homeCity>Record home city</AskHere>}
        {geography?.kind==="suggested"&&<p className="mt-1 text-xs text-stone-500">Likely: {geography.candidates[0].display} · confirm</p>}
        {geography?.kind==="ambiguous"&&<p className="mt-1 text-xs text-stone-500">Multiple places match · clarify</p>}
        {incompletePlace&&!alternatives&&<p className="mt-1 text-xs text-stone-500">Region or country needs clarification</p>}
      </dd>
    </div>
  );
}

export default function ContactCard({ fields, geography, reviewHome }: { fields: ContactField[]; geography?: GeoMatch; reviewHome?:boolean }) {
  return (
    <dl aria-label="Contact information" className="mt-5 grid items-start gap-x-7 gap-y-4 border-t border-stone-100 pt-4 sm:grid-cols-2 lg:grid-cols-3">
      {fields.map((field) => <ContactSlot key={field.label} field={field} expanded={field.label==="Location" && reviewHome} geography={field.label==="Location"?geography:undefined} />)}
    </dl>
  );
}
