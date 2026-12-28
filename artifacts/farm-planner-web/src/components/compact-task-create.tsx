import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Mic, Sparkles, Square } from 'lucide-react';
import { draftFarmJob, type Place, type TaskInput } from '@workspace/api-client-react';
import { useDictation } from '@/hooks/use-dictation';
import { serverMessage } from '@/hooks/use-plan-actions';
import { localAucklandDateKey } from '@/lib/task-calendar';
import { EMPTY_WHERE, WhereSection, type WhereValue } from '@/components/where-section';
import { readRecentPlaces } from '@/lib/recent-places';
import { pickerWorkers, workerLabel } from '@/lib/odd-jobs';
import { useWorkTypes } from '@/hooks/use-work-types';
import { suggestDraftWork } from '@/lib/work-draft';

/** Longer than the server gives Claude, so its own answer from the words comes first. */
const GIVE_UP_MS = 30_000;

export type TaskWorker = { clerkId: string; displayName: string; status: string };

export function compactTaskDraft(title: string, date: string, assigneeIds: string[], workers: TaskWorker[], where: WhereValue = EMPTY_WHERE): TaskInput {
  const assigneeNames = assigneeIds.map((id) => workers.find((worker) => worker.clerkId === id)?.displayName ?? '').filter(Boolean);
  const draft: TaskInput = { task: title.trim(), calendarStart: date, assigneeIds, assigneeNames, assigneeId: assigneeIds[0] ?? '', assigneeName: assigneeNames[0] ?? '', urgency: 'Medium' };
  const location = where.location.trim();
  if (location) draft.location = location;
  if (where.placeIds.length) draft.placeIds = where.placeIds;
  if (typeof where.latitude === 'number' && typeof where.longitude === 'number') {
    draft.latitude = where.latitude;
    draft.longitude = where.longitude;
    draft.locationCapturedAt = where.locationCapturedAt;
    if (where.markers.length) draft.markers = where.markers;
  }
  return draft;
}

/** What was picked by hand, added to the line so the bot plans around it. */
function pickedLines(picked: TaskInput): string[] {
  return [
    picked.calendarStart ? `Day: ${picked.calendarStart}` : '',
    picked.assigneeNames?.length ? `For: ${picked.assigneeNames.join(', ')}` : '',
    picked.location ? `Place: ${picked.location}` : '',
  ].filter(Boolean);
}

/** The filled in job, with everything picked by hand kept as it was. */
export function withPicked(filled: TaskInput, picked: TaskInput): TaskInput {
  return {
    ...filled,
    ...(picked.calendarStart ? { calendarStart: picked.calendarStart, scheduledDates: filled.scheduledDates?.includes(picked.calendarStart) ? filled.scheduledDates : [picked.calendarStart] } : {}),
    ...(picked.assigneeIds?.length ? { assigneeIds: picked.assigneeIds, assigneeNames: picked.assigneeNames } : {}),
    ...(picked.location || picked.placeIds?.length || typeof picked.latitude === 'number'
      ? { location: picked.location ?? '', placeIds: picked.placeIds ?? [], latitude: picked.latitude ?? null, longitude: picked.longitude ?? null, locationCapturedAt: picked.locationCapturedAt ?? null, markers: picked.markers ?? [] }
      : {}),
  };
}

