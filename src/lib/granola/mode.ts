export function pilotRequested(env=process.env) {
  return env.RA_PERSONAL_GRANOLA_PILOT==="read-only" || env.RA_GRANOLA_PILOT_FIXTURE==="yes";
}
export function fullFictionalPreview(env=process.env) {
  return env.NODE_ENV==="development" && env.RA_DATASET_MODE==="fictional" && env.RA_STORAGE_BACKEND==="json" &&
    env.RA_RELEASE_PREVIEW==="fictional" && !pilotRequested(env);
}
