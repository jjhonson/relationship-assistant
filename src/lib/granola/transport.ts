import "server-only";
import {personalPilotSettings} from "../../../scripts/granola-pilot-grant.mjs";
import { get } from "node:https";
import { Readable } from "node:stream";

// The fixed GET transport avoids Next's fetch cache and its per-URL tracing.
// The reader owns timeouts, byte limits and error sanitization. No redirects.
export const privateGranolaGet:typeof fetch = (input,init) => {
  const {key}=personalPilotSettings();
  if (new Headers(init?.headers).get("authorization")!=="Bearer "+key)
    throw Error("Personal transport unavailable in this profile.");
  const url=new URL(String(input));
  if (url.origin!=="https://public-api.granola.ai" || url.username || url.password ||
      !/^\/v1\/notes(?:\/not_[a-z0-9]{14}(?:\/transcript)?)?$/.test(url.pathname) ||
      init?.method!=="GET" || !init.signal || !init.headers) throw Error("Invalid Granola read.");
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
