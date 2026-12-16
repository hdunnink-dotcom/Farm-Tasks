import { useState } from 'react';
import type { Place } from '@workspace/api-client-react';
import { PLACE_GROUPS } from '@workspace/planner-rules';
import { Check, ChevronRight } from 'lucide-react';

const byName = (a: Place, b: Place) => a.name.localeCompare(b.name, 'en-NZ');

function PlaceOption({ place, picked, onToggle }: { place: Place; picked: boolean; onToggle: (place: Place) => void }) {
  return (
    <button
      type="button"
      data-testid={`place-option-${place.id}`}
      aria-pressed={picked}
      onClick={() => onToggle(place)}
      className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm ${picked ? 'bg-[hsl(var(--primary)/.12)] font-semibold text-[hsl(var(--primary))]' : 'hover:bg-[hsl(var(--muted))]'}`}
    >
      <span className="flex size-4 shrink-0 items-center justify-center">{picked && <Check size={14} aria-hidden="true" />}</span>
      {place.name}
    </button>
  );
}

const summaryClass = 'flex min-h-11 cursor-pointer list-none items-center gap-1.5 px-2 text-sm font-semibold [&::-webkit-details-marker]:hidden';
const chevron = <ChevronRight size={15} aria-hidden="true" className="shrink-0 transition-transform [details[open]>summary>&]:rotate-90" />;

/** Fold-out folders of farm places, a search across them, and recently used places first. */
export function PlacePicker({ places, selectedIds, recentIds, onToggle }: {
  places: Place[];
  selectedIds: string[];
  recentIds: string[];
  onToggle: (place: Place) => void;
}) {
  const [query, setQuery] = useState('');
  const visible = places.filter((place) => !place.hidden);
  const option = (place: Place) => <PlaceOption key={place.id} place={place} picked={selectedIds.includes(place.id)} onToggle={onToggle} />;
  const needle = query.trim().toLowerCase();
  const matches = needle ? visible.filter((place) => `${place.name} ${place.subgroup}`.toLowerCase().includes(needle)).sort(byName) : [];
  const recent = recentIds.map((id) => visible.find((place) => place.id === id)).filter((place): place is Place => Boolean(place));
  const groups = [...PLACE_GROUPS.filter((group) => visible.some((place) => place.group === group))];
  const otherGroups = [...new Set(visible.map((place) => place.group))].filter((group) => !(PLACE_GROUPS as readonly string[]).includes(group)).sort();

  return (
    <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-2">
      <input
        type="search"
        aria-label="Search places"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search places"
        className="field-input mb-2 w-full"
      />
      <div className="max-h-72 overflow-y-auto">
        {needle ? (
          matches.length ? matches.map(option) : <p className="px-2 py-3 text-sm text-[hsl(var(--muted-foreground))]">No place matches.</p>
        ) : (
          <>
            {recent.length > 0 && (
              <div data-testid="place-recent" className="mb-1 border-b border-[hsl(var(--border))] pb-1">
                <p className="detail-label px-2 py-1">Recently used</p>
                {recent.map(option)}
              </div>
            )}
            {[...groups, ...otherGroups].map((group) => {
              const inGroup = visible.filter((place) => place.group === group);
              const years = group === 'Plantings' ? [...new Set(inGroup.map((place) => place.subgroup || 'No year'))].sort().reverse() : [];
              return (
                <details key={group} data-testid="place-folder">
                  <summary className={summaryClass}>{chevron}{group} ({inGroup.length})</summary>
                  <div className="pl-2">
                    {group === 'Plantings'
                      ? years.map((year) => {
                        const inYear = inGroup.filter((place) => (place.subgroup || 'No year') === year).sort(byName);
                        return (
                          <details key={year} data-testid="place-year">
                            <summary className={summaryClass}>{chevron}{year} ({inYear.length})</summary>
                            <div className="pl-2">{inYear.map(option)}</div>
                          </details>
                        );
                      })
                      : [...inGroup].sort(byName).map(option)}
                  </div>
                </details>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}
