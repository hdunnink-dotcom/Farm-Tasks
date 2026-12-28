import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MapLayersPanel } from './map-layers-panel';
import { NOTHING_CHOSEN } from '@/lib/map-layer-choice';

afterEach(cleanup);
const openAll = () => screen.getAllByRole('button', { expanded: false }).forEach((button) => fireEvent.click(button));

it('lists only layers with shapes, with a tick each and a switch per group', () => {
  const onTick = vi.fn();
  const onSwitchGroup = vi.fn();
  render(<MapLayersPanel available={new Set(['paddocks', 'troughs'])} choice={{ layers: { gates: true }, groupsOff: {} }} onTick={onTick} onSwitchGroup={onSwitchGroup} onView={vi.fn()} atlasLink="https://example.com/map" />);
  expect(screen.queryAllByRole('checkbox')).toEqual([]);
  openAll();
  expect((screen.getAllByRole('checkbox') as HTMLInputElement[]).map((box) => box.checked)).toEqual([true, false]);
  expect(screen.getAllByRole('switch').map((item) => [item.getAttribute('aria-label'), item.getAttribute('aria-checked')])).toEqual([['Show Farm', 'true'], ['Show Water supply and services', 'false']]);
  fireEvent.click(screen.getByLabelText('Troughs'));
  expect(onTick).toHaveBeenCalledWith('troughs');
  fireEvent.click(screen.getByRole('switch', { name: 'Show Water supply and services' }));
  expect(onSwitchGroup).toHaveBeenCalledExactlyOnceWith('Water supply and services');
  expect(screen.getByRole('link', { name: 'Open in Atlas' }).getAttribute('href')).toBe('https://example.com/map');
});

it('keeps the ticks in sight when a group is off', () => {
  render(<MapLayersPanel available={new Set(['paddocks'])} choice={{ layers: {}, groupsOff: { Farm: true } }} onTick={vi.fn()} onSwitchGroup={vi.fn()} onView={vi.fn()} atlasLink="" />);
  openAll();
  expect(screen.getByRole('switch', { name: 'Show Farm' }).getAttribute('aria-checked')).toBe('false');
  expect(screen.getByLabelText<HTMLInputElement>('Paddocks').checked).toBe(true);
});

it('says when nothing is loaded', () => {
  render(<MapLayersPanel available={new Set()} choice={NOTHING_CHOSEN} onTick={vi.fn()} onSwitchGroup={vi.fn()} onView={vi.fn()} atlasLink="" />);
  expect(screen.getByTestId('map-layers-panel').textContent).toBe('No shapes loaded yet.');
});

it('has a tick per planting year, and says what the colours mean', () => {
  render(<MapLayersPanel available={new Set(['planting-2025', 'planting-2027'])} choice={NOTHING_CHOSEN} onTick={vi.fn()} onSwitchGroup={vi.fn()} onView={vi.fn()} atlasLink="" planting={{ notes: { 'planting-2025': 'planted', 'planting-2027': 'to plant' }, kinds: ['Wetland'] }} />);
  openAll();
  expect(screen.getAllByRole('checkbox').map((box) => box.closest('label')?.textContent)).toEqual(['Planting 2025planted', 'Planting 2027to plant']);
  expect(screen.getByRole('list', { name: 'Plant types' }).textContent).toBe('Wetland');
});

it('offers the quick views, with the one that is on pressed', () => {
  const onView = vi.fn();
  render(<MapLayersPanel available={new Set(['boundary', 'paddocks', 'fences', 'digger'])} choice={NOTHING_CHOSEN} onTick={vi.fn()} onSwitchGroup={vi.fn()} onView={onView} atlasLink="" />);
  expect(screen.getAllByRole('button', { pressed: true }).map((button) => button.textContent)).toEqual(['Everyday']);
  fireEvent.click(screen.getByRole('button', { name: 'Digger day' }));
  expect(onView).toHaveBeenCalledExactlyOnceWith('Digger day');
  openAll();
  expect(screen.getByRole('list', { name: 'Digger job priority' }).textContent).toBe('54321');
});
