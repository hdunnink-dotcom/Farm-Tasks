import type { MapFeature } from '@workspace/planner-rules';

type Spot = [lng: number, lat: number];
type Metres = [x: number, y: number];
export type NameSpot = { type: 'Feature'; geometry: { type: 'Point'; coordinates: Spot }; properties: { name: string; turn?: number } };

/** Shapes with the same name closer than this share one name. */
const TOGETHER = 250;
/** A narrow area longer than this gets its name twice. */
const LONG = 400;
const STEPS = 24;
const LAT = 111132;

const box = (points: Metres[]) => {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return { west: Math.min(...xs), east: Math.max(...xs), south: Math.min(...ys), north: Math.max(...ys) };
};

function areaOf(ring: Metres[]): number {
  let twice = 0;
  for (let i = 1; i < ring.length; i += 1) twice += ring[i - 1]![0] * ring[i]![1] - ring[i]![0] * ring[i - 1]![1];
  return Math.abs(twice / 2);
}

/** How far a point is inside an area, or minus one outside it. */
function depth(rings: Metres[][], [x, y]: Metres): number {
  let within = false;
  let nearest = Infinity;
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i += 1) {
      const [ax, ay] = ring[i - 1]!;
      const [bx, by] = ring[i]!;
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within;
      const length = (bx - ax) ** 2 + (by - ay) ** 2;
      const along = length ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0;
      nearest = Math.min(nearest, Math.hypot(x - ax - along * (bx - ax), y - ay - along * (by - ay)));
    }
  }
  return within ? nearest : -1;
}

/** The roomiest spots of an area: one, or one in each half when it is long and narrow. */
function roomiest(rings: Metres[][]): Metres[] {
  const { west, east, south, north } = box(rings[0]!);
  const tall = north - south > east - west;
  const best: Array<{ spot: Metres; room: number } | undefined> = [];
  for (let i = 0; i < STEPS; i += 1) {
    for (let j = 0; j < STEPS; j += 1) {
      const spot: Metres = [west + ((i + 0.5) / STEPS) * (east - west), south + ((j + 0.5) / STEPS) * (north - south)];
      const half = (tall ? j : i) < STEPS / 2 ? 0 : 1;
      const room = depth(rings, spot);
      if (room > (best[half]?.room ?? 0)) best[half] = { spot, room };
    }
  }
  const [first, second] = best.flatMap((found) => found ?? []).sort((a, b) => b.room - a.room);
  if (!first) return [[(west + east) / 2, (south + north) / 2]];
  const long = Math.max(east - west, north - south);
  return second && long > LONG && long > first.room * 6 ? [first.spot, second.spot] : [first.spot];
}

const lengthOf = (line: Metres[]) => line.slice(1).reduce((total, [x, y], i) => total + Math.hypot(x - line[i]![0], y - line[i]![1]), 0);

/** The middle of a line, and how far to turn a name so it reads along it. */
function middle(line: Metres[]): { spot: Metres; turn: number } {
  let left = lengthOf(line) / 2;
  for (let i = 1; i < line.length; i += 1) {
    const [ax, ay] = line[i - 1]!;
    const [bx, by] = line[i]!;
    const step = Math.hypot(bx - ax, by - ay);
    if (step && step >= left) {
      const down = (-Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
      return { spot: [ax + ((bx - ax) * left) / step, ay + ((by - ay) * left) / step], turn: down > 90 ? down - 180 : down < -90 ? down + 180 : down };
    }
    left -= step;
  }
  return { spot: line[0]!, turn: 0 };
}

/**
 * Where the names of a layer go. The map would write a shape's name again in every square tile it
 * crosses and on every piece of it, so each name gets its own spot instead.
 */
export function labelSpots(shapes: ReadonlyArray<Pick<MapFeature, 'geometry'> & { properties: { name?: string } }>): NameSpot[] {
  const found: Array<{ name: string; size: number; spots: Array<{ at: Metres; turn?: number }> }> = [];
  let wide: number | undefined;
  for (const { geometry, properties: { name } } of shapes) {
    if (!name) continue;
    const { type, coordinates } = geometry;
    const first = (coordinates as unknown[]).flat(Infinity) as number[];
    if (first.length < 2) continue;
    // One scale for the whole layer, so distances between shapes hold.
    const across = (wide ??= LAT * Math.cos((first[1]! * Math.PI) / 180));
    const metres = (points: unknown) => (points as Spot[]).map(([lng, lat]): Metres => [lng * across, lat * LAT]);
    if (type === 'Polygon' || type === 'MultiPolygon') {
      const pieces = (type === 'Polygon' ? [coordinates] : (coordinates as unknown[])).map((rings) => (rings as unknown[]).map(metres));
      const largest = pieces.reduce((a, b) => (areaOf(b[0]!) > areaOf(a[0]!) ? b : a));
      found.push({ name, size: areaOf(largest[0]!), spots: roomiest(largest).map((at) => ({ at })) });
    } else if (type === 'LineString' || type === 'MultiLineString') {
      const lines = (type === 'LineString' ? [coordinates] : (coordinates as unknown[])).map(metres);
      const longest = lines.reduce((a, b) => (lengthOf(b) > lengthOf(a) ? b : a));
      const { spot, turn } = middle(longest);
      found.push({ name, size: lengthOf(longest), spots: [{ at: spot, turn }] });
    } else {
      const points = metres(type === 'Point' ? [coordinates] : coordinates);
      found.push({ name, size: 0, spots: [{ at: points[0]! }] });
    }
  }
  const kept: Array<{ name: string; at: Metres; turn?: number }> = [];
  for (const { name, spots } of found.sort((a, b) => b.size - a.size)) {
    for (const spot of spots) {
      if (!kept.some((other) => other.name === name && Math.hypot(other.at[0] - spot.at[0], other.at[1] - spot.at[1]) < TOGETHER)) kept.push({ name, ...spot });
    }
  }
  return kept.map(({ name, at: [x, y], turn }) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [x / wide!, y / LAT] }, properties: { name, ...(turn === undefined ? {} : { turn }) } }));
}
