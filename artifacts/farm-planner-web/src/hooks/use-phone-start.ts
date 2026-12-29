import { useEffect } from 'react';
import { useLocation } from 'wouter';
import { PHONE_START_KEY, phoneStartPath } from '@/lib/phone-start';

function readStarted(): boolean {
  try { return sessionStorage.getItem(PHONE_START_KEY) === '1'; } catch { return true; }
}

/** Sends a worker on a phone from Today to My week the first time the app opens. */
export function usePhoneStart(member: { isHarnold?: boolean } | null | undefined) {
  const [location, navigate] = useLocation();
  const known = Boolean(member);
  const isHarnold = Boolean(member?.isHarnold);
  useEffect(() => {
    if (!known) return;
    const path = phoneStartPath({ width: window.innerWidth, isHarnold, started: readStarted(), location, search: window.location.search });
    try { sessionStorage.setItem(PHONE_START_KEY, '1'); } catch { /* private browsing */ }
    if (path) navigate(path, { replace: true });
    // Only when the member first becomes known, not on every page change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known]);
}
