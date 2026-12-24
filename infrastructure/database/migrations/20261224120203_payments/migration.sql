-- CreateEnum
CREATE TYPE "payment_provider" AS ENUM ('razorpay', 'cash');

-- CreateEnum
CREATE TYPE "payment_status" AS ENUM ('pending', 'paid', 'cancelled');

-- CreateEnum
CREATE TYPE "payment_attempt_status" AS ENUM ('created', 'failed', 'authorized', 'released', 'captured');

-- CreateEnum
CREATE TYPE "refund_reason" AS ENUM ('not_needed', 'staff', 'provider');

-- CreateEnum
CREATE TYPE "refund_status" AS ENUM ('pending', 'processing', 'failed', 'processed');

-- CreateEnum
CREATE TYPE "reconciliation_status" AS ENUM ('running', 'done', 'failed');

-- CreateEnum
CREATE TYPE "reconciliation_issue_kind" AS ENUM ('behind', 'amount_differs', 'missing_there', 'not_ours');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "order_status" ADD VALUE 'placed';
ALTER TYPE "order_status" ADD VALUE 'payment_failed';

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "provider" "payment_provider" NOT NULL,
    "status" "payment_status" NOT NULL DEFAULT 'pending',
    "amount_paise" INTEGER NOT NULL,
    "provider_order_id" TEXT,
    "paid_at" TIMESTAMPTZ(3),
    "checked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_attempts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "payment_id" UUID NOT NULL,
    "provider_payment_id" TEXT NOT NULL,
    "status" "payment_attempt_status" NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "method" TEXT,
    "fee_paise" INTEGER,
    "failure_reason" TEXT,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "attempt_id" UUID NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "reason" "refund_reason" NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "status" "refund_status" NOT NULL DEFAULT 'pending',
    "provider_refund_id" TEXT,
    "failure_reason" TEXT,
    "requested_by_id" UUID,
    "started_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_webhook_events" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "subject_id" TEXT,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_settings" (
    "id" SMALLINT NOT NULL DEFAULT 1,
    "is_cash_enabled" BOOLEAN NOT NULL,
    "cash_max_paise" INTEGER NOT NULL,
    "cash_after_paid_orders" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reconciliation_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "day" DATE NOT NULL,
    "requested_by_id" UUID,
    "status" "reconciliation_status" NOT NULL DEFAULT 'running',
    "captured_paise" BIGINT NOT NULL DEFAULT 0,
    "their_captured_paise" BIGINT NOT NULL DEFAULT 0,
    "refunded_paise" BIGINT NOT NULL DEFAULT 0,
    "their_refunded_paise" BIGINT NOT NULL DEFAULT 0,
    "fee_paise" BIGINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reconciliation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reconciliation_issues" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "run_id" UUID NOT NULL,
    "kind" "reconciliation_issue_kind" NOT NULL,
    "provider_id" TEXT NOT NULL,
    "our_paise" INTEGER,
    "their_paise" INTEGER,
    "is_fixed" BOOLEAN NOT NULL,

    CONSTRAINT "reconciliation_issues_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payments_provider_order_id_key" ON "payments"("provider_order_id");

-- CreateIndex
CREATE INDEX "payments_created_at_idx" ON "payments"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "payments_order_id_provider_key" ON "payments"("order_id", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "payment_attempts_provider_payment_id_key" ON "payment_attempts"("provider_payment_id");

-- CreateIndex
CREATE INDEX "payment_attempts_payment_id_idx" ON "payment_attempts"("payment_id");

-- CreateIndex
CREATE INDEX "payment_attempts_started_at_idx" ON "payment_attempts"("started_at");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_provider_refund_id_key" ON "refunds"("provider_refund_id");

-- CreateIndex
CREATE INDEX "refunds_attempt_id_idx" ON "refunds"("attempt_id");

-- CreateIndex
CREATE INDEX "refunds_status_updated_at_idx" ON "refunds"("status", "updated_at");

-- CreateIndex
CREATE INDEX "refunds_started_at_idx" ON "refunds"("started_at");

-- CreateIndex
CREATE INDEX "payment_webhook_events_received_at_idx" ON "payment_webhook_events"("received_at");

-- CreateIndex
CREATE INDEX "reconciliation_runs_day_created_at_idx" ON "reconciliation_runs"("day", "created_at");

-- CreateIndex
CREATE INDEX "reconciliation_issues_run_id_idx" ON "reconciliation_issues"("run_id");

-- CreateIndex
CREATE INDEX "orders_status_created_at_idx" ON "orders"("status", "created_at");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "payment_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reconciliation_runs" ADD CONSTRAINT "reconciliation_runs_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reconciliation_issues" ADD CONSTRAINT "reconciliation_issues_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "reconciliation_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "payment_settings" ADD CONSTRAINT "payment_settings_values" CHECK (
  "id" = 1 AND "cash_max_paise" >= 0 AND "cash_after_paid_orders" >= 0
);
ALTER TABLE "payments" ADD CONSTRAINT "payments_values" CHECK (
  "amount_paise" > 0 AND ("status" = 'paid') = ("paid_at" IS NOT NULL)
);
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_amount" CHECK ("amount_paise" > 0);
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_amount" CHECK ("amount_paise" > 0);

-- Whatever goes wrong in the code, an order is never paid twice.
CREATE UNIQUE INDEX "payments_one_paid_per_order" ON "payments" ("order_id") WHERE "status" = 'paid';

-- Starting values. Change them in the admin app under Charges.
INSERT INTO "payment_settings" ("id", "is_cash_enabled", "cash_max_paise", "cash_after_paid_orders")
VALUES (1, true, 200000, 0);
