import type { PersonalMoment } from "./personal-moment";

export type EarlierMoment = {id:string; day:string; preview:string};

function itemKey(moment:PersonalMoment) {
  if (moment.url) {
    try {
      const url = new URL(moment.url);
      // Keep path, query and fragment. A site homepage or a search is too broad.
      if (url.pathname !== "/" && !/^\/(?:search|browse|feed)(?:\/|$)/i.test(url.pathname)) return "url:"+url.href;
    } catch { /* Older records may have an unusable reference. */ }
  }
  // Require both an item type and its explicitly named title. Ordinary quotes,
  // a shared instrument or two references in one reflection do not identify an item.
  const text = moment.description + "\n" + moment.reflection;
  const titles = [...text.matchAll(/\b(documentary|film|book|album|exhibition)\s+(?:(?:called|titled)\s+)?[“"]([^"“”\n]{4,96})[”"]/gi)];
  if (titles.length !== 1) return;
  const [,kind,title] = titles[0];
  if (!/\p{L}+[\s-]+\p{L}+/u.test(title)) return;
  return kind.toLowerCase()+":"+title.trim().normalize("NFC").toLowerCase().replace(/\s+/g," ");
}

/** Called on save with the earlier authored records in insertion order.
 * A hint is ephemeral. Neither record's private consideration changes. */
export function earlierRelatedMoment(moment:PersonalMoment, previous:readonly PersonalMoment[]) {
  const key = itemKey(moment);
  if (!key) return;
  for (const prior of previous.slice(-80).reverse()) {
    if (prior.id !== moment.id && prior.createdAt <= moment.createdAt && itemKey(prior) === key) return prior;
  }
}
