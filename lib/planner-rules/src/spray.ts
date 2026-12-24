/** Spray mixes: amounts for a tank, and warnings from the farm's own mixing rules. */
import { formatPh, isAcid, isStronglyAlkaline, type PhRange } from "./ph";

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
  /** The farm's rates per 100 L, from the Inputs tab. Empty means check the label. */
  rates?: SprayRate[];
  /** pH in water, from the safety sheet or measured here. Null when not known. */
  phLow?: number | null;
  phHigh?: number | null;
  /** Where the pH comes from. */
  phNote?: string;
  /** How to mix and use it, for the crew. */
  howTo?: string;
};

/** One rate per 100 L, with when or where it applies, e.g. "olives" or "Pink bud 210 to 230 g". */
export type SprayRate = { label: string; amount: number; unit: SprayUnit };

/** Orange: check before carrying on. Red: not compatible, or high risk for the crop at this place or time. */
export type WarningLevel = "caution" | "danger";

export type SprayRuleKind = "never-mix" | "gap" | "not-on" | "alone" | "needs" | "last" | "on-hold" | "season";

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
  level?: WarningLevel;
  /** Season window as MM-DD, for the season kind. May wrap the year end. */
  from?: string;
  to?: string;
};

export type RecentSpray = { date: string; placeIds: string[]; tags: string[] };
export type MixWarning = { ruleId: string; message: string; level: WarningLevel };

/** Level of a rule, by kind when an older saved rule has none. */
export function ruleLevel(rule: Pick<SprayRule, "kind" | "level">): WarningLevel {
  if (rule.level === "caution" || rule.level === "danger") return rule.level;
  return rule.kind === "last" || rule.kind === "needs" || rule.kind === "alone" || rule.kind === "gap" ? "caution" : "danger";
}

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
  // Lime sulphur and wettable sulphur (Microthiol) follow different label rules, so each has its own tag.
  if (text.includes("lime sulphur")) tags.add("lime-sulphur");
  else if (category.toLowerCase().includes("sulphur") || /\b(microthiol|wettable sulphur)\b/.test(text)) tags.add("wettable-sulphur");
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
  if (/k-humate|potassium humate/.test(name.toLowerCase())) tags.add("k-humate");
  if (/\b(biobit|bacillus thuringiensis)\b/.test(text)) tags.add("bt");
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

function rule(id: string, kind: SprayRuleKind, level: WarningLevel, message: string, extra: Partial<SprayRule>): SprayRule {
  return { id, kind, tagsA: [], tagsB: [], days: 0, places: [], bothWays: false, message, on: true, level, from: "", to: "", ...extra };
}

const COPPER_OR_SULPHUR = ["copper", "lime-sulphur", "wettable-sulphur"];
const PEARS_APRICOTS = ["pear", "apricot", "stonefruit"];

/**
 * The Master file's Rules and Inputs tabs (checked against the labels, Oct 2026),
 * plus the Microthiol label on fish. Harnold can change these in the app.
 */
