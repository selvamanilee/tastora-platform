-- CreateEnum
CREATE TYPE "delivery_partner_status" AS ENUM ('draft', 'in_review', 'approved', 'rejected', 'suspended');

-- CreateEnum
CREATE TYPE "vehicle" AS ENUM ('bicycle', 'motorbike', 'scooter');

-- CreateEnum
CREATE TYPE "delivery_document_type" AS ENUM ('photo_id', 'driving_licence', 'vehicle_registration');

-- CreateEnum
CREATE TYPE "delivery_status" AS ENUM ('offered', 'accepted', 'picked_up', 'delivered', 'undelivered', 'declined', 'expired', 'released', 'cancelled');

-- AlterEnum
ALTER TYPE "notification_audience" ADD VALUE 'delivery';

-- AlterEnum
ALTER TYPE "order_actor" ADD VALUE 'rider';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "order_status" ADD VALUE 'delivered';
ALTER TYPE "order_status" ADD VALUE 'undelivered';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "order_stop_reason" ADD VALUE 'unreachable';
ALTER TYPE "order_stop_reason" ADD VALUE 'wrong_address';
ALTER TYPE "order_stop_reason" ADD VALUE 'refused';

-- CreateTable
CREATE TABLE "delivery_partners" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "status" "delivery_partner_status" NOT NULL DEFAULT 'draft',
    "status_reason" TEXT,
    "vehicle" "vehicle" NOT NULL,
    "vehicle_number" TEXT,
    "submitted_at" TIMESTAMPTZ(3),
    "is_online" BOOLEAN NOT NULL DEFAULT false,
    "missed_offers" INTEGER NOT NULL DEFAULT 0,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "located_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_partners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "type" "delivery_document_type" NOT NULL,
    "file_id" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "status" "document_status" NOT NULL DEFAULT 'pending',
    "note" TEXT,
    "uploaded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "status" "delivery_status" NOT NULL DEFAULT 'offered',
    "pay_paise" INTEGER NOT NULL,
    "earned_paise" INTEGER NOT NULL DEFAULT 0,
    "code" TEXT NOT NULL,
    "offered_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),
    "picked_up_at" TIMESTAMPTZ(3),
    "ended_at" TIMESTAMPTZ(3),
    "collected_paise" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "delivery_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_locations" (
    "id" BIGSERIAL NOT NULL,
    "assignment_id" UUID NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_settings" (
    "id" SMALLINT NOT NULL DEFAULT 1,
    "pay_base_paise" INTEGER NOT NULL DEFAULT 3500,
    "pay_included_meters" INTEGER NOT NULL DEFAULT 3000,
    "pay_per_km_paise" INTEGER NOT NULL DEFAULT 800,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "delivery_partners_user_id_key" ON "delivery_partners"("user_id");

-- CreateIndex
CREATE INDEX "delivery_partners_status_submitted_at_idx" ON "delivery_partners"("status", "submitted_at");

-- CreateIndex
CREATE INDEX "delivery_partners_is_online_located_at_idx" ON "delivery_partners"("is_online", "located_at");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_documents_partner_id_type_key" ON "delivery_documents"("partner_id", "type");

-- CreateIndex
CREATE INDEX "delivery_assignments_order_id_idx" ON "delivery_assignments"("order_id");

-- CreateIndex
CREATE INDEX "delivery_assignments_partner_id_ended_at_idx" ON "delivery_assignments"("partner_id", "ended_at");

-- CreateIndex
CREATE INDEX "delivery_assignments_status_expires_at_idx" ON "delivery_assignments"("status", "expires_at");

-- CreateIndex
CREATE INDEX "delivery_locations_assignment_id_at_idx" ON "delivery_locations"("assignment_id", "at");

-- CreateIndex
CREATE INDEX "delivery_locations_at_idx" ON "delivery_locations"("at");

-- AddForeignKey
ALTER TABLE "delivery_partners" ADD CONSTRAINT "delivery_partners_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_documents" ADD CONSTRAINT "delivery_documents_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "delivery_partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_assignments" ADD CONSTRAINT "delivery_assignments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_assignments" ADD CONSTRAINT "delivery_assignments_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "delivery_partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_locations" ADD CONSTRAINT "delivery_locations_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "delivery_assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- An order is with one partner at a time, and a partner has one order at a time.
CREATE UNIQUE INDEX "delivery_assignments_open_order_key" ON "delivery_assignments"("order_id")
  WHERE "status" IN ('offered', 'accepted', 'picked_up');
CREATE UNIQUE INDEX "delivery_assignments_open_partner_key" ON "delivery_assignments"("partner_id")
  WHERE "status" IN ('offered', 'accepted', 'picked_up');
ALTER TABLE "delivery_assignments"
  ADD CONSTRAINT "delivery_assignments_amounts" CHECK ("earned_paise" BETWEEN 0 AND "pay_paise" AND "collected_paise" >= 0),
  ADD CONSTRAINT "delivery_assignments_code" CHECK ("code" ~ '^[0-9]{4}$');

-- Earnings are added up from these rows, so what a trip pays never changes after it is offered, and
-- nothing changes once it is over.
CREATE FUNCTION "keep_delivery"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."ended_at" IS NOT NULL
    OR (NEW."order_id", NEW."partner_id", NEW."pay_paise", NEW."code")
      IS DISTINCT FROM (OLD."order_id", OLD."partner_id", OLD."pay_paise", OLD."code") THEN
    RAISE EXCEPTION 'This delivery cannot be changed';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "delivery_assignments_keep" BEFORE UPDATE ON "delivery_assignments"
  FOR EACH ROW EXECUTE FUNCTION "keep_delivery"();

ALTER TABLE "delivery_settings"
  ADD CONSTRAINT "delivery_settings_one_row" CHECK ("id" = 1),
  ADD CONSTRAINT "delivery_settings_amounts"
    CHECK ("pay_base_paise" >= 0 AND "pay_included_meters" >= 0 AND "pay_per_km_paise" >= 0);
INSERT INTO "delivery_settings" DEFAULT VALUES;
