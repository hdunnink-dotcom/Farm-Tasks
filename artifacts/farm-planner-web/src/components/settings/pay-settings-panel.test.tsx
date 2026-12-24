import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const api = vi.hoisted(() => ({ getPaySettings: vi.fn(), updatePaySettings: vi.fn() }));
vi.mock('@workspace/api-client-react', () => ({ ...api, getGetPaySettingsQueryKey: () => ['/api/pay-settings'] }));

import { PaySettingsPanel } from './pay-settings-panel';

const SAVED = { budgetSheetId: 'sheet-1', writesToSheet: false, employeeCodes: { kit: 'K1' }, departments: { '': '2e' } };
beforeEach(() => {
  api.getPaySettings.mockReset().mockResolvedValue(SAVED);
  api.updatePaySettings.mockReset().mockResolvedValue({ ...SAVED, writesToSheet: true });
  render(<QueryClientProvider client={new QueryClient()}><PaySettingsPanel people={[{ clerkId: 'kit', displayName: 'Kit' }]} categories={['Orchards', 'Yurts']} /></QueryClientProvider>);
});
afterEach(cleanup);

it('saves the switch and the codes', async () => {
  const code = await screen.findByLabelText('Smartly code for Kit') as HTMLInputElement;
  expect(code.value).toBe('K1');
  expect(screen.queryByLabelText('Smartly department for Yurts')).toBeNull();
  fireEvent.change(screen.getByLabelText('Smartly department for Orchards'), { target: { value: '2a' } });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(api.updatePaySettings).toHaveBeenCalledWith({ budgetSheet: 'sheet-1', writesToSheet: true, employeeCodes: { kit: 'K1' }, departments: { '': '2e', Orchards: '2a' } }));
  expect((await screen.findByRole('status')).textContent).toBe('Saved.');
});

it('shows why it was refused', async () => {
  api.updatePaySettings.mockRejectedValue({ data: { error: 'Not a link.' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Not a link.'));
});
