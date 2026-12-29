import { useId, useState } from 'react';
import type { PlantCount } from '@workspace/api-client-react';
import { plantsText } from '@/lib/planting-areas';
import { button, input, label, mainButton, muted } from './field-parts';

export type PlantedKind = 'planted' | 'partPlanted';
type Kind = Omit<PlantCount, 'plants'>;

const whole = (text: string) => Math.min(100_000, Number(text.replace(/\D/g, '')));

/** What really went in, per kind. For the whole area, what is still to go in is filled in already. */
export function PlantedForm({ kind, planned, known, already, onSave, onCancel }: {
  kind: PlantedKind; planned: PlantCount[]; /** Every kind of the planting plan, to pick from. */ known: Kind[]; /** Put in on earlier days. */ already: PlantCount[];
  onSave: (counts: PlantCount[]) => void; onCancel: () => void;
}) {
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [added, setAdded] = useState<Kind[]>([]);
  const [other, setOther] = useState('');
  const listId = useId();

  const before = (name: string) => already.find((item) => item.name === name)?.plants ?? 0;
  const rows: Kind[] = [...planned, ...added.filter(({ name }) => !planned.some((item) => item.name === name))];
  const value = ({ name }: Kind) => typed[name] ?? (kind === 'partPlanted' ? '' : String(Math.max(0, (planned.find((item) => item.name === name)?.plants ?? 0) - before(name)) || ''));
  const counts = rows.map((row) => ({ name: row.name, common: row.common, plants: whole(value(row)) })).filter(({ plants }) => plants > 0);
  const add = () => {
    const text = other.trim();
    if (!text) return;
    const same = (item: Kind) => [item.name, item.common].some((name) => name.toLowerCase() === text.toLowerCase());
    if (!rows.some(same)) setAdded([...added, known.find(same) ?? { name: text, common: '' }]);
    setOther('');
  };

  return (
    <form className="mt-3 rounded-xl border border-[hsl(var(--border))] p-3" onSubmit={(event) => { event.preventDefault(); onSave(counts); }}>
      <p className="text-sm font-semibold">{kind === 'planted' ? 'What went in' : 'What went in so far'}</p>
      <p className={muted}>{kind === 'partPlanted' ? 'Fill in only what was planted this time.' : already.length ? 'The rest of the plan is filled in. Change what was different.' : planned.length ? 'The plan is filled in. Change what was different.' : 'There is no plan for this area. Add what went in, or leave it empty.'}</p>
      <ul className="mt-1">
        {rows.map((row) => (
          <li key={row.name}>
            <label className="flex min-h-12 items-center gap-3 text-sm">
              <span className="min-w-0 flex-1">{row.common || row.name}</span>
              {before(row.name) > 0 && <span aria-hidden="true" className={muted}>{before(row.name).toLocaleString('en-NZ')} in</span>}
              <input aria-label={row.common || row.name} inputMode="numeric" value={value(row)} maxLength={6} onChange={(event) => setTyped({ ...typed, [row.name]: event.target.value.replace(/\D/g, '') })} className="field-input min-h-11 !w-24 shrink-0 text-right text-base tabular-nums" />
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-1 flex items-end gap-2">
        <label className={`${label} min-w-0 flex-1`}>Another kind<input value={other} list={listId} maxLength={120} onChange={(event) => setOther(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add(); } }} className={input} /></label>
        <button type="button" className={button} onClick={add}>Add</button>
        <datalist id={listId}>{known.filter(({ name }) => !rows.some((row) => row.name === name)).map((item) => <option key={item.name} value={item.common || item.name} />)}</datalist>
      </div>
      <p className="mt-3 flex justify-between text-sm font-semibold"><span>Together</span><span>{plantsText(counts.reduce((sum, { plants }) => sum + plants, 0)) || 'No numbers'}</span></p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="submit" className={mainButton}>{kind === 'planted' ? 'Save as planted' : 'Save as partly planted'}</button>
        <button type="button" className={button} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
