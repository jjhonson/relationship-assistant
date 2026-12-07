import {issuePilotGrant,personalPilotSettings} from "./granola-pilot-grant.mjs";
try {
  if (process.argv.length!==3 || process.argv[2]!=="--one-meeting") throw Error();
  await issuePilotGrant(personalPilotSettings().epoch);
  console.log("One private browsing session and one selected meeting authorized. Start within ten minutes.");
} catch {
  console.error("Approval was not issued. Verify private configuration, file permissions and any outstanding approval.");
  process.exitCode=1;
}
