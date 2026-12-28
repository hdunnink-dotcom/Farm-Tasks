import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Trap } from '@workspace/api-client-react';

const api = vi.hoisted(() => ({ listTraps: vi.fn(), saveTrap: vi.fn(), removeTrap: vi.fn(), addTrapCheck: vi.fn(), removeTrapCheck: vi.fn(), addPlantMark: vi.fn() }));
const shown = vi.hoisted(() => ({ map: {} as Record<string, any> }));
vi.mock('@workspace/api-client-react', async (original) => ({ ...(await original<object>()), ...api }));
vi.mock('@/components/farm-map', () => ({ FarmMap: (props: Record<string, any>) => { shown.map = props; return null; } }));

import { TrapsView } from './traps-view';

const TODAY = '2026-12-29';
const check = (id: string, day: string, caught = '', count = 0, byId = 'lou') => ({ id, day, caught, count, newBait: false, note: '', byId, byName: byId === 'kit' ? 'Kit' : 'Lou' });
const trap = (id: string, name: string, extra = {}): Trap => ({ id, name, kind: 'Rat and stoat trap', latitude: -41.2, longitude: 172.9, everyDays: 14, note: '', setDay: '2026-11-01', byId: 'lou', byName: 'Lou', removed: false, checks: [], ...extra });
const TRAPS = [
  trap('t1', '1', { checks: [check('c2', '2026-12-26', 'Stoat', 1), check('c1', '2026-12-12', 'Rat', 2, 'kit')] }),
  trap('t2', '2', { note: 'Behind the log pile' }), trap('t3', '3', { removed: true, checks: [check('c3', '2026-12-01', 'Rat', 1)] }),
];
function show(isManager = true) {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TrapsView scope="kit" myName="Kit" isManager={isManager} height={600} today={TODAY} /></QueryClientProvider>);
}

beforeEach(() => {
  localStorage.clear();
  Object.values(api).forEach((call) => call.mockReset().mockResolvedValue(undefined));
  // The pretend server remembers what it was sent.
  const traps = TRAPS.map((item) => ({ ...item }));
  api.listTraps.mockImplementation(async () => ({ traps: traps.map((item) => ({ ...item })) }));
  api.saveTrap.mockImplementation(async (id: string, input: object) => { const known = traps.find((item) => item.id === id); if (known) Object.assign(known, input); else traps.push(trap(id, '', { ...input, byId: 'kit', byName: 'Kit' })); });
  api.addTrapCheck.mockImplementation(async (id: string, { trapId, ...input }: { trapId: string }) => { const known = traps.find((item) => item.id === trapId)!; known.checks = [{ ...check(id, ''), ...input, byId: 'kit' }, ...known.checks]; });
});
afterEach(cleanup);

