import { useState } from 'react';
import { CalendarDays, ExternalLink, Mail, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { currentCategory, MAIN_CATEGORIES } from '@workspace/planner-rules';
import {
  getGetTodaysDailyPlanQueryKey,
  getListAssistantApprovalRulesQueryKey,
  getListAssistantProposalsQueryKey,
  getListFarmTasksQueryKey,
  useApproveAssistantProposal,
  useApproveAssistantProposalTask,
  useRefreshDailyPlan,
  useRejectAssistantProposal,
  useRejectAssistantProposalTask,
  type AssistantProposal,
  type AssistantProposalTask,
} from '@workspace/api-client-react';
import { trackEvent } from '@/lib/analytics';
import { useSuggestions } from '@/hooks/use-moves';

function mutationError(error: unknown, fallback: string): string {
  const detail = (error as { data?: { error?: unknown } } | null)?.data?.error;
  return typeof detail === 'string' && detail.trim() ? detail : fallback;
}

/** What the assistant suggested and still waits for a yes or no. Shows nothing when nothing waits. */
export function Suggestions({ enabled }: { enabled: boolean }) {
  const client = useQueryClient();
  const proposals = useSuggestions(enabled);
  const [message, setMessage] = useState('');
  const refresh = () => Promise.all([
    getListAssistantProposalsQueryKey(), getListAssistantApprovalRulesQueryKey(), getListFarmTasksQueryKey(), getGetTodaysDailyPlanQueryKey(),
  ].map((queryKey) => client.invalidateQueries({ queryKey })));
  const refreshDailyPlan = useRefreshDailyPlan({ mutation: { onSuccess: () => client.invalidateQueries({ queryKey: getGetTodaysDailyPlanQueryKey() }) } });
  const approvePlan = useApproveAssistantProposal({ mutation: { onSuccess: () => { setMessage('The jobs are added.'); refreshDailyPlan.mutate(); void refresh(); }, onError: (error) => setMessage(mutationError(error, 'Those jobs could not be approved.')) } });
  const rejectPlan = useRejectAssistantProposal({ mutation: { onSuccess: () => { setMessage('Dismissed.'); void refresh(); }, onError: (error) => setMessage(mutationError(error, 'Could not dismiss that.')) } });
  const approveTask = useApproveAssistantProposalTask({ mutation: { onSuccess: () => { trackEvent('assistant_suggestion_reviewed', { outcome: 'approved' }); setMessage('The job is added.'); refreshDailyPlan.mutate(); void refresh(); }, onError: (error) => setMessage(mutationError(error, 'That job could not be approved.')) } });
  const rejectTask = useRejectAssistantProposalTask({ mutation: { onSuccess: () => { trackEvent('assistant_suggestion_reviewed', { outcome: 'rejected' }); setMessage('Dismissed.'); void refresh(); }, onError: (error) => setMessage(mutationError(error, 'Could not dismiss that.')) } });
  const waiting = proposals.data?.filter((proposal) => proposal.tasks.some((task) => task.status === 'pending')) ?? [];

  const approveFromNowOn = (proposal: AssistantProposal, task: AssistantProposalTask) => {
    const source = proposal.sources.find((item) => item.sourceId === task.sourceId && item.sourceType === task.sourceType);
    const ruleType = task.sourceType === 'calendar' ? (source?.recurringId ? 'calendar_series' : null) : 'gmail_sender_subject';
    if (!ruleType) { setMessage('One-off calendar events always require individual approval.'); return; }
    const scope = task.sourceType === 'calendar'
      ? 'future instances in this recurring calendar series'
      : 'future matching suggestions from the same email sender and subject';
    if (!window.confirm(`Approve this task and automatically approve high-confidence, matching suggestions from ${scope}? You can pause or revoke the rule below.`)) return;
    approveTask.mutate({ proposalId: proposal.id, taskId: task.id, data: { createRule: true, ruleType, ruleName: `Auto-approve: ${task.title}` } });
  };
  const [editingTask, setEditingTask] = useState<{ proposalId: number; task: AssistantProposalTask } | null>(null);

  const handleEditAndApproveSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingTask) return;
    const form = new FormData(e.currentTarget);
    const title = form.get('title') as string;
    const groupName = form.get('groupName') as string;
    const dueDate = form.get('dueDate') as string;
    const notes = form.get('notes') as string;

    if (!title.trim() || !groupName.trim()) return;
    const parsedDueDate = dueDate.trim() ? new Date(`${dueDate.trim()}T00:00:00.000Z`) : null;
    if (parsedDueDate && Number.isNaN(parsedDueDate.getTime())) { setMessage('Use a valid YYYY-MM-DD due date.'); return; }

    approveTask.mutate({ proposalId: editingTask.proposalId, taskId: editingTask.task.id, data: { title: title.trim(), groupName: groupName.trim() as AssistantProposalTask['groupName'], dueDate: dueDate.trim() || null, notes } });
    setEditingTask(null);
  };

  if (!waiting.length && !message) return null;
  return (
    <section className="mb-6 space-y-3" data-testid="panel-assistant-suggestions">
      <h2 className="detail-label">Suggested by the assistant</h2>
      {message && <p role="status" className="text-sm">{message}</p>}
          {waiting.map((proposal) => <article key={proposal.id} className="overflow-hidden rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))]" data-testid={`assistant-proposal-${proposal.id}`}>
             <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[hsl(var(--border))] bg-[hsl(76_35%_92%/.35)] px-5 py-5"><div><p className="font-mono text-[10px] uppercase tracking-[.14em] text-[hsl(var(--primary))]">{proposal.status}</p><h3 className="mt-2 font-serif text-2xl">{proposal.title}</h3><p className="mt-2 max-w-xl text-xs leading-5 text-[hsl(var(--muted-foreground))]">{proposal.summary}</p></div>{proposal.status === 'pending' && <div className="flex gap-2"><button type="button" onClick={() => rejectPlan.mutate({ proposalId: proposal.id })} disabled={approvePlan.isPending || rejectPlan.isPending} className="rounded-xl border border-[hsl(var(--border))] px-3 py-2 text-xs font-semibold disabled:opacity-50">Dismiss plan</button><button type="button" onClick={() => approvePlan.mutate({ proposalId: proposal.id })} disabled={approvePlan.isPending || rejectPlan.isPending || proposal.tasks.some((task) => task.status === 'pending' && Boolean(task.proposedCategory))} className="rounded-xl bg-[hsl(var(--primary))] px-3 py-2 text-xs font-semibold text-[hsl(var(--primary-foreground))] disabled:opacity-50">{proposal.tasks.some((task) => task.status === 'pending' && Boolean(task.proposedCategory)) ? 'Resolve categories first' : approvePlan.isPending ? 'Adding…' : 'Approve plan'}</button></div>}</div>
            <div className="divide-y divide-[hsl(var(--border))]">{proposal.tasks.filter((task) => task.status === 'pending').map((task) => {
               const source = proposal.sources.find((item) => item.sourceId === task.sourceId && item.sourceType === task.sourceType);
               return <div key={task.id} className="p-5"><div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h4 className="text-sm font-semibold">{task.title}</h4><span className={`rounded-full px-2 py-0.5 font-mono text-[9px] uppercase ${task.urgency === 'Urgent' || task.urgency === 'High' ? 'bg-[hsl(0_72%_92%)] text-[hsl(0_55%_37%)]' : 'bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]'}`}>{task.urgency}</span><span className="rounded-full bg-[hsl(42_74%_64%/.15)] px-2 py-0.5 font-mono text-[9px] uppercase">{task.confidence}% confidence</span></div><p className="mt-2 text-xs leading-5 text-[hsl(var(--muted-foreground))]">{task.rationale}</p>{task.proposedCategory && <p className="mt-2 rounded-lg bg-[hsl(42_74%_64%/.12)] px-3 py-2 text-[11px] leading-5 text-[hsl(26_55%_31%)]">Claude suggested <strong>{task.proposedCategory}</strong> as a new category. Choose the closest approved category in Edit & approve; repeat approval is unavailable for category changes.</p>}{task.assumptions.length > 0 && <p className="mt-2 rounded-lg bg-[hsl(42_74%_64%/.12)] px-3 py-2 text-[11px] leading-5 text-[hsl(26_55%_31%)]">Assumption: {task.assumptions.join(' · ')}</p>}<div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-[hsl(var(--muted-foreground))]"><span>{task.dueDate ? `Due ${new Date(task.dueDate).toLocaleDateString()}` : 'No inferred due date'}</span><span>{task.groupName}</span>{source && <span className="inline-flex items-center gap-1 rounded-md bg-[hsl(var(--muted)/.6)] px-2 py-1">{task.sourceType === 'gmail' ? <Mail size={12} /> : <CalendarDays size={12} />}{source.originLabel}</span>}{task.sourceLink && <a href={task.sourceLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-[hsl(var(--primary))]">{task.sourceType === 'gmail' ? <Mail size={12} /> : <CalendarDays size={12} />}Open source <ExternalLink size={11} /></a>}</div></div>
                  <div className="flex shrink-0 flex-wrap gap-2"><button type="button" onClick={() => rejectTask.mutate({ proposalId: proposal.id, taskId: task.id })} disabled={approveTask.isPending || rejectTask.isPending} className="rounded-xl border border-[hsl(var(--border))] p-2 text-[hsl(var(--muted-foreground))] disabled:opacity-50" aria-label={`Dismiss ${task.title}`}><X size={15} /></button>{!task.proposedCategory && <button type="button" onClick={() => approveTask.mutate({ proposalId: proposal.id, taskId: task.id })} disabled={approveTask.isPending || rejectTask.isPending} className="rounded-xl border border-[hsl(var(--primary))] px-3 py-2 text-xs font-semibold text-[hsl(var(--primary))] disabled:opacity-50">{approveTask.isPending ? 'Adding…' : 'Approve'}</button>}<button type="button" onClick={() => setEditingTask({ proposalId: proposal.id, task })} disabled={approveTask.isPending} className="rounded-xl border border-[hsl(var(--border))] px-3 py-2 text-xs font-semibold disabled:opacity-50">{task.proposedCategory ? 'Choose category' : 'Edit & approve'}</button>{!task.proposedCategory && (task.sourceType === 'gmail' || (task.sourceType === 'calendar' && proposal.sources.some((source) => source.sourceType === 'calendar' && source.sourceId === task.sourceId && source.recurringId))) && <button type="button" onClick={() => approveFromNowOn(proposal, task)} disabled={approveTask.isPending} className="rounded-xl bg-[hsl(42_74%_64%)] px-3 py-2 text-xs font-semibold text-[hsl(26_55%_20%)] disabled:opacity-50">Approve from now on</button>}</div></div></div>;
            })}</div>
          </article>)}
      {editingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4" onClick={() => setEditingTask(null)}>
          <div role="dialog" aria-modal="true" aria-label="Edit and approve" className="w-full max-w-md rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-6 shadow-xl" onClick={e => e.stopPropagation()}>
            <h3 className="font-serif text-2xl text-[hsl(var(--foreground))]">Edit and approve</h3>
            {editingTask.task.proposedCategory && <p className="mt-2 text-xs leading-5 text-[hsl(var(--muted-foreground))]">Claude suggested “{editingTask.task.proposedCategory}”. Select the closest approved category below.</p>}
            <form onSubmit={handleEditAndApproveSubmit} className="mt-5 space-y-4">
              <label className="block text-xs font-semibold">Title<input name="title" defaultValue={editingTask.task.title} required className="field-input mt-1.5 w-full" /></label>
              <label className="block text-xs font-semibold">Main category
                <select name="groupName" defaultValue={currentCategory(editingTask.task.groupName)} required className="field-input mt-1.5 w-full">
                  {MAIN_CATEGORIES.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              <label className="block text-xs font-semibold">Due Date (YYYY-MM-DD)<input name="dueDate" defaultValue={editingTask.task.dueDate ? editingTask.task.dueDate.slice(0,10) : ''} className="field-input mt-1.5 w-full" placeholder="e.g. 2024-11-20" /></label>
              <label className="block text-xs font-semibold">Notes<textarea name="notes" defaultValue={editingTask.task.notes} className="field-input mt-1.5 w-full resize-y" rows={3} /></label>
              <div className="flex justify-end gap-3 mt-6">
                <button type="button" onClick={() => setEditingTask(null)} className="rounded-xl px-4 py-2.5 text-xs font-semibold text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]">Cancel</button>
                <button type="submit" className="rounded-xl bg-[hsl(var(--primary))] px-4 py-2.5 text-xs font-semibold text-[hsl(var(--primary-foreground))]">Approve</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
