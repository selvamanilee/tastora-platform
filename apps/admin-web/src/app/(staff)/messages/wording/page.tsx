import { RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { MessageWording } from '@/components/message-wording';
import { MessagesNav } from '@/components/messages-nav';

export const metadata: Metadata = { title: 'Message wording' };

export default function WordingPage() {
  return (
    <RequireAuth permission="messages:manage">
      <MessagesNav current="/messages/wording" />
      <MessageWording />
    </RequireAuth>
  );
}
