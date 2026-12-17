import { useState } from 'react';
import type { SprayBlockInfo, SprayRecord, SprayRecordSendInput } from '@workspace/api-client-react';
import { dayLabel } from '@/lib/plan-layout';
import { productTotal } from '@/lib/spray-record';

const buttonClass = 'min-h-11 rounded-xl border border-[hsl(var(--border))] px-3 text-sm font-semibold hover:bg-[hsl(var(--muted))] disabled:opacity-50';
const inputClass = 'field-input w-full';

interface BlockDraft { crop: string; area: string }

function startingDrafts(record: SprayRecord, blocksInfo: SprayBlockInfo[]): BlockDraft[] {
  return record.blocks.map((block) => {
    const last = blocksInfo.find((info) => info.placeId && info.placeId === block.placeId);
    const areaHa = block.areaHa ?? last?.areaHa ?? null;
    return { crop: block.crop.trim() || last?.crop || '', area: areaHa === null ? '' : String(areaHa) };
  });
}

function parseArea(text: string): number | null | undefined {
  if (!text.trim()) return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** One crew BioGro record for Harnold to check and send to the diary. */
export function BiogroCheck({ record, blocksInfo, onSend, onNotApplied }: {
  record: SprayRecord;
  blocksInfo: SprayBlockInfo[];
  onSend: (input: SprayRecordSendInput) => Promise<unknown>;
  onNotApplied: () => Promise<unknown>;
}) {
  const [drafts, setDrafts] = useState(() => startingDrafts(record, blocksInfo));
  const [target, setTarget] = useState(record.target);
  const [justification, setJustification] = useState(record.justification);
  const [weather, setWeather] = useState(record.weather);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const litres = record.blocks.reduce((sum, block) => sum + block.litres, 0);

  const setDraft = (index: number, change: Partial<BlockDraft>) =>
    setDrafts((current) => current.map((draft, at) => (at === index ? { ...draft, ...change } : draft)));

  const run = async (work: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setError('');
    try { await work(); } catch (cause) { setError(cause instanceof Error && cause.message ? cause.message : fallback); } finally { setBusy(false); }
  };

  const send = () => {
    if (drafts.some((draft) => !draft.crop.trim())) { setError('Put in the crop on each block.'); return; }
    if (!target.trim()) { setError('Put in the target.'); return; }
    const areas = drafts.map((draft) => parseArea(draft.area));
    if (areas.some((area) => area === undefined)) { setError('Area must be a number of hectares, or left empty.'); return; }
    const blocks = record.blocks.map((block, index) => ({ ...block, crop: drafts[index].crop.trim(), areaHa: areas[index] ?? null }));
    void run(() => onSend({ blocks, target: target.trim(), justification: justification.trim(), weather: weather.trim() }), 'Could not send the record.');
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
        {record.blocks.map((block, index) => (
          <div key={block.placeId || block.name} data-testid={`biogro-block-${block.placeId}`} className="grid gap-2 sm:grid-cols-[1fr_1fr_6rem] sm:items-end">
            <p className="text-sm sm:col-span-3"><span className="font-semibold">{block.name}</span> · {block.litres} L</p>
            <label className="text-xs">Crop<input aria-label={`Crop on ${block.name}`} className={inputClass} value={drafts[index].crop} onChange={(event) => setDraft(index, { crop: event.target.value })} /></label>
            <label className="text-xs">Area (ha)<input aria-label={`Area in ha on ${block.name}`} inputMode="decimal" className={inputClass} value={drafts[index].area} onChange={(event) => setDraft(index, { area: event.target.value })} /></label>
          </div>
        ))}
        <label className="block text-xs">Target<input aria-label="Target" className={inputClass} value={target} onChange={(event) => setTarget(event.target.value)} placeholder="e.g. black spot, leaf feed" /></label>
        <label className="block text-xs">Justification<input aria-label="Justification" className={inputClass} value={justification} onChange={(event) => setJustification(event.target.value)} /></label>
        <label className="block text-xs">Weather<input aria-label="Weather" className={inputClass} value={weather} onChange={(event) => setWeather(event.target.value)} /></label>
      </div>

      {error && <p role="alert" className="mt-2 rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} className={`${buttonClass} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`} onClick={send}>Send to BioGro diary</button>
        <button type="button" disabled={busy} className={buttonClass} onClick={() => void run(onNotApplied, 'Could not mark it not applied.')}>Not applied</button>
      </div>
    </li>
  );
}
