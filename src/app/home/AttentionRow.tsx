import Link from "next/link";
import type {ReactNode} from "react";
import InterfaceIcon from "../InterfaceIcon";

export default function AttentionRow({href, icon, title, reason}:{href:string;icon:ReactNode;title:string;reason:string}) {
  return <Link className="ra-feed-row" href={href}>
    {icon}<span><strong>{title}</strong><small>{reason}</small></span><InterfaceIcon name="chevron"/>
  </Link>;
}
