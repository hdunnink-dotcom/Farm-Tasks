import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MixItem, SavedMix } from '@workspace/api-client-react';
import { MixEditor } from './mix-editor';
import { TEST_STOCK, testLine, testProduct } from './spray-test-data';

let latest: MixItem[] = [];
let linked = '';
type Extra = Partial<Parameters<typeof MixEditor>[0]>;
function Harness({ start = [], notes = '', extra = {} }: { start?: MixItem[]; notes?: string; extra?: Extra }) {
  const [mix, setMix] = useState<MixItem[]>(start);
  const [mixId, setMixId] = useState('');
  latest = mix;
  linked = mixId;
  return <MixEditor value={mix} onChange={(next) => { latest = next; setMix(next); }} products={TEST_STOCK} notes={notes}
    mixId={mixId} onMixIdChange={(id) => { linked = id; setMixId(id); }} {...extra} />;
}
const RATED = [...TEST_STOCK, testProduct('r1', 'Leaf feed', ['seaweed'], { rates: [{ label: 'apples', amount: 3, unit: 'L' }, { label: 'olives', amount: 1.5, unit: 'L' }] })];
const SAVED: SavedMix = { id: 'mix-olive', name: 'Olive foliar', notes: '', items: [testLine('s1', 'p1', 'Sea tonic', 2, 'L'), testLine('s2', 'p2', 'Fish brew', 1, 'L')], updatedAt: '2026-12-17T00:00:00.000Z' };
const names = () => latest.map((item) => item.name);

