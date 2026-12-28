import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const state = vi.hoisted(() => ({ me: {} as Record<string, unknown> }));
vi.mock('@clerk/react', () => ({ useAuth: () => ({ isLoaded: true, isSignedIn: true }) }));
vi.mock('@/hooks/use-me', () => ({ useMe: () => ({ data: state.me }) }));
vi.mock('@/hooks/use-moves', () => ({ useNeedsYouCount: () => 4 }));
vi.mock('@/components/farm-planner', () => ({ PlannerShell: ({ children }: { children: React.ReactNode }) => children, PageHeader: () => null }));
import MorePage from './more';

afterEach(cleanup);
const links = () => screen.getAllByRole('link').map((link) => link.getAttribute('href'));

it('holds everything the phone tabs leave out, with the count on Needs you', () => {
  state.me = { role: 'master', isHarnold: true };
  render(<MorePage />);
  expect(links()).toEqual(['/needs-you', '/map', '/stock', '/assistant', '/settings']);
  expect(screen.getByRole('link', { name: /Needs you/ }).textContent).toContain('4');
});

it('leaves Needs you out for crew', () => {
  state.me = { role: 'worker', isHarnold: false };
  render(<MorePage />);
  expect(links()).toEqual(['/map', '/stock', '/assistant', '/settings']);
});
