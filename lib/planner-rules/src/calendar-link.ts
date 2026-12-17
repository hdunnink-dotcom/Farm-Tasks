/**
 * The Orchard Google Calendar link: import of events and write-back of
 * changes. Off since 17 Dec 2026; the calendar stays as a backup. Set to
 * true to turn the sync back on.
 */
export const CALENDAR_LINK_ON: boolean = false;

/** A job the calendar link still owns: imported, with the link on. */
export function isCalendarLinked(task: { source?: string | null }): boolean {
  return CALENDAR_LINK_ON && task.source === "Google Calendar";
}
