import { describe, expect, it } from "vitest";
import { copperRowsFor, diaryRowsFor, firstEmptyRun, normalizeMix, productsFromRegister, ratesFromInputs, recentFromRecords, sameMix, type SprayRecordLike } from "./spray-records";
import { onHandColumn } from "./spray-records";

const record: SprayRecordLike = {
  id: "r1", taskId: "j7", taskTitle: "Copper on the stonefruit", date: "2026-12-16", operatorName: "Kit",
  blocks: [
    { placeId: "stone", name: "Stonefruit block", litres: 25, crop: "Stonefruit", areaHa: 0.041 },
    { placeId: "home", name: "Home block", litres: 40, crop: "Apple / pear", areaHa: 0.075 },
  ],
  products: [
    { productId: "nordox", name: "Nordox 75WG", amount: 90, unit: "g", batch: "B123", tags: ["copper"], copperFraction: 0.75 },
    { productId: "seaweed", name: "BioSea Liquid Seaweed", amount: 500, unit: "mL", batch: "", tags: ["seaweed"], copperFraction: null },
  ],
  tankLitres: 25, tanks: 2.6, weather: "Fine, light wind", equipment: "100 L tank + wand",
  warnings: ["Keep copper and lime sulphur 10 or more days apart."], checkedWithHarnold: true,
  target: "Shot hole", justification: "Leaf fall copper",
};

describe("normalizeMix", () => {
  it("keeps real lines, trims names and gives each line an id", () => {
    const mix = normalizeMix([
      { id: "", productId: "", name: "  BioSea seaweed ", amount: 2, unit: "L" },
      { id: "a", productId: "", name: "", amount: 1, unit: "L" },
      { id: "b", productId: "p", name: "Fish", amount: Number.NaN, unit: "L" },
      { id: "c", productId: "p2", name: "Nordox", amount: 90, unit: "g" },
      { id: "c", productId: "p3", name: "Borozinc", amount: 200, unit: "g" },
    ]) ?? [];
    expect(mix.map((item) => item.name)).toEqual(["BioSea seaweed", "Nordox", "Borozinc"]);
    expect(new Set(mix.map((item) => item.id)).size).toBe(3);
    expect(mix.every((item) => item.id)).toBe(true);
    expect(normalizeMix(undefined)).toBeUndefined();
  });
});

describe("diaryRowsFor", () => {
  it("writes one APPLIED line per block, in the diary's columns, with totals for that block", () => {
    const rows = diaryRowsFor(record);
    expect(rows).toHaveLength(2);
    const [stone, home] = rows;
    expect(stone).toHaveLength(18);
    expect(stone.slice(0, 7)).toEqual(["APPLIED", "2026-12-16", "Stonefruit block", "Stonefruit", "0.041 ha", "Copper on the stonefruit", "Nordox 75WG + BioSea Liquid Seaweed"]);
    expect(stone[7]).toBe("Nordox 75WG: B123");
    expect(stone[8]).toBe("Nordox 75WG 90 g; BioSea Liquid Seaweed 500 mL per 100 L");
    expect(stone[9]).toBe("25");
    expect(stone[10]).toBe("Nordox 75WG 22.5 g; BioSea Liquid Seaweed 125 mL");
    expect(home[10]).toBe("Nordox 75WG 36 g; BioSea Liquid Seaweed 200 mL");
    expect(stone.slice(11, 16)).toEqual(["Shot hole", "Leaf fall copper", "Fine, light wind", "Kit", "100 L tank + wand"]);
    expect(stone[17]).toContain("From the farm planner. 25 L sprayed on this block.");
    expect(diaryRowsFor({ ...record, blocks: [{ ...record.blocks[0], trees: "25 trees" }] })[0][4]).toBe("25 trees (0.041 ha)");
    expect(diaryRowsFor({ ...record, blocks: [{ ...record.blocks[0], areaHa: null, trees: "12 plants" }] })[0][4]).toBe("12 plants");
    expect(stone[17]).toContain("Warnings: Keep copper and lime sulphur 10 or more days apart. Checked with Harnold.");
  });
});

describe("copperRowsFor", () => {
  it("gives a copper load line per block for copper products only, in kg", () => {
    expect(copperRowsFor(record)).toEqual([
      ["2026-12-16", "Stonefruit block", "Stonefruit", "0.041", "Nordox 75WG", "0.0225", "0.75", "From the farm planner: Copper on the stonefruit, 25 L at 90 g per 100 L."],
      ["2026-12-16", "Home block", "Apple / pear", "0.075", "Nordox 75WG", "0.036", "0.75", "From the farm planner: Copper on the stonefruit, 40 L at 90 g per 100 L."],
    ]);
  });
});

describe("firstEmptyRun", () => {
  it("finds the first run of empty rows long enough for the new lines", () => {
    expect(firstEmptyRun([["2026"], ["2026"], [], [""], []], 2)).toBe(2);
    expect(firstEmptyRun([["2026"], [], ["2026"], [], []], 2)).toBe(3);
    expect(firstEmptyRun([["2026"]], 3)).toBe(1);
  });
});

