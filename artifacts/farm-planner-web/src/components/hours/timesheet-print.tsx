import type { ClockDay, HoursEntry } from '@workspace/api-client-react';
import { spanText } from '@workspace/planner-rules';
import { categoryTotals, payRef, periodLabel, periodRange, personSummaries, printHours, timesheetRows } from '@/lib/hours-summary';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "01 Sep" */
function shortDate(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  return `${String(day).padStart(2, '0')} ${MONTHS[month - 1]}`;
}

/** "2 October 2026" */
function longDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${day} ${LONG_MONTHS[month - 1]} ${year}`;
}

const green = 'text-[#3d5a3e]';
const label = 'text-[7pt] font-bold uppercase tracking-[1.5px] text-[#8b6f47]';
const th = `px-1.5 py-1 text-left text-[6.5pt] font-bold uppercase tracking-[0.8px] ${green}`;
const td = 'border-b border-[#ebe7df] px-1.5 py-1 align-top';

function Header({ title, reference }: { title: string; reference: string }) {
  return (
    <div className="mb-4 flex items-start justify-between border-b-[3px] border-[#3d5a3e] pb-3">
      <div>
        <p className={`text-[15pt] font-bold ${green}`}>Mahakaruna Farm</p>
        <p className="mt-0.5 text-[7.5pt] uppercase tracking-[1px] text-[#8b6f47]">Ngatimoti · Nelson · New Zealand · BioGro Certified</p>
      </div>
      <div className="text-right text-[7.5pt] text-[#666]">
        <p className="text-[11pt] font-bold text-[#1a1a1a]">{title}</p>
        <p>Ref: {reference}</p>
      </div>
    </div>
  );
}

function Footer({ reference }: { reference: string }) {
  return <p className="mt-5 border-t border-[#ccc] pt-2 text-[7pt] text-[#999]">Mahakaruna Farm | Ngatimoti, Nelson, NZ | Ref: {reference}</p>;
}

function PersonPage({ memberId, name, entries, clocks, month, reference }: { memberId: string; name: string; entries: HoursEntry[]; clocks: ClockDay[]; month: string; reference: string }) {
  const rows = timesheetRows(entries, memberId);
  const total = rows.reduce((sum, row) => sum + row.hours, 0);
  const times = new Map(clocks.filter((day) => day.memberId === memberId && day.finish).map((day) => [day.date, spanText(day)]));
  return (
    <section data-testid={`timesheet-page-${memberId}`} className="timesheet-page">
      <Header title={`Timesheet - ${name} - ${month}`} reference={reference} />
      <div className="mb-2 flex items-baseline justify-between border-l-4 border-[#3d5a3e] bg-[#eaf0ea] px-2.5 py-1.5">
        <span className={`text-[12pt] font-bold ${green}`}>{name}</span>
        <span className="text-[8.5pt] text-[#555]">{printHours(total)} hrs</span>
      </div>
      <table className="w-full border-collapse text-[8.5pt]">
        <thead>
          <tr className="border-b-[1.5px] border-[#3d5a3e]">
            <th className={th}>Date</th><th className={th}>Work type</th><th className={th}>Activity</th><th className={th}>Job</th>
            <th className={`${th} text-right`}>Hrs</th><th className={th}>Notes / work done</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.date}-${index}`} data-testid="timesheet-row" className="break-inside-avoid">
              <td className={`${td} whitespace-nowrap font-mono text-[7.5pt] text-[#666]`}>{shortDate(row.date)}</td>
              <td className={`${td} text-[8pt] font-bold ${green}`}>{row.category}</td>
              <td className={td}>{row.activity}</td>
              <td className={td}>{row.job}</td>
              <td className={`${td} text-right font-mono text-[8pt]`}>{printHours(row.hours)}</td>
              <td className={`${td} timesheet-note text-[7.5pt] italic text-[#666]`}>{rows[index - 1]?.date !== row.date && times.has(row.date) && <span className="block not-italic">{times.get(row.date)}</span>}{row.note}</td>
            </tr>
          ))}
          <tr data-testid="timesheet-total" className="border-t-2 border-[#3d5a3e] bg-[#eaf0ea] font-bold">
            <td colSpan={4} className={`px-1.5 py-1.5 text-[7.5pt] uppercase ${green}`}>Total hours</td>
            <td className={`px-1.5 py-1.5 text-right font-mono ${green}`}>{printHours(total)}</td>
            <td />
          </tr>
        </tbody>
      </table>
      <p className={`${label} mb-2 mt-5`}>Totals by work type</p>
      <table className="w-3/5 border-collapse text-[9.5pt]">
        <thead>
          <tr className="border-b-2 border-[#3d5a3e]"><th className={th}>Work type</th><th className={`${th} text-right`}>Hours</th></tr>
        </thead>
        <tbody>
          {categoryTotals(rows).map((row) => (
            <tr key={row.category} data-testid="category-total">
              <td className={`${td} font-bold`}>{row.category}</td>
              <td className={`${td} text-right font-mono`}>{printHours(row.hours)}</td>
            </tr>
          ))}
          <tr className="border-t-2 border-[#3d5a3e] bg-[#eaf0ea] font-bold">
            <td className={`px-1.5 py-1.5 text-[7.5pt] uppercase ${green}`}>Total</td>
            <td className={`px-1.5 py-1.5 text-right font-mono ${green}`}>{printHours(total)}</td>
          </tr>
        </tbody>
      </table>
      <Footer reference={reference} />
    </section>
  );
}

