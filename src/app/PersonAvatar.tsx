import type { ReactElement } from "react";

/** The photo slot is reserved for a separately authorized local image. */
export default function PersonAvatar({id,name,large=false,photo}:{id:string;name:string;large?:boolean;photo?:ReactElement}) {
  const words = name.replace(/\s*\(fictional\)$/i,"").trim().split(/\s+/).filter(Boolean);
  const initials = [words[0],words.length > 1 ? words.at(-1) : ""].map(w=>w?.[0]?.toUpperCase() ?? "").join("");
  let tone = 0;
  for (const ch of id) tone = (tone*31+ch.charCodeAt(0)) % 3;
  return <span aria-hidden="true" className={"ra-avatar ra-avatar-"+tone+(large?" ra-avatar-large":"")}>{photo ?? (initials || "?")}</span>;
}

