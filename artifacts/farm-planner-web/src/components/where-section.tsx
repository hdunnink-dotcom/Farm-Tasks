import { useState } from 'react';
import type { Place } from '@workspace/api-client-react';
import { Crosshair, MapPin, MapPinned, X } from 'lucide-react';
import { FarmMap } from '@/components/farm-map';
import { PlacePicker } from '@/components/place-picker';
import { formatCoordinatePair } from '@/lib/coordinates';
import { getCurrentPosition } from '@/lib/current-position';
import { rememberPlace } from '@/lib/recent-places';

export type WhereValue = {
  location: string;
  latitude: number | null;
  longitude: number | null;
  locationCapturedAt: string | null;
  placeIds: string[];
};

export const EMPTY_WHERE: WhereValue = { location: '', latitude: null, longitude: null, locationCapturedAt: null, placeIds: [] };

const round = (value: number) => Number(value.toFixed(6));
const buttonClass = 'inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 text-xs font-semibold disabled:opacity-50';

/**
 * Adds or removes a place. The names fill the location text and the first
 * place with a point becomes the pin, replacing any pin set by hand.
 */
export function togglePlace(value: WhereValue, places: Place[], place: Place): WhereValue {
  const placeIds = value.placeIds.includes(place.id) ? value.placeIds.filter((id) => id !== place.id) : [...value.placeIds, place.id];
  const picked = placeIds.map((id) => places.find((candidate) => candidate.id === id)).filter((candidate): candidate is Place => Boolean(candidate));
  const withPoint = picked.find((candidate) => typeof candidate.latitude === 'number' && typeof candidate.longitude === 'number');
  return {
    ...value,
    placeIds,
    location: picked.map((candidate) => candidate.name).join(', '),
    ...(withPoint ? { latitude: withPoint.latitude, longitude: withPoint.longitude, locationCapturedAt: null } : {}),
  };
}

/** The "Pick a place" button, the picked places, and the fold-out picker. */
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
          <MapPin size={14} aria-hidden="true" />{open ? 'Done picking' : 'Pick a place'}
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

/** Where a job is: farm places, a typed name, my location, or a pin on the map. */
export function WhereSection({ value, places, recentIds, onChange, disabled }: {
  value: WhereValue;
  places: Place[];
  recentIds: string[];
  onChange: (next: WhereValue) => void;
  disabled?: boolean;
}) {
  const [status, setStatus] = useState('');
  const [finding, setFinding] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const hasPin = typeof value.latitude === 'number' && typeof value.longitude === 'number';

  const useMyLocation = async () => {
    setFinding(true);
    setStatus('Finding your location…');
    try {
      const position = await getCurrentPosition();
      onChange({ ...value, latitude: position.latitude, longitude: position.longitude, locationCapturedAt: position.capturedAt });
      setStatus('');
    } catch (cause) {
      setStatus(cause instanceof Error ? cause.message : 'Could not get your location.');
    } finally {
      setFinding(false);
    }
  };

  return (
    <fieldset className="space-y-2">
      <legend className="text-xs font-semibold text-[hsl(var(--muted-foreground))]">Where</legend>
      <PlacesField value={value} places={places} recentIds={recentIds} onChange={onChange} disabled={disabled} />
      <input
        aria-label="Where, in words"
        value={value.location}
        onChange={(event) => onChange({ ...value, location: event.target.value })}
        placeholder="Or type where"
        disabled={disabled}
        data-testid="input-quick-location"
        className="w-full rounded-lg border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 py-2 text-sm"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void useMyLocation()} disabled={disabled || finding} className={buttonClass}>
          <Crosshair size={14} aria-hidden="true" className={finding ? 'animate-pulse' : ''} />Use my location
        </button>
        <button type="button" onClick={() => setMapOpen((current) => !current)} aria-pressed={mapOpen} disabled={disabled} className={buttonClass}>
          <MapPinned size={14} aria-hidden="true" />Pick on map
        </button>
        {hasPin && (
          <span data-testid="quick-location-pin" className="inline-flex items-center gap-1 rounded-full bg-[hsl(var(--primary)/.1)] px-2.5 py-1 text-xs text-[hsl(var(--primary))]">
            Pin: {formatCoordinatePair(value.latitude, value.longitude)}
            <button type="button" aria-label="Remove pin" onClick={() => onChange({ ...value, latitude: null, longitude: null, locationCapturedAt: null })} className="rounded-full p-0.5"><X size={12} /></button>
          </span>
        )}
      </div>
      {mapOpen && (
        <FarmMap
          height={220}
          ariaLabel="Tap the map to place the pin"
          pins={hasPin ? [{ id: 'this-job', lat: value.latitude as number, lng: value.longitude as number, label: 'This job', number: 1, done: false }] : []}
          onPick={(latitude, longitude) => onChange({ ...value, latitude: round(latitude), longitude: round(longitude), locationCapturedAt: new Date().toISOString() })}
        />
      )}
      {status && <p role="status" className="text-xs text-[hsl(var(--muted-foreground))]">{status}</p>}
    </fieldset>
  );
}
