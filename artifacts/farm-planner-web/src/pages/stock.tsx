import { useAuth } from '@clerk/react';
import { useQueryClient } from '@tanstack/react-query';
import { flagStockLow, setStock } from '@workspace/api-client-react';
import { aucklandDate } from '@workspace/planner-rules';
import { PageHeader, PlannerShell } from '@/components/farm-planner';
import { ShoppingView } from '@/components/shopping/shopping-view';
import { StockView } from '@/components/stock/stock-view';
import { useMe } from '@/hooks/use-me';
import { serverMessage } from '@/hooks/use-plan-actions';
import { SHOPPING_QUERY_KEY, useShopping } from '@/hooks/use-shopping';
import { STOCK_QUERY_KEY, useStock } from '@/hooks/use-stock';
import { AUTH_DISABLED } from '@/lib/auth-config';

const problem = 'rounded-lg bg-[hsl(42_74%_88%)] p-3 text-sm';

/** The shopping list, with the stock on hand under it. Running low puts a product on the list. */
export default function StockPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const me = useMe(AUTH_DISABLED || Boolean(isLoaded && isSignedIn)).data;
  const stock = useStock(Boolean(me));
  const shopping = useShopping(me?.clerkId ?? null, me?.displayName || 'You');
  const queryClient = useQueryClient();
  const act = async (work: () => Promise<unknown>, fallback: string) => {
    try {
      await work();
    } catch (cause) {
      throw new Error(serverMessage(cause, fallback));
    }
    await Promise.all([STOCK_QUERY_KEY, SHOPPING_QUERY_KEY].map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  };

  return (
    <PlannerShell>
      <div className="page-enter mx-auto w-full max-w-3xl px-4 py-5 md:px-8 md:py-8">
        <PageHeader eyebrow="For a town run" title="Shopping and stock" />
        {me && (
          <div className="space-y-10">
            {shopping.failed && <p role="alert" className={problem}>Could not load the shopping list. What you add is kept on this phone.</p>}
            <ShoppingView
              items={shopping.list.items} shops={shopping.list.shops} canShop={shopping.list.canShop} products={stock.data?.items.map((item) => item.name) ?? []}
              today={aucklandDate(new Date())} isWaiting={shopping.isWaiting} onAdd={(values) => shopping.add(values)} onMark={shopping.mark} onChange={shopping.change}
            />
            {stock.data ? (
              <StockView
                items={stock.data.items}
                flags={stock.data.flags}
                isHarnold={me.role === 'master'}
                onLow={(productId, note) => act(() => flagStockLow(productId, { note }), 'Could not tell Harnold. Try again.')}
                onSet={(productId, values) => act(() => setStock(productId, values), 'Could not save the count.')}
              />
            ) : stock.isError ? <p role="alert" className={problem}>{serverMessage(stock.error, 'Could not load the stock.')}</p> : null}
          </div>
        )}
      </div>
    </PlannerShell>
  );
}
