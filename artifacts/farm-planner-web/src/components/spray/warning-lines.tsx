import { AlertTriangle } from 'lucide-react';
import type { MixWarning } from '@workspace/planner-rules';

type Warning = Pick<MixWarning, 'message' | 'level'> & { ruleId?: string };

/** Red stops first ("!" for not compatible or wrong crop or time), then orange checks (triangle). */
export function WarningLines({ warnings, testId, children }: { warnings: Warning[]; testId: string; children?: React.ReactNode }) {
  if (!warnings.length) return null;
  const sorted = [...warnings.filter((warning) => warning.level === 'danger'), ...warnings.filter((warning) => warning.level !== 'danger')];
  const danger = sorted[0].level === 'danger';
  return (
    <div data-testid={testId} data-level={danger ? 'danger' : 'caution'}
      className={`space-y-2 rounded-xl border p-3 text-sm ${danger ? 'border-red-400 bg-red-50' : 'border-orange-300 bg-orange-50'}`}>
      <ul className="space-y-1">
        {sorted.map((warning) => warning.level === 'danger'
          ? <li key={warning.ruleId ?? warning.message} data-level="danger" className="flex gap-2 font-semibold text-red-800">
              <span aria-hidden="true" className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-red-600 text-[11px] font-bold leading-none text-white">!</span>{warning.message}
            </li>
          : <li key={warning.ruleId ?? warning.message} data-level="caution" className="flex gap-2 text-orange-900">
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-orange-600" aria-hidden="true" />{warning.message}
            </li>)}
      </ul>
      {children}
    </div>
  );
}
