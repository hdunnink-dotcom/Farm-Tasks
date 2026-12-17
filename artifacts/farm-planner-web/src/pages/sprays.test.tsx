import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testJob } from '@/components/plan/plan-test-data';

const today = vi.hoisted(() => {
  const now = new Date();
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(now);
});
const tasks = vi.hoisted(() => [] as unknown[]);

vi.mock('@clerk/react', () => ({ useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: 'kit' }) }));
vi.mock('@/hooks/use-me', () => ({ useMe: () => ({ data: { clerkId: 'kit', role: 'worker', isManager: false } }) }));
vi.mock('@/hooks/use-places', () => ({ usePlaces: () => ({ data: [] }) }));
vi.mock('@/lib/offline-fieldbook', () => ({ useOfflineFieldbook: () => ({ tasks, readyForScope: true }) }));
vi.mock('@/components/farm-planner', () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PlannerShell: ({ children }: { children: React.ReactNode }) => children,
}));

import SpraysPage from './sprays';

describe('SpraysPage', () => {
  afterEach(cleanup);

  it('lists the crew a spray from the job list and prints', () => {
    tasks.splice(0, tasks.length, testJob('a', { task: 'Seaweed foliar', scheduledDates: [today], location: 'Home block', mix: [{ id: 'm1', productId: 'p1', name: 'Sea tonic', amount: 2, unit: 'L' }] }));
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    render(<SpraysPage />);
    expect(screen.getByRole('heading', { name: 'Spray list' })).toBeTruthy();
    expect(screen.getByTestId(`spray-row-a-${today}`).textContent).toContain('Seaweed foliar');
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(print).toHaveBeenCalledOnce();
  });
});
