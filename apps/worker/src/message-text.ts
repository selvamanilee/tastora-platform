import type { Email } from '@tastora/messaging';

type Audience = 'customer' | 'partner' | 'delivery';
export type AppUrls = Record<Audience, string>;

interface Subject {
  audience: Audience;
  orderId: string | null;
  ticketId: string | null;
}

/** Where in the app someone sees what a notification is about. */
export function pathOf({ audience, orderId, ticketId }: Subject): string {
  if (ticketId) return `/support/${ticketId}`;
  // The other two apps open on the orders at hand.
  return audience === 'customer' && orderId ? `/orders/${orderId}` : '/';
}

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
/** Names in messages come from people. */
const escape = (text: string) => text.replace(/[&<>"']/g, (character) => ENTITIES[character]!);

export function toEmail(
  { title, message, ...subject }: Subject & { title: string; message: string },
  urls: AppUrls,
): Pick<Email, 'subject' | 'text' | 'html'> {
  const app = urls[subject.audience];
  const link = `${app}${pathOf(subject)}`;
  const account = `${app}/account`;
  const label = subject.ticketId ? 'Read the answer' : 'Open Tastora';
  const why = 'You get emails about your orders and questions. Switch them off in your account';
  return {
    // A line break would start a new header.
    subject: title.replace(/\s+/g, ' '),
    text: `${message}\n\n${label}: ${link}\n\n${why}: ${account}\n`,
    html: `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;font:16px/1.5 system-ui,sans-serif;color:#1f1a17">
<h1 style="margin:0 0 12px;font-size:22px">${escape(title)}</h1>
<p style="margin:0 0 20px">${escape(message)}</p>
<p style="margin:0 0 32px"><a href="${escape(link)}" style="color:#1f1a17;font-weight:600">${label}</a></p>
<p style="margin:0;font-size:14px;color:#5d534d">${why}: <a href="${escape(account)}" style="color:#5d534d">${escape(account)}</a></p>
</body>
</html>`,
  };
}
