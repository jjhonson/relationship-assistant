// All people, observations and source IDs in this rehearsal are invented.
import { createManualRelationshipRecord, type RelationshipRecord } from "../src/lib/relationship-record";
import { applyContactAssertion } from "../src/lib/contact-assertions";

const day = "2026-11-01";
function person(name: string) {
  return createManualRelationshipRecord(name, undefined, undefined, new Date(day + "T18:00:00Z"));
}
function observe(record: RelationshipRecord, label: string, value: string, observedAt = day) {
  const id = "fixture-" + observedAt;
  if (!record.sources.some(source => source.id === id)) {
    record.sources.push({ id, source: "manual", label: "Fictional conversation", observedAt });
  }
  record.durableFacts.push({ id: "f-" + record.durableFacts.length, category: "Location",
    label, value, firstObservedAt: observedAt, lastObservedAt: observedAt, sourceIds: [id] });
  return record;
}
export function peopleMapRecords() {
  const ira = observe(person("Ira Linden"), "Home city", "Springfield");
  observe(ira, "Home state", "Illinois");
  const wren = observe(person("Wren Finch"), "Home city", "Denver, CO");
  observe(wren, "Home city", "Paris, France", "2026-11-10");
  observe(wren, "Possible move", "Boston, MA", "2026-11-15");
  const lane = applyContactAssertion(person("Lane Moss"), "Home location: Denver, CO",
    "11111111-1111-4111-8111-111111111111", new Date(day + "T18:00:00Z")).record;
  observe(lane, "Home city", "Boston, MA", "2026-11-10");
  const kit = observe(person("Kit Harbor"), "Work city", "Boston, MA");
  observe(kit, "Profile location", "Denver, CO");
  return [
    observe(person("Mara Vale"), "Home city", "Denver, CO"),
    observe(person("Eden Brook"), "Residence", "Reykjavík"),
    observe(person("Paz Winter-Rose de la Vega"), "Location", "She currently lives in Montreal QC."),
    ira,
    observe(person("Nell Reed"), "Home city", "Springfield, MA"),
    observe(person("Remy Sage"), "Home city", "Paris"),
    observe(person("Tao Birch"), "Home city", "Boulder, Colorado (Denver metro area)"),
    observe(person("Sol Grove"), "Home city", "Lantern Cove, Canada"),
    wren, lane, kit,
    observe(person("Juno Lark"), "Location", "Boston, MA"),
    person("Ash Fern"),
  ];
}
