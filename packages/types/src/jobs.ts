export const SYSTEM_QUEUE = 'system';
export const HEARTBEAT_JOB = 'heartbeat';

/** The worker refreshes this Redis key; the API reads it to report whether jobs are being processed. */
export const WORKER_HEARTBEAT_KEY = 'tastora:worker:heartbeat';
export const WORKER_HEARTBEAT_INTERVAL_MS = 10_000;
/** Three missed beats before the worker is considered down. */
export const WORKER_HEARTBEAT_TTL_MS = 3 * WORKER_HEARTBEAT_INTERVAL_MS;