/**
 * Monthly timesheets for printing, laid out like the budget sheet's payroll PDFs.
 * Hours only: pay, the budget and sending come with the month approval.
 */
export function TimesheetPrint({ monthStart, entries, clocks = [], memberId, preparedOn }: {
  monthStart: string;
  entries: HoursEntry[];
  clocks?: ClockDay[];
  /** One person's timesheet, or null for the summary and everyone's. */
  memberId: string | null;
  preparedOn: string;
}) {
  const { from, to } = periodRange('month', monthStart);
  const inMonth = entries.filter((entry) => entry.date >= from && entry.date <= to);
  const month = periodLabel('month', from);
  const reference = payRef(from);
  const people = personSummaries(inMonth).filter((person) => person.total > 0 && (!memberId || person.memberId === memberId));
  const allRows = people.flatMap((person) => timesheetRows(inMonth, person.memberId));
  const total = allRows.reduce((sum, row) => sum + row.hours, 0);

  return (
    <div className="print-timesheets hidden bg-white font-sans text-[10pt] text-[#1a1a1a] print:block">
      {!memberId && (
        <section data-testid="timesheet-summary" className="timesheet-page">
          <Header title={`Hours Summary - ${month}`} reference={reference} />
          <p className="-mt-2 mb-3 text-[7.5pt] text-[#888]">Prepared: {longDate(preparedOn)}</p>
          <p className={`${label} mb-2`}>Hours by person</p>
          <table className="mb-3 w-full border-collapse text-[9.5pt]">
            <thead>
              <tr className="border-b-2 border-[#3d5a3e]">
                <th className={th}>Name</th><th className={`${th} text-right`}>Days</th><th className={`${th} text-right`}>Hours</th>
              </tr>
            </thead>
            <tbody>
              {people.map((person) => (
                <tr key={person.memberId} data-testid="summary-person">
                  <td className={`${td} font-bold`}>{person.memberName}</td>
                  <td className={`${td} text-right font-mono`}>{person.days}</td>
                  <td className={`${td} text-right font-mono`}>{printHours(person.total)}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-[#3d5a3e] bg-[#eaf0ea] font-bold">
                <td colSpan={2} className={`px-1.5 py-1.5 text-[7.5pt] uppercase ${green}`}>Total</td>
                <td className={`px-1.5 py-1.5 text-right font-mono ${green}`}>{printHours(total)}</td>
              </tr>
            </tbody>
          </table>
          <p className={`${label} mb-2 mt-4`}>Hours by work type - {month}</p>
          <table className="w-full border-collapse text-[9.5pt]">
            <thead>
              <tr className="border-b-2 border-[#3d5a3e]"><th className={th}>Work type</th><th className={`${th} text-right`}>Hours</th></tr>
            </thead>
            <tbody>
              {categoryTotals(allRows).map((row) => (
                <tr key={row.category}>
                  <td className={`${td} font-bold`}>{row.category}</td>
                  <td className={`${td} text-right font-mono`}>{printHours(row.hours)}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-[#3d5a3e] bg-[#eaf0ea] font-bold">
                <td className={`px-1.5 py-1.5 text-[7.5pt] uppercase ${green}`}>Total</td>
                <td className={`px-1.5 py-1.5 text-right font-mono ${green}`}>{printHours(total)}</td>
              </tr>
            </tbody>
          </table>
          <Footer reference={reference} />
        </section>
      )}
      {people.map((person) => (
        <PersonPage key={person.memberId} memberId={person.memberId} name={person.memberName} entries={inMonth} clocks={clocks} month={month} reference={reference} />
      ))}
    </div>
  );
}
