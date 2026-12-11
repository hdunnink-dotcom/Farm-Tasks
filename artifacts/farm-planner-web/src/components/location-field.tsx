import { useState } from 'react';
import { Crosshair, X } from 'lucide-react';
import { formatCoordinatePair } from '@/lib/coordinates';
import { getCurrentPosition } from '@/lib/current-position';

export type LocationValue = {
  location: string;
  latitude?: number | null;
  longitude?: number | null;
  locationCapturedAt?: string | null;
};

export const EMPTY_LOCATION: LocationValue = { location: '', latitude: null, longitude: null, locationCapturedAt: null };

const MAX_SUGGESTIONS = 12;

/** Locations that match what has been typed, keeping the configured order. */
export function matchLocations(locations: string[], query: string): string[] {
  const needle = query.trim().toLowerCase();
  const pool = needle ? locations.filter((name) => name.toLowerCase().includes(needle)) : locations;
  return pool.slice(0, MAX_SUGGESTIONS);
}

/**
 * Where a job is: pick a farm location by name, and/or drop a pin at the
 * phone's current position. Either one, both, or neither is fine.
 */
export function LocationField({ value, locations, onChange, disabled }: {
  value: LocationValue;
  locations: string[];
  onChange: (next: LocationValue) => void;
  disabled?: boolean;
}) {
  const [status, setStatus] = useState('');
  const [finding, setFinding] = useState(false);
  const hasPin = typeof value.latitude === 'number' && typeof value.longitude === 'number';
  const suggestions = matchLocations(locations, value.location).filter((name) => name !== value.location);

  const useCurrentLocation = async () => {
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
  const clearPin = () => {
    onChange({ ...value, latitude: null, longitude: null, locationCapturedAt: null });
    setStatus('');
  };

  return (
    <div className="space-y-2">
      <label className="block text-xs font-semibold text-[hsl(var(--muted-foreground))]">
        Where
        <input
          value={value.location}
          onChange={(event) => onChange({ ...value, location: event.target.value })}
          placeholder={locations.length ? 'Type or pick a location' : 'Where is the job?'}
          disabled={disabled}
          data-testid="input-quick-location"
          className="mt-1 w-full rounded-lg border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 py-2 text-sm font-normal text-[hsl(var(--foreground))]"
        />
      </label>
      {suggestions.length > 0 && (
        <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto" role="group" aria-label="Farm locations">
          {suggestions.map((name) => (
            <button
              key={name}
              type="button"
              disabled={disabled}
              onClick={() => onChange({ ...value, location: name })}
              className="rounded-full border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-2.5 py-1 text-xs text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))]"
            >
              {name}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={useCurrentLocation}
          disabled={disabled || finding}
          data-testid="button-quick-current-location"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 py-2 text-xs font-semibold text-[hsl(var(--foreground))] disabled:opacity-50"
        >
          <Crosshair size={14} className={finding ? 'animate-pulse' : ''} />
          {finding ? 'Finding…' : hasPin ? 'Update my location' : 'Use my current location'}
        </button>
        {hasPin && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[hsl(var(--primary)/.1)] px-2.5 py-1 text-xs text-[hsl(var(--primary))]" data-testid="quick-location-pin">
            Pin added: {formatCoordinatePair(value.latitude, value.longitude)}
            <button type="button" onClick={clearPin} aria-label="Remove pin" className="ml-0.5 rounded-full p-0.5 hover:bg-[hsl(var(--primary)/.15)]"><X size={12} /></button>
          </span>
        )}
      </div>
      {status && <p className="text-xs text-[hsl(var(--muted-foreground))]" role="status">{status}</p>}
    </div>
  );
}
