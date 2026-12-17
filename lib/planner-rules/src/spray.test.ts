import { describe, expect, it } from "vitest";
import {
  copperFractionFrom, defaultSprayRules, formatAmount, mixWarnings, parseMixNotes, parseRates, pickRate, scaleAmount, tagsForRegisterRow,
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
    expect(tagsForRegisterRow("Restricted - sulphur", "Grochem Lime Sulphur")).toEqual(["lime-sulphur"]);
    expect(tagsForRegisterRow("Restricted - sulphur", "Microthiol Disperss")).toEqual(["wettable-sulphur"]);
    expect(tagsForRegisterRow("Biological - insecticide", "BioBit DF")).toEqual(["bt"]);
    expect(tagsForRegisterRow("Biological - humate", "Omnia K-humate S100")).toEqual(["humate", "k-humate"]);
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
  const limeSulphur = item("Grochem Lime Sulphur", ["lime-sulphur"]);
  const microthiol = item("Microthiol Disperss", ["wettable-sulphur"]);
  const pear = { id: "pear", name: "Pear block", group: "Orchards" };
  const olive = { id: "olive", name: "Olive block", group: "Orchards" };
  const contego = item("Contego Bsub", ["biology"]);
  const warn = (input: Partial<Parameters<typeof mixWarnings>[0]>) => mixWarnings({ items: [], places: [apple], date: "2026-12-17", recent: [], rules, ...input }).map((w) => w.message);

  it("warns once, in orange, when a product is in the mix twice", () => {
    const all = (items: Parameters<typeof mixWarnings>[0]["items"]) => mixWarnings({ items, places: [apple], date: "2026-12-17", recent: [], rules });
    const twice = all([fish, seaweed, item(" biomarinus ", ["fish"]), item("Biomarinus", ["fish"])]).filter((w) => w.ruleId.startsWith("twice:"));
    expect(twice).toEqual([{ ruleId: "twice:biomarinus", message: "Biomarinus is in the mix twice. Check the rate.", level: "caution" }]);
    const byId = all([{ ...copper, productId: "p4" }, { ...item("Nordox", ["copper"]), productId: "p4" }]);
    expect(byId.map((w) => w.message)).toContain("Nordox 75WG is in the mix twice. Check the rate.");
    expect(warn({ items: [seaweed, fish] })).toEqual([]);
  });

  it("asks about BioGro approval once for a product put in twice", () => {
    const odd = item("Mystery tonic", [], false);
    expect(warn({ items: [odd, odd] }).filter((m) => m.startsWith("Check BioGro"))).toHaveLength(1);
  });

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

  it("knows where products may not go (Master: lime sulphur on apples, not pears or apricots)", () => {
    expect(warn({ items: [limeSulphur], places: [apple], date: "2026-07-20" })).toEqual([]);
    expect(warn({ items: [limeSulphur], places: [pear] })).toContain("No lime sulphur on pears or apricots.");
    expect(warn({ items: [limeSulphur], places: [stone] })).toContain("No lime sulphur on pears or apricots.");
    expect(warn({ items: [microthiol], places: [pear] })).toContain("No Microthiol on pears or apricots.");
    expect(warn({ items: [item("K-humate", ["humate", "k-humate"])], places: [apple] })).toContain("No K-humate on apples (K is too high).");
    expect(warn({ items: [item("Ulexite", ["boron", "ulexite"])], places: [apple] })).toContain("Ulexite is on hold on the orchard until the January leaf tests.");
    expect(warn({ items: [item("Ulexite", ["boron", "ulexite"])], places: [paddock] })).toEqual([]);
  });

  it("checks the tank rules: alone, last, and sulphates with fish and seaweed", () => {
    expect(warn({ items: [item("QualiCal Pro", ["calcium-foliar"]), fish] })).toContain("QualiCal Pro goes in the tank alone: no sulphates, no Borozinc.");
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

describe("Master file rules and warning levels", () => {
  const rules = defaultSprayRules();
  const item = (name: string, tags: string[], approved = true) => ({ name, tags, approved });
  const apple = { id: "apple", name: "Apple block", group: "Orchards" };
  const olive = { id: "olive", name: "Olive block", group: "Orchards" };
  const stone = { id: "stone", name: "Stonefruit block", group: "Orchards" };
  const citrus = { id: "citrus", name: "Citrus block", group: "Orchards" };
  const fish = item("Biomarinus", ["fish"]);
  const seaweed = item("BioSea seaweed", ["seaweed"]);
  const microthiol = item("Microthiol Disperss", ["wettable-sulphur"]);
  const copper = item("Nordox 75WG", ["copper"]);
  const contego = item("Contego Bsub", ["biology"]);
  const run = (input: Partial<Parameters<typeof mixWarnings>[0]>) => mixWarnings({ items: [], places: [apple], date: "2027-01-20", recent: [], rules, ...input });
  const levelOf = (warnings: ReturnType<typeof mixWarnings>, message: string) => warnings.find((w) => w.message === message)?.level;

  it("keeps Microthiol and fish apart, in the tank and by 21 days (label)", () => {
    expect(levelOf(run({ items: [microthiol, fish] }), "Never mix Microthiol with Biomarinus fish (fish oil, label).")).toBe("danger");
    const recent: RecentSpray[] = [{ date: "2027-01-01", placeIds: ["apple"], tags: ["fish"] }];
    expect(levelOf(run({ items: [microthiol], recent }), "Keep Biomarinus fish and Microthiol 21 days apart (label).")).toBe("danger");
    expect(run({ items: [microthiol], recent, date: "2027-01-22" }).map((w) => w.message)).not.toContain("Keep Biomarinus fish and Microthiol 21 days apart (label).");
  });

  it("asks for a jar test when Microthiol goes in with an oil-free feed", () => {
    expect(levelOf(run({ items: [microthiol, seaweed] }), "Microthiol with a foliar feed: oil-free only, jar test first (label).")).toBe("caution");
  });

  it("keeps copper and lime sulphur on their own, as an orange check", () => {
    expect(levelOf(run({ items: [copper, seaweed] }), "Copper or lime sulphur goes on alone: then minerals, then biology. Never in one tank.")).toBe("caution");
  });

  it("stops sprays on olives while they flower, across the window only", () => {
    const message = "No sprays on olives while they flower (about 15 Nov to 15 Dec).";
    expect(levelOf(run({ items: [seaweed], places: [olive], date: "2026-11-20" }), message)).toBe("danger");
    expect(run({ items: [seaweed], places: [olive], date: "2026-12-16" }).map((w) => w.message)).not.toContain(message);
    expect(run({ items: [seaweed], places: [apple], date: "2026-11-20" }).map((w) => w.message)).not.toContain(message);
  });

  it("reads a season window that wraps the year end", () => {
    const wrap: SprayRule = { ...rules[0], id: "wrap", kind: "season", tagsA: [], tagsB: [], places: [], from: "12-15", to: "01-15", message: "Wrap", level: "danger", on: true };
    expect(mixWarnings({ items: [seaweed], places: [apple], date: "2027-01-01", recent: [], rules: [wrap] }).map((w) => w.message)).toEqual(["Wrap"]);
    expect(mixWarnings({ items: [seaweed], places: [apple], date: "2027-01-20", recent: [], rules: [wrap] })).toEqual([]);
  });

  it("stops copper and sulphur on stonefruit in season", () => {
    const message = "Stonefruit: no copper or sulphur in season. Copper at leaf fall and bud swell only.";
    expect(levelOf(run({ items: [copper], places: [stone], date: "2026-12-01" }), message)).toBe("danger");
    expect(run({ items: [copper], places: [stone], date: "2026-06-01" }).map((w) => w.message)).not.toContain(message);
  });

  it("checks copper and biology both ways on citrus and feijoa only", () => {
    const message = "Feijoa and citrus: no copper within 10 days either side of biology.";
    const recent: RecentSpray[] = [{ date: "2027-01-15", placeIds: ["citrus", "apple"], tags: ["biology"] }];
    expect(levelOf(run({ items: [copper], places: [citrus], recent }), message)).toBe("caution");
    expect(run({ items: [copper], places: [apple], recent }).map((w) => w.message)).not.toContain(message);
  });

  it("marks K-humate and BioBit mixes red, and unapproved products red", () => {
    expect(levelOf(run({ items: [item("K-humate", ["k-humate"]), item("Borozinc", ["borozinc", "boron", "zinc"])] }), "Never mix K-humate with Borozinc, sulphates or calcium.")).toBe("danger");
    expect(levelOf(run({ items: [item("BioBit DF", ["bt"]), item("Lime sulphur", ["lime-sulphur"])], date: "2026-07-20" }), "BioBit needs a tank that is not alkaline: never with lime sulphur.")).toBe("danger");
    expect(levelOf(run({ items: [item("Blood and bone", [], false)] }), "Check BioGro approval before use: Blood and bone.")).toBe("danger");
  });

  it("gives old saved rules without a level a level by kind", () => {
    const old = { ...rules.find((rule) => rule.id === "borozinc-last")! } as Partial<SprayRule>;
    delete old.level; delete old.from; delete old.to;
    const warnings = mixWarnings({ items: [item("Borozinc", ["borozinc"]), fish], places: [apple], date: "2027-01-20", recent: [], rules: [old as SprayRule] });
    expect(warnings[0].level).toBe("caution");
  });
});

describe("rates from the Inputs tab", () => {
  it("reads a plain rate, a range, and a rate with words", () => {
    expect(parseRates("90 g/100 L")).toEqual([{ label: "", amount: 90, unit: "g" }]);
    expect(parseRates("320 to 480 mL/100 L")).toEqual([{ label: "320 to 480 mL", amount: 320, unit: "mL" }]);
    expect(parseRates("7 L/100 L dormant (apples, grapes)")).toEqual([{ label: "dormant (apples, grapes)", amount: 7, unit: "L" }]);
  });

  it("reads several rates, using per 100 L from the end of the text", () => {
    expect(parseRates("Pink bud 210 to 230 g; post-harvest 320 g; olives 400 g per 100 L")).toEqual([
      { label: "Pink bud 210 to 230 g", amount: 210, unit: "g" },
      { label: "post-harvest", amount: 320, unit: "g" },
      { label: "olives", amount: 400, unit: "g" },
    ]);
  });

  it("turns per 20 L and per 50 L into per 100 L, and skips per ha and per tree", () => {
    expect(parseRates("100 to 140 g/100 L apple; 10 g/20 L stonefruit")).toEqual([
      { label: "100 to 140 g apple", amount: 100, unit: "g" },
      { label: "stonefruit (10 g in 20 L)", amount: 50, unit: "g" },
    ]);
    expect(parseRates("1 L per 50 L drench; 10 L/ha pasture")).toEqual([{ label: "drench (1 L in 50 L)", amount: 2, unit: "L" }]);
    expect(parseRates("500 g per 10 apple trees")).toEqual([]);
  });

  it("gives nothing for label rates and suspended products", () => {
    expect(parseRates("Label rate")).toEqual([]);
    expect(parseRates("Per label")).toEqual([]);
    expect(parseRates("SUSPENDED orchard wide. Garden rows 0.5 g/m2")).toEqual([]);
  });

  it("picks the rate that names the job's block, else the first", () => {
    const rates = parseRates("Pink bud 210 to 230 g; post-harvest 320 g; olives 400 g per 100 L");
    expect(pickRate(rates, ["Olive block"])?.amount).toBe(400);
    expect(pickRate(rates, ["Apple block"])?.amount).toBe(210);
    expect(pickRate([], ["Apple block"])).toBeNull();
  });
});

describe("parseRates limits and odd text", () => {
  it("keeps labels to 120 characters and at most 12 rates", () => {
    const long = parseRates(`2 L/100 L ${"word ".repeat(40)}`);
    expect(long[0].label.length).toBeLessThanOrEqual(120);
    const many = parseRates(Array.from({ length: 15 }, (_, i) => `${i + 1} g/100 L`).join("; "));
    expect(many).toHaveLength(12);
  });

  it("does not take a per 100 L heading or a per litre rate as the amount", () => {
    expect(parseRates("Per 100 L: 2 L")).toEqual([{ label: "", amount: 2, unit: "L" }]);
    expect(parseRates("2 g/L; 200 g/100 L")).toEqual([{ label: "", amount: 200, unit: "g" }]);
  });
});

