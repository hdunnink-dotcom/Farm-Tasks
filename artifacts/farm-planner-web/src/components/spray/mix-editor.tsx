import { useState } from 'react';
import { Link } from 'wouter';
import { ArrowDown, ArrowUp, Check, Plus, X } from 'lucide-react';
import type { MixItem, SavedMix, SprayProduct } from '@workspace/api-client-react';
import { defaultSprayRules, mixWarnings, parseMixNotes, pickRate, type MixFit, type SprayRule, type SprayUnit } from '@workspace/planner-rules';
import { mixPart, productFit, productFor } from '@/lib/spray-mix';
import { FitTag, MixGuide } from './product-notes';
import { WarningLines } from './warning-lines';

const UNITS: SprayUnit[] = ['L', 'mL', 'kg', 'g'];
const field = 'min-h-11 rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-sm';
const iconButton = 'flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-[hsl(var(--muted))] disabled:opacity-30';

const newId = () => `mix-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

const nameKey = (name: string) => name.trim().toLowerCase();

/** The stock to pick from while a line is open: tank products first, narrowed by what is typed. */
export function stockChoices(stock: SprayProduct[], typed: string): SprayProduct[] {
  const needle = nameKey(typed);
  const exact = stock.some((product) => nameKey(product.name) === needle);
  return stock.filter((product) => !needle || exact || nameKey(product.name).includes(needle))
    .sort((a, b) => Number(!a.tags.length) - Number(!b.tags.length) || a.name.localeCompare(b.name, 'en-NZ'));
}

function StockList({ stock, typed, inMix, rateText, fitOf, onPick, onClose }: {
  stock: SprayProduct[];
  typed: string;
  inMix: Set<string>;
  rateText: (product: SprayProduct) => string;
  /** Whether it can go in with the other lines; nothing when there are none. */
  fitOf: (product: SprayProduct) => MixFit | null;
  onPick: (product: SprayProduct) => void;
  onClose: () => void;
}) {
  const choices = stockChoices(stock, typed);
  return (
    <div data-testid="stock-list" className="basis-full rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))]">
      <ul aria-label="Products in stock" className="max-h-64 overflow-y-auto p-1">
        {choices.map((product) => {
          const fit = fitOf(product);
          return <li key={product.id}>
            <button type="button" onClick={() => onPick(product)} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm hover:bg-[hsl(var(--muted))]">
              <span className="min-w-0 flex-1"><span className="block font-semibold">{product.name}</span>{!product.approved && <span className="block text-xs font-semibold text-red-700">Check BioGro approval</span>}{fit && <FitTag fit={fit} />}</span>
              {rateText(product) && <span className="shrink-0 text-xs text-[hsl(var(--muted-foreground))]">{rateText(product)}</span>}
              {inMix.has(product.id) && <Check size={14} aria-label="In the mix" className="shrink-0 text-[hsl(var(--primary))]" />}
            </button>
          </li>;
        })}
        {!choices.length && <li className="px-2 py-3 text-sm text-[hsl(var(--muted-foreground))]">Not in the list. It is kept as you typed it.</li>}
      </ul>
      <button type="button" onClick={onClose} className="min-h-11 w-full border-t border-[hsl(var(--border))] text-xs font-semibold">Close the list</button>
    </div>
  );
}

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
  /** The line whose product list is open. */
  const [openLine, setOpenLine] = useState('');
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
    items: value.filter((item) => item.name.trim()).map((item) => mixPart(item, products)),
    places, date, recent: [], rules,
  });

  return (
    <div data-testid="mix-editor" className="space-y-3 rounded-xl border border-[hsl(var(--border))] p-4">
      <div>
        <p className="text-sm font-semibold">Spray mix</p>
        <p className="text-xs text-[hsl(var(--muted-foreground))]">Per 100 L of water, in the order it goes in the tank. The crew get the amounts for their tank size.</p>
      </div>
      {!stock.length && <p data-testid="no-stock" className="text-sm text-[hsl(var(--muted-foreground))]">No products loaded yet, so there is no list to pick from. <Link href="/spray-setup" className="font-semibold underline">Load them from the input register</Link>.</p>}
      {value.length > 0 && (
        <ol className="space-y-2">
          {value.map((item, index) => {
            const label = item.name.trim() || `line ${index + 1}`;
            return (
              <li key={item.id} className="flex flex-wrap items-center gap-1">
                <input aria-label={`Product ${index + 1}`} value={item.name} maxLength={120} placeholder="Product" autoComplete="off"
                  onFocus={() => setOpenLine(item.id)}
                  onChange={(event) => { setOpenLine(item.id); change(index, link({ ...item, name: event.target.value })); }} className={`${field} min-w-0 basis-full sm:basis-0 sm:flex-1`} />
                {openLine === item.id && stock.length > 0 && <div className="contents sm:order-last sm:flex sm:basis-full"><StockList stock={stock} typed={item.name}
                  inMix={new Set(value.map((line) => line.productId))}
                  rateText={(product) => { const rate = pickRate(product.rates, places.map((place) => place.name)); return rate ? `${rate.amount} ${rate.unit} per 100 L` : ''; }}
                  fitOf={(product) => {
                    const others = value.filter((line) => line.id !== item.id && line.name.trim());
                    return others.length ? productFit(product, others, { places, date, recent: [], rules }, products) : null;
                  }}
                  onPick={(product) => { change(index, link({ ...item, name: product.name })); setOpenLine(''); }} onClose={() => setOpenLine('')} /></div>}
                <input type="number" inputMode="decimal" min={0} onFocus={() => setOpenLine('')} aria-label={`Amount ${index + 1} per 100 L`} value={Number.isFinite(item.amount) ? item.amount : ''}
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
      <MixGuide items={value} products={products} />
      {mixId && linkedName && (
        <p data-testid="mix-link" className="flex items-center gap-2 text-xs text-[hsl(var(--muted-foreground))]">
          Saved mix: <span className="font-semibold text-[hsl(var(--foreground))]">{linkedName}</span>
          <button type="button" onClick={() => onMixIdChange?.('')} className="underline">Unlink</button>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => { const id = newId(); onChange([...value, { id, productId: '', name: '', amount: 0, unit: 'L' }]); setOpenLine(id); }}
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
