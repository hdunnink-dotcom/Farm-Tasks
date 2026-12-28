import { useId, useRef, useState } from 'react';
import type { Place } from '@workspace/api-client-react';
import { Crosshair, List, MapPin, MapPinned, X } from 'lucide-react';
import { FarmMap } from '@/components/farm-map';
import { PlacePicker } from '@/components/place-picker';
import { formatCoordinatePair } from '@/lib/coordinates';
import { getCurrentPosition } from '@/lib/current-position';
import { rememberPlace } from '@/lib/recent-places';
import { MAIN, markersOf } from '@/lib/job-markers';
import { dropPin, EMPTY_WHERE, handPin, movePin, removePin, togglePlace, type WhereValue } from '@/lib/where-rules';

export { EMPTY_WHERE, type WhereValue };

const buttonClass = 'inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 text-xs font-semibold disabled:opacity-50';

/** The "Pick from a list" button, the picked places, and the fold-out picker. */
export function PlacesField({ value, places, recentIds, onChange, disabled }: {
  value: WhereValue;
  places: Place[];
  recentIds: string[];
  onChange: (next: WhereValue) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const picked = value.placeIds.map((id) => places.find((place) => place.id === id)).filter((place): place is Place => Boolean(place));
  const toggle = (place: Place) => {
    if (!value.placeIds.includes(place.id)) rememberPlace(place.id);
    onChange(togglePlace(value, places, place));
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setOpen((current) => !current)} aria-expanded={open} disabled={disabled || !places.length} className={buttonClass}>
          <List size={14} aria-hidden="true" />{open ? 'Close the list' : 'Pick from a list'}
        </button>
        {picked.map((place) => (
          <span key={place.id} className="inline-flex items-center gap-1 rounded-full bg-[hsl(var(--primary)/.1)] px-2.5 py-1 text-xs text-[hsl(var(--primary))]">
            {place.name}
            <button type="button" aria-label={`Remove ${place.name}`} onClick={() => onChange(togglePlace(value, places, place))} className="rounded-full p-0.5"><X size={12} /></button>
          </span>
        ))}
      </div>
      {open && <PlacePicker places={places} selectedIds={value.placeIds} recentIds={recentIds} onToggle={toggle} />}
    </div>
  );
}

/**
 * Where a job is. Tap the orchards, gullies and paddocks on the farm map, pick
 * them from the list, type it, or put markers on the exact spots.
 */
