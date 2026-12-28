import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const state = vi.hoisted(() => ({ proposals: [] as unknown[], calls: [] as unknown[][] }));
vi.mock('@workspace/api-client-react', () => {
  const act = (name: string) => () => ({ isPending: false, mutate: (input: unknown) => state.calls.push([name, input]) });
  return {
    listAssistantProposals: async () => state.proposals,
    getListAssistantProposalsQueryKey: () => ['/api/assistant/proposals'],
    getListAssistantApprovalRulesQueryKey: () => ['rules'], getListFarmTasksQueryKey: () => ['/api/tasks'], getGetTodaysDailyPlanQueryKey: () => ['plan'],
    useApproveAssistantProposal: act('approve all'), useRejectAssistantProposal: act('dismiss all'),
    useApproveAssistantProposalTask: act('approve'), useRejectAssistantProposalTask: act('dismiss'), useRefreshDailyPlan: act('refresh plan'),
  };
});
import { Suggestions } from './suggestions';

const task = (id: number, extra = {}) => ({ id, title: `Job ${id}`, rationale: 'Because', groupName: 'Orchards', urgency: 'High', confidence: 90, status: 'pending', assumptions: [], notes: '', dueDate: null, proposedCategory: null, sourceId: 's', sourceType: 'gmail', sourceLink: '', ...extra });
const show = () => render(<QueryClientProvider client={new QueryClient()}><Suggestions enabled /></QueryClientProvider>);
beforeEach(() => { state.calls = []; });
afterEach(cleanup);

it('lists only suggestions still waiting, and approves or dismisses one', async () => {
  state.proposals = [
    { id: 1, title: 'Prep for a visit', summary: 'Two jobs', status: 'pending', sources: [], tasks: [task(11), task(12, { status: 'approved' })] },
    { id: 2, title: 'All dealt with', summary: '', status: 'approved', sources: [], tasks: [task(21, { status: 'approved' })] },
  ];
  show();
  const card = await screen.findByTestId('assistant-proposal-1');
  expect(screen.queryByText('All dealt with')).toBeNull();
  expect(within(card).queryByText('Job 12')).toBeNull();
  fireEvent.click(within(card).getByRole('button', { name: 'Approve' }));
  fireEvent.click(within(card).getByRole('button', { name: 'Dismiss Job 11' }));
  expect(state.calls).toEqual([['approve', { proposalId: 1, taskId: 11 }], ['dismiss', { proposalId: 1, taskId: 11 }]]);
});

it('asks for a category first when the suggested one is not on the list', async () => {
  state.proposals = [{ id: 1, title: 'New work', summary: '', status: 'pending', sources: [], tasks: [task(11, { proposedCategory: 'Bees' })] }];
  show();
  const card = await screen.findByTestId('assistant-proposal-1');
  expect(within(card).queryByRole('button', { name: 'Approve' })).toBeNull();
  fireEvent.click(within(card).getByRole('button', { name: 'Choose category' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Approve' }));
  expect(state.calls[0]).toEqual(['approve', { proposalId: 1, taskId: 11, data: expect.objectContaining({ title: 'Job 11', groupName: 'Orchards' }) }]);
});

it('shows nothing at all when nothing waits', async () => {
  state.proposals = [];
  const { container } = show();
  await new Promise((done) => setTimeout(done, 20));
  expect(container.textContent).toBe('');
});
