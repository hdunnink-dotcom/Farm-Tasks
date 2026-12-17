import type { FarmTask } from '@workspace/api-client-react';
import { usePlaces } from '@/hooks/use-places';
import { useSpraySetup } from '@/hooks/use-spray-setup';
import { EMPTY_SPRAY_SETUP } from '@/lib/spray-mix';
import { localAucklandDateKey } from '@/lib/task-calendar';
import { MixPanel } from './mix-panel';

/** The mix panel with the farm's stock, rules and places loaded. */
export function JobMix({ task }: { task: FarmTask }) {
  const setup = useSpraySetup(true).data ?? EMPTY_SPRAY_SETUP;
  const places = usePlaces(true).data ?? [];
  return <MixPanel task={task} setup={setup} places={places} today={localAucklandDateKey()} />;
}
