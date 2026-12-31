-- pins: 版が固定の形で、lockfile と同じで、.npmrc が 2 つの設定を持つ。node_modules が、環境に既に入っている node_modules へのリンクのときは、
-- package-lock.json がなくてもよく、リンク先の node_modules/<名前>/package.json の版が、package.json の版と同じかを見る(package-lock.json があるときは、それとも比べる)
-- 先に: 前.sql
-- 後に: 後.sql
CREATE VIEW 確かめ AS SELECT 'pins' AS 名, 'package.json と package-lock.json と .npmrc の版を、^ と ~ のない同じ版にそろえて入れ直す' AS 直し方;
INSERT INTO 読む(道) VALUES ('package.json');
CREATE VIEW リンク AS SELECT リンクか('node_modules') AS v;
INSERT INTO 読む(道) SELECT 'package-lock.json' FROM リンク WHERE NOT v OR 在るか('package-lock.json');
CREATE TABLE 依存(n TEXT PRIMARY KEY, v TEXT);
INSERT INTO 依存 SELECT x.key, x.value FROM 読む, json_each(CASE WHEN json_type(j, '$.dependencies') = 'object' THEN j -> '$.dependencies' ELSE '{}' END) x WHERE 道 = 'package.json';
INSERT INTO 依存 SELECT x.key, x.value FROM 読む, json_each(CASE WHEN json_type(j, '$.devDependencies') = 'object' THEN j -> '$.devDependencies' ELSE '{}' END) x WHERE 道 = 'package.json' ON CONFLICT(n) DO UPDATE SET v = excluded.v;
INSERT INTO 外れ SELECT 'package.json に e2e がない' WHERE NOT EXISTS (SELECT 1 FROM 依存 WHERE n = 'e2e' AND ifnull(v, '') <> '');
CREATE VIEW 版 AS SELECT d.rowid AS i, d.n, d.v,
  EXISTS (SELECT 1 FROM 読む WHERE 道 = 'package-lock.json') AS 固定, (SELECT j ->> ('$.packages."node_modules/' || d.n || '".version') FROM 読む WHERE 道 = 'package-lock.json') AS 固定の版,
  (SELECT v FROM リンク) AS 繋ぎ, 読み解く(全文('node_modules/' || d.n || '/package.json')) ->> '$.version' AS 繋ぎの版 FROM 依存 d;
INSERT INTO 外れ SELECT 文 FROM (
  SELECT i, 0 AS o, 'package.json: ' || n || ' の版「' || v || '」が、^ や ~ のない版の形でない' AS 文 FROM 版 WHERE NOT regexp('^\d+\.\d+\.\d+$', v)
  UNION ALL SELECT i, 1, 'package-lock.json: ' || n || ' の版が ' || ifnull(固定の版, 'undefined') FROM 版 WHERE 固定 AND 固定の版 IS NOT v
  UNION ALL SELECT i, 2, 'node_modules(環境の node_modules へのリンク): ' || n || ' の版が ' || ifnull(繋ぎの版, 'undefined') FROM 版 WHERE 繋ぎ AND 繋ぎの版 IS NOT v
) ORDER BY i, o;
INSERT INTO 読む(道) VALUES ('.npmrc');
INSERT INTO 外れ SELECT '.npmrc に ' || k.value || ' がない' FROM json_each('["save-exact=true","engine-strict=true"]') k
  WHERE NOT EXISTS (SELECT 1 FROM 読む, json_each(分ける(字, '\n')) l WHERE 道 = '.npmrc' AND 刈る(l.value) = k.value) ORDER BY k.key;
