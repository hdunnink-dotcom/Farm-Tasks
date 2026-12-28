import type { FarmTask, TaskMarker } from '@workspace/api-client-react';

export type { TaskMarker };
type Spots = Partial<Pick<FarmTask, 'latitude' | 'longitude' | 'markers'>>;

/** The job's own spot: marker 1. Google Maps, the week route and older phones use it. */
export const MAIN = 'main';
/** The extra markers one job can have. The server allows no more. */
export const MOST_EXTRA = 30;

const round = (value: number) => Number(value.toFixed(6));
const newId = () => `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Every marker of a job in number order. */
export function markersOf(job: Spots): TaskMarker[] {
  const main = typeof job.latitude === 'number' && typeof job.longitude === 'number' ? [{ id: MAIN, latitude: job.latitude, longitude: job.longitude }] : [];
  return [...main, ...(job.markers ?? [])];
}

export function moveMarker(markers: TaskMarker[], id: string, latitude: number, longitude: number): TaskMarker[] {
  return markers.map((marker) => (marker.id === id ? { id, latitude: round(latitude), longitude: round(longitude) } : marker));
}

export function addMarker(markers: TaskMarker[], latitude: number, longitude: number): TaskMarker[] {
  if (markers.length > MOST_EXTRA) return markers;
  return [...markers, { id: newId(), latitude: round(latitude), longitude: round(longitude) }];
}

export function removeMarker(markers: TaskMarker[], id: string): TaskMarker[] {
  return markers.filter((marker) => marker.id !== id);
}

/** What to save for a list of markers. The first is the job's own spot. */
export function withMarkers([first, ...markers]: TaskMarker[], at: string) {
  return { latitude: first?.latitude ?? null, longitude: first?.longitude ?? null, locationCapturedAt: first ? at : null, markers };
}
