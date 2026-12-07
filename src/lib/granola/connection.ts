import "server-only";
import {requirePrivateAlphaRuntime} from "../private-alpha-runtime";
import {fullFictionalPreview} from "./mode";
import {digest} from "./meeting";
import {GranolaError,GranolaReader} from "./reader";
import {fixtureOwner,fixtureTransport} from "./fixture";
import {personalImportSettings} from "../../../scripts/granola-pilot-grant.mjs";
import {privateGranolaGet} from "./transport";
import {safeContactEmail} from "../contact-assertions";

export function granolaConnection(env=process.env) {
  requirePrivateAlphaRuntime(env);
  if (env.RA_PERSONAL_GRANOLA_IMPORT) {
    const {scope,epoch,zone,owner,key,aliases}=personalImportSettings(env);
    if (![owner,...aliases].every(safeContactEmail)) throw new GranolaError("Check the configured owner and aliases.");
    return {scope,epoch,zone,fictional:false,reader:new GranolaReader(owner,key,privateGranolaGet,undefined,undefined,undefined,aliases)};
  }
  if (!fullFictionalPreview(env)) throw new GranolaError("Granola interpretation, save and historical passage access are disabled in this profile.");
  const simulation=env.RA_GRANOLA_IMPORT_FIXTURE;
  if (simulation && simulation!=="selected-import") throw new GranolaError("Unknown fictional import mode.");
  const scope=digest([simulation ? "simulated-personal" : "fictional",fixtureOwner,"release-preview"]);
  return {scope,epoch:digest([scope,env.RELATIONSHIP_USER_TIME_ZONE,env.RA_GRANOLA_IMPORT_FIXTURE]),zone:env.RELATIONSHIP_USER_TIME_ZONE ?? "America/Denver",fictional:true,reader:new GranolaReader(fixtureOwner,"fixture",fixtureTransport)};
}