export function defaultSprayRules(): SprayRule[] {
  return [
    // Copper and lime sulphur (Rules: Sequence, Gap; Grochem label)
    rule("copper-lime-sulphur", "never-mix", "danger", "Never mix copper and lime sulphur.", { tagsA: ["copper"], tagsB: ["lime-sulphur"] }),
    rule("copper-lime-sulphur-gap", "gap", "danger", "Keep copper and lime sulphur 10 or more days apart.", { tagsA: ["copper"], tagsB: ["lime-sulphur"], days: 10, bothWays: true }),
    rule("copper-lime-sulphur-alone", "alone", "caution", "Copper or lime sulphur goes on alone: then minerals, then biology. Never in one tank.", { tagsA: ["copper", "lime-sulphur"] }),
    rule("no-lime-sulphur-pears-apricots", "not-on", "danger", "No lime sulphur on pears or apricots.", { tagsA: ["lime-sulphur"], places: PEARS_APRICOTS }),
    rule("oil-lime-sulphur", "gap", "danger", "No oil within 14 days of lime sulphur.", { tagsA: ["lime-sulphur"], tagsB: ["oil"], days: 14, bothWays: true }),
    // Biology (Rules: Sequence, Gap)
    rule("biology-copper-sulphur", "never-mix", "danger", "Never mix biology with copper or sulphur.", { tagsA: ["biology"], tagsB: COPPER_OR_SULPHUR }),
    rule("biology-after-copper", "gap", "caution", "Biology goes on 10 or more days after copper or sulphur.", { tagsA: COPPER_OR_SULPHUR, tagsB: ["biology"], days: 10 }),
    rule("citrus-feijoa-copper-biology", "gap", "caution", "Feijoa and citrus: no copper within 10 days either side of biology.", { tagsA: ["copper"], tagsB: ["biology"], days: 10, bothWays: true, places: ["citrus", "feijoa"] }),
    // Microthiol (Inputs tab, Microthiol label)
    rule("no-microthiol-pears-apricots", "not-on", "danger", "No Microthiol on pears or apricots.", { tagsA: ["wettable-sulphur"], places: PEARS_APRICOTS }),
    rule("oil-microthiol", "gap", "danger", "No oil within 21 days of Microthiol.", { tagsA: ["wettable-sulphur"], tagsB: ["oil"], days: 21, bothWays: true }),
    rule("fish-microthiol", "never-mix", "danger", "Never mix Microthiol with Biomarinus fish (fish oil, label).", { tagsA: ["wettable-sulphur"], tagsB: ["fish"] }),
    rule("fish-microthiol-gap", "gap", "danger", "Keep Biomarinus fish and Microthiol 21 days apart (label).", { tagsA: ["wettable-sulphur"], tagsB: ["fish"], days: 21, bothWays: true }),
    rule("microthiol-feed-jar-test", "never-mix", "caution", "Microthiol with a foliar feed: oil-free only, jar test first (label).", { tagsA: ["wettable-sulphur"], tagsB: ["seaweed", "humate", "metal-sulphate", "borozinc"] }),
    // Stonefruit (Rules: Stonefruit). In season dates are a starting point for Harnold to check.
    rule("stonefruit-in-season", "season", "danger", "Stonefruit: no copper or sulphur in season. Copper at leaf fall and bud swell only.", { tagsA: COPPER_OR_SULPHUR, places: ["stonefruit"], from: "09-01", to: "04-30" }),
    // Tank rules (Rules: Calcium tank, Sulphates; Inputs: K-humate, zinc, BioBit)
    rule("qualical-alone", "alone", "danger", "QualiCal Pro goes in the tank alone: no sulphates, no Borozinc.", { tagsA: ["calcium-foliar"] }),
    rule("borozinc-last", "last", "caution", "Borozinc goes in last, slowly, then top up and spray straight away.", { tagsA: ["borozinc"] }),
    rule("sulphates-with-fish-seaweed", "needs", "caution", "Metal sulphates go on with fish and seaweed.", { tagsA: ["metal-sulphate"], tagsB: ["fish", "seaweed"] }),
    rule("zinc-copper", "never-mix", "danger", "Never mix zinc with copper.", { tagsA: ["zinc"], tagsB: ["copper"] }),
    rule("k-humate-acid", "never-mix", "danger", "Never mix K-humate with Borozinc, sulphates or calcium.", { tagsA: ["k-humate"], tagsB: ["borozinc", "metal-sulphate", "calcium-foliar"] }),
    rule("bt-alkaline", "never-mix", "danger", "BioBit needs a tank that is not alkaline: never with lime sulphur.", { tagsA: ["bt"], tagsB: ["lime-sulphur"] }),
    // Places and seasons (Rules: Apple, Boron, Olives, Beehive garden)
    rule("k-humate-apple", "not-on", "danger", "No K-humate on apples (K is too high).", { tagsA: ["k-humate"], places: ["apple"] }),
    rule("ulexite-on-hold", "on-hold", "danger", "Ulexite is on hold on the orchard until the January leaf tests.", { tagsA: ["ulexite"], places: ["orchard"] }),
    rule("olives-flowering", "season", "danger", "No sprays on olives while they flower (about 15 Nov to 15 Dec).", { places: ["olive"], from: "11-15", to: "12-15" }),
    rule("beehive-garden", "not-on", "danger", "Beehive garden: compost, fish, seaweed and biology only.", { tagsA: ["metal-sulphate", "zinc", "borozinc", "copper", "calcium-foliar"], places: ["beehive"] }),
  ];
}

