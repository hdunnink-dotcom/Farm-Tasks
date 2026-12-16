import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { FailedChanges, RefusedMoves } from './failed-changes';
import { testJob } from './plan-test-data';

describe('FailedChanges', () => {
  afterEach(cleanup);

  it('shows why the server refused a queued move and lets you put the job back', () => {
    const onDiscard = vi.fn();
    render(<FailedChanges failed={[{ id: 'm1', kind: 'update', taskId: 'a', attempts: 1, lastError: 'Needs attention', serverMessage: 'This job must be done by 2026-12-18.', task: testJob('a') }]} onDiscard={onDiscard} />);
    expect(screen.getByRole('alert').textContent).toContain('Job a');
    expect(screen.getByRole('alert').textContent).toContain('This job must be done by 2026-12-18.');
    fireEvent.click(screen.getByRole('button', { name: 'Put it back' }));
    expect(onDiscard).toHaveBeenCalledWith('m1');
  });

  it('shows nothing when all is well', () => {
    const { container } = render(<FailedChanges failed={[]} onDiscard={vi.fn()} />);
    expect(container.textContent).toBe('');
  });

  it('says a refused move went back, with the server words, and can be dismissed', () => {
    const onDismiss = vi.fn();
    render(<RefusedMoves moves={[{ id: 'r1', taskId: 'a', taskTitle: 'Job a', message: 'Pick a day on or before Fri 18.' }]} onDismiss={onDismiss} />);
    expect(screen.getByRole('alert').textContent).toBe('Job a went back to its day. Pick a day on or before Fri 18.OK');
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(onDismiss).toHaveBeenCalledWith('r1');
  });
});
