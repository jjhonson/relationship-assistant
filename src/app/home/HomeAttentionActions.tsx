"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { respondToHomeOpportunity } from "./opportunity-actions";
import type { HomeFeedbackDecision } from "@/lib/home-opportunity-feedback";

export default function HomeAttentionActions({personId,token,kind,personLabel}: {
  personId:string; token:string; kind:"commitment"|"cadence"; personLabel:string;
}) {
  const router = useRouter();
  const [pending,start] = useTransition();
  const [message,setMessage] = useState("");
  const [complete,setComplete] = useState(false);
  const inFlight = useRef(false);
  function respond(decision: HomeFeedbackDecision) {
    if (inFlight.current || complete) return;
    inFlight.current = true;
    setMessage("");
    start(async () => {
      try {
        const result = await respondToHomeOpportunity(personId,token,decision);
        if (!result.ok) { setMessage(result.message); return; }
        setComplete(true);
        router.refresh();
      } catch {
        setMessage("The response could not be confirmed. Refresh Home before trying again.");
      } finally { inFlight.current = false; }
    });
  }
  const disabled = pending || complete;
  return (
    <div role="group" className="ra-attention-feedback" aria-label={"Respond to attention item for " + personLabel} aria-busy={pending}>
      <div className="ra-attention-buttons">
        {kind === "commitment" && <button type="button" className="ra-attention-done" disabled={disabled}
          onClick={()=>respond("done")}>Done</button>}
        <button type="button" className="ra-attention-secondary" disabled={disabled}
          onClick={()=>respond("dismiss")}>Dismiss</button>
      </div>
      {kind === "commitment" && <details className="ra-attention-more">
        <summary>More feedback</summary>
        <div className="mt-2 space-y-2">
          <button type="button" disabled={disabled} className="ra-attention-secondary"
            onClick={()=>respond("not-important")}>Not important</button>
          <p className="text-xs">Keep the memory; record that this reminder was not useful.</p>
          <button type="button" disabled={disabled} className="ra-attention-secondary"
            onClick={()=>respond("incorrect")}>Incorrect commitment</button>
          <p className="text-xs">Retire this incorrect interpretation, preserving its source history.</p>
        </div>
      </details>}
      {pending && <p role="status" className="text-xs">Saving…</p>}
      {message && <p role="alert" className="text-xs">{message}</p>}
    </div>
  );
}
