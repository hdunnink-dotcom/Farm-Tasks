import { beforeEach, describe, expect, it, vi } from "vitest";

const getFarmSettings = vi.hoisted(() => vi.fn());
vi.mock("./farm-settings", () => ({ getFarmSettings }));

import { fillWork, sortedCategories } from "./work-setup";

const settings = { groups: ["Orchards", "Property & Grounds", "Beekeeping"], workTypes: { Orchards: ["Pruning"], Beekeeping: ["Hive check"] }, defaultGroup: "Orchards" };

describe("fillWork", () => {
  beforeEach(() => { getFarmSettings.mockReset().mockResolvedValue(settings); });

  it("fills in both from the job's words", async () => {
    expect(await fillWork({ task: "Prune the grapes" })).toMatchObject({ group: "Orchards", workType: "Pruning" });
  });
  it("uses the farm's default category when nothing fits", async () => {
    expect(await fillWork({ task: "Job 12" })).toMatchObject({ group: "Orchards", workType: "" });
  });
  it("keeps what was picked, also a blank type", async () => {
    expect(await fillWork({ task: "Prune the grapes", group: "Beekeeping", workType: "" })).toMatchObject({ group: "Beekeeping", workType: "" });
    expect(getFarmSettings).not.toHaveBeenCalled();
  });
  it("changes an old name from a phone that was offline", async () => {
    expect(await fillWork({ task: "Fix it", group: "Repair" })).toMatchObject({ group: "Property & Grounds" });
  });
  it("still fills in when the settings can't be read", async () => {
    getFarmSettings.mockRejectedValue(new Error("down"));
    expect(await fillWork({ task: "Hand release" })).toMatchObject({ group: "Gullies & Natives", workType: "Hand release" });
  });
});

it("puts the standard categories first and keeps the farm's own", () => {
  expect(sortedCategories(["Orchards", "Gullies", "Admin", "Beekeeping"])).toEqual([
    "Farm management", "Gullies & Natives", "Orchards", "Property & Grounds", "Firewood", "Projects", "Others", "Yurts", "Beekeeping",
  ]);
});
