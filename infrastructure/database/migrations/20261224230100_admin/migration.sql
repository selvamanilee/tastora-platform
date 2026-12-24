-- CreateEnum
CREATE TYPE "settlement_status" AS ENUM ('pending', 'paid', 'cancelled');

-- CreateEnum
CREATE TYPE "transfer_kind" AS ENUM ('paid_out', 'cash_in');

-- CreateEnum
CREATE TYPE "ticket_topic" AS ENUM ('order', 'payment', 'delivery', 'account', 'other');

-- CreateEnum
CREATE TYPE "ticket_status" AS ENUM ('open', 'answered', 'resolved');

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "ticket_id" UUID,
ALTER COLUMN "order_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "commission_basis_points" INTEGER NOT NULL DEFAULT 2000;

-- AlterTable
ALTER TABLE "restaurants" ADD COLUMN     "commission_basis_points" INTEGER;

-- AlterTable
ALTER TABLE "reviews" ADD COLUMN     "hidden_at" TIMESTAMPTZ(3),
ADD COLUMN     "hidden_reason" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "status_reason" TEXT;

-- CreateTable
CREATE TABLE "role_permissions" (
    "role_id" UUID NOT NULL,
    "permission" TEXT NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission")
);

-- CreateTable
CREATE TABLE "commission_settings" (
    "id" SMALLINT NOT NULL DEFAULT 1,
    "basis_points" INTEGER NOT NULL DEFAULT 2000,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commission_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commissions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "food_paise" INTEGER NOT NULL,
    "packaging_fee_paise" INTEGER NOT NULL,
    "commission_rate" INTEGER NOT NULL,
    "commission_amount" INTEGER NOT NULL,
    "earning_paise" INTEGER NOT NULL,
    "completed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "commissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "restaurant_adjustments" (
    "id" UUID NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "order_id" UUID,
    "amount_paise" INTEGER NOT NULL,
    "note" TEXT NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "restaurant_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "restaurant_id" UUID NOT NULL,
    "status" "settlement_status" NOT NULL DEFAULT 'pending',
    "amount" INTEGER NOT NULL,
    "order_count" INTEGER NOT NULL,
    "until" DATE NOT NULL,
    "reference" TEXT,
    "created_by_id" UUID,
    "closed_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "settlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "settlement_id" UUID NOT NULL,
    "commission_id" UUID,
    "adjustment_id" UUID,
    "amount_paise" INTEGER NOT NULL,

    CONSTRAINT "settlement_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_transfers" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "kind" "transfer_kind" NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "reference" TEXT NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partner_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_tickets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "audience" "notification_audience" NOT NULL,
    "order_id" UUID,
    "topic" "ticket_topic" NOT NULL,
    "subject" TEXT NOT NULL,
    "status" "ticket_status" NOT NULL DEFAULT 'open',
    "assignee_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_message_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_messages" (
    "id" BIGSERIAL NOT NULL,
    "ticket_id" UUID NOT NULL,
    "author_id" UUID,
    "is_staff" BOOLEAN NOT NULL,
    "is_internal" BOOLEAN NOT NULL DEFAULT false,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "commissions_order_id_key" ON "commissions"("order_id");

-- CreateIndex
CREATE INDEX "commissions_restaurant_id_completed_at_idx" ON "commissions"("restaurant_id", "completed_at");

-- CreateIndex
CREATE INDEX "commissions_completed_at_idx" ON "commissions"("completed_at");

-- CreateIndex
CREATE INDEX "restaurant_adjustments_restaurant_id_created_at_idx" ON "restaurant_adjustments"("restaurant_id", "created_at");

-- CreateIndex
CREATE INDEX "restaurant_adjustments_order_id_idx" ON "restaurant_adjustments"("order_id");

-- CreateIndex
CREATE INDEX "restaurant_adjustments_created_at_idx" ON "restaurant_adjustments"("created_at");

-- CreateIndex
CREATE INDEX "settlements_restaurant_id_created_at_idx" ON "settlements"("restaurant_id", "created_at");

-- CreateIndex
CREATE INDEX "settlements_status_created_at_idx" ON "settlements"("status", "created_at");

-- CreateIndex
CREATE INDEX "settlements_created_at_idx" ON "settlements"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_items_commission_id_key" ON "settlement_items"("commission_id");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_items_adjustment_id_key" ON "settlement_items"("adjustment_id");

-- CreateIndex
CREATE INDEX "settlement_items_settlement_id_idx" ON "settlement_items"("settlement_id");

-- CreateIndex
CREATE INDEX "partner_transfers_partner_id_created_at_idx" ON "partner_transfers"("partner_id", "created_at");

-- CreateIndex
CREATE INDEX "partner_transfers_created_at_idx" ON "partner_transfers"("created_at");

-- CreateIndex
CREATE INDEX "support_tickets_user_id_audience_last_message_at_idx" ON "support_tickets"("user_id", "audience", "last_message_at");

-- CreateIndex
CREATE INDEX "support_tickets_status_last_message_at_idx" ON "support_tickets"("status", "last_message_at");

-- CreateIndex
CREATE INDEX "support_tickets_assignee_id_idx" ON "support_tickets"("assignee_id");

-- CreateIndex
CREATE INDEX "support_tickets_order_id_idx" ON "support_tickets"("order_id");

-- CreateIndex
CREATE INDEX "support_messages_ticket_id_id_idx" ON "support_messages"("ticket_id", "id");

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_created_at_idx" ON "audit_logs"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "order_status_history_status_at_idx" ON "order_status_history"("status", "at");

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "restaurant_adjustments" ADD CONSTRAINT "restaurant_adjustments_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "restaurant_adjustments" ADD CONSTRAINT "restaurant_adjustments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "restaurant_adjustments" ADD CONSTRAINT "restaurant_adjustments_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_closed_by_id_fkey" FOREIGN KEY ("closed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_items" ADD CONSTRAINT "settlement_items_settlement_id_fkey" FOREIGN KEY ("settlement_id") REFERENCES "settlements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_items" ADD CONSTRAINT "settlement_items_commission_id_fkey" FOREIGN KEY ("commission_id") REFERENCES "commissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_items" ADD CONSTRAINT "settlement_items_adjustment_id_fkey" FOREIGN KEY ("adjustment_id") REFERENCES "restaurant_adjustments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_transfers" ADD CONSTRAINT "partner_transfers_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "delivery_partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_transfers" ADD CONSTRAINT "partner_transfers_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Earlier orders get the rate that Tastora starts with. From now on, checkout sets it.
ALTER TABLE "orders" ALTER COLUMN "commission_basis_points" DROP DEFAULT;

INSERT INTO "roles" ("name", "description") VALUES
  ('operations_manager', 'Keeps orders, restaurants and deliveries running'),
  ('finance_manager', 'Looks after payments, commission and settlements');

-- Where each staff role starts. Administrators can change it.
INSERT INTO "role_permissions" ("role_id", "permission")
SELECT r."id", p."permission" FROM "roles" r JOIN (VALUES
  ('support_agent', ARRAY['orders:read', 'users:read', 'restaurants:read', 'delivery-partners:read',
    'payments:read', 'support:work', 'reviews:moderate']),
  ('operations_manager', ARRAY['reports:read', 'orders:read', 'orders:manage', 'users:read',
    'users:suspend', 'restaurants:read', 'restaurants:review', 'delivery-partners:read',
    'delivery-partners:review', 'cuisines:manage', 'payments:read', 'support:work', 'reviews:moderate']),
  ('finance_manager', ARRAY['reports:read', 'orders:read', 'restaurants:read',
    'delivery-partners:read', 'payments:read', 'payments:manage', 'settlements:read',
    'settlements:manage', 'charges:manage', 'coupons:manage'])
) AS d("role", "permissions") ON d."role" = r."name"::text
CROSS JOIN LATERAL unnest(d."permissions") AS p("permission");

INSERT INTO "commission_settings" DEFAULT VALUES;
ALTER TABLE "commission_settings"
  ADD CONSTRAINT "commission_settings_one_row" CHECK ("id" = 1),
  ADD CONSTRAINT "commission_settings_rate" CHECK ("basis_points" BETWEEN 0 AND 10000);
ALTER TABLE "restaurants"
  ADD CONSTRAINT "restaurants_commission_rate" CHECK ("commission_basis_points" BETWEEN 0 AND 10000);
ALTER TABLE "orders"
  ADD CONSTRAINT "orders_commission_rate" CHECK ("commission_basis_points" BETWEEN 0 AND 10000);

-- Orders delivered before commissions existed.
INSERT INTO "commissions" ("order_id", "restaurant_id", "food_paise", "packaging_fee_paise",
  "commission_rate", "commission_amount", "earning_paise", "completed_at")
SELECT o."id", b."restaurant_id", o."subtotal_paise", o."packaging_fee_paise",
  o."commission_basis_points", c."amount", o."subtotal_paise" + o."packaging_fee_paise" - c."amount",
  h."at"
FROM "orders" o
JOIN "restaurant_branches" b ON b."id" = o."branch_id"
JOIN "order_status_history" h ON h."order_id" = o."id" AND h."status" = 'delivered'
CROSS JOIN LATERAL (
  SELECT round(o."subtotal_paise"::numeric * o."commission_basis_points" / 10000)::int AS "amount"
) AS c;

-- Money records add up, and stay as they were written.
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_adds_up" CHECK (
  "commission_amount" BETWEEN 0 AND "food_paise"
  AND "earning_paise" = "food_paise" + "packaging_fee_paise" - "commission_amount");
CREATE TRIGGER "commissions_keep" BEFORE UPDATE ON "commissions"
  FOR EACH ROW EXECUTE FUNCTION "refuse_update"();

ALTER TABLE "restaurant_adjustments"
  ADD CONSTRAINT "restaurant_adjustments_amount" CHECK ("amount_paise" <> 0);
-- Deleting an account clears created_by_id, so that column is left out here and below.
CREATE TRIGGER "restaurant_adjustments_keep"
  BEFORE UPDATE OF "restaurant_id", "order_id", "amount_paise", "note", "created_at"
  ON "restaurant_adjustments" FOR EACH ROW EXECUTE FUNCTION "refuse_update"();

ALTER TABLE "settlements"
  ADD CONSTRAINT "settlements_amount" CHECK ("amount" > 0),
  ADD CONSTRAINT "settlements_closed" CHECK (("status" = 'pending') = ("closed_at" IS NULL)),
  ADD CONSTRAINT "settlements_reference" CHECK ("status" <> 'paid' OR "reference" IS NOT NULL);
CREATE FUNCTION "keep_settlement"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  may_change text[] := ARRAY['created_by_id', 'closed_by_id'];
BEGIN
  IF OLD."status" = 'pending' THEN
    may_change := may_change || ARRAY['status', 'reference', 'closed_at'];
  END IF;
  IF to_jsonb(NEW) - may_change IS DISTINCT FROM to_jsonb(OLD) - may_change THEN
    RAISE EXCEPTION 'This settlement cannot be changed';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "settlements_keep" BEFORE UPDATE ON "settlements"
  FOR EACH ROW EXECUTE FUNCTION "keep_settlement"();

ALTER TABLE "settlement_items" ADD CONSTRAINT "settlement_items_one_source"
  CHECK (num_nonnulls("commission_id", "adjustment_id") = 1);
CREATE TRIGGER "settlement_items_keep" BEFORE UPDATE ON "settlement_items"
  FOR EACH ROW EXECUTE FUNCTION "refuse_update"();

ALTER TABLE "partner_transfers"
  ADD CONSTRAINT "partner_transfers_amount" CHECK ("amount_paise" > 0);
CREATE TRIGGER "partner_transfers_keep"
  BEFORE UPDATE OF "partner_id", "kind", "amount_paise", "reference", "created_at"
  ON "partner_transfers" FOR EACH ROW EXECUTE FUNCTION "refuse_update"();

-- The audit log is only ever added to.
CREATE TRIGGER "audit_logs_keep" BEFORE UPDATE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION "refuse_update"();

ALTER TABLE "notifications" ADD CONSTRAINT "notifications_one_subject"
  CHECK (num_nonnulls("order_id", "ticket_id") = 1);