export function WhereSection({ value, places, recentIds, onChange, disabled, startWithMap = false, suggestions = [], textTestId = 'input-quick-location' }: {
  value: WhereValue;
  places: Place[];
  recentIds: string[];
  onChange: (next: WhereValue) => void;
  disabled?: boolean;
  /** The full form has room to open with the map showing. */
  startWithMap?: boolean;
  /** Names to offer while typing. */
  suggestions?: string[];
  textTestId?: string;
}) {
  const listId = useId();
  const [status, setStatus] = useState('');
  const [finding, setFinding] = useState(false);
  const [mapOpen, setMapOpen] = useState(startWithMap);
  const [pinning, setPinning] = useState(false);
  const tapSetsPin = pinning || !places.length;
  // The middle of a picked place only counts as a marker while markers are set.
  const exact = handPin(value, places);
  const all = markersOf(value).map((marker, i) => ({ ...marker, number: i + 1 }));
  const markers = all.filter(({ id }) => id !== MAIN || exact);

  // GPS can take a while; what is picked meanwhile must stay.
  const latest = useRef(value);
  latest.current = value;
  const useMyLocation = async () => {
    setFinding(true);
    setStatus('Finding your location…');
    try {
      const position = await getCurrentPosition();
      onChange(dropPin(latest.current, position.latitude, position.longitude, null, position.capturedAt, places));
      setStatus('');
    } catch (cause) {
      setStatus(cause instanceof Error ? cause.message : 'Could not get your location.');
    } finally {
      setFinding(false);
    }
  };

  const tapMap = (latitude: number, longitude: number, placeId: string | null) => {
    if (disabled) return;
    const place = places.find((candidate) => candidate.id === placeId) ?? null;
    setStatus('');
    if (tapSetsPin) {
      onChange(dropPin(value, latitude, longitude, place, new Date().toISOString(), places));
      return;
    }
    if (!place) {
      setStatus('No orchard, gully or paddock there. Pick from the list, or use Markers for the exact spot.');
      return;
    }
    if (!value.placeIds.includes(place.id)) rememberPlace(place.id);
    onChange(togglePlace(value, places, place));
  };
  const modeClass = (on: boolean) => `min-h-11 flex-1 rounded-lg px-3 text-xs font-semibold ${on ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'text-[hsl(var(--foreground))]'}`;

  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-xs font-semibold text-[hsl(var(--muted-foreground))]">Where</legend>
      {mapOpen && (
        <div className="space-y-2" data-testid="where-map">
          {places.length > 0 && (
            <div className="flex gap-1 rounded-xl border border-[hsl(var(--border))] p-1" role="group" aria-label="What a tap on the map does">
              <button type="button" aria-pressed={!pinning} onClick={() => { setPinning(false); setStatus(''); }} className={modeClass(!pinning)}>Pick areas</button>
              <button type="button" aria-pressed={pinning} onClick={() => { setPinning(true); setStatus(''); }} className={modeClass(pinning)}>Markers</button>
            </div>
          )}
          <FarmMap
            height={320}
            ariaLabel={tapSetsPin ? 'Tap the map to add a marker' : 'Tap the areas this job is in'}
            pickedIds={value.placeIds}
            pins={(tapSetsPin ? all : markers).map(({ id, latitude, longitude, number }) => ({ id, lat: latitude, lng: longitude, label: 'This job', number, done: false }))}
            onPick={tapMap}
            onMovePin={disabled ? undefined : (id, latitude, longitude) => onChange(movePin(value, id, latitude, longitude, new Date().toISOString()))}
          />
          <p className="text-[11px] text-[hsl(var(--muted-foreground))]">{places.length
            ? pinning ? 'Tap the exact spot. Drag a marker to move it, tap again to add another.' : 'Tap an orchard, gully or paddock. Tap it again to take it off.'
            : 'The farm\'s orchards, gullies and paddocks are not loaded yet. Harnold loads them in Settings, Farm map. You can still put markers on the map or type where.'}</p>
        </div>
      )}
      {status && <p role="status" className="text-xs font-semibold text-[hsl(var(--primary))]">{status}</p>}
      <PlacesField value={value} places={places} recentIds={recentIds} onChange={onChange} disabled={disabled} />
      <input
        aria-label="Where, in words"
        list={suggestions.length ? listId : undefined}
        value={value.location}
        onChange={(event) => onChange({ ...value, location: event.target.value })}
        placeholder="Or type where"
        disabled={disabled}
        data-testid={textTestId}
        className="field-input w-full"
      />
      {suggestions.length > 0 && <datalist id={listId}>{suggestions.map((name) => <option key={name} value={name} />)}</datalist>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setMapOpen((current) => !current)} aria-expanded={mapOpen} disabled={disabled} className={buttonClass}>
          <MapPinned size={14} aria-hidden="true" />{mapOpen ? 'Close the map' : 'Pick on map'}
        </button>
        <button type="button" onClick={() => void useMyLocation()} disabled={disabled || finding} className={buttonClass}>
          <Crosshair size={14} aria-hidden="true" className={finding ? 'animate-pulse' : ''} />Use my location
        </button>
        {markers.map(({ id, latitude, longitude, number }) => (
          <span key={id} data-testid="quick-location-pin" className="inline-flex items-center gap-1 rounded-full bg-[hsl(var(--primary)/.1)] px-2.5 py-1 text-xs text-[hsl(var(--primary))]">
            <MapPin size={12} aria-hidden="true" />{number}: {formatCoordinatePair(latitude, longitude)}
            <button type="button" aria-label={`Remove marker ${number}`} disabled={disabled} onClick={() => onChange(removePin(value, id, new Date().toISOString()))} className="rounded-full p-1"><X size={12} /></button>
          </span>
        ))}
      </div>
    </fieldset>
  );
}
