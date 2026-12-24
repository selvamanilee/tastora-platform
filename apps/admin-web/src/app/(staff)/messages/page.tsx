import { RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { MessageTable } from '@/components/message-table';
import { MessagesNav } from '@/components/messages-nav';
import { MessagingHealth } from '@/components/messaging-health';

export const metadata: Metadata = { title: 'Messages' };

export default function MessagesPage() {
  return (
    <RequireAuth permission="messages:manage">
      <MessagesNav current="/messages" />
      <MessagingHealth />
      <Suspense>
        <MessageTable />
      </Suspense>
    </RequireAuth>
  );
}
