import { useId, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import type { MixItem, SavedMix, SprayProduct } from '@workspace/api-client-react';
import { defaultSprayRules, mixWarnings, parseMixNotes, pickRate, type SprayRule, type SprayUnit } from '@workspace/planner-rules';
import { productFor } from '@/lib/spray-mix';
import { WarningLines } from './warning-lines';

const UNITS: SprayUnit[] = ['L', 'mL', 'kg', 'g'];
const field = 'min-h-11 rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-sm';
const iconButton = 'flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-[hsl(var(--muted))] disabled:opacity-30';

const newId = () => `mix-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** Harnold's spray mix on the job form: products per 100 L of water, in mixing order. */
export function MixEditor({ value, onChange, products, notes, rules = defaultSprayRules(), places = [], date = '0000-01-01', savedMixes = [], mixId = '', onMixIdChange, onSaveMix }: {
  value: MixItem[];
  onChange: (mix: MixItem[]) => void;
  products: SprayProduct[];
  notes: string;
  rules?: SprayRule[];
  /** The job's places and first day, for the place and season rules and the farm rates. */
  places?: Array<{ id: string; name: string; group: string }>;
  date?: string;
  savedMixes?: SavedMix[];
  /** The saved mix this job is linked to. */
  mixId?: string;
  onMixIdChange?: (mixId: string) => void;
  onSaveMix?: (name: string, items: MixItem[]) => Promise<SavedMix>;
}) {
  const listId = useId();
  const stock = products.filter((product) => !product.hidden);
  const fromNotes = parseMixNotes(notes);
  const [naming, setNaming] = useState(false);
  const [mixName, setMixName] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveProblem, setSaveProblem] = useState('');
  const [savedName, setSavedName] = useState<Record<string, string>>({});
  const linkedName = savedMixes.find((mix) => mix.id === mixId)?.name ?? savedName[mixId];
  const named = value.filter((item) => item.name.trim());

  const link = (item: MixItem): MixItem => {
    const product = productFor({ ...item, productId: '' }, stock);
    if (!product) return { ...item, productId: '' };
    // A newly picked stock product with no amount yet takes the farm rate.
    const rate = product.id !== item.productId && !item.amount ? pickRate(product.rates, places.map((place) => place.name)) : null;
    return { ...item, productId: product.id, name: product.name, ...(rate ? { amount: rate.amount, unit: rate.unit } : {}) };
  };
  const useSaved = (id: string) => {
    const mix = savedMixes.find((item) => item.id === id);
    if (!mix) return;
    onChange(mix.items.map((item) => ({ ...item, id: newId() })));
    onMixIdChange?.(mix.id);
  };
  const saveMix = async () => {
    const name = mixName.trim();
    if (!name || !onSaveMix) return;
    setSaving(true);
    setSaveProblem('');
    try {
      const saved = await onSaveMix(name, named);
      setSavedName((current) => ({ ...current, [saved.id]: saved.name }));
      onMixIdChange?.(saved.id);
      setNaming(false);
      setMixName('');
    } catch {
      setSaveProblem('Could not save the mix. Try again.');
    } finally {
      setSaving(false);
    }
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
      return { name: item.name, tags: product?.tags ?? [], approved: product ? product.approved : true, productId: product?.id ?? (item.productId || undefined) };
    }),
    places, date, recent: [], rules,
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
                  onChange={(event) => change(index, link({ ...item, name: event.target.value }))} className={`${field} min-w-0 basis-full sm:basis-0 sm:flex-1`} />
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
      <WarningLines testId="mix-editor-warnings" warnings={warnings} />
      {mixId && linkedName && (
        <p data-testid="mix-link" className="flex items-center gap-2 text-xs text-[hsl(var(--muted-foreground))]">
          Saved mix: <span className="font-semibold text-[hsl(var(--foreground))]">{linkedName}</span>
          <button type="button" onClick={() => onMixIdChange?.('')} className="underline">Unlink</button>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onChange([...value, { id: newId(), productId: '', name: '', amount: 0, unit: 'L' }])}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[hsl(var(--border))] px-3 text-sm font-semibold"><Plus size={15} aria-hidden="true" />Add product</button>
        {fromNotes.length > 0 && (
          <button type="button" onClick={() => onChange(fromNotes.map((line) => link({ id: newId(), productId: '', name: line.name, amount: line.amount, unit: line.unit })))}
            className="inline-flex min-h-11 items-center rounded-lg border border-[hsl(var(--border))] px-3 text-sm font-semibold">Read from notes</button>
        )}
        {savedMixes.length > 0 && (
          <select aria-label="Use a saved mix" value="" onChange={(event) => useSaved(event.target.value)} className={field}>
            <option value="">Use a saved mix</option>
            {savedMixes.map((mix) => <option key={mix.id} value={mix.id}>{mix.name}</option>)}
          </select>
        )}
        {onSaveMix && named.length > 0 && !naming && (
          <button type="button" onClick={() => { setNaming(true); setMixName(linkedName ?? ''); }}
            className="inline-flex min-h-11 items-center rounded-lg border border-[hsl(var(--border))] px-3 text-sm font-semibold">Save as a mix</button>
        )}
      </div>
      {naming && (
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="Mix name" value={mixName} maxLength={80} placeholder="Olive foliar" onChange={(event) => setMixName(event.target.value)} className={`${field} min-w-0 flex-1`} />
          <button type="button" disabled={!mixName.trim() || saving} onClick={() => void saveMix()}
            className="inline-flex min-h-11 items-center rounded-lg bg-[hsl(var(--primary))] px-3 text-sm font-semibold text-[hsl(var(--primary-foreground))] disabled:opacity-40">Save mix</button>
          <button type="button" onClick={() => { setNaming(false); setSaveProblem(''); }} className="inline-flex min-h-11 items-center rounded-lg border border-[hsl(var(--border))] px-3 text-sm font-semibold">Cancel</button>
          {saveProblem && <p role="alert" className="w-full text-sm text-red-700">{saveProblem}</p>}
        </div>
      )}
    </div>
  );
}
