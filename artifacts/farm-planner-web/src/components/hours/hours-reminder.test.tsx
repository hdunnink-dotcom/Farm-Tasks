import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const state = vi.hoisted(() => ({ listHours: vi.fn(), hour: 16 }));
vi.mock('@workspace/api-client-react', () => ({ getListHoursQueryKey: (params: unknown) => ['/api/hours', params], listHours: state.listHours }));
vi.mock('@workspace/planner-rules', async (original) => ({ ...(await original<typeof import('@workspace/planner-rules')>()), aucklandHour: () => state.hour }));

import { HoursReminder } from './hours-reminder';

const TUESDAY = '2026-12-15';
const me = { clerkId: 'kit', role: 'worker', isManager: false, isHarnold: false, workDays: [2, 3, 4] };
const show = (today = TUESDAY) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><HoursReminder me={me} today={today} tasks={[]} /></QueryClientProvider>);

beforeEach(() => {
  state.hour = 16;
  state.listHours.mockReset().mockResolvedValue({ entries: [{ memberId: 'kit', date: TUESDAY, hours: 6 }], days: [] });
});
afterEach(cleanup);

it('asks at the end of a work day, with the hours so far', async () => {
  show();
  await waitFor(() => expect(screen.getByTestId('link-check-hours').textContent).toBe('Check and submit your hours for today.6 h'));
});

it('stays away once submitted', async () => {
  state.listHours.mockResolvedValue({ entries: [{ memberId: 'kit', date: TUESDAY, hours: 6 }], days: [{ memberId: 'kit', date: TUESDAY, hours: 6 }] });
  show();
  await waitFor(() => expect(state.listHours).toHaveBeenCalled());
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.queryByTestId('link-check-hours')).toBeNull();
});

it('does not ask earlier in the day or on a day off', () => {
  state.hour = 11;
  show();
  state.hour = 16;
  show('2026-12-18');
  expect(state.listHours).not.toHaveBeenCalled();
});
