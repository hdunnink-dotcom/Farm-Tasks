import { useAuth } from '@clerk/react';
import { useQueryClient } from '@tanstack/react-query';
import { closeStockFlag, flagStockLow, markStockArrived, markStockOrdered, setStock } from '@workspace/api-client-react';
import { PageHeader, PlannerShell } from '@/components/farm-planner';
import { StockView } from '@/components/stock/stock-view';
import { useMe } from '@/hooks/use-me';
import { serverMessage } from '@/hooks/use-plan-actions';
import { STOCK_QUERY_KEY, useStock } from '@/hooks/use-stock';
import { AUTH_DISABLED } from '@/lib/auth-config';

/** Stock on hand. Anyone says Running low; Harnold keeps the counts and the To order list. */
export default function StockPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const me = useMe(AUTH_DISABLED || Boolean(isLoaded && isSignedIn)).data;
  const stock = useStock(Boolean(me));
  const queryClient = useQueryClient();
  const act = async (work: () => Promise<unknown>, fallback: string) => {
    try {
      await work();
    } catch (cause) {
      throw new Error(serverMessage(cause, fallback));
    }
    await queryClient.invalidateQueries({ queryKey: STOCK_QUERY_KEY });
  };

  return (
    <PlannerShell>
      <div className="page-enter mx-auto w-full max-w-3xl px-4 py-5 md:px-8 md:py-8">
        <PageHeader eyebrow="Inputs" title="Stock" />
        {!me ? null : stock.isError && !stock.data ? (
          <p role="alert" className="rounded-lg bg-[hsl(42_74%_88%)] p-3 text-sm">{serverMessage(stock.error, 'Could not load the stock.')}</p>
        ) : stock.data ? (
          <StockView
            items={stock.data.items}
            flags={stock.data.flags}
            isHarnold={me.role === 'master'}
            onLow={(productId, note) => act(() => flagStockLow(productId, { note }), 'Could not tell Harnold. Try again.')}
            onSet={(productId, values) => act(() => setStock(productId, values), 'Could not save the count.')}
            onOrdered={(flagId) => act(() => markStockOrdered(flagId), 'Could not change the To order list.')}
            onArrived={(flagId, amount) => act(() => markStockArrived(flagId, { amount }), 'Could not change the To order list.')}
            onClose={(flagId) => act(() => closeStockFlag(flagId), 'Could not change the To order list.')}
          />
        ) : null}
      </div>
    </PlannerShell>
  );
}
