import { useState } from 'react';
import { useAuth } from '@clerk/react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { approveFarmTask, getSprayRecordPrefill, getSprayWeather, markSkipChecked, markSprayRecordNotApplied, markCrewNoteSeen, markFieldNewsSeen, markTaskMoveSeen, rejectFarmTask, sendSprayRecord, undoTaskMove, updateFarmTask, type CrewNote, type FarmTask, type FieldNews, type SprayBlockInfo, type SprayRecord, type SprayRecordPrefill, type SprayRecordSendInput, type StockFlag, type TaskMove, closeStockFlag, markStockOrdered } from '@workspace/api-client-react';
import { PageHeader, PlannerShell } from '@/components/farm-planner';
import { noteWhen } from '@/components/crew-notes';
import { Suggestions } from '@/components/assistant/suggestions';
import { BiogroCheck } from '@/components/spray/biogro-check';
import { TaskFormDialog } from '@/components/task-form-dialog';
import { useMe } from '@/hooks/use-me';
import { usePlaces } from '@/hooks/use-places';
import { SPRAY_SETUP_QUERY_KEY, useSavedMixes, useSpraySetup } from '@/hooks/use-spray-setup';
import { STOCK_QUERY_KEY, useStock } from '@/hooks/use-stock';
import { FIELD_NEWS_QUERY_KEY, NEW_NOTES_QUERY_KEY, SKIPPED_JOBS_QUERY_KEY, UNSEEN_MOVES_QUERY_KEY, WAITING_JOBS_QUERY_KEY, WAITING_RECORDS_QUERY_KEY, useFieldNews, useNewCrewNotes, useSkippedJobs, useUnseenMoves, useWaitingJobs, useWaitingSprayRecords, useSuggestions } from '@/hooks/use-moves';
import { serverMessage } from '@/hooks/use-plan-actions';
import { toast } from '@/hooks/use-toast';
import { useWorkers } from '@/hooks/use-workers';
import { trackEvent } from '@/lib/analytics';
import { AUTH_DISABLED } from '@/lib/auth-config';
import { dayLabel } from '@/lib/plan-layout';
import { dayText, needText } from '@/lib/planting-areas';
import { isCheckNeed } from '@workspace/planner-rules';
import { sendToDiary } from '@/lib/spray-check';

const days = (dates: string[]) => dates.length ? dates.map(dayLabel).join(' and ') : 'no day';
const buttonClass = 'min-h-11 rounded-xl border border-[hsl(var(--border))] px-3 text-sm font-semibold hover:bg-[hsl(var(--muted))]';

