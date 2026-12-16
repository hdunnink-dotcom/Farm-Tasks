const KEY = 'farm-recent-places';
const KEEP = 8;

/** Place ids picked on this phone, newest first. */
export function readRecentPlaces(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string').slice(0, KEEP) : [];
  } catch {
    return [];
  }
}

export function rememberPlace(id: string): void {
  const next = [id, ...readRecentPlaces().filter((existing) => existing !== id)].slice(0, KEEP);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private browsing or a full store: recent places are a nicety.
  }
}
