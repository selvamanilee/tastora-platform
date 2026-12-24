import { ApiError } from '@tastora/api-client';
import type { VerifyPaymentInput } from '@tastora/schemas';
import type { OnlineCheckout } from '@tastora/types';

// Razorpay's own window takes the card, UPI or bank details. They never pass through Tastora.

interface RazorpayResult {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}
interface RazorpayOptions {
  key: string;
  order_id: string;
  amount: number;
  currency: 'INR';
  name: string;
  prefill: { name?: string; email?: string; contact: string };
  /** In seconds. After it, the window closes. */
  timeout: number;
  theme: { color: string };
  handler: (result: RazorpayResult) => void;
  modal: { ondismiss: () => void };
}
declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open: () => void };
  }
}

const LEAF = '#0b5d3b';

let loading: Promise<void> | undefined;

function loadScript(url: string): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      // So that the next press tries again.
      loading = undefined;
      reject(
        new ApiError(
          'CHECKOUT_BLOCKED',
          'We couldn’t open the payment window. Check your connection and any ad blocker, then try again.',
        ),
      );
    };
    document.head.append(script);
  });
  return loading;
}

/** Resolves when the window closes: with what to verify, or null when nothing was paid. */
export async function payWithRazorpay(
  checkout: OnlineCheckout,
  payBy: string,
): Promise<VerifyPaymentInput | null> {
  await loadScript(checkout.scriptUrl);
  const { Razorpay } = window;
  if (!Razorpay) throw new Error('The checkout script did not define Razorpay');
  const { name, email, phone } = checkout.prefill;
  return new Promise((resolve) => {
    new Razorpay({
      key: checkout.keyId,
      order_id: checkout.providerOrderId,
      amount: checkout.amountPaise,
      currency: 'INR',
      name: 'Tastora',
      prefill: { name: name ?? undefined, email: email ?? undefined, contact: phone },
      timeout: Math.max(60, Math.floor((new Date(payBy).getTime() - Date.now()) / 1000)),
      theme: { color: LEAF },
      handler: (result) =>
        resolve({
          providerOrderId: result.razorpay_order_id,
          providerPaymentId: result.razorpay_payment_id,
          signature: result.razorpay_signature,
        }),
      modal: { ondismiss: () => resolve(null) },
    }).open();
  });
}