function MoveRow({ move, onSeen, onUndo }: { move: TaskMove; onSeen: (move: TaskMove) => void; onUndo: (move: TaskMove) => Promise<unknown> }) {
  const [error, setError] = useState('');
  const partly = move.kind === 'partly';
  const unchanged = move.fromDates.join() === move.toDates.join();
  const later = move.toDates.filter((day) => day > move.workedDay);
  return (
    <li data-testid={`needs-move-${move.id}`} className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3">
      {partly
        ? <p className="text-sm">{move.movedByName}: partly done {move.taskTitle} on {dayLabel(move.workedDay)}. {later.length ? `Carries on ${days(later)}.` : 'Needs another day.'}</p>
        : <p className="text-sm">{move.movedByName} moved {move.taskTitle} from {days(move.fromDates)} to {days(move.toDates)}</p>}
      {partly && move.note && <p className="mt-1 text-sm text-[hsl(var(--muted-foreground))]">What's left: {move.note}</p>}
      {error && <p role="alert" className="mt-2 rounded-lg bg-[hsl(42_74%_88%)] p-2 text-sm">{error}</p>}
      <div className="mt-2 flex gap-2">
        <button type="button" className={buttonClass} onClick={() => onSeen(move)}>Seen</button>
        {!(partly && unchanged) && <button type="button" className={buttonClass} onClick={() => { setError(''); onUndo(move).catch((cause: unknown) => setError(serverMessage(cause, 'Could not undo the move.'))); }}>Undo</button>}
      </div>
    </li>
  );
}

function newsText({ what, name, day, byName }: FieldNews): string {
  if (what === 'set') return `${byName} put trap ${name} on the map`;
  if (what === 'changed') return `${byName} changed trap ${name}`;
  if (what === 'gone') return `${byName} took away trap ${name}`;
  const area = name || 'an area';
  if (what === 'off') return `${byName} took a tick off ${area}`;
  if (what === 'unplanted') return `${byName} says ${area} is not planted yet`;
  if (what === 'good') return `${byName} checked ${area} on ${dayText(day)}: all good`;
  if (isCheckNeed(what)) return `${byName} checked ${area} on ${dayText(day)}: ${needText(what)}`;
  return `${byName} ticked off ${area} as ${{ released: 'released', part: 'partly released', planted: 'planted', partPlanted: 'partly planted' }[what]} on ${dayText(day)}`;
}
const NEWS_VIEW: Partial<Record<FieldNews['what'], string>> = { released: 'release', part: 'release', off: 'release', planted: 'planting', partPlanted: 'planting', unplanted: 'planting', set: 'traps', changed: 'traps', gone: 'traps' };

/** Crew moves to check and crew jobs waiting for Harnold. */
export function NeedsYouView({ moves, waiting, notes = [], onNoteSeen, news = [], onNewsSeen, skipped = [], records = [], blocksInfo = [], toOrder = [], quiet = false, onOrdered, onNotNeeded, onSeen, onUndo, onApprove, onChange, onReject, onPutBack, onSkipOk, onSendRecord, onNotApplied, onLoadPrefill, onLoadWeather }: {
  moves: TaskMove[];
  notes?: CrewNote[];
  onNoteSeen?: (note: CrewNote) => void;
  news?: FieldNews[];
  onNewsSeen?: (item: FieldNews) => void;
  records?: SprayRecord[];
  toOrder?: StockFlag[];
  onOrdered?: (flag: StockFlag) => void;
  onNotNeeded?: (flag: StockFlag) => void;
  blocksInfo?: SprayBlockInfo[];
  onSendRecord?: (record: SprayRecord, input: SprayRecordSendInput) => Promise<unknown>;
  onNotApplied?: (record: SprayRecord) => Promise<unknown>;
  onLoadPrefill?: (record: SprayRecord) => Promise<SprayRecordPrefill>;
  onLoadWeather?: (date: string) => Promise<string>;
  waiting: FarmTask[];
  skipped?: FarmTask[];
  onPutBack?: (task: FarmTask) => void;
  onSkipOk?: (task: FarmTask) => void;
  /** Something else on the page still needs you, so do not say nothing does. */
  quiet?: boolean;
  onSeen: (move: TaskMove) => void;
  onUndo: (move: TaskMove) => Promise<unknown>;
  onApprove: (task: FarmTask) => void;
  onChange: (task: FarmTask) => void;
  onReject: (task: FarmTask) => void;
}) {
  if (!moves.length && !notes.length && !news.length && !waiting.length && !skipped.length && !records.length && !toOrder.length) return quiet ? null : <p className="text-sm text-[hsl(var(--muted-foreground))]">Nothing needs you right now.</p>;
  return (
    <div className="space-y-6">
      {moves.length > 0 && (
        <section>
          <h2 className="detail-label mb-2">Moved by the crew</h2>
          <ul className="space-y-2">{moves.map((move) => <MoveRow key={move.id} move={move} onSeen={onSeen} onUndo={onUndo} />)}</ul>
        </section>
      )}
      {notes.length > 0 && (
        <section>
          <h2 className="detail-label mb-2">New notes from the crew</h2>
          <ul className="space-y-2">
            {notes.map((note) => (
              <li key={note.id} data-testid={`needs-note-${note.id}`} className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3">
                <p className="font-semibold">{note.taskTitle}</p>
                <p className="mt-1 whitespace-pre-wrap text-sm">{note.text}</p>
                <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">{note.memberName}, {noteWhen(note.createdAt)}</p>
                <button type="button" className={`${buttonClass} mt-2`} onClick={() => onNoteSeen?.(note)}>Seen</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {news.length > 0 && (
        <section>
          <h2 className="detail-label mb-2">On the map by others</h2>
          <ul className="space-y-2">
            {news.map((item) => (
              <li key={item.id} data-testid={`needs-news-${item.id}`} className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3">
                <p className="text-sm">{newsText(item)}</p>
                {item.note && <p className="mt-1 text-sm text-[hsl(var(--muted-foreground))]">{item.note}</p>}
                <div className="mt-2 flex items-center gap-2">
                  <button type="button" className={buttonClass} onClick={() => onNewsSeen?.(item)}>Seen</button>
                  <Link href={`/map?show=${NEWS_VIEW[item.what] ?? 'check'}`} className="flex min-h-11 items-center px-2 text-sm font-semibold text-[hsl(var(--primary))] underline-offset-2 hover:underline">See the map</Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {waiting.length > 0 && (
        <section>
          <h2 className="detail-label mb-2">Waiting for you</h2>
          <ul className="space-y-2">
            {waiting.map((task) => (
              <li key={task.id} data-testid={`needs-waiting-${task.id}`} className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3">
                <p className="font-semibold">{task.task}</p>
                <p className="text-xs text-[hsl(var(--muted-foreground))]">{[task.submittedByName && `From ${task.submittedByName}`, task.group, task.location].filter(Boolean).join(' · ')}</p>
                {task.notes && <p className="mt-1 line-clamp-4 whitespace-pre-wrap text-sm">{task.notes}</p>}
                <div className="mt-2 flex gap-2">
                  <button type="button" className={`${buttonClass} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`} onClick={() => onApprove(task)}>Approve</button>
                  <button type="button" className={buttonClass} onClick={() => onChange(task)}>Change</button>
                  <button type="button" className={`${buttonClass} text-[hsl(5_61%_42%)]`} onClick={() => onReject(task)}>Reject</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {records.length > 0 && (
        <section>
          <h2 className="detail-label mb-2">BioGro records to check</h2>
          <ul className="space-y-2">
            {records.map((record) => (
              <BiogroCheck
                key={record.id}
                record={record}
                blocksInfo={blocksInfo}
                onSend={async (input) => onSendRecord?.(record, input)}
                onNotApplied={async () => onNotApplied?.(record)}
                loadPrefill={onLoadPrefill && (() => onLoadPrefill(record))}
                loadWeather={onLoadWeather}
              />
            ))}
          </ul>
        </section>
      )}
      {toOrder.length > 0 && (
        <section>
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h2 className="detail-label">To order</h2>
            <Link href="/stock" className="text-sm font-semibold text-[hsl(var(--primary))] underline-offset-2 hover:underline">Open stock</Link>
          </div>
          <ul className="space-y-2">
            {toOrder.map((flag) => (
              <li key={flag.id} data-testid={`needs-order-${flag.id}`} className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3">
                <p className="font-semibold">{flag.productName}</p>
                <p className="text-sm">{flag.source === 'count' ? 'The count is low' : `Running low, from ${flag.raisedByName}`}{flag.note ? `: ${flag.note}` : ''}</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" className={`${buttonClass} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`} onClick={() => onOrdered?.(flag)}>Ordered</button>
                  <button type="button" className={buttonClass} onClick={() => onNotNeeded?.(flag)}>Not needed</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {skipped.length > 0 && (
        <section>
          <h2 className="detail-label mb-2">Skipped by the crew</h2>
          <ul className="space-y-2">
            {skipped.map((task) => (
              <li key={task.id} data-testid={`needs-skipped-${task.id}`} className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3">
                <p className="font-semibold">{task.task}</p>
                <p className="text-sm">Skipped{task.skippedByName ? ` by ${task.skippedByName}` : ''}: {task.skippedReason}</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" className={buttonClass} onClick={() => onPutBack?.(task)}>Put back</button>
                  <button type="button" className={`${buttonClass} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`} onClick={() => onSkipOk?.(task)}>OK</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function NeedsYouPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const me = useMe(AUTH_DISABLED || Boolean(isLoaded && isSignedIn)).data;
  const isHarnold = Boolean(me?.isHarnold);
  const isManager = me?.role === 'master';
  const suggested = Boolean(useSuggestions(isManager).data?.some((proposal) => proposal.tasks.some((task) => task.status === 'pending')));
  const moves = useUnseenMoves(isHarnold);
  const notes = useNewCrewNotes(isHarnold);
  const news = useFieldNews(isHarnold);
  const waiting = useWaitingJobs(isHarnold);
  const skipped = useSkippedJobs(isHarnold);
  const workers = useWorkers(isHarnold).data ?? [];
  const places = usePlaces(isHarnold).data ?? [];
  const spraySetup = useSpraySetup(isHarnold).data;
  const sprayProducts = spraySetup?.products;
  const savedMixes = useSavedMixes(isHarnold).data;
  const records = useWaitingSprayRecords(isHarnold);
  const stock = useStock(isHarnold);
  const queryClient = useQueryClient();
  const [changing, setChanging] = useState<FarmTask | undefined>();

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: UNSEEN_MOVES_QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: WAITING_JOBS_QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: SKIPPED_JOBS_QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: ['/api/tasks'] });
  };
  const refreshRecords = () => {
    void queryClient.invalidateQueries({ queryKey: WAITING_RECORDS_QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: SPRAY_SETUP_QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: ['/api/tasks'] });
  };
  const sendRecord = async (record: SprayRecord, input: SprayRecordSendInput) => {
    await sendToDiary(() => sendSprayRecord(record.id, input), (title, isWarning) => toast({ title, variant: isWarning ? 'destructive' : undefined }));
    refreshRecords();
  };
  const notApplied = async (record: SprayRecord) => {
    try { await markSprayRecordNotApplied(record.id); } catch (cause) { throw new Error(serverMessage(cause, 'Could not mark it not applied.')); }
    toast({ title: 'Marked not applied.' });
    refreshRecords();
  };
  const refreshStock = () => { void queryClient.invalidateQueries({ queryKey: STOCK_QUERY_KEY }); };
  const failed = (fallback: string) => (cause: unknown) => toast({ title: serverMessage(cause, fallback), variant: 'destructive' });

  return (
    <PlannerShell>
      <div className="page-enter mx-auto w-full max-w-2xl px-4 py-5 md:px-8 md:py-8">
        <PageHeader eyebrow="Plan" title="Needs you" />
        {isManager && <Suggestions enabled />}
        {!me ? null : !isHarnold ? <p className="text-sm">{isManager ? 'Suggestions from the assistant show here.' : 'Only managers see this page.'}</p> : (
          <NeedsYouView
            quiet={suggested}
            moves={moves.data?.moves ?? []}
            notes={notes.data?.notes ?? []}
            onNoteSeen={(note) => { markCrewNoteSeen(note.id).then(() => queryClient.invalidateQueries({ queryKey: NEW_NOTES_QUERY_KEY }), failed('Could not mark it seen.')); }}
            news={news.data?.news ?? []}
            onNewsSeen={(item) => { markFieldNewsSeen(item.id).then(() => queryClient.invalidateQueries({ queryKey: FIELD_NEWS_QUERY_KEY }), failed('Could not mark it seen.')); }}
            waiting={waiting.data?.tasks ?? []}
            onSeen={(move) => { markTaskMoveSeen(move.id).then(refresh, failed('Could not mark it seen.')); }}
            onUndo={async (move) => { await undoTaskMove(move.id); toast({ title: 'Moved back.' }); refresh(); }}
            onApprove={(task) => { approveFarmTask(task.id).then(() => { trackEvent('worker_submission_reviewed', { outcome: 'approved' }); toast({ title: 'Approved.' }); refresh(); }, failed('Could not approve that job.')); }}
            skipped={skipped.data?.tasks ?? []}
            records={records.data?.records ?? []}
            toOrder={stock.data?.flags.filter((flag) => flag.status === 'needed') ?? []}
            onOrdered={(flag) => { markStockOrdered(flag.id).then(() => { toast({ title: `${flag.productName} marked ordered.` }); refreshStock(); }, failed('Could not change the To order list.')); }}
            onNotNeeded={(flag) => { closeStockFlag(flag.id).then(refreshStock, failed('Could not change the To order list.')); }}
            blocksInfo={spraySetup?.blocks ?? []}
            onSendRecord={sendRecord}
            onNotApplied={notApplied}
            onLoadPrefill={(record) => getSprayRecordPrefill(record.id)}
            onLoadWeather={async (date) => (await getSprayWeather({ date })).weather}
            onPutBack={(task) => { updateFarmTask(task.id, { task: task.task, done: false, baseUpdatedAt: task.updatedAt }).then(() => { toast({ title: 'Put back on the list.' }); refresh(); }, failed('Could not put the job back.')); }}
            onSkipOk={(task) => { markSkipChecked(task.id).then(refresh, failed('Could not mark it checked.')); }}
            onChange={setChanging}
            onReject={(task) => {
              const reviewNote = window.prompt('Reason for rejecting this job:')?.trim();
              if (reviewNote) rejectFarmTask(task.id, { reviewNote }).then(() => { trackEvent('worker_submission_reviewed', { outcome: 'rejected' }); toast({ title: 'Rejected.' }); refresh(); }, failed('Could not reject that job.'));
            }}
          />
        )}
      </div>
      {changing && (
        <TaskFormDialog
          open
          task={changing}
          onClose={() => setChanging(undefined)}
          onSave={async (draft) => { await updateFarmTask(changing.id, { ...draft, baseUpdatedAt: changing.updatedAt }); setChanging(undefined); refresh(); }}
          workers={workers}
          canAssign
          places={places}
          sprayProducts={sprayProducts}
          savedMixes={savedMixes}
        />
      )}
    </PlannerShell>
  );
}
