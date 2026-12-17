import { describe, expect, it } from "vitest";
import {
  copperFractionFrom, defaultSprayRules, formatAmount, mixWarnings, parseMixNotes, scaleAmount, tagsForRegisterRow,
  type RecentSpray, type SprayRule,
} from "./spray";

const shown = (amount: number, unit: "L" | "mL" | "kg" | "g", tank: number) => formatAmount(scaleAmount(amount, unit, tank));

describe("scaleAmount", () => {
  it("works out the amount for the tank from the rate per 100 L", () => {
    expect(shown(2, "L", 40)).toBe("800 mL");
    expect(shown(90, "g", 25)).toBe("22.5 g");
    expect(shown(1.1, "L", 300)).toBe("3.3 L");
    expect(shown(500, "mL", 40)).toBe("200 mL");
    expect(shown(0.25, "kg", 40)).toBe("100 g");
    expect(shown(500, "mL", 300)).toBe("1.5 L");
    expect(shown(480, "mL", 300)).toBe("1.44 L");
    expect(shown(700, "g", 200)).toBe("1.4 kg");
  });

  it("keeps the numbers clean", () => {
    expect(scaleAmount(0.1, "L", 300)).toEqual({ amount: 300, unit: "mL" });
    expect(scaleAmount(2, "L", 2)).toEqual({ amount: 40, unit: "mL" });
  });
});

describe("parseMixNotes", () => {
  it("reads the lines under MIX PER 100 L", () => {
    const notes = "MIX PER 100 L\n- 2 L BioSea liquid seaweed\n- 1 L Biomarinus fish\n- 90 g Nordox 75WG\n- 500 ml Fulvic Express\n\nDO NOT\n- Spray in wind over 15 km/h.";
    expect(parseMixNotes(notes)).toEqual([
      { amount: 2, unit: "L", name: "BioSea liquid seaweed" },
      { amount: 1, unit: "L", name: "Biomarinus fish" },
      { amount: 90, unit: "g", name: "Nordox 75WG" },
      { amount: 500, unit: "mL", name: "Fulvic Express" },
    ]);
  });

  it("finds nothing when there is no mix heading", () => {
    expect(parseMixNotes("Mow the rows.\n- 2 L of fuel")).toEqual([]);
  });
});

describe("input register import", () => {
  it("tags products from the register category and name", () => {
    expect(tagsForRegisterRow("Restricted - copper", "Nordox 75WG")).toEqual(["copper"]);
    expect(tagsForRegisterRow("Restricted - sulphur", "Grochem Lime Sulphur")).toEqual(["lime-sulphur", "sulphur"]);
    expect(tagsForRegisterRow("Biological - microbial", "Contego Bsub")).toEqual(["biology"]);
    expect(tagsForRegisterRow("Biological - biostimulant", "BioSea Liquid Seaweed")).toEqual(["seaweed"]);
    expect(tagsForRegisterRow("Biological - biostimulant", "Biomarinus Fish Hydrolysate")).toEqual(["fish"]);
    expect(tagsForRegisterRow("Mineral - trace element", "Zinc sulphate")).toEqual(["metal-sulphate", "zinc"]);
    expect(tagsForRegisterRow("Mineral - major element", "Magnesium sulphate")).toEqual(["metal-sulphate"]);
    expect(tagsForRegisterRow("Mineral - trace element", "Ulexite (boron)")).toEqual(["boron", "ulexite"]);
    expect(tagsForRegisterRow("Mineral - trace element", "Borozinc")).toEqual(["boron", "borozinc", "zinc"]);
    expect(tagsForRegisterRow("Mineral - calcium foliar", "QualiCal Pro")).toEqual(["calcium-foliar"]);
    expect(tagsForRegisterRow("Adjuvant / insecticide", "Excel Organic Oil")).toEqual(["oil"]);
    expect(tagsForRegisterRow("Biological - humate", "Fulvic Express Liquid")).toEqual(["humate"]);
  });

  it("reads the copper content", () => {
    expect(copperFractionFrom("750 g/kg copper as cuprous oxide")).toBe(0.75);
    expect(copperFractionFrom("Approx 25% Cu")).toBe(0.25);
    expect(copperFractionFrom("Seaweed extract")).toBeNull();
  });
});

