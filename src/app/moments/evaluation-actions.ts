"use server";

import { cookies, headers } from "next/headers";
import { decideEvaluation, openEvaluation } from "@/lib/local-evaluation-session";

const cookie = "ra_local_plan_review";
async function requireLoopback() {
  const h = await headers();
  if (h.get("host") !== "localhost:3001" || h.get("origin") !== "http://localhost:3001" ||
      (h.has("x-forwarded-host") && h.get("x-forwarded-host") !== "localhost:3001") ||
      (h.has("sec-fetch-site") && h.get("sec-fetch-site") !== "same-origin")) throw Error();
}
export async function reviewSelectedEvidence(momentId:string, form:FormData) {
  try {
    await requireLoopback();
    const links = form.getAll("evidence").map(String).filter(Boolean);
    const {session,offer} = await openEvaluation(String(form.get("code")),momentId,String(form.get("day")),links);
    (await cookies()).set(cookie,session,{httpOnly:true,secure:true,sameSite:"strict",path:"/moments",maxAge:600});
    return offer;
  } catch { return null; }
}
export async function finishSelectedEvaluation(handle:string, approved:boolean) {
  try {
    await requireLoopback();
    const jar = await cookies();
    const item = await decideEvaluation(jar.get(cookie)?.value,handle,approved);
    jar.set(cookie,"",{httpOnly:true,secure:true,sameSite:"strict",path:"/moments",maxAge:0});
    return {ok:true as const,item};
  } catch { return {ok:false as const}; }
}
