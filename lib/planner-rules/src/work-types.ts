/**
 * Main category and type of work: one set of names for jobs, hours and the
 * budget sheet. The farm's own lists live in Settings; these are the standard ones.
 */
export const DEFAULT_WORK_TYPES: Readonly<Record<string, readonly string[]>> = {
  "Farm management": [
    "General admin", "Budget and reporting", "Staff and contractor coordination", "Planning and mapping",
    "BioGro records and audit", "Ordering and supplies", "Meetings",
  ],
  "Gullies & Natives": [
    "Planting", "Hand release", "Weed control", "Guards, mats and stakes", "Survival check and replacements",
    "Trapping and pest control", "Track work",
  ],
  Orchards: [
    "Pruning", "Spraying", "Ground application", "Mowing and mulching", "Tree care", "Scouting and monitoring",
    "Planting and replacements", "Harvest", "Irrigation",
  ],
  "Property & Grounds": [
    "Building repair", "Fence repair", "Water system upkeep", "Track and driveway upkeep", "Gardens and mowing",
    "Machinery and vehicle upkeep", "Yard and storage tidy", "Stock and pasture", "Dump runs",
  ],
  Firewood: ["Cutting", "Splitting and stacking", "Deliveries"],
  Projects: [
    "New fencing and yards", "Driveways", "Wetland and water security", "Solar farm", "Digger work",
    "Silvopasture trial", "Meat venture", "Pommeau", "Equipment",
  ],
  Others: ["Training and courses", "Visitors and wwoofers", "Other"],
  Yurts: ["Workshop", "Quotes and emails", "Delivery and setup"],
};

export const MAIN_CATEGORIES: readonly string[] = Object.keys(DEFAULT_WORK_TYPES);
export const DEFAULT_CATEGORY = "Farm management";

/** Hours in this category never go to the farm budget. */
export const NOT_IN_BUDGET: readonly string[] = ["Yurts"];

const OLD_NAMES: Readonly<Record<string, string>> = {
  admin: "Farm management", administration: "Farm management", compliance: "Farm management", "classroom bookings": "Farm management",
  "farm work": "Farm management", "farm managment": "Farm management", "staff meetings": "Farm management",
  gully: "Gullies & Natives", gullies: "Gullies & Natives", "gully mainenance": "Gullies & Natives", "gully maintenance": "Gullies & Natives",
  "gullies and natives": "Gullies & Natives", "natives maintenance": "Gullies & Natives", "natives prep/planting": "Gullies & Natives",
  plant: "Gullies & Natives", planting: "Gullies & Natives", trap: "Gullies & Natives", trapping: "Gullies & Natives", "pest control": "Gullies & Natives",
  orchard: "Orchards", "orchard management": "Orchards",
  maintenance: "Property & Grounds", "property maintenance": "Property & Grounds", "property and grounds": "Property & Grounds",
  repair: "Property & Grounds", repairs: "Property & Grounds", "pasture management": "Property & Grounds",
  meat: "Projects", pommeu: "Projects", pommeau: "Projects", "new projects exploration": "Projects", "water system": "Projects",
  wwoofers: "Others", yurt: "Yurts",
  ...Object.fromEntries(MAIN_CATEGORIES.map((name) => [name.toLowerCase(), name])),
};

/** The name in use now for a category: old names are changed, any other name is kept. */
export function currentCategory(value: string): string {
  const name = value.trim().replace(/\s+/g, " ");
  return OLD_NAMES[name.toLowerCase()] ?? name;
}

/** Whether this is a main category or an old name for one. */
export function isKnownCategory(value: string): boolean {
  return Object.hasOwn(OLD_NAMES, value.trim().replace(/\s+/g, " ").toLowerCase());
}

export type WorkTypeLists = Readonly<Record<string, readonly string[]>>;

/** The types of work for a category: the farm's own list, or the standard one. */
export function workTypesFor(category: string, lists: WorkTypeLists = {}): readonly string[] {
  if (Object.hasOwn(lists, category)) return lists[category];
  return Object.hasOwn(DEFAULT_WORK_TYPES, category) ? DEFAULT_WORK_TYPES[category] : [];
}

const word = (pattern: string) => new RegExp(`\\b(?:${pattern})\\b`, "i");
const starts = (pattern: string) => new RegExp(`^(?:${pattern})\\b`, "i");

const ORDERING = starts("order|re-?order|buy|purchase");
const OFFICE = starts("send|reply|replay|email|e-?mail|call|phone|ring|book|confirm|draft|ask|contact|arrange|schedule|finali[sz]e|research|check ?-?in with|print|make (?:a |the )?(?:\\w+ )?plan|record|follow up");

/** Whether words are about the yurt business, which is not the farm's. */
export const aboutYurts = (text: string): boolean => /yurt/i.test(text);

