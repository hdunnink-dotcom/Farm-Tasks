import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CompactTaskCreate } from './compact-task-create';
import { TEST_PLACES } from './place-test-data';

vi.mock('@/hooks/use-work-types', async () => {
  const { MAIN_CATEGORIES, DEFAULT_WORK_TYPES } = await import('@workspace/planner-rules');
  const lists = { categories: MAIN_CATEGORIES, workTypes: DEFAULT_WORK_TYPES, defaultCategory: 'Farm management' };
  return { useWorkTypes: () => lists };
});

afterEach(cleanup);

describe('CompactTaskCreate', () => {
  it('hands title, Auckland day, and the whole team to the full editor without saving', () => {
    const onSave = vi.fn();
    const onContinue = vi.fn();
    render(<CompactTaskCreate open onOpenChange={vi.fn()} initialDate="2026-04-13" initialAssigneeIds={['aroha']} workers={[
      { clerkId: 'aroha', displayName: 'Aroha', status: 'active' },
      { clerkId: 'ben', displayName: 'Ben', status: 'invited' },
    ]} onSave={onSave} onContinue={onContinue} />);

    fireEvent.change(screen.getByLabelText('Task title'), { target: { value: 'Check fence line' } });
    fireEvent.click(screen.getByLabelText('Ben (Invited)'));
    fireEvent.click(screen.getByRole('button', { name: 'Continue to full editor' }));

    expect(onSave).not.toHaveBeenCalled();
    expect(onContinue).toHaveBeenCalledWith(expect.objectContaining({
      task: 'Check fence line',
      calendarStart: '2026-04-13',
      assigneeIds: ['aroha', 'ben'],
      assigneeNames: ['Aroha', 'Ben'],
      assigneeId: 'aroha',
      assigneeName: 'Aroha',
    }));
  });

  it('saves a Crew Plan task with its date-only Auckland schedule', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onOpenChange = vi.fn();
    render(<CompactTaskCreate open onOpenChange={onOpenChange} initialDate="2026-09-14" workers={[]} onSave={onSave} onContinue={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Task title'), { target: { value: 'BioGro Audit' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      task: 'BioGro Audit',
      calendarStart: '2026-09-14',
    })));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe('CompactTaskCreate Where', () => {
  it('saves the picked place with its name and pin', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CompactTaskCreate open onOpenChange={vi.fn()} initialDate="2026-12-17" workers={[]} places={TEST_PLACES} onSave={onSave} onContinue={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Task title'), { target: { value: 'Clear the culvert' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pick a place' }));
    fireEvent.click(screen.getAllByTestId('place-option-g1')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ task: 'Clear the culvert', placeIds: ['g1'], location: 'Fern gully', latitude: -41.2, longitude: 172.2 })));
  });
});
