import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mock = vi.hoisted(() => ({ state: vi.fn(), on: vi.fn(), off: vi.fn(), get: vi.fn(), save: vi.fn(), remove: vi.fn(), settings: vi.fn(), update: vi.fn() }));
vi.mock('@/lib/phone-push', () => ({ phoneState: mock.state, turnOn: mock.on, turnOff: mock.off }));
vi.mock('@workspace/api-client-react', async (original) => ({
  ...(await original<typeof import('@workspace/api-client-react')>()),
  getReminders: mock.get, saveReminderDevice: mock.save, removeReminderDevice: mock.remove, getFarmSettings: mock.settings, updateFarmSettings: mock.update,
}));

import { RemindersAsk, RemindersPanel } from './reminders';

const device = { endpoint: 'https://fcm.googleapis.com/x', p256dh: 'p', auth: 'a' };
const kit = { clerkId: 'kit', role: 'worker', isManager: false, isHarnold: false };
const settings = { groups: ['Orchards'], locations: [], defaultGroup: 'Orchards', defaultUrgency: 'Medium', defaultLocation: '', workTypes: {}, morningReminderAt: '07:00' };
const show = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);

beforeEach(() => {
  localStorage.clear();
  for (const one of Object.values(mock)) one.mockReset();
  mock.state.mockResolvedValue('off');
  mock.get.mockResolvedValue({ publicKey: 'key', people: [] });
  mock.on.mockResolvedValue(device);
  mock.save.mockResolvedValue({ sent: true });
  mock.settings.mockResolvedValue(settings);
});
afterEach(cleanup);

it('asks on Today, turns on with one tap and sends a first message', async () => {
  show(<RemindersAsk me={kit} />);
  const turn = await screen.findByRole('button', { name: 'Turn on reminders' });
  mock.state.mockResolvedValue('on');
  fireEvent.click(turn);
  await screen.findByText(/first message on this phone now/);
  expect(mock.on).toHaveBeenCalledWith('key');
  expect(mock.save).toHaveBeenCalledWith({ ...device, first: true });
});

it('does not ask again after Not now, in the practice copy, or when looking as someone', async () => {
  show(<RemindersAsk me={kit} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
  cleanup();
  show(<RemindersAsk me={kit} />);
  localStorage.clear();
  mock.get.mockResolvedValue({ publicKey: '', people: [] });
  show(<RemindersAsk me={kit} />);
  mock.get.mockResolvedValue({ publicKey: 'key', people: [] });
  show(<RemindersAsk me={{ ...kit, viewing: true }} />);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.queryByTestId('reminders-ask')).toBeNull();
});

it('lets a manager set the time and see who has them on', async () => {
  mock.state.mockResolvedValue('none');
  mock.get.mockResolvedValue({ publicKey: 'key', people: [{ memberId: 'kit', name: 'Kit', devices: 1 }, { memberId: 'lou', name: 'Lou', devices: 0 }] });
  mock.update.mockImplementation(async (input: object) => ({ ...settings, ...input }));
  show(<RemindersPanel me={{ ...kit, clerkId: 'sam', isManager: true }} />);
  const time = await screen.findByLabelText('Morning message for everyone') as HTMLSelectElement;
  expect(screen.getByTestId('reminders-panel').textContent).toMatch(/Kit: on, 1 device.*Lou: not on yet/);
  fireEvent.change(time, { target: { value: '06:30' } });
  await waitFor(() => expect(time.value).toBe('06:30'));
  expect(mock.update).toHaveBeenCalledWith({ morningReminderAt: '06:30' });
});

it('turns off on this phone', async () => {
  mock.state.mockResolvedValue('on');
  mock.off.mockResolvedValue(device.endpoint);
  show(<RemindersPanel me={kit} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Turn off for this phone' }));
  await screen.findByText('Off on this phone.');
  expect(mock.remove).toHaveBeenCalledWith({ endpoint: device.endpoint });
});
