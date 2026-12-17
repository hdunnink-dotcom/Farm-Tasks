import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HoursSheet, PartlyDoneSheet, SkipSheet } from './finish-sheets';
import { testJob } from './plan-test-data';

const job = testJob('a', { task: 'Mulch young trees' });
afterEach(cleanup);

describe('HoursSheet', () => {
  const stock = [
    { productId: 'p1', name: 'Blood and bone', unit: 'kg' as const, onHand: 40, lowAt: 10, low: false },
    { productId: 'p2', name: 'Sea tonic', unit: 'L' as const, onHand: null, lowAt: null, low: false },
  ];

  it('lets the crew add the stock they used on a ground job, leaving out rows with no amount', () => {
    const onSave = vi.fn();
    render(<HoursSheet task={job} mode="done" suggested={2} today="2026-12-17" day="2026-12-17" stock={stock} onSave={onSave} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add stock used' }));
    expect(screen.getByText('Stock used')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Amount used 1'), { target: { value: '12.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add stock used' }));
    fireEvent.change(screen.getByLabelText('Product 2'), { target: { value: 'p2' } });
    expect((screen.getByLabelText('Unit 2') as HTMLSelectElement).value).toBe('L');
    fireEvent.change(screen.getByLabelText('Unit 2'), { target: { value: 'mL' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add stock used' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onSave).toHaveBeenCalledWith(2, '2026-12-17', [{ productId: 'p1', amount: 12.5, unit: 'kg' }]);
  });

  it('gives no stock rows on a spray job, on Add my hours, or with no stock list', () => {
    const spray = testJob('s', { task: 'Seaweed foliar', mix: [{ id: 'm1', productId: 'p2', name: 'Sea tonic', amount: 2, unit: 'L' }] });
    render(<HoursSheet task={spray} mode="done" suggested={2} today="2026-12-17" day="2026-12-17" stock={stock} onSave={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Add stock used' })).toBeNull();
    cleanup();
    render(<HoursSheet task={job} mode="hours" suggested={2} today="2026-12-17" day="2026-12-17" stock={stock} onSave={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Add stock used' })).toBeNull();
    cleanup();
    render(<HoursSheet task={job} mode="done" suggested={2} today="2026-12-17" day="2026-12-17" onSave={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Add stock used' })).toBeNull();
  });

  it('fills in the suggested hours and finishes the job with them', () => {
    const onSave = vi.fn();
    render(<HoursSheet task={job} mode="done" suggested={2.25} today="2026-12-17" day="2026-12-17" onSave={onSave} onClose={vi.fn()} />);
    const input = screen.getByLabelText('Hours you worked') as HTMLInputElement;
    expect(input.value).toBe('2.25');
    fireEvent.click(screen.getByRole('button', { name: 'Add a quarter hour' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onSave).toHaveBeenCalledWith(2.5, '2026-12-17', []);
  });

  it('lets Done go through without hours', () => {
    const onSave = vi.fn();
    render(<HoursSheet task={job} mode="done" suggested={null} today="2026-12-17" day="2026-12-17" onSave={onSave} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onSave).toHaveBeenCalledWith(null, '2026-12-17', []);
  });

  it('refuses hours that are not quarter hours up to 16', () => {
    const onSave = vi.fn();
    render(<HoursSheet task={job} mode="done" suggested={null} today="2026-12-17" day="2026-12-17" onSave={onSave} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Hours you worked'), { target: { value: '17' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('quarter hour');
  });

  it('needs hours when only adding my hours', () => {
    const onSave = vi.fn();
    render(<HoursSheet task={job} mode="hours" suggested={null} today="2026-12-17" day="2026-12-17" onSave={onSave} onClose={vi.fn()} />);
    expect(screen.getByRole('dialog').textContent).toContain('Add my hours');
    fireEvent.click(screen.getByRole('button', { name: 'Save hours' }));
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Hours you worked'), { target: { value: '1.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save hours' }));
    expect(onSave).toHaveBeenCalledWith(1.5, '2026-12-17', []);
  });
});

describe('HoursSheet day worked', () => {
  it('starts on the given day and saves hours on the day picked', () => {
    const onSave = vi.fn();
    render(<HoursSheet task={job} mode="hours" suggested={2} today="2026-12-17" day="2026-12-15" onSave={onSave} onClose={vi.fn()} />);
    const select = screen.getByLabelText('Day worked') as HTMLSelectElement;
    expect(select.value).toBe('2026-12-15');
    expect([...select.options].map((option) => option.textContent).slice(0, 3)).toEqual(['Today', 'Yesterday', 'Tue 15 Dec']);
    fireEvent.change(select, { target: { value: '2026-12-16' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save hours' }));
    expect(onSave).toHaveBeenCalledWith(2, '2026-12-16', []);
  });
});

describe('SkipSheet', () => {
  it('skips with the reason given', () => {
    const onSkip = vi.fn();
    render(<SkipSheet task={job} onSkip={onSkip} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Why is it no longer needed?'), { target: { value: 'Already done by the contractor' } });
    fireEvent.click(screen.getByRole('button', { name: 'Skip job' }));
    expect(onSkip).toHaveBeenCalledWith('Already done by the contractor');
  });

  it('needs a reason', () => {
    const onSkip = vi.fn();
    render(<SkipSheet task={job} onSkip={onSkip} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Skip job' }));
    expect(onSkip).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Say why');
  });

  it('draws the sheet on the page body, above the bottom menu, not inside its parent', () => {
    const { container } = render(<div style={{ transform: 'translateY(0)' }}><SkipSheet task={testJob('a')} onSkip={vi.fn()} onClose={vi.fn()} /></div>);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
  });
});

describe('Partly done', () => {
  it('gives a Partly done button on Done that sends the hours', () => {
    const onSave = vi.fn();
    const onPartly = vi.fn();
    render(<HoursSheet task={job} mode="done" suggested={3} today="2026-12-17" day="2026-12-17" onSave={onSave} onPartly={onPartly} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Partly done' }));
    expect(onPartly).toHaveBeenCalledWith(3, '2026-12-17', []);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('asks for the hours on Partly done', () => {
    const onPartly = vi.fn();
    render(<HoursSheet task={job} mode="done" suggested={null} today="2026-12-17" day="2026-12-17" onSave={vi.fn()} onPartly={onPartly} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Partly done' }));
    expect(onPartly).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Put in the hours you worked.');
  });

  it('checks the hours on Partly done too, and has no button on Add my hours', () => {
    const onPartly = vi.fn();
    render(<HoursSheet task={job} mode="done" suggested={null} today="2026-12-17" day="2026-12-17" onSave={vi.fn()} onPartly={onPartly} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Hours you worked'), { target: { value: '0.1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Partly done' }));
    expect(onPartly).not.toHaveBeenCalled();
    cleanup();
    render(<HoursSheet task={job} mode="hours" suggested={null} today="2026-12-17" day="2026-12-17" onSave={vi.fn()} onPartly={onPartly} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Partly done' })).toBeNull();
  });

  it('carries on to the next working day with a note', () => {
    const onSave = vi.fn();
    render(<PartlyDoneSheet task={job} today="2026-12-17" choice={{ next: '2026-12-22' }} onSave={onSave} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("What's left?"), { target: { value: ' east side ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next working day: Tue 22 Dec' }));
    expect(onSave).toHaveBeenCalledWith({ carryOn: '2026-12-22', note: 'east side', next: true });
  });

  it('offers a later day the job already has', () => {
    const onSave = vi.fn();
    render(<PartlyDoneSheet task={job} today="2026-12-17" choice={{ planned: '2026-12-23' }} onSave={onSave} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Carry on Wed 23 Dec (already planned)' }));
    expect(onSave).toHaveBeenCalledWith({ carryOn: '2026-12-23', note: '', next: true });
  });

  it('lets them pick a day up to the do by date, or leave it for Harnold', () => {
    const onSave = vi.fn();
    const dueJob = testJob('d', { doBy: '2026-12-24' });
    render(<PartlyDoneSheet task={dueJob} today="2026-12-17" choice={{ none: true }} onSave={onSave} onClose={vi.fn()} />);
    expect(screen.getByText('No working day before the do by date. Pick a day or leave it for Harnold.')).toBeTruthy();
    const input = screen.getByLabelText('Carry on day') as HTMLInputElement;
    expect(input.min).toBe('2026-12-17');
    expect(input.max).toBe('2026-12-24');
    fireEvent.change(input, { target: { value: '2026-12-24' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pick a day' }));
    expect(onSave).toHaveBeenLastCalledWith({ carryOn: '2026-12-24', note: '' });
    fireEvent.click(screen.getByRole('button', { name: 'Leave it for Harnold' }));
    expect(onSave).toHaveBeenLastCalledWith({ carryOn: '', note: '' });
  });

  it('asks for a day before Pick a day sends anything', () => {
    const onSave = vi.fn();
    render(<PartlyDoneSheet task={job} today="2026-12-17" choice={{ next: '2026-12-22' }} onSave={onSave} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pick a day' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Pick the day to carry on.');
  });

  it('shows why a blocked job stays with Harnold and offers no day', () => {
    const onSave = vi.fn();
    render(<PartlyDoneSheet task={job} today="2026-12-17" choice={{ blocked: 'This job repeats.' }} onSave={onSave} onClose={vi.fn()} />);
    expect(screen.getByText('This job repeats.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pick a day' })).toBeNull();
    expect(screen.queryByLabelText('Carry on day')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Leave it for Harnold' }));
    expect(onSave).toHaveBeenCalledWith({ carryOn: '', note: '' });
  });
});
