"use client";

import { useState, useTransition } from "react";
import { editConversationReference } from "../correction-actions";

export default function SourceReference({personId,sourceId,url=""}:{personId:string;sourceId:string;url?:string}) {
  const [message,setMessage] = useState("");
  const [pending,start] = useTransition();
  return <div className="space-y-1 text-sm">
    {url && <a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="underline">Open supplied source link</a>}
    <details><summary>{url ? "Edit source link" : "Add a private source link"}</summary>
      <form action={form => start(async () => {
        try {
          const saved = await editConversationReference(personId,sourceId,url,form);
          setMessage(saved ? "Source link updated." : "Check the address or reopen this source if its link has changed.");
        } catch {setMessage("The change could not be confirmed. Reopen this source to check its link.");}
      })} className="space-y-2 pt-2">
        <label className="block">Private HTTPS link
          <input key={url} name="reference" type="url" defaultValue={url} disabled={pending} maxLength={1024}
            className="block w-full rounded border p-2" placeholder="https://notes.example.test/meeting/fixture" />
        </label>
        <p className="text-xs">Use a document address without credentials, query parameters or a fragment. Saving keeps the address in your private backups. Clear it to remove it from this record.</p>
        <button type="submit" className="underline" disabled={pending}>{pending ? "Saving…" : "Save source link"}</button>
        <p role="status">{message}</p>
      </form>
    </details>
  </div>;
}

