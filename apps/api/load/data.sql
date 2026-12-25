-- A year of a busy marketplace, for the load test only: 1,500 restaurants in ten cities, 50,000
-- customers and 200,000 orders. Ids are made from numbers, so that rows can refer to each other.
CREATE FUNCTION pg_temp.id(kind text, n bigint) RETURNS uuid LANGUAGE sql IMMUTABLE AS
  $$ SELECT overlay(overlay(md5(kind || n) PLACING '4' FROM 13) PLACING '8' FROM 17)::uuid $$;
CREATE TEMP TABLE cities AS SELECT * FROM (VALUES
  (0, 'Bengaluru', 'Karnataka', '560038', 12.9719, 77.6412), (1, 'Mumbai', 'Maharashtra', '400050', 19.0596, 72.8295),
  (2, 'Delhi', 'Delhi', '110001', 28.6315, 77.2167), (3, 'Chennai', 'Tamil Nadu', '600017', 13.0418, 80.2341),
  (4, 'Hyderabad', 'Telangana', '500034', 17.4126, 78.4482), (5, 'Pune', 'Maharashtra', '411001', 18.5167, 73.8785),
  (6, 'Kolkata', 'West Bengal', '700016', 22.5535, 88.3525), (7, 'Kochi', 'Kerala', '682016', 9.9680, 76.2890),
  (8, 'Jaipur', 'Rajasthan', '302001', 26.9155, 75.8190), (9, 'Ahmedabad', 'Gujarat', '380009', 23.0330, 72.5620)
) AS c(code, city, state, pincode, latitude, longitude);
CREATE TEMP TABLE dishes AS SELECT * FROM (VALUES
  (0, 'Masala dosa', 'veg'), (1, 'Idli', 'veg'), (2, 'Chicken biryani', 'non_veg'), (3, 'Paneer butter masala', 'veg'),
  (4, 'Butter naan', 'veg'), (5, 'Egg curry', 'egg'), (6, 'Fish fry', 'non_veg'), (7, 'Veg thali', 'veg'),
  (8, 'Gulab jamun', 'veg'), (9, 'Mutton rogan josh', 'non_veg'), (10, 'Chole bhature', 'veg'), (11, 'Filter coffee', 'veg'),
  (12, 'Hakka noodles', 'veg'), (13, 'Chicken 65', 'non_veg'), (14, 'Dal tadka', 'veg'), (15, 'Pav bhaji', 'veg'),
  (16, 'Prawn curry', 'non_veg'), (17, 'Curd rice', 'veg'), (18, 'Samosa', 'veg'), (19, 'Lassi', 'veg')
) AS d(k, name, food_type);

-- The password is 'load test password', for everyone.
INSERT INTO users (id, name, email, phone, password_hash, created_at)
SELECT pg_temp.id('customer', n), 'Customer ' || n, 'customer-' || n || '@load.example.com', '+9180' || lpad(n::text, 8, '0'),
  '$argon2id$v=19$m=19456,t=2,p=1$EU8siqmqfNZf39htnYge2Q$TRHABR3THSof4BW7lfx4/9eT6b+x7IypOe8YNAZ+aII', now() - n % 365 * interval '1 day'
FROM generate_series(0, 49999) AS n;
INSERT INTO users (id, name, email, phone, password_hash)
SELECT pg_temp.id(kind, n), initcap(kind) || ' ' || n, kind || '-' || n || '@load.example.com', prefix || lpad(n::text, 8, '0'),
  '$argon2id$v=19$m=19456,t=2,p=1$EU8siqmqfNZf39htnYge2Q$TRHABR3THSof4BW7lfx4/9eT6b+x7IypOe8YNAZ+aII'
FROM (VALUES ('owner', '+9181', 1500), ('rider', '+9182', 300), ('admin', '+9183', 5)) AS k(kind, prefix, total),
  generate_series(0, total - 1) AS n;
INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r ON r.name::text = CASE split_part(u.email, '-', 1)
  WHEN 'owner' THEN 'restaurant_owner' WHEN 'rider' THEN 'delivery_partner' WHEN 'admin' THEN 'admin' ELSE 'customer' END
