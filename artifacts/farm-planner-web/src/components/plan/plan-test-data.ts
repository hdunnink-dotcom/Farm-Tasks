import type { FarmTask } from '@workspace/api-client-react';

/** A made-up job for planner tests. */
export function testJob(id: string, extra: Partial<FarmTask> = {}): FarmTask {
  return {
    id, group: 'Orchards', task: `Job ${id}`, done: false, urgency: 'Medium', month: '', location: '', notes: '', link: '',
    subtasks: [], attachments: [], source: 'Manual', calendarEventId: '', calendarRecurringEventId: '', calendarStart: '',
    scheduledDates: [], calendarUpdated: '', updatedAt: '2026-12-16T00:00:00.000Z', assigneeId: 'otto', assigneeName: 'Otto',
    assigneeIds: ['otto'], assigneeNames: ['Otto'], reviewStatus: 'approved', estimatedHours: null, doBy: '', ...extra,
  } as FarmTask;
}
