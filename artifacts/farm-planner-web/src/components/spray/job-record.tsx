import type { FarmTask, SprayRecordInput } from '@workspace/api-client-react';
import { usePlaces } from '@/hooks/use-places';
import { useSpraySetup } from '@/hooks/use-spray-setup';
import { EMPTY_SPRAY_SETUP, orderedMix, warningsForMix } from '@/lib/spray-mix';
import { readSprayProgress, tanksMixed } from '@/lib/spray-progress';
import { RecordSheet } from './record-sheet';

/** The record sheet filled from the job's mix and the tank progress on this phone. */
export function JobRecord({ task, date, onSave, onClose }: { task: FarmTask; date: string; onSave: (input: SprayRecordInput) => void; onClose: () => void }) {
  const setup = useSpraySetup(true).data ?? EMPTY_SPRAY_SETUP;
  const places = usePlaces(true).data ?? [];
  const progress = readSprayProgress(task.id);
  const items = orderedMix(task.mix ?? [], progress.extras, setup.products, setup.rules);
  const warnings = warningsForMix({ items, task, places, setup, date }).map((warning) => warning.message);
  return (
    <RecordSheet task={task} items={items} warnings={warnings} checked={progress.checked} tankLitres={progress.tankLitres}
      tanks={tanksMixed(progress)} blocksInfo={setup.blocks} places={places} date={date} onSave={onSave} onClose={onClose} />
  );
}
