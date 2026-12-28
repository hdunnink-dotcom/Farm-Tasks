import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { JobMap } from './job-map';

const state = vi.hoisted(() => ({ bounds: [1, 1, 2, 2] as number[] | null }));
vi.mock('@/components/farm-map', () => ({
  webglAvailable: () => true,
  useJobFocus: () => ({ focus: { bounds: state.bounds, shapes: [] } }),
  FarmMap: ({ pins, onAdd, onMovePin, onSelect, overlay }: { pins: Array<{ id: string; number: number; lat: number }>; onAdd?: (lat: number, lng: number) => void; onMovePin?: (id: string, lat: number, lng: number) => void; onSelect?: (id: string) => void; overlay?: ReactNode }) => <>
    <span data-testid="pins">{pins.map((pin) => `${pin.number}:${pin.lat}`).join(' ')}</span>
    {onAdd && <button type="button" onClick={() => onAdd(-41.5, 172.5)}>Tap map</button>}
    {pins.map((pin) => <button key={pin.id} type="button" onClick={() => onSelect?.(pin.id)}>Pin {pin.number}</button>)}
    {onMovePin && pins.map((pin) => <button key={pin.id} type="button" onClick={() => onMovePin(pin.id, -41.9, 172.9)}>Drag {pin.number}</button>)}
    {overlay}
  </>,
}));

const job = { id: 'j', task: 'Cut gorse', latitude: -41.2, longitude: 172.8, markers: [{ id: 'm2', latitude: -41.3, longitude: 172.7 }] };
const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('JobMap', () => {
  afterEach(() => { cleanup(); state.bounds = [1, 1, 2, 2]; });

  it('shows every marker, and only looks for someone who may not change them', () => {
    render(<JobMap job={job} />);
    expect(screen.getByTestId('pins').textContent).toBe('1:-41.2 2:-41.3');
    expect(screen.queryByRole('button', { name: 'Move or add markers' })).toBeNull();
  });

  it('moves, adds and removes markers, and saves them in one go', () => {
    const onSave = vi.fn();
    render(<JobMap job={job} onSave={onSave} />);
    tap('Move or add markers');
    tap('Drag 1');
    tap('Tap map');
    expect(screen.getByTestId('pins').textContent).toBe('1:-41.9 2:-41.3 3:-41.5');
    tap('Pin 2');
    tap('Remove marker 2');
    expect(onSave).not.toHaveBeenCalled();
    tap('Save markers');
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ latitude: -41.9, longitude: 172.9, markers: [expect.objectContaining({ latitude: -41.5, longitude: 172.5 })] }));
    expect(screen.queryByRole('button', { name: 'Save markers' })).toBeNull();
  });

  it('puts everything back on Cancel', () => {
    const onSave = vi.fn();
    render(<JobMap job={job} onSave={onSave} />);
    tap('Move or add markers');
    tap('Drag 1');
    tap('Cancel');
    expect(screen.getByTestId('pins').textContent).toBe('1:-41.2 2:-41.3');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('opens the map for a job that has no spot yet', () => {
    state.bounds = null;
    const onSave = vi.fn();
    const { rerender } = render(<JobMap job={{ id: 'j', task: 'Cut gorse' }} />);
    expect(screen.queryByTestId('pins')).toBeNull();
    rerender(<JobMap job={{ id: 'j', task: 'Cut gorse' }} onSave={onSave} />);
    tap('Put a marker on the map');
    tap('Tap map');
    tap('Save markers');
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ latitude: -41.5, longitude: 172.5, markers: [] }));
  });
});