describe("mixWarnings", () => {
  const rules = defaultSprayRules();
  const apple = { id: "apple", name: "Apple block", group: "Orchards" };
  const stone = { id: "stone", name: "Stonefruit block", group: "Orchards" };
  const paddock = { id: "house", name: "House paddock", group: "Paddocks" };
  const item = (name: string, tags: string[], approved = true) => ({ name, tags, approved });
  const fish = item("Biomarinus", ["fish"]);
  const seaweed = item("BioSea seaweed", ["seaweed"]);
  const copper = item("Nordox 75WG", ["copper"]);
  const limeSulphur = item("Grochem Lime Sulphur", ["lime-sulphur", "sulphur"]);
  const contego = item("Contego Bsub", ["biology"]);
  const warn = (input: Partial<Parameters<typeof mixWarnings>[0]>) => mixWarnings({ items: [], places: [apple], date: "2026-12-17", recent: [], rules, ...input }).map((w) => w.message);

  it("says nothing for a plain fish and seaweed tank", () => {
    expect(warn({ items: [seaweed, fish] })).toEqual([]);
  });

  it("warns on copper with lime sulphur, and biology with copper", () => {
    expect(warn({ items: [copper, limeSulphur], places: [stone] })).toContain("Never mix copper and lime sulphur.");
    expect(warn({ items: [copper, contego] })).toContain("Never mix biology with copper or sulphur.");
  });

  it("warns when biology goes on within 10 days of copper on the same block, across a month end", () => {
    const recent: RecentSpray[] = [{ date: "2026-12-25", placeIds: ["apple"], tags: ["copper"] }];
    expect(warn({ items: [contego], date: "2027-01-03", recent })).toContain("Biology goes on 10 or more days after copper or sulphur.");
    expect(warn({ items: [contego], date: "2027-01-04", recent })).toEqual([]);
    expect(warn({ items: [contego], date: "2027-01-03", recent, places: [stone] })).toEqual([]);
  });

  it("checks oil and lime sulphur both ways", () => {
    const oil = item("Excel Organic Oil", ["oil"]);
    expect(warn({ items: [oil], places: [stone], recent: [{ date: "2026-12-10", placeIds: ["stone"], tags: ["lime-sulphur"] }] })).toContain("No oil within 14 days of lime sulphur.");
    expect(warn({ items: [limeSulphur], places: [paddock], recent: [{ date: "2026-12-10", placeIds: ["house"], tags: ["oil"] }] })).toContain("No oil within 14 days of lime sulphur.");
  });

  it("knows where products may not go", () => {
    expect(warn({ items: [limeSulphur], places: [apple] })).toContain("No lime sulphur on apples.");
    expect(warn({ items: [item("Microthiol", ["sulphur"])], places: [stone] })).toContain("No sulphur of any kind on the stonefruit block (apricots).");
    expect(warn({ items: [item("Ulexite", ["boron", "ulexite"])], places: [apple] })).toContain("Ulexite is on hold on the orchard until the January leaf tests.");
    expect(warn({ items: [item("Ulexite", ["boron", "ulexite"])], places: [paddock] })).toEqual([]);
  });

  it("checks the tank rules: alone, last, and sulphates with fish and seaweed", () => {
    expect(warn({ items: [item("QualiCal Pro", ["calcium-foliar"]), fish] })).toContain("QualiCal Pro goes in the tank alone.");
    expect(warn({ items: [item("QualiCal Pro", ["calcium-foliar"])] })).toEqual([]);
    const borozinc = item("Borozinc", ["boron", "borozinc", "zinc"]);
    expect(warn({ items: [borozinc, fish, seaweed] })).toContain("Borozinc goes in last, slowly, then top up and spray straight away.");
    expect(warn({ items: [fish, seaweed, borozinc] })).toEqual([]);
    expect(warn({ items: [item("Mn sulphate", ["metal-sulphate"])] })).toContain("Metal sulphates go on with fish and seaweed.");
    expect(warn({ items: [item("Mn sulphate", ["metal-sulphate"]), fish, seaweed] })).toEqual([]);
  });

  it("asks to check BioGro approval for products with none recorded", () => {
    expect(warn({ items: [item("Blood and bone", [], false)] })).toEqual(["Check BioGro approval before use: Blood and bone."]);
  });

  it("stays quiet for rules that are switched off, and gives each warning once", () => {
    const off: SprayRule[] = rules.map((rule) => ({ ...rule, on: false }));
    expect(warn({ items: [copper, limeSulphur, contego], rules: off })).toEqual([]);
    expect(warn({ items: [copper, contego, item("Contego ST", ["biology"])] }).filter((m) => m.startsWith("Never mix biology"))).toHaveLength(1);
  });
});
