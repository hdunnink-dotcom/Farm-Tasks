import { useAuth } from '@clerk/react';
import { useQueryClient } from '@tanstack/react-query';
import { applySavedMix, deleteSavedMix, importSprayProducts, saveSavedMix, setSprayProducts, setSprayRules } from '@workspace/api-client-react';
import { PageHeader, PlannerShell } from '@/components/farm-planner';
import { SavedMixesView } from '@/components/spray/saved-mixes-view';
import { SpraySetupView } from '@/components/spray/spray-setup-view';
import { useMe } from '@/hooks/use-me';
import { serverMessage } from '@/hooks/use-plan-actions';
import { SAVED_MIXES_QUERY_KEY, SPRAY_SETUP_QUERY_KEY, useSavedMixes, useSpraySetup } from '@/hooks/use-spray-setup';
import { AUTH_DISABLED } from '@/lib/auth-config';

/** Harnold's spray stock list and mixing rules. */
export default function SpraySetupPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const me = useMe(AUTH_DISABLED || Boolean(isLoaded && isSignedIn)).data;
  const isHarnold = me?.role === 'master';
  const setup = useSpraySetup(isHarnold);
  const mixes = useSavedMixes(isHarnold).data ?? [];
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: SPRAY_SETUP_QUERY_KEY });
  const refreshMixes = () => queryClient.invalidateQueries({ queryKey: SAVED_MIXES_QUERY_KEY });
  const guard = async <T,>(work: () => Promise<T>, fallback: string): Promise<T> => {
    try { return await work(); } catch (cause) { throw new Error(serverMessage(cause, fallback)); }
  };

  return (
    <PlannerShell>
      <div className="page-enter mx-auto w-full max-w-4xl px-4 py-5 md:px-8 md:py-8">
        <PageHeader eyebrow="Spray jobs" title="Stock and rules" />
        {!me ? null : !isHarnold ? (
          <p role="alert" className="rounded-lg bg-[hsl(42_74%_88%)] p-3 text-sm">Only Harnold sets up the spray stock and rules.</p>
        ) : setup.isError && !setup.data ? (
          <p role="alert" className="rounded-lg bg-[hsl(42_74%_88%)] p-3 text-sm">{serverMessage(setup.error, 'Could not load the stock list.')}</p>
        ) : setup.data ? (
          <div className="space-y-8">
          <SpraySetupView
            products={setup.data.products}
            rules={setup.data.rules}
            onSaveProducts={(products) => guard(async () => { await setSprayProducts({ products }); await refresh(); }, 'Could not save the stock list.')}
            onSaveRules={(rules) => guard(async () => { await setSprayRules({ rules }); await refresh(); }, 'Could not save the rules.')}
            onImport={() => guard(async () => { const result = await importSprayProducts(); await refresh(); return result; }, 'Could not read the input register.')}
          />
          <SavedMixesView
            mixes={mixes}
            products={setup.data.products}
            rules={setup.data.rules}
            onSave={(id, input) => guard(async () => { const saved = await saveSavedMix(id, input); await refreshMixes(); return saved; }, 'Could not save the mix.')}
            onDelete={(id) => guard(async () => { await deleteSavedMix(id); await refreshMixes(); }, 'Could not delete the mix.')}
            onApply={(id) => guard(async () => { const applied = await applySavedMix(id); await queryClient.invalidateQueries({ queryKey: ['/api/tasks'] }); return applied; }, 'Could not update the jobs.')}
          />
          </div>
        ) : null}
      </div>
    </PlannerShell>
  );
}
