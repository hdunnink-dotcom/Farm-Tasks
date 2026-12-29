import { readDayLink } from './day-link';

export const PHONE_WIDTH = 768;
export const PHONE_START_KEY = 'farm-phone-start-done';

/**
 * Where a worker on a phone should land when the app opens: My week, once
 * per app session, so the Today tab still works after that.
 */
export function phoneStartPath({ width, isHarnold, started, location, search = '' }: { width: number; isHarnold: boolean; started: boolean; location: string; search?: string }): string | null {
  if (isHarnold || started || width >= PHONE_WIDTH || location !== '/' || readDayLink(search)) return null;
  return '/plan?view=my-week';
}