export function CompactTaskCreate({ open, onOpenChange, workers, places = [], initialDate, initialAssigneeIds = [], onSave, onContinue }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workers: TaskWorker[];
  places?: Place[];
  initialDate?: string;
  initialAssigneeIds?: string[];
  onSave: (draft: TaskInput) => Promise<void>;
  /** `checks` is what the bot wants looked at. */
  onContinue: (draft: TaskInput, checks?: string[]) => void;
}) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(localAucklandDateKey());
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [where, setWhere] = useState<WhereValue>(EMPTY_WHERE);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  /** The day starts on today; the bot only keeps it when it was picked. */
  const [datePicked, setDatePicked] = useState(false);
  const [filling, setFilling] = useState(false);
  const [asked, setAsked] = useState<{ question: string; job: TaskInput; checks: string[] } | null>(null);
  const request = useRef<AbortController | null>(null);
  const [answer, setAnswer] = useState('');
  /** Goes up when the dialog opens or closes or the bot is stopped, so a late answer is dropped. */
  const visit = useRef(0);
  const mic = useDictation((heard) => setTitle((current) => [current.trim(), heard].filter(Boolean).join(' ')));
  const activeWorkers = pickerWorkers(workers.filter((worker) => worker.status === 'active' || worker.status === 'invited'));
  const stopFilling = () => {
    visit.current += 1;
    request.current?.abort();
    setFilling(false);
  };
  const initialTeamKey = initialAssigneeIds.join(',');
  useEffect(() => {
    stopFilling();
    mic.stop();
    if (!open) return;
    setDatePicked(Boolean(initialDate));
    setFilling(false);
    setAsked(null);
    setAnswer('');
    setTitle('');
    setDate(initialDate ?? localAucklandDateKey());
    setAssigneeIds(initialAssigneeIds);
    setWhere(EMPTY_WHERE);
    setRecentIds(readRecentPlaces());
    setSaving(false);
    setError('');
  }, [open, initialDate, initialTeamKey]);
  const farmWork = useWorkTypes(open);
  const work = suggestDraftWork({ task: title, location: where.location }, { category: false, workType: false }, farmWork);
  const draft = () => compactTaskDraft(title.replace(/\s+/g, ' '), date, assigneeIds, activeWorkers, where);
  const picks = () => ({ ...draft(), calendarStart: datePicked ? date : '' });
  // Day, place and people can still be picked while the bot is thinking.
  const latestPicks = useRef(picks);
  latestPicks.current = picks;
  const fillIn = async (earlier?: { question: string; answer: string }) => {
    if (!title.trim()) { setError('Say what needs doing first.'); return; }
    const mine = visit.current;
    const picked = picks();
    const controller = new AbortController();
    request.current = controller;
    const timer = window.setTimeout(() => controller.abort(), GIVE_UP_MS);
    mic.stop();
    setFilling(true);
    setError('');
    try {
      const result = await draftFarmJob({ text: [picked.task, ...pickedLines(picked)].join('\n').slice(0, 1000), ...earlier }, { signal: controller.signal });
      if (mine !== visit.current) return;
      if (result.question && !earlier) setAsked({ question: result.question, job: result.draft, checks: result.checks });
      else onContinue(withPicked(result.draft, latestPicks.current()), result.checks);
    } catch (cause) {
      if (mine === visit.current) setError(serverMessage(cause, 'Could not fill in the job. Check your signal, or fill it in yourself.'));
    } finally {
      window.clearTimeout(timer);
      if (mine === visit.current) setFilling(false);
    }
  };
  const busy = saving || filling;
  const continueToEditor = () => {
    if (!title.trim()) { setError('Say what needs doing first.'); return; }
    stopFilling();
    onContinue(draft());
  };
  const save = async () => {
    if (!title.trim()) { setError('Say what needs doing first.'); return; }
    stopFilling();
    setSaving(true);
    setError('');
    try {
      await onSave({ ...draft(), ...work });
      onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the task.');
    } finally {
      setSaving(false);
    }
  };
  return <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/40 backdrop-blur-sm" />
      <Dialog.Content aria-describedby="compact-task-description" className="fixed left-1/2 top-1/2 z-[60] max-h-[90vh] w-full max-w-sm -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5 shadow-xl">
        <Dialog.Title className="font-serif text-lg text-[hsl(var(--foreground))]">Add a job</Dialog.Title>
        <Dialog.Description id="compact-task-description" className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">Say it in one line and the bot fills in the rest, or pick the day and people yourself.</Dialog.Description>
        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor="new-job-line" className="block text-xs font-semibold text-[hsl(var(--muted-foreground))]">What needs doing?</label>
            <div className="mt-1 flex items-start gap-2">
              <textarea id="new-job-line" autoFocus rows={3} maxLength={800} value={title} disabled={filling} onChange={(event) => { setTitle(event.target.value); setAsked(null); }} placeholder="e.g. Release the new plants in the top gully next week, about 4 hours" className="min-w-0 flex-1 resize-y rounded-lg border border-[hsl(var(--input))] bg-[hsl(var(--background))] p-2 text-base text-[hsl(var(--foreground))]" />
              {mic.available && <button type="button" onClick={mic.listening ? mic.stop : mic.start} disabled={busy} aria-label={mic.listening ? 'Stop listening' : 'Say it'} aria-pressed={mic.listening} className={`grid size-12 shrink-0 place-items-center rounded-xl border border-[hsl(var(--border))] disabled:opacity-50 ${mic.listening ? 'bg-[hsl(var(--destructive))] text-white' : 'bg-[hsl(var(--card))]'}`}>{mic.listening ? <Square size={18} /> : <Mic size={20} />}</button>}
            </div>
            <p aria-live="polite" className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">{mic.listening ? 'Listening…' : mic.problem}</p>
          </div>
          {asked ? <div className="space-y-2 rounded-xl border border-[hsl(var(--accent)/.55)] bg-[hsl(var(--accent)/.12)] p-3">
            <label className="block text-sm font-semibold">{asked.question}<input autoFocus value={answer} maxLength={500} disabled={filling} onChange={(event) => setAnswer(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && answer.trim()) { event.preventDefault(); void fillIn({ question: asked.question, answer: answer.trim() }); } }} className="mt-2 w-full rounded-lg border border-[hsl(var(--input))] bg-[hsl(var(--background))] p-2 text-base font-normal" /></label>
            <div className="flex gap-2">
              <button type="button" disabled={busy || !answer.trim()} onClick={() => void fillIn({ question: asked.question, answer: answer.trim() })} className="min-h-11 flex-1 rounded-lg bg-[hsl(var(--primary))] text-sm font-semibold text-[hsl(var(--primary-foreground))] disabled:opacity-50">{filling ? 'Filling it in…' : 'Answer'}</button>
              <button type="button" disabled={busy} onClick={() => onContinue(withPicked(asked.job, picks()), asked.checks)} className="min-h-11 rounded-lg border border-[hsl(var(--border))] px-3 text-sm font-semibold disabled:opacity-50">Skip</button>
            </div>
          </div> : <button type="button" onClick={() => void fillIn()} disabled={busy} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[hsl(var(--primary))] text-sm font-semibold text-[hsl(var(--primary-foreground))] disabled:opacity-50"><Sparkles size={16} aria-hidden="true" />{filling ? 'Filling it in…' : 'Fill it in for me'}</button>}
          {filling && <button type="button" onClick={stopFilling} className="min-h-11 w-full rounded-lg border border-[hsl(var(--border))] text-sm font-semibold">Stop, I will fill it in</button>}
          <p className="border-t border-[hsl(var(--border))] pt-3 text-xs text-[hsl(var(--muted-foreground))]">Or pick these yourself:</p>
          <label className="block text-xs font-semibold text-[hsl(var(--muted-foreground))]">Day<input type="date" value={date} onChange={(event) => { setDate(event.target.value); setDatePicked(true); }} className="mt-1 w-full rounded-lg border border-[hsl(var(--input))] bg-[hsl(var(--background))] p-2 text-sm text-[hsl(var(--foreground))]" /></label>
          <WhereSection value={where} places={places} recentIds={recentIds} onChange={setWhere} disabled={saving} />
          {title.trim() && <p data-testid="suggested-work" className="text-xs text-[hsl(var(--muted-foreground))]">Goes under <strong>{work.group}{work.workType ? `, ${work.workType}` : ''}</strong>. Change it in the full editor.</p>}
          <fieldset><legend className="mb-2 text-xs font-semibold text-[hsl(var(--muted-foreground))]">Team</legend><div className="max-h-[150px] space-y-2 overflow-y-auto">{activeWorkers.map((worker) => <label key={worker.clerkId} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={assigneeIds.includes(worker.clerkId)} onChange={() => setAssigneeIds((current) => current.includes(worker.clerkId) ? current.filter((id) => id !== worker.clerkId) : [...current, worker.clerkId])} />{workerLabel(worker)}{worker.status === 'invited' ? ' (Invited)' : ''}</label>)}</div></fieldset>
          {error && <p role="alert" className="rounded-lg bg-[hsl(var(--destructive)/.1)] p-2 text-sm text-[hsl(var(--destructive))]">{error}</p>}
        </div>
        <div className="mt-6 flex flex-col gap-2"><button type="button" onClick={save} disabled={saving} className="rounded-lg border border-[hsl(var(--border))] py-2 text-sm font-semibold disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button><button type="button" onClick={continueToEditor} disabled={saving} className="rounded-lg border border-[hsl(var(--border))] py-2 text-sm font-semibold">Continue to full editor</button></div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}