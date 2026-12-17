import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { SprayImportResult, SprayProduct, SprayRule } from '@workspace/api-client-react';

type ProductRow = SprayProduct & { tagsText: string; copperText: string };
type RuleRow = SprayRule & { tagsAText: string; tagsBText: string; placesText: string };

const KINDS: Array<{ value: SprayRule['kind']; label: string }> = [
  { value: 'never-mix', label: 'Never mix these with those' },
  { value: 'gap', label: 'Days between these and those' },
  { value: 'not-on', label: 'Not on these places' },
  { value: 'alone', label: 'Goes in the tank alone' },
  { value: 'needs', label: 'These need those in the mix' },
  { value: 'last', label: 'Goes in last' },
  { value: 'on-hold', label: 'On hold' },
];

const words = (text: string) => text.split(',').map((word) => word.trim()).filter(Boolean);
const toProductRow = (product: SprayProduct): ProductRow => ({
  ...product, tagsText: product.tags.join(', '), copperText: product.copperFraction === null ? '' : String(Number((product.copperFraction * 100).toPrecision(4))),
});
const toRuleRow = (rule: SprayRule): RuleRow => ({ ...rule, tagsAText: rule.tagsA.join(', '), tagsBText: rule.tagsB.join(', '), placesText: rule.places.join(', ') });
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

const field = 'min-h-11 rounded-lg border border-[hsl(var(--border))] bg-transparent px-2 text-sm';
const button = 'inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[hsl(var(--border))] px-3 text-sm font-semibold disabled:opacity-50';
const primary = 'inline-flex min-h-11 items-center rounded-lg bg-[hsl(var(--primary))] px-4 text-sm font-semibold text-[hsl(var(--primary-foreground))] disabled:opacity-50';

