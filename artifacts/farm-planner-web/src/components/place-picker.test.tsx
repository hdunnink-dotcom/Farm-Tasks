import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PlacePicker } from './place-picker';
import { TEST_PLACES } from './place-test-data';

const folders = () => Array.from(document.querySelectorAll('[data-testid="place-folder"] > summary')).map((summary) => summary.textContent);
const years = () => Array.from(document.querySelectorAll('[data-testid="place-year"] > summary')).map((summary) => summary.textContent);

describe('PlacePicker', () => {
  afterEach(cleanup);

  it('shows folders in the set order with Plantings split by year, newest first', () => {
    render(<PlacePicker places={TEST_PLACES} selectedIds={[]} recentIds={[]} onToggle={vi.fn()} />);
    expect(folders()).toEqual(['Orchards (2)', 'Gullies (1)', 'Plantings (2)']);
    expect(years()).toEqual(['2025 (1)', '2024 (1)']);
    expect(screen.queryByText('Old dump')).toBeNull();
  });

  it('searches across folders', () => {
    render(<PlacePicker places={TEST_PLACES} selectedIds={[]} recentIds={[]} onToggle={vi.fn()} />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search places' }), { target: { value: 'block' } });
    expect(folders()).toEqual([]);
    expect(screen.getAllByTestId(/^place-option-/).map((option) => option.textContent)).toEqual(['Apple block', 'Pear block']);
  });

  it('puts recently used places first and marks picked ones', () => {
    const onToggle = vi.fn();
    render(<PlacePicker places={TEST_PLACES} selectedIds={['o2']} recentIds={['pl2', 'x1']} onToggle={onToggle} />);
    const recent = screen.getByTestId('place-recent');
    expect(recent.textContent).toContain('Creek planting');
    expect(recent.textContent).not.toContain('Old dump');
    expect(screen.getAllByTestId('place-option-o2')[0].getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getAllByTestId('place-option-g1')[0]);
    expect(onToggle).toHaveBeenCalledWith(expect.objectContaining({ id: 'g1' }));
  });
});
