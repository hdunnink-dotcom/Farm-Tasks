import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Plus, X } from 'lucide-react';
import type { FarmTask, MixItem, Place, SpraySetup } from '@workspace/api-client-react';
import { formatAmount, scaleAmount, type SprayUnit } from '@workspace/planner-rules';
import { nextTank, readSprayProgress, saveSprayProgress, type SprayProgress } from '@/lib/spray-progress';
import { orderedMix, warningsForMix } from '@/lib/spray-mix';

export const TANK_SIZES = [2, 20, 40, 100, 300] as const;
const UNITS: SprayUnit[] = ['L', 'mL', 'kg', 'g'];
const button = 'inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[hsl(var(--border))] px-3 text-sm font-semibold hover:bg-[hsl(var(--muted))]';

/** The spray mix on a job card: tank size, amounts for that tank, a tick per product, tank count and warnings. */
export function MixPanel({ task, setup, places, today }: { task: FarmTask; setup: SpraySetup; places: Place[]; today: string }) {
  const [progress, setProgress] = useState<SprayProgress>(() => readSprayProgress(task.id));
  const [adding, setAdding] = useState(false);
  const readOnly = task.done;
  useEffect(() => setProgress(readSprayProgress(task.id)), [task.id]);
  const update = (next: SprayProgress) => { setProgress(next); saveSprayProgress(task.id, next); };

  const items = useMemo(() => orderedMix(task.mix ?? [], progress.extras, setup.products, setup.rules), [task.mix, progress.extras, setup]);
  const warnings = useMemo(() => warningsForMix({ items, task, places, setup, date: today }), [items, task, places, setup, today]);
  const extraIds = new Set(progress.extras.map((item) => item.id));

  const toggle = (id: string, on: boolean) => update({ ...progress, ticked: on ? [...progress.ticked, id] : progress.ticked.filter((tickedId) => tickedId !== id) });
  const setTank = (litres: number) => { if (Number.isFinite(litres) && litres > 0 && litres <= 2000) update({ ...progress, tankLitres: litres }); };
  // What is typed in the box, so it can be cleared and typed again.
  const [tankText, setTankText] = useState(String(progress.tankLitres));
  const chooseTank = (litres: number) => { setTankText(String(litres)); setTank(litres); };

  return (
    <section data-testid="mix-panel" className="space-y-3 rounded-2xl border border-[hsl(var(--border))] p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="detail-label">Mix</p>
        <p className="text-sm font-semibold"><span data-testid="mix-tank">Tank {progress.tanks + 1}</span>{progress.tanks > 0 && <span className="ml-2 font-normal text-[hsl(var(--muted-foreground))]">{progress.tanks} done</span>}</p>
      </div>
      <div role="group" aria-label="Tank size" className="flex flex-wrap items-center gap-2">
        {TANK_SIZES.map((size) => (
          <button key={size} type="button" aria-pressed={progress.tankLitres === size} onClick={() => chooseTank(size)}
            className={`${button} ${progress.tankLitres === size ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] hover:bg-[hsl(var(--primary))]' : ''}`}>{size} L</button>
        ))}
        <label className="inline-flex items-center gap-1 text-sm">
          <input type="number" inputMode="decimal" min={1} max={2000} aria-label="Tank size in litres" value={tankText}
            onChange={(event) => { setTankText(event.target.value); setTank(Number(event.target.value)); }} onBlur={() => setTankText(String(progress.tankLitres))} className="min-h-11 w-20 rounded-xl border border-[hsl(var(--border))] bg-transparent px-2" /> L
        </label>
      </div>
      <ol className="space-y-1">
        {items.map((item) => (
          <li key={item.id} data-testid={`mix-line-${item.id}`} data-name={item.name} className="flex items-center gap-2">
            <label className="flex min-h-11 flex-1 items-center gap-3 text-sm">
              <input type="checkbox" checked={progress.ticked.includes(item.id)} disabled={readOnly} onChange={(event) => toggle(item.id, event.target.checked)} className="size-5 accent-[hsl(var(--primary))]" />
              <span className="flex-1">{item.name}{extraIds.has(item.id) && <span className="ml-2 text-xs text-[hsl(var(--muted-foreground))]">added</span>}</span>
              <span data-testid={`mix-amount-${item.id}`} className="font-semibold tabular-nums">{formatAmount(scaleAmount(item.amount, item.unit, progress.tankLitres))}</span>
            </label>
            {extraIds.has(item.id) && !readOnly && <button type="button" aria-label={`Remove ${item.name}`} onClick={() => update({ ...progress, extras: progress.extras.filter((extra) => extra.id !== item.id), ticked: progress.ticked.filter((id) => id !== item.id) })} className="flex size-11 items-center justify-center rounded-full hover:bg-[hsl(var(--muted))]"><X size={16} /></button>}
          </li>
        ))}
      </ol>
      <p className="text-xs text-[hsl(var(--muted-foreground))]">Amounts are for a {progress.tankLitres} L tank. Put them in from the top down.</p>
      {warnings.length > 0 && (
        <div data-testid="mix-warnings" className="space-y-2 rounded-xl border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">
          <ul className="space-y-1">{warnings.map((warning) => <li key={warning.ruleId} className="flex gap-2"><AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{warning.message}</li>)}</ul>
          <label className="flex min-h-11 items-center gap-3 font-semibold">
            <input type="checkbox" checked={progress.checked} disabled={readOnly} onChange={(event) => update({ ...progress, checked: event.target.checked })} className="size-5 accent-amber-600" />Checked with Harnold
          </label>
        </div>
      )}
      {!readOnly && (adding
        ? <AddFromStock setup={setup} onCancel={() => setAdding(false)} onAdd={(item) => { update({ ...progress, extras: [...progress.extras, item] }); setAdding(false); }} />
        : <div className="flex flex-wrap gap-2">
            <button type="button" className={button} onClick={() => update(nextTank(progress))}>Next tank</button>
            <button type="button" className={button} onClick={() => setAdding(true)}><Plus size={15} aria-hidden="true" />Add from stock</button>
          </div>)}
    </section>
  );
}

