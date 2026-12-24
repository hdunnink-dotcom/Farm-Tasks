/** Compares shapes by laying a grid of points over them. Good to a percent or two, which is plenty for a card. */
const METRES = 111_320;

export const polygons = (geometry) => (geometry?.type === "Polygon" ? [geometry.coordinates] : geometry?.type === "MultiPolygon" ? geometry.coordinates : []);

function inRing(ring, x, y) {
  let within = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within;
  }
  return within;
}

const boxes = new WeakMap();
function boxOf(ring) {
  if (!boxes.has(ring)) {
    const xs = ring.map(([x]) => x);
    const ys = ring.map(([, y]) => y);
    boxes.set(ring, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
  }
  return boxes.get(ring);
}
function near(ring, x, y) {
  const [west, south, east, north] = boxOf(ring);
  return x >= west && x <= east && y >= south && y <= north;
}

export const inside = (geometry, [x, y]) => polygons(geometry).some(([edge, ...holes]) => near(edge, x, y) && inRing(edge, x, y) && !holes.some((hole) => inRing(hole, x, y)));

const squeeze = (lat) => Math.cos((lat * Math.PI) / 180);

/** Square metres. */
export function areaOf(geometry) {
  const ring = (points) => {
    const across = METRES * squeeze(points[0][1]);
    const [x0, y0] = points[0];
    let sum = 0;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) sum += (points[j][0] - x0) * (points[i][1] - y0) - (points[i][0] - x0) * (points[j][1] - y0);
    return Math.abs(sum / 2) * across * METRES;
  };
  return polygons(geometry).reduce((sum, [edge, ...holes]) => sum + ring(edge) - holes.reduce((cut, hole) => cut + ring(hole), 0), 0);
}

/** Metres along a line. */
export function lengthOf(geometry) {
  const lines = geometry?.type === "LineString" ? [geometry.coordinates] : geometry?.type === "MultiLineString" ? geometry.coordinates : [];
  return lines.reduce((sum, line) => sum + line.slice(1).reduce((part, [x, y], i) => part + Math.hypot((x - line[i][0]) * squeeze(y), y - line[i][1]) * METRES, 0), 0);
}

/** Points spread evenly over a shape, about 2000 for a small one and never closer than half a metre. */
export function pointsIn(geometry) {
  const step = Math.min(5, Math.max(0.5, Math.sqrt(areaOf(geometry) / 2000))) / METRES;
  const points = [];
  for (const polygon of polygons(geometry)) {
    const [west, south, east, north] = boxOf(polygon[0]);
    const wide = step / squeeze(south);
    for (let x = west + wide / 2; x < east; x += wide) {
      for (let y = south + step / 2; y < north; y += step) if (inside({ type: "Polygon", coordinates: polygon }, [x, y])) points.push([x, y]);
    }
  }
  return points;
}

/** How much of the points each label covers, biggest first: [["Silt loam", 0.8], ["Clay", 0.2]]. */
export function sharesOf(points, features, labelOf) {
  const counts = new Map();
  for (const point of points) {
    const hit = features.find((feature) => inside(feature.geometry, point));
    if (hit) counts.set(labelOf(hit.properties), (counts.get(labelOf(hit.properties)) ?? 0) + 1);
  }
  return [...counts].map(([label, count]) => [label, count / points.length]).sort((a, b) => b[1] - a[1]);
}
