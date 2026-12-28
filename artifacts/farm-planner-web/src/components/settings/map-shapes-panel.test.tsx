import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const api = vi.hoisted(() => ({ getMapLayers: vi.fn(), loadMapLayers: vi.fn(), importPlaces: vi.fn() }));
vi.mock('@workspace/api-client-react', () => ({ ...api, getGetMapLayersQueryKey: () => ['/api/map/layers'] }));

const atlas = vi.hoisted(() => ({ atlasLinks: vi.fn(), forgetAtlasLinks: vi.fn(), readAtlasLayers: vi.fn() }));
vi.mock('@/lib/atlas-links', () => atlas);
const convert = vi.hoisted(() => vi.fn());
vi.mock('@workspace/planner-rules/atlas', () => ({ atlasMap: convert }));

import { MapShapesPanel } from './map-shapes-panel';

const FILE = { layers: { gates: [{ type: 'Feature' }] }, places: [{ atlasRef: 'gates|G1', name: 'G1', group: 'Fences and gates' }] };
const pick = (text: string) => fireEvent.change(screen.getByLabelText('Or choose a map file'), { target: { files: [Object.assign(new File([text], 'map.json'), { text: async () => text })] } });

beforeEach(() => {
  api.getMapLayers.mockReset().mockResolvedValue({ layers: {}, atlasLink: '', updatedAt: null });
  api.loadMapLayers.mockReset().mockResolvedValue({ saved: false, layers: [{ key: 'gates', label: 'Gates', before: 3, after: 1, changed: true, skipped: 0 }] });
  api.importPlaces.mockReset().mockResolvedValue({ added: ['G1'], renamed: [], restored: [], updated: [], hidden: [], unchanged: [], linkedJobs: 0, saved: false });
  atlas.atlasLinks.mockReset().mockResolvedValue(null);
  atlas.forgetAtlasLinks.mockReset();
  atlas.readAtlasLayers.mockReset().mockResolvedValue({ 'Gates ways': [] });
  convert.mockReset().mockReturnValue({ ...FILE, missing: [], unknown: [] });
});
const show = () => render(<QueryClientProvider client={new QueryClient()}><MapShapesPanel /></QueryClientProvider>);
afterEach(cleanup);

it('shows what changes, and saves only when told to', async () => {
  show();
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
  show();
  pick('{"tasks":[]}');
  expect((await screen.findByRole('status')).textContent).toBe("That isn't a map file from Atlas.");
  expect(api.loadMapLayers).not.toHaveBeenCalled();
});

it('shows the changes at once when the button in Atlas opened the app', async () => {
  atlas.atlasLinks.mockResolvedValue({ 'Gates ways': 'https://made-up' });
  show();
  expect((await screen.findByTestId('map-preview')).textContent).toContain('Gates: 3 shapes now, 1 after');
  expect(api.loadMapLayers.mock.calls).toEqual([[{ layers: FILE.layers }]]);
  // Kept until it is saved, so a refresh of the page does not lose it.
  expect(atlas.forgetAtlasLinks).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Save to the map' }));
  expect((await screen.findByRole('status')).textContent).toContain('Saved.');
  expect(atlas.forgetAtlasLinks).toHaveBeenCalled();
});

it('saves nothing when a layer is missing, and says which', async () => {
  atlas.atlasLinks.mockResolvedValue({ 'Gates ways': 'https://made-up' });
  convert.mockReturnValue({ ...FILE, missing: ['Gullies', 'Troughs'], unknown: [] });
  show();
  expect((await screen.findByRole('status')).textContent).toBe('Not in what Atlas sent: Gullies, Troughs. Nothing was changed.');
  expect(api.loadMapLayers).not.toHaveBeenCalled();
});

it('says why it could not read Atlas', async () => {
  atlas.atlasLinks.mockResolvedValue({ 'Gates ways': 'https://made-up' });
  atlas.readAtlasLayers.mockRejectedValue(new Error('Could not read Gates from Atlas. Press the button in Atlas again.'));
  show();
  expect((await screen.findByRole('status')).textContent).toBe('Could not read Gates from Atlas. Press the button in Atlas again.');
});
