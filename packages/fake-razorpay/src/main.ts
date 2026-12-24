import { loadRootEnvFile } from '@tastora/config';
import { FakeRazorpay } from './fake-razorpay';

/** Runs the fake on the port of RAZORPAY_FAKE_URL, sending its events to the local API. */
async function main(): Promise<void> {
  loadRootEnvFile();
  const { RAZORPAY_FAKE_URL, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET } =
    process.env;
  if (!RAZORPAY_FAKE_URL || !RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET || !RAZORPAY_WEBHOOK_SECRET) {
    throw new Error('Set RAZORPAY_FAKE_URL and the three RAZORPAY_ keys. See .env.example.');
  }
  const fake = new FakeRazorpay({
    keyId: RAZORPAY_KEY_ID,
    keySecret: RAZORPAY_KEY_SECRET,
    webhookSecret: RAZORPAY_WEBHOOK_SECRET,
    webhookUrl: `http://localhost:${process.env.API_PORT ?? 3001}/api/v1/payments/webhook/razorpay`,
  });
  console.log(`Fake Razorpay on ${await fake.listen(Number(new URL(RAZORPAY_FAKE_URL).port))}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
