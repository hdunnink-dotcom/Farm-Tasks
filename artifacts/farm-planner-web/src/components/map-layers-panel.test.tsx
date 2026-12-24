import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { shapeText } from './farm-map';
import { MapLayersPanel } from './map-layers-panel';

afterEach(cleanup);

it('lists only layers with shapes, and turns them on and off', () => {
  const onToggle = vi.fn();
  render(<MapLayersPanel available={new Set(['paddocks', 'troughs'])} shown={new Set(['paddocks', 'gates'])} onToggle={onToggle} atlasLink="https://example.com/map" />);
  expect((screen.getAllByRole('checkbox') as HTMLInputElement[]).map((box) => box.checked)).toEqual([true, false]);
  fireEvent.click(screen.getByLabelText('Troughs'));
  expect(onToggle).toHaveBeenCalledWith('troughs');
  expect(screen.getByRole('link', { name: 'Open in Atlas' }).getAttribute('href')).toBe('https://example.com/map');
});

it('says when nothing is loaded', () => {
  render(<MapLayersPanel available={new Set()} shown={new Set()} onToggle={vi.fn()} atlasLink="" />);
  expect(screen.getByTestId('map-layers-panel').textContent).toBe('No shapes loaded yet.');
});

it('names a tapped shape', () => {
  expect(shapeText('planting', { name: 'Area 14', year: 2025, status: 'Planted' })).toBe('Area 14, 2025, Planted');
  expect(shapeText('pipes', {})).toBe('Water pipes');
});
