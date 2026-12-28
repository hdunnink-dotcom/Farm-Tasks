import { useState, type ReactNode } from 'react';
import type { FarmMapProps } from '@/components/farm-map';
import type { MapPin } from '@/lib/map-pins';

export type PinMoves = Record<string, { latitude: number; longitude: number }>;

const plain = 'min-h-11 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 text-xs font-semibold shadow';
const strong = 'min-h-11 rounded-lg bg-[hsl(var(--primary))] px-3 text-xs font-semibold text-[hsl(var(--primary-foreground))] disabled:opacity-50';

/** A button on the map to drag its pins to another spot. Nothing changes until it is saved. */
export function usePinMover({ pins, allowed, onSave }: { pins: MapPin[]; allowed: boolean; onSave: (moves: PinMoves) => unknown }): {
  moving: boolean; map: Pick<FarmMapProps, 'pins' | 'overlay' | 'onMovePin' | 'selectedId' | 'onSelect'>;
} {
  const [moves, setMoves] = useState<PinMoves | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const start = (value: PinMoves | null) => { setMoves(value); setChosen(null); setStatus(''); };
  if (!moves || !allowed) {
    const button: ReactNode = allowed && pins.some((pin) => !pin.fixed) ? <button type="button" onClick={() => start({})} className={`${plain} absolute bottom-2 left-2`}>Move pins</button> : undefined;
    return { moving: false, map: { pins, overlay: button } };
  }
  const save = async () => {
    setSaving(true);
    try {
      if (Object.keys(moves).length) await onSave(moves);
      start(null);
    } catch (cause) {
      setStatus(cause instanceof Error ? cause.message : 'Could not save the pins.');
    } finally {
      setSaving(false);
    }
  };
  const pin = pins.find(({ id }) => id === chosen);
  const together = pin?.jobs && pin.jobs.length > 1 ? `${pin.jobs.length} jobs move together. Open a job to move only that one.` : '';
  return {
    moving: true,
    map: {
      pins: pins.map((item) => { const to = moves[item.id]; return to ? { ...item, lat: to.latitude, lng: to.longitude } : item; }),
      selectedId: chosen, onSelect: setChosen,
      onMovePin: (id, latitude, longitude) => { setMoves({ ...moves, [id]: { latitude, longitude } }); setChosen(id); },
      overlay: (
        <div className="absolute bottom-9 left-2 right-2 space-y-2 rounded-lg bg-[hsl(var(--card))] p-2 shadow-lg sm:right-auto sm:max-w-sm">
          <p className="text-xs">{pin ? <><b>{pin.label}</b> {together}</> : 'Drag a pin to where it should be.'}</p>
          {status && <p role="alert" className="text-xs font-semibold">{status}</p>}
          <div className="flex gap-2">
            <button type="button" disabled={saving} onClick={() => void save()} className={strong}>Save pins</button>
            <button type="button" disabled={saving} onClick={() => start(null)} className={`${plain} shadow-none`}>Cancel</button>
          </div>
        </div>
      ),
    },
  };
}