/** Limits from the API: label length and rates per product. */
const MAX_RATE_LABEL = 120;
const MAX_RATES = 12;

/** Rates per 100 L from the Inputs tab "Rate in use" text. Per ha, per tree and label rates give none. */
export function parseRates(text: string): SprayRate[] {
  const whole = text.trim();
  if (!whole || /suspended|deferred|withdrawn/i.test(whole)) return [];
  const per100Text = /(\/\s*100\s*L|per\s*100\s*L)/i.test(whole);
  const rates: SprayRate[] = [];
  for (const raw of whole.split(";")) {
    const segment = raw.trim();
    if (!segment || /\/\s*(ha|m2|tree)|per\s+\d*\s*(ha|tree|trees|m2)\b|per\s+\d+\s+\w+\s+trees/i.test(segment)) continue;
    // The first amount that is not a "per 100 L" heading and not a per litre rate.
    const found = [...segment.matchAll(/(\d+(?:\.\d+)?)(?:\s*to\s*(\d+(?:\.\d+)?))?\s*(mL|ml|kg|g|L)\b(?:\s*(?:\/|per)\s*(\d+)\s*L\b)?/g)].find((match) => {
      const before = segment.slice(0, match.index);
      const after = segment.slice((match.index ?? 0) + match[0].length);
      if (match[3] === "L" && /(per|\/)\s*$/i.test(before)) return false;
      return Boolean(match[4]) || !/^\s*(\/|per)\s*L\b/i.test(after);
    });
    if (!found) continue;
    const volume = found[4] ? Number(found[4]) : per100Text ? 100 : 0;
    if (!volume) continue;
    const unitWord = found[3] === "ml" ? "mL" : found[3];
    const unit = unitWord as SprayUnit;
    const first = Number(found[1]);
    const shown = `${found[1]}${found[2] ? ` to ${found[2]}` : ""} ${unit}`;
    let label = segment.replace(found[0], found[2] ? shown : "").replace(/\s*per\s*100\s*L\b/i, "").replace(/\s+/g, " ")
      .replace(/^[\s:;,.-]+|[\s:;,-]+$/g, "").trim();
    if (volume !== 100) label = `${label} (${shown} in ${volume} L)`.trim();
    rates.push({ label: label.slice(0, MAX_RATE_LABEL).trim(), amount: tidy((first * 100) / volume), unit });
    if (rates.length === MAX_RATES) break;
  }
  return rates;
}

const stem = (word: string) => word.toLowerCase().replace(/s$/, "").replace(/e$/, "");

/** The rate whose label names one of the job's places, else the first rate, else null. */
export function pickRate(rates: SprayRate[] | undefined, placeNames: string[]): SprayRate | null {
  if (!rates?.length) return null;
  const words = new Set(placeNames.flatMap((name) => name.split(/[^a-zA-Z]+/)).filter((word) => word.length > 3).map(stem));
  return rates.find((rate) => rate.label.split(/[^a-zA-Z]+/).some((word) => word.length > 3 && words.has(stem(word)))) ?? rates[0];
}