/** Harnold's spray stock list and mixing rules. */
export function SpraySetupView({ products, rules, onSaveProducts, onSaveRules, onImport }: {
  products: SprayProduct[];
  rules: SprayRule[];
  onSaveProducts: (products: SprayProduct[]) => Promise<unknown>;
  onSaveRules: (rules: SprayRule[]) => Promise<unknown>;
  onImport: () => Promise<SprayImportResult>;
}) {
  const [stock, setStock] = useState(() => products.map(toProductRow));
  const [ruleRows, setRuleRows] = useState(() => rules.map(toRuleRow));
  const [busy, setBusy] = useState('');
  const [status, setStatus] = useState('');
  const [problem, setProblem] = useState('');
  useEffect(() => setStock(products.map(toProductRow)), [products]);
  useEffect(() => setRuleRows(rules.map(toRuleRow)), [rules]);

  const editProduct = (index: number, change: Partial<ProductRow>) => setStock(stock.map((row, at) => at === index ? { ...row, ...change } : row));
  const editRule = (index: number, change: Partial<RuleRow>) => { setProblem(''); setRuleRows(ruleRows.map((row, at) => at === index ? { ...row, ...change } : row)); };

  const run = async (label: string, work: () => Promise<string>) => {
    setBusy(label); setProblem(''); setStatus('');
    try { setStatus(await work()); } catch (cause) { setProblem(cause instanceof Error ? cause.message : 'That did not work. Try again.'); } finally { setBusy(''); }
  };

  const saveStock = () => run('stock', async () => {
    await onSaveProducts(stock.filter((row) => row.name.trim()).map(({ tagsText, copperText, ...product }) => {
      const percent = Number(copperText);
      return { ...product, name: product.name.trim(), tags: words(tagsText), copperFraction: copperText.trim() && Number.isFinite(percent) ? Math.min(1, Math.max(0, percent / 100)) : null };
    }));
    return 'Stock list saved.';
  });
  const saveRules = () => {
    if (ruleRows.some((row) => !row.message.trim())) { setProblem('Every rule needs a message the crew will see.'); return; }
    void run('rules', async () => {
      await onSaveRules(ruleRows.map(({ tagsAText, tagsBText, placesText, ...rule }) => ({ ...rule, message: rule.message.trim(), tagsA: words(tagsAText), tagsB: words(tagsBText), places: words(placesText) })));
      return 'Rules saved.';
    });
  };
  const load = () => run('import', async () => {
    const result = await onImport();
    setStock(result.products.map(toProductRow));
    return `${result.added} added and ${result.updated} updated from the input register.`;
  });

  return (
    <div className="space-y-8">
      {status && <p role="status" className="rounded-lg bg-[hsl(140_35%_90%)] p-3 text-sm">{status}</p>}
      {problem && <p role="alert" className="rounded-lg bg-[hsl(42_74%_88%)] p-3 text-sm">{problem}</p>}

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-serif text-xl font-semibold">Stock</h2>
            <p className="text-xs text-[hsl(var(--muted-foreground))]">Tags tie a product to the rules, for example copper, lime-sulphur, sulphur, biology, seaweed, fish, borozinc.</p>
          </div>
          <button type="button" className={button} disabled={Boolean(busy)} onClick={() => void load()}>Load from input register</button>
        </div>
        <ul className="space-y-2">
          {stock.map((row, index) => {
            const name = row.name.trim() || 'new product';
            return (
              <li key={row.id} className={`grid gap-2 rounded-lg border border-[hsl(var(--border))] p-3 sm:grid-cols-[1.4fr_auto_1.4fr_auto_auto_auto] sm:items-center ${row.hidden ? 'opacity-60' : ''}`}>
                <input aria-label={`Name of ${name}`} value={row.name} maxLength={120} onChange={(event) => editProduct(index, { name: event.target.value })} className={field} />
                <select aria-label={`Unit of ${name}`} value={row.unit} onChange={(event) => editProduct(index, { unit: event.target.value as SprayProduct['unit'] })} className={field}>
                  <option value="L">L</option><option value="kg">kg</option>
                </select>
                <input aria-label={`Tags for ${name}`} value={row.tagsText} placeholder="Tags" onChange={(event) => editProduct(index, { tagsText: event.target.value })} className={field} />
                <label className="flex items-center gap-1 text-xs">Cu %
                  <input aria-label={`Copper % in ${name}`} type="number" inputMode="decimal" min={0} max={100} value={row.copperText} onChange={(event) => editProduct(index, { copperText: event.target.value })} className={`${field} w-16`} />
                </label>
                <label className="flex min-h-11 items-center gap-2 text-xs"><input type="checkbox" aria-label={`BioGro approved: ${name}`} checked={row.approved} onChange={(event) => editProduct(index, { approved: event.target.checked })} className="size-5" />Approved</label>
                <label className="flex min-h-11 items-center gap-2 text-xs"><input type="checkbox" aria-label={`Hide ${name}`} checked={row.hidden} onChange={(event) => editProduct(index, { hidden: event.target.checked })} className="size-5" />Hide</label>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => setStock([...stock, toProductRow({ id: newId('product'), name: '', unit: 'L', tags: [], approved: false, approvalNote: '', copperFraction: null, hidden: false })])}><Plus size={15} aria-hidden="true" />Add product</button>
          <button type="button" className={primary} disabled={Boolean(busy)} onClick={() => void saveStock()}>{busy === 'stock' ? 'Saving' : 'Save stock list'}</button>
        </div>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="font-serif text-xl font-semibold">Mixing rules</h2>
          <p className="text-xs text-[hsl(var(--muted-foreground))]">The crew see the message when a mix breaks a rule. They can carry on once they tick "Checked with Harnold".</p>
        </div>
        <ol className="space-y-3">
          {ruleRows.map((row, index) => {
            const n = index + 1;
            return (
              <li key={row.id} className={`space-y-2 rounded-lg border border-[hsl(var(--border))] p-3 ${row.on ? '' : 'opacity-60'}`}>
                <div className="flex items-center gap-2">
                  <input aria-label={`Message for rule ${n}`} value={row.message} maxLength={300} placeholder="What the crew see" onChange={(event) => editRule(index, { message: event.target.value })} className={`${field} flex-1`} />
                  <label className="flex min-h-11 items-center gap-2 text-xs"><input type="checkbox" aria-label={`Rule ${n} on`} checked={row.on} onChange={(event) => editRule(index, { on: event.target.checked })} className="size-5" />On</label>
                  <button type="button" aria-label={`Remove rule ${n}`} onClick={() => setRuleRows(ruleRows.filter((_, at) => at !== index))} className="flex size-11 items-center justify-center rounded-full hover:bg-[hsl(var(--muted))]"><X size={15} /></button>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <select aria-label={`Kind of rule ${n}`} value={row.kind} onChange={(event) => editRule(index, { kind: event.target.value as SprayRule['kind'] })} className={field}>
                    {KINDS.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}
                  </select>
                  <input aria-label={`Products for rule ${n}`} value={row.tagsAText} placeholder="These tags" onChange={(event) => editRule(index, { tagsAText: event.target.value })} className={field} />
                  <input aria-label={`Other products for rule ${n}`} value={row.tagsBText} placeholder="Those tags" onChange={(event) => editRule(index, { tagsBText: event.target.value })} className={field} />
                  <input aria-label={`Places for rule ${n}`} value={row.placesText} placeholder="Places (words in the name)" onChange={(event) => editRule(index, { placesText: event.target.value })} className={field} />
                  <label className="flex items-center gap-2 text-xs">Days
                    <input aria-label={`Days for rule ${n}`} type="number" min={0} max={365} value={row.days} onChange={(event) => editRule(index, { days: Math.max(0, Math.min(365, Number(event.target.value) || 0)) })} className={`${field} w-20`} />
                  </label>
                  <label className="flex min-h-11 items-center gap-2 text-xs"><input type="checkbox" aria-label={`Both ways for rule ${n}`} checked={row.bothWays} onChange={(event) => editRule(index, { bothWays: event.target.checked })} className="size-5" />Both ways</label>
                </div>
              </li>
            );
          })}
        </ol>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => setRuleRows([...ruleRows, toRuleRow({ id: newId('rule'), kind: 'never-mix', tagsA: [], tagsB: [], days: 0, places: [], bothWays: false, message: '', on: true })])}><Plus size={15} aria-hidden="true" />Add rule</button>
          <button type="button" className={primary} disabled={Boolean(busy)} onClick={saveRules}>{busy === 'rules' ? 'Saving' : 'Save rules'}</button>
        </div>
      </section>
    </div>
  );
}
