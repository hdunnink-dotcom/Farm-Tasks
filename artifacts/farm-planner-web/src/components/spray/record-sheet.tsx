import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { FarmTask, MixItem, Place, SprayBlockInfo, SprayRecordInput } from '@workspace/api-client-react';
import { Sheet } from '@/components/plan/finish-sheets';
import { productTotal, recordProducts, splitLitres, startingBlocks } from '@/lib/spray-record';

const field = 'min-h-11 rounded-lg border border-[hsl(var(--border))] bg-transparent px-3 text-base';
const button = 'min-h-11 rounded-lg px-4 text-sm font-semibold';

/** The BioGro record for a spray job: where it went, how much, batches and weather. Harnold checks it before it goes in the diary. */
export function RecordSheet({ task, items, warnings, checked: startChecked, tankLitres, tanks: startTanks, blocksInfo, places, date, onSave, onClose }: {
  task: FarmTask;
  items: MixItem[];
  warnings: string[];
  checked: boolean;
  tankLitres: number;
  tanks: number;
  blocksInfo: SprayBlockInfo[];
  places: Place[];
  date: string;
  onSave: (input: SprayRecordInput) => void;
  onClose: () => void;
}) {
  const startCount = Math.max(1, startTanks);
  const [tanks, setTanks] = useState(String(startCount));
  const [blocks, setBlocks] = useState(() => startingBlocks(task, places, blocksInfo, startCount * tankLitres));
  const [litres, setLitres] = useState(() => blocks.map((block) => String(block.litres)));
  const [products, setProducts] = useState(() => recordProducts(items));
  const [weather, setWeather] = useState('');
  const [equipment, setEquipment] = useState('');
  const [checked, setChecked] = useState(startChecked);
  const [problem, setProblem] = useState('');

  const changeTanks = (text: string) => {
    setTanks(text);
    setProblem('');
    const count = Number(text);
    if (Number.isFinite(count) && count > 0) setLitres(splitLitres(count * tankLitres, blocks.length).map(String));
  };

  const save = () => {
    const amounts = litres.map(Number);
    if (amounts.some((value, index) => !litres[index].trim() || !Number.isFinite(value) || value <= 0)) { setProblem('Put in the litres sprayed on each block.'); return; }
    const count = Number(tanks);
    if (!Number.isFinite(count) || count < 0) { setProblem('Put in the number of tanks.'); return; }
    if (warnings.length && !checked) { setProblem('Tick Checked with Harnold to save this record.'); return; }
    onSave({
      taskId: task.id, date, tankLitres, tanks: count,
      blocks: blocks.map((block, index) => ({ ...block, litres: amounts[index] })),
      products: products.map((product) => ({ ...product, batch: product.batch.trim() })),
      weather: weather.trim(), equipment: equipment.trim(), warnings, checkedWithHarnold: warnings.length ? checked : false,
    });
  };

  return (
    <Sheet label={`BioGro record for ${task.task}`} eyebrow="BioGro record" title={task.task} onClose={onClose}>
      <div className="space-y-4">
        <label className="flex items-center gap-2 text-sm font-semibold">Tanks
          <input type="number" inputMode="numeric" min={0} aria-label="Tanks" value={tanks} onChange={(event) => changeTanks(event.target.value)} className={`${field} w-20`} />
          <span className="font-normal text-[hsl(var(--muted-foreground))]">of {tankLitres} L</span>
        </label>

        <div className="space-y-3">
          <p className="text-sm font-semibold">Where it went</p>
          {blocks.map((block, index) => (
            <div key={`${block.placeId}-${index}`} className="rounded-lg border border-[hsl(var(--border))] p-3">
              <label className="flex items-center justify-between gap-2 text-sm font-semibold">{block.name}
                <span className="flex items-center gap-1 font-normal">
                  <input type="number" inputMode="decimal" min={0} aria-label={`Litres on ${block.name}`} value={litres[index]}
                    onChange={(event) => { const next = [...litres]; next[index] = event.target.value; setLitres(next); setProblem(''); }} className={`${field} w-24`} /> L
                </span>
              </label>
              <p data-testid={`block-totals-${block.placeId}`} className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">
                {products.map((product) => `${product.name} ${productTotal(product, Number(litres[index]) || 0)}`).join(' · ')}
              </p>
            </div>
          ))}
        </div>

        <div className="space-y-2">
          <p className="text-sm font-semibold">Batch numbers</p>
          {products.map((product, index) => (
            <label key={`${product.productId}-${index}`} className="flex items-center justify-between gap-2 text-sm">
              <span>{product.name} <span className="text-xs text-[hsl(var(--muted-foreground))]">{product.amount} {product.unit} per 100 L</span></span>
              <input aria-label={`Batch for ${product.name}`} value={product.batch} maxLength={80}
                onChange={(event) => setProducts(products.map((item, at) => at === index ? { ...item, batch: event.target.value } : item))} className={`${field} w-32`} />
            </label>
          ))}
        </div>

        <label className="block text-sm font-semibold">Weather
          <input value={weather} maxLength={200} placeholder="Dry, light wind, 18 degrees" onChange={(event) => setWeather(event.target.value)} className={`${field} mt-1 block w-full`} />
        </label>
        <label className="block text-sm font-semibold">Equipment
          <input value={equipment} maxLength={120} placeholder="100 L tank with handgun" onChange={(event) => setEquipment(event.target.value)} className={`${field} mt-1 block w-full`} />
        </label>

        {warnings.length > 0 && (
          <div data-testid="record-warnings" className="space-y-2 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">
            <ul className="space-y-1">{warnings.map((warning) => <li key={warning} className="flex gap-2"><AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{warning}</li>)}</ul>
            <label className="flex min-h-11 items-center gap-3 font-semibold">
              <input type="checkbox" checked={checked} onChange={(event) => { setChecked(event.target.checked); setProblem(''); }} className="size-5 accent-amber-600" />Checked with Harnold
            </label>
          </div>
        )}

        {problem && <p role="alert" className="rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">{problem}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${button} border border-[hsl(var(--border))]`}>Not now</button>
          <button type="button" onClick={save} className={`${button} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`}>Save record</button>
        </div>
      </div>
    </Sheet>
  );
}
