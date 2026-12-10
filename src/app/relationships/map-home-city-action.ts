"use server";

import { revalidatePath } from "next/cache";
import { ContactAssertionChangedError, parseContactAssertion } from "@/lib/contact-assertions";
import { localCityLookup, usesPreviewCityReference } from "@/lib/geonames-local";
import type { GeoCity } from "@/lib/geonames-lookup";
import { requirePrivateAlphaRuntime } from "@/lib/private-alpha-runtime";
import { saveContactAssertion } from "@/lib/relationship-store";

export type MapHomeTarget = { id: string; label: string; version: string };
type CityChoice = { id: number; label: string };
type MapHomeResult =
  | { state: "choose"; choices: CityChoice[]; message: string }
  | { state: "error" | "stale" | "saved"; message: string };

// The contact assertion stores wording. It must resolve back to this exact
// city even when several cities share a display name or postal abbreviation.
function qualifiedName(city: GeoCity): string | undefined {
  const forms = [city.display, ...[city.region, city.district].filter(Boolean)
    .map(qualifier => [city.city, qualifier, city.country].join(", ")), city.city+", "+city.country];
  for (const value of new Set(forms)) {
    const assertion = parseContactAssertion("Home location: " + value);
    if (assertion.kind !== "assertion" || assertion.field !== "Location" || assertion.value !== value) continue;
    const match = localCityLookup(value);
    if (match.kind === "qualified" && match.total === 1 && match.candidates[0]?.id === city.id) return value;
  }
}

export async function confirmMapHomeCity(target: MapHomeTarget, text: string, requestId: string, selectedId?: number): Promise<MapHomeResult> {
  requirePrivateAlphaRuntime();
  if (!target || typeof target.id !== "string" || !target.id || typeof target.label !== "string" ||
      typeof target.version !== "string" || !/^[a-f0-9]{64}$/.test(target.version) ||
      typeof requestId !== "string" || typeof text !== "string" || !text.trim() || text.length > 120 || /[\r\n]/.test(text)) {
    return {state:"error", message:"Enter a city and its region or country."};
  }
  const match = localCityLookup(text);
  if (!("candidates" in match)) {
    if (match.kind === "no-match" && usesPreviewCityReference()) {
      return {state:"error", message:"No matching city found. This fictional preview has a limited city list. Check the city and its region or country."};
    }
    return {state:"error", message:match.kind === "unavailable" ? "The local city reference is unavailable. Try again later."
      : "No matching city found. Try the city with its region or country."};
  }
  const choices = match.candidates.flatMap(city => {
    const label = qualifiedName(city);
    return label ? [{id:city.id, label}] : [];
  });
  if (!choices.length) return {state:"error", message:"The local reference cannot distinguish this city. Try a district or another qualification."};
  if (selectedId === undefined && (match.kind !== "qualified" || match.total !== 1)) {
    return {state:"choose", choices, message:match.total > choices.length
      ? "Choose a home city, or enter a region or country to narrow the matches." : "Confirm the home city."};
  }
  const city = selectedId === undefined ? choices[0] : choices.find(option => option.id === selectedId);
  if (!city) return {state:"error", message:"That city no longer matches. Check the city and try again."};
  try {
    await saveContactAssertion(target.id, "Home location: " + city.label, requestId, target.label, target.version);
  } catch (error) {
    if (error instanceof ContactAssertionChangedError) {
      revalidatePath("/relationships");
      return {state:"stale", message:"This record changed. Review the updated location before trying again."};
    }
    return {state:"error", message:"The save could not be confirmed. Retry to check the same change."};
  }
  revalidatePath("/relationships/" + encodeURIComponent(target.id));
  revalidatePath("/relationships");
  revalidatePath("/");
  return {state:"saved", message:"Saved " + city.label + " as the home city for " + target.label + "."};
}
