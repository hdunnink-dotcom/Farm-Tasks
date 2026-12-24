/**
 * What the makers publish about the products held on the farm: pH in water, how
 * to mix them, and a starting rate where the farm has none. Read from labels,
 * safety sheets and maker pages in December 2026. A product keeps the farm's own
 * figures when they are filled in on the spray setup page.
 */
import { formatPh, parsePh, type PhRange } from "./ph";
import { formatAmount, mixWarnings, scaleAmount, type MixPart, type RecentSpray, type SprayRate, type SprayRule, type SprayUnit, type WarningLevel } from "./spray";

export { formatPh, parsePh };
export type { MixPart };

export type ProductFacts = PhRange & { phNote: string; howTo: string; rates?: SprayRate[] };

const NOT_PUBLISHED = "The maker does not publish a pH. Test it with a pH strip and fill it in.";
const ON_SOIL = "Spread on the soil, not for the spray tank.";

const none = (phNote: string, howTo = "", rates?: SprayRate[]): ProductFacts => ({ phLow: null, phHigh: null, phNote, howTo, ...(rates ? { rates } : {}) });
const ph = (phLow: number, phHigh: number, phNote: string, howTo = "", rates?: SprayRate[]): ProductFacts => ({ phLow, phHigh, phNote, howTo, ...(rates ? { rates } : {}) });

const DISSOLVE_FIRST = "Dissolve in warm water first, then add to the tank before seaweed, fish and Contego.";

const K_HUMATE_S100 = [
  "Best on the ground: pasture and garden rows. Not on apples.",
  "Ground: 2 to 3 kg per ha, in the water you normally spread per ha. Garden rows: 3 g per 10 m2 in a watering can.",
  "When: spring and autumn, on moist soil, with light rain on the way. Not on dry or waterlogged ground.",
  "Leaf: keep it weak, 20 g in 100 L (4 g in 20 L, 2 g in 10 L). Evening or overcast.",
  "Our label gives no leaf rate. This one is from a similar product (15 to 30 g in 100 L).",
  "Fill the tank half full and start stirring. Sprinkle it in slowly, let it dissolve, then top up.",
  "With any other product: jar test first and check with a pH strip. The mix must stay at pH 6 or higher.",
  "Never in one tank with Borozinc, sulphates, QualiCal, Fulvic or lime.",
  "Wear gloves and eye protection.",
].join("\n");

