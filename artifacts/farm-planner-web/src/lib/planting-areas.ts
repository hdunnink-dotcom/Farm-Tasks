import type { FarmTask, Place, PlantCount, PlantMark, TaskInput } from '@workspace/api-client-react';
import { CHECK_NEEDS, checkJobId, checkRound, checkState, geometryBounds, isCheckNeed, isPartPlanted, isPlantedNow, plantedCounts, plantingSeason, releaseState, taskDays, type CheckNeed, type CheckState, type MapFeature, type ReleaseState } from '@workspace/planner-rules';

export type PlantingArea = {
  /** The place on the farm map. */
  id: string; name: string; year: number;
  kinds: string[]; plants: number; shapes: MapFeature[];
  planted: boolean; /** Some plants are in, the rest is still to come. */ partPlanted: boolean; state: ReleaseState;
  /** What really went in, most first. Empty when nobody filled it in. */
  counts: PlantCount[];
  /** The check twice a year, and what it found. */
  check: { state: CheckState; mark?: PlantMark };
  /** Where a job for this area goes on the map. */
  spot: { latitude: number; longitude: number } | null;
  /** Newest first. */
  marks: PlantMark[];
  /** The next day a release job is planned, or "". */
  plannedDay: string;
  /** Open jobs for this area, soonest first. */
  jobs: FarmTask[];
  /** The open release job for this area alone: releasing the area finishes it. */
  releaseJob?: FarmTask;
};
export type AreaView = 'release' | 'planting' | 'check';

