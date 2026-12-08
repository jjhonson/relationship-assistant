import "server-only";
import { request } from "node:https";
import { Readable } from "node:stream";
import { selectedLimits, selectedRequest } from "../selected-conversation";
import { personalImportSettings, selectedModel } from "../../../scripts/granola-pilot-grant.mjs";

// Bypass framework fetch caching/tracing. The caller supplies only the fixed
// structured payload. Neither a provider nor the browser can select the host.
export function privateModelPost(epoch:string,body:string,signal:AbortSignal):Promise<Response> {
  const config=personalImportSettings();
  if (config.epoch!==epoch || config.model!==selectedModel || Buffer.byteLength(body)>selectedLimits.bytes) throw Error("Selected transfer unavailable.");
  const {day,turns}=JSON.parse(JSON.parse(body).input);
  if (body!==selectedRequest(day,turns)) throw Error("Selected request does not match the approved configuration.");
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const req=request("https://api.openai.com/v1/responses",{method:"POST",signal,headers:{
      authorization:"Bearer "+config.modelKey,"content-type":"application/json","content-length":Buffer.byteLength(body)
    }},res=>{
      if (res.statusCode!==200) {res.destroy();resolve(new Response(null,{status:502}));return;}
      resolve(new Response(Readable.toWeb(res) as ReadableStream<Uint8Array>));
    });
    req.once("error",reject);
    req.end(body);
  });
}
