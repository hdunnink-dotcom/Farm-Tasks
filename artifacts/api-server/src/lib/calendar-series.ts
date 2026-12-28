import type { SheetTask } from "./farm-sheet";

type NewTask = Partial<SheetTask> & Pick<SheetTask, "task">;

/** A new repeat of a calendar event takes over where the job is and how long it takes, from the last job of its series that says so. */
export function fromSeries(next: NewTask, tasks: SheetTask[]): NewTask {
  if (!next.calendarRecurringEventId) return next;
  const series = tasks.filter((task) => task.calendarRecurringEventId === next.calendarRecurringEventId).sort((a, b) => b.calendarStart.localeCompare(a.calendarStart));
  const placed = series.find((task) => task.placeIds?.length || task.latitude !== null);
  const timed = series.find((task) => task.estimatedHours);
  return {
    ...next,
    ...(placed ? {
      placeIds: placed.placeIds, location: next.location || placed.location, latitude: placed.latitude, longitude: placed.longitude,
      locationCapturedAt: placed.locationCapturedAt, markers: placed.markers,
    } : {}),
    ...(timed ? { estimatedHours: timed.estimatedHours } : {}),
  };
}
