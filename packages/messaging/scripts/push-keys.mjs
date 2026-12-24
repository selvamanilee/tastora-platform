// Prints new VAPID keys, with which push services tell Tastora from others.
import { stdout } from 'node:process';
import webPush from 'web-push';

const { publicKey, privateKey } = webPush.generateVAPIDKeys();
stdout.write(`WEB_PUSH_PUBLIC_KEY=${publicKey}
WEB_PUSH_PRIVATE_KEY=${privateKey}
WEB_PUSH_CONTACT=mailto:you@example.com
`);
