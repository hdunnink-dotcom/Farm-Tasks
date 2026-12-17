import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MixPanel } from './mix-panel';
import { TEST_SETUP, TEST_STOCK, testLine, testProduct } from './spray-test-data';
import { testJob } from '@/components/plan/plan-test-data';
import { testPlace } from '@/components/place-test-data';

const places = [testPlace('o1', 'Orchards', 'Apple block'), testPlace('o2', 'Orchards', 'Stonefruit block')];
const job = (extra = {}) => testJob('j1', {
  placeIds: ['o1'],
  mix: [testLine('m1', 'p1', 'Sea tonic', 2, 'L'), testLine('m2', 'p3', 'Copper powder', 90, 'g')],
  ...extra,
});
const show = (task = job()) => render(<MixPanel task={task} setup={TEST_SETUP} places={places} today="2026-12-17" />);
const amount = (id: string) => screen.getByTestId(`mix-amount-${id}`).textContent;
const names = () => screen.getAllByTestId(/^mix-line-/).map((line) => line.getAttribute('data-name'));
const tick = (name: string) => screen.getByRole('checkbox', { name: new RegExp(`^${name}`) }) as HTMLInputElement;

function addFromStock(product: string, perHundred: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Add from stock' }));
  fireEvent.change(screen.getByLabelText('Product'), { target: { value: product } });
  fireEvent.change(screen.getByLabelText('Amount per 100 L'), { target: { value: perHundred } });
  fireEvent.click(screen.getByRole('button', { name: 'Add to mix' }));
}

describe('MixPanel', () => {
  afterEach(() => { cleanup(); localStorage.clear(); });

  it('fills Add from stock with the farm rate for the job places, with the other rates as buttons', () => {
    const rated = testProduct('r1', 'Leaf feed', ['seaweed'], { rates: [{ label: 'stonefruit', amount: 3, unit: 'L' }, { label: 'apples', amount: 1.5, unit: 'L' }] });
    render(<MixPanel task={job()} setup={{ ...TEST_SETUP, products: [...TEST_STOCK, rated] }} places={places} today="2026-12-17" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add from stock' }));
    fireEvent.change(screen.getByLabelText('Product'), { target: { value: 'r1' } });
    const box = screen.getByLabelText('Amount per 100 L') as HTMLInputElement;
    expect(box.value).toBe('1.5');
    fireEvent.click(screen.getByRole('button', { name: '3 L stonefruit' }));
    expect(box.value).toBe('3');
  });

  it('links to stock for Running low', () => {
    show();
    expect(screen.getByRole('link', { name: 'Running low on something?' }).getAttribute('href')).toBe('/stock');
  });

  it('links to the spray list', () => {
    show();
    expect(screen.getByRole('link', { name: 'All planned sprays' }).getAttribute('href')).toBe('/sprays');
  });

  it('marks a red stop on the card', () => {
    show(job({ mix: [testLine('m1', 'p8', 'Sulphur dust', 300, 'g'), testLine('m2', 'p2', 'Fish brew', 1, 'L')] }));
    expect(screen.getByTestId('mix-warnings').getAttribute('data-level')).toBe('danger');
  });

  it('shows the amounts for the tank size picked', () => {
    show();
    expect(amount('m1')).toBe('2 L');
    expect(amount('m2')).toBe('90 g');
    fireEvent.click(screen.getByRole('button', { name: '40 L' }));
    expect(amount('m1')).toBe('800 mL');
    expect(amount('m2')).toBe('36 g');
    fireEvent.change(screen.getByLabelText('Tank size in litres'), { target: { value: '25' } });
    expect(amount('m2')).toBe('22.5 g');
  });

  it('lets the tank box be cleared and typed again', () => {
    show();
    const box = screen.getByLabelText('Tank size in litres') as HTMLInputElement;
    fireEvent.change(box, { target: { value: '' } });
    expect(box.value).toBe('');
    fireEvent.change(box, { target: { value: '25' } });
    expect(box.value).toBe('25');
    expect(amount('m2')).toBe('22.5 g');
    fireEvent.click(screen.getByRole('button', { name: '40 L' }));
    expect(box.value).toBe('40');
  });

  it('counts tanks and clears the ticks for the next one', () => {
    show();
    expect(screen.getByTestId('mix-tank').textContent).toBe('Tank 1');
    fireEvent.click(tick('Sea tonic'));
    fireEvent.click(tick('Copper powder'));
    fireEvent.click(screen.getByRole('button', { name: 'Next tank' }));
    expect(screen.getByTestId('mix-tank').textContent).toBe('Tank 2');
    expect(tick('Sea tonic').checked).toBe(false);
    expect(JSON.parse(localStorage.getItem('spray-progress:j1') ?? '{}').tanks).toBe(1);
  });

  it('keeps the ticks on the phone when the card is opened again', () => {
    show();
    fireEvent.click(tick('Sea tonic'));
    cleanup();
    show();
    expect(tick('Sea tonic').checked).toBe(true);
    expect(tick('Copper powder').checked).toBe(false);
  });

  it('warns when an added product does not go with the mix, and takes the Checked with Harnold tick', () => {
    show();
    expect(screen.getByTestId('mix-warnings').getAttribute('data-level')).toBe('caution');
    addFromStock('p4', '2');
    expect(names()).toContain('Lime sulphur');
    expect(screen.getByTestId('mix-warnings').getAttribute('data-level')).toBe('danger');
    expect(screen.getByTestId('mix-warnings').textContent).toContain('Never mix copper and lime sulphur.');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Checked with Harnold' }));
    expect(JSON.parse(localStorage.getItem('spray-progress:j1') ?? '{}').checked).toBe(true);
  });

  it('warns about a product without BioGro approval', () => {
    show();
    addFromStock('p5', '1');
    expect(screen.getByTestId('mix-warnings').textContent).toContain('Check BioGro approval before use: Mystery mix.');
  });

  it('adds extra products before Borozinc so it still goes in last', () => {
    show(job({ mix: [testLine('m1', 'p1', 'Sea tonic', 2, 'L'), testLine('m9', 'p6', 'Borozinc', 200, 'mL')] }));
    addFromStock('p2', '1');
    expect(names()).toEqual(['Sea tonic', 'Fish brew', 'Borozinc']);
    expect(screen.queryByTestId('mix-warnings')).toBeNull();
  });

  it('leaves hidden stock out of the list', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Add from stock' }));
    const options = Array.from((screen.getByLabelText('Product') as HTMLSelectElement).options).map((option) => option.textContent);
    expect(options).not.toContain('Old stuff');
  });

  it('can take an extra product out again', () => {
    show();
    addFromStock('p2', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Remove Fish brew' }));
    expect(names()).toEqual(['Sea tonic', 'Copper powder']);
  });

  it('only shows the mix on a done job', () => {
    show(job({ done: true }));
    expect(tick('Sea tonic').disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Add from stock' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next tank' })).toBeNull();
  });
});
