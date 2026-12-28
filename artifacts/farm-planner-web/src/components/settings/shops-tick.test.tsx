import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ShopsTick } from './shops-tick';

afterEach(cleanup);
const box = () => screen.getByRole('checkbox', { name: 'Kit does the shopping' }) as HTMLInputElement;

it('switches the shopping on, and back off when it was not saved', async () => {
  const onChange = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('No connection.'));
  const view = render(<ShopsTick name="Kit" shops={false} onChange={onChange} />);
  fireEvent.click(box());
  expect(onChange).toHaveBeenCalledWith(true);
  view.rerender(<ShopsTick name="Kit" shops onChange={onChange} />);
  await vi.waitFor(() => expect(box().disabled).toBe(false));
  fireEvent.click(box());
  expect((await screen.findByRole('alert')).textContent).toBe('No connection.');
  expect(box().checked).toBe(true);
});
