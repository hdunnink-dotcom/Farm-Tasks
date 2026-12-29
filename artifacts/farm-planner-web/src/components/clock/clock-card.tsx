import { useEffect, useState } from 'react';
import type { ClockInput, FarmTask } from '@workspace/api-client-react';
import { aucklandTime, breakFor, clockSpan, DEFAULT_WORK_DAYS, isCheckDay, minuteOf, spanText, suggestDay, taskDays, type ClockTimes } from '@workspace/planner-rules';
import { Clock } from 'lucide-react';
import { Sheet } from '@/components/plan/finish-sheets';
import { useClock } from '@/hooks/use-clock';
import type { MeResponse } from '@/hooks/use-me';
import { useWorkTypes } from '@/hooks/use-work-types';
import { dayRows } from '@/lib/clock-day';
import { isMyJob } from '@/lib/day-check';
import { clearDayLink, readDayLink } from '@/lib/day-link';
import { pendingHours } from '@/lib/hours-outbox';
import { hoursText } from '@/lib/hours-week';
import { dayName, HOURS_DAYS_BACK, shiftDay } from '@/lib/my-hours';
import { FinishDaySheet } from './finish-day-sheet';

/** From this time a day without a clock in is filled in as a whole. */
const FILL_IN_FROM = '15:00';
const big = 'min-h-14 rounded-xl px-4 text-base font-semibold disabled:opacity-60';
const main = `${big} flex-1 bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`;
const second = `${big} border border-[hsl(var(--border))]`;
const small = 'min-h-11 shrink-0 px-2 text-sm font-semibold underline disabled:opacity-60';
const short = (time: string) => time.replace(/^0/, '');

function StartSheet({ start, onSave, onTakeOff, onClose }: { start: string; onSave: (start: string) => void; onTakeOff: () => void; onClose: () => void }) {
  const [time, setTime] = useState(start);
  return (
    <Sheet label="Change the start" eyebrow="Clocked in" title="When did you start?" onClose={onClose}>
      <label className="text-sm font-semibold">Start<input type="time" value={time} onChange={(event) => setTime(event.target.value)} className="mt-1 min-h-12 w-full rounded-lg border border-[hsl(var(--border))] bg-transparent px-3 text-base" /></label>
      <button type="button" disabled={minuteOf(time) === null} onClick={() => onSave(time)} className={`${main} mt-3 w-full`}>Save</button>
      <button type="button" onClick={onTakeOff} className="mt-2 min-h-11 w-full text-sm underline">I'm not at work, take it off</button>
    </Sheet>
  );
}

