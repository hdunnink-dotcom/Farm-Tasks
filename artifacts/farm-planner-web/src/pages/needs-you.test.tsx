import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { TaskMove } from '@workspace/api-client-react';
import { NeedsYouView } from './needs-you';
import { testJob } from '@/components/plan/plan-test-data';
import { testRecord } from '@/components/spray/spray-test-data';

const move: TaskMove = {
  id: 'm1', taskId: 'a', taskTitle: 'Mulch young trees', movedById: 'kit', movedByName: 'Kit',
  fromDates: ['2026-12-15'], toDates: ['2026-12-17'], kind: 'move', note: '', workedDay: '', createdAt: '2026-12-14T20:00:00.000Z', seenAt: null, undoneAt: null,
};
const waiting = testJob('w', { task: 'Fix the gate', reviewStatus: 'pending', submittedByName: 'Lou' } as never);
const skipped = testJob('s', { task: 'Spray the pears', done: true, skippedReason: 'Rain all week, sprayed last Friday', skippedByName: 'Kit' } as never);

function renderView(extra: Partial<Parameters<typeof NeedsYouView>[0]> = {}) {
  const props = { moves: [move], waiting: [waiting], skipped: [skipped], onPutBack: vi.fn(), onSkipOk: vi.fn(), onSeen: vi.fn(), onUndo: vi.fn().mockResolvedValue(undefined), onApprove: vi.fn(), onChange: vi.fn(), onReject: vi.fn(), ...extra };
  render(<NeedsYouView {...props} />);
  return props;
}

