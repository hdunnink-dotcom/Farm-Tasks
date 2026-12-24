import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const api = vi.hoisted(() => ({ getMapLayers: vi.fn(), loadMapLayers: vi.fn(), importPlaces: vi.fn() }));
vi.mock('@workspace/api-client-react', () => ({ ...api, getGetMapLayersQueryKey: () => ['/api/map/layers'] }));

import { MapShapesPanel } from './map-shapes-panel';

const FILE = { layers: { gates: [{ type: 'Feature' }] }, places: [{ atlasRef: 'gates|G1', name: 'G1', group: 'Fences and gates' }] };
const pick = (text: string) => fireEvent.change(screen.getByLabelText('Choose the map file'), { target: { files: [Object.assign(new File([text], 'map.json'), { text: async () => text })] } });

beforeEach(() => {
  api.getMapLayers.mockReset().mockResolvedValue({ layers: {}, atlasLink: '', updatedAt: null });
  api.loadMapLayers.mockReset().mockResolvedValue({ saved: false, layers: [{ key: 'gates', label: 'Gates', before: 3, after: 1, changed: true, skipped: 0 }] });
  api.importPlaces.mockReset().mockResolvedValue({ added: ['G1'], renamed: [], restored: [], updated: [], hidden: [], unchanged: [], linkedJobs: 0, saved: false });
  render(<QueryClientProvider client={new QueryClient()}><MapShapesPanel /></QueryClientProvider>);
});
afterEach(cleanup);

it('shows what changes, and saves only when told to', async () => {
  pick(JSON.stringify(FILE));
  const preview = await screen.findByTestId('map-preview');
  expect(preview.textContent).toContain('Gates: 3 shapes now, 1 after');
  expect(preview.textContent).toContain('New places (1): G1');
  expect(api.loadMapLayers.mock.calls).toEqual([[{ layers: FILE.layers }]]);
  fireEvent.click(screen.getByRole('button', { name: 'Save to the map' }));
  await waitFor(() => expect(api.importPlaces).toHaveBeenLastCalledWith({ places: FILE.places }, { dryRun: 'false' }));
  expect(api.loadMapLayers).toHaveBeenLastCalledWith({ layers: FILE.layers }, { dryRun: 'false' });
  expect((await screen.findByRole('status')).textContent).toContain('Saved.');
});

it('refuses another file', async () => {
  pick('{"tasks":[]}');
  expect((await screen.findByRole('status')).textContent).toBe("That isn't a map file from Atlas.");
  expect(api.loadMapLayers).not.toHaveBeenCalled();
});
