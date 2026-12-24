import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FarmMap, mapNote } from './farm-map';
import { NOTHING_CHOSEN } from '@/lib/map-layer-choice';
import { MapLayersPanel } from './map-layers-panel';

afterEach(cleanup);

describe('FarmMap', () => {
  it('shows a plain message instead of crashing where WebGL is not available', () => {
    render(<FarmMap pins={[{ id: 'a', lat: -41.21, lng: 172.9, label: 'Check trough', number: 1, done: false }]} />);
    expect(screen.getByTestId('farm-map-unavailable').textContent).toContain('Pins and coordinates still save');
  });
});

describe('finding your way on the map', () => {
  const answer = { isSuccess: true, isError: false, isFetching: false };
  it('says when the farm shapes were never loaded, and stays quiet once they are', () => {
    expect(mapNote(answer, false)).toContain('Settings, Farm map');
    expect(mapNote({ isSuccess: false, isError: true, isFetching: false }, false)).toContain('Could not load');
    expect(mapNote({ ...answer, isFetching: true }, false)).toBe('');
    expect(mapNote(answer, true)).toBe('');
  });

  it('keeps the farm boundary on', () => {
    render(<MapLayersPanel available={new Set(['boundary', 'gates'])} choice={NOTHING_CHOSEN} atlasLink="" onTick={() => undefined} onSwitchGroup={() => undefined} />);
    expect(screen.getByLabelText<HTMLInputElement>('Farm boundary')).toMatchObject({ checked: true, disabled: true });
    expect(screen.getByLabelText<HTMLInputElement>('Gates').disabled).toBe(false);
  });
});