ON CONFLICT DO NOTHING;

-- A third of the restaurants are in the first city.
INSERT INTO restaurants (id, owner_id, name, slug, description, status, fssai_number)
SELECT pg_temp.id('restaurant', n), pg_temp.id('owner', n),
  (ARRAY['Annapurna', 'Paradise', 'Spice Garden', 'Udupi Palace', 'Royal Tandoor', 'Coastal Kitchen'])[n % 6 + 1] || ' ' || n,
  'load-restaurant-' || n, 'Cooking since ' || 1950 + n % 70, 'approved', '12345678901234'
FROM generate_series(0, 1499) AS n;
INSERT INTO restaurant_cuisines (restaurant_id, cuisine_id)
SELECT pg_temp.id('restaurant', n), c.id FROM generate_series(0, 1499) AS n
  JOIN (SELECT id, row_number() OVER (ORDER BY slug) AS i, count(*) OVER () AS total FROM cuisines) c
    ON c.i - 1 IN (n % c.total, (n / 7) % c.total);
INSERT INTO restaurant_branches (id, restaurant_id, name, phone, address_line, city, state, pincode, latitude, longitude,
  delivery_radius_meters, packaging_fee_paise)
SELECT pg_temp.id('branch', n), pg_temp.id('restaurant', n), 'Main', '+919876543210', n || ' Main Road', c.city, c.state,
  c.pincode, c.latitude + (n * 37 % 200 - 100) / 1100.0, c.longitude + (n * 53 % 200 - 100) / 1100.0, 5000 + n % 4 * 1000, 1000
FROM generate_series(0, 1499) AS n JOIN cities c ON c.code = CASE WHEN n % 3 = 0 THEN 0 ELSE n % 10 END;
INSERT INTO operating_hours (branch_id, day, opens_at, closes_at)
SELECT pg_temp.id('branch', n), day, 0, 1440 FROM generate_series(0, 1499) AS n, generate_series(0, 6) AS day;
INSERT INTO menu_categories (id, restaurant_id, name)
SELECT pg_temp.id('category', n * 2 + k), pg_temp.id('restaurant', n), (ARRAY['Mains', 'More'])[k + 1]
FROM generate_series(0, 1499) AS n, generate_series(0, 1) AS k;
INSERT INTO food_items (id, restaurant_id, category_id, name, food_type, price_paise)
SELECT pg_temp.id('item', n * 20 + d.k), pg_temp.id('restaurant', n), pg_temp.id('category', n * 2 + d.k % 2),
  d.name, d.food_type::food_type, 5000 + (n * 7 + d.k * 13) % 40 * 500
FROM generate_series(0, 1499) AS n, dishes d;
INSERT INTO reviews (restaurant_id, user_id, rating, comment, created_at, updated_at)
SELECT pg_temp.id('restaurant', n * 7 % 1500), pg_temp.id('customer', n % 50000), 3 + n % 3, 'Good food, came hot.', at, at
FROM (SELECT n, now() - n % 360 * interval '1 day' AS at FROM generate_series(0, 59999) AS n) AS r
ON CONFLICT DO NOTHING;
INSERT INTO delivery_partners (id, user_id, status, vehicle, vehicle_number)
SELECT pg_temp.id('partner', n), pg_temp.id('rider', n), 'approved', 'motorbike', 'KA01AB1234' FROM generate_series(0, 299) AS n;

-- One order in twenty was cancelled. The latest are a day old, so that no job has to act on them.
CREATE TEMP TABLE made AS
SELECT n, n * 7919 % 50000 AS customer, (n * 31 + n / 1500) % 1500 AS restaurant, n % 20 = 0 AS is_cancelled,
  now() - interval '1 day' - (n / 200000.0) * interval '364 days' AS at,
  5000 + ((n * 31 + n / 1500) % 1500 * 7 + n % 20 * 13) % 40 * 500 AS price, 1 + n % 3 AS quantity
