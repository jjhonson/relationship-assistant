import "server-only";
import { requirePrivateAlphaRuntime } from "../private-alpha-runtime";
import { requirePersonalDatasetProfile } from "../../../scripts/dataset-profile.mjs";
import { safeContactEmail } from "../contact-assertions";
import { digest } from "./meeting";
import { GranolaError, GranolaReader } from "./reader";
import { privateGranolaGet } from "./transport";
import { fixtureOwner, fixtureTransport } from "./fixture";

// Removing this release gate requires reviewed source removal, retention terms,
// owner approval and a separate pilot. Configuration alone cannot unlock it.
const personalReleaseApproved:boolean = false;
export function granolaConnection(env=process.env) {
  requirePrivateAlphaRuntime(env);
  const zone=env.RELATIONSHIP_USER_TIME_ZONE ?? "America/Denver";
  if (env.NODE_ENV==="development" && env.RA_DATASET_MODE==="fictional" && env.RA_STORAGE_BACKEND==="json" &&
      env.RA_RELEASE_PREVIEW==="fictional") {
    const scope=digest(["fictional",fixtureOwner,"release-preview"]);
    return {scope,epoch:scope,zone,fictional:true,reader:new GranolaReader(fixtureOwner,"fixture",fixtureTransport)};
  }
  if (!personalReleaseApproved || env.NODE_ENV!=="production" || env.VITEST || env.RA_DATASET_MODE!=="personal" ||
      env.RA_PERSONAL_GRANOLA_ENABLED!=="yes") throw new GranolaError("Personal Granola access is disabled pending workspace policy and pilot approval.");
  const profile=requirePersonalDatasetProfile(env);
  const owner=env.RA_PERSONAL_GRANOLA_OWNER?.trim().toLowerCase() ?? "";
  const binding=env.RA_PERSONAL_GRANOLA_CONNECTION_ID ?? "", key=env.RA_PERSONAL_GRANOLA_KEY ?? "";
  if (!safeContactEmail(owner) || !/^[a-zA-Z0-9_-]{8,80}$/.test(binding) || !key || /\s/.test(key))
    throw new GranolaError("Granola requires the dedicated private account configuration.");
  const scope=digest(["personal",profile.base,profile.ownerId,owner,binding]);
  return {scope,epoch:digest([scope,key,zone,env.RA_PERSONAL_GRANOLA_MODEL_APPROVED,env.OPENAI_RELATIONSHIP_MODEL]),zone,fictional:false,
    reader:new GranolaReader(owner,key,privateGranolaGet)};
}
