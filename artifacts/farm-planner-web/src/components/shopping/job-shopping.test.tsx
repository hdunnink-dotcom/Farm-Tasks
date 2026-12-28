import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { testJob } from '@/components/plan/plan-test-data';

const api = vi.hoisted(() => ({ listShopping: vi.fn(), addShopping: vi.fn(), markShopping: vi.fn(), changeShopping: vi.fn() }));
vi.mock('@workspace/api-client-react', () => api);

import { JobShopping } from './job-shopping';
import { ShoppingDue } from './shopping-due';

const item = (id: string, over = {}) => ({ id, name: id, amount: '', shop: '', neededBy: '', by: '', note: '', status: 'needed', productId: '', unit: '', checkPortal: false, taskId: '', taskName: '', addedByName: 'Lou', mine: false, orderedAt: null, boughtAt: null, boughtByName: '', ...over });
const show = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);

beforeEach(() => localStorage.clear());
afterEach(cleanup);

it('shows what a job still needs, and adds to it from the job card', async () => {
  api.listShopping.mockResolvedValue({ items: [item('Nails', { taskId: 't1', amount: '2 boxes' }), item('Hose', { taskId: 't1', status: 'ordered' }), item('Tape', { taskId: 't1', status: 'bought', boughtAt: new Date().toISOString() }), item('Rope')], shops: [], canShop: false });
  api.addShopping.mockImplementation(async (input: { id: string }) => ({ id: input.id }));
  show(<JobShopping task={testJob('t1', { task: 'Fix the gate' })} scope="kit" />);
  await screen.findByText('Nails');
  const box = screen.getByTestId('job-shopping');
  expect(box.textContent).toContain('2 boxes');
  expect(box.textContent).toContain('Ordered');
  expect(box.textContent).not.toMatch(/Rope|Tape/);
  fireEvent.change(screen.getByLabelText('Something to buy for this job'), { target: { value: 'Hinges' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add to shopping' }));
  expect(await screen.findByText('Hinges')).toBeTruthy();
  await waitFor(() => expect(api.addShopping).toHaveBeenCalledWith(expect.objectContaining({ name: 'Hinges', taskId: 't1' })));
});

it('only reminds the people who shop, on what is due this week', async () => {
  api.listShopping.mockResolvedValue({ items: [item('Nails', { by: '2027-01-08' }), item('Rope')], shops: [], canShop: true });
  show(<ShoppingDue scope="kit" today="2027-01-05" />);
  const link = await screen.findByTestId('shopping-due');
  expect(link.getAttribute('href')).toBe('/stock');
  expect(link.textContent).toContain('Nails');
  expect(link.textContent).not.toContain('Rope');
  cleanup();
  api.listShopping.mockResolvedValue({ items: [item('Nails', { by: '2027-01-08' })], shops: [], canShop: false });
  show(<ShoppingDue scope="lou" today="2027-01-05" />);
  await waitFor(() => expect(api.listShopping).toHaveBeenCalledTimes(2));
  expect(screen.queryByTestId('shopping-due')).toBeNull();
});
