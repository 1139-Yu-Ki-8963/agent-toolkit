-- 観点と資料の場所.json の観点が観点表の行と一致するかの決まり。値: table=<観点表.md> json=<観点と資料の場所.json>(指定がないときは空)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'table') t, (SELECT 値 FROM 値 WHERE 名前 = 'json') j;
CREATE TABLE b AS SELECT t, j, 全文(t) tt, 全文(j) jt FROM a;
CREATE TABLE d AS SELECT CASE WHEN 読み解く(jt) IS NULL THEN '[]' ELSE 読み解く(jt) END v, 読み解く(jt) ok FROM b;
CREATE TABLE 行 AS SELECT key k, value v FROM b, json_each(分ける(coalesce(tt, ''), '\r?\n'));
CREATE TABLE セル AS SELECT row_number() OVER (ORDER BY k) i, 分ける(substr(v, 2, length(v) - 1 - (substr(v, -1) = '|')), '\|') c FROM 行 r
  WHERE v LIKE '| %' AND v NOT LIKE '| 領域 |%' AND (SELECT 刈る(h.v) = '## 観点表' FROM 行 h WHERE h.k < r.k AND h.v LIKE '## %' ORDER BY h.k DESC LIMIT 1);
CREATE TABLE 表の行 AS SELECT i, 刈る(c ->> '$[0]') area, 刈る(c ->> '$[1]') deliverable, coalesce(刈る(c ->> '$[2]'), 'undefined') e FROM セル;
CREATE TABLE 観点 AS SELECT key + 1 i, CASE WHEN type = 'object' THEN value ELSE '{}' END o FROM d, json_each(CASE WHEN json_type(d.v) = 'array' THEN d.v ELSE '[]' END);
CREATE TABLE 対 AS SELECT i, r.area, r.deliverable, CASE WHEN instr(r.e, ': ') > 0 THEN 刈る(substr(r.e, 1, instr(r.e, ': ') - 1)) ELSE r.e END element, o,
  CASE WHEN coalesce(o ->> '$.element', 0) IN (0, '') THEN '' ELSE 表示(o -> '$.element') END n FROM 表の行 r JOIN 観点 USING (i);
CREATE TABLE 比べ AS SELECT i, area, deliverable, element, o, CASE WHEN instr(n, ': ') > 0 THEN 刈る(substr(n, 1, instr(n, ': ') - 1)) ELSE 刈る(n) END name FROM 対;
CREATE TABLE 候補(段 INTEGER, 順 INTEGER, 理由 TEXT, 終了 INTEGER);
INSERT INTO 候補 SELECT 1, 0, '使い方: node check-viewpoints.js --table <観点表.md> --json <観点と資料の場所.json>', 2 FROM b WHERE coalesce(t, '') = '' OR coalesce(j, '') = '';
INSERT INTO 候補 SELECT 2, 0, '読めない: ' || t, 2 FROM b WHERE tt IS NULL;
INSERT INTO 候補 SELECT 3, 0, '観点表の章の表の行がない: ' || t, 2 FROM b WHERE NOT EXISTS(SELECT 1 FROM 表の行);
INSERT INTO 候補 SELECT 4, 0, '読めない: ' || j, 2 FROM b WHERE jt IS NULL;
INSERT INTO 候補 SELECT 5, 0, j || ' を JSON として読めない', 2 FROM b, d WHERE ok IS NULL;
INSERT INTO 候補 SELECT 6, 0, j || ' が配列でない', 2 FROM b, d WHERE json_type(d.v) <> 'array';
INSERT INTO 候補 SELECT 7, 0, '合わない: 観点の件数が ' || json_array_length(v) || ' 件で、観点表の行は ' || (SELECT count(*) FROM 表の行) || ' 件', 1
  FROM d WHERE json_array_length(v) <> (SELECT count(*) FROM 表の行);
INSERT INTO 候補 SELECT 7, i * 3, '合わない: ' || i || ' 件目の領域が「' || 表示(o -> '$.area') || '」で、観点表は「' || area || '」', 1
  FROM 比べ WHERE json_type(o, '$.area') IS NOT 'text' OR o ->> '$.area' IS NOT area;
INSERT INTO 候補 SELECT 7, i * 3 + 1, '合わない: ' || i || ' 件目の工程成果物が「' || 表示(o -> '$.deliverable') || '」で、観点表は「' || deliverable || '」', 1
  FROM 比べ WHERE json_type(o, '$.deliverable') IS NOT 'text' OR o ->> '$.deliverable' IS NOT deliverable;
INSERT INTO 候補 SELECT 7, i * 3 + 2, '合わない: ' || i || ' 件目の構成要素の名前が「' || name || '」で、観点表は「' || element || '」', 1 FROM 比べ WHERE name IS NOT element;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 理由, '', 終了 FROM 候補 WHERE 段 = (SELECT min(段) FROM 候補) ORDER BY 順;
CREATE VIEW 知らせ AS SELECT '合う: 観点 ' || json_array_length(v) || ' 件が、観点表の行と、件数と、領域、工程成果物、構成要素の名前で一致する' AS 文 FROM d;
