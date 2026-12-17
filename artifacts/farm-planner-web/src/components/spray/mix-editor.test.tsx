import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MixItem } from '@workspace/api-client-react';
import { MixEditor } from './mix-editor';
import { TEST_STOCK, testLine } from './spray-test-data';

let latest: MixItem[] = [];
function Harness({ start = [], notes = '' }: { start?: MixItem[]; notes?: string }) {
  const [mix, setMix] = useState<MixItem[]>(start);
  latest = mix;
  return <MixEditor value={mix} onChange={(next) => { latest = next; setMix(next); }} products={TEST_STOCK} notes={notes} />;
}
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
});
