import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HoursSheet, SkipSheet } from './finish-sheets';
import { testJob } from './plan-test-data';

const job = testJob('a', { task: 'Mulch young trees' });
afterEach(cleanup);

describe('HoursSheet', () => {
  it('fills in the suggested hours and finishes the job with them', () => {
    const onSave = vi.fn();
    render(<HoursSheet task={job} mode="done" suggested={2.25} onSave={onSave} onClose={vi.fn()} />);
    const input = screen.getByLabelText('Hours you worked') as HTMLInputElement;
    expect(input.value).toBe('2.25');
    fireEvent.click(screen.getByRole('button', { name: 'Add a quarter hour' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onSave).toHaveBeenCalledWith(2.5);
  });

  it('lets Done go through without hours', () => {
    const onSave = vi.fn();
    render(<HoursSheet task={job} mode="done" suggested={null} onSave={onSave} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onSave).toHaveBeenCalledWith(null);
  });

  it('refuses hours that are not quarter hours up to 16', () => {
    const onSave = vi.fn();
    render(<HoursSheet task={job} mode="done" suggested={null} onSave={onSave} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Hours you worked'), { target: { value: '17' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('quarter hour');
  });

  it('needs hours when only adding my hours', () => {
    const onSave = vi.fn();
    render(<HoursSheet task={job} mode="hours" suggested={null} onSave={onSave} onClose={vi.fn()} />);
    expect(screen.getByRole('dialog').textContent).toContain('Add my hours');
    fireEvent.click(screen.getByRole('button', { name: 'Save hours' }));
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Hours you worked'), { target: { value: '1.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save hours' }));
    expect(onSave).toHaveBeenCalledWith(1.5);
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