describe("productsFromRegister", () => {
  const rows = [
    ["Nordox 75WG", "Farmlands / Nordox", "750 g/kg copper as cuprous oxide", "Restricted - copper", "", "", "90 g / 100 L (Pass 1)", "", "Farmlands 2925"],
    ["Biomarinus Fish Hydrolysate", "Biomarinus NZ", "Cold-processed hydrolysed fish", "Biological - biostimulant", "", "", "1 L / 100 L", "", "Bio Marinus 5252"],
    ["Blood and bone", "Farmlands", "Organic N and P", "Soil amendment - animal origin", "", "", "Per label", "", "NOT on the BioGro approved list (checked Oct 2026)."],
    ["Pelletised lime", "-", "-", "Removed", "Not held"],
    ["APPROVED FOR ORDER AFTER AUDIT - NOT YET HELD, NOT YET APPLIED"],
    [],
  ];

  it("reads held products, skips removed ones and headings, and sets approval from the BioGro column", () => {
    const { products, added, updated } = productsFromRegister(rows, []);
    expect(products.map((p) => p.name)).toEqual(["Nordox 75WG", "Biomarinus Fish Hydrolysate", "Blood and bone"]);
    expect(products[0]).toMatchObject({ unit: "kg", tags: ["copper"], approved: true, copperFraction: 0.75, source: "register" });
    expect(products[1]).toMatchObject({ unit: "L", tags: ["fish"], approved: true });
    expect(products[2]).toMatchObject({ approved: false });
    expect([added, updated]).toEqual([3, 0]);
  });

  it("keeps Harnold's tags and hidden setting on products already in the list", () => {
    const existing = [{ id: "x1", name: "nordox 75wg", unit: "kg" as const, tags: ["copper", "my-tag"], approved: false, approvalNote: "", copperFraction: null, hidden: true, source: "manual" }];
    const { products, added, updated } = productsFromRegister(rows.slice(0, 1), existing);
    expect(products).toEqual([expect.objectContaining({ id: "x1", tags: ["copper", "my-tag"], hidden: true, approved: true, copperFraction: 0.75 })]);
    expect([added, updated]).toEqual([0, 1]);
  });
});

describe("recentFromRecords", () => {
  it("lists recent sprays by block and product tags, leaving out records marked not applied", () => {
    expect(recentFromRecords([
      { ...record, status: "sent" },
      { ...record, id: "r2", status: "not-applied" },
    ])).toEqual([{ date: "2026-12-16", placeIds: ["stone", "home"], tags: ["copper", "seaweed"] }]);
  });
});

describe("sheet rows from crew text", () => {
  it("keeps text that starts like a formula as plain text", () => {
    const risky: SprayRecordLike = {
      ...record, weather: "+ light wind", equipment: "=IMAGE(\"x\")", operatorName: "@Kit", target: "-2 frost",
      blocks: [{ ...record.blocks[0], name: "=HYPERLINK(\"x\")" }],
      products: [{ ...record.products[0], batch: "-B1" }],
    };
    const cells = [...diaryRowsFor(risky), ...copperRowsFor(risky)].flat();
    expect(cells.filter((cell) => /^[=+\-@]/.test(cell))).toEqual([]);
    expect(diaryRowsFor(risky)[0]).toContain("'+ light wind");
    expect(diaryRowsFor(risky)[0]).toContain(record.date);
  });
});

describe("ratesFromInputs", () => {
  const product = (name: string) => ({ id: name, name, unit: "L" as const, tags: [], approved: true, approvalNote: "", copperFraction: null, hidden: false, source: "register" });

  it("picks the closest name: whole words, longest row, never part of a word", () => {
    const rows = [["Lime", "", "", "", "1 kg/100 L"], ["Grochem Lime Sulphur", "", "", "", "7 L/100 L"], ["Soil conditioner", "", "", "", "5 L/100 L"]];
    const [limeSulphur, oil] = ratesFromInputs(rows, [product("Lime sulphur"), product("Oil")]);
    expect(limeSulphur.rates).toEqual([{ label: "", amount: 7, unit: "L" }]);
    expect(oil.rates).toBeUndefined();
  });

  it("matches names either way round and leaves unmatched products alone", () => {
    const rows = [["Microthiol", "", "", "", "300 g/100 L"], ["Omnia K-humate S100", "", "", "", "Label rate"]];
    const [microthiol, humate, fish] = ratesFromInputs(rows, [product("Microthiol Disperss"), product("Omnia K-humate S100"), product("Fish")]);
    expect(microthiol.rates).toEqual([{ label: "", amount: 300, unit: "g" }]);
    expect(humate.rates).toEqual([]);
    expect(fish.rates).toBeUndefined();
  });
});

describe("sameMix", () => {
  it("ignores line ids", () => {
    const line = { id: "a", productId: "s1", name: "Seaweed", amount: 2, unit: "L" as const };
    expect(sameMix([line], [{ ...line, id: "b" }])).toBe(true);
    expect(sameMix([line], [{ ...line, amount: 3 }])).toBe(false);
  });
});

describe("onHandColumn", () => {
  const item = (name: string, onHand: number | null, unit: "L" | "kg" = "L") => ({ name, unit, onHand });
  const row = (name: string, current = "") => [name, "", "", "", "", "", "", "", current];

  it("puts each count on its Inputs row and leaves other rows as they are", () => {
    const rows = [row("Grochem Lime Sulphur"), row("Soil conditioner", "5 bags"), row(""), row("Nordox 75WG", "old")];
    expect(onHandColumn(rows, [item("Lime sulphur", 12.5), item("Nordox 75WG", null, "kg")])).toEqual([["12.5 L"], ["5 bags"], [""], ["Not counted"]]);
  });

  it("writes nothing on a row whose name is only part of the product name", () => {
    const rows = [row("Lime", "was"), row("Grochem Lime Sulphur")];
    expect(onHandColumn(rows, [item("Lime sulphur Grochem", 7)])).toEqual([["was"], [""]]);
  });

  it("writes nothing on a row two products could both be, unless one has its exact name", () => {
    const rows = [row("Seaweed", "was"), row("Lime sulphur", "was")];
    const items = [item("BioSea seaweed", 40), item("Seaweed tonic", 2), item("Lime sulphur", 7), item("Grochem Lime Sulphur", 3)];
    expect(onHandColumn(rows, items)).toEqual([["was"], ["7 L"]]);
  });
});
