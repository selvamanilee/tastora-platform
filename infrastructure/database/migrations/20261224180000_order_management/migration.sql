-- Eight digits that never repeat and do not show how many orders there are: the multiplier shares no
-- factor with 90,000,000, so counting up visits every number once before starting again.
CREATE SEQUENCE "order_number_seq" AS BIGINT MAXVALUE 90000000;
CREATE FUNCTION "next_order_number"() RETURNS INTEGER LANGUAGE sql VOLATILE AS $$
  SELECT (10000000 + (nextval('order_number_seq') * 61803401) % 90000000)::integer
$$;

-- CreateEnum
CREATE TYPE "order_actor" AS ENUM ('customer', 'restaurant', 'system');

-- CreateEnum
CREATE TYPE "order_stop_reason" AS ENUM ('sold_out', 'too_busy', 'closing', 'other', 'no_answer');

-- CreateEnum
CREATE TYPE "notification_audience" AS ENUM ('customer', 'partner');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "order_status" ADD VALUE 'accepted';
ALTER TYPE "order_status" ADD VALUE 'preparing';
ALTER TYPE "order_status" ADD VALUE 'ready';
ALTER TYPE "order_status" ADD VALUE 'picked_up';
ALTER TYPE "order_status" ADD VALUE 'rejected';
ALTER TYPE "order_status" ADD VALUE 'cancelled';

-- AlterEnum
ALTER TYPE "refund_reason" ADD VALUE 'order_stopped';

-- DropIndex
DROP INDEX "orders_branch_id_created_at_idx";

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "number" INTEGER NOT NULL DEFAULT next_order_number(),
ADD COLUMN     "placed_at" TIMESTAMPTZ(3),
ADD COLUMN     "ready_by" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "order_status_history" (
    "id" SERIAL NOT NULL,
    "order_id" UUID NOT NULL,
    "status" "order_status" NOT NULL,
    "actor" "order_actor" NOT NULL,
    "actor_id" UUID,
    "reason" "order_stop_reason",
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "audience" "notification_audience" NOT NULL,
    "order_id" UUID NOT NULL,
    "message" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMPTZ(3),

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "order_status_history_order_id_status_key" ON "order_status_history"("order_id", "status");

-- CreateIndex
CREATE INDEX "notifications_user_id_audience_created_at_idx" ON "notifications"("user_id", "audience", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "orders_number_key" ON "orders"("number");

-- CreateIndex
CREATE INDEX "orders_branch_id_status_placed_at_idx" ON "orders"("branch_id", "status", "placed_at");

-- AddForeignKey
ALTER TABLE "order_status_history" ADD CONSTRAINT "order_status_history_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_status_history" ADD CONSTRAINT "order_status_history_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- What orders from before this migration went through, as far as it is known.
UPDATE "orders" SET "placed_at" = COALESCE(
  (SELECT "paid_at" FROM "payments" WHERE "order_id" = "orders"."id" AND "status" = 'paid'),
  "created_at"
) WHERE "status" = 'placed';
INSERT INTO "order_status_history" ("order_id", "status", "actor", "at")
SELECT "id", 'awaiting_payment', 'customer', "created_at" FROM "orders" ORDER BY "created_at";
INSERT INTO "order_status_history" ("order_id", "status", "actor", "at")
SELECT "id", "status", 'system', COALESCE("placed_at", "created_at" + interval '35 minutes')
FROM "orders" WHERE "status" <> 'awaiting_payment';

-- Whatever goes wrong in the code, what was ordered and what it cost never changes.
CREATE FUNCTION "keep_order_snapshot"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  may_change CONSTANT text[] := ARRAY['status', 'placed_at', 'ready_by', 'created_at'];
BEGIN
  IF to_jsonb(NEW) - may_change IS DISTINCT FROM to_jsonb(OLD) - may_change THEN
    RAISE EXCEPTION 'An order cannot be changed after it was made';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "orders_keep_snapshot" BEFORE UPDATE ON "orders"
  FOR EACH ROW EXECUTE FUNCTION "keep_order_snapshot"();

CREATE FUNCTION "refuse_update"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% cannot be changed', TG_TABLE_NAME;
END $$;
CREATE TRIGGER "order_items_keep_snapshot" BEFORE UPDATE ON "order_items"
  FOR EACH ROW EXECUTE FUNCTION "refuse_update"();
CREATE TRIGGER "order_item_addons_keep_snapshot" BEFORE UPDATE ON "order_item_addons"
  FOR EACH ROW EXECUTE FUNCTION "refuse_update"();
-- Deleting an account clears actor_id, so that column is left out.
CREATE TRIGGER "order_status_history_keep" BEFORE UPDATE OF "order_id", "status", "actor", "reason", "at"
  ON "order_status_history" FOR EACH ROW EXECUTE FUNCTION "refuse_update"();