/** Read top to bottom; the first match gives the category when none is picked. */
const CATEGORY_WORDS: ReadonlyArray<readonly [RegExp, string]> = [
  [word("yurts?|lattice|rafters?"), "Yurts"],
  [starts("(?:home )?garden"), "Orchards"],
  [ORDERING, "Farm management"],
  [OFFICE, "Farm management"],
  [word("invoices?|budget|audit|meeting|payroll|timesheets?|bio-?gro (?:records?|diary|approval)"), "Farm management"],
  [word("fire ?wood|log splitter|split (?:logs|wood)"), "Firewood"],
  [word("beavers?|dams?|wetland|solar|silvopasture|digger|pommeau|distill\\w*|abattoir|meat"), "Projects"],
  [word("(?:new|build|upgrade) (?:the )?(?:fence|fencing|yards?|drive ?way)|yards? upgrade"), "Projects"],
  [word("apples?|orchards?|stone ?fruit|citrus|lemons?|olives?|grapes?|feijoas?|raspberr\\w*|apricots?|plums?|peach\\w*|codling|bud|green tip|petal fall|shot ?hole|foliar|prun\\w+|scab|figs?|pears?|potato(?:es)?|soil samples?|seaweed|contego"), "Orchards"],
  [word("gull(?:y|ies)|natives?|releas(?:e|ing)|gorse|broom|blackberr\\w*|old man'?s beard|traps?|trapping|wasps?|baits?|possums?|stoats?|rats?|dag ?mats?|tree guards?|plant(?:s|ing)?|tagasaste|tree lucerne"), "Gullies & Natives"],
  [word("fences?|fencing|gates?|troughs?|water ?lines?|water|pipes?|pumps?|tanks?|leaks?|sheds?|roof|gutters?|lawns?|gardens?|drive ?ways?|tracks?|weed(?:s|ing)?|mowers?|mow|utes?|trailers?|tractor|wof|sheep|ewes?|(?:pre-?)?lamb\\w*|cattle|cows?|rams?|graz\\w+|shear\\w*|pasture|paddocks?|tidy|storage|dump|painting|repairs?"), "Property & Grounds"],
  [word("first aid|course|training|wwoofers?|visitors?"), "Others"],
];

