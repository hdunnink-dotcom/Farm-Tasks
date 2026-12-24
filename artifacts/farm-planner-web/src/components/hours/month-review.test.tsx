import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const state = vi.hoisted(() => ({ write: vi.fn(), copy: vi.fn() }));
vi.mock('@workspace/api-client-react', () => ({ writeMonthReview: state.write }));

import { MonthReviewPart } from './month-review';

const REVIEW = { summary: ['The gullies took most time.'], lines: ['Gullies & Natives: 12 h.'], money: ['Labour in total: $170.'], suggestions: ['Release earlier.'], problem: '' };

beforeEach(() => {
  state.write.mockReset().mockResolvedValue(REVIEW);
  state.copy.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: state.copy } });
});
afterEach(cleanup);

describe('the month in words', () => {
  it('is only written when asked, and copies without the money unless told', async () => {
    render(<MonthReviewPart month="2026-12" />);
    expect(state.write).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Write the month up' }));
    expect(await screen.findByText('The gullies took most time.')).toBeTruthy();
    expect(state.write).toHaveBeenCalledWith('2026-12');
    fireEvent.click(screen.getByRole('button', { name: 'Copy without money' }));
    await waitFor(() => expect(state.copy).toHaveBeenCalledWith('The gullies took most time.\n\nGullies & Natives: 12 h.\n\nFor next time:\nRelease earlier.'));
    fireEvent.click(screen.getByRole('button', { name: 'Copy with money' }));
    await waitFor(() => expect(state.copy.mock.lastCall![0]).toContain('$170'));
  });

  it('keeps the hours when the written part is missing, and says why when it all fails', async () => {
    state.write.mockResolvedValueOnce({ ...REVIEW, summary: [], suggestions: [], problem: 'Not just now.' }).mockRejectedValueOnce(new Error('x'));
    render(<MonthReviewPart month="2026-12" />);
    fireEvent.click(screen.getByRole('button', { name: 'Write the month up' }));
    expect(await screen.findByText('Not just now.')).toBeTruthy();
    expect(screen.getByText('Gullies & Natives: 12 h.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Write it again' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Try again');
  });
});
