import { describe, expect, it } from "vitest";
import { CANONICAL_TASK_CATEGORIES, canonicalTaskCategory, normalizeConfiguredTaskCategory, normalizeTaskCategory } from "./task-categories";

describe("task categories", () => {
  it("publishes the main categories", () => {
    expect(CANONICAL_TASK_CATEGORIES).toEqual([
      "Farm management", "Gullies & Natives", "Orchards", "Property & Grounds", "Firewood", "Projects", "Others", "Yurts",
    ]);
  });

  it("changes old names", () => {
    expect(normalizeTaskCategory(" Orchard Management ")).toBe("Orchards");
    expect(normalizeTaskCategory("Property maintenance")).toBe("Property & Grounds");
    expect(normalizeTaskCategory("Pommeau")).toBe("Projects");
    expect(normalizeTaskCategory("unknown legacy group")).toBe("Farm management");
    expect(canonicalTaskCategory("unknown legacy group")).toBeNull();
  });

  it("keeps a category added in Settings on a job", () => {
    expect(normalizeConfiguredTaskCategory("Beekeeping")).toBe("Beekeeping");
    expect(normalizeConfiguredTaskCategory("Gullies")).toBe("Gullies & Natives");
    expect(normalizeConfiguredTaskCategory("")).toBe("Farm management");
  });
});
