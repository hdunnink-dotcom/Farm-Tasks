/** Compares shapes by laying a grid of points over them. Good to a percent or two, which is plenty for a card. */
import type { AtlasGeometry, AtlasShape } from "./shapes";

type Point = [number, number];
type Ring = Point[];
type Polygon = [Ring, ...Ring[]];

const METRES = 111_320;

export const polygons = (geometry: AtlasGeometry | null | undefined): Polygon[] => (geometry?.type === "Polygon" ? [geometry.coordinates as Polygon] : geometry?.type === "MultiPolygon" ? (geometry.coordinates as Polygon[]) : []);

function inRing(ring: Ring, x: number, y: number): boolean {
  let within = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) within = !within;
  }
  return within;
}

const boxes = new WeakMap<Ring, [number, number, number, number]>();
function boxOf(ring: Ring): [number, number, number, number] {
  const known = boxes.get(ring);
  if (known) return known;
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  const box: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  boxes.set(ring, box);
  return box;
}
function near(ring: Ring, x: number, y: number): boolean {
  const box = boxOf(ring);
  return x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3];
}

const inPolygon = (rings: Polygon, x: number, y: number): boolean => near(rings[0], x, y) && inRing(rings[0], x, y) && !rings.some((hole, index) => index > 0 && near(hole, x, y) && inRing(hole, x, y));

export const inside = (geometry: AtlasGeometry | null, [x, y]: Point): boolean => polygons(geometry).some((rings) => inPolygon(rings, x, y));

const squeeze = (lat: number) => Math.cos((lat * Math.PI) / 180);

/** Square metres. */
export function areaOf(geometry: AtlasGeometry | null): number {
  const ring = (points: Ring) => {
    const [x0, y0] = points[0]!;
    const across = METRES * squeeze(y0);
    let sum = 0;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) sum += (points[j]![0] - x0) * (points[i]![1] - y0) - (points[i]![0] - x0) * (points[j]![1] - y0);
    return Math.abs(sum / 2) * across * METRES;
  };
  return polygons(geometry).reduce((sum, [edge, ...holes]) => sum + ring(edge) - holes.reduce((cut, hole) => cut + ring(hole), 0), 0);
}

/** Metres along a line. */
export function lengthOf(geometry: AtlasGeometry | null): number {
  const lines = geometry?.type === "LineString" ? [geometry.coordinates as Ring] : geometry?.type === "MultiLineString" ? (geometry.coordinates as Ring[]) : [];
  return lines.reduce((sum, line) => sum + line.slice(1).reduce((part, [x, y], i) => part + Math.hypot((x - line[i]![0]) * squeeze(y), y - line[i]![1]) * METRES, 0), 0);
}

/** Points spread evenly over a shape, about 2000 for a small one and never closer than half a metre. */
export function pointsIn(geometry: AtlasGeometry | null): Point[] {
  const step = Math.min(5, Math.max(0.5, Math.sqrt(areaOf(geometry) / 2000))) / METRES;
  const points: Point[] = [];
  for (const polygon of polygons(geometry)) {
    const [west, south, east, north] = boxOf(polygon[0]);
    const wide = step / squeeze(south);
    for (let x = west + wide / 2; x < east; x += wide) {
      for (let y = south + step / 2; y < north; y += step) if (inPolygon(polygon, x, y)) points.push([x, y]);
    }
  }
  return points;
}

/** How much of the points each label covers, biggest first: [["Silt loam", 0.8], ["Clay", 0.2]]. */
export function sharesOf(points: Point[], features: AtlasShape[], labelOf: (properties: Record<string, unknown>) => string): Array<[string, number]> {
  const counts = new Map<string, number>();
  if (!points.length) return [];
  // Only the parts near these points: a soil or slope layer has hundreds.
  const [west, south, east, north] = boxOf(points);
  const nearby = features.flatMap(({ geometry, properties }) => polygons(geometry).flatMap((rings) => {
    const box = boxOf(rings[0]);
    return box[0] <= east && box[2] >= west && box[1] <= north && box[3] >= south ? [{ rings, label: labelOf(properties ?? {}) }] : [];
  }));
  for (const [x, y] of points) {
    const label = nearby.find(({ rings }) => inPolygon(rings, x, y))?.label;
    if (label === undefined) continue;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].map(([label, count]): [string, number] => [label, count / points.length]).sort((a, b) => b[1] - a[1]);
}

/** Points along a line, no more than five metres apart. */
export function pointsAlong(geometry: AtlasGeometry | null): Point[] {
  const lines = geometry?.type === "LineString" ? [geometry.coordinates as Ring] : geometry?.type === "MultiLineString" ? (geometry.coordinates as Ring[]) : [];
  return lines.flatMap((line) => line.flatMap((to, i): Point[] => {
    const from = line[i - 1];
    if (!from) return [to];
    const steps = Math.ceil(lengthOf({ type: "LineString", coordinates: [from, to] }) / 5) || 1;
    return Array.from({ length: steps }, (_, n): Point => [from[0] + ((to[0] - from[0]) * (n + 1)) / steps, from[1] + ((to[1] - from[1]) * (n + 1)) / steps]);
  }));
}

/** Inside a shape, or within about this many metres of it. */
export const closeTo = (geometry: AtlasGeometry | null, [x, y]: Point, metres: number): boolean => {
  const up = metres / METRES;
  return [-1, 0, 1].some((a) => [-1, 0, 1].some((b) => inside(geometry, [x + (a * up) / squeeze(y), y + b * up])));
};
