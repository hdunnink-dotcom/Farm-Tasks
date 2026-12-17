import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testJob } from '@/components/plan/plan-test-data';

const today = vi.hoisted(() => {
  const now = new Date();
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(now);
});
const tasks = vi.hoisted(() => [] as unknown[]);
const crew = vi.hoisted(() => [] as unknown[]);

vi.mock('@clerk/react', () => ({ useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: 'kit' }) }));
vi.mock('@/hooks/use-me', () => ({ useMe: () => ({ data: { clerkId: 'kit', role: 'worker', isManager: false } }) }));
vi.mock('@/hooks/use-places', () => ({ usePlaces: () => ({ data: [] }) }));
vi.mock('@/hooks/use-spray-plan', () => ({ useSprayPlan: () => ({ data: crew }) }));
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
    crew.splice(0, crew.length, testJob('lou', { task: 'Copper by Lou', scheduledDates: [today], location: 'Apple block', assigneeIds: ['lou'], mix: [{ id: 'm2', productId: 'p3', name: 'Copper powder', amount: 90, unit: 'g' }] }));
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    render(<SpraysPage />);
    expect(screen.getByRole('heading', { name: 'Spray list' })).toBeTruthy();
    expect(screen.getByTestId(`spray-row-a-${today}`).textContent).toContain('Seaweed foliar');
    expect(screen.getByTestId(`spray-row-lou-${today}`).textContent).toContain('Copper by Lou');
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(print).toHaveBeenCalledOnce();
  });
});
