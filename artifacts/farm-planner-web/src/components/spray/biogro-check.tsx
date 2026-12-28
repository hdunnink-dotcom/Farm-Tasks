import { useEffect, useRef, useState } from 'react';
import type { SprayBlockInfo, SprayRecord, SprayRecordPrefill, SprayRecordSendInput } from '@workspace/api-client-react';
import { aucklandDate } from '@workspace/planner-rules';
import { dayLabel } from '@/lib/plan-layout';
import { productTotal } from '@/lib/spray-record';

const buttonClass = 'min-h-11 rounded-xl border border-[hsl(var(--border))] px-3 text-sm font-semibold hover:bg-[hsl(var(--muted))] disabled:opacity-50';
const inputClass = 'field-input w-full';

/** What Harnold typed on a block; a field they have not touched stays out. */
type BlockEdit = Partial<Record<'name' | 'litres' | 'crop' | 'area' | 'trees', string>>;
const numberText = (value: number | null | undefined) => (value === null || value === undefined ? '' : String(value));

function parseNumber(text: string): number | null | undefined {
  if (!text.trim()) return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

/**
 * One crew BioGro record for Harnold to check and send to the diary. Empty fields are filled
 * with what the app knows; what the crew or Harnold put in always stays.
 */
export function BiogroCheck({ record, blocksInfo, onSend, onNotApplied, loadPrefill, loadWeather }: {
  record: SprayRecord;
  blocksInfo: SprayBlockInfo[];
  onSend: (input: SprayRecordSendInput) => Promise<unknown>;
  onNotApplied: () => Promise<unknown>;
  loadPrefill?: () => Promise<SprayRecordPrefill>;
  loadWeather?: (date: string) => Promise<string>;
}) {
  const [prefill, setPrefill] = useState<SprayRecordPrefill | null>(null);
  const [dayWeather, setDayWeather] = useState('');
  const [edits, setEdits] = useState<Record<number, BlockEdit>>({});
  const [typed, setTyped] = useState<{ target?: string; justification?: string; weather?: string }>({});
  const [date, setDate] = useState(record.date);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const loaders = useRef({ loadPrefill, loadWeather });
  loaders.current = { loadPrefill, loadWeather };

  // Without signal the fields just stay as they are, to fill in by hand.
  useEffect(() => {
    let current = true;
    loaders.current.loadPrefill?.().then((known) => { if (current) setPrefill(known); }, () => undefined);
    return () => { current = false; };
  }, [record.id]);
  useEffect(() => {
    if (record.weather.trim() || !date) return undefined;
    let current = true;
    setDayWeather('');
    loaders.current.loadWeather?.(date).then((text) => { if (current) setDayWeather(text); }, () => undefined);
    return () => { current = false; };
  }, [record.id, record.weather, date]);

  const drafts = record.blocks.map((block, index) => {
    const last = blocksInfo.find((info) => info.placeId && info.placeId === block.placeId);
    const known = prefill?.blocks[index];
    return {
      name: block.placeId ? block.name : known?.name || block.name,
      litres: String(block.litres),
      crop: block.crop.trim() || last?.crop || known?.crop || '',
      area: numberText(block.areaHa ?? last?.areaHa ?? known?.areaHa),
      trees: block.trees?.trim() || known?.trees || '',
      ...edits[index],
    };
  });
  const target = typed.target ?? (record.target || prefill?.target || '');
  const justification = typed.justification ?? (record.justification || prefill?.justification || '');
  const weather = typed.weather ?? (record.weather || dayWeather);
  const litres = drafts.reduce((sum, draft) => sum + (parseNumber(draft.litres) ?? 0), 0);
  const plannedDates = prefill?.plannedDates ?? [];
  const plannedDay = plannedDates.length === 1 && plannedDates[0] < date ? plannedDates[0] : '';

  const setDraft = (index: number, change: BlockEdit) => setEdits((current) => ({ ...current, [index]: { ...current[index], ...change } }));

  const run = async (work: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setError('');
    try { await work(); } catch (cause) { setError(cause instanceof Error && cause.message ? cause.message : fallback); } finally { setBusy(false); }
  };

  const send = () => {
    if (!date) { setError('Put in the day it was sprayed.'); return; }
    if (drafts.some((draft) => !parseNumber(draft.litres))) { setError('Put in the litres on each block.'); return; }
    if (drafts.some((draft) => !draft.crop.trim())) { setError('Put in the crop on each block.'); return; }
    if (!target.trim()) { setError('Put in the target.'); return; }
    const areas = drafts.map((draft) => parseNumber(draft.area));
    if (areas.some((area) => area === undefined)) { setError('Area must be a number of hectares, or left empty.'); return; }
    const blocks = record.blocks.map((block, index) => ({
      placeId: block.placeId, name: drafts[index].name.trim() || block.name, litres: parseNumber(drafts[index].litres) ?? block.litres,
      crop: drafts[index].crop.trim(), areaHa: areas[index] ?? null, trees: drafts[index].trees.trim(),
    }));
    void run(() => onSend({ blocks, date, target: target.trim(), justification: justification.trim(), weather: weather.trim() }), 'Could not send the record.');
  };

  return (
    <li data-testid={`biogro-check-${record.id}`} className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3">
      <p className="font-semibold">{record.taskTitle}</p>
      <p className="text-xs text-[hsl(var(--muted-foreground))]">{dayLabel(record.date)} · {record.operatorName} · {record.tanks} x {record.tankLitres} L tank{record.equipment ? ` · ${record.equipment}` : ''}</p>

      <ul className="mt-2 space-y-1 text-sm">
        {record.products.map((product) => (
          <li key={product.productId || product.name} data-testid={`biogro-product-${product.productId}`}>
            <span className="font-semibold">{product.name}</span> {product.amount} {product.unit} per 100 L, {productTotal(product, litres)} in all · {product.batch.trim() ? `Batch ${product.batch.trim()}` : 'No batch'}
          </li>
        ))}
      </ul>

      {record.warnings.length > 0 && (
        <div data-testid="biogro-warnings" className="mt-2 rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">
          <ul className="list-disc pl-4">{record.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
          <p className="mt-1 font-semibold">{record.checkedWithHarnold ? 'Checked with Harnold' : 'Not checked with Harnold'}</p>
        </div>
      )}

      <div className="mt-3 space-y-2">
        {prefill && <p className="text-xs text-[hsl(var(--muted-foreground))]">The app filled in what it knows. Check it, then send it.</p>}
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs">Day sprayed<input type="date" aria-label="Day sprayed" className={inputClass} value={date} max={aucklandDate(new Date())} onChange={(event) => setDate(event.target.value)} /></label>
          {plannedDay && <button type="button" className={buttonClass} onClick={() => setDate(plannedDay)}>It was {dayLabel(plannedDay)}</button>}
        </div>
        {record.blocks.map((block, index) => (
          <div key={block.placeId || block.name} data-testid={`biogro-block-${block.placeId}`} className="grid grid-cols-2 gap-2 sm:grid-cols-[5rem_1fr_6rem_1fr] sm:items-end">
            {block.placeId
              ? <p className="col-span-full text-sm font-semibold">{block.name}</p>
              : <label className="col-span-full text-xs">Block<input aria-label="Block name" maxLength={120} className={inputClass} value={drafts[index].name} onChange={(event) => setDraft(index, { name: event.target.value })} /></label>}
            <label className="text-xs">Litres<input aria-label={`Litres on ${block.name}`} inputMode="decimal" className={inputClass} value={drafts[index].litres} onChange={(event) => setDraft(index, { litres: event.target.value })} /></label>
            <label className="text-xs">Crop<input aria-label={`Crop on ${block.name}`} maxLength={80} className={inputClass} value={drafts[index].crop} onChange={(event) => setDraft(index, { crop: event.target.value })} /></label>
            <label className="text-xs">Area (ha)<input aria-label={`Area in ha on ${block.name}`} inputMode="decimal" className={inputClass} value={drafts[index].area} onChange={(event) => setDraft(index, { area: event.target.value })} /></label>
            <label className="text-xs">Trees or plants<input aria-label={`Trees or plants on ${block.name}`} maxLength={80} className={inputClass} value={drafts[index].trees} onChange={(event) => setDraft(index, { trees: event.target.value })} placeholder="e.g. 25 trees" /></label>
          </div>
        ))}
        <label className="block text-xs">Target<textarea aria-label="Target" rows={2} maxLength={300} className={inputClass} value={target} onChange={(event) => setTyped((now) => ({ ...now, target: event.target.value }))} placeholder="e.g. black spot, leaf feed" /></label>
        <label className="block text-xs">Justification<textarea aria-label="Justification" rows={3} maxLength={600} className={inputClass} value={justification} onChange={(event) => setTyped((now) => ({ ...now, justification: event.target.value }))} /></label>
        <label className="block text-xs">Weather<textarea aria-label="Weather" rows={2} maxLength={200} className={inputClass} value={weather} onChange={(event) => setTyped((now) => ({ ...now, weather: event.target.value }))} /></label>
      </div>

      {error && <p role="alert" className="mt-2 rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} className={`${buttonClass} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`} onClick={send}>Send to BioGro diary</button>
        <button type="button" disabled={busy} className={buttonClass} onClick={() => void run(onNotApplied, 'Could not mark it not applied.')}>Not applied</button>
      </div>
    </li>
  );
}
