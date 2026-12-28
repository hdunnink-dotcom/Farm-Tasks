import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BiogroCheck } from './biogro-check';
import { testRecord } from './spray-test-data';

function show(extra: Partial<Parameters<typeof BiogroCheck>[0]> = {}) {
  const props = {
    record: testRecord(),
    blocksInfo: [{ placeId: 'pl2', crop: 'Pears', areaHa: 0.05 }],
    onSend: vi.fn(async (_input: unknown) => undefined),
    onNotApplied: vi.fn(async () => undefined),
    ...extra,
  };
  render(<BiogroCheck {...props} />);
  return props;
}

describe('BiogroCheck', () => {
  afterEach(cleanup);

  it('shows the job, day, who, blocks, product totals and batches', () => {
    show();
    const card = screen.getByTestId('biogro-check-r1');
    expect(card.textContent).toContain('Foliar on the test block');
    expect(card.textContent).toContain('Tue 15');
    expect(card.textContent).toContain('Kit');
    expect((screen.getByLabelText('Litres on Top rows') as HTMLInputElement).value).toBe('150');
    expect(screen.getByTestId('biogro-product-p1').textContent).toContain('2 L per 100 L');
    expect(screen.getByTestId('biogro-product-p1').textContent).toContain('4 L in all');
    expect(screen.getByTestId('biogro-product-p1').textContent).toContain('Batch B12');
    expect(screen.getByTestId('biogro-product-p6').textContent).toContain('300 mL in all');
    expect(screen.getByTestId('biogro-product-p6').textContent).toContain('No batch');
  });

  it('fills a missing crop and area from last time', () => {
    show();
    expect((screen.getByLabelText('Crop on Bottom rows') as HTMLInputElement).value).toBe('Pears');
    expect((screen.getByLabelText('Area in ha on Bottom rows') as HTMLInputElement).value).toBe('0.05');
    expect((screen.getByLabelText('Crop on Top rows') as HTMLInputElement).value).toBe('Apples');
  });

  describe('filling in what the app knows', () => {
    const prefill = {
      blocks: [{ name: '', crop: 'Plums', areaHa: 0.9, trees: '20 trees' }, { name: '', crop: 'Pears', areaHa: 0.07, trees: '' }],
      target: 'Leaf feed', justification: 'Soil test: low Mn', plannedDates: ['2026-12-10'],
    };
    const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;

    it('fills the empty fields, keeps what the crew put in, and sends it all once approved', async () => {
      const loadWeather = vi.fn(async (date: string) => `Weather of ${date}`);
      const props = show({ record: testRecord({ weather: '' }), blocksInfo: [], loadPrefill: async () => prefill, loadWeather });
      await waitFor(() => expect(value('Target')).toBe('Leaf feed'));
      expect(value('Justification')).toBe('Soil test: low Mn');
      expect(value('Crop on Top rows')).toBe('Apples');
      expect(value('Area in ha on Top rows')).toBe('0.2');
      expect(value('Trees or plants on Top rows')).toBe('20 trees');
      expect(value('Crop on Bottom rows')).toBe('Pears');
      await waitFor(() => expect(value('Weather')).toBe('Weather of 2026-12-15'));
      expect(props.onSend).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Send to BioGro diary' }));
      await waitFor(() => expect(props.onSend).toHaveBeenCalled());
      expect(vi.mocked(props.onSend).mock.calls[0][0]).toMatchObject({
        blocks: [{ crop: 'Apples', areaHa: 0.2, trees: '20 trees' }, { crop: 'Pears', areaHa: 0.07 }], target: 'Leaf feed', justification: 'Soil test: low Mn', weather: 'Weather of 2026-12-15',
      });
    });

    it('never writes over what Harnold typed or emptied', async () => {
      let give: (value: typeof prefill) => void = () => undefined;
      show({ record: testRecord({ target: 'From the crew' }), loadPrefill: () => new Promise((resolve) => { give = resolve; }) });
      fireEvent.change(screen.getByLabelText('Target'), { target: { value: '' } });
      fireEvent.change(screen.getByLabelText('Justification'), { target: { value: 'Mine' } });
      give(prefill);
      await waitFor(() => expect(value('Trees or plants on Top rows')).toBe('20 trees'));
      expect(value('Target')).toBe('');
      expect(value('Justification')).toBe('Mine');
    });

    it('offers the planned day, and the weather goes with the day', async () => {
      const props = show({ record: testRecord({ weather: '' }), loadPrefill: async () => prefill, loadWeather: async (date: string) => `Weather of ${date}` });
      fireEvent.click(await screen.findByRole('button', { name: 'It was Thu 10' }));
      expect(value('Day sprayed')).toBe('2026-12-10');
      await waitFor(() => expect(value('Weather')).toBe('Weather of 2026-12-10'));
      fireEvent.click(screen.getByRole('button', { name: 'Send to BioGro diary' }));
      await waitFor(() => expect(props.onSend).toHaveBeenCalled());
      expect(vi.mocked(props.onSend).mock.calls[0][0]).toMatchObject({ date: '2026-12-10', weather: 'Weather of 2026-12-10' });
    });

    it('lets Harnold put the litres right, and the totals follow', async () => {
      const props = show({ loadPrefill: async () => prefill });
      await waitFor(() => expect(value('Target')).toBe('Leaf feed'));
      fireEvent.change(screen.getByLabelText('Litres on Top rows'), { target: { value: '50' } });
      expect(screen.getByTestId('biogro-product-p1').textContent).toContain('2 L in all');
      fireEvent.change(screen.getByLabelText('Litres on Bottom rows'), { target: { value: 'lots' } });
      fireEvent.click(screen.getByRole('button', { name: 'Send to BioGro diary' }));
      expect(screen.getByRole('alert').textContent).toBe('Put in the litres on each block.');
      fireEvent.change(screen.getByLabelText('Litres on Bottom rows'), { target: { value: '15.5' } });
      fireEvent.click(screen.getByRole('button', { name: 'Send to BioGro diary' }));
      await waitFor(() => expect(props.onSend).toHaveBeenCalled());
      expect((vi.mocked(props.onSend).mock.calls[0][0] as { blocks: Array<{ litres: number }> }).blocks.map((block) => block.litres)).toEqual([50, 15.5]);
    });

    it('names a block that is not on the map', async () => {
      const record = testRecord({ blocks: [{ placeId: '', name: 'QUINCE drench', litres: 20, crop: '', areaHa: null }] });
      const props = show({ record, loadPrefill: async () => ({ ...prefill, blocks: [{ name: 'Quince row', crop: 'Quince', areaHa: null, trees: '12 plants' }] }) });
      await waitFor(() => expect(value('Block name')).toBe('Quince row'));
      fireEvent.click(screen.getByRole('button', { name: 'Send to BioGro diary' }));
      await waitFor(() => expect(props.onSend).toHaveBeenCalled());
      expect(vi.mocked(props.onSend).mock.calls[0][0]).toMatchObject({ blocks: [{ name: 'Quince row', crop: 'Quince', trees: '12 plants', areaHa: null }] });
    });

    it('still works by hand when nothing can be filled in', async () => {
      show({ record: testRecord({ weather: '' }), loadPrefill: async () => { throw new Error('offline'); }, loadWeather: async () => { throw new Error('offline'); } });
      await waitFor(() => expect(value('Target')).toBe(''));
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  it('sends the checked record with Harnold changes', async () => {
    const props = show();
    fireEvent.change(screen.getByLabelText('Area in ha on Top rows'), { target: { value: '0.25' } });
    fireEvent.change(screen.getByLabelText('Target'), { target: { value: ' Black spot ' } });
    fireEvent.change(screen.getByLabelText('Justification'), { target: { value: 'Wet week coming' } });
    fireEvent.change(screen.getByLabelText('Weather'), { target: { value: 'Calm, 14 degrees' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send to BioGro diary' }));
    await waitFor(() => expect(props.onSend).toHaveBeenCalled());
    expect(vi.mocked(props.onSend).mock.calls[0][0]).toEqual({
      blocks: [
        { placeId: 'pl1', name: 'Top rows', litres: 150, crop: 'Apples', areaHa: 0.25, trees: '' },
        { placeId: 'pl2', name: 'Bottom rows', litres: 50, crop: 'Pears', areaHa: 0.05, trees: '' },
      ],
      date: '2026-12-15', target: 'Black spot', justification: 'Wet week coming', weather: 'Calm, 14 degrees',
    });
  });

  it('asks for a target and a crop on each block before sending', () => {
    const props = show({ blocksInfo: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Send to BioGro diary' }));
    expect(screen.getByRole('alert').textContent).toBe('Put in the crop on each block.');
    fireEvent.change(screen.getByLabelText('Crop on Bottom rows'), { target: { value: 'Pears' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send to BioGro diary' }));
    expect(screen.getByRole('alert').textContent).toBe('Put in the target.');
    fireEvent.change(screen.getByLabelText('Area in ha on Top rows'), { target: { value: '-1' } });
    fireEvent.change(screen.getByLabelText('Target'), { target: { value: 'Mildew' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send to BioGro diary' }));
    expect(screen.getByRole('alert').textContent).toBe('Area must be a number of hectares, or left empty.');
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it('shows the warnings and whether they were checked with Harnold', () => {
    show({ record: testRecord({ warnings: ['Copper and lime sulphur need 10 days apart.'], checkedWithHarnold: true }) });
    expect(screen.getByTestId('biogro-warnings').textContent).toContain('Copper and lime sulphur need 10 days apart.');
    expect(screen.getByTestId('biogro-warnings').textContent).toContain('Checked with Harnold');
    cleanup();
    show({ record: testRecord({ warnings: ['Not on the BioGro list.'], checkedWithHarnold: false }) });
    expect(screen.getByTestId('biogro-warnings').textContent).toContain('Not checked with Harnold');
  });

  it('marks a record not applied', async () => {
    const props = show();
    fireEvent.click(screen.getByRole('button', { name: 'Not applied' }));
    await waitFor(() => expect(props.onNotApplied).toHaveBeenCalled());
  });

  it('shows why a send failed and keeps the changes', async () => {
    const props = show({ onSend: vi.fn(async () => { throw new Error('The diary line is in, but the copper load line could not be written.'); }) });
    fireEvent.change(screen.getByLabelText('Target'), { target: { value: 'Black spot' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send to BioGro diary' }));
    expect((await screen.findByRole('alert')).textContent).toContain('copper load line');
    expect((screen.getByLabelText('Target') as HTMLInputElement).value).toBe('Black spot');
    void props;
  });
});