describe('traps on the map', () => {
  it('shows what is due first, what was caught, and leaves out traps taken away', async () => {
    show(false);
    await screen.findByTestId('trap-t2');
    expect(screen.getAllByTestId(/^trap-t/).map(({ dataset }) => dataset.testid)).toEqual(['trap-t2', 'trap-t1']);
    expect(screen.getByTestId('trap-t2').textContent).toContain('Not checked yet');
    expect(screen.getByTestId('field-summary').textContent).toMatch(/1 of 2 traps to check/);
    expect(screen.getByTestId('field-summary').textContent).toMatch(/Rat 3, Stoat 1/);
    const colors = shown.map.pins.map((pin: { id: string; text: string; color: string }) => [pin.id, pin.text, pin.color]);
    expect(colors.map(([id, text]: string[]) => `${id} ${text}`)).toEqual(['t2 2', 't1 1']);
    expect(colors[0][2]).not.toBe(colors[1][2]);
  });

  it('logs nothing caught in one tap', async () => {
    show(false);
    await screen.findByTestId('trap-t2');
    act(() => shown.map.onSelect('t2'));
    expect(screen.getByText('Behind the log pile')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Nothing caught' }));
    await waitFor(() => expect(api.addTrapCheck).toHaveBeenCalledWith(expect.any(String), { trapId: 't2', day: TODAY, caught: '', count: 0, newBait: false, note: '' }));
    expect(screen.getByTestId('field-summary').textContent).toMatch(/0 of 2 traps to check/);
  });

  it('logs what was caught, how many and new bait', async () => {
    show(false);
    fireEvent.click(await screen.findByRole('button', { name: /Trap 2/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Caught something' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stoat' }));
    fireEvent.change(screen.getByLabelText('How many'), { target: { value: '2' } });
    fireEvent.click(screen.getByLabelText('New bait'));
    fireEvent.change(screen.getByLabelText('Day'), { target: { value: '2026-12-28' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save check' }));
    await waitFor(() => expect(api.addTrapCheck).toHaveBeenCalledWith(expect.any(String), { trapId: 't2', day: '2026-12-28', caught: 'Stoat', count: 2, newBait: true, note: '' }));
  });

  it('lets crew take off only their own checks', async () => {
    show(false);
    fireEvent.click(await screen.findByRole('button', { name: /Trap 1/ }));
    const buttons = screen.getAllByRole('button', { name: 'Take off' });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]!);
    await waitFor(() => expect(api.removeTrapCheck).toHaveBeenCalledWith('c1'));
    cleanup();
    show();
    fireEvent.click(await screen.findByRole('button', { name: /Trap 1/ }));
    expect(screen.getAllByRole('button', { name: 'Take off' })).toHaveLength(2);
  });

  it('sets a new trap where the map is tapped', async () => {
    show();
    await screen.findByTestId('trap-t2');
    expect(shown.map.onAdd).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Add a trap' }));
    expect(screen.getByLabelText<HTMLInputElement>('Name or number').value).toBe('4');
    const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Save trap' });
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'Wasp bait station' } });
    expect(screen.getByLabelText<HTMLInputElement>('Check every (days)').value).toBe('7');
    act(() => shown.map.onAdd(-41.25, 172.95));
    fireEvent.click(save);
    await waitFor(() => expect(api.saveTrap).toHaveBeenCalledWith(expect.any(String), { name: '4', kind: 'Wasp bait station', latitude: -41.25, longitude: 172.95, everyDays: 7, note: '', setDay: TODAY }));
    expect(screen.getByText('Trap 4')).toBeTruthy();
  });

  it('adds traps one after the other from the full screen map', async () => {
    show();
    await screen.findByTestId('trap-t2');
    expect(shown.map.field.action.label).toBe('Add a trap');
    act(() => shown.map.field.action.onClick());
    expect(shown.map.field.action).toBeUndefined();
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'Goodnature trap' } });
    act(() => shown.map.onAdd(-41.25, 172.95));
    fireEvent.click(screen.getByRole('button', { name: 'Save and add next' }));
    await waitFor(() => expect(api.saveTrap).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ name: '4', kind: 'Goodnature trap', everyDays: 30 })));
    expect(screen.getByLabelText<HTMLInputElement>('Name or number').value).toBe('5');
    expect(screen.getByLabelText<HTMLSelectElement>('Kind').value).toBe('Goodnature trap');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save trap' }).disabled).toBe(true);
  });

  it('lets the crew add traps, and change or take away only their own', async () => {
    show(false);
    fireEvent.click(await screen.findByRole('button', { name: /Trap 2/ }));
    expect(screen.queryByRole('button', { name: 'Change or move' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add a trap' }));
    act(() => shown.map.onAdd(-41.25, 172.95));
    fireEvent.click(screen.getByRole('button', { name: 'Save trap' }));
    await waitFor(() => expect(api.saveTrap).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Change or move' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Take away' })).toBeTruthy();
  });

  it('moves traps around on the map, for the crew only their own', async () => {
    api.listTraps.mockResolvedValue({ traps: [trap('t1', '1', { byId: 'kit' }), trap('t2', '2')] });
    show(false);
    await screen.findByTestId('trap-t2');
    const onMap = render(<>{shown.map.overlay}</>);
    fireEvent.click(screen.getByRole('button', { name: 'Move pins' }));
    expect(shown.map.pins.filter((pin: { fixed?: boolean }) => !pin.fixed).map((pin: { id: string }) => pin.id)).toEqual(['t1']);
    act(() => shown.map.onMovePin('t1', -41.21, 172.91));
    onMap.rerender(<>{shown.map.overlay}</>);
    fireEvent.click(screen.getByRole('button', { name: 'Save pins' }));
    await waitFor(() => expect(api.saveTrap).toHaveBeenCalledWith('t1', { name: '1', kind: 'Rat and stoat trap', latitude: -41.21, longitude: 172.91, everyDays: 14, note: '', setDay: '2026-11-01' }));
    expect(api.saveTrap).toHaveBeenCalledTimes(1);
  });

  it('moves, changes and takes away a trap', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: /Trap 2/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Change or move' }));
    act(() => shown.map.onAdd(-41.21, 172.91));
    fireEvent.click(screen.getByRole('button', { name: 'Save trap' }));
    await waitFor(() => expect(api.saveTrap).toHaveBeenCalledWith('t2', expect.objectContaining({ name: '2', latitude: -41.21, longitude: 172.91, note: 'Behind the log pile' })));
    const row = within(screen.getByTestId('trap-t2'));
    fireEvent.click(row.getByRole('button', { name: 'Take away' }));
    fireEvent.click(row.getByRole('button', { name: 'Yes, take it away' }));
    await waitFor(() => expect(api.removeTrap).toHaveBeenCalledWith('t2'));
  });
});
