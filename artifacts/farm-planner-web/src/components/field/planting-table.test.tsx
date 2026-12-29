import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testPlace } from '@/components/place-test-data';

const api = vi.hoisted(() => ({ listPlantings: vi.fn(), getPlantingPlan: vi.fn() }));
vi.mock('@workspace/api-client-react', async (original) => ({ ...(await original<object>()), ...api }));
vi.mock('@/hooks/use-map-layers', () => ({ useMapLayers: () => ({ data: { layers: { planting: [
  { type: 'Feature', geometry: { type: 'Point', coordinates: [172.9, -41.2] }, properties: { name: 'Fern bank', year: 2025, status: 'Planted', kind: 'Wetland', details: [['Plants', '120'], ['Size', '480 m²']] } },
  { type: 'Feature', geometry: { type: 'Point', coordinates: [172.8, -41.1] }, properties: { name: 'Hill top', year: 2027, status: 'Planned', kind: 'Dryland', details: [['Plants', '80'], ['Size', '320 m²'], ['Spacing', '2 m']] } },
] } } }) }));

import { PlantingTable } from './planting-table';

const plan = {
  species: [{ name: 'Tallus testus', common: 'tall one', nursery: 'North', shares: { Dryland: 0.75 } }, { name: 'Smallus testus', common: 'small one', nursery: 'South', shares: { Dryland: 0.25, Wetland: 1 } }],
  mixFor: { Dryland: 'Dryland', Wetland: 'Wetland' }, exceptions: [], extras: [],
  areas: [{ year: 2025, name: 'Fern bank', plants: 150, status: 'Planted' }, { year: 2027, name: 'Hill top', plants: 80, status: 'Planned' }],
  offMap: [{ year: 2027, name: 'Screen', plants: 2500, note: 'to confirm' }],
};
const places = [testPlace('a', 'Plantings', 'Fern bank', { subgroup: '2025' }), testPlace('b', 'Plantings', 'Hill top', { subgroup: '2027' })];
function show() {
  const onView = vi.fn();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PlantingTable scope="kit" myName="Kit" places={places} today="2026-12-29" height={600} onView={onView} /></QueryClientProvider>);
  return onView;
}
const row = (name: string) => screen.getByRole('button', { name }).closest('tr')!;

beforeEach(() => {
  localStorage.clear();
  api.listPlantings.mockReset().mockResolvedValue({ releaseFrom: '2026-09-01', marks: [] });
  api.getPlantingPlan.mockReset().mockResolvedValue({ sheet: 'read', link: 'https://example.com/sheet', plan });
});
afterEach(cleanup);

describe('the planting table', () => {
  it('shows every area with its numbers, and marks where the sheet says something else', async () => {
    show();
    await waitFor(() => expect(row('Fern bank').textContent).toContain('150'));
    expect(row('Fern bank').textContent).toContain('120');
    expect(within(row('Fern bank')).getByText('150').className).toContain('font-semibold');
    expect(within(row('Hill top')).getAllByText('80').at(-1)!.className).not.toContain('font-semibold');
    expect(screen.getByRole('status').textContent).toBe('1 area differs between the map and the sheet.');
    expect(screen.getByText('Screen').closest('tr')!.textContent).toContain('2,500');
    expect(screen.getByRole('link', { name: 'Open the sheet' }).getAttribute('href')).toBe('https://example.com/sheet');
  });

  it('opens an area to its varieties, and says when they are an estimate', async () => {
    show();
    await screen.findByText('Screen');
    fireEvent.click(screen.getByRole('button', { name: 'Hill top' }));
    const open = screen.getByTestId('varieties-b');
    expect(open.textContent).toContain('tall one');
    expect(open.textContent).toContain('60');
    expect(open.textContent).not.toContain('estimate');
    fireEvent.click(screen.getByRole('button', { name: 'Fern bank' }));
    expect(screen.getByTestId('varieties-a').textContent).toContain('estimate');
  });

  it('shows one year, with that year\'s varieties added up', async () => {
    show();
    await screen.findByText('Screen');
    fireEvent.click(screen.getByRole('button', { name: '2027' }));
    expect(screen.queryByText('Fern bank')).toBeNull();
    const varieties = screen.getByRole('table', { name: 'Varieties' });
    expect(within(varieties).getAllByRole('row').map((line) => line.textContent)).toEqual(['VarietyNurseryPlants', 'tall oneTallus testusNorth60', 'small oneSmallus testusSouth20', 'Together80']);
  });

  it('shows what went in beside the plan, once somebody filled it in', async () => {
    show();
    await screen.findByText('Screen');
    expect(screen.queryByRole('columnheader', { name: 'Planted' })).toBeNull();
    cleanup(); localStorage.clear();
    api.listPlantings.mockResolvedValue({ releaseFrom: '2026-09-01', marks: [{ id: 'm1', placeId: 'b', kind: 'partPlanted', day: '2026-12-20', note: '', byId: 'lou', byName: 'Lou', taskId: '', fromJob: false, at: '2026-12-20T00:00:00Z', counts: [{ name: 'Tallus testus', common: 'tall one', plants: 41 }] }] });
    show();
    await screen.findByText('Screen');
    await waitFor(() => expect(row('Hill top').textContent).toContain('Partly planted'));
    expect(row('Hill top').textContent).toContain('41');
    expect(screen.getAllByRole('columnheader', { name: 'Planned' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Hill top' }));
    expect(within(screen.getByRole('table', { name: 'Planned and planted in Hill top' })).getAllByRole('row').map((line) => line.textContent)).toEqual(['VarietyPlannedPlanted', 'tall one6041', 'small one200', 'Together8041']);
  });

  it('downloads the years it shows', async () => {
    const made: Blob[] = [];
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => { made.push(blob); return 'blob:x'; }, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    const names: string[] = [];
    show();
    await screen.findByText('Screen');
    fireEvent.click(screen.getByRole('button', { name: '2027' }));
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(names).toEqual(['Plantings 2027.csv']);
    const text = await made[0]!.text();
    expect(text).toContain('2027,Hill top');
    expect(text).not.toContain('Fern bank');
    click.mockRestore();
  });

  it('goes back to the map', async () => {
    const onView = show();
    fireEvent.click(screen.getByRole('button', { name: 'Map' }));
    expect(onView).toHaveBeenCalledWith('planting');
    await screen.findByText('Screen');
  });

  it('still shows the map\'s numbers when the sheet can\'t be read', async () => {
    api.getPlantingPlan.mockResolvedValue({ sheet: 'failed', link: '' });
    show();
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('could not be read'));
    expect(row('Fern bank').textContent).toContain('120');
    expect(screen.queryByRole('columnheader', { name: 'In the sheet' })).toBeNull();
  });
});
