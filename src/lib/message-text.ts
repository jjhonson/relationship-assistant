/** Conservative top-posted reply extraction. Quoting conventions vary: the
 * caller must not treat even this minimized body as proof of authorship of all
 * included statements. Stop on a recognizable quotation/forward boundary
 * instead of stitching text from opposite sides of the boundary together.
 */
export function unquotedMessageText(raw: string): { body: string; quotedHistoryRemoved: boolean } {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const kept: string[] = [];
  let quotedHistoryRemoved = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const nearby = lines.slice(i, i + 4).map((item) => item.trim()).join(" ");
    const following = lines.slice(i + 1, i + 6).join("\n");
    if (/^>/.test(line) ||
        (/^On\s/i.test(line) && /^On\s.{3,500}\bwrote:\s/i.test(nearby + " ")) ||
        /^(?:[-_]{2,}\s*)?(?:Original Message|Forwarded message)\s*[-_:]*$/i.test(line) ||
        /^Begin forwarded message:$/i.test(line) ||
        (/^From:/i.test(line) && /^(?:Sent|Date|To|Subject):/im.test(following))) {
      quotedHistoryRemoved = true;
      break;
    }
    kept.push(lines[i]);
  }
  return { body: kept.join("\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(),
    quotedHistoryRemoved };
}
