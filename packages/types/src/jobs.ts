export const SYSTEM_QUEUE = 'system';
export const HEARTBEAT_JOB = 'heartbeat';

/** The worker refreshes this Redis key; the API reads it to report whether jobs are being processed. */
export const WORKER_HEARTBEAT_KEY = 'tastora:worker:heartbeat';
export const WORKER_HEARTBEAT_INTERVAL_MS = 10_000;
/** Three missed beats before the worker is considered down. */
export const WORKER_HEARTBEAT_TTL_MS = 3 * WORKER_HEARTBEAT_INTERVAL_MS;

/** Messages to people. Each job names a row of `outgoing_messages`, and holds nothing personal. */
export const MESSAGES_QUEUE = 'messages';
export const SEND_MESSAGE_JOB = 'send';
export interface SendMessageJob {
  messageId: string;
}
/** Tries again after 15 s, 30 s, 1, 2 and 4 minutes. */
export const MESSAGE_ATTEMPTS = 6;
export const MESSAGE_RETRY_MS = 15_000;
