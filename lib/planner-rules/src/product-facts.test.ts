import { describe, expect, it } from "vitest";
import { factsFor, fitInMix, formatPh, jarAmount, parsePh, withFacts, type MixPart } from "./product-facts";
import { defaultSprayRules, mixWarnings } from "./spray";

const part = (name: string, tags: string[]): MixPart => {
  const facts = factsFor(name);
  return { name, tags, approved: true, phLow: facts?.phLow ?? null, phHigh: facts?.phHigh ?? null };
};
const humate = part("Omnia K-humate S100", ["humate", "k-humate"]);
const fulvic = part("Fulvic Express Liquid", ["humate"]);
const seaweed = part("BioSea Liquid Seaweed", ["seaweed"]);
const fish = part("Biomarinus Fish Hydrolysate", ["fish"]);
const manganese = part("Manganese sulphate", ["metal-sulphate"]);
const base = { places: [{ id: "p", name: "Test paddock", group: "Paddocks" }], date: "2026-12-24", recent: [], rules: defaultSprayRules() };
const fit = (candidate: MixPart, items: MixPart[], places = base.places) => fitInMix({ ...base, places, candidate, items });

describe("product facts", () => {
  it("gives the published pH, and none where the maker gives none", () => {
    expect(factsFor("Omnia K-humate S100")).toMatchObject({ phLow: 11.4, phHigh: 11.4 });
    expect(factsFor("Fulvic Express Liquid")).toMatchObject({ phLow: 3.5, phHigh: 4.5 });
    expect(factsFor("BioSea Liquid Seaweed")).toMatchObject({ phLow: null, phHigh: null });
    expect(factsFor("Omnia K-humate 26%")).toMatchObject({ phLow: null });
    expect(factsFor("Nettle tea")).toBeNull();
  });

  it("does not take copper sulphate or lime sulphur for another product", () => {
    expect(factsFor("Copper sulphate (granular)")?.phLow ?? null).toBeNull();
    expect(factsFor("Grochem Lime Sulphur")).toMatchObject({ phLow: 10.5, phHigh: 11.5 });
    expect(factsFor("Ag lime")?.phLow ?? null).toBeNull();
  });

  it("keeps the farm's own pH, instructions and rates over the published ones", () => {
    const own = withFacts({ name: "Fulvic Express Liquid", rates: [{ label: "", amount: 320, unit: "mL" as const }], phLow: 5, phHigh: 5, phNote: "Strip", howTo: "" });
    expect(own).toMatchObject({ phLow: 5, phHigh: 5, phNote: "Strip", howTo: "", rates: [{ amount: 320 }] });
    const filled = withFacts({ name: "Omnia K-humate S100", rates: [], phLow: null, phHigh: null, phNote: null, howTo: null });
    expect(filled).toMatchObject({ phLow: 11.4, rates: [{ label: "leaf spray", amount: 20, unit: "g" }] });
    expect(filled.howTo).toContain("20 g in 100 L");
    expect(filled.howTo).toContain("2 to 3 kg per ha");
    expect(filled.howTo).not.toContain("1 kg in 100 L");
    expect(withFacts({ name: "Nettle tea", rates: [], phLow: null, phHigh: null, phNote: null, howTo: null })).toMatchObject({ phLow: null, phNote: "", howTo: "" });
  });

  it("reads and writes a pH", () => {
    expect(formatPh(3.5, 4.5)).toBe("pH 3.5 to 4.5");
    expect(formatPh(11.4, 11.4)).toBe("pH 11.4");
    expect(formatPh(null, null)).toBe("");
    expect(parsePh("3.5 to 4.5")).toEqual({ phLow: 3.5, phHigh: 4.5 });
    expect(parsePh("7")).toEqual({ phLow: 7, phHigh: 7 });
    expect(parsePh("5 to 3")).toEqual({ phLow: 3, phHigh: 5 });
    expect(parsePh("")).toEqual({ phLow: null, phHigh: null });
    expect(parsePh("70")).toEqual({ phLow: null, phHigh: null });
  });

  it("gives the amount for a 1 L jar at the same strength as the tank", () => {
    expect(jarAmount(1, "kg")).toBe("10 g");
    expect(jarAmount(2, "L")).toBe("20 mL");
    expect(jarAmount(90, "g")).toBe("0.9 g");
  });
});

describe("pH in the mix warnings", () => {
  const messages = (items: MixPart[]) => mixWarnings({ ...base, items });

  it("stops a strongly alkaline product with an acid one", () => {
    const clash = messages([humate, fulvic]).find((warning) => warning.ruleId.startsWith("ph:"));
    expect(clash).toMatchObject({ level: "danger" });
    expect(clash?.message).toContain("Omnia K-humate S100 (pH 11.4)");
    expect(clash?.message).toContain("Fulvic Express Liquid (pH 3.5 to 4.5)");
  });

  it("warns of gas when an acid meets lime sulphur", () => {
    const clash = messages([part("Grochem Lime Sulphur", ["lime-sulphur"]), fulvic]).find((warning) => warning.ruleId.startsWith("ph:"));
    expect(clash?.message).toContain("poisonous gas");
  });

  it("does not say it twice when a farm rule already stops the pair", () => {
    const found = messages([humate, manganese, fish]);
    expect(found.some((warning) => warning.ruleId === "k-humate-acid")).toBe(true);
    expect(found.some((warning) => warning.ruleId.startsWith("ph:"))).toBe(false);
    const off = mixWarnings({ ...base, rules: [], items: [humate, manganese] });
    expect(off.some((warning) => warning.ruleId.startsWith("ph:"))).toBe(true);
  });

  it("asks for a jar test and a pH check with K-humate and anything else", () => {
    expect(messages([humate, fish])).toEqual([expect.objectContaining({ ruleId: "k-humate-ph", level: "caution", message: expect.stringContaining("6") })]);
    expect(messages([humate])).toEqual([]);
  });

  it("leaves the farm's usual foliar mix as it was", () => {
    expect(messages([fulvic, manganese, seaweed, fish])).toEqual([]);
  });
});

describe("fitInMix", () => {
  it("says what can go in, what needs a jar test and what to keep apart", () => {
    expect(fit(seaweed, [fish])).toMatchObject({ level: "ok" });
    expect(fit(humate, [fish, seaweed])).toMatchObject({ level: "test" });
    expect(fit(humate, [fulvic])).toMatchObject({ level: "no" });
    expect(fit(manganese, [humate])).toMatchObject({ level: "no" });
  });

  it("keeps a product off a place it must not go, even as the first one in", () => {
    expect(fit(humate, [], [{ id: "a", name: "Apple block", group: "Orchards" }])).toMatchObject({ level: "no", reason: expect.stringContaining("apples") });
  });

  it("is not blamed for a clash that was already in the mix", () => {
    expect(fit(seaweed, [humate, fulvic]).level).not.toBe("no");
  });

  it("finds a second clash of a rule that already warned", () => {
    expect(fit(part("Zinc sulphate", ["metal-sulphate", "zinc"]), [humate, manganese, fish]).level).toBe("no");
  });

  it("says when the maker gives no pH", () => {
    expect(fit(seaweed, [fish]).reason).toMatch(/no published pH/i);
    expect(fit(manganese, [fulvic, fish]).reason).toMatch(/pH 3 to 3.5/);
  });
});
