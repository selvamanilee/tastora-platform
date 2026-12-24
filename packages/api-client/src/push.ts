'use client';

import type { ApiClient } from './client';

/** Whose browser this is, for news. Someone else who signs in here has to agree for themselves. */
const WANTED_KEY = 'tastora.push';
const WORKER = '/sw.js';

export type PushState =
  /** This browser cannot do it. */
  | 'unsupported'
  /** An iPhone can, once the app is on its home screen. */
  | 'needs-install'
  /** The person said no, and only their browser's settings can change that. */
  | 'blocked'
  | 'off'
  | 'on';

export async function readPushState(userId: string): Promise<PushState> {
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
    return /iPhone|iPad/.test(navigator.userAgent) ? 'needs-install' : 'unsupported';
  }
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted' || readWanted() !== userId) return 'off';
  const registration = await navigator.serviceWorker.getRegistration('/');
  return (await registration?.pushManager.getSubscription()) ? 'on' : 'off';
}

/** Asks for permission, so call it from a click. Resolves to what became of it. */
export async function turnPushOn(
  client: ApiClient,
  userId: string,
  pushKey: string,
): Promise<PushState> {
  if ((await Notification.requestPermission()) !== 'granted') return readPushState(userId);
  await subscribe(client, pushKey);
  writeWanted(userId);
  return 'on';
}

export async function turnPushOff(client: ApiClient): Promise<PushState> {
  writeWanted(null);
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await client.removePushDevice(subscription.endpoint);
    await subscription.unsubscribe();
  }
  return 'off';
}

/**
 * Browsers replace addresses, and signing out ends what the server sends here. So someone who
 * wanted news in this browser is signed up again whenever they come back.
 */
export async function renewPush(client: ApiClient, userId: string): Promise<void> {
  if ((await readPushState(userId)) === 'unsupported' || readWanted() !== userId) return;
  if (Notification.permission !== 'granted') return;
  const { pushKey } = await client.getContactSettings();
  if (pushKey) await subscribe(client, pushKey);
}

async function subscribe(client: ApiClient, pushKey: string): Promise<void> {
  await navigator.serviceWorker.register(WORKER, { updateViaCache: 'none' });
  const { pushManager } = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: pushKey };
  let subscription = await pushManager.getSubscription();
  if (subscription && keyOf(subscription) !== pushKey) {
    // Made with keys that Tastora does not use any more.
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await pushManager.subscribe(options);
  const { endpoint, keys } = subscription.toJSON();
  await client.addPushDevice({
    endpoint: endpoint!,
    keys: { p256dh: keys!.p256dh!, auth: keys!.auth! },
  });
}

function keyOf({ options }: PushSubscription): string {
  const bytes = new Uint8Array(options.applicationServerKey ?? new ArrayBuffer());
  const text = btoa(String.fromCharCode(...bytes));
  return text.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

// Storage throws when a browser blocks it. Push then lasts until the person signs out.
function readWanted(): string | null {
  try {
    return localStorage.getItem(WANTED_KEY);
  } catch {
    return null;
  }
}

function writeWanted(userId: string | null): void {
  try {
    if (userId) localStorage.setItem(WANTED_KEY, userId);
    else localStorage.removeItem(WANTED_KEY);
  } catch {
    // See above.
  }
}
