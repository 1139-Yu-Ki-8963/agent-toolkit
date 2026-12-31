-- lib/data.ts の作り直す全文(ビュー「本文」)と、今の lib/data.ts の状態(ビュー「今data」)。決まり/write-db-crud.sql と 決まり/write-prep-decision-files.sql が「-- 先に:」で読む
-- 全文は assets/lib-data/ の、頭の 2 行、DB の種類ごとの部分(sqlite と postgres は RETURNING の部分も)、種類によらない部分を、この順につないだ字
CREATE TABLE 雛形の部分(kind TEXT, o INTEGER, 名 TEXT);
INSERT INTO 雛形の部分 VALUES ('sqlite',1,'head'),('sqlite',2,'sqlite'),('sqlite',3,'returning'),('sqlite',4,'common'),
  ('postgres',1,'head'),('postgres',2,'postgres'),('postgres',3,'returning'),('postgres',4,'common'),
  ('mysql',1,'head'),('mysql',2,'mysql'),('mysql',4,'common'),('sqlserver',1,'head'),('sqlserver',2,'sqlserver'),('sqlserver',4,'common');
CREATE VIEW data先 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '種類') AS kind, rtrim((SELECT 値 FROM 値 WHERE 名前 = 'フォルダ'), '/') || '/lib/data.ts' AS 先, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS skill;
CREATE VIEW 本文 AS SELECT (SELECT group_concat(t, '') FROM (SELECT 全文(skill || '/assets/lib-data/' || 名 || '.ts') AS t FROM 雛形の部分, data先 d WHERE 雛形の部分.kind = d.kind ORDER BY o)) AS t;
-- 今の中身の行。頭の 5 行のどれかがプロジェクトの行なら、プロジェクトが持つ。前の版の印がある行を持てば、前の版
CREATE VIEW data行 AS SELECT j.key AS i, trim(j.value, char(32, 9, 10, 11, 12, 13, 160, 12288, 65279)) AS l FROM data先, json_each(分ける(全文(先), char(10))) j WHERE 全文(先) IS NOT NULL;
CREATE VIEW 今data AS SELECT 先, 在るか(先) AS ある, 全文(先) AS t,
  EXISTS(SELECT 1 FROM data行 WHERE i < 5 AND l = '// プロジェクトが持つ。スキルは上書きしない') AS project,
  (SELECT l FROM data行 WHERE l IN ('// ── 汎用の DB の操作(write-db-crud.mjs が書く。手で直さない) ──', '// ── 汎用の DB の操作、ここまで ──') ORDER BY i LIMIT 1) AS 印
  FROM data先;
