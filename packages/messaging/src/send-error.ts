/**
 * - `temporary`: nothing was sent, and trying later may work.
 * - `permanent`: it was refused, and would be again.
 * - `unknown`: no answer came, so it may have been sent.
 * - `gone`: the device does not listen any more.
 */
export type SendProblem = 'temporary' | 'permanent' | 'unknown' | 'gone';

export class SendError extends Error {
  constructor(
    readonly problem: SendProblem,
    /** Read by staff. Must not contain the address or the message. */
    message: string,
  ) {
    super(message);
    this.name = 'SendError';
  }
}

export interface Sent {
  /** What the provider calls the message. */
  providerId: string | null;
}

const TIMEOUT_MS = 15_000;
/** The connection was never made, so the request cannot have arrived. */
const NOT_CONNECTED = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
]);

/** A request to a provider. Throws a SendError when no answer comes. */
export async function request(name: string, url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    const { cause } = error as { cause?: { code?: string } };
    if (NOT_CONNECTED.has(cause?.code ?? '')) {
      throw new SendError('temporary', `${name} could not be reached.`);
    }
    throw new SendError('unknown', `${name} did not answer. The message may have been sent.`);
  }
}

/** Too many requests and trouble at the provider pass. Anything else is about this message. */
export const problemOf = (status: number): SendProblem =>
  status === 429 || status >= 500 ? 'temporary' : 'permanent';
