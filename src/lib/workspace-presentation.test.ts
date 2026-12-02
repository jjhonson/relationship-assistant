import { describe, expect, it } from "vitest";
import { personInitials, splitHomeOpportunities, workspaceSection } from "./workspace-presentation";

describe("workspace presentation", () => {
  it("keeps nested records in their navigation section without matching unrelated routes", () => {
    expect(workspaceSection("/")).toBe("/");
    expect(workspaceSection("/relationships")).toBe("/relationships");
    expect(workspaceSection("/relationships/a/gmail")).toBe("/relationships");
    expect(workspaceSection("/moments/one")).toBe("/moments");
    expect(workspaceSection("/relationships-old")).toBeNull();
    expect(workspaceSection("/captures/one")).toBeNull();
  });
  it("provides a stable, readable fallback without inventing a photo", () => {
    expect(personInitials(" Daniel Mercer (fictional) ")).toBe("DM");
    expect(personInitials("Maya")).toBe("M");
    expect(personInitials(" Maya (fictional) ")).toBe("M");
    expect(personInitials(" ")).toBe("?");
    expect(personInitials("Éva Müller")).toBe("ÉM");
  });
  it("features only an actual item and preserves the complete existing order", () => {
    expect(splitHomeOpportunities([])).toEqual({ featured: undefined, remaining: [] });
    const items = [{id:"first"},{id:"second"},{id:"third"}];
    expect(splitHomeOpportunities(items)).toEqual({featured:items[0],remaining:[items[1],items[2]]});
    expect(items.map(item=>item.id)).toEqual(["first","second","third"]);
    expect(splitHomeOpportunities([items[0]])).toEqual({featured:items[0],remaining:[]});
  });
});
