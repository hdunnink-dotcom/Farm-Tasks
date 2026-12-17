import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { SavedMix } from '@workspace/api-client-react';
import { defaultSprayRules } from '@workspace/planner-rules';
import { SavedMixesView } from './saved-mixes-view';
import { TEST_STOCK, testLine } from './spray-test-data';

const OLIVE: SavedMix = { id: 'mix-olive', name: 'Olive foliar', notes: 'Evenings', items: [testLine('a', 'p1', 'Sea tonic', 2, 'L')], updatedAt: '2026-12-17T00:00:00.000Z' };

function show(extra: Partial<Parameters<typeof SavedMixesView>[0]> = {}) {
  const props = {
    mixes: [OLIVE], products: TEST_STOCK, rules: defaultSprayRules(),
    onSave: vi.fn(async () => ({ openJobs: 0 })), onDelete: vi.fn(async () => undefined), onApply: vi.fn(async () => ({ updated: 2 })), ...extra,
  };
  render(<SavedMixesView {...props} />);
  return props;
}

describe('SavedMixesView', () => {
  afterEach(cleanup);

  it('edits and saves a mix', async () => {
    const props = show();
    fireEvent.change(screen.getByLabelText('Name of mix Olive foliar'), { target: { value: 'Olive feed ' } });
    fireEvent.change(screen.getByLabelText('Amount 1 per 100 L'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Olive feed' }));
    await waitFor(() => expect(props.onSave).toHaveBeenCalled());
    expect(props.onSave).toHaveBeenCalledWith('mix-olive', { name: 'Olive feed', notes: 'Evenings', items: [expect.objectContaining({ name: 'Sea tonic', amount: 3 })] });
  });

  it('asks before updating the open jobs that use the mix', async () => {
    const props = show({ onSave: vi.fn(async () => ({ openJobs: 2 })) });
    fireEvent.click(screen.getByRole('button', { name: 'Save Olive foliar' }));
    expect((await screen.findByTestId('mix-jobs-note')).textContent).toContain('2 open jobs use this mix. Update them?');
    fireEvent.click(screen.getByRole('button', { name: 'Update jobs' }));
    await waitFor(() => expect(props.onApply).toHaveBeenCalledWith('mix-olive'));
    expect((await screen.findByTestId('mix-jobs-note')).textContent).toBe('2 jobs updated.');
  });

  it('leaves the jobs alone when Harnold says so', async () => {
    const props = show({ onSave: vi.fn(async () => ({ openJobs: 1 })) });
    fireEvent.click(screen.getByRole('button', { name: 'Save Olive foliar' }));
    expect((await screen.findByTestId('mix-jobs-note')).textContent).toContain('1 open job uses this mix. Update it?');
    fireEvent.click(screen.getByRole('button', { name: 'Leave them' }));
    expect(screen.queryByTestId('mix-jobs-note')).toBeNull();
    expect(props.onApply).not.toHaveBeenCalled();
  });

  it('deletes a mix after a second tap', async () => {
    const props = show();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Olive foliar' }));
    expect(props.onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete Olive foliar' }));
    await waitFor(() => expect(props.onDelete).toHaveBeenCalledWith('mix-olive'));
  });

  it('starts a new job from the mix', () => {
    show();
    expect(screen.getByRole('link', { name: 'New job from Olive foliar' }).getAttribute('href')).toContain('/tasks?title=Olive+foliar&mix=mix-olive');
  });

  it('adds a new mix', async () => {
    const props = show({ mixes: [] });
    fireEvent.click(screen.getByRole('button', { name: 'New mix' }));
    fireEvent.change(screen.getByLabelText('Name of mix new mix'), { target: { value: 'Pear tonic' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    fireEvent.change(screen.getByLabelText('Product 1'), { target: { value: 'Fish brew' } });
    fireEvent.change(screen.getByLabelText('Amount 1 per 100 L'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Pear tonic' }));
    await waitFor(() => expect(props.onSave).toHaveBeenCalledWith(expect.stringMatching(/^mix-/), expect.objectContaining({ name: 'Pear tonic' })));
  });

  it('needs a name and a product', () => {
    const props = show({ mixes: [] });
    fireEvent.click(screen.getByRole('button', { name: 'New mix' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save new mix' }));
    expect(screen.getByRole('alert').textContent).toBe('A mix needs a name and at least one product.');
    expect(props.onSave).not.toHaveBeenCalled();
  });
});
