import { useState } from 'react';
import type { Place } from '@workspace/api-client-react';
import { Zap } from 'lucide-react';
import { Sheet } from '@/components/plan/finish-sheets';
import { EMPTY_WHERE, PlacesField, type WhereValue } from '@/components/where-section';
import { readRecentPlaces } from '@/lib/recent-places';

/** The big button for a job found on the spot, and its sheet. */
export function DoingNow({ places, onStart }: { places: Place[]; onStart: (what: string, where: WhereValue) => Promise<unknown> | void }) {
  const [open, setOpen] = useState(false);
  const [what, setWhat] = useState('');
  const [where, setWhere] = useState<WhereValue>(EMPTY_WHERE);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);

  const close = () => { setOpen(false); setWhat(''); setWhere(EMPTY_WHERE); setError(''); };
  const start = async () => {
    if (!what.trim()) { setError('Say what you are doing.'); return; }
    setStarting(true);
    try {
      await onStart(what.trim(), where);
      close();
    } catch {
      // The page has said what went wrong; the sheet stays open to try again.
    } finally {
      setStarting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        data-testid="button-doing-now"
        onClick={() => setOpen(true)}
        className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[hsl(var(--primary))] px-4 text-base font-semibold text-[hsl(var(--primary-foreground))] shadow-sm"
      >
        <Zap size={18} aria-hidden="true" />Doing it now
      </button>
      {open && (
        <Sheet label="Doing it now" eyebrow="New job" title="Doing it now" onClose={close}>
          <div className="space-y-3">
            <label htmlFor="doing-now-what" className="detail-label block">What are you doing?</label>
            <input
              id="doing-now-what"
              value={what}
              maxLength={200}
              autoFocus
              onChange={(event) => { setWhat(event.target.value); setError(''); }}
              className="min-h-11 w-full rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 text-sm"
            />
            <PlacesField value={where} places={places} recentIds={readRecentPlaces()} onChange={setWhere} disabled={starting} />
            {error && <p role="alert" className="text-sm text-[hsl(var(--destructive))]">{error}</p>}
            <div className="flex gap-2">
              <button type="button" disabled={starting} onClick={() => void start()} className="min-h-11 rounded-lg bg-[hsl(var(--primary))] px-4 text-sm font-semibold text-[hsl(var(--primary-foreground))]">Start</button>
              <button type="button" onClick={close} className="min-h-11 rounded-lg border border-[hsl(var(--border))] px-4 text-sm font-semibold">Cancel</button>
            </div>
          </div>
        </Sheet>
      )}
    </>
  );
}
