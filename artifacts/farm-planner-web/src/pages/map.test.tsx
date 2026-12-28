import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { memoryLocation } from 'wouter/memory-location';
import { Router } from 'wouter';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aucklandDate } from '@workspace/planner-rules';
import { testJob } from '@/components/plan/plan-test-data';

const shown = vi.hoisted(() => ({ map: {} as Record<string, any>, field: {} as Record<string, any>, tasks: [] as unknown[], role: 'worker', saveTask: vi.fn() }));
vi.mock('@clerk/react', () => ({ useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: 'kit' }) }));
vi.mock('@/hooks/use-me', () => ({ useMe: () => ({ data: { clerkId: 'kit', role: shown.role } }) }));
vi.mock('@/hooks/use-places', () => ({ usePlaces: () => ({ data: [
  { id: 'p1', name: 'Pear block', group: 'Orchards', latitude: -41.2, longitude: 172.9 }, { id: 'p2', name: 'Somewhere', group: 'Other', latitude: null, longitude: null },
] }) }));
vi.mock('@/lib/offline-fieldbook', () => ({ useOfflineFieldbook: () => ({ tasks: shown.tasks, readyForScope: true, saveTask: shown.saveTask }) }));
vi.mock('@/components/farm-map', () => ({ FarmMap: (props: Record<string, any>) => { shown.map = props; return null; } }));
vi.mock('@/components/farm-planner', () => ({
  PlannerShell: ({ children }: { children: React.ReactNode }) => children,
  TaskDetailsDialog: ({ task }: { task?: { task: string } }) => task ? <p>Open: {task.task}</p> : null,
}));

vi.mock('@/components/field/plantings-view', () => ({ PlantingsView: (props: Record<string, any>) => { shown.field = props; return <p>Areas: {props.view}</p>; } }));
vi.mock('@/components/field/traps-view', () => ({ TrapsView: () => <p>Traps here</p> }));

import MapPage from './map';

function show(path = '/map') {
  const memory = memoryLocation({ path: path.split('?')[0], searchPath: path.split('?')[1] ?? '', record: true });
  render(<Router hook={memory.hook} searchHook={memory.searchHook}><MapPage /></Router>);
  return memory;
}

describe('the map page', () => {
  afterEach(cleanup);

  it('opens on this week, says what has no place, and opens a job from its pin', () => {
    const today = aucklandDate(new Date());
    shown.tasks = [testJob('a', { task: 'Mow', scheduledDates: [today], latitude: -41.2, longitude: 172.9 }), testJob('b', { scheduledDates: [today], latitude: null, longitude: null }), testJob('c', { scheduledDates: [], calendarStart: '', latitude: -41.2, longitude: 172.9 })];
    show();
    expect(shown.map.page).toBe(true);
    expect(shown.map.pins.map((pin: { id: string }) => pin.id)).toEqual(['a']);
    expect(screen.getByRole('status').textContent).toBe('1 job has no place on the map yet.');
    fireEvent.change(screen.getByLabelText('Jobs on the map'), { target: { value: 'open' } });
    expect(shown.map.pins[0].number).toBe(2);
    shown.map.onOpen('a');
    return screen.findByText('Open: Mow');
  });

  it('lets a manager move pins and save them together, or leave them where they were', async () => {
    const today = aucklandDate(new Date());
    shown.tasks = [testJob('a', { task: 'Mow', scheduledDates: [today], latitude: -41.2, longitude: 172.9 }), testJob('b', { task: 'Prune', scheduledDates: [today], latitude: -41.3, longitude: 172.9 })];
    shown.role = 'worker';
    show();
    expect(shown.map.overlay).toBeUndefined();
    cleanup();
    shown.role = 'master';
    shown.saveTask.mockResolvedValue(undefined);
    show();
    // The button sits on the map, so it is there in full screen too.
    const onMap = () => { cleanupMap?.unmount(); cleanupMap = render(<>{shown.map.overlay}</>); };
    let cleanupMap: ReturnType<typeof render> | undefined;
    onMap();
    expect(shown.map.onMovePin).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Move pins' }));
    act(() => shown.map.onMovePin('a', -41.25, 172.95));
    expect(shown.map.pins[0]).toMatchObject({ id: 'a', lat: -41.25, lng: 172.95 });
    onMap();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(shown.map.pins[0]).toMatchObject({ lat: -41.2 });
    onMap();
    fireEvent.click(screen.getByRole('button', { name: 'Move pins' }));
    act(() => shown.map.onMovePin('a', -41.25, 172.95));
    onMap();
    fireEvent.click(screen.getByRole('button', { name: 'Save pins' }));
    await waitFor(() => expect(shown.map.onMovePin).toBeUndefined());
    expect(shown.saveTask).toHaveBeenCalledTimes(1);
    expect(shown.saveTask).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }), expect.objectContaining({ task: 'Mow', latitude: -41.25, longitude: 172.95 }));
    shown.role = 'worker';
  });

  it('goes to a place, also from a link', () => {
    show('/map?place=p1&jobs=none');
    expect(shown.map.job.placeIds).toEqual(['p1']);
    expect(shown.map.pins).toEqual([]);
    expect(screen.queryByText('Somewhere')).toBeNull();
    fireEvent.change(screen.getByLabelText('Go to a place'), { target: { value: '' } });
    expect(shown.map.job).toBeUndefined();
  });

  it('switches between jobs, hand release, planting and traps, and keeps it in the address', async () => {
    shown.tasks = [testJob('a', { task: 'Mow' })];
    const memory = show('/map?show=release');
    expect(await screen.findByText('Areas: release')).toBeTruthy();
    expect(screen.queryByLabelText('Jobs on the map')).toBeNull();
    shown.field.onOpenJob('a');
    expect(await screen.findByText('Open: Mow')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Planting' }));
    expect(screen.getByText('Areas: planting')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Traps' }));
    expect(await screen.findByText('Traps here')).toBeTruthy();
    expect(memory.history?.at(-1)).toBe('/map?show=traps');
    fireEvent.click(screen.getByRole('button', { name: 'Jobs' }));
    expect(screen.getByLabelText('Jobs on the map')).toBeTruthy();
  });
});
