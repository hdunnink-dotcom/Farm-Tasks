export const PLANT_MARK_KINDS = ["released", "part", "planted", "unplanted"] as const;

/** Something done, or said, about one planting area. */
export type PlantMark = {
  id: string; placeId: string; kind: (typeof PLANT_MARK_KINDS)[number];
  /** The day the work was done. */
  day: string; note: string;
  /** Who ticked it. Empty when it comes from a job. */
  byId: string; byName: string;
  /** The hand release job it finished, or came from. */
  taskId: string;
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
