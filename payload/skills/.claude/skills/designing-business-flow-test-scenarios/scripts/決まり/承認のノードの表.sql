-- 承認のノードの表の決まり。入力: 表=承認のノードの表.json、指摘=指摘.json(なくてもよい)。
-- 「許可」の操作、差戻し先、分かれる条件のすべてに照らし合わせの行があり、「無い」と「食い違い」の行に指摘があること。
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('表');
CREATE TABLE d AS SELECT 中身 v FROM ファイル WHERE 名前 = '表';
CREATE TABLE 節 AS SELECT key i, CASE WHEN type = 'object' THEN value ELSE '{}' END n FROM d, json_each(CASE WHEN json_type(v, '$.ノード') = 'array' THEN v -> '$.ノード' ELSE '[]' END);
CREATE TABLE 照 AS SELECT key i, CASE WHEN type = 'object' THEN value ELSE '{}' END m FROM d, json_each(CASE WHEN json_type(v, '$.照らし合わせ') = 'array' THEN v -> '$.照らし合わせ' ELSE '[]' END);
CREATE TABLE 指 AS SELECT CASE WHEN j.type = 'object' THEN j.value ->> 'key' END k FROM ファイル f, json_each(f.中身, '$.指摘') j WHERE f.名前 = '指摘';
CREATE TABLE 欄(順 INTEGER, k TEXT, 種 TEXT);
INSERT INTO 欄 VALUES (1, 'ノード', '空'), (2, '順の位置', '空'), (3, '分かれる条件', '空'), (4, '差戻し先', '空'), (5, '根拠', '空'),
  (11, '引戻し', '操作'), (12, '取止め', '操作'), (13, '否認', '操作'), (14, '保留', '操作'), (15, '代理', '操作'),
  (21, '差戻し先', '照'), (22, '分かれる条件', '照');
CREATE TABLE 値の表 AS SELECT i, 順, k, 種, 'ノード「' || 表示(n -> '$.ノード') || '」' 場所, json_type(n, '$."' || k || '"') t, n ->> ('$."' || k || '"') x,
  EXISTS(SELECT 1 FROM 照 WHERE m ->> 'ノード' IS n ->> 'ノード' AND m ->> '対象' IS k) has FROM 節, 欄;
CREATE TABLE 外れ(段 INTEGER, i INTEGER, 順 INTEGER, 場所 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT 1, i, 順, 場所, '欄 ' || k || ' が空', '値がないときは「—」を書く' FROM 値の表 WHERE 種 = '空' AND (t IS NOT 'text' OR 刈る(x) = '');
INSERT INTO 外れ SELECT 1, i, 順, 場所, '欄 ' || k || ' が「許可」「不許可」「—」のどれでもない', '3 つのどれかにする' FROM 値の表 WHERE 種 = '操作' AND (t IS NOT 'text' OR x NOT IN ('許可', '不許可', '—'));
INSERT INTO 外れ SELECT 1, i, 順, 場所, '「許可」の ' || k || ' の照らし合わせがない', '照らし合わせに、対象「' || k || '」の行を書く' FROM 値の表 WHERE 種 = '操作' AND x IS '許可' AND NOT has;
INSERT INTO 外れ SELECT 1, i, 順, 場所, k || 'の照らし合わせがない', '照らし合わせに、対象「' || k || '」の行を書く' FROM 値の表 WHERE 種 = '照' AND t IS 'text' AND 刈る(x) <> '' AND x <> '—' AND NOT has;
CREATE TABLE 行 AS SELECT i, '照らし合わせ「' || 表示(m -> '$.ノード') || '」の ' || 表示(m -> '$.対象') 場所, m ->> '業務の資料' s, m ->> '指摘' k FROM 照;
INSERT INTO 外れ SELECT 2, i, 0, 場所, '欄 業務の資料 が「ある」「無い」「食い違い」のどれでもない', '3 つのどれかにする' FROM 行 WHERE s IS NULL OR s NOT IN ('ある', '無い', '食い違い');
INSERT INTO 外れ SELECT 2, i, 0, 場所, '「' || s || '」なのに指摘がない', '指摘.json に指摘を書き、欄 指摘 にその key を書く' FROM 行 r WHERE s IN ('無い', '食い違い') AND NOT EXISTS(SELECT 1 FROM 指 WHERE 指.k IS r.k);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 1 FROM 外れ ORDER BY 段, i, 順;
CREATE VIEW 知らせ AS SELECT '承認のノードの表の確かめに合った(' || (SELECT count(*) FROM 節) || ' 件)。' AS 文 WHERE NOT EXISTS(SELECT 1 FROM 問題);
