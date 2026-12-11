import { issueEvaluation, revokeEvaluation } from "./local-evaluation-grant.mjs";
try {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error();
  if (process.argv[2] === "end") {
    await revokeEvaluation();
    console.log("Local evaluation ended.");
  } else if (process.argv[2] === "issue") {
    const code = await issueEvaluation();
    console.log("One private review, valid for ten minutes. Enter this code in Moments:", code);
  } else throw Error();
} catch {
  console.error("Evaluation unavailable. Check the reviewed build, private settings and prior approval.");
  process.exitCode = 1;
}
