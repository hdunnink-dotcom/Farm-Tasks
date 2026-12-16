import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EMPTY_WHERE, WhereSection, type WhereValue } from './where-section';
import { TEST_PLACES } from './place-test-data';

vi.mock('@/components/farm-map', () => ({
  FarmMap: ({ onPick }: { onPick: (lat: number, lng: number) => void }) => <button type="button" onClick={() => onPick(-41.2345678, 172.8765432)}>Fake map</button>,
}));

function Harness({ onChange }: { onChange: (value: WhereValue) => void }) {
  return <WhereSection value={EMPTY_WHERE} places={TEST_PLACES} recentIds={[]} onChange={onChange} />;
}

describe('WhereSection', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

  it('picking two places sets the ids, the names and the pin from the first place', () => {
    let value = EMPTY_WHERE;
    const { rerender } = render(<WhereSection value={value} places={TEST_PLACES} recentIds={[]} onChange={(next) => { value = next; }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pick a place' }));
    fireEvent.click(screen.getAllByTestId('place-option-g1')[0]);
    rerender(<WhereSection value={value} places={TEST_PLACES} recentIds={[]} onChange={(next) => { value = next; }} />);
    fireEvent.click(screen.getAllByTestId('place-option-o1')[0]);
    expect(value).toMatchObject({ placeIds: ['g1', 'o1'], location: 'Fern gully, Apple block', latitude: -41.2, longitude: 172.2 });
    expect(JSON.parse(localStorage.getItem('farm-recent-places') ?? '[]')).toEqual(['o1', 'g1']);
  });

  it('Use my location fills the coordinates', async () => {
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: (ok: PositionCallback) => ok({ coords: { latitude: -41.11111111, longitude: 172.22222222 }, timestamp: Date.UTC(2026, 11, 16) } as GeolocationPosition) } });
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ latitude: -41.111111, longitude: 172.222222, locationCapturedAt: '2026-12-16T00:00:00.000Z' })));
  });

  it('Pick on map sets the coordinates', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pick on map' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fake map' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ latitude: -41.234568, longitude: 172.876543 }));
  });
});
