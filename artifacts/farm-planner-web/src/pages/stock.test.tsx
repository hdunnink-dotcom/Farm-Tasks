import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  me: { role: 'worker', isManager: false } as { role: string; isManager: boolean } | undefined,
  invalidate: vi.fn(async () => undefined),
  flagLow: vi.fn(async (_id: string, _body: unknown) => ({})),
  setStock: vi.fn(async (_id: string, _body: unknown) => ({})),
  add: vi.fn(),
}));

vi.mock('@clerk/react', () => ({ useAuth: () => ({ isLoaded: true, isSignedIn: true }) }));
vi.mock('@/hooks/use-me', () => ({ useMe: () => ({ data: state.me }) }));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: state.invalidate }) }));
vi.mock('@workspace/api-client-react', () => ({
  flagStockLow: state.flagLow, setStock: state.setStock,
}));
vi.mock('@/hooks/use-stock', () => ({
  STOCK_QUERY_KEY: ['/api/stock'],
  useStock: (enabled: boolean) => ({
    data: enabled ? {
      items: [{ productId: 'p1', name: 'Sea tonic', unit: 'L', onHand: 12, lowAt: 5, low: false }],
      flags: [{ id: 'f1', productId: 'p9', productName: 'Fish brew', status: 'needed', note: '', raisedByName: 'Lou', source: 'crew', createdAt: '2026-12-16T21:00:00.000Z', orderedAt: null }],
    } : undefined,
    isError: false, error: null,
  }),
}));
vi.mock('@/hooks/use-shopping', () => ({
  SHOPPING_QUERY_KEY: ['/api/shopping'],
  useShopping: () => ({ list: { items: [], shops: [], canShop: false }, failed: false, add: state.add, mark: vi.fn(), change: vi.fn(), isWaiting: () => false }),
}));
vi.mock('@/components/farm-planner', () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PlannerShell: ({ children }: { children: React.ReactNode }) => children,
}));

import StockPage from './stock';

describe('StockPage', () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    state.me = { role: 'worker', isManager: false };
  });

  it('sends Running low from the crew and refreshes stock', async () => {
    render(<StockPage />);
    fireEvent.click(within(screen.getByTestId('stock-row-p1')).getByRole('button', { name: 'Running low' }));
    fireEvent.change(screen.getByLabelText('Note for Harnold'), { target: { value: 'Half a drum' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(state.flagLow).toHaveBeenCalledWith('p1', { note: 'Half a drum' }));
    expect(state.invalidate).toHaveBeenCalledWith({ queryKey: ['/api/stock'] });
    expect(screen.queryByRole('button', { name: 'Count' })).toBeNull();
  });

  it('shows the server problem when it fails', async () => {
    state.flagLow.mockRejectedValueOnce(new Error('boom'));
    render(<StockPage />);
    fireEvent.click(within(screen.getByTestId('stock-row-p1')).getByRole('button', { name: 'Running low' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Could not tell Harnold. Try again.');
  });

  it('gives Harnold the counts', async () => {
    state.me = { role: 'master', isManager: true };
    render(<StockPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Count' }));
    fireEvent.change(screen.getByLabelText('On hand (L)'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(state.setStock).toHaveBeenCalledWith('p1', { onHand: 8, lowAt: 5 }));
    expect(state.invalidate).toHaveBeenCalledWith({ queryKey: ['/api/shopping'] });
  });

  it('has the shopping list above the stock', () => {
    render(<StockPage />);
    fireEvent.change(screen.getByLabelText('What to buy'), { target: { value: 'Rope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(state.add).toHaveBeenCalledWith(expect.objectContaining({ name: 'Rope' }));
  });
});
