-- テストで本物の DB の代わりに SQLite に読み込む利用者の表(テストの見本)
CREATE TABLE users (login_id TEXT PRIMARY KEY, role TEXT, store TEXT, status TEXT, password_hash TEXT);
INSERT INTO users VALUES ('kita-clerk', 'clerk', '北店', 'active', 'hash-0001');
INSERT INTO users VALUES ('db-only-auditor', 'auditor', NULL, 'active', 'hash-0002');
INSERT INTO users VALUES ('locked-user', 'clerk', '南店', 'locked', 'hash-0003');
