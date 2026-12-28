import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShownKey } from './shown-layers';
import { groupIsOn, keepChoice, keptChoice, layerIsTicked, NOTHING_CHOSEN, openingChoice, openQuickView, quickView, shownLayers, switchGroup, tickLayer, type LayerChoice } from './map-layer-choice';

const ALL = new Set(['boundary', 'paddocks', 'tracks', 'buildings', 'pipes', 'tanks', 'troughs', 'gates', 'fences']);
const apply = (choice: LayerChoice, change: LayerChoice): LayerChoice => ({ layers: { ...choice.layers, ...change.layers }, groupsOff: { ...choice.groupsOff, ...change.groupsOff } });
const start = openingChoice(NOTHING_CHOSEN, []);

describe('layer groups on the map', () => {
  it('switches a group off and back on with the same layers', () => {
    const picked = apply(apply(start, tickLayer(start, 'pipes')), tickLayer(start, 'tanks'));
    expect(groupIsOn(picked, 'Water supply and services', ALL)).toBe(true);
    const off = apply(picked, switchGroup(picked, 'Water supply and services', ALL));
    expect(groupIsOn(off, 'Water supply and services', ALL)).toBe(false);
    expect([...shownLayers(off)]).not.toContain('pipes');
    expect(layerIsTicked(off, 'pipes')).toBe(true);
    const on = apply(off, switchGroup(off, 'Water supply and services', ALL));
    expect([shownLayers(on).has('pipes'), shownLayers(on).has('tanks'), shownLayers(on).has('troughs')]).toEqual([true, true, false]);
  });

  it('turns on every layer of a group that has none ticked', () => {
    expect(groupIsOn(start, 'Water supply and services', ALL)).toBe(false);
    const on = apply(start, switchGroup(start, 'Water supply and services', ALL));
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
    keepChoice({ layers: { tanks: true }, groupsOff: { 'Water supply and services': true } });
    expect(keptChoice()).toEqual({ layers: { pipes: true, tanks: true }, groupsOff: { 'Water supply and services': true } });
  });
  it('keeps showing the same after the groups got new names', () => {
    store.set('farm-map-choice', JSON.stringify({ layers: { pipes: true, weeds: true, 'fence-work': true, 'planting-2025': true, gates: true }, groupsOff: { Water: true, Gullies: true, 'Fences and stock': true } }));
    const shown = shownLayers(keptChoice());
    expect(['pipes', 'weeds', 'fence-work', 'gates', 'gullies'].filter((key) => shown.has(key))).toEqual([]);
    expect(shown.has('planting-2025')).toBe(true);
    // Switching the group on again brings the old ticks back, and the next change is kept under the new names.
    expect(shownLayers(apply(keptChoice(), switchGroup(keptChoice(), 'Water supply and services', ALL))).has('pipes')).toBe(true);
    keepChoice({ layers: {}, groupsOff: { 'Fences and stock': false } });
    keepChoice({ layers: { 'fence-work': true }, groupsOff: {} });
    expect(shownLayers(keptChoice()).has('fence-work')).toBe(true);
  });
  it('starts fresh when what was kept is broken or blocked', () => {
    store.set('farm-map-choice', '{"layers":5}');
    expect(keptChoice()).toEqual(NOTHING_CHOSEN);
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    expect(keptChoice()).toEqual(NOTHING_CHOSEN);
    expect(() => keepChoice(NOTHING_CHOSEN)).not.toThrow();
  });
});

describe('quick views', () => {
  const available = new Set(['boundary', 'paddocks', 'gullies', 'ponds', 'streams', 'wet', 'wetland-2027', 'wetland-2028', 'pipes', 'digger', 'power', 'gates', 'fences', 'planting-2027']);
  const pick = (label: string, from = start) => apply(from, quickView(label, available));
  const shown = (choice: LayerChoice) => [...shownLayers(choice)].filter((key) => available.has(key)).sort();
  it('shows only what the view is for, whatever was on or off before', () => {
    const messy: LayerChoice = { layers: { 'planting-2027': true, gates: true }, groupsOff: { 'Streams and ponds': true } };
    expect(shown(pick('Streams and wetlands', messy))).toEqual(['boundary', 'gullies', 'ponds', 'streams', 'wet', 'wetland-2027']);
    expect(shown(pick('Digger day', messy))).toEqual(['boundary', 'digger', 'gullies', 'pipes', 'ponds', 'power', 'streams', 'wetland-2027']);
    expect(shown(pick('Fencing', messy))).toEqual(['boundary', 'fences', 'gates', 'paddocks']);
  });
  it('goes back to the start with Everyday, and says which view is on', () => {
    expect(shown(pick('Everyday', pick('Fencing')))).toEqual(shown(start));
    expect(openQuickView(start, available)).toBe('Everyday');
    expect(openQuickView(pick('Water supply'), available)).toBe('Water supply');
    expect(openQuickView(apply(start, tickLayer(start, 'pipes')), available)).toBe('');
  });
});
