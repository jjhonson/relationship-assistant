# Fictional relationship memory acceptance

Rowan Vale and the owner first met while recording ferry interviews. Their November 15 pasted conversation mentions oral history, a conditional listening booth and a promise to send a field guide. On November 20 they discuss a change of responsibilities, a family ritual and what happened to the booth and guide. Kit Finch has little recorded history. A short meeting with Kit supplies no enduring context.

| Owner question or decision | Expected visible result | Evidence |
| --- | --- | --- |
| What matters to Rowan? | Field recording and Sunday listening sessions with their daughter. The neighbor's imagined studio and the visitor's invoice stay out of memory. | November 20 portrait and source. |
| How do we know each other? | Recording ferry interviews together. Rowan's family listening ritual belongs to Rowan. | Shared history from November 15, family context from November 20. |
| Where did we leave off? What changed? | Rowan moved from editing recordings to teaching interviewers. The December booth idea was tentative. By November 20 it was on hold pending a quiet space. | Two dated sources. The earlier state remains inspectable. |
| What did I actually promise? | Send the field guide. The owner's later direct report supports inferred fulfillment. The booth and the neighbor's quote create no obligation. | Earlier pasted promise and November 20 fulfillment evidence. |
| What could I ask? | “Where do things stand with the listening booth?” The question leaves the outcome open. | Latest discussion in preparation, linked to its source. |
| What did the agent learn about me? | A portable listening bench is the owner's project. Correct it to a listening cart in Moments. Removing the meeting withdraws its other inferred claims and preserves that explicit correction. | Moments, source-specific removal, and the remaining manual correction. |
| Which evidence wins? | The earlier Fir Bay observation stays historical. The independently confirmed Elm Bay location remains primary. Removing fulfillment evidence leaves the original promise's outcome unknown. | Dated contact assertions and the two sources. |
| Have I already captured this? | The November 15 provider copy offers a same-day skip. November 20 is new. Its exact replay opens the receipt and incurs no second interpretation. | Import picker and stored receipt. |
| What is useful about Kit's visit? | With missing attendee/date evidence, identify Kit and confirm the speakers and day. Save the encounter with no takeaways. | April 2, 2025 receipt. No inferred interest, promise or outreach. |

## What the regressions measure

- **Deterministic extraction.** On the new workshop dialogue, the local grammar finds field recording and the owner's bench project. It misses the family ritual and the changed project state. On the earlier paste it recognizes the direct promise. Local chronology and actor checks match the later fulfillment.
- **Mock contract.** The named-model fixture supplies the richer family, role and project observations. Tests check turn indices, speaker roles, allowed fields, byte/token limits, complete output, injection/quote handling and omission of incidental details. This measures validation of a proposed interpretation. Human semantic accuracy on actual model output is unmeasured.
- **Projection and merge.** Tests exercise the ordinary pasted action, actual selected actions, private-mode permission and atomic store, both speakers' memory, independent correction, replay and removal. In preparation, an exact repeated topic can expose a dated change. Paraphrased topic labels can still appear separately. Conservative grounding and promise checks can omit useful paraphrases.
- **Next evaluation after separate approval.** Have the owner judge a single real receipt against these questions, checking actor, date, uncertainty and source first. Correct any misleading observation locally. Report sanitized discrepancy categories only.

## Repeatable private preview

On Node 24, from the candidate checkout, run:

```sh
bash scripts/preview-release.sh "$(git rev-parse HEAD)" conversation-memory
```

Open `http://127.0.0.1:3002/` privately. The launcher seeds an isolated JSON archive and enables only the invented provider and model. Control+C closes it. Use a fresh launch for repeatable seed state. For automation on the same computer, run `python3 scripts/selected-memory-acceptance.py` with Playwright and Chromium installed.

1. List meetings. Skip **Earlier workshop meeting**. Open **Workshop catch-up**, decline once, then reopen and authorize. Inspect the receipt, ask Home to prepare for Rowan, and visit Moments.
2. Correct the bench to a listening cart. Select the meeting again to replay the receipt. Review removal and confirm it in the fictional store. Check the independent correction in Moments and the November 15 source on Rowan's profile.
3. Filter meetings created before May 1, 2025. Open **Spring studio visit**, choose Kit Finch, confirm the speakers and April 2, then check for an earlier encounter. Authorize and inspect the sparse receipt.
