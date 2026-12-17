import { writeOnHand } from "./spray-sheet";
import { listStock } from "./stock-store";

type Log = { error: (details: object, message: string) => void };

/** Copies the counts to the Master Inputs tab in the background. A failure is logged, never shown. */
export function syncStockSheet(log: Log): void {
  void listStock()
    .then((list) => writeOnHand(list.items))
    .catch((error: unknown) => log.error({ err: error }, "Could not write stock counts to the Master sheet"));
}
