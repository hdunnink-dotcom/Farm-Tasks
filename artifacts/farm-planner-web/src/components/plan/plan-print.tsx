import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { FarmTask } from '@workspace/api-client-react';
import { monthPrintGroups, printPeriodLabel, weekPrintGroups } from '@/lib/task-print';
import { RoutePrintSheet } from '@/components/route-print-sheet';

/** The open work on screen, on paper. Prints itself once and then closes. */
export function PlanPrint({ tasks, period, date, late, who, onDone }: {
  tasks: FarmTask[];
  period: 'week' | 'month';
  /** Any day in the week or month to print. */
  date: string;
  /** Put late work at the top; only for this week, so next week's sheet stays about next week. */
  late: boolean;
  /** The person whose plan this is, or '' for everyone. */
  who: string;
  onDone: () => void;
}) {
  useEffect(() => {
    window.addEventListener('afterprint', onDone);
    window.print();
    return () => window.removeEventListener('afterprint', onDone);
    // Once per press of the button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const selected = new Date(`${date}T12:00:00`);
  const open = tasks.filter((task) => task.reviewStatus !== 'rejected');
  const groups = (period === 'week' ? weekPrintGroups(open, selected) : monthPrintGroups(open, selected))
    .filter((group) => late || group.key !== 'overdue');
  return createPortal(
    <RoutePrintSheet
      eyebrow={`Farm plan · ${period === 'week' ? 'Week' : 'Month'}${who ? ` · ${who}` : ''}`}
      title={printPeriodLabel(period, selected)}
      groups={groups}
      printedFor={who}
      overviewTitle={period === 'week' ? undefined : 'Still to do'}
      instructions={period === 'week'}
      emptyMessage={`No open work is planned for this ${period}.`}
    />,
    document.body,
  );
}
