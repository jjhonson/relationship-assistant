"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { EarlierMoment } from "@/lib/related-moment";
import { homeInteractionDate } from "@/lib/home-date";

export default function RelatedMomentNotice({earlier}:{earlier:EarlierMoment}) {
  const [dismissed,setDismissed] = useState(false);
  const onCollection = usePathname() === "/moments";
  const fragment = "#moment-"+encodeURIComponent(earlier.id);
  if (dismissed) return null;
  return <aside className="ra-tile mt-3 p-3 text-sm">
    <h3 className="font-semibold">You may have saved something similar</h3>
    <p className="mt-1 break-words">{homeInteractionDate(earlier.day)} · {earlier.preview}</p>
    <div className="mt-2 flex flex-wrap gap-4">
      {onCollection
        ? <a className="ra-inline-link underline" href={fragment}>Review earlier</a>
        : <Link className="ra-inline-link underline" href={"/moments"+fragment}>Review earlier</Link>}
      <button type="button" className="ra-inline-link underline" onClick={()=>setDismissed(true)}>Keep separate</button>
    </div>
  </aside>;
}
