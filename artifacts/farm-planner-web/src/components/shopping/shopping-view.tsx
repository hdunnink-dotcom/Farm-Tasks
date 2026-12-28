import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import type { ShoppingItem, ShoppingMarkStatus } from '@workspace/api-client-react';
import { dayLabel } from '@/lib/month-check';
import { groupShopping } from '@/lib/shopping-groups';

export type ShoppingFields = { name: string; amount: string; shop: string; neededBy: string; note: string };
const BLANK: ShoppingFields = { name: '', amount: '', shop: '', neededBy: '', note: '' };
const button = 'min-h-11 rounded-lg px-3 text-sm font-semibold disabled:opacity-50';
const outline = `${button} border border-[hsl(var(--border))]`;
const primary = `${button} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`;
const input = 'min-h-11 w-full rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-base font-normal';
const muted = 'text-[hsl(var(--muted-foreground))]';
const alert = 'w-full rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm';

/** Name, amount, shop, day and note. The name of a stock product can't be changed. With a button beside the name, the rest is folded away. */
function Fields({ values, onChange, shops, products = [], fixedName = false, action }: {
  values: ShoppingFields; onChange: (values: ShoppingFields) => void; shops: string[]; products?: string[]; fixedName?: boolean; action?: ReactNode;
}) {
  const id = useId();
  const field = (label: string, name: keyof ShoppingFields, extra: React.InputHTMLAttributes<HTMLInputElement>, className = '') => (
    <label className={`text-sm font-semibold ${className}`}><span className="mb-1 block">{label}</span>
      <input value={values[name]} onChange={(event) => onChange({ ...values, [name]: event.target.value })} className={input} {...extra} />
    </label>
  );
  const rest = (
    <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {field('Amount', 'amount', { maxLength: 60, placeholder: '2 bags' })}
      {field('Shop', 'shop', { maxLength: 60, list: `${id}-shops`, placeholder: 'Anywhere' })}
      {field('Needed by', 'neededBy', { type: 'date' })}
      {field('Note', 'note', { maxLength: 300 })}
    </div>
  );
  return (
    <div>
      <div className="flex items-end gap-2">{field('What to buy', 'name', { maxLength: 120, list: `${id}-products`, readOnly: fixedName }, 'min-w-0 flex-1')}{action}</div>
      {action ? <details className="mt-1"><summary className="cursor-pointer py-3 text-sm font-semibold">Amount, shop, day or note{values.shop && ` (${values.shop})`}</summary>{rest}</details> : rest}
      <datalist id={`${id}-products`}>{products.map((name) => <option key={name} value={name} />)}</datalist>
      <datalist id={`${id}-shops`}>{shops.map((name) => <option key={name} value={name} />)}</datalist>
    </div>
  );
}

