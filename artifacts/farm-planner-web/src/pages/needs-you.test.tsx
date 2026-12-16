import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { TaskMove } from '@workspace/api-client-react';
import { NeedsYouView } from './needs-you';
import { testJob } from '@/components/plan/plan-test-data';

const move: TaskMove = {
  id: 'm1', taskId: 'a', taskTitle: 'Mulch young trees', movedById: 'otto', movedByName: 'Otto',
  fromDates: ['2026-12-15'], toDates: ['2026-12-17'], createdAt: '2026-12-14T20:00:00.000Z', seenAt: null, undoneAt: null,
};
const waiting = testJob('w', { task: 'Fix the gate', reviewStatus: 'pending', submittedByName: 'Eli' } as never);

function renderView(extra: Partial<Parameters<typeof NeedsYouView>[0]> = {}) {
  const props = { moves: [move], waiting: [waiting], onSeen: vi.fn(), onUndo: vi.fn().mockResolvedValue(undefined), onApprove: vi.fn(), onChange: vi.fn(), onReject: vi.fn(), ...extra };
  render(<NeedsYouView {...props} />);
  return props;
}

describe('NeedsYouView', () => {
  afterEach(cleanup);

  it('lists unseen moves with Seen and Undo', () => {
    const props = renderView();
    const row = screen.getByTestId('needs-move-m1');
    expect(row.textContent).toContain('Otto moved Mulch young trees from Tue 15 to Thu 17');
    fireEvent.click(within(row).getByRole('button', { name: 'Seen' }));
    expect(props.onSeen).toHaveBeenCalledWith(move);
    fireEvent.click(within(row).getByRole('button', { name: 'Undo' }));
    expect(props.onUndo).toHaveBeenCalledWith(move);
  });

  it('lists waiting jobs with Approve, Change and Reject', () => {
    const props = renderView();
    const row = screen.getByTestId('needs-waiting-w');
    expect(row.textContent).toContain('Fix the gate');
    expect(row.textContent).toContain('From Eli');
    fireEvent.click(within(row).getByRole('button', { name: 'Approve' }));
    fireEvent.click(within(row).getByRole('button', { name: 'Change' }));
    fireEvent.click(within(row).getByRole('button', { name: 'Reject' }));
    expect(props.onApprove).toHaveBeenCalledWith(waiting);
    expect(props.onChange).toHaveBeenCalledWith(waiting);
    expect(props.onReject).toHaveBeenCalledWith(waiting);
  });

  it('shows the server message when an undo is refused', async () => {
    renderView({ onUndo: vi.fn().mockRejectedValue({ status: 409, data: { error: 'This job changed after the move. Check it and move it by hand.' } }) });
    fireEvent.click(within(screen.getByTestId('needs-move-m1')).getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('This job changed after the move. Check it and move it by hand.'));
  });

  it('says when nothing needs Harnold', () => {
    renderView({ moves: [], waiting: [] });
    expect(screen.getByText('Nothing needs you right now.')).toBeTruthy();
  });
});