/** The first match counts, so the narrower names come first. */
const FACTS: Array<[RegExp, ProductFacts]> = [
  [/k-?humate.*s100/i, ph(11.4, 11.4, "Omnia safety sheet. The spec sheet says above 10.", K_HUMATE_S100, [{ label: "leaf spray", amount: 20, unit: "g" }])],
  [/k-?humate|potassium humate/i, none("Not checked for the liquid. The S100 granules are pH 11.4, so treat it as strongly alkaline.")],
  [/fulvic express/i, ph(3.5, 4.5, "New Zealand Humates safety sheet.", "Goes in first, before the sulphates.\nLabel: no stronger than 1 L in 150 L of water (about 650 mL in 100 L).\nKeep away from strongly alkaline products.")],
  [/borozinc/i, ph(4.9, 4.9, "Product listing for the same 13% boron, 4.1% zinc powder. De Sangosse NZ only says it is acid.", "Goes in last, slowly. Then top up and spray straight away.")],
  [/manganese sulphate/i, ph(3, 3.5, "Ravensdown safety sheet (50 g in 1 L of water).", DISSOLVE_FIRST)],
  [/zinc sulphate/i, ph(4, 6, "Zinc sulphate heptahydrate safety sheet (5% in water).", DISSOLVE_FIRST)],
  [/magnesium sulphate|epsom/i, ph(5, 8, "Ravensdown safety sheet (50 g in 1 L of water).", DISSOLVE_FIRST)],
  [/cobalt sulphate/i, ph(4, 5, "Redox safety sheet (10% in water).")],
  [/copper sulphate/i, none("No figure found for our product.")],
  [/ulexite/i, ph(6.5, 7.5, "Ixom safety sheet (10% in water).", "Barely dissolves in water. Spread it dry.")],
  [/lime sulphur/i, ph(10.5, 11.5, "Grochem safety sheet.", "Goes in the tank alone. With an acid it gives off poisonous gas (hydrogen sulphide).\nRinse the tank well afterwards.")],
  [/nordox/i, ph(7, 8.5, "Nordox safety sheet.", "Goes in the tank alone.")],
  [/microthiol/i, none("The safety sheet gives no pH.", "Jar test before use. Never with fish or oil.")],
  [/qualical/i, none("The label gives no pH.", "Goes in the tank alone. Shake the container, add to a half full tank with the stirrer going, then top up.\nLabel for fruit trees: 6 to 8 L per ha in at least 400 L of water, so no stronger than 2 L in 100 L.")],
  [/biomarinus/i, none(NOT_PUBLISHED, "Maker: mixes with seaweed, humic and fulvic products. Jar test anything new.\nMaker's leaf spray strength is 1 L in 100 L of water.\nUse it the same day and rinse the tank well.")],
  [/understory/i, none(NOT_PUBLISHED, "Evening or overcast. Never with copper or sulphur.")],
  [/seaweed/i, none(NOT_PUBLISHED)],
  [/contego/i, none(NOT_PUBLISHED, "Evening or overcast, and use it the day it is mixed. Never with copper or sulphur.")],
  [/slasher/i, ph(3.5, 4, "Slasher safety sheet (1% in water).", "Weed spray. Never in the tank with a leaf feed.")],
  [/organic oil/i, none("An oil has no pH of its own.")],
  [/ag lime|dolomite|gypsum|mussel meal|blood and bone|compost \(/i, none(ON_SOIL)],
];

/** What is published about a product, by its name, or null for one not looked up. */
export function factsFor(name: string): ProductFacts | null {
  return FACTS.find(([match]) => match.test(name))?.[1] ?? null;
}

type Fillable = { name: string; rates?: SprayRate[]; phLow?: number | null; phHigh?: number | null; phNote?: string | null; howTo?: string | null };

/** A product with the published figures filled in where the farm has none of its own. */
export function withFacts<T extends Fillable>(product: T): Omit<T, "phLow" | "phHigh" | "phNote" | "howTo" | "rates"> & PhRange & { phNote: string; howTo: string; rates: SprayRate[] } {
  const facts = factsFor(product.name);
  // A note, even an empty one, means the farm has filled the pH in or cleared it.
  const own = product.phNote !== null && product.phNote !== undefined;
  return {
    ...product,
    phLow: own ? product.phLow ?? null : facts?.phLow ?? null,
    phHigh: own ? product.phHigh ?? null : facts?.phHigh ?? null,
    phNote: own ? product.phNote as string : facts?.phNote ?? "",
    howTo: product.howTo ?? facts?.howTo ?? "",
    rates: product.rates?.length ? product.rates : facts?.rates ?? [],
  };
}

/** The amount for a 1 L jar test, as strong as the tank. */
export function jarAmount(amount: number, unit: SprayUnit): string {
  return formatAmount(scaleAmount(amount, unit, 1));
}

/** ok: can go in. test: check or jar test first. no: keep apart. */
export type MixFit = { level: "ok" | "test" | "no"; reason: string };

/** Whether a product can be added to what is already in the mix, from the farm rules and the pH. */
export function fitInMix(input: {
  candidate: MixPart; items: MixPart[]; places: Array<{ id: string; name: string; group: string }>; date: string; recent: RecentSpray[]; rules: SprayRule[];
}): MixFit {
  const { candidate, items, ...rest } = input;
  // The order in the tank and what is still missing say nothing about whether two products go together.
  const rules = rest.rules.filter((rule) => rule.kind !== "last" && rule.kind !== "needs");
  const check = (parts: MixPart[]) => mixWarnings({ ...rest, rules, items: parts }).filter((warning) => !warning.ruleId.startsWith("approval:"));
  // One product at a time, so a clash already in the mix is not put on the new one.
  const found = [...check([candidate]), ...items.flatMap((item) => {
    const before = new Set(check([item]).map((warning) => warning.ruleId));
    return check([item, candidate]).filter((warning) => !before.has(warning.ruleId));
  })];
  const worst = (level: WarningLevel) => found.find((warning) => warning.level === level);
  const stop = worst("danger");
  if (stop) return { level: "no", reason: stop.message };
  const caution = worst("caution");
  if (caution) return { level: "test", reason: caution.message };
  const known = formatPh(candidate.phLow, candidate.phHigh);
  return { level: "ok", reason: known ? `No clash found (${known}).` : "No farm rule against it. No published pH, so jar test a new mix." };
}
