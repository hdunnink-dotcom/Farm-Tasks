import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { defaultSprayRules } from '@workspace/planner-rules';
import { SpraySetupView } from './spray-setup-view';
import { TEST_STOCK, testProduct } from './spray-test-data';

function show(extra: Partial<Parameters<typeof SpraySetupView>[0]> = {}) {
  const props = {
    products: TEST_STOCK.slice(0, 3), rules: defaultSprayRules().slice(0, 2),
    onSaveProducts: vi.fn(async () => undefined), onSaveRules: vi.fn(async () => undefined),
    onImport: vi.fn(async () => ({ added: 2, updated: 1, products: TEST_STOCK })), ...extra,
  };
  render(<SpraySetupView {...props} />);
  return props;
}

describe('SpraySetupView', () => {
  afterEach(cleanup);

  it('edits a product and saves the stock list', async () => {
    const props = show();
    fireEvent.change(screen.getByLabelText('Tags for Copper powder'), { target: { value: 'copper, fungicide ' } });
    fireEvent.change(screen.getByLabelText('Copper % in Copper powder'), { target: { value: '50' } });
    fireEvent.click(screen.getByLabelText('BioGro approved: Sea tonic'));
    fireEvent.click(screen.getByLabelText('Hide Fish brew'));
    fireEvent.click(screen.getByRole('button', { name: 'Save stock list' }));
    await waitFor(() => expect(props.onSaveProducts).toHaveBeenCalled());
    const saved = vi.mocked(props.onSaveProducts).mock.calls[0][0];
    expect(saved.find((product: { id: string }) => product.id === 'p3')).toMatchObject({ tags: ['copper', 'fungicide'], copperFraction: 0.5 });
    expect(saved.find((product: { id: string }) => product.id === 'p1')).toMatchObject({ approved: false });
    expect(saved.find((product: { id: string }) => product.id === 'p2')).toMatchObject({ hidden: true });
  });

  it('sets a pH measured on the farm and the instructions', async () => {
    const props = show();
    fireEvent.change(screen.getByLabelText('pH of Sea tonic'), { target: { value: '4 to 5' } });
    fireEvent.change(screen.getByLabelText('How to use Sea tonic'), { target: { value: 'Shake first.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save stock list' }));
    await waitFor(() => expect(props.onSaveProducts).toHaveBeenCalled());
    const saved = vi.mocked(props.onSaveProducts).mock.calls[0][0];
    expect(saved[0]).toMatchObject({ phLow: 4, phHigh: 5, phNote: 'Filled in on the farm.', howTo: 'Shake first.' });
    expect(saved[1].phNote).toBeUndefined();
  });

  it('adds a product by hand', async () => {
    const props = show();
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    fireEvent.change(screen.getByLabelText('Name of new product'), { target: { value: 'Nettle tea' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save stock list' }));
    await waitFor(() => expect(props.onSaveProducts).toHaveBeenCalled());
    expect(vi.mocked(props.onSaveProducts).mock.calls[0][0]).toHaveLength(4);
    expect(vi.mocked(props.onSaveProducts).mock.calls[0][0][3]).toMatchObject({ name: 'Nettle tea', unit: 'L', approved: false, hidden: false });
  });

  it('loads the stock list from the input register and says what changed', async () => {
    const props = show();
    fireEvent.click(screen.getByRole('button', { name: 'Load from input register' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('2 added and 1 updated from the input register.'));
    expect(props.onImport).toHaveBeenCalled();
    expect(screen.getByLabelText('Tags for Borozinc')).toBeTruthy();
  });

  it('edits, turns off, adds and removes rules', async () => {
    const props = show();
    fireEvent.change(screen.getByLabelText('Days for rule 2'), { target: { value: '14' } });
    fireEvent.click(screen.getByLabelText('Rule 1 on'));
    fireEvent.click(screen.getByRole('button', { name: 'Add rule' }));
    fireEvent.change(screen.getByLabelText('Message for rule 3'), { target: { value: 'No fish on the citrus.' } });
    fireEvent.change(screen.getByLabelText('Kind of rule 3'), { target: { value: 'not-on' } });
    fireEvent.change(screen.getByLabelText('Products for rule 3'), { target: { value: 'fish' } });
    fireEvent.change(screen.getByLabelText('Places for rule 3'), { target: { value: 'citrus' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save rules' }));
    await waitFor(() => expect(props.onSaveRules).toHaveBeenCalled());
    const saved = vi.mocked(props.onSaveRules).mock.calls[0][0];
    expect(saved[0].on).toBe(false);
    expect(saved[1].days).toBe(14);
    expect(saved[2]).toMatchObject({ kind: 'not-on', message: 'No fish on the citrus.', tagsA: ['fish'], places: ['citrus'], on: true });
  });

  it('will not save a rule with no message', async () => {
    const props = show();
    fireEvent.click(screen.getByRole('button', { name: 'Add rule' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save rules' }));
    expect(screen.getByRole('alert').textContent).toBe('Every rule needs a message the crew will see.');
    expect(props.onSaveRules).not.toHaveBeenCalled();
  });

  it('shows the farm rates one per line and saves the edited rates', async () => {
    const rated = testProduct('r1', 'Leaf feed', ['seaweed'], { rates: [{ label: '', amount: 2, unit: 'L' }, { label: 'apples', amount: 3, unit: 'L' }] });
    const props = show({ products: [rated] });
    const box = screen.getByLabelText('Rates for Leaf feed') as HTMLTextAreaElement;
    expect(box.value).toBe('2 L/100 L\n3 L/100 L apples');
    fireEvent.change(box, { target: { value: '1.5 L/100 L olives\n200 mL/20 L knapsack\nLabel rate' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save stock list' }));
    await waitFor(() => expect(props.onSaveProducts).toHaveBeenCalled());
    expect(vi.mocked(props.onSaveProducts).mock.calls[0][0][0].rates).toEqual([
      { label: 'olives', amount: 1.5, unit: 'L' },
      { label: 'knapsack (200 mL in 20 L)', amount: 1000, unit: 'mL' },
    ]);
  });

  it('sets a rule to an orange check and a season, and checks the dates', async () => {
    const props = show();
    expect((screen.getByLabelText('Level of rule 1') as HTMLSelectElement).value).toBe('danger');
    fireEvent.change(screen.getByLabelText('Level of rule 1'), { target: { value: 'caution' } });
    fireEvent.change(screen.getByLabelText('Kind of rule 1'), { target: { value: 'season' } });
    fireEvent.change(screen.getByLabelText('From for rule 1'), { target: { value: '13-40' } });
    fireEvent.change(screen.getByLabelText('To for rule 1'), { target: { value: '12-15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save rules' }));
    expect(screen.getByRole('alert').textContent).toBe('Season dates are month and day, like 11-15.');
    fireEvent.change(screen.getByLabelText('From for rule 1'), { target: { value: '11-15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save rules' }));
    await waitFor(() => expect(props.onSaveRules).toHaveBeenCalled());
    expect(vi.mocked(props.onSaveRules).mock.calls[0][0][0]).toMatchObject({ kind: 'season', level: 'caution', from: '11-15', to: '12-15' });
  });
});
