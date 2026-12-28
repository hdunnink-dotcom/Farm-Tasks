import { describe, expect, it } from "vitest";
import { prefillRecord, type BlockFacts } from "./spray-prefill";

const fact = (placeId: string, extra: Partial<BlockFacts> = {}): BlockFacts => ({ placeId, crop: "", areaHa: null, trees: "", name: "", words: [], reasons: [], ...extra });
const facts: BlockFacts[] = [
  fact("top", { crop: "Apple", areaHa: 0.3, trees: "40 trees", reasons: [{ productIds: ["p-mn"], target: "Mn deficiency", reason: "Soil test top rows: Mn 10 ppm vs 25" }] }),
  fact("low", { crop: "Pear", areaHa: 0.1 }),
  fact("word:quince", { crop: "Quince", trees: "12 plants", name: "Quince row", words: ["quince", "quinces"] }),
  fact("word:lemon", { crop: "Lemon", trees: "4 trees", name: "Lemon corner", words: ["lemon"] }),
  fact("any", { reasons: [
    { productIds: ["p-fish", "p-sea"], target: "Leaf biology", reason: "Feeds the leaf surface" },
    { productIds: ["p-mn"], target: "Mn supply", reason: "" },
  ] }),
];
const block = (placeId: string, name: string) => ({ placeId, name, litres: 50, crop: "", areaHa: null });
const product = (productId: string) => ({ productId, name: productId, amount: 1, unit: "L", batch: "", tags: [], copperFraction: null });
const record = (extra = {}) => ({
  id: "r1", taskTitle: "Leaf feed", blocks: [block("top", "Top"), block("low", "Low")], products: [product("p-mn"), product("p-fish"), product("p-sea")], ...extra,
});

describe("prefillRecord", () => {
  it("knows each block's crop, area and trees", () => {
    expect(prefillRecord(record(), facts, []).blocks).toEqual([
      { name: "", crop: "Apple", areaHa: 0.3, trees: "40 trees" }, { name: "", crop: "Pear", areaHa: 0.1, trees: "" },
    ]);
  });

  it("gives each reason once, the block's own before the general one", () => {
    expect(prefillRecord(record(), facts, [])).toMatchObject({
      target: "Mn deficiency; Leaf biology", justification: "Soil test top rows: Mn 10 ppm vs 25. Feeds the leaf surface",
    });
    expect(prefillRecord(record({ blocks: [block("low", "Low")] }), facts, []).target).toBe("Mn supply; Leaf biology");
  });

  it("finds a block that is not on the map by the words in the job's name", () => {
    const one = prefillRecord(record({ taskTitle: "QUINCE drench", blocks: [block("", "QUINCE drench")] }), facts, []);
    expect(one.blocks).toEqual([{ name: "Quince row", crop: "Quince", areaHa: null, trees: "12 plants" }]);
    const both = prefillRecord(record({ taskTitle: "QUINCE + LEMON", blocks: [block("", "QUINCE + LEMON")] }), facts, []);
    expect(both.blocks).toEqual([{ name: "Quince row + Lemon corner", crop: "Quince / Lemon", areaHa: null, trees: "12 plants + 4 trees" }]);
    // A block with its own name is found by that, not by the job.
    expect(prefillRecord(record({ taskTitle: "QUINCE", blocks: [block("", "Lemonade shed")] }), facts, []).blocks[0]).toEqual({ name: "", crop: "", areaHa: null, trees: "" });
  });

  it("uses Harnold's own words from the last record with the same mix on the same blocks", () => {
    const sent = [
      { ...record({ id: "s3", products: [product("p-mn")] }), target: "Other mix", justification: "x" },
      { ...record({ id: "s2", blocks: [block("low", "Low"), block("top", "Top")] }), target: "Mn and bloom", justification: "My own words" },
      { ...record({ id: "s1" }), target: "Older", justification: "Older" },
    ];
    expect(prefillRecord(record(), facts, sent)).toMatchObject({ target: "Mn and bloom", justification: "My own words" });
  });

  it("does not take the reason of another job when the block has no place", () => {
    const sent = [{ ...record({ id: "s1", taskTitle: "LEMON", blocks: [block("", "Lemon corner")] }), target: "Lemon scab", justification: "x" }];
    expect(prefillRecord(record({ taskTitle: "QUINCE", blocks: [block("", "QUINCE")] }), facts, sent).target).toBe("Mn supply; Leaf biology");
  });

  it("leaves empty what it does not know", () => {
    expect(prefillRecord(record({ blocks: [block("new", "New")], products: [product("p-odd")] }), facts, [])).toEqual({
      blocks: [{ name: "", crop: "", areaHa: null, trees: "" }], target: "", justification: "",
    });
  });
});
