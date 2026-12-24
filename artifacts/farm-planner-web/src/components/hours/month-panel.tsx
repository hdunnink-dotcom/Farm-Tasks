import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import {
  approveMonth, getGetMonthCheckQueryKey, getGetMonthPayQueryKey, getMonthCheck, getMonthFile, getMonthPay, reopenMonth, sendMonth, setLeave, writeMonthToSheet,
  type LeaveInput, type MonthFlag, type MonthInvoice, type MonthPay, type SendMonthInput,
} from '@workspace/api-client-react';
import { leaveKind } from '@workspace/planner-rules';
import { serverMessage } from '@/hooks/use-plan-actions';
import { useWorkers } from '@/hooks/use-workers';
import { hoursText } from '@/lib/hours-week';
import { dayLabel, flagsByPerson, leaveRuns, money } from '@/lib/month-check';
import { JibbleCompare } from './jibble-compare';
import { LeaveForm, type LeaveStart } from './leave-form';
import { MonthReviewPart } from './month-review';
import { MonthSend } from './month-send';

const button = 'min-h-11 rounded-lg px-4 text-sm font-semibold disabled:opacity-50';
const outline = `${button} border border-[hsl(var(--border))]`;
const primary = `${button} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`;
const muted = 'text-[hsl(var(--muted-foreground))]';
const warning = 'rounded-lg bg-[hsl(42_74%_88%)] p-3 text-sm';

function invoiceText(invoice: MonthInvoice | null): string {
  if (!invoice) return '';
  if (invoice.status === 'none') return 'No invoice yet';
  const hours = invoice.hours === null ? '' : `, ${hoursText(invoice.hours)} h`;
  return `${money(invoice.amount)}${hours}${invoice.status === 'matches' ? ', matches' : ', does not match'}`;
}

