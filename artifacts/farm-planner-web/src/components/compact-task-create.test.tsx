import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CompactTaskCreate } from './compact-task-create';
import { TEST_PLACES } from './place-test-data';

vi.mock('@/hooks/use-work-types', async () => {
  const { MAIN_CATEGORIES, DEFAULT_WORK_TYPES } = await import('@workspace/planner-rules');
  const lists = { categories: MAIN_CATEGORIES, workTypes: DEFAULT_WORK_TYPES, defaultCategory: 'Farm management' };
  return { useWorkTypes: () => lists };
});

const state = vi.hoisted(() => ({ draft: vi.fn() }));
vi.mock('@workspace/api-client-react', async (importOriginal) => ({ ...(await importOriginal<typeof import('@workspace/api-client-react')>()), draftFarmJob: state.draft }));

afterEach(() => { cleanup(); state.draft.mockReset(); vi.unstubAllGlobals(); });

describe('CompactTaskCreate', () => {
  it('hands title, Auckland day, and the whole team to the full editor without saving', () => {
    const onSave = vi.fn();
    const onContinue = vi.fn();
    render(<CompactTaskCreate open onOpenChange={vi.fn()} initialDate="2026-04-13" initialAssigneeIds={['aroha']} workers={[
      { clerkId: 'aroha', displayName: 'Aroha', status: 'active' },
      { clerkId: 'ben', displayName: 'Ben', status: 'invited' },
    ]} onSave={onSave} onContinue={onContinue} />);

    fireEvent.change(screen.getByLabelText('What needs doing?'), { target: { value: 'Check fence line' } });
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

    fireEvent.change(screen.getByLabelText('What needs doing?'), { target: { value: 'BioGro Audit' } });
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
    fireEvent.change(screen.getByLabelText('What needs doing?'), { target: { value: 'Clear the culvert' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pick from a list' }));
    fireEvent.click(screen.getAllByTestId('place-option-g1')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ task: 'Clear the culvert', placeIds: ['g1'], location: 'Fern gully', latitude: -41.2, longitude: 172.2 })));
  });
});

describe('the job bot', () => {
  const filled = { task: 'Hand release Fern gully', group: 'Gullies & Natives', workType: 'Hand release', scheduledDates: ['2027-01-05', '2027-01-06'], calendarStart: '2027-01-05', assigneeIds: ['ben'], assigneeNames: ['Ben'], placeIds: ['g1'], location: 'Fern gully', latitude: null, longitude: null };
  const workers = [{ clerkId: 'kit', displayName: 'Kit', status: 'active' }, { clerkId: 'ben', displayName: 'Ben', status: 'active' }];
  const open = (over = {}) => {
    const onContinue = vi.fn();
    render(<CompactTaskCreate open onOpenChange={vi.fn()} workers={workers} places={TEST_PLACES} onSave={vi.fn()} onContinue={onContinue} {...over} />);
    fireEvent.change(screen.getByLabelText('What needs doing?'), { target: { value: 'release the plants' } });
    return onContinue;
  };

  it('fills in the whole job from one line and opens it to check', async () => {
    state.draft.mockResolvedValue({ draft: filled, checks: ['Day picked for you: Tue 5 Jan.'], question: '', filledBy: 'claude' });
    const onContinue = open();
    fireEvent.click(screen.getByRole('button', { name: 'Fill it in for me' }));
    await waitFor(() => expect(onContinue).toHaveBeenCalledWith(filled, ['Day picked for you: Tue 5 Jan.']));
    // Today is only the day shown first, not a day that was picked.
    expect(state.draft).toHaveBeenCalledWith({ text: 'release the plants' }, expect.anything());
  });

  it('plans around what was picked by hand', async () => {
    state.draft.mockResolvedValue({ draft: filled, checks: [], question: '', filledBy: 'claude' });
    const onContinue = open({ initialDate: '2027-01-07', initialAssigneeIds: ['kit'] });
    fireEvent.click(screen.getByRole('button', { name: 'Fill it in for me' }));
    await waitFor(() => expect(onContinue).toHaveBeenCalled());
    expect(state.draft).toHaveBeenCalledWith({ text: 'release the plants\nDay: 2027-01-07\nFor: Kit' }, expect.anything());
    expect(onContinue.mock.calls[0]![0]).toMatchObject({ calendarStart: '2027-01-07', scheduledDates: ['2027-01-07'], assigneeIds: ['kit'], assigneeNames: ['Kit'], placeIds: ['g1'] });
  });

  it('asks one question, then opens the job', async () => {
    state.draft.mockResolvedValueOnce({ draft: filled, checks: [], question: 'Which gully?', filledBy: 'claude' }).mockResolvedValueOnce({ draft: filled, checks: ['ok'], question: '', filledBy: 'claude' });
    const onContinue = open();
    fireEvent.click(screen.getByRole('button', { name: 'Fill it in for me' }));
    fireEvent.change(await screen.findByLabelText('Which gully?'), { target: { value: 'Fern gully' } });
    expect(onContinue).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }));
    await waitFor(() => expect(onContinue).toHaveBeenCalledWith(filled, ['ok']));
    expect(state.draft).toHaveBeenLastCalledWith({ text: 'release the plants', question: 'Which gully?', answer: 'Fern gully' }, expect.anything());
  });

  it('lets the question be skipped', async () => {
    state.draft.mockResolvedValue({ draft: filled, checks: ['look'], question: 'Which gully?', filledBy: 'claude' });
    const onContinue = open();
    fireEvent.click(screen.getByRole('button', { name: 'Fill it in for me' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    expect(onContinue).toHaveBeenCalledWith(filled, ['look']);
  });

  it('leaves saving by hand open while the bot is thinking, and drops its late answer', async () => {
    let answer: (value: unknown) => void = () => {};
    state.draft.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onContinue = open({ onSave });
    fireEvent.click(screen.getByRole('button', { name: 'Fill it in for me' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ task: 'release the plants' })));
    await act(async () => answer({ draft: filled, checks: [], question: '', filledBy: 'claude' }));
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('can be stopped, and gives the line back', async () => {
    state.draft.mockReturnValue(new Promise(() => {}));
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Fill it in for me' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop, I will fill it in' }));
    const box = screen.getByLabelText('What needs doing?') as HTMLTextAreaElement;
    expect([box.value, box.disabled]).toEqual(['release the plants', false]);
    expect((state.draft.mock.calls[0]![1] as { signal: AbortSignal }).signal.aborted).toBe(true);
    expect(screen.getByRole('button', { name: 'Fill it in for me' })).toBeTruthy();
  });

  it('keeps the words when there is no signal', async () => {
    state.draft.mockRejectedValue(new TypeError('Failed to fetch'));
    const onContinue = open();
    fireEvent.click(screen.getByRole('button', { name: 'Fill it in for me' }));
    expect((await screen.findByRole('alert')).textContent).toContain('fill it in yourself');
    expect((screen.getByLabelText('What needs doing?') as HTMLTextAreaElement).value).toBe('release the plants');
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('takes the job by voice when the phone can', async () => {
    let mic: any;
    vi.stubGlobal('webkitSpeechRecognition', class { start = vi.fn(); abort = vi.fn(); constructor() { mic = this; } });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Say it' }));
    expect(mic.lang).toBe('en-NZ');
    act(() => { mic.onresult({ results: [[{ transcript: 'on Thursday' }]] }); mic.onend(); });
    expect((screen.getByLabelText('What needs doing?') as HTMLTextAreaElement).value).toBe('release the plants on Thursday');
    expect(screen.getByRole('button', { name: 'Say it' })).toBeTruthy();
  });
});
