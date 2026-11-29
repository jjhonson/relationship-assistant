import { spawnSync } from "node:child_process";

// The normal personal launcher already runs npm build on reviewed code.
// Install the public reference once, independently of the personal dataset.
// Tests remain offline. CI performs its public reference check separately.
if (!process.env.CI && process.env.RA_SKIP_GEOGRAPHY_INSTALL !== "yes") {
  const result=spawnSync("python3",["-B","scripts/geonames_install.py","--if-missing"],{
    stdio:"inherit",timeout:180000,
  });
  if(result.error||result.status!==0)console.warn("Local geography reference unavailable. Relationship Agent can still build; place matching will be unavailable until the reference is installed.");
}
