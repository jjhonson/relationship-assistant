import "server-only";
import {requirePrivateAlphaRuntime} from "../private-alpha-runtime";
import {fullFictionalPreview} from "./mode";
import {digest} from "./meeting";
import {GranolaError,GranolaReader} from "./reader";
import {fixtureOwner,fixtureTransport} from "./fixture";

// Full import and historical passage reads exist only on the isolated fictional transport.
export function granolaConnection(env=process.env) {
  requirePrivateAlphaRuntime(env);
  if (!fullFictionalPreview(env)) throw new GranolaError("Granola interpretation, save and historical passage access are disabled in this profile.");
  const scope=digest(["fictional",fixtureOwner,"release-preview"]);
  return {scope,epoch:scope,zone:env.RELATIONSHIP_USER_TIME_ZONE ?? "America/Denver",fictional:true,reader:new GranolaReader(fixtureOwner,"fixture",fixtureTransport)};
}
