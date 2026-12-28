import { setRequestHeaders } from '@workspace/api-client-react';
import { AUTH_DISABLED } from '@/lib/auth-config';

/** Kept for this tab only: closing the app always ends it. */
const KEY = 'farm-view-as';
const openPage = (path: string) => window.location.assign(`${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`);

/** The worker whose view a manager has open here, or null. */
export function viewAsId(): string | null {
  try { return sessionStorage.getItem(KEY); } catch { return null; }
}

const viewAsHeaders = (): Record<string, string> => {
  const id = viewAsId();
  return id ? { 'x-farm-view-as': id } : {};
};

/** Every request says whose view it is for. */
export const sendViewAs = () => setRequestHeaders(viewAsHeaders);

/** Plain fetch to the farm server, with the same header. */
export const farmFetch = (path: string, init: RequestInit = {}) => fetch(path, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), ...viewAsHeaders() } });

/** Loads the app again, so nothing of the two people mixes on the screen. */
export function startViewAs(clerkId: string, go: (path: string) => void = openPage): void {
  try { sessionStorage.setItem(KEY, clerkId); } catch { return; }
  go('/');
}

export function stopViewAs(go: (path: string) => void = openPage): void {
  try { sessionStorage.removeItem(KEY); } catch { /* Then it was never on. */ }
  go('/');
}

/** Who this screen belongs to: the signed-in person, or the worker whose view is open. */
export function activeIdentity(userId: string | null | undefined): string | null {
  if (AUTH_DISABLED) return 'test-master';
  return userId ? viewAsId() ?? userId : null;
}
