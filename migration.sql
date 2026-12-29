INSERT INTO "settings" ("id", "data") VALUES (1, '{}') ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "premium_plans" ("months", "price", "star_cost") VALUES
  (3, 175000, 1000),
  (6, 235000, 1500),
  (12, 425000, 2500)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "gifts" ("id", "title", "emoji", "star_count", "sort") VALUES
  ('5170145012310081615', 'Yurak', '💝', 15, 1),
  ('5170233102089322756', 'Ayiqcha', '🧸', 15, 2),
  ('5170250947678437525', 'Sovg‘a qutisi', '🎁', 25, 3),
  ('5168103777563050263', 'Atirgul', '🌹', 25, 4),
  ('5170144170496491616', 'Tort', '🎂', 50, 5),
  ('5170314324215857265', 'Guldasta', '💐', 50, 6),
  ('5170564780938756245', 'Raketa', '🚀', 50, 7),
  ('6028601630662853006', 'Shampan', '🍾', 50, 8),
  ('5168043875654172773', 'Kubok', '🏆', 100, 9),
  ('5170690322832818290', 'Uzuk', '💍', 100, 10),
  ('5170521118301225164', 'Olmos', '💎', 100, 11)
ON CONFLICT DO NOTHING;
