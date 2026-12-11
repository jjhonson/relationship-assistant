# Connected experience in the fictional preview

Both versions use the same fictional workshop, calendar and typed note. Each column pair follows one fresh preview at the specified width. Open an image for its full-resolution view.

| Screen | 1280 px before | 1280 px after | 390 px before | 390 px after |
| --- | --- | --- | --- | --- |
| Read the preparation | [Before](before-1280-preparation.png) | [After](after-1280-preparation.png) | [Before](before-390-preparation.png) | [After](after-390-preparation.png) |
| Inspect the listening-booth evidence | [Before](before-1280-evidence.png) | [After](after-1280-evidence.png) | [Before](before-390-evidence.png) | [After](after-390-evidence.png) |
| Type the Moment | [Before](before-1280-input.png) | [After](after-1280-input.png) | [Before](before-390-input.png) | [After](after-390-input.png) |
| Read the reply and saved-record link | [Before](before-1280-moment.png) | [After](after-1280-moment.png) | [Before](before-390-moment.png) | [After](after-390-moment.png) |
| Arrive at the saved record | [Before](before-1280-saved.png) | [After](after-1280-saved.png) | [Before](before-390-saved.png) | [After](after-390-saved.png) |
| Choose an upcoming conversation | [Before](before-1280-calendar.png) | [After](after-1280-calendar.png) | [Before](before-390-calendar.png) | [After](after-390-calendar.png) |
| Open Calendar settings | — | [After](after-1280-settings.png) | — | [After](after-390-settings.png) |
| Refresh after incomplete coverage | — | [After](after-1280-refresh.png) | — | [After](after-390-refresh.png) |

The two expanded-evidence captures show the same workshop update. On the reviewed revision, Home had an expandable source and the person page placed links beneath each statement. The candidate opens the claim’s evidence in place across all three entry points. On mobile, a Calendar icon opens settings and the date question stacks above its choices.

| Desktop preparation | Mobile preparation |
| --- | --- |
| [![Desktop preparation with claim-level evidence](after-1280-evidence.png)](after-1280-evidence.png) | [![Mobile preparation with claim-level evidence](after-390-evidence.png)](after-390-evidence.png) |

**Capture revisions.** The reviewed application was [e38144e](https://github.com/jjhonson/relationship-assistant/commit/e38144e082ee847974b78c06b3e3546ee27b36b6) and the candidate application was [68647c9](https://github.com/jjhonson/relationship-assistant/commit/68647c99d32a6bc1827fff41dd6984e6394a1740). The gallery is stored in a later documentation commit. Both builds ran from exact Git archives on private loopback with the connected-context fixtures and Chromium. The saved-record image captures the landing after following the receipt. The other screens center the control or section being reviewed.

To reproduce one column, start a fresh connected-context preview at its application revision. From the handoff checkout run `python3 -B scripts/connected-experience-pictures.py after /tmp/connected-pictures 390`, substituting the stage and width shown above. [Capture script](../../../scripts/connected-experience-pictures.py) · [Owner rehearsal](../../functional-release-preview.md#connected-context-owner-rehearsal)
