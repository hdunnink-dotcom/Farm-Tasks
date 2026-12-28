import { useMemo, useState } from 'react';
import type { Trap, TrapCheckInput, TrapInput } from '@workspace/api-client-react';
import { catchCounts, catchesFor, TRAP_KINDS, trapState } from '@workspace/planner-rules';
import { FarmMap } from '@/components/farm-map';
import { useTraps } from '@/hooks/use-field-log';
import { usePinMover } from '@/components/pin-mover';
import { getCurrentPosition } from '@/lib/current-position';
import type { MapPin } from '@/lib/map-pins';
import { dayText } from '@/lib/planting-areas';
import { button, chip, FieldLayout, FieldRow, History, input, label, mainButton, muted } from './field-parts';

const IN_TIME = '#2f855a';
const DUE = '#c05621';
const NEW_ID = 'new-trap';
const SHOWN_CHECKS = 5;

/** A trap being set, changed or moved. A new one has no spot until the map is tapped. */
type Draft = { id: string | null; name: string; kind: string; everyDays: string; note: string; setDay: string; spot: { latitude: number; longitude: number } | null };

function TrapForm({ draft, onChange, onSave, onCancel }: { draft: Draft; onChange: (change: Partial<Draft>) => void; onSave: (addNext?: boolean) => void; onCancel: () => void }) {
  const [status, setStatus] = useState('');
  const days = Number(draft.everyDays);
  const ready = draft.name.trim() && draft.spot && Number.isInteger(days) && days >= 1 && days <= 365;
  const here = async () => {
    setStatus('Finding where you are…');
    try {
      const { latitude, longitude } = await getCurrentPosition();
      onChange({ spot: { latitude, longitude } });
      setStatus('');
    } catch (cause) {
      setStatus((cause as Error).message);
    }
  };
  return (
    <form data-testid="trap-form" className="mb-3 space-y-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3" onSubmit={(event) => { event.preventDefault(); if (ready) onSave(); }}>
      <p className="text-sm font-semibold">{draft.spot ? 'Tap the map to move it.' : 'Tap the map where the trap is, or stand next to it.'}</p>
      <button type="button" className={button} onClick={() => void here()}>Where I stand</button>
      {status && <p role="status" className="text-sm">{status}</p>}
      <div className="flex gap-2">
        <label className={`${label} min-w-0 flex-1`}>Name or number<input value={draft.name} maxLength={60} onChange={(event) => onChange({ name: event.target.value })} className={input} /></label>
        <label className={`${label} w-32 shrink-0`}>Check every (days)<input type="number" inputMode="numeric" min={1} max={365} value={draft.everyDays} onChange={(event) => onChange({ everyDays: event.target.value })} className={input} /></label>
      </div>
      <label className={label}>Kind<select value={draft.kind} className={input} onChange={({ target: { value: kind } }) => onChange({ kind, everyDays: String(TRAP_KINDS.find((item) => item.kind === kind)?.everyDays ?? draft.everyDays) })}>
        {[...new Set([...TRAP_KINDS.map(({ kind }) => kind), draft.kind])].map((kind) => <option key={kind}>{kind}</option>)}
      </select></label>
      <label className={label}>Note, such as where it is hidden<input value={draft.note} maxLength={300} onChange={(event) => onChange({ note: event.target.value })} className={input} /></label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={!ready} className={mainButton}>Save trap</button>
        {!draft.id && <button type="button" disabled={!ready} className={button} onClick={() => onSave(true)}>Save and add next</button>}
        <button type="button" onClick={onCancel} className={button}>Cancel</button>
      </div>
    </form>
  );
}

