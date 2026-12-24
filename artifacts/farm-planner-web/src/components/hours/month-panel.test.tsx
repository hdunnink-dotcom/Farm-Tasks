import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const api = vi.hoisted(() => ({
  getMonthCheck: vi.fn(), getMonthCompare: vi.fn(), getMonthPay: vi.fn(), getMonthFile: vi.fn(), approveMonth: vi.fn(), reopenMonth: vi.fn(), sendMonth: vi.fn(), setLeave: vi.fn(), writeMonthToSheet: vi.fn(), writeMonthReview: vi.fn(),
}));
vi.mock('@workspace/api-client-react', () => ({
  ...api,
  getGetMonthCheckQueryKey: (month: string) => [`/api/hours/months/${month}`],
  getGetMonthCompareQueryKey: (month: string) => [`/api/hours/months/${month}/compare`],
  getGetMonthPayQueryKey: (month: string) => [`/api/hours/months/${month}/pay`],
}));
vi.mock('@/hooks/use-workers', () => ({ useWorkers: () => ({ data: [{ clerkId: 'kit', displayName: 'Kit', status: 'active' }, { clerkId: 'gone', displayName: 'Gone', status: 'revoked' }] }) }));

import { MonthPanel } from './month-panel';

const CHECK = {
  month: '2026-11', canApprove: true, approvedAt: null, approvedByName: '', sheetWrittenAt: null, sent: [], leftOutHours: 3, leave: [], writesToSheet: true, sheetLinked: true,
  flags: [
    { kind: 'missing', level: 'fix', memberId: 'kit', memberName: 'Kit', date: '2026-11-10', text: 'A work day with no hours.' },
    { kind: 'long', level: 'look', memberId: 'kit', memberName: 'Kit', date: '2026-11-11', text: 'A long day: 11 h.' },
  ],
};
const APPROVED = { ...CHECK, approvedAt: '2026-12-01T00:00:00.000Z', approvedByName: 'Ari', sheetWrittenAt: '2026-12-01T00:00:01.000Z' };
const person = { memberId: 'kit', name: 'Kit', hours: 40, days: 5, rate: 30, pay: 1200, contractor: false, email: 'kit@example.com', sheetHours: 38, invoice: null };
const PAY = {
  people: [person, { ...person, memberId: 'lou', name: 'Lou', hours: 10, sheetHours: 10, pay: 400, email: '', contractor: true, invoice: { status: 'differs', amount: 500, hours: 12.5, files: [] } }],
  totalPay: 1600, sheetOnly: [{ name: 'Olive', hours: 4 }], summaryTo: [{ name: 'Ari', email: 'ari@example.com' }], smartlyTo: [], smartly: [], warnings: ['Lou has no email.'], canSend: true,
};
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MonthPanel month="2026-11" /></QueryClientProvider>);
const click = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('button', { name }));

beforeEach(() => {
  Object.values(api).forEach((mock) => mock.mockReset());
  api.getMonthCheck.mockResolvedValue(CHECK);
  api.getMonthPay.mockResolvedValue(PAY);
  api.setLeave.mockResolvedValue({ days: [] });
});
afterEach(cleanup);

