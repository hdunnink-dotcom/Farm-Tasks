import { useState } from 'react';
import type { FarmTask } from '@workspace/api-client-react';
import { aucklandTime, dayOfWeek, jobsFor, openBefore, othersOn, plannedText, publicHoliday, teamLines } from '@workspace/planner-rules';
import type { MeResponse } from '@/hooks/use-me';
import { readDayLink } from '@/lib/day-link';
import { hoursText } from '@/lib/hours-week';

const FOLDED_FROM = '12:00';

function JobButton({ task, myId, number, onOpen }: { task: FarmTask; myId: string; number?: number; onOpen: (task: FarmTask) => void }) {
  const others = othersOn(task, myId);
  const about = [task.estimatedHours ? `${hoursText(task.estimatedHours)} h` : '', others.length ? `with ${others.join(' and ')}` : '', task.location].filter(Boolean).join(' · ');
  return (
    <li>
      <button type="button" onClick={() => onOpen(task)} className="min-h-11 w-full py-1.5 text-left">
        <span className="block text-sm font-semibold">{number ? `${number}. ` : ''}{task.task}</span>
        {about && <span className="block text-xs text-[hsl(var(--muted-foreground))]">{about}</span>}
      </button>
    </li>
  );
}

/** The day at a glance, the same as the morning message on the phone. */
export function DayOverview({ me, today, tasks, team, onOpen }: {
  me: MeResponse;
  today: string;
  tasks: FarmTask[];
  team: Array<{ clerkId: string; displayName: string; status: string; workDays?: number[]; oddJobs?: boolean }>;
  onOpen: (task: FarmTask) => void;
}) {
  const [open] = useState(() => aucklandTime(new Date()) < FOLDED_FROM || readDayLink(window.location.search)?.open === 'today');
  const jobs = jobsFor(tasks, me.clerkId, today);
  const left = openBefore(tasks, me.clerkId, today);
  const people = team.filter((person) => person.status !== 'revoked').map((person) => ({
    id: person.clerkId, name: person.displayName,
    working: person.status === 'active' && !person.oddJobs && !publicHoliday(today) && (person.workDays ?? []).includes(dayOfWeek(today)),
  }));
  const others = me.isManager ? teamLines(tasks, me.clerkId, people, today) : [];
  if (!jobs.length && !left.length && !others.length) return null;
  const planned = plannedText(jobs);
  return (
    <details data-testid="day-overview" open={open} className="mb-6 max-w-md rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-2">
      <summary className="min-h-11 cursor-pointer content-center font-semibold">
        My day: {jobs.length ? `${jobs.length} ${jobs.length === 1 ? 'job' : 'jobs'}${planned && `, ${planned}`}` : 'no jobs of my own'}
      </summary>
      {jobs.length > 0 && <ol>{jobs.map((task, index) => <JobButton key={task.id} task={task} myId={me.clerkId} number={index + 1} onOpen={onOpen} />)}</ol>}
      {left.length > 0 && (
        <>
          <h3 className="detail-label mt-2">Still open from before</h3>
          <ul>{left.map((task) => <JobButton key={task.id} task={task} myId={me.clerkId} onOpen={onOpen} />)}</ul>
        </>
      )}
      {others.length > 0 && (
        <>
          <h3 className="detail-label mt-2">Team today</h3>
          <ul className="space-y-1 pb-2 text-sm">{others.map((line) => <li key={line.id}><strong>{line.name}:</strong> {line.text}</li>)}</ul>
        </>
      )}
    </details>
  );
}
