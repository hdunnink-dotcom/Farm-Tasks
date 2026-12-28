import type { FarmTask, Place } from '@workspace/api-client-react';
import { geometryBounds, jobMapView, mapFeatureShown, type JobMapView, type MapFeature } from '@workspace/planner-rules';
import { markersOf } from '@/lib/job-markers';

export type MapJob = Pick<FarmTask, 'task'> & Partial<Pick<FarmTask, 'group' | 'workType' | 'placeIds' | 'latitude' | 'longitude' | 'markers'>>;
export type Bounds = [number, number, number, number];
export type JobFocus = { view: JobMapView; shapes: MapFeature[]; bounds: Bounds | null };

const asFeature = (geometry: unknown): MapFeature => ({ type: 'Feature', geometry: geometry as MapFeature['geometry'], properties: {} });

/** A job's area on the map: its places, else the planting zones it is about. */
export function jobFocus(job: MapJob, today: string, places: Place[], layers: Record<string, unknown[]>): JobFocus {
  const view = jobMapView(job, today);
  const picked = new Set(job.placeIds ?? []);
  let shapes = places.filter((place) => picked.has(place.id) && place.geometry).map((place) => asFeature(place.geometry));
  if (!shapes.length && view.planting) {
    shapes = ((layers.planting ?? []) as MapFeature[]).filter((feature) => mapFeatureShown('planting', feature.properties, view.planting));
  }
  const pins = markersOf(job).map(({ latitude, longitude }) => ({ coordinates: [longitude, latitude] }));
  return { view, shapes, bounds: geometryBounds([...shapes.map((feature) => feature.geometry), ...pins]) };
}

/** A sheet over everything except the areas, so the rest of the farm fades. Empty when there is no area. */
export function fadeAround(shapes: MapFeature[]): MapFeature[] {
  const holes = shapes.flatMap(({ geometry }) => {
    if (geometry.type === 'Polygon') return [(geometry.coordinates as unknown[])[0]];
    if (geometry.type === 'MultiPolygon') return (geometry.coordinates as unknown[][]).map((polygon) => polygon[0]);
    return [];
  });
  if (!holes.length) return [];
  const box = geometryBounds(shapes.map((feature) => feature.geometry))!;
  const [west, south, east, north] = [box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1];
  return [asFeature({ type: 'Polygon', coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]], ...holes] })];
}