function AddFromStock({ setup, onAdd, onCancel }: { setup: SpraySetup; onAdd: (item: MixItem) => void; onCancel: () => void }) {
  const stock = setup.products.filter((product) => !product.hidden);
  const [productId, setProductId] = useState(stock[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const product = stock.find((item) => item.id === productId);
  const [unit, setUnit] = useState<SprayUnit>(product?.unit ?? 'L');
  const value = Number(amount);
  const ready = Boolean(product) && amount.trim() !== '' && Number.isFinite(value) && value > 0;
  const field = 'min-h-11 rounded-xl border border-[hsl(var(--border))] bg-transparent px-2 text-sm';
  return (
    <div className="space-y-2 rounded-xl bg-[hsl(var(--muted))] p-3">
      <label className="block text-sm font-semibold">Product
        <select value={productId} onChange={(event) => { setProductId(event.target.value); setUnit(stock.find((item) => item.id === event.target.value)?.unit ?? 'L'); }} className={`${field} mt-1 block w-full`}>
          {stock.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <div className="flex gap-2">
        <label className="flex-1 text-sm font-semibold">Amount per 100 L
          <input type="number" inputMode="decimal" min={0} value={amount} onChange={(event) => setAmount(event.target.value)} className={`${field} mt-1 block w-full`} />
        </label>
        <label className="text-sm font-semibold">Unit
          <select value={unit} onChange={(event) => setUnit(event.target.value as SprayUnit)} className={`${field} mt-1 block`}>
            {UNITS.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={!ready} onClick={() => product && onAdd({ id: `extra-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, productId: product.id, name: product.name, amount: value, unit })} className={`${button} disabled:opacity-40`}>Add to mix</button>
        <button type="button" onClick={onCancel} className={button}>Cancel</button>
      </div>
    </div>
  );
}
