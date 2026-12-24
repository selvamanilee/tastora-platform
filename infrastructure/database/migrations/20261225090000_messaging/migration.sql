-- CreateEnum
CREATE TYPE "channel" AS ENUM ('push', 'email', 'sms');

-- CreateEnum
CREATE TYPE "message_status" AS ENUM ('pending', 'sending', 'sent', 'failed', 'skipped');

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "kind" TEXT,
ADD COLUMN     "title" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "email_confirmed_at" TIMESTAMPTZ(3),
ADD COLUMN     "wants_email" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "wants_sms" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "notification_templates" (
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "by_push" BOOLEAN NOT NULL,
    "by_email" BOOLEAN NOT NULL,
    "by_sms" BOOLEAN NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_templates_pkey" PRIMARY KEY ("kind")
);

-- CreateTable
CREATE TABLE "outgoing_messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "notification_id" UUID NOT NULL,
    "channel" "channel" NOT NULL,
    "device_id" UUID,
    "status" "message_status" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "problem" TEXT,
    "provider_id" TEXT,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "queued_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "outgoing_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_devices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "live_events" (
    "id" BIGSERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "audience" "notification_audience" NOT NULL,
    "order_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "live_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "outgoing_messages_notification_id_idx" ON "outgoing_messages"("notification_id");

-- CreateIndex
CREATE INDEX "outgoing_messages_device_id_idx" ON "outgoing_messages"("device_id");

-- CreateIndex
CREATE INDEX "outgoing_messages_created_at_idx" ON "outgoing_messages"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "push_devices_endpoint_key" ON "push_devices"("endpoint");

-- CreateIndex
CREATE INDEX "push_devices_user_id_idx" ON "push_devices"("user_id");

-- CreateIndex
CREATE INDEX "push_devices_session_id_idx" ON "push_devices"("session_id");

-- AddForeignKey
ALTER TABLE "outgoing_messages" ADD CONSTRAINT "outgoing_messages_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outgoing_messages" ADD CONSTRAINT "outgoing_messages_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "push_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_devices" ADD CONSTRAINT "push_devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_devices" ADD CONSTRAINT "push_devices_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- One message for each address, and one for each device.
CREATE UNIQUE INDEX "outgoing_messages_once" ON "outgoing_messages"("notification_id", "channel")
  WHERE "channel" <> 'push';
CREATE UNIQUE INDEX "outgoing_messages_once_per_device"
  ON "outgoing_messages"("notification_id", "device_id");
-- What still has to be sent is a small part of the table, and is looked for every second.
CREATE INDEX "outgoing_messages_open" ON "outgoing_messages"("queued_at")
  WHERE "status" IN ('pending', 'sending');
ALTER TABLE "outgoing_messages"
  ADD CONSTRAINT "outgoing_messages_finished"
    CHECK (("status" IN ('pending', 'sending')) = ("finished_at" IS NULL)),
  ADD CONSTRAINT "outgoing_messages_device" CHECK ("channel" = 'push' OR "device_id" IS NULL);

INSERT INTO "notification_templates"
  ("kind", "title", "message", "by_push", "by_email", "by_sms") VALUES
  ('order_accepted', 'Order accepted', '{restaurant} accepted your order.', true, false, false),
  ('order_on_its_way', 'On its way', 'Your order from {restaurant} is on its way.', true, false, false),
  ('order_delivered', 'Delivered', 'Your order from {restaurant} was delivered.', true, true, false),
  ('order_undelivered', 'Not delivered', 'Your order from {restaurant} couldn’t be delivered.', true, true, true),
  ('order_unpaid', 'Order cancelled', 'Your order from {restaurant} was cancelled because it wasn’t paid in time.', true, true, false),
  ('order_unanswered', 'Order cancelled', '{restaurant} didn’t answer in time, so we cancelled your order.', true, true, true),
  ('order_turned_down', 'Order turned down', '{restaurant} couldn’t take your order.', true, true, true),
  ('order_cancelled', 'Order cancelled', '{restaurant} had to cancel your order.', true, true, true),
  ('order_cancelled_by_staff', 'Order cancelled', 'We cancelled your order from {restaurant}.', true, true, true),
  ('kitchen_new_order', 'New order', 'Order {order} is new at {branch}.', true, false, true),
  ('kitchen_cancelled', 'Order cancelled', 'Order {order} was cancelled by the customer.', true, false, false),
  ('kitchen_cancelled_by_staff', 'Order cancelled', 'Order {order} was cancelled by Tastora.', true, true, false),
  ('kitchen_missed', 'Order missed', 'Order {order} was turned down because nobody answered in time.', true, true, false),
  ('kitchen_undelivered', 'Not delivered', 'Order {order} couldn’t be delivered to the customer.', true, true, false),
  ('delivery_offer', 'New delivery', 'Collect from {restaurant} and earn {pay}. Answer within 45 seconds.', true, false, false),
  ('delivery_cancelled', 'Order cancelled', 'Order {order} was cancelled. You don’t need to collect it.', true, false, true),
  ('delivery_reassigned', 'Order reassigned', 'Order {order} went to someone else. You don’t need to collect it.', true, false, true),
  ('delivery_offline', 'You’re offline', 'You missed {count} offers in a row, so we took you offline.', true, false, false),
  ('support_answer', 'Support answered', 'Support answered your question: {subject}', true, true, false);

INSERT INTO "role_permissions" ("role_id", "permission")
SELECT "id", 'messages:manage' FROM "roles" WHERE "name" = 'operations_manager';