describe('MonthPanel', () => {
  it('asks first when there are things to fix, then approves', async () => {
    api.approveMonth.mockResolvedValue({ messages: ['November 2026 is in the budget sheet.'] });
    show();
    await click('Approve month');
    expect(screen.getByRole('group', { name: 'Are you sure' }).textContent).toContain('There is 1 thing to fix.');
    expect(api.approveMonth).not.toHaveBeenCalled();
    await click('Yes, approve');
    expect((await screen.findByRole('status')).textContent).toContain('in the budget sheet');
    expect(api.approveMonth).toHaveBeenCalledWith('2026-11');
    expect(screen.getByTestId('month-panel').textContent).toContain('3 h on Yurts stay out');
  });

  it('waits for the end of the month', async () => {
    api.getMonthCheck.mockResolvedValue({ ...CHECK, canApprove: false });
    show();
    expect((await screen.findByRole('button', { name: 'Approve month' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('fills the leave form from a missing day', async () => {
    show();
    await click(/^Leave for Kit/);
    await click('Add leave');
    await waitFor(() => expect(api.setLeave).toHaveBeenCalledWith({ memberId: 'kit', from: '2026-11-10', to: '2026-11-10', kind: 'annual', hours: 8 }));
    expect(screen.queryByRole('option', { name: 'Gone' })).toBeNull();
  });

  it('removes leave, and shows why it could not', async () => {
    api.getMonthCheck.mockResolvedValue({ ...CHECK, leave: ['10', '11'].map((day) => ({ memberId: 'kit', memberName: 'Kit', date: `2026-11-${day}`, kind: 'sick', hours: 8, addedByName: '' })) });
    api.setLeave.mockRejectedValue({ data: { error: 'It is approved.' } });
    show();
    expect((await screen.findByTestId('leave-list')).textContent).toContain('16 h');
    await click('Remove');
    expect((await screen.findByRole('alert')).textContent).toBe('It is approved.');
    expect(api.setLeave).toHaveBeenCalledWith({ memberId: 'kit', from: '2026-11-10', to: '2026-11-11', kind: '', hours: 0 });
  });

  it('reads the pay only when asked, and compares it with the sheet', async () => {
    show();
    await screen.findByRole('button', { name: 'Show pay and files' });
    expect(api.getMonthPay).not.toHaveBeenCalled();
    await click('Show pay and files');
    const row = await screen.findByTestId('pay-row-kit');
    expect(row.textContent).toContain('38');
    expect(row.textContent).toContain('$1,200.00');
    expect(screen.getByTestId('pay-row-lou').textContent).toContain('$500.00, 12.5 h, does not match');
    expect(screen.getByTestId('month-pay').textContent).toContain('Olive');
    expect(screen.queryByTestId('month-send')).toBeNull();
  });

  it('sends what is ticked, and leaves out what went or has no address', async () => {
    api.getMonthCheck.mockResolvedValue({ ...APPROVED, sent: [{ kind: 'summary', name: 'Ari', at: '2026-12-02T00:00:00.000Z' }] });
    api.sendMonth.mockResolvedValue({ sent: ["Kit's timesheet"], problems: [] });
    show();
    await click('Show pay and files');
    const list = await screen.findByTestId('month-send');
    const boxes = within(list).getAllByRole('checkbox') as HTMLInputElement[];
    expect(boxes.map((box) => [box.checked, box.disabled])).toEqual([[true, false], [false, true], [false, false]]);
    await click('Send 1 email');
    await waitFor(() => expect(api.sendMonth).toHaveBeenCalledWith('2026-11', { timesheets: ['kit'], summary: false, smartly: false, sentBefore: 1 }));
    expect((await screen.findByText("Sent: Kit's timesheet.")).textContent).toBeTruthy();
  });

  it('only compares while Jibble fills the sheet', async () => {
    api.getMonthCheck.mockResolvedValue({ ...APPROVED, writesToSheet: false });
    show();
    await click('Show pay and files');
    await screen.findByTestId('month-pay');
    expect(screen.queryByTestId('month-send')).toBeNull();
    expect(screen.queryByRole('button', { name: /Write to the sheet/ })).toBeNull();
  });

  it('puts Jibble beside the app, with the days that are apart', async () => {
    api.getMonthCheck.mockResolvedValue({ ...CHECK, writesToSheet: false });
    api.getMonthCompare.mockResolvedValue({ sheetRows: 9, people: [
      { name: 'Kit', appHours: 40, sheetHours: 44, days: [{ date: '2026-11-10', appHours: 4, sheetHours: 8, repeatedHours: 4 }] }, { name: 'Lou', appHours: 5, sheetHours: 5, days: [] },
    ] });
    show();
    await click('Compare with Jibble');
    expect((await screen.findByTestId('compare-Kit')).textContent).toBe('Kit40444 h more in Jibble');
    expect(screen.getByTestId('compare-Lou').textContent).toContain('Same');
    expect(screen.getByTestId('jibble-compare').textContent).toContain('App 4 h, Jibble 8 h, 4 h is in the sheet twice');
  });

  it('says when Jibble has not arrived yet, and leaves the comparison out once the app fills the sheet', async () => {
    api.getMonthCheck.mockResolvedValue({ ...CHECK, writesToSheet: false });
    api.getMonthCompare.mockResolvedValue({ sheetRows: 0, people: [] });
    show();
    await click('Compare with Jibble');
    await screen.findByText(/no hours for this month yet/);
    cleanup();
    api.getMonthCheck.mockResolvedValue(CHECK);
    show();
    await screen.findByRole('button', { name: 'Show pay and files' });
    expect(screen.queryByTestId('jibble-compare')).toBeNull();
  });
});