function CheckForm({ trap, today, onCheck }: { trap: Trap; today: string; onCheck: (input: Omit<TrapCheckInput, 'trapId'>) => void }) {
  const [caughtOpen, setCaughtOpen] = useState(false);
  const [caught, setCaught] = useState('');
  const [count, setCount] = useState('1');
  const [newBait, setNewBait] = useState(false);
  const [day, setDay] = useState(today);
  const [note, setNote] = useState('');
  const catches = catchesFor(trap.kind);
  const many = Number(count);
  const save = (what: string, number: number) => {
    onCheck({ day: day || today, caught: what, count: number, newBait, note: note.trim() });
    setCaughtOpen(false); setCaught(''); setCount('1'); setNewBait(false); setNote('');
  };
  return (
    <div className="mt-2 space-y-2">
      <div className="flex gap-2">
        <label className={`${label} w-40 shrink-0`}>Day<input type="date" value={day} max={today} onChange={(event) => setDay(event.target.value)} className={input} /></label>
        <label className={`${label} min-w-0 flex-1`}>Note<input value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} className={input} /></label>
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={newBait} onChange={(event) => setNewBait(event.target.checked)} className="size-5" />New bait</label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={caughtOpen ? button : mainButton} onClick={() => save('', 0)}>Nothing caught</button>
        <button type="button" aria-expanded={caughtOpen} className={button} onClick={() => { setCaughtOpen(!caughtOpen); setCaught(catches.length === 2 ? catches[0]! : ''); }}>Caught something</button>
      </div>
      {caughtOpen && (
        <div className="space-y-2 rounded-xl bg-[hsl(var(--muted))] p-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="What was caught">{catches.map((name) => <button key={name} type="button" aria-pressed={caught === name} onClick={() => setCaught(name)} className={chip(caught === name)}>{name}</button>)}</div>
          <label className={`${label} w-28`}>How many<input type="number" inputMode="numeric" min={1} max={999} value={count} onChange={(event) => setCount(event.target.value)} className={input} /></label>
          <button type="button" disabled={!caught || !Number.isInteger(many) || many < 1 || many > 999} className={mainButton} onClick={() => save(caught, many)}>Save check</button>
        </div>
      )}
    </div>
  );
}

function TrapDetails({ trap, today, scope, isManager, isWaiting, onCheck, onUncheck, onChange, onTakeAway }: {
  trap: Trap; today: string; scope: string; isManager: boolean; isWaiting: (id: string) => boolean;
  onCheck: (input: Omit<TrapCheckInput, 'trapId'>) => void; onUncheck: (id: string) => void; onChange: () => void; onTakeAway: () => void;
}) {
  const [all, setAll] = useState(false);
  const [sure, setSure] = useState(false);
  const checks = all ? trap.checks : trap.checks.slice(0, SHOWN_CHECKS);
  return (
    <>
      <p className="text-sm">{trap.kind}, every {trap.everyDays} days, set {dayText(trap.setDay)}{trap.byName && ` by ${trap.byName}`}</p>
      {trap.note && <p className="text-sm">{trap.note}</p>}
      <CheckForm trap={trap} today={today} onCheck={onCheck} />
      <History lines={checks.map((item) => ({
        id: item.id, what: `${dayText(item.day)}: ${item.caught ? `${item.caught} ${item.count}` : 'nothing caught'}${item.newBait ? ', new bait' : ''}`, by: item.byName, note: item.note, waiting: isWaiting(item.id),
        onRemove: isManager || item.byId === scope ? () => onUncheck(item.id) : undefined,
      }))} />
      {trap.checks.length > SHOWN_CHECKS && <button type="button" onClick={() => setAll(!all)} className="min-h-11 text-xs font-semibold underline">{all ? 'Show less' : `Show all ${trap.checks.length} checks`}</button>}
      {(isManager || trap.byId === scope) && (
        <div className="mt-2 flex flex-wrap gap-2 border-t border-[hsl(var(--border))] pt-3">
          <button type="button" className={button} onClick={onChange}>Change or move</button>
          {!sure && <button type="button" className={button} onClick={() => setSure(true)}>Take away</button>}
          {sure && <button type="button" className={`${button} text-[hsl(var(--destructive))]`} onClick={onTakeAway}>Yes, take it away</button>}
          {sure && <p className={`w-full ${muted}`}>Its records stay.</p>}
        </div>
      )}
    </>
  );
}

const byName = (a: Trap, b: Trap) => a.name.localeCompare(b.name, 'en-NZ', { numeric: true });

