import {endSession} from "@/lib/granola/session";
import {pilotSession} from "@/lib/granola/pilot-session";

// Only a matching private loopback origin, cookie and session challenge can cancel.
// This endpoint never lists, reads provider content or touches relationship storage.
export async function POST(request:Request) {
  const picker=request.headers.get("x-granola-import-close");
  if (picker?.length===36) {
    try {
      if (await endSession(picker,request.headers.get("x-granola-leave")==="yes")) return new Response(null,{status:204,headers:{"Cache-Control":"private, no-store"}});
    } catch { /* Invalid origin or disabled connection. */ }
  }
  const challenge=request.headers.get("x-granola-pilot-close");
  if (challenge?.length===36) {
    try {
      const session=await pilotSession(challenge);
      session.close();
      return new Response(null,{status:204,headers:{"Cache-Control":"private, no-store"}});
    } catch { /* Unknown, expired or out-of-scope session. */ }
  }
  return new Response(null,{status:404,headers:{"Cache-Control":"private, no-store"}});
}
