import { useState } from 'react';
import type { StockFlag, StockItem } from '@workspace/api-client-react';
import { formatStock } from '@workspace/planner-rules';

const button = 'min-h-11 rounded-lg px-3 text-sm font-semibold';
const outline = `${button} border border-[hsl(var(--border))]`;
const primary = `${button} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`;
const muted = 'text-[hsl(var(--muted-foreground))]';
const box = 'min-h-11 w-24 rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-center text-base';
const alert = 'w-full rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm';
const COUNT_PROBLEM = 'Counts are numbers, 0 or more.';

type Run = (work: () => Promise<unknown>, done?: () => void) => void;

/** Runs a server action, keeps its problem to show, and calls done when it worked. */
function useRun(): [Run, string, boolean, (problem: string) => void] {
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const run: Run = (work, done) => {
    setBusy(true);
    setProblem('');
    work().then(() => { setBusy(false); done?.(); }, (cause: unknown) => {
      setBusy(false);
      setProblem(cause instanceof Error ? cause.message : 'Could not save. Try again.');
    });
  };
  return [run, problem, busy, setProblem];
}

/** "" is not set; otherwise a number 0 or more, or undefined when it is not one. */
function amountFrom(text: string): number | null | undefined {
  if (!text.trim()) return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

const text = (value: number | null) => (value === null ? '' : String(value));

function StockRow({ item, flagged, isHarnold, onLow, onSet }: {
  item: StockItem; flagged: boolean; isHarnold: boolean;
  onLow: (productId: string, note: string) => Promise<unknown>;
  onSet: (productId: string, values: { onHand: number | null; lowAt: number | null }) => Promise<unknown>;
}) {
  const [mode, setMode] = useState<'' | 'low' | 'count'>('');
  const [note, setNote] = useState('');
  const [onHand, setOnHand] = useState(text(item.onHand));
  const [lowAt, setLowAt] = useState(text(item.lowAt));
  const [run, problem, busy, setProblem] = useRun();
  const id = `stock-${item.productId}`;
  const close = () => { setMode(''); setNote(''); setProblem(''); };
  const save = () => {
    const values = { onHand: amountFrom(onHand), lowAt: amountFrom(lowAt) };
    if (values.onHand === undefined || values.lowAt === undefined) { setProblem(COUNT_PROBLEM); return; }
    run(() => onSet(item.productId, { onHand: values.onHand ?? null, lowAt: values.lowAt ?? null }), close);
  };

  return (
    <li data-testid={`stock-row-${item.productId}`} className="py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{item.name}</p>
          <p className={`text-xs ${muted}`}>
            {formatStock(item.onHand, item.unit)}
            {item.lowAt !== null && <> · low at {formatStock(item.lowAt, item.unit)}</>}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {item.low && <span data-level="danger" className="rounded-full bg-[hsl(0_70%_45%)] px-2 py-0.5 text-xs font-semibold text-white">Low</span>}
          {flagged ? <span className={`text-xs ${muted}`}>On the shopping list</span>
            : mode !== 'low' && <button type="button" onClick={() => setMode('low')} className={outline}>Running low</button>}
          {isHarnold && mode !== 'count' && <button type="button" onClick={() => setMode('count')} className={outline}>Count</button>}
        </div>
      </div>
      {mode === 'low' && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label htmlFor={`${id}-note`} className="w-full text-sm">Note for Harnold</label>
          <textarea id={`${id}-note`} value={note} maxLength={300} rows={2} onChange={(event) => setNote(event.target.value)}
            placeholder="How much is left, or what you need it for" className="min-h-11 w-full rounded-lg border border-[hsl(var(--border))] bg-transparent p-2 text-base" />
          <button type="button" disabled={busy} onClick={() => run(() => onLow(item.productId, note.trim()), close)} className={primary}>Send</button>
          <button type="button" onClick={close} className={outline}>Cancel</button>
        </div>
      )}
      {mode === 'count' && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label htmlFor={`${id}-on-hand`} className="text-sm">On hand ({item.unit})</label>
          <input id={`${id}-on-hand`} type="number" inputMode="decimal" min={0} step="any" value={onHand} onChange={(event) => setOnHand(event.target.value)} className={box} />
          <label htmlFor={`${id}-low-at`} className="text-sm">Low at ({item.unit})</label>
          <input id={`${id}-low-at`} type="number" inputMode="decimal" min={0} step="any" value={lowAt} onChange={(event) => setLowAt(event.target.value)} className={box} />
          <button type="button" disabled={busy} onClick={save} className={primary}>Save</button>
          <button type="button" onClick={() => { close(); setOnHand(text(item.onHand)); setLowAt(text(item.lowAt)); }} className={outline}>Cancel</button>
        </div>
      )}
      {problem && <p role="alert" className={`mt-2 ${alert}`}>{problem}</p>}
    </li>
  );
}

/** Stock on hand for every input. Anyone says Running low; managers keep the counts. */
export function StockView({ items, flags, isHarnold, onLow, onSet }: {
  items: StockItem[];
  flags: StockFlag[];
  isHarnold: boolean;
  onLow: (productId: string, note: string) => Promise<unknown>;
  onSet: (productId: string, values: { onHand: number | null; lowAt: number | null }) => Promise<unknown>;
}) {
  const [find, setFind] = useState('');
  const flagged = new Set(flags.map((flag) => flag.productId));
  const shown = items.filter((item) => item.name.toLowerCase().includes(find.trim().toLowerCase()));

  return (
      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-2xl">On hand</h2>
          <label className="flex items-center gap-2 text-sm">
            <span>Find a product</span>
            <input type="search" value={find} onChange={(event) => setFind(event.target.value)} className="min-h-11 w-48 rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-base" />
          </label>
        </div>
        {!shown.length ? <p className={`text-sm ${muted}`}>{items.length ? 'No product by that name.' : 'The stock list is empty.'}</p> : (
          <ul className="divide-y divide-[hsl(var(--border))] rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3">
            {shown.map((item) => (
              <StockRow key={`${item.productId}|${item.onHand}|${item.lowAt}`} item={item} flagged={flagged.has(item.productId)} isHarnold={isHarnold} onLow={onLow} onSet={onSet} />
            ))}
          </ul>
        )}
      </section>
  );
}
