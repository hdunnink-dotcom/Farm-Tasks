import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const state = vi.hoisted(() => ({ me: {} as Record<string, unknown> }));
vi.mock('@clerk/react', () => ({ useAuth: () => ({ isLoaded: true, isSignedIn: true }) }));
vi.mock('@/hooks/use-me', () => ({ useMe: () => ({ data: state.me }) }));
vi.mock('@/components/farm-planner', () => ({ PlannerShell: ({ children }: { children: React.ReactNode }) => children, PageHeader: () => null }));
vi.mock('@/components/settings/map-shapes-panel', () => ({ MapShapesPanel: () => <p>The panel</p> }));
import MapUpdatePage from './map-update';

afterEach(cleanup);

it('shows what comes from Atlas to Harnold only', () => {
  state.me = { role: 'master', isHarnold: true };
  render(<MapUpdatePage />);
  expect(screen.getByText('The panel')).toBeTruthy();
  cleanup();
  state.me = { role: 'master', isHarnold: false };
  render(<MapUpdatePage />);
  expect(screen.queryByText('The panel')).toBeNull();
  expect(screen.getByText('Only Harnold can change the map.')).toBeTruthy();
});
