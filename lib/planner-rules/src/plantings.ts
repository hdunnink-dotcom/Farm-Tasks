/** What a check can find that an area needs, with the job it asks for. */
export const CHECK_NEEDS = {
  needsRelease: { label: "Hand release", job: "Hand release", workType: "Hand release" },
  needsWeedwack: { label: "Weedwack", job: "Weedwack", workType: "Weed control" },
  needsSpray: { label: "Spray", job: "Spray weeds in", workType: "Weed control" },
  needsWeeding: { label: "Weed removal", job: "Remove weeds from", workType: "Weed control" },
  needsOther: { label: "Other", job: "Look after", workType: "Weed control" },
} as const;
export type CheckNeed = keyof typeof CHECK_NEEDS;
export const isCheckNeed = (kind: string): kind is CheckNeed => Object.hasOwn(CHECK_NEEDS, kind);

export const PLANT_MARK_KINDS = ["released", "part", "planted", "partPlanted", "unplanted", "good", "needsRelease", "needsWeedwack", "needsSpray", "needsWeeding", "needsOther"] as const;

/** Plants of one kind that really went in. */
export type PlantCount = { name: string; common: string; plants: number };

/** Something done, or said, about one planting area. */
export type PlantMark = {
  id: string; placeId: string; kind: (typeof PLANT_MARK_KINDS)[number];
  /** The day the work was done. */
  day: string; note: string;
  /** What went in that day, when somebody filled it in. */
  counts?: PlantCount[];
  /** Who ticked it. Empty when it comes from a job. */
  byId: string; byName: string;
  /** The hand release job it finished, or came from. For a check: the job made for it. */
  taskId: string;
  /** The job made for a check is finished. */
  taskDone?: boolean;
  /** Worked out from a job, so there is no tick to take off. */
  fromJob: boolean;
  /** When it was written down. */
  at: string;
};

export type ReleaseState = "done" | "part" | "planned" | "todo" | "new";

/** Until somebody starts a round, it runs from this spring. */
export const FIRST_ROUND = "2026-09-01";

const latest = (marks: PlantMark[]) => marks.reduce<PlantMark | undefined>((last, mark) => (!last || mark.at > last.at ? mark : last), undefined);
/** The last thing said in the app about being planted, if anything. */
export const plantedMark = (marks: PlantMark[]) => latest(marks.filter(({ kind }) => kind === "planted" || kind === "unplanted"));

/** Atlas says what is planted, until somebody says otherwise in the app. */
export function isPlantedNow(inAtlas: boolean, marks: PlantMark[]): boolean {
  const said = plantedMark(marks);
  return said ? said.kind === "planted" : inAtlas;
}

/** The planting days that count: those since somebody last said it is not planted. */
function plantingDays(marks: PlantMark[]): PlantMark[] {
  const off = latest(marks.filter(({ kind }) => kind === "unplanted"));
  return marks.filter(({ kind, at }) => (kind === "planted" || kind === "partPlanted") && (!off || at > off.at));
}

/** Some plants are in, the rest is still to come. */
export const isPartPlanted = (inAtlas: boolean, marks: PlantMark[]) => !isPlantedNow(inAtlas, marks) && plantingDays(marks).length > 0;

/** Every kind once with its plants together, most first. */
export function addCounts<T extends PlantCount>(list: T[]): T[] {
  const total = new Map<string, T>();
  for (const item of list) total.set(item.name, { ...item, plants: (total.get(item.name)?.plants ?? 0) + item.plants });
  return [...total.values()].sort((a, b) => b.plants - a.plants || a.name.localeCompare(b.name));
}

/** What really went in, all planting days together. */
export const plantedCounts = (marks: PlantMark[]): PlantCount[] => addCounts(plantingDays(marks).flatMap(({ counts }) => counts ?? []));

/** How a planted area stands in the hand release round that started on `from`. */
export function releaseState({ marks, year, from, planned }: { marks: PlantMark[]; year: number; from: string; /** A release job has a day. */ planned: boolean }): ReleaseState {
  const since = new Set(marks.filter(({ day }) => day >= from).map(({ kind }) => kind));
  if (since.has("released")) return "done";
  if (since.has("part")) return "part";
  const planted = plantedMark(marks);
  if (planted?.kind === "planted" ? planted.day >= from : year > Number(from.slice(0, 4))) return "new";
  return planned ? "planned" : "todo";
}

/** The planting winter ahead: this year's until August, then next year's. */
export function plantingSeason(today: string): number {
  return Number(today.slice(0, 4)) + (today.slice(5, 7) >= "09" ? 1 : 0);
}

export type CheckState = "due" | "work" | "planned" | "good";

/** Every planted area is looked at twice a year: from September, and from March. */
export function checkRound(today: string): { from: string; until: string; name: string } {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  if (month >= 3 && month <= 8) return { from: `${year}-03-01`, until: `${year}-08-31`, name: `Autumn ${year}` };
  const spring = month >= 9 ? year : year - 1;
  return { from: `${spring}-09-01`, until: new Date(Date.UTC(spring + 1, 2, 0)).toISOString().slice(0, 10), name: `Spring ${spring}` };
}

/** One check asks for one job, whoever makes it. */
export const checkJobId = (markId: string) => `check-${markId}`;

/** How an area stands in the check round that started on `from`, and the check that says so. */
export function checkState({ marks, from, jobOf }: { marks: PlantMark[]; from: string; /** The job made for a check. */ jobOf: (mark: PlantMark) => "none" | "open" | "done" }): { state: CheckState; mark?: PlantMark } {
  const mark = marks.filter(({ kind, day }) => day >= from && (kind === "good" || isCheckNeed(kind)))
    .reduce<PlantMark | undefined>((last, item) => (!last || item.day > last.day || (item.day === last.day && item.at > last.at) ? item : last), undefined);
  if (!mark) return { state: "due" };
  if (mark.kind === "good") return { state: "good", mark };
  const job = jobOf(mark);
  const released = mark.kind === "needsRelease" && marks.some(({ kind, day }) => kind === "released" && day >= mark.day);
  if (job === "done" || released) return { state: "good", mark };
  return { state: job === "open" ? "planned" : "work", mark };
}
