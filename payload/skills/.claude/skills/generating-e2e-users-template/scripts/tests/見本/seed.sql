-- 架空の店のアプリの seed(テストの見本)
INSERT INTO stores (id, name) VALUES (1, '北店'), (2, '南店');
INSERT INTO users (login_id, role, store_id, status, password_hash) VALUES
  ('kita-clerk', 'clerk', 1, 'active', '$2b$10$examplehashexamplehashexampl0'),
  ('kita-manager', 'manager', 1, 'active', '$2b$10$examplehashexamplehashexampl1'),
  ('minami-clerk', 'clerk', 2, 'active', '$2b$10$examplehashexamplehashexampl2'),
  ('admin', 'admin', NULL, 'active', '$2b$10$examplehashexamplehashexampl3'),
  ('old-clerk', 'clerk', 2, 'deleted', '$2b$10$examplehashexamplehashexampl4');
