import { describe, expect, it } from "vitest";
import { currentCategory, DEFAULT_WORK_TYPES, MAIN_CATEGORIES, sortOldJob, suggestWork, workTypesFor } from "./work-types";

describe("main categories", () => {
  it("has the agreed names, each with its own types of work", () => {
    expect(MAIN_CATEGORIES).toEqual([
      "Farm management", "Gullies & Natives", "Orchards", "Property & Grounds", "Firewood", "Projects", "Others", "Yurts",
    ]);
    for (const name of MAIN_CATEGORIES) expect(DEFAULT_WORK_TYPES[name]?.length).toBeGreaterThan(0);
  });

  it.each([
    ["Admin", "Farm management"], ["Gullies", "Gullies & Natives"], ["Planting", "Gullies & Natives"], ["trapping", "Gullies & Natives"],
    ["Repair", "Property & Grounds"], ["Meat", "Projects"], ["Pommeu", "Projects"], ["Orchards", "Orchards"], ["Yurts", "Yurts"],
    ["Farm managment", "Farm management"], ["Gully mainenance", "Gullies & Natives"],
  ])("turns %s into %s", (old, now) => expect(currentCategory(old)).toBe(now));

  it("keeps a category added in Settings", () => expect(currentCategory(" Beekeeping ")).toBe("Beekeeping"));
  it("gives nothing for a blank name", () => expect(currentCategory("  ")).toBe(""));
});

describe("workTypesFor", () => {
  it("uses the farm's own list, then the standard one", () => {
    expect(workTypesFor("Firewood", { Firewood: ["Stacking"] })).toEqual(["Stacking"]);
    expect(workTypesFor("Firewood", {})).toEqual(DEFAULT_WORK_TYPES.Firewood);
    expect(workTypesFor("Beekeeping", {})).toEqual([]);
  });
  it("keeps a list that was emptied on purpose", () => expect(workTypesFor("Firewood", { Firewood: [] })).toEqual([]));
});

describe("suggestWork", () => {
  it.each([
    ["Hand release Gully 6 natives", "", "Gullies & Natives", "Hand release"],
    ["Cut old man's beard", "Gully 2", "Gullies & Natives", "Weed control"],
    ["Cut gorse paddock 35/13", "", "Gullies & Natives", "Weed control"],
    ["Check traps", "Bush block", "Gullies & Natives", "Trapping and pest control"],
    ["Install wasp baits near pond", "", "Gullies & Natives", "Trapping and pest control"],
    ["Plant guards and dagmats", "", "Gullies & Natives", "Guards, mats and stakes"],
    ["Apple pink bud foliar", "", "Orchards", "Spraying"],
    ["Lime and dolomite", "Stonefruit 0672-1", "Orchards", "Ground application"],
    ["Prune the grapes", "", "Orchards", "Pruning"],
    ["Mow between the rows", "Apple 0673-1", "Orchards", "Mowing and mulching"],
    ["Hang codling moth traps", "", "Orchards", "Scouting and monitoring"],
    ["Fix fence", "Paddock 75/3", "Property & Grounds", "Fence repair"],
    ["Check troughs", "", "Property & Grounds", "Water system upkeep"],
    ["Move the sheep", "", "Property & Grounds", "Stock and pasture"],
    ["Split firewood", "", "Firewood", "Splitting and stacking"],
    ["Beaver dam posts", "Gully 7", "Projects", "Wetland and water security"],
    ["Send Alex the solar plan", "", "Farm management", "General admin"],
    ["Order orchard inputs", "", "Farm management", "Ordering and supplies"],
    ["BioGro audit", "", "Farm management", "BioGro records and audit"],
    ["Update invoices", "", "Farm management", "Budget and reporting"],
    ["Prepare a yurt", "", "Yurts", "Workshop"],
    ["GARDEN weekly scout, traps and blight", "", "Orchards", "Scouting and monitoring"],
    ["GARDEN lift early potatoes", "", "Orchards", "Harvest"],
    ["Weed the garden", "", "Property & Grounds", "Gardens and mowing"],
    ["Scab cover, seaweed and fish", "", "Orchards", "Spraying"],
    ["Pull soil samples, all blocks", "", "Orchards", "Scouting and monitoring"],
    ["Ewe condition check", "", "Property & Grounds", "Stock and pasture"],
    ["Pull out old fencing", "", "Property & Grounds", "Fence repair"],
  ])("%s (%s) is %s, %s", (title, location, category, workType) => {
    expect(suggestWork({ title, location })).toEqual({ category, workType });
  });

  it("leaves both blank when nothing fits", () => expect(suggestWork({ title: "Job 12" })).toEqual({ category: "", workType: "" }));

  it("keeps to the category that was picked", () => {
    expect(suggestWork({ title: "Plant trees", category: "Orchards" })).toEqual({ category: "Orchards", workType: "Planting and replacements" });
    expect(suggestWork({ title: "Send Alex an email", category: "Orchards" })).toEqual({ category: "Orchards", workType: "" });
  });

  it("only suggests from the farm's own lists", () => {
    expect(suggestWork({ title: "Prune the grapes" }, { categories: ["Orchards"], workTypes: { Orchards: ["Harvest"] } })).toEqual({ category: "Orchards", workType: "" });
    expect(suggestWork({ title: "Prune the grapes" }, { categories: ["Farm management"], workTypes: {} })).toEqual({ category: "", workType: "" });
  });

  it("does not find a word inside another word", () => {
    expect(suggestWork({ title: "Check with the carpenter" }).workType).not.toBe("Harvest");
    expect(suggestWork({ title: "Straps for the trailer" }).workType).not.toBe("Trapping and pest control");
  });
});

describe("sortOldJob", () => {
  it("renames the category and finds the type of work", () => {
    expect(sortOldJob({ title: "Prune the grapes", category: "Orchards" })).toEqual({ category: "Orchards", workType: "Pruning" });
    expect(sortOldJob({ title: "Fix the shed roof", category: "Repair" })).toEqual({ category: "Property & Grounds", workType: "Building repair" });
  });
  it("keeps the category when its own words fit", () => {
    expect(sortOldJob({ title: "Plant trees by the fence", category: "Orchards" })).toEqual({ category: "Orchards", workType: "Planting and replacements" });
  });
  it("moves a job that was only filed under the old default", () => {
    expect(sortOldJob({ title: "Pull out old fencing", category: "Orchards" })).toEqual({ category: "Property & Grounds", workType: "Fence repair" });
    expect(sortOldJob({ title: "Weed whack the gully", category: "Orchards" })).toEqual({ category: "Gullies & Natives", workType: "Weed control" });
    expect(sortOldJob({ title: "Design follow-up: 6m yurt", category: "Admin" })).toEqual({ category: "Yurts", workType: "Workshop" });
  });
  it("never moves a job out of a category that was picked by hand", () => {
    expect(sortOldJob({ title: "Send Alex an email", category: "Gullies" })).toEqual({ category: "Gullies & Natives", workType: "" });
  });
  it("keeps the category when nothing fits", () => {
    expect(sortOldJob({ title: "Job 12", category: "Orchards" })).toEqual({ category: "Orchards", workType: "" });
  });
});