function dayNumber(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

/** Whether MM-DD is inside from..to, both included; a window may wrap the year end. */
function inWindow(day: string, from: string, to: string): boolean {
  if (!/^\d\d-\d\d$/.test(from) || !/^\d\d-\d\d$/.test(to)) return false;
  return from <= to ? day >= from && day <= to : day >= from || day <= to;
}

const has = (tags: string[], wanted: string[]) => tags.some((tag) => wanted.includes(tag));

/** A product in a mix, as the warnings see it. */
export type MixPart = { name: string; tags: string[]; approved: boolean; productId?: string } & Partial<PhRange>;

/**
 * Clashes the pH gives. A strongly alkaline product with an acid one is a stop,
 * unless a farm rule already stops that pair. K-humate with anything else needs
 * a jar test: its maker says the mix must not go below pH 6.
 */
function phWarnings(items: MixPart[], rules: SprayRule[]): MixWarning[] {
  const stopped = (a: MixPart, b: MixPart) => rules.some((rule) => rule.on && rule.kind === "never-mix" && ruleLevel(rule) === "danger"
    && ((has(a.tags, rule.tagsA) && has(b.tags, rule.tagsB)) || (has(b.tags, rule.tagsA) && has(a.tags, rule.tagsB))));
  const label = (item: MixPart) => `${item.name.trim()} (${formatPh(item.phLow, item.phHigh)})`;
  const warnings: MixWarning[] = [];
  const clashes = (item: MixPart) => items.some((other) => other !== item
    && (stopped(item, other) || (isStronglyAlkaline(item) && isAcid(other))));
  for (const alkaline of items.filter(isStronglyAlkaline)) {
    for (const acid of items.filter(isAcid)) {
      if (stopped(alkaline, acid)) continue;
      warnings.push({
        ruleId: `ph:${alkaline.name}:${acid.name}`, level: "danger",
        message: `Keep ${label(alkaline)} and ${label(acid)} in separate tanks: ${alkaline.tags.includes("lime-sulphur") ? "together they give off poisonous gas" : "alkaline and acid can turn to sludge"}.`,
      });
    }
  }
  const humate = items.find((item) => item.tags.includes("k-humate"));
  if (humate && items.length > 1 && !clashes(humate)) {
    warnings.push({ ruleId: "k-humate-ph", level: "caution", message: "K-humate with other products: jar test first, and check with a pH strip that the mix stays at pH 6 or higher." });
  }
  return warnings;
}

/** Warnings for a mix on these places on this day. Each rule gives one warning at most. */
export function mixWarnings(input: {
  items: MixPart[];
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
        fires = (!current.places.length || onPlaces(current.places)) && (
          (any(current.tagsB) && sprayedWithin(current.tagsA, current.days))
          || (current.bothWays && any(current.tagsA) && sprayedWithin(current.tagsB, current.days)));
        break;
      case "season":
        fires = items.length > 0 && (!current.tagsA.length || any(current.tagsA))
          && (!current.places.length || onPlaces(current.places)) && inWindow(date.slice(5, 10), current.from ?? "", current.to ?? "");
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
    if (fires) warnings.push({ ruleId: current.id, message: current.message, level: ruleLevel(current) });
  }
  warnings.push(...phWarnings(items, input.rules));
  const key = (name: string) => name.trim().toLowerCase();
  const same = (a: (typeof items)[number], b: (typeof items)[number]) =>
    (Boolean(a.productId) && a.productId === b.productId) || key(a.name) === key(b.name);
  const firsts = items.filter((item, i) => !items.slice(0, i).some((earlier) => same(earlier, item)));
  for (const item of firsts) {
    if (items.filter((other) => same(item, other)).length > 1) {
      warnings.push({ ruleId: `twice:${key(item.name)}`, message: `${item.name.trim()} is in the mix twice. Check the rate.`, level: "caution" });
    }
  }
  for (const item of firsts) {
    if (!item.approved) warnings.push({ ruleId: `approval:${item.name}`, message: `Check BioGro approval before use: ${item.name}.`, level: "danger" });
  }
  return warnings;
}
