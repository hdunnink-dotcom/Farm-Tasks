/** Spray mixes: amounts for a tank, and warnings from the farm's own mixing rules. */

export type SprayUnit = "L" | "mL" | "kg" | "g";

/** One ingredient, per 100 L of water. The order of the list is the mixing order. */
export type MixItem = { id: string; productId: string; name: string; amount: number; unit: SprayUnit };

export type SprayProduct = {
  id: string;
  name: string;
  unit: "L" | "kg";
  tags: string[];
  approved: boolean;
  approvalNote: string;
  /** kg of copper in 1 kg of product, for the copper load. */
  copperFraction: number | null;
  hidden: boolean;
};

export type SprayRuleKind = "never-mix" | "gap" | "not-on" | "alone" | "needs" | "last" | "on-hold";

export type SprayRule = {
  id: string;
  kind: SprayRuleKind;
  tagsA: string[];
  tagsB: string[];
  days: number;
  /** Words matched against the job's places (name or group). */
  places: string[];
  bothWays: boolean;
  message: string;
  on: boolean;
};

export type RecentSpray = { date: string; placeIds: string[]; tags: string[] };
export type MixWarning = { ruleId: string; message: string };

const SMALLER: Record<SprayUnit, SprayUnit> = { L: "mL", kg: "g", mL: "mL", g: "g" };
const BIGGER: Record<SprayUnit, SprayUnit> = { mL: "L", g: "kg", L: "L", kg: "kg" };

function tidy(value: number): number {
  return Number(value.toPrecision(3));
}

/** The amount for a tank, from the rate per 100 L, in a unit easy to measure. */
export function scaleAmount(amount: number, unit: SprayUnit, tankLitres: number): { amount: number; unit: SprayUnit } {
  const value = (amount * tankLitres) / 100;
  if ((unit === "L" || unit === "kg") && value < 1) return { amount: tidy(value * 1000), unit: SMALLER[unit] };
  if ((unit === "mL" || unit === "g") && value >= 1000) return { amount: tidy(value / 1000), unit: BIGGER[unit] };
  return { amount: tidy(value), unit };
}

export function formatAmount(value: { amount: number; unit: SprayUnit }): string {
  return `${value.amount} ${value.unit}`;
}

const UNIT_WORDS: Record<string, SprayUnit> = { l: "L", ml: "mL", kg: "kg", g: "g" };

/** Reads "- 2 L BioSea liquid seaweed" lines under a "MIX PER 100 L" heading in the job notes. */
export function parseMixNotes(notes: string): Array<{ amount: number; unit: SprayUnit; name: string }> {
  const lines = notes.split(/\r?\n/);
  const start = lines.findIndex((line) => /^\s*mix per 100\s*l\b/i.test(line));
  if (start < 0) return [];
  const items: Array<{ amount: number; unit: SprayUnit; name: string }> = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.trim()) break;
    const match = line.match(/^\s*-\s*(\d+(?:[.,]\d+)?)\s*(l|ml|kg|g)\b\s+(.+?)\s*$/i);
    if (match) items.push({ amount: Number(match[1].replace(",", ".")), unit: UNIT_WORDS[match[2].toLowerCase()], name: match[3] });
  }
  return items;
}

/** Tags for a product in the farm's input register, from its category and name. */
export function tagsForRegisterRow(category: string, name: string): string[] {
  const text = `${category} ${name}`.toLowerCase();
  const tags = new Set<string>();
  if (text.includes("copper")) tags.add("copper");
  if (text.includes("lime sulphur")) { tags.add("lime-sulphur"); tags.add("sulphur"); }
  else if (category.toLowerCase().includes("sulphur") || /\b(microthiol|wettable sulphur)\b/.test(text)) tags.add("sulphur");
  if (text.includes("microbial") || /\b(contego|compost tea)\b/.test(text)) tags.add("biology");
  if (/\bseaweed\b/.test(text)) tags.add("seaweed");
  if (/\b(fish|biomarinus)\b/.test(text)) tags.add("fish");
  if (/\bsulphate\b/.test(name.toLowerCase()) && !tags.has("copper")) tags.add("metal-sulphate");
  if (/\bzinc\b|borozinc/.test(name.toLowerCase())) tags.add("zinc");
  if (/\b(ulexite|boron|borozinc)\b/.test(text)) tags.add("boron");
  if (name.toLowerCase().includes("ulexite")) tags.add("ulexite");
  if (name.toLowerCase().includes("borozinc")) tags.add("borozinc");
  if (category.toLowerCase().includes("calcium foliar") || name.toLowerCase().includes("qualical")) tags.add("calcium-foliar");
  if (/\boil\b/.test(name.toLowerCase())) tags.add("oil");
  if (category.toLowerCase().includes("humate")) tags.add("humate");
  return [...tags].sort();
}

/** kg of copper per kg of product, from the register's analysis, or null. */
export function copperFractionFrom(active: string): number | null {
  if (!/copper|\bcu\b/i.test(active)) return null;
  const perKg = active.match(/(\d+(?:\.\d+)?)\s*g\s*\/\s*kg/i);
  if (perKg) return Number(perKg[1]) / 1000;
  const percent = active.match(/(\d+(?:\.\d+)?)\s*%/);
  return percent ? Number(percent[1]) / 100 : null;
}