function Row({ item, canShop, shops, today, waiting, onMark, onChange }: {
  item: ShoppingItem; canShop: boolean; shops: string[]; today: string; waiting: boolean;
  onMark: (item: ShoppingItem, status: ShoppingMarkStatus, stockAmount: number | null) => void;
  onChange: (id: string, values: ShoppingFields) => Promise<unknown>;
}) {
  const [mode, setMode] = useState<'' | 'more' | 'amount' | 'change'>('');
  const [amount, setAmount] = useState('');
  const [values, setValues] = useState(BLANK);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const bought = item.status === 'bought';
  const close = () => { setMode(''); setAmount(''); setProblem(''); };
  const tick = () => {
    if (bought) onMark(item, 'needed', null);
    else if (item.unit) setMode('amount');
    else onMark(item, 'bought', null);
  };
  const buy = (event: FormEvent) => {
    event.preventDefault();
    const value = amount.trim() ? Number(amount) : null;
    if (value !== null && !(Number.isFinite(value) && value >= 0)) { setProblem('The amount is a number, 0 or more.'); return; }
    onMark(item, 'bought', value);
    close();
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await onChange(item.id, { ...values, name: values.name.trim() });
      close();
    } catch (cause) {
      setProblem(cause instanceof Error ? cause.message : 'Could not save. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const facts: ReactNode[] = [
    !bought && item.by && <span key="by" className={item.by < today ? 'font-semibold text-[hsl(5_61%_42%)]' : ''}>by {dayLabel(item.by)}</span>,
    item.taskName && `for ${item.taskName}`, bought ? item.boughtByName : item.addedByName, item.status === 'ordered' && item.shop, waiting && 'Waiting for signal',
  ].filter(Boolean);

  return (
    <li data-testid={`shopping-${item.id}`} className="py-2">
      <div className="flex items-start gap-3">
        {canShop && <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center"><input type="checkbox" checked={bought} onChange={tick} aria-label={`Bought ${item.name}`} className="size-6 accent-[hsl(var(--primary))]" /></label>}
        <div className="min-w-0 flex-1 py-1.5">
          <p className={bought ? `line-through ${muted}` : ''}><span className="font-semibold">{item.name}</span>{item.amount && `, ${item.amount}`}</p>
          <p className={`text-xs ${muted}`}>{facts.map((fact, index) => <span key={index}>{index > 0 && ' · '}{fact}</span>)}</p>
          {item.note && !bought && <p className="whitespace-pre-wrap text-sm">{item.note}</p>}
          {item.checkPortal && !bought && <p className="mt-1 w-fit rounded bg-[hsl(42_74%_88%)] px-2 py-0.5 text-xs font-semibold">Check the BioGro portal first</p>}
        </div>
        {!bought && (canShop || item.mine) && <button type="button" aria-label={`More for ${item.name}`} aria-expanded={mode === 'more'} onClick={() => (mode ? close() : setMode('more'))} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]"><MoreHorizontal size={20} aria-hidden="true" /></button>}
      </div>
      {!bought && mode === 'more' && (
        <div className={`mt-1 flex flex-wrap gap-2 ${canShop ? 'pl-14' : ''}`}>
          {canShop && item.status === 'needed' && <button type="button" onClick={() => { onMark(item, 'ordered', null); close(); }} className={outline}>Ordered</button>}
          <button type="button" onClick={() => { setValues({ name: item.name, amount: item.amount, shop: item.shop, neededBy: item.neededBy, note: item.note }); setMode('change'); }} className={outline}>Change</button>
          <button type="button" onClick={() => { onMark(item, 'removed', null); close(); }} className={outline}>Take off</button>
        </div>
      )}
      {mode === 'amount' && (
        <form onSubmit={buy} className="mt-2 flex flex-wrap items-end gap-2 pl-14">
          <label className="text-sm font-semibold"><span className="mb-1 block">How much did you buy? ({item.unit})</span>
            <input type="number" inputMode="decimal" step="any" value={amount} onChange={(event) => setAmount(event.target.value)} className={`${input} max-w-32`} autoFocus /></label>
          <button type="submit" className={primary}>Bought</button>
          <button type="button" onClick={close} className={outline}>Cancel</button>
          <p className={`w-full text-xs ${muted}`}>This goes on the stock count. Leave it empty to keep the count as it is.</p>
        </form>
      )}
      {mode === 'change' && (
        <form onSubmit={(event) => void save(event)} className="mt-2 space-y-3">
          <Fields values={values} onChange={setValues} shops={shops} fixedName={Boolean(item.productId)} />
          <div className="flex gap-2"><button type="submit" disabled={busy || !values.name.trim()} className={primary}>Save</button><button type="button" onClick={close} className={outline}>Cancel</button></div>
        </form>
      )}
      {problem && <p role="alert" className={`mt-2 ${alert}`}>{problem}</p>}
    </li>
  );
}

/** Everything to buy, by shop. Anyone adds; the people who shop tick off. */
export function ShoppingView({ items, shops, products, canShop, today, isWaiting, onAdd, onMark, onChange }: {
  items: ShoppingItem[]; shops: string[]; /** Names of the stock products, to pick from. */ products: string[]; canShop: boolean; today: string;
  isWaiting: (id: string) => boolean;
  onAdd: (values: ShoppingFields) => void;
  onMark: (item: ShoppingItem, status: ShoppingMarkStatus, stockAmount: number | null) => void;
  onChange: (id: string, values: ShoppingFields) => Promise<unknown>;
}) {
  const [values, setValues] = useState(BLANK);
  const groups = groupShopping(items);
  const sections = [...groups.shops.map(({ shop, items: lines }) => [shop, lines] as const), ['Ordered, waiting', groups.ordered] as const, ['Bought today', groups.bought] as const].filter(([, lines]) => lines.length);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!values.name.trim()) return;
    onAdd({ ...values, name: values.name.trim(), amount: values.amount.trim(), shop: values.shop.trim(), note: values.note.trim() });
    // The next thing is often from the same shop.
    setValues({ ...BLANK, shop: values.shop });
  };
  return (
    <section data-testid="shopping-list">
      <h2 className="font-serif text-2xl">Shopping list</h2>
      <form onSubmit={submit} className="mt-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3">
        <Fields values={values} onChange={setValues} shops={shops} products={products} action={<button type="submit" disabled={!values.name.trim()} className={primary}>Add</button>} />
      </form>
      {!items.some((item) => item.status !== 'bought') && <p className={`mt-4 text-sm ${muted}`}>Nothing to buy.</p>}
      {sections.map(([title, lines]) => (
        <div key={title} className="mt-5">
          <h3 className="detail-label">{title}</h3>
          <ul className="mt-1 divide-y divide-[hsl(var(--border))] rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3">
            {lines.map((item) => <Row key={item.id} item={item} canShop={canShop} shops={shops} today={today} waiting={isWaiting(item.id)} onMark={onMark} onChange={onChange} />)}
          </ul>
        </div>
      ))}
    </section>
  );
}