/** Clock in and out on Today and Plan. Clocking out opens the day's hours, filled in and ready to submit. */
export function ClockCard({ me, today, tasks }: { me: MeResponse; today: string; tasks: FarmTask[] }) {
  const clock = useClock(me.clerkId, today);
  const workTypes = useWorkTypes();
  const [now, setNow] = useState(() => aucklandTime(new Date()));
  useEffect(() => {
    const timer = window.setInterval(() => setNow(aucklandTime(new Date())), 20_000);
    return () => window.clearInterval(timer);
  }, []);
  /** The day whose sheet is open. */
  const [finishing, setFinishing] = useState<string | null>(() => {
    const link = readDayLink(window.location.search);
    if (link?.open !== 'finish' || me.viewing) return null;
    return link.date && link.date <= today && link.date >= shiftDay(today, -HOURS_DAYS_BACK) ? link.date : today;
  });
  const [changingStart, setChangingStart] = useState(false);

  if (!clock.ready) return null;
  const locked = Boolean(me.viewing);
  const day = clock.day(today);
  const waiting = clock.waiting.length > 0;
  const hasJob = tasks.some((task) => isMyJob(task, me.clerkId) && !task.skippedReason && taskDays(task).includes(today));
  const workDay = isCheckDay({ workDays: me.workDays?.length ? me.workDays : DEFAULT_WORK_DAYS, oddJobs: me.oddJobs }, today, hasJob);
  const late = now >= FILL_IN_FROM;
  const close = () => { setFinishing(null); clearDayLink(); };
  const save = (input: ClockInput) => { clock.save(input); setChangingStart(false); close(); };
  const clockIn = () => save({ date: today, start: aucklandTime(new Date()), finish: '', breakMinutes: 0, tap: true });

  const sheet = () => {
    if (!finishing) return null;
    const { clock: saved } = clock.day(finishing);
    const times = (clock.data?.jobTimes ?? []).filter((time) => time.memberId === me.clerkId && time.date === finishing).map((time) => ({ taskId: time.taskId, start: time.start, finish: time.finish || null }));
    const offered = suggestDay({ times, start: saved?.start ?? null, now: finishing === today ? now : null });
    const start: ClockTimes = saved?.finish ? saved : { ...offered, breakMinutes: breakFor(clockSpan(offered.start, offered.finish) ?? 0) };
    return (
      <FinishDaySheet
        key={finishing} date={finishing} title={finishing === today ? 'Finish my day' : `Finish ${dayName(finishing)}`} start={start}
        rows={dayRows({ data: clock.data, tasks, memberId: me.clerkId, date: finishing, waitingHours: pendingHours(me.clerkId), waiting: clock.waiting })}
        waitingOther={clock.waiting.find((entry) => entry.date === finishing)?.other ?? []} times={times} workTypes={workTypes} onClock={Boolean(saved)} onSave={save} onClose={close}
      />
    );
  };

  const state = () => {
    if (day.clock?.finish) {
      return (
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-semibold">{spanText(day.clock)}</p>
            <p className="text-sm">{day.state === 'submitted' ? `Submitted, ${hoursText(day.total)} h` : day.state === 'changed' ? 'Your hours changed. Submit them again.' : `${hoursText(day.total)} h on jobs, not submitted yet`}</p>
          </div>
          <button type="button" disabled={locked} onClick={() => setFinishing(today)} className={day.state === 'submitted' ? small : `${main} flex-none`}>{day.state === 'submitted' ? 'Change' : 'Submit'}</button>
        </div>
      );
    }
    if (day.clock) {
      const span = clockSpan(day.clock.start, now) ?? 0;
      return (
        <>
          <div className="flex items-center justify-between gap-3">
            <p><span className="font-semibold">Clocked in at {short(day.clock.start)}</span>{span > 0 && <span className="text-[hsl(var(--muted-foreground))]"> · {Math.floor(span / 60)} h {span % 60} min</span>}</p>
            <button type="button" disabled={locked} onClick={() => setChangingStart(true)} className={small}>Change</button>
          </div>
          <button type="button" disabled={locked} onClick={() => setFinishing(today)} className={`${main} mt-2 w-full`}>Clock out</button>
        </>
      );
    }
    if (day.state === 'submitted') {
      return (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm">{day.total ? `Submitted, ${hoursText(day.total)} h` : 'No work today'}</p>
          <button type="button" disabled={locked} onClick={clockIn} className={small}>Clock in</button>
        </div>
      );
    }
    if (late && (workDay || day.total > 0)) {
      return (
        <>
          <p className="mb-2 text-sm">{day.total ? `${hoursText(day.total)} h filled in, not submitted yet.` : 'Not clocked in today.'}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={locked} onClick={() => setFinishing(today)} className={main}>Fill in my day</button>
            <button type="button" disabled={locked} onClick={clockIn} className={second}>Clock in</button>
          </div>
          {!day.total && <button type="button" disabled={locked} onClick={() => save({ date: today, start: '', finish: '', breakMinutes: 0, submitHours: 0 })} className={`${small} mt-1`}>I didn't work</button>}
        </>
      );
    }
    return <button type="button" disabled={locked} onClick={clockIn} className={`${workDay ? main : second} flex w-full items-center justify-center gap-2`}><Clock size={18} aria-hidden="true" />Clock in</button>;
  };

  return (
    <section data-testid="clock-card" aria-label="My clock" className="mb-3 max-w-md rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3">
      {clock.unfinished && (
        <button type="button" disabled={locked} onClick={() => setFinishing(clock.unfinished)} className="mb-3 min-h-11 w-full rounded-xl bg-[hsl(42_74%_88%)] px-3 py-2 text-left text-sm font-semibold">
          You never clocked out on {dayName(clock.unfinished)}. Tap to finish that day.
        </button>
      )}
      {state()}
      {waiting && <p role="status" className="mt-2 text-xs text-[hsl(var(--muted-foreground))]">Saved on this phone. Sends when there is signal.</p>}
      {sheet()}
      {changingStart && day.clock && <StartSheet start={day.clock.start} onClose={() => setChangingStart(false)} onSave={(start) => save({ date: today, start, finish: '', breakMinutes: 0 })} onTakeOff={() => save({ date: today, start: '', finish: '', breakMinutes: 0 })} />}
    </section>
  );
}
