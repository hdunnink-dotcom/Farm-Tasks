import { useId } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import type { MixItem, SprayProduct } from '@workspace/api-client-react';
import { defaultSprayRules, mixWarnings, parseMixNotes, type SprayRule, type SprayUnit } from '@workspace/planner-rules';
import { productFor } from '@/lib/spray-mix';

const UNITS: SprayUnit[] = ['L', 'mL', 'kg', 'g'];
const field = 'min-h-11 rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-sm';
const iconButton = 'flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-[hsl(var(--muted))] disabled:opacity-30';

const newId = () => `mix-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** Harnold's spray mix on the job form: products per 100 L of water, in mixing order. */
export function MixEditor({ value, onChange, products, notes, rules = defaultSprayRules() }: {
  value: MixItem[];
  onChange: (mix: MixItem[]) => void;
  products: SprayProduct[];
  notes: string;
  rules?: SprayRule[];
}) {
  const listId = useId();
  const stock = products.filter((product) => !product.hidden);
  const fromNotes = parseMixNotes(notes);

  const link = (item: MixItem): MixItem => {
    const product = productFor({ ...item, productId: '' }, stock);
    return product ? { ...item, productId: product.id, name: product.name } : { ...item, productId: '' };
  };
  const change = (index: number, next: MixItem) => onChange(value.map((item, at) => at === index ? next : item));
  const move = (index: number, by: number) => {
    const next = [...value];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item);
    onChange(next);
  };
  const warnings = mixWarnings({
    items: value.filter((item) => item.name.trim()).map((item) => {
      const product = productFor(item, products);
      return { name: item.name, tags: product?.tags ?? [], approved: product ? product.approved : true };
    }),
    places: [], date: '0000-01-01', recent: [], rules,
  });

  return (
    <div data-testid="mix-editor" className="space-y-3 rounded-xl border border-[hsl(var(--border))] p-4">
      <div>
        <p className="text-sm font-semibold">Spray mix</p>
        <p className="text-xs text-[hsl(var(--muted-foreground))]">Per 100 L of water, in the order it goes in the tank. The crew get the amounts for their tank size.</p>
      </div>
      <datalist id={listId}>{stock.map((product) => <option key={product.id} value={product.name} />)}</datalist>
      {value.length > 0 && (
        <ol className="space-y-2">
          {value.map((item, index) => {
            const label = item.name.trim() || `line ${index + 1}`;
            return (
              <li key={item.id} className="flex flex-wrap items-center gap-1">
                <input list={listId} aria-label={`Product ${index + 1}`} value={item.name} maxLength={120} placeholder="Product"
                  onChange={(event) => change(index, link({ ...item, name: event.target.value }))} className={`${field} min-w-0 flex-1`} />
                <input type="number" inputMode="decimal" min={0} aria-label={`Amount ${index + 1} per 100 L`} value={Number.isFinite(item.amount) ? item.amount : ''}
                  onChange={(event) => change(index, { ...item, amount: Number(event.target.value) || 0 })} className={`${field} w-20`} />
                <select aria-label={`Unit ${index + 1}`} value={item.unit} onChange={(event) => change(index, { ...item, unit: event.target.value as SprayUnit })} className={field}>
                  {UNITS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                </select>
                <button type="button" aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => move(index, -1)} className={iconButton}><ArrowUp size={15} /></button>
                <button type="button" aria-label={`Move ${label} down`} disabled={index === value.length - 1} onClick={() => move(index, 1)} className={iconButton}><ArrowDown size={15} /></button>
                <button type="button" aria-label={`Remove ${label}`} onClick={() => onChange(value.filter((_, at) => at !== index))} className={iconButton}><X size={15} /></button>
              </li>
            );
          })}
        </ol>
      )}
      {warnings.length > 0 && (
        <ul data-testid="mix-editor-warnings" className="space-y-1 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">
          {warnings.map((warning) => <li key={warning.ruleId} className="flex gap-2"><AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{warning.message}</li>)}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onChange([...value, { id: newId(), productId: '', name: '', amount: 0, unit: 'L' }])}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[hsl(var(--border))] px-3 text-sm font-semibold"><Plus size={15} aria-hidden="true" />Add product</button>
        {fromNotes.length > 0 && (
          <button type="button" onClick={() => onChange(fromNotes.map((line) => link({ id: newId(), productId: '', name: line.name, amount: line.amount, unit: line.unit })))}
            className="inline-flex min-h-11 items-center rounded-lg border border-[hsl(var(--border))] px-3 text-sm font-semibold">Read from notes</button>
        )}
      </div>
    </div>
  );
}
