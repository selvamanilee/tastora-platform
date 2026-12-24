export const SERVICE_NAMES = ['database', 'cache', 'worker'] as const;
export type ServiceName = (typeof SERVICE_NAMES)[number];

export type ServiceState = 'up' | 'down';

export interface PlatformStatus {
  /** `down` when the API cannot serve requests; `degraded` when only the worker is missing. */
  status: 'ok' | 'degraded' | 'down';
  services: Record<ServiceName, ServiceState>;
  /** ISO 8601, UTC. */
  checkedAt: string;
}