describe('NeedsYouView', () => {
  it('shows a new crew note until it is seen', () => {
    const onNoteSeen = vi.fn();
    const note = { id: 'n1', taskId: 't', taskTitle: 'Mow', memberId: 'kit', memberName: 'Kit', text: 'Gate is broken', createdAt: '2026-12-24T01:00:00Z' };
    renderView({ moves: [], waiting: [], notes: [note], onNoteSeen });
    expect(screen.getByTestId('needs-note-n1').textContent).toMatch(/Mow.*Gate is broken.*Kit/);
    fireEvent.click(within(screen.getByTestId('needs-note-n1')).getByRole('button', { name: 'Seen' }));
    expect(onNoteSeen).toHaveBeenCalledWith(note);
  });

  afterEach(cleanup);

  it('shows what others ticked and set on the map, until it is seen', () => {
    const onNewsSeen = vi.fn();
    const base = { day: '', note: '', byName: 'Kit', at: '2026-12-28T01:00:00Z' };
    const news = [
      { ...base, id: 'm1', what: 'released' as const, name: 'Fern bank', day: '2026-12-20', note: 'Top half thin' },
      { ...base, id: 'm2', what: 'planted' as const, name: 'Hill top', day: '2026-12-21' },
      { ...base, id: 'm3', what: 'needsWeedwack' as const, name: 'Fern bank', day: '2026-12-22' }, { ...base, id: 'm4', what: 'good' as const, name: 'Hill top', day: '2026-12-22' },
      { ...base, id: 't1', what: 'set' as const, name: '4' }, { ...base, id: 't2', what: 'gone' as const, name: '5' },
    ];
    renderView({ moves: [], waiting: [], skipped: [], news, onNewsSeen });
    expect(screen.getByTestId('needs-news-m1').textContent).toContain('Kit ticked off Fern bank as released on 20 Dec 2026');
    expect(screen.getByTestId('needs-news-m1').textContent).toContain('Top half thin');
    expect(screen.getByTestId('needs-news-m2').textContent).toContain('Kit ticked off Hill top as planted on 21 Dec 2026');
    expect(screen.getByTestId('needs-news-t1').textContent).toContain('Kit put trap 4 on the map');
    expect(screen.getByTestId('needs-news-t2').textContent).toContain('Kit took away trap 5');
    const links = screen.getAllByRole('link', { name: 'See the map' }).map((link) => link.getAttribute('href'));
    expect(screen.getByTestId('needs-news-m3').textContent).toContain('Kit checked Fern bank on 22 Dec 2026: needs weedwack');
    expect(screen.getByTestId('needs-news-m4').textContent).toContain('Kit checked Hill top on 22 Dec 2026: all good');
    expect(links).toEqual(['/map?show=release', '/map?show=planting', '/map?show=check', '/map?show=check', '/map?show=traps', '/map?show=traps']);
    fireEvent.click(within(screen.getByTestId('needs-news-t1')).getByRole('button', { name: 'Seen' }));
    expect(onNewsSeen).toHaveBeenCalledWith(news[4]);
  });

  it('lists unseen moves with Seen and Undo', () => {
    const props = renderView();
    const row = screen.getByTestId('needs-move-m1');
    expect(row.textContent).toContain('Kit moved Mulch young trees from Tue 15 to Thu 17');
    fireEvent.click(within(row).getByRole('button', { name: 'Seen' }));
    expect(props.onSeen).toHaveBeenCalledWith(move);
    fireEvent.click(within(row).getByRole('button', { name: 'Undo' }));
    expect(props.onUndo).toHaveBeenCalledWith(move);
  });

  it('shows a partly done carry on with what is left, Seen and Undo', () => {
    const partly: TaskMove = { ...move, id: 'm2', kind: 'partly', fromDates: ['2026-12-16'], toDates: ['2026-12-22'], workedDay: '2026-12-16', note: 'East side still to do' };
    const props = renderView({ moves: [partly] });
    const row = screen.getByTestId('needs-move-m2');
    expect(row.textContent).toContain('Kit: partly done Mulch young trees on Wed 16. Carries on Tue 22.');
    expect(row.textContent).toContain("What's left: East side still to do");
    fireEvent.click(within(row).getByRole('button', { name: 'Undo' }));
    expect(props.onUndo).toHaveBeenCalledWith(partly);
  });

  it('says a second partly done carries on the day already planned', () => {
    const partly: TaskMove = { ...move, id: 'm4', kind: 'partly', fromDates: ['2026-12-22'], toDates: ['2026-12-22'], workedDay: '2026-12-17', note: '' };
    renderView({ moves: [partly] });
    const row = screen.getByTestId('needs-move-m4');
    expect(row.textContent).toContain('Kit: partly done Mulch young trees on Thu 17. Carries on Tue 22.');
    expect(within(row).queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('says a partly done job left for Harnold needs another day, with Seen only', () => {
    const partly: TaskMove = { ...move, id: 'm3', kind: 'partly', fromDates: ['2026-12-16'], toDates: ['2026-12-16'], workedDay: '2026-12-16', note: '' };
    renderView({ moves: [partly] });
    const row = screen.getByTestId('needs-move-m3');
    expect(row.textContent).toContain('Kit: partly done Mulch young trees on Wed 16. Needs another day.');
    expect(row.textContent).not.toContain("What's left");
    expect(within(row).queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(within(row).getByRole('button', { name: 'Seen' })).toBeTruthy();
  });

  it('lists waiting jobs with Approve, Change and Reject', () => {
    const props = renderView();
    const row = screen.getByTestId('needs-waiting-w');
    expect(row.textContent).toContain('Fix the gate');
    expect(row.textContent).toContain('From Lou');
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
    renderView({ moves: [], waiting: [], skipped: [] });
    expect(screen.getByText('Nothing needs you right now.')).toBeTruthy();
  });

  it('lists skipped jobs with who, why, Put back and OK', () => {
    const props = renderView();
    const row = screen.getByTestId('needs-skipped-s');
    expect(row.textContent).toContain('Spray the pears');
    expect(row.textContent).toContain('Skipped by Kit: Rain all week, sprayed last Friday');
    fireEvent.click(within(row).getByRole('button', { name: 'Put back' }));
    fireEvent.click(within(row).getByRole('button', { name: 'OK' }));
    expect(props.onPutBack).toHaveBeenCalledWith(skipped);
    expect(props.onSkipOk).toHaveBeenCalledWith(skipped);
  });

  it('shows skipped jobs even when nothing else waits', () => {
    renderView({ moves: [], waiting: [] });
    expect(screen.getByTestId('needs-skipped-s')).toBeTruthy();
  });

  it('lists BioGro records to check, even when nothing else waits', async () => {
    const record = testRecord();
    const onSendRecord = vi.fn(async () => undefined);
    const onNotApplied = vi.fn(async () => undefined);
    renderView({ moves: [], waiting: [], skipped: [], records: [record], blocksInfo: [], onSendRecord, onNotApplied });
    expect(screen.getByText('BioGro records to check')).toBeTruthy();
    const card = screen.getByTestId('biogro-check-r1');
    fireEvent.click(within(card).getByRole('button', { name: 'Not applied' }));
    await waitFor(() => expect(onNotApplied).toHaveBeenCalledWith(record));
    fireEvent.change(within(card).getByLabelText('Crop on Bottom rows'), { target: { value: 'Pears' } });
    fireEvent.change(within(card).getByLabelText('Target'), { target: { value: 'Black spot' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Send to BioGro diary' }));
    await waitFor(() => expect(onSendRecord).toHaveBeenCalledWith(record, expect.objectContaining({ target: 'Black spot' })));
  });

  it('lists products to order with Ordered, Not needed and a link to stock', () => {
    const flag = { id: 'f1', productId: 'p3', productName: 'Copper powder', status: 'needed' as const, note: 'Last bag', raisedByName: 'Kit', source: 'crew' as const, createdAt: '2026-12-16T21:00:00.000Z', orderedAt: null };
    const onOrdered = vi.fn();
    const onNotNeeded = vi.fn();
    renderView({ moves: [], waiting: [], skipped: [], toOrder: [flag], onOrdered, onNotNeeded });
    const row = screen.getByTestId('needs-order-f1');
    expect(row.textContent).toContain('Copper powder');
    expect(row.textContent).toContain('Kit');
    expect(row.textContent).toContain('Last bag');
    fireEvent.click(within(row).getByRole('button', { name: 'Ordered' }));
    expect(onOrdered).toHaveBeenCalledWith(flag);
    fireEvent.click(within(row).getByRole('button', { name: 'Not needed' }));
    expect(onNotNeeded).toHaveBeenCalledWith(flag);
    expect(screen.getByRole('link', { name: 'Open stock' }).getAttribute('href')).toBe('/stock');
  });
});

it('shows where a waiting job is and what was written with it', () => {
  renderView({ moves: [], skipped: [], waiting: [testJob('w2', { task: 'Fix the gate', group: 'Property & Grounds', location: 'North side', notes: 'Hinge is gone', reviewStatus: 'pending', submittedByName: 'Lou' } as never)] });
  const row = screen.getByTestId('needs-waiting-w2');
  for (const text of ['From Lou', 'Property & Grounds', 'North side', 'Hinge is gone']) expect(row.textContent).toContain(text);
});

it('does not say nothing needs you while a suggestion waits', () => {
  renderView({ moves: [], skipped: [], waiting: [], quiet: true });
  expect(screen.queryByText('Nothing needs you right now.')).toBeNull();
});
