import type { SprayRecordInput } from '@workspace/api-client-react';

/**
 * BioGro records wait here on the phone until the server has them. Each has
 * its own id, made on the phone, so a send that is tried again is kept once.
 */
export type QueuedRecord = { id: string; input: SprayRecordInput; queuedAt: number };

/** A job made offline may take a while to reach the server; wait this long for it. */
const WAIT_FOR_JOB_MS = 3 * 24 * 60 * 60 * 1000;
const key = (scope: string) => `farm-spray-outbox:${scope}`;

function read(scope: string): QueuedRecord[] {
  try {
    const stored = JSON.parse(localStorage.getItem(key(scope)) ?? '[]');
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

function write(scope: string, records: QueuedRecord[]): void {
  try {
    if (records.length) localStorage.setItem(key(scope), JSON.stringify(records));
    else localStorage.removeItem(key(scope));
  } catch {
    // Storage blocked: the record is only lost if the send below also fails.
  }
}

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `rec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function pendingSprayRecords(scope: string): QueuedRecord[] {
  return read(scope);
}

export function hasPendingRecord(scope: string, taskId: string): boolean {
  return read(scope).some((record) => record.input.taskId === taskId);
}

/** Queues a record and gives back its id. */
export function queueSprayRecord(scope: string, input: SprayRecordInput, now = Date.now()): string {
  const id = newId();
  write(scope, [...read(scope), { id, input, queuedAt: now }]);
  return id;
}

function statusOf(error: unknown): number | null {
  return error && typeof error === 'object' && 'status' in error && typeof error.status === 'number' ? error.status : null;
}

/** Sends what is waiting. Keeps records when there is no signal; drops ones the server refuses. */
export async function flushSprayRecords(
  scope: string,
  send: (id: string, input: SprayRecordInput) => Promise<unknown>,
  now = Date.now(),
): Promise<{ sent: number; dropped: Array<{ taskId: string; message: string }> }> {
  const dropped: Array<{ taskId: string; message: string }> = [];
  let sent = 0;
  for (const record of read(scope)) {
    const finish = () => write(scope, read(scope).filter((item) => item.id !== record.id));
    try {
      await send(record.id, record.input);
      finish();
      sent += 1;
    } catch (error) {
      const status = statusOf(error);
      const message = error instanceof Error ? error.message : 'The BioGro record was not saved.';
      if (status === 404 && now - record.queuedAt < WAIT_FOR_JOB_MS) continue;
      if (status === 401 || status === 408 || status === 429) continue;
      if (status !== null && status >= 400 && status < 500) {
        finish();
        dropped.push({ taskId: record.input.taskId, message });
      }
    }
  }
  return { sent, dropped };
}
