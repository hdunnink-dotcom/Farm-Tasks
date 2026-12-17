import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  me: { role: 'master', isManager: true } as { role: string; isManager: boolean } | undefined,
  setProducts: vi.fn(async (_input: unknown) => ({})),
  setRules: vi.fn(async (_input: unknown) => ({})),
  importProducts: vi.fn(async () => ({ added: 1, updated: 0, products: [] })),
  invalidate: vi.fn(async () => undefined),
  setupEnabled: [] as boolean[],
  saveMix: vi.fn(async (_id: string, _input: unknown) => ({ mix: {}, openJobs: 3 })),
  applyMix: vi.fn(async (_id: string) => ({ updated: 3 })),
}));

vi.mock('@clerk/react', () => ({ useAuth: () => ({ isLoaded: true, isSignedIn: true }) }));
vi.mock('@/hooks/use-me', () => ({ useMe: () => ({ data: state.me }) }));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: state.invalidate }) }));
vi.mock('@workspace/api-client-react', () => ({
  setSprayProducts: state.setProducts, setSprayRules: state.setRules, importSprayProducts: state.importProducts,
  saveSavedMix: state.saveMix, applySavedMix: state.applyMix, deleteSavedMix: vi.fn(),
}));
vi.mock('@/hooks/use-spray-setup', async () => {
  const { TEST_STOCK: stock } = await import('@/components/spray/spray-test-data');
  return {
    SPRAY_SETUP_QUERY_KEY: ['/api/spray/setup'],
    SAVED_MIXES_QUERY_KEY: ['/api/spray/mixes'],
    useSavedMixes: (enabled: boolean) => ({ data: enabled ? [{ id: 'mix-olive', name: 'Olive foliar', notes: '', items: [{ id: 'a', productId: 'p1', name: 'Sea tonic', amount: 2, unit: 'L' }], updatedAt: '' }] : undefined }),
    useSpraySetup: (enabled: boolean) => {
      state.setupEnabled.push(enabled);
      return { data: enabled ? { products: stock.slice(0, 2), rules: [] } : undefined, isError: false, error: null };
    },
  };
});
vi.mock('@/components/farm-planner', () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PlannerShell: ({ children }: { children: React.ReactNode }) => children,
}));

import SpraySetupPage from './spray-setup';

describe('SpraySetupPage', () => {
  afterEach(cleanup);
  beforeEach(() => {
    state.me = { role: 'master', isManager: true };
    state.setProducts.mockClear(); state.setRules.mockClear(); state.invalidate.mockClear();
    state.setupEnabled = [];
  });

  it('lets Harnold save the stock list and refreshes the setup', async () => {
    render(<SpraySetupPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Save stock list' }));
    await waitFor(() => expect(state.setProducts).toHaveBeenCalled());
    expect(state.setProducts.mock.calls[0][0]).toMatchObject({ products: expect.any(Array) });
    expect(state.invalidate).toHaveBeenCalledWith({ queryKey: ['/api/spray/setup'] });
    expect(await screen.findByText('Stock list saved.')).toBeTruthy();
  });

  it('saves a mix, then updates the open jobs when Harnold says so', async () => {
    render(<SpraySetupPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Save Olive foliar' }));
    await waitFor(() => expect(state.saveMix).toHaveBeenCalledWith('mix-olive', expect.objectContaining({ name: 'Olive foliar' })));
    expect(state.invalidate).toHaveBeenCalledWith({ queryKey: ['/api/spray/mixes'] });
    fireEvent.click(await screen.findByRole('button', { name: 'Update jobs' }));
    await waitFor(() => expect(state.applyMix).toHaveBeenCalledWith('mix-olive'));
    expect(state.invalidate).toHaveBeenCalledWith({ queryKey: ['/api/tasks'] });
  });

  it('shows a server error when the save fails', async () => {
    state.setProducts.mockRejectedValueOnce(new Error('boom'));
    render(<SpraySetupPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Save stock list' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('keeps the crew out and does not load the setup', () => {
    state.me = { role: 'worker', isManager: false };
    render(<SpraySetupPage />);
    expect(screen.getByRole('alert').textContent).toContain('Only Harnold');
    expect(screen.queryByRole('button', { name: 'Save stock list' })).toBeNull();
    expect(state.setupEnabled.every((value) => value === false)).toBe(true);
  });
});
