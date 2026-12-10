"use client";

import { useEffect, useId, useRef, useState } from "react";
import { confirmMapHomeCity, type MapHomeTarget } from "./map-home-city-action";

type Props = {
  target: MapHomeTarget;
  possible: { id: number; label: string } | null;
  onSubmit: () => void;
  onDone: (message?: string) => void;
};
const control = "min-h-11 rounded-lg border border-stone-300 bg-white px-3 text-sm hover:bg-stone-50 disabled:opacity-50";

export default function MapHomeCityEditor({target, possible, onSubmit, onDone}: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(possible?.label ?? "");
  const [reply, setReply] = useState<Awaited<ReturnType<typeof confirmMapHomeCity>> | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const request = useRef<{text:string; selectedId?:number; id:string} | null>(null);
  const firstChoice = useRef<HTMLButtonElement>(null);
  useEffect(() => {input.current?.focus({preventScroll:true});}, []);
  useEffect(() => {if (reply?.state === "choose") firstChoice.current?.focus({preventScroll:true});}, [reply]);

  async function submit(selectedId?: number) {
    if (!text.trim() || inFlight.current) return;
    const retryChoice = reply?.state === "error" && request.current?.text === text ? request.current.selectedId : undefined;
    const choice = selectedId ?? retryChoice ?? (text === possible?.label ? possible.id : undefined);
    if (!request.current || request.current.text !== text || request.current.selectedId !== choice) {
      request.current = {text, selectedId:choice, id:crypto.randomUUID()};
    }
    inFlight.current = true;
    setPending(true);
    onSubmit();
    try {
      const result = await confirmMapHomeCity(target, text, request.current.id, choice);
      if (result.state === "saved" || result.state === "stale") onDone(result.message);
      else setReply(result);
    } catch {
      setReply({state:"error", message:"The save could not be confirmed. Retry to check the same change."});
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return <form className="mt-2 space-y-2" aria-label={"Home city for "+target.label}
    onSubmit={event => {event.preventDefault(); void submit();}}
    onKeyDown={event => {if (event.key === "Escape" && !pending) {event.preventDefault(); onDone();}}}>
    <label htmlFor={id} className="block text-xs font-medium text-stone-700">Home city for {target.label}</label>
    <div className="flex flex-wrap gap-2">
      <input ref={input} id={id} value={text} maxLength={120} autoComplete="off" disabled={pending}
        placeholder="City, region or country" onChange={event => {setText(event.target.value); setReply(null);}}
        className="min-h-11 min-w-0 grow basis-48 rounded-lg border border-stone-400 bg-white px-3 text-base"/>
      <button type="submit" className={control} disabled={pending || !text.trim() || reply?.state === "choose"}>Save home city</button>
      <button type="button" disabled={pending} onClick={() => onDone()} className="min-h-11 px-2 text-sm underline">Cancel</button>
    </div>
    {reply && <p role="status" className="text-sm text-stone-700">{reply.message}</p>}
    {reply?.state === "choose" && <div role="group" aria-label="Matching cities" className="flex flex-wrap gap-2">
      {reply.choices.map((city,index) => <button type="button" key={city.id} ref={index===0 ? firstChoice : undefined}
        className={control} disabled={pending} onClick={() => void submit(city.id)}>{city.label}</button>)}
    </div>}
  </form>;
}
