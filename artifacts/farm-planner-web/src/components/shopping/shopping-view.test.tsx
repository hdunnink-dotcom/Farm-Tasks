import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShoppingItem } from '@workspace/api-client-react';
import { ShoppingView } from './shopping-view';

const item = (id: string, over: Partial<ShoppingItem> = {}): ShoppingItem => ({
  id, name: id, amount: '', shop: '', neededBy: '', by: '', note: '', status: 'needed', productId: '', unit: '', checkPortal: false,
  taskId: '', taskName: '', addedByName: 'Lou', mine: false, orderedAt: null, boughtAt: null, boughtByName: '', ...over,
});
const ITEMS = [
  item('Nails', { amount: '2 boxes', shop: 'Hardware', by: '2027-01-08', taskId: 't1', taskName: 'Fix the gate', note: 'Galvanised' }),
  item('Sea tonic', { productId: 'p1', unit: 'L', checkPortal: true }),
  item('Tape', { status: 'bought', boughtAt: '2027-01-05T00:00:00Z', boughtByName: 'Kit' }),
];

function setup(extra: Partial<Parameters<typeof ShoppingView>[0]> = {}) {
  const props = {
    items: ITEMS, shops: ['Hardware', 'Farm shop'], products: ['Sea tonic'], canShop: true, today: '2027-01-05', isWaiting: () => false,
    onAdd: vi.fn(), onMark: vi.fn(), onChange: vi.fn(async () => undefined), ...extra,
  };
  render(<ShoppingView {...props} />);
  return props;
}
const row = (id: string) => screen.getByTestId(`shopping-${id}`);
const more = (id: string) => fireEvent.click(within(row(id)).getByRole('button', { name: `More for ${id}` }));

describe('ShoppingView', () => {
  afterEach(cleanup);

  it('shows what to buy with its amount, day, job, note and who added it', () => {
    setup();
    for (const text of ['Nails', '2 boxes', 'by Fri, 8 Jan', 'Fix the gate', 'Galvanised', 'Lou']) expect(row('Nails').textContent).toContain(text);
    expect(row('Sea tonic').textContent).toContain('Check the BioGro portal first');
    expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual(['Shopping list', 'Hardware', 'Anywhere', 'Bought today']);
  });

  it('ticks something off with one tap, and puts it back', () => {
    const props = setup();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bought Nails' }));
    expect(props.onMark).toHaveBeenCalledWith(ITEMS[0], 'bought', null);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bought Tape' }));
    expect(props.onMark).toHaveBeenLastCalledWith(ITEMS[2], 'needed', null);
  });

  it('asks how much of a stock product came in, and takes no for an answer', () => {
    const props = setup();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bought Sea tonic' }));
    expect(props.onMark).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('How much did you buy? (L)'), { target: { value: '-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Bought' }));
    expect(screen.getByRole('alert').textContent).toBe('The amount is a number, 0 or more.');
    fireEvent.change(screen.getByLabelText('How much did you buy? (L)'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Bought' }));
    expect(props.onMark).toHaveBeenLastCalledWith(ITEMS[1], 'bought', 20);
  });

  it('leaves the count alone when the amount stays empty', () => {
    const props = setup();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bought Sea tonic' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bought' }));
    expect(props.onMark).toHaveBeenCalledWith(ITEMS[1], 'bought', null);
  });

  it('adds something with only a name, or with everything', () => {
    const props = setup();
    expect((screen.getByLabelText('Amount').closest('details') as HTMLDetailsElement).open).toBe(false);
    fireEvent.change(screen.getByLabelText('What to buy'), { target: { value: '  Rope ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(props.onAdd).toHaveBeenCalledWith({ name: 'Rope', amount: '', shop: '', neededBy: '', note: '' });
    expect((screen.getByLabelText('What to buy') as HTMLInputElement).value).toBe('');
    for (const [label, value] of [['What to buy', 'Hose'], ['Amount', '30 m'], ['Shop', 'Hardware'], ['Needed by', '2027-01-09'], ['Note', 'Blue']]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(props.onAdd).toHaveBeenLastCalledWith({ name: 'Hose', amount: '30 m', shop: 'Hardware', neededBy: '2027-01-09', note: 'Blue' });
  });

  it('marks something ordered, changes it, and takes it off', async () => {
    const props = setup();
    expect(within(row('Nails')).queryByRole('button', { name: 'Ordered' })).toBeNull();
    more('Nails');
    fireEvent.click(within(row('Nails')).getByRole('button', { name: 'Ordered' }));
    expect(props.onMark).toHaveBeenLastCalledWith(ITEMS[0], 'ordered', null);
    more('Nails');
    fireEvent.click(within(row('Nails')).getByRole('button', { name: 'Take off' }));
    expect(props.onMark).toHaveBeenLastCalledWith(ITEMS[0], 'removed', null);
    more('Nails');
    fireEvent.click(within(row('Nails')).getByRole('button', { name: 'Change' }));
    fireEvent.change(within(row('Nails')).getByLabelText('Amount'), { target: { value: '3 boxes' } });
    fireEvent.click(within(row('Nails')).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(props.onChange).toHaveBeenCalledWith('Nails', { name: 'Nails', amount: '3 boxes', shop: 'Hardware', neededBy: '', note: 'Galvanised' }));
    await waitFor(() => expect(within(row('Nails')).queryByRole('button', { name: 'Save' })).toBeNull());
  });

  it('lets crew change and take off only what they added', () => {
    setup({ canShop: false, items: [ITEMS[0], item('Rope', { mine: true })] });
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(within(row('Nails')).queryAllByRole('button')).toHaveLength(0);
    more('Rope');
    expect(within(row('Rope')).getAllByRole('button').map((button) => button.textContent)).toEqual(['', 'Change', 'Take off']);
    expect(screen.getByLabelText('What to buy')).toBeTruthy();
  });

  it('says what still waits for signal, and when there is nothing to buy', () => {
    setup({ items: [ITEMS[0]], isWaiting: (id) => id === 'Nails' });
    expect(row('Nails').textContent).toContain('Waiting for signal');
    cleanup();
    setup({ items: [] });
    expect(screen.getByText('Nothing to buy.')).toBeTruthy();
  });
});
