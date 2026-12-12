/** Treat malformed or impossible interaction dates as unknown. */
export function knownInteractionDate(value: string | null): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const date = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value ? value : "";
}

export function homeInteractionDate(value: string | null): string {
  const known = knownInteractionDate(value);
  if (!known) return "Not recorded";
  const date = new Date(known + "T00:00:00.000Z");
  return new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  }).format(date);
}