FROM generate_series(0, 199999) AS n;
INSERT INTO orders (id, customer_id, branch_id, status, idempotency_key, restaurant_name, branch_name, contact_name, contact_phone,
  unit, street, landmark, city, state, pincode, latitude, longitude, distance_meters, subtotal_paise, discount_paise,
  packaging_fee_paise, delivery_fee_paise, platform_fee_paise, food_tax_paise, service_tax_paise, total_paise,
  food_tax_basis_points, service_tax_basis_points, commission_basis_points, created_at, placed_at)
SELECT pg_temp.id('order', m.n), pg_temp.id('customer', m.customer), b.id,
  (CASE WHEN is_cancelled THEN 'cancelled' ELSE 'delivered' END)::order_status, gen_random_uuid(), r.name, b.name,
  'Customer ' || m.customer, '+9180' || lpad(m.customer::text, 8, '0'), '4B', '12th Main', '', b.city, b.state, b.pincode,
  b.latitude, b.longitude, 1200, price * quantity, 0, 1000, 3000, 500, 0, 0, price * quantity + 4500, 0, 0, 2000, m.at, m.at
FROM made m JOIN restaurants r ON r.id = pg_temp.id('restaurant', m.restaurant)
  JOIN restaurant_branches b ON b.restaurant_id = r.id;
INSERT INTO order_items (order_id, food_item_id, position, name, food_type, quantity, unit_price_paise, total_paise)
SELECT pg_temp.id('order', m.n), i.id, 0, i.name, i.food_type, quantity, price, price * quantity
FROM made m JOIN food_items i ON i.id = pg_temp.id('item', m.restaurant * 20 + m.n % 20);
INSERT INTO order_status_history (order_id, status, actor, at)
SELECT pg_temp.id('order', n), status::order_status, actor::order_actor, at + minutes * interval '1 minute'
FROM made JOIN (VALUES ('awaiting_payment', 'customer', 0, true), ('placed', 'customer', 1, true),
  ('cancelled', 'customer', 2, true), ('accepted', 'restaurant', 3, false), ('preparing', 'restaurant', 5, false),
  ('ready', 'restaurant', 20, false), ('picked_up', 'rider', 25, false), ('delivered', 'rider', 40, false)
) AS s(status, actor, minutes, for_cancelled) ON (NOT is_cancelled AND status <> 'cancelled') OR (is_cancelled AND for_cancelled);
INSERT INTO payments (id, order_id, provider, status, amount_paise, paid_at, created_at, updated_at)
SELECT pg_temp.id('payment', n), pg_temp.id('order', n), 'cash', (CASE WHEN is_cancelled THEN 'pending' ELSE 'paid' END)::payment_status,
  price * quantity + 4500, CASE WHEN NOT is_cancelled THEN at + interval '40 minutes' END, at, at FROM made;
INSERT INTO commissions (order_id, restaurant_id, food_paise, packaging_fee_paise, commission_rate, commission_amount, earning_paise, completed_at)
SELECT pg_temp.id('order', n), pg_temp.id('restaurant', restaurant), price * quantity, 1000, 2000, price * quantity / 5,
  price * quantity + 1000 - price * quantity / 5, at + interval '40 minutes' FROM made WHERE NOT is_cancelled;
INSERT INTO delivery_assignments (order_id, partner_id, status, pay_paise, earned_paise, collected_paise, code, offered_at, expires_at,
  accepted_at, picked_up_at, ended_at)
SELECT pg_temp.id('order', n), pg_temp.id('partner', n % 300), 'delivered', 3500, 3500, price * quantity + 4500, '1234',
  at + interval '20 minutes', at + interval '21 minutes', at + interval '20 minutes', at + interval '25 minutes', at + interval '40 minutes'
FROM made WHERE NOT is_cancelled;
INSERT INTO notifications (user_id, audience, order_id, kind, title, message, created_at, read_at)
SELECT pg_temp.id('customer', customer), 'customer', pg_temp.id('order', n), 'order_delivered', 'Delivered', 'Your order was delivered.',
  at + interval '40 minutes', CASE WHEN n % 3 > 0 THEN at + interval '1 hour' END FROM made WHERE NOT is_cancelled;
ANALYZE;