/** Per category, read top to bottom. */
const TYPE_WORDS: Readonly<Record<string, ReadonlyArray<readonly [RegExp, string]>>> = {
  "Farm management": [
    [ORDERING, "Ordering and supplies"],
    [word("bio-?gro|audit|organic certificat\\w+"), "BioGro records and audit"],
    [word("invoices?|budget|quotes?|payroll|timesheets?|report"), "Budget and reporting"],
    [word("meeting|zoom"), "Meetings"],
    [word("staff|crew|employ\\w*|contractors?|roster|agreement"), "Staff and contractor coordination"],
    [starts("send|reply|replay|email|e-?mail|call|phone|ring|book|confirm|draft|ask|contact|arrange|schedule|print|check ?-?in with|follow up"), "General admin"],
    [word("plan|planning|maps?|mapping|research"), "Planning and mapping"],
  ],
  "Gullies & Natives": [
    [word("survival|replacements?|dead plants?"), "Survival check and replacements"],
    [word("releas(?:e|ing)"), "Hand release"],
    [word("traps?|trapping|wasps?|baits?|possums?|stoats?|rats?"), "Trapping and pest control"],
    [word("guards?|dag ?mats?|mats?|stakes?|staking"), "Guards, mats and stakes"],
    [word("gorse|broom|blackberr\\w*|old man'?s beard|weeds?|weeding|weed ?mat|weed-?whack\\w*|spray\\w*"), "Weed control"],
    [word("plant(?:s|ing)?|tagasaste|tree lucerne"), "Planting"],
    [word("tracks?|culverts?"), "Track work"],
  ],
  Orchards: [
    [word("prun\\w+|leaf pluck\\w*"), "Pruning"],
    [word("harvest\\w*|pick(?:ing)?|juic\\w+|lift"), "Harvest"],
    [word("codling|scout\\w*|monitor\\w*|traps?|leaf tests?|soil tests?|samples?|tissue tests?|inspect\\w*|rust check"), "Scouting and monitoring"],
    [word("spray\\w*|foliar|copper|sulphur|bud|green tip|petal fall|shot ?hole|scab|seaweed|contego|calcium|winter oil"), "Spraying"],
    [word("lime|dolomite|gypsum|compost|mussel meal|drench\\w*|fertili[sz]\\w+|soil feed|biology feed|ground application|blood and bone|worm castings"), "Ground application"],
    [word("mow\\w*|mulch\\w*|wood ?chips?|weeds?|weeding"), "Mowing and mulching"],
    [word("irrigat\\w+|water\\w*|drippers?"), "Irrigation"],
    [word("tie|tying|ties|stak\\w+|guards?|dag ?mats?|trellis|train\\w*|graft\\w*|thin\\w*"), "Tree care"],
    [word("plant(?:s|ing)?|replacements?|sow(?:ing)?"), "Planting and replacements"],
  ],
  "Property & Grounds": [
    [word("dump"), "Dump runs"],
    [word("fences?|fencing|gates?"), "Fence repair"],
    [word("troughs?|water ?lines?|water|pipes?|pumps?|tanks?|leaks?"), "Water system upkeep"],
    [word("mowers?|utes?|trailers?|tractor|wof|side by side|chainsaws?|machinery|vehicles?"), "Machinery and vehicle upkeep"],
    [word("sheep|ewes?|(?:pre-?)?lamb\\w*|cattle|cows?|rams?|graz\\w+|shear\\w*|pasture|drench"), "Stock and pasture"],
    [word("lawns?|gardens?|mow\\w*|weeds?|weeding|hedges?"), "Gardens and mowing"],
    [word("drive ?ways?|tracks?|car ?park|potholes?|gravel"), "Track and driveway upkeep"],
    [word("storage|yard|tidy|clean\\w*"), "Yard and storage tidy"],
    [word("sheds?|roof|gutters?|house|doors?|windows?|paint\\w*|building|plumb\\w*|electric\\w*"), "Building repair"],
  ],
  Firewood: [
    [word("deliver\\w*"), "Deliveries"],
    [word("split\\w*|stack\\w*"), "Splitting and stacking"],
    [word("cut\\w*|fell\\w*|logs?|chainsaw"), "Cutting"],
  ],
  Projects: [
    [word("beavers?|dams?|wetland|ponds?|well"), "Wetland and water security"],
    [word("solar"), "Solar farm"],
    [word("silvopasture"), "Silvopasture trial"],
    [word("meat|abattoir|butcher"), "Meat venture"],
    [word("pommeau|distill\\w*|barrels?"), "Pommeau"],
    [word("drive ?ways?"), "Driveways"],
    [word("fences?|fencing|yards?|gates?"), "New fencing and yards"],
    [word("digger|mulcher"), "Digger work"],
    [word("diesel tank|petrol tank|equipment"), "Equipment"],
  ],
  Others: [
    [word("first aid|course|training"), "Training and courses"],
    [word("wwoofers?|visitors?"), "Visitors and wwoofers"],
  ],
  Yurts: [
    [word("e-?mails?|quotes?|repl(?:y|ay)|invoices?"), "Quotes and emails"],
    [word("deliver\\w*|set ?up|install\\w*"), "Delivery and setup"],
    [word("yurts?|lattice|rafters?|covers?|domes?|ring"), "Workshop"],
  ],
};

export type WorkSuggestion = { category: string; workType: string };

/**
 * The category and type of work a job's words point to. A picked category is
 * kept, and only its own types are offered. Blank when nothing fits.
 */
export function suggestWork(
  job: { title: string; location?: string; category?: string },
  farm: { categories?: readonly string[]; workTypes?: WorkTypeLists } = {},
): WorkSuggestion {
  const title = job.title.trim();
  const text = `${title} ${job.location ?? ""}`;
  const categories = farm.categories ?? MAIN_CATEGORIES;
  const category = job.category
    ? currentCategory(job.category)
    : CATEGORY_WORDS.find(([words, name]) => categories.includes(name) && (words.source.startsWith("^") ? words.test(title) : words.test(text)))?.[1] ?? "";
  if (!category) return { category: "", workType: "" };
  const allowed = workTypesFor(category, farm.workTypes);
  const rules = TYPE_WORDS[category] ?? [];
  // The title says what is done; the location only helps when the title does not.
  const match = rules.find(([words]) => words.test(title)) ?? (job.location ? rules.find(([words]) => !words.source.startsWith("^") && words.test(job.location!)) : undefined);
  return { category, workType: match && allowed.includes(match[1]) ? match[1] : "" };
}

/** Categories new jobs used to start on, so many jobs were left there by accident. */
const OLD_DEFAULTS: readonly string[] = ["Orchards", "Farm management"];

/**
 * The category and type of work for a job made before these lists. The old
 * category is renamed. A job left on an old default moves when its words point
 * somewhere else and fit nothing where it is.
 */
export function sortOldJob(job: { title: string; location?: string; category: string }): WorkSuggestion {
  const kept = suggestWork(job);
  if (!OLD_DEFAULTS.includes(kept.category)) return kept;
  const free = suggestWork({ title: job.title, location: job.location });
  const named = /\byurts?\b/i.test(job.title) || (/\bgull(?:y|ies)\b/i.test(job.title) && kept.category === "Orchards");
  return free.category && free.category !== kept.category && (named || !kept.workType) ? free : kept;
}
