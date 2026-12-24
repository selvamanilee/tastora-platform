-- CreateEnum
CREATE TYPE "restaurant_status" AS ENUM ('draft', 'in_review', 'approved', 'rejected', 'suspended');

-- CreateEnum
CREATE TYPE "document_type" AS ENUM ('fssai_license', 'pan_card', 'gst_certificate');

-- CreateEnum
CREATE TYPE "document_status" AS ENUM ('pending', 'verified', 'rejected');

-- CreateEnum
CREATE TYPE "food_type" AS ENUM ('veg', 'egg', 'non_veg');

-- CreateTable
CREATE TABLE "restaurants" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" "restaurant_status" NOT NULL DEFAULT 'draft',
    "status_reason" TEXT,
    "fssai_number" TEXT NOT NULL,
    "gstin" TEXT,
    "cover_image_id" UUID,
    "submitted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "restaurants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "restaurant_cuisines" (
    "restaurant_id" UUID NOT NULL,
    "cuisine_id" UUID NOT NULL,

    CONSTRAINT "restaurant_cuisines_pkey" PRIMARY KEY ("restaurant_id","cuisine_id")
);

-- CreateTable
CREATE TABLE "restaurant_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "restaurant_id" UUID NOT NULL,
    "type" "document_type" NOT NULL,
    "file_id" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "status" "document_status" NOT NULL DEFAULT 'pending',
    "note" TEXT,
    "uploaded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "restaurant_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "restaurant_branches" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "restaurant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address_line" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "delivery_radius_meters" INTEGER NOT NULL,
    "is_accepting_orders" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "restaurant_branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operating_hours" (
    "branch_id" UUID NOT NULL,
    "day" SMALLINT NOT NULL,
    "opens_at" SMALLINT NOT NULL,
    "closes_at" SMALLINT NOT NULL,

    CONSTRAINT "operating_hours_pkey" PRIMARY KEY ("branch_id","day","opens_at")
);

-- CreateTable
CREATE TABLE "branch_holidays" (
    "branch_id" UUID NOT NULL,
    "date" DATE NOT NULL,

    CONSTRAINT "branch_holidays_pkey" PRIMARY KEY ("branch_id","date")
);

-- CreateTable
CREATE TABLE "menu_categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "restaurant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "menu_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "restaurant_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "food_type" "food_type" NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "is_available" BOOLEAN NOT NULL DEFAULT true,
    "image_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "food_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_variants" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "food_item_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "price_delta_paise" INTEGER NOT NULL,
    "sort_order" INTEGER NOT NULL,

    CONSTRAINT "food_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_addons" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "food_item_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "is_available" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL,

    CONSTRAINT "food_addons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branch_unavailable_items" (
    "branch_id" UUID NOT NULL,
    "food_item_id" UUID NOT NULL,

    CONSTRAINT "branch_unavailable_items_pkey" PRIMARY KEY ("branch_id","food_item_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "restaurants_owner_id_key" ON "restaurants"("owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "restaurants_slug_key" ON "restaurants"("slug");

-- CreateIndex
CREATE INDEX "restaurants_status_submitted_at_idx" ON "restaurants"("status", "submitted_at");

-- CreateIndex
CREATE INDEX "restaurant_cuisines_cuisine_id_idx" ON "restaurant_cuisines"("cuisine_id");

-- CreateIndex
CREATE UNIQUE INDEX "restaurant_documents_restaurant_id_type_key" ON "restaurant_documents"("restaurant_id", "type");

-- CreateIndex
CREATE INDEX "restaurant_branches_restaurant_id_idx" ON "restaurant_branches"("restaurant_id");

-- CreateIndex
CREATE INDEX "menu_categories_restaurant_id_idx" ON "menu_categories"("restaurant_id");

-- CreateIndex
CREATE INDEX "food_items_restaurant_id_idx" ON "food_items"("restaurant_id");

-- CreateIndex
CREATE INDEX "food_items_category_id_idx" ON "food_items"("category_id");

-- CreateIndex
CREATE INDEX "food_variants_food_item_id_idx" ON "food_variants"("food_item_id");

-- CreateIndex
CREATE INDEX "food_addons_food_item_id_idx" ON "food_addons"("food_item_id");

-- CreateIndex
CREATE INDEX "branch_unavailable_items_food_item_id_idx" ON "branch_unavailable_items"("food_item_id");

-- AddForeignKey
ALTER TABLE "restaurants" ADD CONSTRAINT "restaurants_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "restaurant_cuisines" ADD CONSTRAINT "restaurant_cuisines_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "restaurant_cuisines" ADD CONSTRAINT "restaurant_cuisines_cuisine_id_fkey" FOREIGN KEY ("cuisine_id") REFERENCES "cuisines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "restaurant_documents" ADD CONSTRAINT "restaurant_documents_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "restaurant_branches" ADD CONSTRAINT "restaurant_branches_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operating_hours" ADD CONSTRAINT "operating_hours_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "restaurant_branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_holidays" ADD CONSTRAINT "branch_holidays_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "restaurant_branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_categories" ADD CONSTRAINT "menu_categories_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_items" ADD CONSTRAINT "food_items_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_items" ADD CONSTRAINT "food_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "menu_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_variants" ADD CONSTRAINT "food_variants_food_item_id_fkey" FOREIGN KEY ("food_item_id") REFERENCES "food_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_addons" ADD CONSTRAINT "food_addons_food_item_id_fkey" FOREIGN KEY ("food_item_id") REFERENCES "food_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_unavailable_items" ADD CONSTRAINT "branch_unavailable_items_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "restaurant_branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_unavailable_items" ADD CONSTRAINT "branch_unavailable_items_food_item_id_fkey" FOREIGN KEY ("food_item_id") REFERENCES "food_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Prisma cannot express these. They back up the checks in the API.
ALTER TABLE "food_items" ADD CONSTRAINT "food_items_price_check" CHECK ("price_paise" > 0);
ALTER TABLE "food_variants" ADD CONSTRAINT "food_variants_price_check" CHECK ("price_delta_paise" >= 0);
ALTER TABLE "food_addons" ADD CONSTRAINT "food_addons_price_check" CHECK ("price_paise" >= 0);
ALTER TABLE "operating_hours" ADD CONSTRAINT "operating_hours_check"
  CHECK ("day" BETWEEN 0 AND 6 AND "opens_at" BETWEEN 0 AND 1439 AND "closes_at" BETWEEN 1 AND 1440);
