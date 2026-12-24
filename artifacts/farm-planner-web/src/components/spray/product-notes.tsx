import type { MixItem, SprayProduct } from '@workspace/api-client-react';
import { formatPh, jarAmount, type MixFit } from '@workspace/planner-rules';
import { productFor } from '@/lib/spray-mix';

const FIT: Record<MixFit['level'], { label: string; box: string; text: string }> = {
  ok: { label: 'Can go in', box: 'border-green-300 bg-green-50 text-green-900', text: 'text-green-800' },
  test: { label: 'Check first', box: 'border-orange-300 bg-orange-50 text-orange-900', text: 'text-orange-700' },
  no: { label: 'Keep apart', box: 'border-red-400 bg-red-50 text-red-800', text: 'text-red-700' },
};

/** Whether the product picked can go in the mix, and why. */
export function FitBox({ fit }: { fit: MixFit }) {
  return <p data-testid="mix-fit" data-level={fit.level} className={`rounded-xl border p-3 text-sm ${FIT[fit.level].box}`}><span className="font-semibold">{FIT[fit.level].label}.</span> {fit.reason}</p>;
}

/** The short form for a line in the product list. */
export function FitTag({ fit }: { fit: MixFit }) {
  return <span data-level={fit.level} className={`block text-xs font-semibold ${FIT[fit.level].text}`}>{FIT[fit.level].label}</span>;
}

/** A product's pH and how to mix it. */
export function ProductNotes({ product, testId }: { product: SprayProduct; testId?: string }) {
  return (
    <div data-testid={testId} className="space-y-1 text-xs">
      <p><span className="font-semibold">{formatPh(product.phLow, product.phHigh) || 'pH not known'}</span>{product.phNote && <span className="text-[hsl(var(--muted-foreground))]"> {product.phNote}</span>}</p>
      {product.howTo && <p className="whitespace-pre-line text-sm">{product.howTo}</p>}
    </div>
  );
}

/** Under a mix: how each product goes in, and the amounts for a small jar test. */
export function MixGuide({ items, products }: { items: MixItem[]; products: SprayProduct[] }) {
  const named = items.filter((item) => item.name.trim());
  if (!named.length) return null;
  return (
    <details data-testid="mix-guide" className="rounded-xl border border-[hsl(var(--border))] px-3">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">How to mix, pH and jar test</summary>
      <div className="space-y-4 pb-3">
        <div className="space-y-1 text-sm">
          <p className="font-semibold">Jar test in 1 L of water</p>
          <ul>
            {named.map((item) => <li key={item.id} className="flex justify-between gap-3"><span>{item.name}</span><span className="font-semibold tabular-nums">{jarAmount(item.amount, item.unit)}</span></li>)}
          </ul>
          <p className="text-xs text-[hsl(var(--muted-foreground))]">Same water and same order as the tank. Shake, wait 30 minutes and check the pH with a strip. Lumps, sludge or layers: do not mix them.</p>
        </div>
        {named.map((item) => {
          const product = productFor(item, products);
          return product && <div key={item.id} className="space-y-1"><p className="text-sm font-semibold">{item.name}</p><ProductNotes product={product} /></div>;
        })}
      </div>
    </details>
  );
}
