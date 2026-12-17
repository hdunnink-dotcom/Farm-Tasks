import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StockFlag, StockItem } from '@workspace/api-client-react';
import { StockView } from './stock-view';

const ITEMS: StockItem[] = [
  { productId: 'p1', name: 'Sea tonic', unit: 'L', onHand: 12.5, lowAt: 5, low: false },
  { productId: 'p3', name: 'Copper powder', unit: 'kg', onHand: 1, lowAt: 2, low: true },
  { productId: 'p2', name: 'Fish brew', unit: 'L', onHand: null, lowAt: null, low: false },
];
const FLAG: StockFlag = { id: 'f1', productId: 'p3', productName: 'Copper powder', status: 'needed', note: 'Last bag', raisedByName: 'Kit', source: 'crew', createdAt: '2026-12-16T21:00:00.000Z', orderedAt: null };

function setup(extra: Partial<Parameters<typeof StockView>[0]> = {}) {
  const props = {
    items: ITEMS, flags: [FLAG], isHarnold: false,
    onLow: vi.fn(async () => undefined), onSet: vi.fn(async () => undefined),
    onOrdered: vi.fn(async () => undefined), onArrived: vi.fn(async () => undefined), onClose: vi.fn(async () => undefined),
    ...extra,
  };
  render(<StockView {...props} />);
  return props;
}
const row = (id: string) => screen.getByTestId(`stock-row-${id}`);

describe('StockView', () => {
  afterEach(cleanup);

  it('shows each product with its count and a red Low mark', () => {
    setup();
    expect(row('p1').textContent).toContain('Sea tonic');
    expect(row('p1').textContent).toContain('12.5 L');
    expect(row('p2').textContent).toContain('Not counted');
    expect(within(row('p3')).getByText('Low').getAttribute('data-level')).toBe('danger');
    expect(within(row('p1')).queryByText('Low')).toBeNull();
  });

  it('lets the crew say a product is running low with a note', async () => {
    const props = setup();
    fireEvent.click(within(row('p1')).getByRole('button', { name: 'Running low' }));
    fireEvent.change(screen.getByLabelText('Note for Harnold'), { target: { value: 'One drum left' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(props.onLow).toHaveBeenCalledWith('p1', 'One drum left'));
    await waitFor(() => expect(screen.queryByLabelText('Note for Harnold')).toBeNull());
  });

  it('shows the server problem when running low can not be sent', async () => {
    setup({ onLow: vi.fn(async () => { throw new Error('Could not tell Harnold. Try again.'); }) });
    fireEvent.click(within(row('p1')).getByRole('button', { name: 'Running low' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Could not tell Harnold. Try again.');
  });

  it('shows a product already on the To order list instead of the button', () => {
    setup();
    expect(within(row('p3')).queryByRole('button', { name: 'Running low' })).toBeNull();
    expect(row('p3').textContent).toContain('On the To order list');
  });

  it('finds a product by name', () => {
    setup();
    fireEvent.change(screen.getByLabelText('Find a product'), { target: { value: 'fish' } });
    expect(screen.queryByTestId('stock-row-p1')).toBeNull();
    expect(screen.getByTestId('stock-row-p2')).toBeTruthy();
  });

  it('lets Harnold set the count and low level, an empty box meaning not set', async () => {
    const props = setup({ isHarnold: true });
    fireEvent.click(within(row('p2')).getByRole('button', { name: 'Count' }));
    fireEvent.change(screen.getByLabelText('On hand (L)'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Low at (L)'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(props.onSet).toHaveBeenCalledWith('p2', { onHand: 20, lowAt: null }));
  });

  it('refuses a count below 0', () => {
    const props = setup({ isHarnold: true });
    fireEvent.click(within(row('p1')).getByRole('button', { name: 'Count' }));
    fireEvent.change(screen.getByLabelText('On hand (L)'), { target: { value: '-2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert').textContent).toBe('Counts are numbers, 0 or more.');
    expect(props.onSet).not.toHaveBeenCalled();
  });

  it('gives Harnold the To order list with Ordered, Arrived and Not needed', async () => {
    const props = setup({ isHarnold: true });
    const list = screen.getByTestId('stock-to-order');
    expect(list.textContent).toContain('Copper powder');
    expect(list.textContent).toContain('Last bag');
    expect(list.textContent).toContain('Kit');
    fireEvent.click(within(list).getByRole('button', { name: 'Ordered' }));
    await waitFor(() => expect(props.onOrdered).toHaveBeenCalledWith('f1'));
    fireEvent.click(within(list).getByRole('button', { name: 'Arrived' }));
    fireEvent.change(screen.getByLabelText('Amount arrived (kg)'), { target: { value: '5' } });
    fireEvent.click(within(list).getByRole('button', { name: 'Save arrived' }));
    await waitFor(() => expect(props.onArrived).toHaveBeenCalledWith('f1', 5));
    fireEvent.click(within(list).getByRole('button', { name: 'Not needed' }));
    await waitFor(() => expect(props.onClose).toHaveBeenCalledWith('f1'));
  });

  it('lets the crew see the To order list without buttons', () => {
    setup();
    const list = screen.getByTestId('stock-to-order');
    expect(list.textContent).toContain('Copper powder');
    expect(within(list).queryAllByRole('button')).toHaveLength(0);
  });
});
