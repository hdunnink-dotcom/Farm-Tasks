import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { FarmTask, StockItem } from '@workspace/api-client-react';
import type { PartlyDoneChoice, SprayUnit } from '@workspace/planner-rules';
import { Minus, Plus, X } from 'lucide-react';
import { hoursDayChoices } from '@/lib/my-hours';

/** Drawn on the page body so no page wrapper or bottom menu can sit over it. */
export function Sheet({ label, eyebrow, title, onClose, children }: { label: string; eyebrow: string; title: string; onClose: () => void; children: ReactNode }) {
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/30 md:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-label={label}
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-[hsl(var(--card))] p-4 shadow-xl md:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[.15em] text-[hsl(var(--muted-foreground))]">{eyebrow}</p>
            <h2 className="font-serif text-lg font-semibold leading-tight">{title}</h2>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg bg-[hsl(var(--muted))] p-2"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Quarter hours from a quarter to 16. */
export function validHours(value: number): boolean {
  return Number.isFinite(value) && value >= 0.25 && value <= 16 && Number.isInteger(value * 4);
}

const button = 'min-h-11 rounded-lg px-4 text-sm font-semibold';

/** Done asks for my hours; "Add my hours" asks for them on a job already done. */
export type StockUsed = { productId: string; amount: number; unit: SprayUnit };
type StockRow = { key: number; productId: string; amount: string; unit: SprayUnit };
const STOCK_UNITS: SprayUnit[] = ['L', 'mL', 'kg', 'g'];

export function HoursSheet({ task, mode, suggested, today, day, stock = [], onSave, onPartly, onClose }: {
  task: FarmTask;
  mode: 'done' | 'hours';
  suggested: number | null;
  today: string;
  /** The day the sheet starts on. */
  day: string;
  /** Products the crew can say they used on a ground job. */
  stock?: StockItem[];
  onSave: (hours: number | null, date: string, stockUsed: StockUsed[]) => void;
  /** Some of the job is done: save the hours and keep the job open. */
  onPartly?: (hours: number | null, date: string, stockUsed: StockUsed[]) => void;
  onClose: () => void;
}) {
  const [date, setDate] = useState(day);
  const [rows, setRows] = useState<StockRow[]>([]);
  const showStock = mode === 'done' && !(task.mix?.length) && stock.length > 0;
  const addRow = () => setRows((current) => [...current, { key: Date.now() + current.length, productId: stock[0].productId, amount: '', unit: stock[0].unit }]);
  const changeRow = (key: number, change: Partial<StockRow>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));
  const used = (): StockUsed[] => rows
    .map((row) => ({ productId: row.productId, amount: Number(row.amount), unit: row.unit }))
    .filter((row) => row.productId && Number.isFinite(row.amount) && row.amount > 0);
  const [text, setText] = useState(suggested === null ? '' : String(suggested));
  const [problem, setProblem] = useState('');
  const step = (by: number) => {
    const current = Number(text) || 0;
    setText(String(Math.min(16, Math.max(0.25, Math.round((current + by) * 4) / 4))));
    setProblem('');
  };
  const save = (send: (hours: number | null, date: string, stockUsed: StockUsed[]) => void = onSave) => {
    if (!text.trim()) {
      if (mode === 'done' && send === onSave) { send(null, date, used()); return; }
      setProblem('Put in the hours you worked.');
      return;
    }
    const hours = Number(text);
    if (!validHours(hours)) { setProblem('Hours must be a quarter hour to 16 hours, in quarter hours.'); return; }
    send(hours, date, used());
  };
  const doneMode = mode === 'done';
  return (
    <Sheet label={doneMode ? `Finish ${task.task}` : `Add my hours on ${task.task}`} eyebrow={doneMode ? 'Finish job' : 'Add my hours'} title={task.task} onClose={onClose}>
      <label htmlFor="sheet-day" className="mb-1 block text-sm font-semibold">Day worked</label>
      <select
        id="sheet-day"
        value={date}
        onChange={(event) => setDate(event.target.value)}
        className="mb-3 min-h-11 w-full rounded-lg border border-[hsl(var(--border))] bg-transparent px-3 text-base"
      >
        {hoursDayChoices(today).map((choice) => <option key={choice.date} value={choice.date}>{choice.label}</option>)}
      </select>
      <label htmlFor="sheet-hours" className="mb-1 block text-sm font-semibold">Hours you worked</label>
      <div className="mb-2 flex items-center gap-2">
        <button type="button" aria-label="Take off a quarter hour" onClick={() => step(-0.25)} className={`${button} bg-[hsl(var(--muted))]`}><Minus size={16} /></button>
        <input
          id="sheet-hours"
          type="number"
          inputMode="decimal"
          step={0.25}
          min={0.25}
          max={16}
          value={text}
          onChange={(event) => { setText(event.target.value); setProblem(''); }}
          placeholder={task.estimatedHours ? `About ${task.estimatedHours}` : ''}
          className="min-h-11 w-24 rounded-lg border border-[hsl(var(--border))] bg-transparent px-3 text-center text-base"
        />
        <button type="button" aria-label="Add a quarter hour" onClick={() => step(0.25)} className={`${button} bg-[hsl(var(--muted))]`}><Plus size={16} /></button>
        <span className="text-sm text-[hsl(var(--muted-foreground))]">h</span>
      </div>
      {doneMode && <p className="mb-2 text-xs text-[hsl(var(--muted-foreground))]">Your own hours only. Others on the job add theirs from the card.</p>}
      {showStock && (
        <div className="mb-3 space-y-2">
          {rows.length > 0 && <p className="text-sm font-semibold">Stock used</p>}
          {rows.map((row, index) => {
            const n = index + 1;
            return (
              <div key={row.key} className="flex flex-wrap items-center gap-2">
                <select aria-label={`Product ${n}`} value={row.productId}
                  onChange={(event) => changeRow(row.key, { productId: event.target.value, unit: stock.find((item) => item.productId === event.target.value)?.unit ?? row.unit })}
                  className="min-h-11 min-w-0 flex-1 basis-full rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-base sm:basis-0">
                  {stock.map((item) => <option key={item.productId} value={item.productId}>{item.name}</option>)}
                </select>
                <input aria-label={`Amount used ${n}`} type="number" inputMode="decimal" min={0} step="any" value={row.amount}
                  onChange={(event) => changeRow(row.key, { amount: event.target.value })}
                  className="min-h-11 w-24 rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-center text-base" />
                <select aria-label={`Unit ${n}`} value={row.unit} onChange={(event) => changeRow(row.key, { unit: event.target.value as SprayUnit })}
                  className="min-h-11 rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-base">
                  {STOCK_UNITS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                </select>
                <button type="button" aria-label={`Remove stock line ${n}`} onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))} className={`${button} bg-[hsl(var(--muted))]`}><X size={16} /></button>
              </div>
            );
          })}
          <button type="button" onClick={addRow} className={`${button} border border-[hsl(var(--border))]`}>Add stock used</button>
        </div>
      )}
      {problem && <p role="alert" className="mb-2 rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">{problem}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={`${button} border border-[hsl(var(--border))]`}>Cancel</button>
        {doneMode && onPartly && <button type="button" onClick={() => save(onPartly)} className={`${button} border border-[hsl(var(--primary))] text-[hsl(var(--primary))]`}>Partly done</button>}
        <button type="button" onClick={() => save()} className={`${button} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`}>{doneMode ? 'Done' : 'Save hours'}</button>
      </div>
    </Sheet>
  );
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Tue 22 Dec" for a YYYY-MM-DD key. */
export function shortDay(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${DAY_NAMES[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]} ${day} ${MONTH_NAMES[month - 1]}`;
}

/** After Partly done: what is left, and the day to carry on. Harnold checks crew carry-ons. */
export function PartlyDoneSheet({ task, today, choice, onSave, onClose }: {
  task: FarmTask;
  today: string;
  choice: PartlyDoneChoice;
  /** next: the server works out the next working day or the day already planned. */
  onSave: (input: { carryOn: string; note: string; next?: true }) => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState('');
  const [problem, setProblem] = useState('');
  const send = (carryOn: string, next?: true) => onSave(next ? { carryOn, note: note.trim(), next } : { carryOn, note: note.trim() });
  const doBy = task.doBy?.trim() || undefined;
  const blocked = 'blocked' in choice ? choice.blocked : null;
  const pick = () => {
    if (!picked) { setProblem('Pick the day to carry on.'); return; }
    send(picked);
  };
  return (
    <Sheet label={`Partly done ${task.task}`} eyebrow="Partly done" title={task.task} onClose={onClose}>
      <label htmlFor="sheet-whats-left" className="mb-1 block text-sm font-semibold">What's left?</label>
      <textarea
        id="sheet-whats-left"
        value={note}
        maxLength={500}
        rows={3}
        onChange={(event) => setNote(event.target.value)}
        className="mb-3 w-full rounded-lg border border-[hsl(var(--border))] bg-transparent p-2 text-base"
      />
      {blocked && <p className="mb-3 rounded-lg bg-[hsl(var(--muted))] p-2 text-sm">{blocked}</p>}
      {'none' in choice && <p className="mb-3 rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">No working day before the do by date. Pick a day or leave it for Harnold.</p>}
      <div className="flex flex-col gap-2">
        {'next' in choice && <button type="button" onClick={() => send(choice.next, true)} className={`${button} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`}>Next working day: {shortDay(choice.next)}</button>}
        {'planned' in choice && <button type="button" onClick={() => send(choice.planned, true)} className={`${button} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`}>Carry on {shortDay(choice.planned)} (already planned)</button>}
        {!blocked && (
          <div className="flex items-center gap-2">
            <label htmlFor="sheet-carry-on" className="sr-only">Carry on day</label>
            <input
              id="sheet-carry-on"
              type="date"
              min={today}
              max={doBy}
              value={picked}
              onChange={(event) => { setPicked(event.target.value); setProblem(''); }}
              className="min-h-11 flex-1 rounded-lg border border-[hsl(var(--border))] bg-transparent px-3 text-base"
            />
            <button type="button" onClick={pick} className={`${button} border border-[hsl(var(--border))]`}>Pick a day</button>
          </div>
        )}
        {problem && <p role="alert" className="rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">{problem}</p>}
        <button type="button" onClick={() => send('')} className={`${button} border border-[hsl(var(--border))]`}>Leave it for Harnold</button>
      </div>
    </Sheet>
  );
}

/** Skip a job that is no longer needed. Harnold sees the reason in Needs you. */
export function SkipSheet({ task, onSkip, onClose }: { task: FarmTask; onSkip: (reason: string) => void; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const skip = () => {
    if (!reason.trim()) { setProblem('Say why the job is no longer needed.'); return; }
    onSkip(reason.trim());
  };
  return (
    <Sheet label={`Skip ${task.task}`} eyebrow="Skip job" title={task.task} onClose={onClose}>
      <label htmlFor="sheet-skip-reason" className="mb-1 block text-sm font-semibold">Why is it no longer needed?</label>
      <textarea
        id="sheet-skip-reason"
        value={reason}
        maxLength={200}
        rows={3}
        onChange={(event) => { setReason(event.target.value); setProblem(''); }}
        className="mb-2 w-full rounded-lg border border-[hsl(var(--border))] bg-transparent p-2 text-base"
      />
      <p className="mb-2 text-xs text-[hsl(var(--muted-foreground))]">Harnold sees this and can put the job back.</p>
      {problem && <p role="alert" className="mb-2 rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">{problem}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={`${button} border border-[hsl(var(--border))]`}>Cancel</button>
        <button type="button" onClick={skip} className={`${button} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`}>Skip job</button>
      </div>
    </Sheet>
  );
}
