import "server-only";
import {headers} from "next/headers";
import {GranolaError} from "./reader";

export async function checkOrigin(fixture:boolean) {
  const h=await headers(), host=h.get("host");
  const allowed=fixture ? /^(localhost|127\.0\.0\.1):[0-9]{1,5}$/.test(host ?? "") : host==="localhost:3001";
  if (!allowed || h.get("origin")!=="http://"+host || (h.has("x-forwarded-host") && h.get("x-forwarded-host")!==host) ||
      (h.has("sec-fetch-site") && h.get("sec-fetch-site")!=="same-origin")) throw new GranolaError("Open Granola in the private loopback browser.");
}
