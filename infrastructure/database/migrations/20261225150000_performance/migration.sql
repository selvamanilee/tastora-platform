-- CreateIndex
CREATE INDEX "orders_restaurant_name_idx" ON "orders" USING GIN ("restaurant_name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "reviews_restaurant_id_hidden_at_rating_idx" ON "reviews"("restaurant_id", "hidden_at", "rating");

-- CreateIndex
CREATE INDEX "users_name_idx" ON "users" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "users_email_idx" ON "users" USING GIN ("email" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "users_phone_idx" ON "users" USING GIN ("phone" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "delivery_assignments_partner_id_earned_paise_collected_pais_idx" ON "delivery_assignments"("partner_id", "earned_paise", "collected_paise");

-- CreateIndex
CREATE INDEX "orders_created_at_idx" ON "orders"("created_at");


-- Tastora's queries are short. Compiling them takes longer than running them: finding the restaurants
-- near someone took 63 ms with it and 23 ms without. Applies to new connections.
DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I SET jit = off', current_database());
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'Could not switch jit off. Do it as the owner of the database: ALTER DATABASE % SET jit = off', current_database();
END $$;
