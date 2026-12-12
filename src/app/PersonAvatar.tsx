import type { ReactElement } from "react";

/** The photo slot is reserved for a separately authorized local image. */
export default function PersonAvatar({id,large=false,photo}:{id:string;name:string;large?:boolean;photo?:ReactElement}) {
  let hash = 0;
  for (const character of id) hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;
  const tone = hash % 6;
  return <span aria-hidden="true" className={"ra-avatar ra-avatar-"+tone+(large?" ra-avatar-large":"")}>
    {photo ?? <svg viewBox="0 0 40 40" focusable="false">
      <g transform={`rotate(${(hash >>> 4) % 4 * 90} 20 20)`}>
        {hash % 2 ? <path fill="currentColor" d="M0 38 25 10v30H0z"/> : <circle cx="9" cy="32" r="17" fill="currentColor"/>}
        <circle cx="28" cy="13" r="8" fill="var(--ra-highlight)"/>
        <path fill="currentColor" opacity=".4" d="m9 1 12 9L5 20z"/>
      </g>
    </svg>}
  </span>;
}
