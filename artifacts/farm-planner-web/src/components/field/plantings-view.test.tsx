import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testPlace } from '@/components/place-test-data';
import { testJob } from '@/components/plan/plan-test-data';

const api = vi.hoisted(() => ({ listPlantings: vi.fn(), addPlantMark: vi.fn(), removePlantMark: vi.fn(), setReleaseRound: vi.fn(), getPlantingPlan: vi.fn(), listTraps: vi.fn(), saveTrap: vi.fn(), addTrapCheck: vi.fn() }));
const shown = vi.hoisted(() => ({ map: {} as Record<string, any> }));
vi.mock('@workspace/api-client-react', async (original) => ({ ...(await original<object>()), ...api }));
vi.mock('@/components/farm-map', () => ({ FarmMap: (props: Record<string, any>) => { shown.map = props; return null; } }));
vi.mock('@/hooks/use-map-layers', () => ({ useMapLayers: () => ({ data: { layers: { planting: [
  { type: 'Feature', geometry: { type: 'Point', coordinates: [172.9, -41.2] }, properties: { name: 'Fern bank', year: 2025, status: 'Planted', kind: 'Wetland', details: [['Plants', '120']] } },
  { type: 'Feature', geometry: { type: 'Point', coordinates: [172.8, -41.1] }, properties: { name: 'Hill top', year: 2027, status: 'Planned', kind: 'Dryland', details: [['Plants', '80']] } },
] } } }) }));

import { forgetFieldLog } from '@/hooks/use-field-log';
import { PlantingsView } from './plantings-view';

const places = [testPlace('a', 'Plantings', 'Fern bank', { subgroup: '2025' }), testPlace('b', 'Plantings', 'Hill top', { subgroup: '2027' })];
const job = testJob('j1', { task: 'Release Fern bank', workType: 'Hand release', placeIds: ['a'] });
const TODAY = '2026-12-29';
const plan = {
  species: [{ name: 'Tallus testus', common: 'tall one', nursery: '', shares: { Dryland: 0.75 } }, { name: 'Smallus testus', common: 'small one', nursery: '', shares: { Dryland: 0.25 } }, { name: 'Sparus testus', common: 'spare one', nursery: '', shares: {} }],
  mixFor: { Dryland: 'Dryland' }, exceptions: [], extras: [], areas: [], offMap: [],
};
function show(extra: Partial<Parameters<typeof PlantingsView>[0]> = {}) {
  const props = { view: 'release' as const, scope: 'kit', myName: 'Kit', isManager: true, tasks: [job], places, height: 600, today: TODAY, onOpenJob: vi.fn(), onView: vi.fn(), onSaveTask: vi.fn().mockResolvedValue(undefined), ...extra };
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PlantingsView {...props} /></QueryClientProvider>);
  return props;
}

beforeEach(() => {
  localStorage.clear();
  Object.values(api).forEach((call) => call.mockReset().mockResolvedValue(undefined));
  api.getPlantingPlan.mockResolvedValue({ sheet: 'read', link: '', plan });
  // The pretend server remembers what it was sent.
  const marks: object[] = [];
  api.listPlantings.mockImplementation(async () => ({ releaseFrom: '2026-09-01', marks: [...marks] }));
  api.addPlantMark.mockImplementation(async (id: string, input: object) => { marks.push({ id, ...input, byId: 'kit', byName: 'Kit', fromJob: false, at: '2026-12-29T00:00:00Z' }); });
});
afterEach(cleanup);