/** Where the traps are, which are due for a check, and what was caught. */
export function TrapsView({ scope, myName, isManager, height, today }: { scope: string; myName: string; isManager: boolean; height: number; today: string }) {
  const { traps, failed, check, uncheck, save, takeAway, isWaiting } = useTraps(scope, myName);
  const [openId, setOpenId] = useState<string | null>(null);
  const [goTo, setGoTo] = useState<[number, number, number, number] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  const set = useMemo(() => traps.filter(({ removed }) => !removed).map((trap) => ({ trap, ...trapState(trap, today) })).sort((a, b) => Number(b.due) - Number(a.due) || byName(a.trap, b.trap)), [traps, today]);
  const due = set.filter((item) => item.due).length;
  const year = today.slice(0, 4);
  // What a trap caught still counts after it is taken away.
  const caught = catchCounts(traps.flatMap(({ checks }) => checks), `${year}-01-01`);
  const pins: MapPin[] = set.filter(({ trap }) => trap.id !== draft?.id).map(({ trap, due: late }, i) => ({ id: trap.id, lat: trap.latitude, lng: trap.longitude, label: `Trap ${trap.name}`, number: i + 1, text: trap.name, color: late ? DUE : IN_TIME, done: false, fixed: !isManager && trap.byId !== scope }));
  if (draft?.spot) pins.push({ id: NEW_ID, lat: draft.spot.latitude, lng: draft.spot.longitude, label: 'This trap', number: 0, text: draft.name, color: '#d53f8c', done: false });

  const numberIn = (name: string) => Number(/\d+/.exec(name)?.[0] ?? 0);
  const add = (last?: Draft) => {
    const highest = Math.max(0, numberIn(last?.name ?? ''), ...traps.map(({ name }) => numberIn(name)));
    const { kind, everyDays } = last ?? TRAP_KINDS[0]!;
    setOpenId(null);
    setDraft({ id: null, name: String(highest + 1), kind, everyDays: String(everyDays), note: '', setDay: today, spot: null });
  };
  const change = ({ id, name, kind, everyDays, note, setDay, latitude, longitude }: Trap) => setDraft({ id, name, kind, everyDays: String(everyDays), note, setDay, spot: { latitude, longitude } });
  const saveDraft = (addNext = false) => {
    if (!draft?.spot) return;
    const id = draft.id ?? crypto.randomUUID();
    const values: TrapInput = { name: draft.name.trim(), kind: draft.kind, ...draft.spot, everyDays: Number(draft.everyDays), note: draft.note.trim(), setDay: draft.setDay };
    save(id, values);
    if (addNext) return add(draft);
    setDraft(null);
    setOpenId(id);
  };
  const mover = usePinMover({
    pins, allowed: !draft,
    onSave: (moves) => {
      for (const { id, name, kind, everyDays, note, setDay } of traps) if (moves[id]) save(id, { name, kind, ...moves[id], everyDays, note, setDay });
    },
  });
  const form = draft && <TrapForm draft={draft} onChange={(values) => setDraft((now) => now && { ...now, ...values })} onSave={saveDraft} onCancel={() => setDraft(null)} />;
  const details = (trap: Trap) => (
    <TrapDetails key={trap.id} trap={trap} today={today} scope={scope} isManager={isManager} isWaiting={isWaiting}
      onCheck={(values) => check({ trapId: trap.id, ...values }, `Trap ${trap.name}`)} onUncheck={(id) => void uncheck(id)} onChange={() => change(trap)}
      onTakeAway={() => void takeAway(trap.id).then((gone) => { if (gone) setOpenId(null); })} />
  );
  const open = set.find(({ trap }) => trap.id === openId)?.trap;
  const stateOf = ({ due: late, dueDay, lastDay }: (typeof set)[number]) => `${lastDay ? `Checked ${dayText(lastDay)}` : 'Not checked yet'}, ${late ? 'check now' : `next ${dayText(dueDay)}`}`;

  return (
    <FieldLayout height={height} map={(
      <FarmMap page fill selectedId={openId} onSelect={(id) => { if (id !== NEW_ID && !draft) setOpenId(id); }} {...mover.map} ariaLabel={draft ? 'Tap the map where the trap is' : 'Trap map'}
        onAdd={draft ? (latitude, longitude) => setDraft((now) => now && { ...now, spot: { latitude, longitude } }) : undefined}
        field={{ goTo, action: draft || mover.moving ? undefined : { label: 'Add a trap', onClick: () => add() }, card: form ? { title: 'Trap', content: form } : mover.moving ? undefined : open && { title: `Trap ${open.name}`, content: details(open) } }} />
    )}>
      <div data-testid="field-summary" className="py-2 text-sm">
        <p className="font-semibold">{due} of {set.length} {set.length === 1 ? 'trap' : 'traps'} to check</p>
        {caught.length > 0 && <p>Caught in {year}: {caught.map(([name, count]) => `${name} ${count}`).join(', ')}</p>}
        {failed && <p role="status" className="mt-1">Could not load the traps. Try again with signal.</p>}
        {!draft && <button type="button" onClick={() => add()} className={`mt-2 ${mainButton}`}>Add a trap</button>}
      </div>
      {form}
      {!set.length && !draft && <p className="text-sm">No traps on the map yet. Add the first one.</p>}
      <ul className="space-y-1.5">
        {set.map((item) => (
          <FieldRow key={item.trap.id} testId={`trap-${item.trap.id}`} open={item.trap.id === openId && !draft} color={item.due ? DUE : IN_TIME} title={`Trap ${item.trap.name}`} state={stateOf(item)} side={item.trap.kind}
            onToggle={() => {
              const next = item.trap.id === openId ? null : item.trap.id;
              setOpenId(next);
              if (next) setGoTo([item.trap.longitude, item.trap.latitude, item.trap.longitude, item.trap.latitude]);
            }}>{details(item.trap)}</FieldRow>
        ))}
      </ul>
    </FieldLayout>
  );
}