function rule(id: string, kind: SprayRuleKind, message: string, extra: Partial<SprayRule>): SprayRule {
  return { id, kind, tagsA: [], tagsB: [], days: 0, places: [], bothWays: false, message, on: true, ...extra };
}

/** The farm Rules tab, as checked against the labels on 26 Oct 2026. Harnold can change these in the app. */
export function defaultSprayRules(): SprayRule[] {
  return [
    rule("copper-lime-sulphur", "never-mix", "Never mix copper and lime sulphur.", { tagsA: ["copper"], tagsB: ["lime-sulphur"] }),
    rule("copper-lime-sulphur-gap", "gap", "Keep copper and lime sulphur 10 or more days apart.", { tagsA: ["copper"], tagsB: ["lime-sulphur"], days: 10, bothWays: true }),
    rule("biology-copper-sulphur", "never-mix", "Never mix biology with copper or sulphur.", { tagsA: ["biology"], tagsB: ["copper", "sulphur"] }),
    rule("biology-after-copper", "gap", "Biology goes on 10 or more days after copper or sulphur.", { tagsA: ["copper", "sulphur"], tagsB: ["biology"], days: 10 }),
    rule("oil-lime-sulphur", "gap", "No oil within 14 days of lime sulphur.", { tagsA: ["lime-sulphur"], tagsB: ["oil"], days: 14, bothWays: true }),
    rule("no-lime-sulphur-apple", "not-on", "No lime sulphur on apples.", { tagsA: ["lime-sulphur"], places: ["apple"] }),
    rule("no-sulphur-stonefruit", "not-on", "No sulphur of any kind on the stonefruit block (apricots).", { tagsA: ["sulphur", "lime-sulphur"], places: ["stonefruit"] }),
    rule("qualical-alone", "alone", "QualiCal Pro goes in the tank alone.", { tagsA: ["calcium-foliar"] }),
    rule("borozinc-last", "last", "Borozinc goes in last, slowly, then top up and spray straight away.", { tagsA: ["borozinc"] }),
    rule("ulexite-on-hold", "on-hold", "Ulexite is on hold on the orchard until the January leaf tests.", { tagsA: ["ulexite"], places: ["orchard"] }),
    rule("sulphates-with-fish-seaweed", "needs", "Metal sulphates go on with fish and seaweed.", { tagsA: ["metal-sulphate"], tagsB: ["fish", "seaweed"] }),
    rule("zinc-copper", "never-mix", "Never mix zinc with copper.", { tagsA: ["zinc"], tagsB: ["copper"] }),
  ];
}

function dayNumber(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

const has = (tags: string[], wanted: string[]) => tags.some((tag) => wanted.includes(tag));

/** Warnings for a mix on these places on this day. Each rule gives one warning at most. */
export function mixWarnings(input: {
  items: Array<{ name: string; tags: string[]; approved: boolean }>;
  places: Array<{ id: string; name: string; group: string }>;
  date: string;
  recent: RecentSpray[];
  rules: SprayRule[];
}): MixWarning[] {
  const { items, places, date, recent } = input;
  const warnings: MixWarning[] = [];
  const any = (wanted: string[]) => items.some((item) => has(item.tags, wanted));
  const onPlaces = (words: string[]) => places.some((place) => words.some((word) => `${place.name} ${place.group}`.toLowerCase().includes(word.toLowerCase())));
  const placeIds = new Set(places.map((place) => place.id));
  const sprayedWithin = (wanted: string[], days: number) => recent.some((spray) => {
    const gap = dayNumber(date) - dayNumber(spray.date);
    return gap >= 0 && gap < days && has(spray.tags, wanted) && spray.placeIds.some((id) => placeIds.has(id));
  });

  for (const current of input.rules) {
    if (!current.on) continue;
    let fires = false;
    switch (current.kind) {
      case "never-mix":
        fires = items.some((a, i) => has(a.tags, current.tagsA) && items.some((b, j) => j !== i && has(b.tags, current.tagsB)));
        break;
      case "gap":
        fires = (any(current.tagsB) && sprayedWithin(current.tagsA, current.days))
          || (current.bothWays && any(current.tagsA) && sprayedWithin(current.tagsB, current.days));
        break;
      case "not-on":
        fires = any(current.tagsA) && onPlaces(current.places);
        break;
      case "on-hold":
        fires = any(current.tagsA) && (!current.places.length || onPlaces(current.places));
        break;
      case "alone":
        fires = any(current.tagsA) && items.length > 1;
        break;
      case "needs":
        fires = any(current.tagsA) && !any(current.tagsB);
        break;
      case "last": {
        const at = items.findIndex((item) => has(item.tags, current.tagsA));
        fires = at >= 0 && at !== items.length - 1;
        break;
      }
    }
    if (fires) warnings.push({ ruleId: current.id, message: current.message });
  }
  for (const item of items) {
    if (!item.approved) warnings.push({ ruleId: `approval:${item.name}`, message: `Check BioGro approval before use: ${item.name}.` });
  }
  return warnings;
}
