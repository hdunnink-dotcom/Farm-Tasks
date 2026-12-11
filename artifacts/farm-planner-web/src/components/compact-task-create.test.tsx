import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CompactTaskCreate } from './compact-task-create';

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

  it('leaves location out of the task when none is chosen', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CompactTaskCreate open onOpenChange={vi.fn()} workers={[]} locations={['North orchard']} onSave={onSave} onContinue={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Task title'), { target: { value: 'Mow' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const saved = onSave.mock.calls[0][0];
    expect(saved).not.toHaveProperty('location');
    expect(saved).not.toHaveProperty('latitude');
  });

  it('lets a farm location be picked by name, filtered as you type', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CompactTaskCreate open onOpenChange={vi.fn()} workers={[]} locations={['North orchard', 'South orchard', 'Gully 5']} onSave={onSave} onContinue={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Task title'), { target: { value: 'Prune' } });
    fireEvent.change(screen.getByTestId('input-quick-location'), { target: { value: 'orchard' } });
    expect(screen.queryByRole('button', { name: 'Gully 5' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'South orchard' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ task: 'Prune', location: 'South orchard' })));
  });

  describe('current location', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis.navigator, 'geolocation');
    afterEach(() => {
      if (original) Object.defineProperty(globalThis.navigator, 'geolocation', original);
      else delete (globalThis.navigator as unknown as Record<string, unknown>).geolocation;
    });
    const mockGeolocation = (impl: (ok: PositionCallback, fail: PositionErrorCallback) => void) => {
      Object.defineProperty(globalThis.navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: impl } });
    };

    it('adds the phone position to the task and carries it into the full editor', async () => {
      mockGeolocation((ok) => ok({ coords: { latitude: -41.2104581, longitude: 172.9073242 }, timestamp: Date.UTC(2026, 11, 12, 1, 0, 0) } as GeolocationPosition));
      const onContinue = vi.fn();
      render(<CompactTaskCreate open onOpenChange={vi.fn()} workers={[]} onSave={vi.fn()} onContinue={onContinue} />);

      fireEvent.change(screen.getByLabelText('Task title'), { target: { value: 'Check trough' } });
      fireEvent.click(screen.getByTestId('button-quick-current-location'));
      await screen.findByTestId('quick-location-pin');
      fireEvent.click(screen.getByRole('button', { name: 'Continue to full editor' }));

      expect(onContinue).toHaveBeenCalledWith(expect.objectContaining({
        latitude: -41.210458,
        longitude: 172.907324,
        locationCapturedAt: '2026-12-12T01:00:00.000Z',
      }));
    });

    it('can remove the pin again', async () => {
      mockGeolocation((ok) => ok({ coords: { latitude: -41.2, longitude: 172.9 }, timestamp: 0 } as GeolocationPosition));
      const onSave = vi.fn().mockResolvedValue(undefined);
      render(<CompactTaskCreate open onOpenChange={vi.fn()} workers={[]} onSave={onSave} onContinue={vi.fn()} />);

      fireEvent.change(screen.getByLabelText('Task title'), { target: { value: 'Check trough' } });
      fireEvent.click(screen.getByTestId('button-quick-current-location'));
      fireEvent.click(await screen.findByRole('button', { name: 'Remove pin' }));
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(onSave).toHaveBeenCalled());
      expect(onSave.mock.calls[0][0]).not.toHaveProperty('latitude');
    });

    it('explains a denied permission and still saves the task', async () => {
      mockGeolocation((_ok, fail) => fail({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: 'denied' } as GeolocationPositionError));
      const onSave = vi.fn().mockResolvedValue(undefined);
      render(<CompactTaskCreate open onOpenChange={vi.fn()} workers={[]} onSave={onSave} onContinue={vi.fn()} />);

      fireEvent.change(screen.getByLabelText('Task title'), { target: { value: 'Check trough' } });
      fireEvent.click(screen.getByTestId('button-quick-current-location'));
      expect((await screen.findByRole('status')).textContent).toContain('Location permission was not granted');
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ task: 'Check trough' })));
      expect(onSave.mock.calls[0][0]).not.toHaveProperty('latitude');
    });
  });
});
