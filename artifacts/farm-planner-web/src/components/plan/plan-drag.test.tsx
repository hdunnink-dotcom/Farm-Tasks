import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PlanView } from './plan-view';
import { testJob } from './plan-test-data';

const THU = '2026-12-17';
const FRI = '2026-12-18';

function pointer(type: string, target: EventTarget, x: number, y: number) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperty(event, 'pointerType', { value: 'mouse' });
  act(() => { target.dispatchEvent(event); });
}

function setup(tasks = [testJob('a', { scheduledDates: [THU] }), testJob('b', { scheduledDates: [THU] })], isHarnold = false) {
  const handlers = { onMove: vi.fn(), onReorder: vi.fn(), onBlocked: vi.fn() };
  render(<PlanView tasks={tasks} isHarnold={isHarnold} myId="otto" today="2026-12-16" width={1400} onOpen={vi.fn()} {...handlers} />);
  return handlers;
}

function hoverDay(date: string) {
  const day = screen.getByTestId(`plan-day-${date}`);
  document.elementFromPoint = vi.fn(() => day);
}

describe('dragging on the plan', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('moves a job to another day', () => {
    const { onMove } = setup();
    const row = screen.getByTestId('plan-job-a');
    pointer('pointerdown', row, 10, 10);
    hoverDay(FRI);
    pointer('pointermove', document, 40, 40);
    pointer('pointermove', document, 41, 41);
    expect(screen.getByText('Drop here, no. 1')).toBeTruthy();
    pointer('pointerup', document, 41, 41);
    expect(onMove).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }), THU, FRI, ['a']);
  });

  it('changes the order within a day', () => {
    const { onReorder, onMove } = setup();
    pointer('pointerdown', screen.getByTestId('plan-job-b'), 10, 10);
    hoverDay(THU);
    pointer('pointermove', document, 40, 40);
    pointer('pointerup', document, 40, 40);
    expect(onMove).not.toHaveBeenCalled();
    // jsdom rows have no size, so the drop lands at the end.
    expect(onReorder).toHaveBeenCalledWith(THU, ['a', 'b']);
  });

  it('keeps a fixed job down and says why', () => {
    const { onBlocked, onMove } = setup([testJob('a', { scheduledDates: [THU], fixedDate: true })]);
    pointer('pointerdown', screen.getByTestId('plan-job-a'), 10, 10);
    pointer('pointermove', document, 40, 40);
    pointer('pointerup', document, 40, 40);
    expect(onBlocked).toHaveBeenCalledWith('This job has a fixed date. Ask Harnold to move it.');
    expect(onMove).not.toHaveBeenCalled();
  });

  it('will not drop on a past day', () => {
    const { onMove } = setup();
    pointer('pointerdown', screen.getByTestId('plan-job-a'), 10, 10);
    hoverDay('2026-12-15');
    pointer('pointermove', document, 40, 40);
    expect(screen.getByText('Past day')).toBeTruthy();
    pointer('pointerup', document, 40, 40);
    expect(onMove).not.toHaveBeenCalled();
  });

  it('still drags after going to Day and back to Week', () => {
    const { onMove } = setup();
    fireEvent.click(screen.getByRole('tab', { name: 'Day' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Week' }));
    pointer('pointerdown', screen.getByTestId('plan-job-a'), 10, 10);
    hoverDay(FRI);
    pointer('pointermove', document, 40, 40);
    pointer('pointerup', document, 40, 40);
    expect(onMove).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }), THU, FRI, ['a']);
  });
});
