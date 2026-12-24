import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShownKey } from './shown-layers';
import { groupIsOn, keepChoice, keptChoice, layerIsTicked, NOTHING_CHOSEN, openingChoice, shownLayers, switchGroup, tickLayer, type LayerChoice } from './map-layer-choice';

const ALL = new Set(['boundary', 'paddocks', 'tracks', 'buildings', 'pipes', 'tanks', 'troughs', 'gates', 'fences']);
const apply = (choice: LayerChoice, change: LayerChoice): LayerChoice => ({ layers: { ...choice.layers, ...change.layers }, groupsOff: { ...choice.groupsOff, ...change.groupsOff } });
const start = openingChoice(NOTHING_CHOSEN, []);

describe('layer groups on the map', () => {
  it('switches a group off and back on with the same layers', () => {
    const picked = apply(apply(start, tickLayer(start, 'pipes')), tickLayer(start, 'tanks'));
    expect(groupIsOn(picked, 'Water', ALL)).toBe(true);
    const off = apply(picked, switchGroup(picked, 'Water', ALL));
    expect(groupIsOn(off, 'Water', ALL)).toBe(false);
    expect([...shownLayers(off)]).not.toContain('pipes');
    expect(layerIsTicked(off, 'pipes')).toBe(true);
    const on = apply(off, switchGroup(off, 'Water', ALL));
    expect([shownLayers(on).has('pipes'), shownLayers(on).has('tanks'), shownLayers(on).has('troughs')]).toEqual([true, true, false]);
  });

  it('turns on every layer of a group that has none ticked', () => {
    expect(groupIsOn(start, 'Water', ALL)).toBe(false);
    const on = apply(start, switchGroup(start, 'Water', ALL));
    expect(['pipes', 'tanks', 'troughs'].every((key) => shownLayers(on).has(key))).toBe(true);
    expect(on.layers).not.toHaveProperty('pumps');
  });

  it('ticking a layer in a group that is off switches the group on; unticking leaves it off', () => {
    const off = apply(start, switchGroup(start, 'Farm', ALL));
    expect(shownLayers(off).has('paddocks')).toBe(false);
    const unticked = apply(off, tickLayer(off, 'tracks'));
    expect(groupIsOn(unticked, 'Farm', ALL)).toBe(false);
    const ticked = apply(unticked, tickLayer(unticked, 'tracks'));
    expect(shownLayers(ticked).has('tracks')).toBe(true);
  });

  it('keeps the farm boundary on whatever the group does', () => {
    expect(shownLayers(apply(start, switchGroup(start, 'Farm', ALL))).has('boundary')).toBe(true);
    expect(groupIsOn(start, 'Farm', new Set(['boundary']))).toBe(false);
  });

  it("shows a job's own layers even when their group was left off, and only those", () => {
    const kept: LayerChoice = { layers: { fences: true, gates: false }, groupsOff: { 'Fences and stock': true } };
    const job = shownLayers(openingChoice(kept, ['gates'] as ShownKey[]));
    expect([job.has('gates'), job.has('fences')]).toEqual([true, false]);
    expect(shownLayers(openingChoice(kept, [])).has('gates')).toBe(false);
  });

  it('opens a planting job with its own year only', () => {
    const job = shownLayers(openingChoice({ layers: { 'planting-2025': true, 'planting-2026': true }, groupsOff: {} }, ['planting-2027', 'gullies']));
    expect([...job].filter((key) => key.startsWith('planting'))).toEqual(['planting-2027']);
  });
});

describe('remembering the choice', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } });
  });
  it('adds each change to what was kept', () => {
    keepChoice({ layers: { pipes: true }, groupsOff: {} });
    keepChoice({ layers: { tanks: true }, groupsOff: { Water: true } });
    expect(keptChoice()).toEqual({ layers: { pipes: true, tanks: true }, groupsOff: { Water: true } });
  });
  it('starts fresh when what was kept is broken or blocked', () => {
    store.set('farm-map-choice', '{"layers":5}');
    expect(keptChoice()).toEqual(NOTHING_CHOSEN);
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    expect(keptChoice()).toEqual(NOTHING_CHOSEN);
    expect(() => keepChoice(NOTHING_CHOSEN)).not.toThrow();
  });
});
