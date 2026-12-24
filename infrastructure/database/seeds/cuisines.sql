-- Reference data. Safe to run repeatedly: rows that already exist are left alone,
-- so edits made by an administrator survive.
INSERT INTO cuisines (name, slug, sort_order) VALUES
  ('Biryani', 'biryani', 10),
  ('South Indian', 'south-indian', 20),
  ('North Indian', 'north-indian', 30),
  ('Chaat', 'chaat', 40),
  ('Kebabs', 'kebabs', 50),
  ('Indo-Chinese', 'indo-chinese', 60),
  ('Coastal', 'coastal', 70),
  ('Mithai', 'mithai', 80)
ON CONFLICT DO NOTHING;