describe('hand release and planting on the map', () => {
  it('goes from the planting map to the table', async () => {
    const { onView } = show({ view: 'planting' });
    fireEvent.click(await screen.findByRole('button', { name: 'Table' }));
    expect(onView).toHaveBeenCalledWith('table');
  });

  it('ticks an area off from the map, and finishes its job', async () => {
    const props = show();
    await waitFor(() => expect(screen.getByTestId('area-a').textContent).toContain('To do'));
    expect(screen.queryByText('Hill top')).toBeNull();
    expect(shown.map.field.areas).toMatchObject([{ id: 'a', name: 'Fern bank' }]);
    act(() => shown.map.field.onTap('a'));
    const row = within(screen.getByTestId('area-a'));
    fireEvent.click(row.getByRole('button', { name: 'Open job' }));
    expect(props.onOpenJob).toHaveBeenCalledWith('j1');
    fireEvent.change(row.getByLabelText('Day'), { target: { value: '2026-12-22' } });
    fireEvent.click(row.getByRole('button', { name: 'Released' }));
    await waitFor(() => expect(api.addPlantMark).toHaveBeenCalledWith(expect.any(String), { placeId: 'a', kind: 'released', day: '2026-12-22', note: '', taskId: 'j1' }));
    expect(props.onSaveTask).toHaveBeenCalledWith(job, { task: 'Release Fern bank', done: true });
    expect(screen.getByTestId('field-summary').textContent).toContain('1 of 1 area');
  });

  it('leaves the job open when only part was done', async () => {
    const props = show();
    fireEvent.click(await screen.findByRole('button', { name: /Fern bank/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Partly released' }));
    await waitFor(() => expect(api.addPlantMark).toHaveBeenCalledWith(expect.any(String), { placeId: 'a', kind: 'part', day: TODAY, note: '', taskId: '' }));
    expect(props.onSaveTask).not.toHaveBeenCalled();
  });

  it('takes a wrong tick off and opens its job again, but not what a job says', async () => {
    api.listPlantings.mockResolvedValue({ releaseFrom: '2026-09-01', marks: [
      { id: 'm1', placeId: 'a', kind: 'released', day: '2026-12-20', note: 'Top half thin', byId: 'lou', byName: 'Lou', taskId: 'j1', fromJob: false, at: '2026-12-20T00:00:00Z' },
      { id: 'job:j9:a', placeId: 'a', kind: 'released', day: '2026-10-02', note: '', byId: '', byName: 'Kit', taskId: 'j9', fromJob: true, at: '2026-10-02T00:00:00Z' },
    ] });
    const done = { ...job, done: true };
    const props = show({ tasks: [done] });
    fireEvent.click(await screen.findByRole('button', { name: /Fern bank/ }));
    expect(await screen.findByText(/Top half thin/)).toBeTruthy();
    const buttons = screen.getAllByRole('button', { name: 'Take off' });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]!);
    await waitFor(() => expect(api.removePlantMark).toHaveBeenCalledWith('m1'));
    expect(props.onSaveTask).toHaveBeenCalledWith(done, { task: 'Release Fern bank', done: false });
  });

  it('lets the crew tick areas off, and take off only their own ticks', async () => {
    api.listPlantings.mockResolvedValue({ releaseFrom: '2026-09-01', marks: ['kit', 'lou'].map((byId) => ({ id: `m-${byId}`, placeId: 'a', kind: 'part', day: '2026-12-20', note: '', byId, byName: byId, taskId: '', fromJob: false, at: '2026-12-20T00:00:00Z' })) });
    show({ isManager: false });
    fireEvent.click(await screen.findByRole('button', { name: /Fern bank/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Take off' }));
    await waitFor(() => expect(api.removePlantMark).toHaveBeenCalledWith('m-kit'));
    fireEvent.click(screen.getByRole('button', { name: 'Released' }));
    await waitFor(() => expect(api.addPlantMark).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ placeId: 'a', kind: 'released' })));
  });

  it('starts a new round, managers only', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Change' }));
    fireEvent.change(screen.getByLabelText('Count from'), { target: { value: '2026-12-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.setReleaseRound).toHaveBeenCalledWith({ from: '2026-12-01' }));
    cleanup();
    show({ isManager: false });
    fireEvent.click(await screen.findByRole('button', { name: /Fern bank/ }));
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
  });

  it('moves an area to hand release once it is planted', async () => {
    show({ view: 'planting' });
    fireEvent.click(await screen.findByRole('button', { name: /Hill top/ }));
    expect(screen.queryByText('Fern bank')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Planted' }));
    // The planned numbers are filled in. Only what was different needs changing.
    const row = within(screen.getByTestId('area-b'));
    await waitFor(() => expect((row.getByLabelText('tall one') as HTMLInputElement).value).toBe('60'));
    fireEvent.change(row.getByLabelText('tall one'), { target: { value: '55' } });
    expect(row.getByText('75 plants')).toBeTruthy();
    fireEvent.click(row.getByRole('button', { name: 'Save as planted' }));
    await waitFor(() => expect(api.addPlantMark).toHaveBeenCalledWith(expect.any(String), {
      placeId: 'b', kind: 'planted', day: TODAY, note: '', taskId: '', counts: [{ name: 'Tallus testus', common: 'tall one', plants: 55 }, { name: 'Smallus testus', common: 'small one', plants: 20 }],
    }));
    expect((await row.findByText(/tall one 55/)).textContent).toContain('small one 20');
    cleanup();
    show();
    expect((await screen.findByTestId('area-b')).textContent).toContain('Just planted');
  });

  it('plants an area in parts, with a kind that was not in the plan', async () => {
    show({ view: 'planting', isManager: false });
    fireEvent.click(await screen.findByRole('button', { name: /Hill top/ }));
    const row = within(screen.getByTestId('area-b'));
    fireEvent.click(row.getByRole('button', { name: 'Partly planted' }));
    // Only part of it: nothing filled in beforehand.
    await waitFor(() => expect((row.getByLabelText('tall one') as HTMLInputElement).value).toBe(''));
    fireEvent.change(row.getByLabelText('tall one'), { target: { value: '40' } });
    fireEvent.change(row.getByLabelText('Another kind'), { target: { value: 'Spare One' } });
    fireEvent.click(row.getByRole('button', { name: 'Add' }));
    fireEvent.change(row.getByLabelText('spare one'), { target: { value: '5' } });
    fireEvent.click(row.getByRole('button', { name: 'Save as partly planted' }));
    await waitFor(() => expect(api.addPlantMark).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
      kind: 'partPlanted', counts: [{ name: 'Tallus testus', common: 'tall one', plants: 40 }, { name: 'Sparus testus', common: 'spare one', plants: 5 }],
    })));
    await waitFor(() => expect(screen.getByTestId('area-b').textContent).toContain('Partly planted, 45 of 80 plants'));
    expect(screen.getByTestId('field-summary').textContent).toContain('Planted: 0 of 1 area, 45 of 80 plants');
    // The rest: what is left of the plan is filled in.
    fireEvent.click(row.getByRole('button', { name: 'Planted' }));
    expect((row.getByLabelText('tall one') as HTMLInputElement).value).toBe('20');
    expect((row.getByLabelText('small one') as HTMLInputElement).value).toBe('20');
    fireEvent.click(row.getByRole('button', { name: 'Cancel' }));
    expect(row.queryByLabelText('tall one')).toBeNull();
    expect(api.addPlantMark).toHaveBeenCalledTimes(1);
  });

  it('takes the numbers later for an area that is planted already', async () => {
    api.listPlantings.mockResolvedValue({ releaseFrom: '2026-09-01', marks: [{ id: 'm1', placeId: 'b', kind: 'planted', day: '2026-12-20', note: '', byId: 'lou', byName: 'Lou', taskId: '', fromJob: false, at: '2026-12-20T00:00:00Z' }] });
    show({ view: 'planting' });
    fireEvent.click(await screen.findByRole('button', { name: /Hill top/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Fill in the numbers' }));
    await waitFor(() => expect((screen.getByLabelText('small one') as HTMLInputElement).value).toBe('20'));
    fireEvent.click(screen.getByRole('button', { name: 'Save as planted' }));
    // On the day it was planted, not today.
    await waitFor(() => expect(api.addPlantMark).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ kind: 'planted', day: '2026-12-20' })));
  });

  it('moves the map only when the list is tapped, and shows one kind when asked', async () => {
    show();
    act(() => shown.map.field.onTap('a'));
    expect(shown.map.field.goTo).toBeNull();
    act(() => shown.map.field.onTap(null));
    fireEvent.click(await screen.findByRole('button', { name: /Fern bank/ }));
    expect(shown.map.field.goTo).toEqual([172.9, -41.2, 172.9, -41.2]);
    fireEvent.click(screen.getByRole('button', { name: /^To do 1$/ }));
    expect(screen.getByTestId('area-a')).toBeTruthy();
  });

  it('checks an area twice a year, and makes the job it needs in one tap', async () => {
    const props = show({ view: 'check', tasks: [] });
    await waitFor(() => expect(screen.getByTestId('area-a').textContent).toContain('Check due'));
    expect(screen.getByTestId('field-summary').textContent).toContain('Checked: 0 of 1 area');
    expect(screen.getByTestId('field-summary').textContent).toContain('Spring 2026');
    act(() => shown.map.field.onTap('a'));
    const row = within(screen.getByTestId('area-a'));
    expect(row.queryByRole('button', { name: 'Released' })).toBeNull();
    fireEvent.change(row.getByLabelText('Note'), { target: { value: 'Long grass on the bank' } });
    fireEvent.click(row.getByRole('button', { name: 'Weedwack' }));
    await waitFor(() => expect(api.addPlantMark).toHaveBeenCalledWith(expect.any(String), { placeId: 'a', kind: 'needsWeedwack', day: TODAY, note: 'Long grass on the bank', taskId: '' }));
    expect(props.onSaveTask).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId('area-a').textContent).toContain('Needs weedwack'));
    // Not a tick on the map while it needs work, and the job button comes right under the choices.
    expect(shown.map.field.areas.find(({ id }: { id: string }) => id === 'a').name).toBe('Fern bank');
    expect(row.getByRole('button', { name: 'Other' }).compareDocumentPosition(row.getByRole('button', { name: 'Make the job' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(row.getByRole('button', { name: 'Make the job' }));
    const id = `check-${api.addPlantMark.mock.calls[0]![0]}`;
    expect(props.onSaveTask).toHaveBeenCalledWith(undefined, expect.objectContaining({
      clientTaskId: id, task: 'Weedwack Fern bank', group: 'Gullies & Natives', workType: 'Weed control', placeIds: ['a'], location: 'Fern bank', latitude: -41.2, longitude: 172.9, notes: 'Long grass on the bank', urgency: 'Medium',
    }));
    await waitFor(() => expect(props.onOpenJob).toHaveBeenCalledWith(id));
  });

  it('shows the job of a check, and leaves making it to managers', async () => {
    const need = { id: 'm1', placeId: 'a', kind: 'needsSpray', day: '2026-12-20', note: '', byId: 'lou', byName: 'Lou', taskId: '', taskDone: false, fromJob: false, at: '2026-12-20T00:00:00Z' };
    api.listPlantings.mockResolvedValue({ releaseFrom: '2026-09-01', marks: [need] });
    show({ view: 'check', tasks: [], isManager: false });
    await waitFor(() => expect(screen.getByTestId('area-a').textContent).toContain('Needs spray'));
    fireEvent.click(screen.getByRole('button', { name: /Fern bank/ }));
    expect(screen.queryByRole('button', { name: 'Make the job' })).toBeNull();
    cleanup(); localStorage.clear();
    api.listPlantings.mockResolvedValue({ releaseFrom: '2026-09-01', marks: [{ ...need, taskId: 'check-m1' }] });
    show({ view: 'check', tasks: [], isManager: false });
    await waitFor(() => expect(screen.getByTestId('area-a').textContent).toContain('Job made for spray'));
    cleanup(); localStorage.clear();
    const props = show({ view: 'check', tasks: [testJob('check-m1', { task: 'Spray weeds in Fern bank', placeIds: ['a'], done: true })] });
    await waitFor(() => expect(screen.getByTestId('area-a').textContent).toContain('Good'));
    fireEvent.click(screen.getByRole('button', { name: /Fern bank/ }));
    // Taking the check off leaves its finished job as it is.
    fireEvent.click(screen.getByRole('button', { name: 'Take off' }));
    await waitFor(() => expect(api.removePlantMark).toHaveBeenCalledWith('m1'));
    expect(props.onSaveTask).not.toHaveBeenCalled();
  });

  it('asks what is needed when it is something else', async () => {
    show({ view: 'check', tasks: [] });
    fireEvent.click(await screen.findByRole('button', { name: /Fern bank/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Other' }));
    expect(screen.getByRole('alert').textContent).toBe('Write in the note what it needs.');
    expect(api.addPlantMark).not.toHaveBeenCalled();
  });

  it('switches between hand release and checks', async () => {
    const props = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Checks' }));
    expect(props.onView).toHaveBeenCalledWith('check');
  });

  it('forgets the kept list on sign out, but not what still has to be sent', () => {
    localStorage.setItem('farm-field:/api/traps:kit', '{}');
    localStorage.setItem('farm-field-outbox:kit', '[]');
    forgetFieldLog();
    expect(Object.keys(localStorage)).toEqual(['farm-field-outbox:kit']);
  });
});