describe('MixEditor', () => {
  afterEach(() => { cleanup(); latest = []; });

  it('adds a product from stock and links it', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    fireEvent.change(screen.getByLabelText('Product 1'), { target: { value: 'Fish brew' } });
    fireEvent.change(screen.getByLabelText('Amount 1 per 100 L'), { target: { value: '1.5' } });
    expect(latest).toEqual([expect.objectContaining({ name: 'Fish brew', productId: 'p2', amount: 1.5, unit: 'L' })]);
  });

  it('keeps a typed product that is not in stock, with no link', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    fireEvent.change(screen.getByLabelText('Product 1'), { target: { value: 'Nettle tea' } });
    expect(latest[0]).toMatchObject({ name: 'Nettle tea', productId: '' });
  });

  it('shows the stock to tap as soon as a product is added, with the farm rate', () => {
    render(<Harness extra={{ products: RATED, places: [{ id: 'o9', name: 'Olive grove', group: 'Orchards' }] }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    const row = screen.getByRole('button', { name: /^Leaf feed/ });
    expect(row.textContent).toContain('1.5 L per 100 L');
    fireEvent.click(row);
    expect(latest[0]).toMatchObject({ name: 'Leaf feed', productId: 'r1', amount: 1.5 });
    expect(screen.queryByTestId('stock-list')).toBeNull();
  });

  it('marks in the list what can go in with the rest of the mix', () => {
    render(<Harness start={[testLine('m1', 'p2', 'Fish brew', 1, 'L')]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    expect(screen.getByRole('button', { name: /^Sulphur dust/ }).textContent).toContain('Keep apart');
    expect(screen.getByRole('button', { name: /^Sea tonic/ }).textContent).toContain('Can go in');
    expect(screen.getByRole('button', { name: /^Copper powder/ }).textContent).toContain('Check first');
  });

  it('gives no advice against the line being changed itself', () => {
    render(<Harness start={[testLine('m1', 'p2', 'Fish brew', 1, 'L')]} />);
    fireEvent.focus(screen.getByLabelText('Product 1'));
    expect(within(screen.getByTestId('stock-list')).getByRole('button', { name: /^Fish brew/ }).textContent).not.toContain('Check first');
  });

  it('narrows the stock while typing and closes at the amount', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    fireEvent.change(screen.getByLabelText('Product 1'), { target: { value: 'fish' } });
    expect(within(screen.getByTestId('stock-list')).getAllByRole('listitem').map((row) => row.textContent)).toEqual([expect.stringContaining('Fish brew')]);
    fireEvent.change(screen.getByLabelText('Product 1'), { target: { value: 'Nettle tea' } });
    expect(screen.getByTestId('stock-list').textContent).toContain('kept as you typed it');
    fireEvent.focus(screen.getByLabelText('Amount 1 per 100 L'));
    expect(screen.queryByTestId('stock-list')).toBeNull();
  });

  it('points to the stock page when no products are loaded', () => {
    render(<Harness extra={{ products: [] }} />);
    expect(screen.getByTestId('no-stock').querySelector('a')?.getAttribute('href')).toBe('/spray-setup');
  });

  it('moves lines up and down and removes them', () => {
    render(<Harness start={[testLine('a', 'p1', 'Sea tonic', 2, 'L'), testLine('b', 'p2', 'Fish brew', 1, 'L'), testLine('c', 'p6', 'Borozinc', 200, 'mL')]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move Borozinc up' }));
    expect(names()).toEqual(['Sea tonic', 'Borozinc', 'Fish brew']);
    fireEvent.click(screen.getByRole('button', { name: 'Move Sea tonic down' }));
    expect(names()).toEqual(['Borozinc', 'Sea tonic', 'Fish brew']);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Sea tonic' }));
    expect(names()).toEqual(['Borozinc', 'Fish brew']);
  });

  it('reads the mix from the notes and links stock by name', () => {
    render(<Harness notes={'Spray the apples.\nMIX PER 100 L\n- 2 L sea tonic\n- 90 g Copper powder\n\nThen rinse.'} />);
    fireEvent.click(screen.getByRole('button', { name: 'Read from notes' }));
    expect(latest).toEqual([
      expect.objectContaining({ name: 'Sea tonic', productId: 'p1', amount: 2, unit: 'L' }),
      expect.objectContaining({ name: 'Copper powder', productId: 'p3', amount: 90, unit: 'g' }),
    ]);
  });

  it('only offers Read from notes when the notes have a mix', () => {
    render(<Harness notes="Mow the orchard." />);
    expect(screen.queryByRole('button', { name: 'Read from notes' })).toBeNull();
  });

  it('shows the warnings for the mix as Harnold builds it', () => {
    render(<Harness start={[testLine('a', 'p3', 'Copper powder', 90, 'g'), testLine('b', 'p4', 'Lime sulphur', 2, 'L')]} />);
    expect(screen.getByTestId('mix-editor-warnings').textContent).toContain('Never mix copper and lime sulphur.');
  });

  it('shows a red stop for sulphur with fish and an orange check for sulphur with seaweed', () => {
    render(<Harness start={[testLine('a', 'p8', 'Sulphur dust', 300, 'g'), testLine('b', 'p2', 'Fish brew', 1, 'L'), testLine('c', 'p1', 'Sea tonic', 2, 'L')]} />);
    const levels = Array.from(screen.getByTestId('mix-editor-warnings').querySelectorAll('li')).map((line) => `${line.getAttribute('data-level')} ${line.textContent}`);
    expect(levels).toContain('danger !Never mix Microthiol with Biomarinus fish (fish oil, label).');
    expect(levels.some((line) => line.startsWith('caution') && line.includes('jar test first'))).toBe(true);
  });

  it('gives an orange check when Harnold adds the same stock product twice', () => {
    render(<Harness start={[testLine('a', 'p2', 'Fish brew', 1, 'L'), testLine('b', 'p2', 'Fish brew hydrolysate', 1, 'L')]} />);
    const line = screen.getByTestId('mix-editor-warnings').querySelector('li[data-level="caution"]');
    expect(line?.textContent).toContain('Fish brew is in the mix twice. Check the rate.');
  });

  it('warns about the job places and day', () => {
    render(<Harness start={[testLine('a', 'p1', 'Sea tonic', 2, 'L')]} extra={{ places: [{ id: 'o9', name: 'Olive grove', group: 'Orchards' }], date: '2026-12-01' }} />);
    expect(screen.getByTestId('mix-editor-warnings').textContent).toContain('No sprays on olives while they flower');
  });

  it('fills the amount from the farm rate for the job places when a stock product is picked', () => {
    render(<Harness extra={{ products: RATED, places: [{ id: 'o9', name: 'Olive grove', group: 'Orchards' }] }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    fireEvent.change(screen.getByLabelText('Product 1'), { target: { value: 'Leaf feed' } });
    expect(latest[0]).toMatchObject({ productId: 'r1', amount: 1.5, unit: 'L' });
  });

  it('keeps an amount Harnold already typed', () => {
    render(<Harness start={[testLine('a', '', 'Leaf', 4, 'L')]} extra={{ products: RATED }} />);
    fireEvent.change(screen.getByLabelText('Product 1'), { target: { value: 'Leaf feed' } });
    expect(latest[0]).toMatchObject({ productId: 'r1', amount: 4 });
  });

  it('uses a saved mix and links the job to it', () => {
    render(<Harness extra={{ savedMixes: [SAVED] }} />);
    fireEvent.change(screen.getByLabelText('Use a saved mix'), { target: { value: 'mix-olive' } });
    expect(names()).toEqual(['Sea tonic', 'Fish brew']);
    expect(linked).toBe('mix-olive');
    expect(screen.getByTestId('mix-link').textContent).toContain('Olive foliar');
  });

  it('saves the mix under a name and links the job to it', async () => {
    const onSaveMix = vi.fn(async (name: string, items: MixItem[]) => ({ ...SAVED, id: 'mix-new', name, items }));
    render(<Harness start={[testLine('a', 'p1', 'Sea tonic', 2, 'L')]} extra={{ onSaveMix }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save as a mix' }));
    fireEvent.change(screen.getByLabelText('Mix name'), { target: { value: ' Olive foliar ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save mix' }));
    await vi.waitFor(() => expect(linked).toBe('mix-new'));
    expect(onSaveMix).toHaveBeenCalledWith('Olive foliar', [expect.objectContaining({ name: 'Sea tonic' })]);
  });
});
