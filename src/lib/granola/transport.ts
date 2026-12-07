import "server-only";
import {personalPilotSettings,personalImportSettings} from "../../../scripts/granola-pilot-grant.mjs";
import { get } from "node:https";
import { Readable } from "node:stream";

// The fixed GET transport avoids Next's fetch cache and its per-URL tracing.
// The reader owns timeouts, byte limits and error sanitization. No redirects.
export const privateGranolaGet:typeof fetch = (input,init) => {
  const selected=process.env.RA_PERSONAL_GRANOLA_IMPORT==="selected-review";
  const {key}=selected ? personalImportSettings() : personalPilotSettings();
  if (new Headers(init?.headers).get("authorization")!=="Bearer "+key)
    throw Error("Personal transport unavailable in this profile.");
  const url=new URL(String(input));
  const listing=url.pathname==="/v1/notes", transcript=url.pathname.endsWith("/transcript");
  const allowed=listing ? ["page_size","created_before","cursor"] : transcript ? (selected ? ["page_size","cursor","from_time"] : ["page_size","cursor"]) : [];
  const params=[...url.searchParams.keys()];
  const validQuery=params.every(k=>allowed.includes(k)) && new Set(params).size===params.length &&
    (!(listing || transcript) || url.searchParams.get("page_size")===(listing?"5":"50"));
  if (url.origin!=="https://public-api.granola.ai" || url.username || url.password || url.hash || !validQuery ||
      !/^\/v1\/notes(?:\/not_[a-z0-9]{14}(?:\/transcript)?)?$/.test(url.pathname) ||
      init?.method!=="GET" || init.body!=null || init.redirect!=="error" || init.cache!=="no-store" || !init.signal || !init.headers) throw Error("Invalid Granola read.");
  return new Promise((resolve,reject)=>{
    const request=get(url,{headers:{authorization:new Headers(init.headers).get("Authorization") ?? ""},
      signal:init.signal ?? undefined},response=>{
      const status=response.statusCode ?? 500;
      if (status!==200) {
        response.destroy();
        resolve(new Response(null,{status:status>=200 && status<=599 ? status : 502}));
        return;
      }
      resolve(new Response(Readable.toWeb(response) as ReadableStream<Uint8Array>,{status}));
    });
    request.once("error",reject);
  });
};
