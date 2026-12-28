import { Redirect, useSearch } from 'wouter';

/** Keeps an old address working: opens the page that took over, with the same search. */
export function MovedTo({ path }: { path: string }) {
  const search = useSearch();
  return <Redirect to={search ? `${path}?${search}` : path} replace />;
}