/** Opens a PDF beside the app; the payroll file is downloaded. */
async function openFile(month: string, file: string): Promise<void> {
  // The tab is opened on the tap itself, or the browser blocks it.
  const tab = file === 'smartly' ? null : window.open('', '_blank');
  try {
    const url = URL.createObjectURL(await getMonthFile(month, file, { responseType: 'blob' }));
    if (tab) tab.location.href = url;
    else {
      const link = document.createElement('a');
      link.href = url;
      link.download = file === 'smartly' ? `Smartly ${month}.csv` : `${file} ${month}.pdf`;
      link.click();
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (cause) {
    tab?.close();
    throw cause;
  }
}

function PayTable({ pay, month, onProblem }: { pay: MonthPay; month: string; onProblem: (text: string) => void }) {
  const preview = (file: string) => { openFile(month, file).catch((cause: unknown) => onProblem(serverMessage(cause, 'Could not open the preview.'))); };
  const head = 'px-2 py-2 font-medium';
  return (
    <div className="space-y-3">
      {pay.warnings.map((text) => <p key={text} className={warning}>{text}</p>)}
      <div className="overflow-x-auto">
        <table data-testid="month-pay" className="w-full text-sm">
          <thead>
            <tr className={`text-xs ${muted}`}>
              <th className={`${head} text-left`}>Person</th><th className={`${head} text-right`}>Days</th><th className={`${head} text-right`}>Hours</th>
              <th className={`${head} text-right`}>In the budget sheet</th><th className={`${head} text-right`}>Rate</th><th className={`${head} text-right`}>Amount</th>
              <th className={`${head} text-left`}>Invoice</th><th className={head} />
            </tr>
          </thead>
          <tbody>
            {pay.people.map((person) => {
              const apart = Math.abs(person.sheetHours - person.hours) > 0.01;
              return (
                <tr key={person.memberId} data-testid={`pay-row-${person.memberId}`} className="border-t border-[hsl(var(--border))]">
                  <td className="px-2 py-1 font-semibold">{person.name}</td>
                  <td className="px-2 py-1 text-right">{person.days}</td>
                  <td className="px-2 py-1 text-right">{hoursText(person.hours)}</td>
                  <td className={`px-2 py-1 text-right ${apart ? 'bg-[hsl(42_74%_88%)] font-semibold' : ''}`}>{hoursText(person.sheetHours)}</td>
                  <td className="px-2 py-1 text-right">{money(person.rate)}</td>
                  <td className="px-2 py-1 text-right">{money(person.pay)}</td>
                  <td className={`px-2 py-1 ${person.invoice && person.invoice.status !== 'matches' ? 'bg-[hsl(42_74%_88%)]' : ''}`}>{invoiceText(person.invoice)}</td>
                  <td className="px-2 py-1 text-right"><button type="button" onClick={() => preview(`timesheet-${person.memberId}`)} className="min-h-11 text-sm font-semibold text-[hsl(var(--primary))] underline-offset-2 hover:underline">Timesheet</button></td>
                </tr>
              );
            })}
            {pay.sheetOnly.map((person) => (
              <tr key={person.name} className="border-t border-[hsl(var(--border))]">
                <td className="px-2 py-2 font-semibold">{person.name}</td>
                <td colSpan={2} className={`px-2 py-2 text-right ${muted}`}>No hours in the app</td>
                <td className="bg-[hsl(42_74%_88%)] px-2 py-2 text-right font-semibold">{hoursText(person.hours)}</td>
                <td colSpan={4} />
              </tr>
            ))}
            <tr className="border-t-2 border-[hsl(var(--border))] font-semibold">
              <td className="px-2 py-2">Total</td><td /><td className="px-2 py-2 text-right">{hoursText(pay.people.reduce((sum, person) => sum + person.hours, 0))}</td><td /><td />
              <td className="px-2 py-2 text-right">{money(pay.totalPay)}</td><td colSpan={2} />
            </tr>
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => preview('summary')} className={outline}>Payroll summary</button>
        {pay.smartly.length > 0 && <button type="button" onClick={() => preview('smartly')} className={outline}>Smartly file</button>}
      </div>
      {pay.smartly.length > 0 && (
        <p className={`text-sm ${muted}`}>Smartly: {pay.smartly.map((line) => `${line.name} ${hoursText(line.hours)} h over ${line.days} days${line.leaveHours ? ` and ${hoursText(line.leaveHours)} h leave` : ''}`).join(', ')}.</p>
      )}
    </div>
  );
}

/** Harnold's month: what to check, leave, approve, the pay and the emails. */
export function MonthPanel({ month }: { month: string }) {
  const queryClient = useQueryClient();
  const check = useQuery({ queryKey: getGetMonthCheckQueryKey(month), queryFn: () => getMonthCheck(month) });
  const [showPay, setShowPay] = useState(false);
  const linked = Boolean(check.data?.sheetLinked);
  const pay = useQuery({ queryKey: getGetMonthPayQueryKey(month), queryFn: () => getMonthPay(month), enabled: showPay && linked, retry: false });
  const team = (useWorkers().data ?? []).filter((worker) => worker.status === 'active');
  const [asking, setAsking] = useState<'approve' | 'reopen' | null>(null);
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);
  const [problem, setProblem] = useState('');
  const [leaveStart, setLeaveStart] = useState<LeaveStart | null>(null);
  const [showLook, setShowLook] = useState(false);

  if (check.isError) return <p role="alert" className={warning}>{serverMessage(check.error, 'Could not check the month.')}</p>;
  if (!check.data) return <p className={`text-sm ${muted}`}>Checking the month…</p>;
  const { flags, approvedAt, approvedByName, canApprove, leave, leftOutHours, sent, sheetWrittenAt, writesToSheet } = check.data;
  const fix = flags.filter((flag) => flag.level === 'fix');
  const look = flags.filter((flag) => flag.level === 'look');

  const refresh = () => queryClient.invalidateQueries({ predicate: ({ queryKey }) => String(queryKey[0]).startsWith('/api/hours') });
  const run = async (action: () => Promise<{ messages: string[] }>, fallback: string) => {
    setBusy(true);
    setProblem('');
    setMessages([]);
    try {
      setMessages((await action()).messages);
      setAsking(null);
    } catch (cause) {
      setProblem(serverMessage(cause, fallback));
    } finally {
      await refresh();
      setBusy(false);
    }
  };
  const changeLeave = async (input: LeaveInput) => {
    try {
      await setLeave(input);
    } catch (cause) {
      throw new Error(serverMessage(cause, 'Could not save the leave.'));
    }
    await refresh();
  };
  const send = async (input: SendMonthInput) => {
    try {
      return await sendMonth(month, input);
    } catch (cause) {
      throw new Error(serverMessage(cause, 'Could not send the month.'));
    } finally {
      await refresh();
    }
  };

  const flagList = (list: MonthFlag[]) => (
    <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
      {flagsByPerson(list).map((group) => (
        <div key={group.memberId}>
          <p className="text-sm font-semibold">{group.memberName}</p>
          <ul className="space-y-1 text-sm">
            {group.flags.map((flag, index) => (
              <li key={`${flag.kind}-${flag.date}-${index}`} className="flex flex-wrap gap-x-2">
                <span className={muted}>{dayLabel(flag.date)}</span> <span>{flag.text}</span>
                {(flag.kind === 'missing' || flag.kind === 'holiday') && !approvedAt && (
                  <button
                    type="button"
                    aria-label={`Leave for ${flag.memberName} on ${dayLabel(flag.date)}`}
                    onClick={() => setLeaveStart({ memberId: flag.memberId, date: flag.date, kind: flag.kind === 'holiday' ? 'public' : 'annual' })}
                    className="font-semibold text-[hsl(var(--primary))] underline-offset-2 hover:underline"
                  >Leave</button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );

  return (
    <section data-testid="month-panel" className="space-y-5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="detail-label">Month check</h2>
        <p data-testid="month-status" className="text-sm">
          {approvedAt ? `Approved by ${approvedByName || 'Harnold'}. The hours are fixed.` : canApprove ? 'Not approved yet.' : 'You can approve from the last day of the month.'}
        </p>
        <div className="ml-auto flex flex-wrap gap-2">
          {approvedAt && writesToSheet && linked && <button type="button" disabled={busy} onClick={() => void run(() => writeMonthToSheet(month), 'Could not write to the budget sheet.')} className={outline}>{sheetWrittenAt ? 'Write to the sheet again' : 'Write to the sheet'}</button>}
          {approvedAt
            ? <button type="button" disabled={busy} onClick={() => setAsking('reopen')} className={outline}>Open again</button>
            : <button type="button" disabled={busy || !canApprove} onClick={() => setAsking('approve')} className={primary}>Approve month</button>}
        </div>
      </div>

      {asking && (
        <div role="group" aria-label="Are you sure" className={`${warning} flex flex-wrap items-center gap-3`}>
          <p>
            {asking === 'reopen'
              ? `The crew can change these hours again.${sent.length ? ' Some of this month was already sent.' : ''}`
              : `${fix.length ? `There ${fix.length === 1 ? 'is 1 thing' : `are ${fix.length} things`} to fix. ` : ''}After this nobody can change the hours or leave of this month.${writesToSheet && linked ? ' They go to the budget sheet.' : ''}`}
          </p>
          <button type="button" disabled={busy} onClick={() => void (asking === 'reopen' ? run(() => reopenMonth(month), 'Could not open the month.') : run(() => approveMonth(month), 'Could not approve the month.'))} className={primary}>{busy ? 'Busy…' : asking === 'reopen' ? 'Yes, open it' : 'Yes, approve'}</button>
          <button type="button" disabled={busy} onClick={() => setAsking(null)} className={outline}>Cancel</button>
        </div>
      )}
      {problem && <p role="alert" className={warning}>{problem}</p>}
      {messages.length > 0 && <div role="status" className="space-y-1 text-sm">{messages.map((text) => <p key={text}>{text}</p>)}</div>}

      {!writesToSheet && <p className={`text-sm ${muted}`}>Jibble still fills the budget sheet, so nothing is written or sent from here yet. <Link href="/settings" className="font-semibold underline">Settings</Link></p>}
      {!writesToSheet && linked && <JibbleCompare key={`compare-${month}`} month={month} />}

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">{fix.length ? `To fix (${fix.length})` : 'Nothing to fix'}</h3>
        {fix.length > 0 && flagList(fix)}
        {look.length > 0 && (
          <>
            <button type="button" aria-expanded={showLook} onClick={() => setShowLook(!showLook)} className={outline}>{showLook ? 'Hide' : 'Show'} {look.length} to look at</button>
            {showLook && flagList(look)}
          </>
        )}
        {leftOutHours > 0 && <p className={`text-sm ${muted}`}>{hoursText(leftOutHours)} h on Yurts stay out of the budget sheet, the pay and the timesheets.</p>}
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Leave</h3>
        {leave.length > 0 && (
          <ul data-testid="leave-list" className="space-y-1 text-sm">
            {leaveRuns(leave).map((run_) => (
              <li key={`${run_.memberId}-${run_.from}`} className="flex flex-wrap items-center gap-x-3">
                <span className="font-semibold">{run_.memberName}</span>
                <span>{leaveKind(run_.kind)?.label ?? run_.kind}, {dayLabel(run_.from)}{run_.to !== run_.from ? ` to ${dayLabel(run_.to)}` : ''}, {hoursText(run_.hours)} h</span>
                {!approvedAt && <button type="button" onClick={() => { setProblem(''); changeLeave({ memberId: run_.memberId, from: run_.from, to: run_.to, kind: '', hours: 0 }).catch((cause: Error) => setProblem(cause.message)); }} className="min-h-11 font-semibold text-[hsl(var(--primary))] underline-offset-2 hover:underline">Remove</button>}
              </li>
            ))}
          </ul>
        )}
        {!approvedAt && <LeaveForm people={team} start={leaveStart} onSave={changeLeave} />}
      </div>

      <MonthReviewPart key={month} month={month} />

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Pay and files</h3>
        {!linked ? <p className={`text-sm ${muted}`}>Link the budget sheet in <Link href="/settings" className="font-semibold underline">Settings</Link> to see the pay.</p>
          : !showPay ? <button type="button" onClick={() => setShowPay(true)} className={outline}>Show pay and files</button>
            : pay.isError ? <p role="alert" className={warning}>{serverMessage(pay.error, 'Could not read the pay details.')} <button type="button" onClick={() => void pay.refetch()} className="font-semibold underline">Try again</button></p>
              : !pay.data ? <p className={`text-sm ${muted}`}>Reading the budget sheet…</p>
                : <PayTable pay={pay.data} month={month} onProblem={setProblem} />}
      </div>

      {showPay && pay.data && writesToSheet && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold">Send</h3>
          {approvedAt && sheetWrittenAt ? <MonthSend pay={pay.data} sent={sent} onSend={send} /> : <p className={`text-sm ${muted}`}>{approvedAt ? 'Write the hours to the sheet first.' : 'Approve the month first.'}</p>}
        </div>
      )}
    </section>
  );
}
