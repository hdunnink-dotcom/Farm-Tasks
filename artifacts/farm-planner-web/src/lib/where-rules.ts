import type { Place } from '@workspace/api-client-react';
import { addMarker, markersOf, moveMarker, removeMarker, withMarkers, type TaskMarker } from '@/lib/job-markers';

export type WhereValue = {
  location: string;
  latitude: number | null;
  longitude: number | null;
  locationCapturedAt: string | null;
  placeIds: string[];
  /** More spots on the map: numbers 2 and up. */
  markers: TaskMarker[];
};

export const EMPTY_WHERE: WhereValue = { location: '', latitude: null, longitude: null, locationCapturedAt: null, placeIds: [], markers: [] };

const round = (value: number) => Number(value.toFixed(6));
type Point = [number, number];

/** Areas you can pick by tapping. Plantings lie on top of gullies, so those are picked from the list. */
const TAP_GROUPS = ['Orchards', 'Gullies', 'Garden', 'Paddocks', 'Buildings and yards'];

function inRing([x, y]: Point, ring: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function ringArea(ring: Point[]): number {
  let twice = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) twice += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return Math.abs(twice) / 2;
}

function polygonsOf(place: Place): Point[][][] {
  const geometry = place.geometry as { type?: string; coordinates?: unknown } | null;
  if (geometry?.type === 'Polygon') return [geometry.coordinates as Point[][]];
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates as Point[][][];
  return [];
}

/** The farm area at a spot. Where areas overlap the smallest wins, so a gully beats the paddock around it. */
export function placeAt(places: Place[], latitude: number, longitude: number): Place | null {
  const spot: Point = [longitude, latitude];
  let best: { place: Place; area: number } | null = null;
  for (const place of places) {
    if (place.hidden || !TAP_GROUPS.includes(place.group)) continue;
    const polygons = polygonsOf(place);
    if (!polygons.some(([outer, ...holes]) => inRing(spot, outer) && !holes.some((hole) => inRing(spot, hole)))) continue;
    const area = polygons.reduce((total, [outer]) => total + ringArea(outer), 0);
    if (!best || area < best.area) best = { place, area };
  }
  return best?.place ?? null;
}

const pickedPlaces = (placeIds: string[], places: Place[]) => placeIds.map((id) => places.find((place) => place.id === id)).filter((place): place is Place => Boolean(place));
const hasPoint = (place: Place) => typeof place.latitude === 'number' && typeof place.longitude === 'number';

/** Whether the pin is an exact spot someone chose, not just the middle of a picked place. */
export function handPin(value: WhereValue, places: Place[]): boolean {
  if (value.latitude === null || value.longitude === null) return false;
  return !pickedPlaces(value.placeIds, places).some((place) => hasPoint(place)
    && round(place.latitude as number) === round(value.latitude as number) && round(place.longitude as number) === round(value.longitude as number));
}

/** Adds or removes a place. The names fill the words, and the first place is the pin unless one was set by hand. */
export function togglePlace(value: WhereValue, places: Place[], place: Place): WhereValue {
  const placeIds = value.placeIds.includes(place.id) ? value.placeIds.filter((id) => id !== place.id) : [...value.placeIds, place.id];
  const picked = pickedPlaces(placeIds, places);
  const first = picked.find(hasPoint);
  const pin = handPin(value, places) ? {}
    : first ? { latitude: first.latitude, longitude: first.longitude, locationCapturedAt: null }
      // With no place left, the next marker becomes number 1.
      : withMarkers(value.markers, value.locationCapturedAt ?? '');
  return {
    ...value,
    placeIds,
    location: picked.map((candidate) => candidate.name).join(', '),
    ...pin,
  };
}

/**
 * Puts a marker on an exact spot: the first is the job's own spot, the next ones are extra.
 * The area under it is picked too when the job has no place yet.
 */
export function dropPin(value: WhereValue, latitude: number, longitude: number, under: Place | null, at: string, places: Place[] = []): WhereValue {
  const pinned = handPin(value, places)
    ? { ...value, markers: addMarker(markersOf(value), latitude, longitude).slice(1) }
    : { ...value, latitude: round(latitude), longitude: round(longitude), locationCapturedAt: at };
  return under && !value.placeIds.length ? { ...pinned, placeIds: [under.id], location: value.location.trim() || under.name } : pinned;
}

export function movePin(value: WhereValue, id: string, latitude: number, longitude: number, at: string): WhereValue {
  return { ...value, ...withMarkers(moveMarker(markersOf(value), id, latitude, longitude), at) };
}

export function removePin(value: WhereValue, id: string, at: string): WhereValue {
  return { ...value, ...withMarkers(removeMarker(markersOf(value), id), at) };
}