const DAY = new Intl.DateTimeFormat('en-NZ', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
export const dayText = (date: string) => DAY.format(new Date(`${date}T00:00:00Z`));
export const plantsText = (plants: number) => (plants ? `${plants.toLocaleString('en-NZ')} ${plants === 1 ? 'plant' : 'plants'}` : '');

const zoneKey = (year: unknown, name: unknown) => `${year}|${String(name).trim().toLowerCase()}`;

/** The whole area's plants, which its card carries when there are several zones. */
function plantsOf(shapes: MapFeature[]): number {
  const row = (shape: MapFeature, label: string) => Number(shape.properties.details?.find(([name]) => name === label)?.[1].match(/^[\d,]+(?= plant|$)/)?.[0].replace(/,/g, '') ?? 0);
  return Math.max(0, ...shapes.map((shape) => row(shape, 'Whole area'))) || shapes.reduce((sum, shape) => sum + row(shape, 'Plants'), 0);
}

function spotOf({ latitude, longitude }: Place, shapes: MapFeature[]): PlantingArea['spot'] {
  if (latitude !== null && longitude !== null) return { latitude, longitude };
  const box = geometryBounds(shapes.map(({ geometry }) => geometry));
  return box && { latitude: (box[1] + box[3]) / 2, longitude: (box[0] + box[2]) / 2 };
}

/** Every planting area on the map with how it stands, by year and name. */
export function plantingAreas({ features, places, marks, jobs, from, today }: { features: MapFeature[]; places: Place[]; marks: PlantMark[]; jobs: FarmTask[]; /** When the release round started. */ from: string; today: string }): PlantingArea[] {
  const zones = new Map<string, MapFeature[]>();
  for (const feature of features) {
    const key = zoneKey(feature.properties.year, feature.properties.name);
    zones.set(key, [...(zones.get(key) ?? []), feature]);
  }
  const round = checkRound(today);
  const jobOf = ({ id, taskId, taskDone }: PlantMark) => {
    // A job made just now is on this phone before the server says so.
    const job = jobs.find((item) => item.id === checkJobId(id));
    return (job ? job.done : taskDone) ? 'done' : job || taskId ? 'open' : 'none';
  };
  const next = (job: FarmTask) => taskDays(job).find((day) => day >= today) ?? '';
  return places.filter((place) => place.group === 'Plantings' && !place.hidden).map((place): PlantingArea => {
    const shapes = zones.get(zoneKey(place.subgroup, place.name)) ?? [];
    const mine = marks.filter(({ placeId }) => placeId === place.id).sort((a, b) => b.day.localeCompare(a.day));
    const open = jobs.filter((job) => !job.done && job.placeIds?.includes(place.id)).sort((a, b) => (next(a) || '9999').localeCompare(next(b) || '9999'));
    const releases = open.filter((job) => job.workType === 'Hand release');
    const plannedDay = releases.map(next).find(Boolean) ?? '';
    const year = Number(place.subgroup) || 0;
    const inAtlas = shapes.length > 0 && shapes.every(({ properties }) => properties.status === 'Planted');
    return {
      id: place.id, name: place.name, year, shapes, marks: mine, plannedDay, jobs: open, plants: plantsOf(shapes),
      kinds: [...new Set(shapes.flatMap(({ properties }) => (properties.kind ? [properties.kind] : [])))],
      planted: isPlantedNow(inAtlas, mine), partPlanted: isPartPlanted(inAtlas, mine), counts: plantedCounts(mine),
      state: releaseState({ marks: mine, year, from, planned: Boolean(plannedDay) }),
      releaseJob: releases.find((job) => job.placeIds?.length === 1),
      check: checkState({ marks: mine, from: round.from, jobOf }), spot: spotOf(place, shapes),
    };
  }).sort((a, b) => a.year - b.year || a.name.localeCompare(b.name, 'en-NZ', { numeric: true }));
}

export const areasToRelease = (areas: PlantingArea[]) => areas.filter(({ planted }) => planted);
/** What is still to plant, with this season's planted areas to see how far it is. */
export const areasToPlant = (areas: PlantingArea[], today: string) => areas.filter(({ planted, year }) => !planted || year >= plantingSeason(today));

export const RELEASE_LOOK: Record<ReleaseState, { label: string; color: string }> = {
  todo: { label: 'To do', color: '#c53030' }, planned: { label: 'In the plan', color: '#2b6cb0' }, part: { label: 'Partly done', color: '#dd9a1f' },
  done: { label: 'Released', color: '#2f855a' }, new: { label: 'Just planted', color: '#6b7280' },
};
export const CHECK_LOOK: Record<CheckState, { label: string; color: string }> = {
  due: { label: 'Check due', color: '#dd9a1f' }, work: { label: 'Needs work', color: '#c53030' }, planned: { label: 'Job made', color: '#2b6cb0' }, good: { label: 'Good', color: '#2f855a' },
};
export const PLANTED_COLOR = RELEASE_LOOK.done.color;
export const PART_PLANTED_COLOR = '#84cc16';
const YEAR_COLORS = ['#b7791f', '#2b6cb0', '#8e44ad', '#b83280', '#0f766e'];
export const yearColor = (year: number) => YEAR_COLORS[Math.abs(year - 2027) % YEAR_COLORS.length]!;

export function areaColor(area: PlantingArea, view: AreaView): string {
  if (view === 'release') return RELEASE_LOOK[area.state].color;
  if (view === 'check') return CHECK_LOOK[area.check.state].color;
  return area.planted ? PLANTED_COLOR : area.partPlanted ? PART_PLANTED_COLOR : yearColor(area.year);
}

/** Together, what really went in. */
export const plantsIn = ({ counts }: PlantingArea) => counts.reduce((sum, { plants }) => sum + plants, 0);

/** How the planting of an area stands, with how many are in when that is known. */
export function plantedText(area: PlantingArea): string {
  if (!area.planted && !area.partPlanted) return `To plant ${area.year}`;
  const many = plantsIn(area);
  const text = area.planted ? 'Planted' : 'Partly planted';
  if (!many) return text;
  return `${text}, ${area.plants && area.plants !== many ? `${many.toLocaleString('en-NZ')} of ${plantsText(area.plants)}` : plantsText(many)}`;
}

/** How the release of an area stands, with its day. */
export function stateText({ state, marks, plannedDay }: PlantingArea): string {
  const last = (...kinds: string[]) => marks.find(({ kind }) => kinds.includes(kind))?.day;
  if (state === 'done') return `Released ${dayText(last('released')!)}`;
  if (state === 'part') return `Partly done ${dayText(last('part')!)}`;
  const before = last('released', 'part');
  if (state === 'planned') return `Planned ${dayText(plannedDay)}`;
  return state === 'todo' && before ? `To do, last ${dayText(before)}` : RELEASE_LOOK[state].label;
}

const needName = (kind: CheckNeed) => CHECK_NEEDS[kind].label.toLowerCase();
export const needText = (kind: CheckNeed) => (kind === 'needsOther' ? 'needs something else' : `needs ${needName(kind)}`);

/** What the check of this round found, with its day. */
export function checkText({ check: { state, mark } }: PlantingArea): string {
  if (!mark) return CHECK_LOOK.due.label;
  const day = dayText(mark.day);
  if (!isCheckNeed(mark.kind)) return `Good, checked ${day}`;
  if (state === 'good') return `Good, ${needName(mark.kind)} done after the check of ${day}`;
  if (state === 'planned') return `Job made for ${mark.kind === 'needsOther' ? 'this' : needName(mark.kind)}, checked ${day}`;
  const text = needText(mark.kind);
  return `${text[0]!.toUpperCase()}${text.slice(1)}, checked ${day}`;
}

/** The job a check asks for, on its area. Who and when is for the manager to fill in. */
export function checkJob(area: PlantingArea): (TaskInput & { clientTaskId: string }) | null {
  const { mark } = area.check;
  if (!mark || !isCheckNeed(mark.kind)) return null;
  const { job, workType } = CHECK_NEEDS[mark.kind];
  return {
    clientTaskId: checkJobId(mark.id), task: `${job} ${area.name}`, group: 'Gullies & Natives', workType, urgency: 'Medium',
    placeIds: [area.id], location: area.name, latitude: area.spot?.latitude ?? null, longitude: area.spot?.longitude ?? null, notes: mark.note,
  };
}
