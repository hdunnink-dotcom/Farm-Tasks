import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RecordSheet } from './record-sheet';
import { testLine } from './spray-test-data';
import { testJob } from '@/components/plan/plan-test-data';
import { testPlace } from '@/components/place-test-data';

const places = [testPlace('o1', 'Orchards', 'Apple block'), testPlace('o2', 'Orchards', 'Pear block')];
const items = [testLine('m1', 'p1', 'Sea tonic', 2, 'L'), testLine('m2', 'p3', 'Copper powder', 90, 'g')];

function show(extra: Partial<Parameters<typeof RecordSheet>[0]> = {}) {
  const onSave = vi.fn();
  render(<RecordSheet task={testJob('j1', { placeIds: ['o1', 'o2'] })} items={items} warnings={[]} checked={false}
    tankLitres={40} tanks={2} blocksInfo={[{ placeId: 'o2', crop: 'Pears', areaHa: 0.1 }]} places={places} date="2026-12-17"
    onSave={onSave} onClose={vi.fn()} {...extra} />);
  return onSave;
}
const litres = (place: string) => screen.getByLabelText(`Litres on ${place}`) as HTMLInputElement;
const totals = (placeId: string) => screen.getByTestId(`block-totals-${placeId}`).textContent;

describe('RecordSheet', () => {
  afterEach(cleanup);

  it('starts with the tanks mixed, split evenly over the blocks, with the totals for each block', () => {
    show();
    expect((screen.getByLabelText('Tanks') as HTMLInputElement).value).toBe('2');
    expect(litres('Apple block').value).toBe('40');
    expect(litres('Pear block').value).toBe('40');
    expect(totals('o1')).toContain('Sea tonic 800 mL');
    expect(totals('o1')).toContain('Copper powder 36 g');
  });

  it('splits again when the tank count changes, and follows a block edited by hand', () => {
    show();
    fireEvent.change(screen.getByLabelText('Tanks'), { target: { value: '3' } });
    expect(litres('Apple block').value).toBe('60');
    fireEvent.change(litres('Pear block'), { target: { value: '25' } });
    expect(totals('o2')).toContain('Copper powder 22.5 g');
  });

  it('saves the record with batches, weather and equipment, and crop and area remembered for the block', () => {
    const onSave = show();
    fireEvent.change(screen.getByLabelText('Batch for Sea tonic'), { target: { value: ' B42 ' } });
    fireEvent.change(screen.getByLabelText('Weather'), { target: { value: 'Dry, light wind' } });
    fireEvent.change(screen.getByLabelText('Equipment'), { target: { value: '100 L tank with handgun' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save record' }));
    expect(onSave).toHaveBeenCalledWith({
      taskId: 'j1', date: '2026-12-17', tankLitres: 40, tanks: 2,
      blocks: [
        { placeId: 'o1', name: 'Apple block', litres: 40, crop: '', areaHa: null },
        { placeId: 'o2', name: 'Pear block', litres: 40, crop: 'Pears', areaHa: 0.1 },
      ],
      products: [
        { productId: 'p1', name: 'Sea tonic', amount: 2, unit: 'L', batch: 'B42' },
        { productId: 'p3', name: 'Copper powder', amount: 90, unit: 'g', batch: '' },
      ],
      weather: 'Dry, light wind', equipment: '100 L tank with handgun', warnings: [], checkedWithHarnold: false,
    });
  });

  it('needs the Checked with Harnold tick when the mix had a warning', () => {
    const onSave = show({ warnings: [{ ruleId: 'x', message: 'Never mix copper and lime sulphur.', level: 'danger' }] });
    expect(screen.getByTestId('record-warnings').textContent).toContain('Never mix copper and lime sulphur.');
    expect(screen.getByTestId('record-warnings').getAttribute('data-level')).toBe('danger');
    fireEvent.click(screen.getByRole('button', { name: 'Save record' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Tick Checked with Harnold to save this record.');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Checked with Harnold' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save record' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ warnings: ['Never mix copper and lime sulphur.'], checkedWithHarnold: true }));
  });

  it('keeps the tick from the mix panel', () => {
    const onSave = show({ warnings: [{ ruleId: 'y', message: 'A warning.', level: 'caution' }], checked: true });
    fireEvent.click(screen.getByRole('button', { name: 'Save record' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ checkedWithHarnold: true }));
  });

  it('asks for the litres when none are put in', () => {
    const onSave = show();
    fireEvent.change(litres('Apple block'), { target: { value: '0' } });
    fireEvent.change(litres('Pear block'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save record' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Put in the litres sprayed on each block.');
  });
});
