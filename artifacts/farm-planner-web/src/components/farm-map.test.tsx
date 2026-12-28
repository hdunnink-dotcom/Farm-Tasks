import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FarmMap, mapNote, tappedShapes } from './farm-map';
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
    render(<MapLayersPanel available={new Set(['boundary', 'gates'])} choice={NOTHING_CHOSEN} atlasLink="" onTick={() => undefined} onSwitchGroup={() => undefined} onView={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: /Farm/ }));
    fireEvent.click(screen.getByRole('button', { name: /Fences/ }));
    expect(screen.getByLabelText<HTMLInputElement>('Farm boundary')).toMatchObject({ checked: true, disabled: true });
    expect(screen.getByLabelText<HTMLInputElement>('Gates').disabled).toBe(false);
  });
});

describe('what lies under a tap', () => {
  const hit = (key: string, id: number) => ({ source: `farm-${key}`, id });
  /** What is drawn within so many pixels of the tap. */
  const map = (byDistance: Record<number, ReturnType<typeof hit>[]>) => ({ queryRenderedFeatures: ([[left], [right]]: number[][]) => Object.entries(byDistance).flatMap(([away, hits]) => (Number(away) <= (right! - left!) / 2 ? hits : [])) }) as never;
  const tap = (byDistance: Parameters<typeof map>[0]) => tappedShapes(map(byDistance), { x: 5, y: 5 }).map(({ key, index }) => `${key} ${index}`);

  it('takes a point close by first, then the areas on the spot itself, each once', () => {
    expect(tap({ 0: [hit('planting-2027', 4), hit('paddocks', 1), hit('paddocks', 1), hit('focus', 0)], 7: [hit('troughs', 3), hit('troughs', 3), hit('paddocks', 2), hit('boundary', 0)] }))
      .toEqual(['troughs 3', 'planting-2027 4', 'paddocks 1']);
  });
  it('puts a line first when the tap is on it, and last when it only runs close by', () => {
    expect(tap({ 0: [hit('paddocks', 1)], 2: [hit('tracks', 5)] })).toEqual(['tracks 5', 'paddocks 1']);
    expect(tap({ 0: [hit('paddocks', 1)], 7: [hit('tracks', 5)] })).toEqual(['paddocks 1', 'tracks 5']);
  });
  it('takes an area close by when there is none on the spot', () => {
    expect(tap({ 7: [hit('paddocks', 2)] })).toEqual(['paddocks 2']);
  });
});
