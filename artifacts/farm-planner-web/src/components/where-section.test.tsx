import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EMPTY_WHERE, WhereSection, type WhereValue } from './where-section';
import { TEST_PLACES } from './place-test-data';

vi.mock('@/components/farm-map', () => ({
  FarmMap: ({ onPick, onMovePin, pickedIds, pins }: { onPick: (lat: number, lng: number, placeId: string | null) => void; onMovePin?: (id: string, lat: number, lng: number) => void; pickedIds: string[]; pins: Array<{ id: string }> }) => <>
    {onMovePin && pins.map((pin, i) => <button key={pin.id} type="button" onClick={() => onMovePin(pin.id, -41.9, 172.9)}>Drag {i + 1}</button>)}
    <button type="button" onClick={() => onPick(-41.2345678, 172.8765432, 'g1')}>Tap the gully</button>
    <button type="button" onClick={() => onPick(-41.2, 172.8, 'o1')}>Tap the orchard</button>
    <button type="button" onClick={() => onPick(-41.5, 172.5, null)}>Tap nothing</button>
    <span data-testid="on-map">{pickedIds.join()} pins:{pins.length}</span>
  </>,
}));

function Harness({ onChange }: { onChange: (value: WhereValue) => void }) {
  return <WhereSection value={EMPTY_WHERE} places={TEST_PLACES} recentIds={[]} onChange={onChange} />;
}

let latest = EMPTY_WHERE;
function Live({ places = TEST_PLACES, startWithMap = false }: { places?: typeof TEST_PLACES; startWithMap?: boolean }) {
  const [value, setValue] = useState(EMPTY_WHERE);
  latest = value;
  return <WhereSection value={value} places={places} recentIds={[]} onChange={setValue} startWithMap={startWithMap} />;
}

describe('WhereSection', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

  it('picking two places sets the ids, the names and the pin from the first place', () => {
    let value = EMPTY_WHERE;
    const { rerender } = render(<WhereSection value={value} places={TEST_PLACES} recentIds={[]} onChange={(next) => { value = next; }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pick from a list' }));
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

  it('keeps places picked while the phone is still finding the location', async () => {
    let found: PositionCallback = () => undefined;
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: (ok: PositionCallback) => { found = ok; } } });
    render(<Live startWithMap />);
    fireEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tap the gully' }));
    found({ coords: { latitude: -41.11, longitude: 172.22 }, timestamp: 0 } as GeolocationPosition);
    await waitFor(() => expect(latest).toMatchObject({ placeIds: ['g1'], latitude: -41.11 }));
  });

  it('tapping areas on the map picks them, and tapping again takes them off', () => {
    render(<Live startWithMap />);
    fireEvent.click(screen.getByRole('button', { name: 'Tap the gully' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tap the orchard' }));
    expect(latest).toMatchObject({ placeIds: ['g1', 'o1'], location: 'Fern gully, Apple block' });
    expect(screen.getByTestId('on-map').textContent).toBe('g1,o1 pins:0');
    fireEvent.click(screen.getByRole('button', { name: 'Tap the gully' }));
    expect(latest.placeIds).toEqual(['o1']);
    fireEvent.click(screen.getByRole('button', { name: 'Tap nothing' }));
    expect(latest.placeIds).toEqual(['o1']);
    expect(screen.getByRole('status').textContent).toContain('No orchard, gully or paddock there');
  });

  it('Markers: a tap adds one, a drag moves it, and the area under the first is picked', () => {
    render(<Live startWithMap />);
    fireEvent.click(screen.getByRole('button', { name: 'Markers' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tap the gully' }));
    expect(latest).toMatchObject({ placeIds: ['g1'], location: 'Fern gully', latitude: -41.234568, longitude: 172.876543 });
    fireEvent.click(screen.getByRole('button', { name: 'Tap the orchard' }));
    expect(latest).toMatchObject({ placeIds: ['g1'], latitude: -41.234568, markers: [{ latitude: -41.2, longitude: 172.8 }] });
    fireEvent.click(screen.getByRole('button', { name: 'Drag 2' }));
    expect(latest).toMatchObject({ latitude: -41.234568, markers: [{ latitude: -41.9, longitude: 172.9 }] });
    fireEvent.click(screen.getByRole('button', { name: 'Remove marker 1' }));
    expect(latest).toMatchObject({ placeIds: ['g1'], latitude: -41.9, markers: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Remove marker 1' }));
    expect(latest).toMatchObject({ placeIds: ['g1'], latitude: null });
  });

  it('with no farm places loaded a tap drops a pin, and says where the areas come from', () => {
    render(<Live places={[]} />);
    expect(screen.queryByTestId('where-map')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pick on map' }));
    expect(screen.getByTestId('where-map').textContent).toContain('Settings, Farm map');
    fireEvent.click(screen.getByRole('button', { name: 'Tap nothing' }));
    expect(latest).toMatchObject({ latitude: -41.5, longitude: 172.5 });
  });
});
