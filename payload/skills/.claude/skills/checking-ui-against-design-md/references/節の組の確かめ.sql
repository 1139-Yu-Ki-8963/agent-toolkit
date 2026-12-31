-- step 5-2: 画面のファイルと当てる節の組の確かめ。節の名前を頭の語にそろえてから確かめるので、組の形はここで確かめる。入力: 組=画面のファイルと当てる節の組.json、入力=確定した入力.json
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('組'), ('入力');
CREATE TABLE 頭(語 TEXT);
INSERT INTO 頭 VALUES ('Colors'), ('Typography'), ('Layout'), ('Elevation'), ('Shapes'), ('Motion'), ('Components'), ('Accessibility');
CREATE TABLE 件 AS SELECT x.key AS k, x.type AS 型, iif(x.type = 'object', x.value, '{}') AS v FROM ファイル f, json_each(f.中身) x WHERE f.名前 = '組' AND json_type(f.中身) = 'array';
-- 語の中の頭の語が 1 つで、それが最初の語のときだけ、頭の語にそろえる
CREATE TABLE 節 AS SELECT 件.k, s.key AS j, s.type AS 型, s.value AS 元, iif(s.type = 'text', 分ける(刈る(ltrim(lower(s.value), '#')), '[\s&]+'), '[]') AS 語 FROM 件, json_each(件.v, '$.sections') s WHERE json_type(件.v, '$.sections') = 'array';
CREATE TABLE 後 AS SELECT k, j, 型, 元, ifnull((SELECT h.語 FROM 頭 h WHERE lower(h.語) = 節.語 ->> 0 AND (SELECT count(*) FROM 頭 g WHERE lower(g.語) IN (SELECT value FROM json_each(節.語))) = 1), 元) AS 名 FROM 節;
CREATE TABLE 路 AS SELECT k, v ->> 'file' AS file FROM 件 WHERE json_type(v, '$.file') = 'text' AND NOT 空か(v ->> 'file');
CREATE VIEW 形の外れ(k, 順, 場所, 理由) AS
  SELECT -1, 0, '/', '値の型が array でない' FROM ファイル WHERE 名前 = '組' AND json_type(中身) <> 'array'
  UNION ALL SELECT k, 0, '/' || k, '値の型が object でない' FROM 件 WHERE 型 <> 'object'
  UNION ALL SELECT k, 1, '/' || k || '/file', '必須の欄がない' FROM 件 WHERE 型 = 'object' AND json_type(v, '$.file') IS NULL
  UNION ALL SELECT k, 2, '/' || k || '/file', '空でない文字列でない' FROM 件 WHERE json_type(v, '$.file') IS NOT NULL AND (json_type(v, '$.file') <> 'text' OR 空か(v ->> 'file'))
  UNION ALL SELECT k, 3, '/' || k || '/' || e.key, '決まっていない欄がある' FROM 件, json_each(件.v) e WHERE e.key NOT IN ('file', 'sections', 'undecided')
  UNION ALL SELECT k, 4, '/' || k, '欄が file と、sections か undecided の 2 個でない' FROM 件 WHERE 型 = 'object' AND (SELECT count(*) FROM json_each(件.v)) <> 2
  UNION ALL SELECT k, 5, '/' || k || '/sections', '1 件以上の配列でない' FROM 件 WHERE json_type(v, '$.sections') IS NOT NULL AND (json_type(v, '$.sections') <> 'array' OR json_array_length(v, '$.sections') = 0)
  UNION ALL SELECT k, 6, '/' || k || '/sections/' || j, '決まった値(' || (SELECT group_concat(語, '、') FROM 頭) || ')でない' FROM 後 WHERE 型 <> 'text' OR 名 NOT IN (SELECT 語 FROM 頭)
  UNION ALL SELECT DISTINCT k, 7, '/' || k || '/sections', '同じ値が 2 つある' FROM 後 GROUP BY k, 名 HAVING count(*) > 1
  UNION ALL SELECT k, 8, '/' || k || '/undecided', '空でない文字列でない' FROM 件 WHERE json_type(v, '$.undecided') IS NOT NULL AND (json_type(v, '$.undecided') <> 'text' OR 空か(v ->> 'undecided'));
CREATE VIEW 中身の外れ(k, 順, 場所, 理由) AS
  SELECT k, 1, (k + 1) || ' 件目の file「' || file || '」', 'が絶対パスでない' FROM 路 WHERE substr(file, 1, 1) <> '/'
  UNION ALL SELECT k, 1, (k + 1) || ' 件目の file「' || file || '」', 'のファイルがない' FROM 路 WHERE substr(file, 1, 1) = '/' AND NOT ファイルか(file)
  UNION ALL SELECT k, 2, (k + 1) || ' 件目の file「' || file || '」', 'が、' || ((SELECT min(k) FROM 路 p WHERE 解く(p.file) = 解く(路.file)) + 1) || ' 件目と重なる' FROM 路 WHERE EXISTS (SELECT 1 FROM 路 p WHERE p.k < 路.k AND 解く(p.file) = 解く(路.file));
CREATE VIEW 外れ AS SELECT * FROM 形の外れ UNION ALL SELECT * FROM 中身の外れ WHERE NOT EXISTS (SELECT 1 FROM 形の外れ);
CREATE VIEW 決まらない AS SELECT k, v ->> 'file' AS file, v ->> 'undecided' AS 理由 FROM 件 WHERE json_type(v, '$.undecided') IS NOT NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT k AS a, 順 AS b, 場所, 理由, 'step 5-2 で、画面のファイルと当てる節の組.json を [{"file": "<画面のファイルの絶対パス>", "sections": ["<節の頭の語>", …]}] の形で書き直してから、もう一度実行する' AS 直し方, 1 AS 終了 FROM 外れ
  UNION ALL SELECT k, 0, '画面のファイル ' || file, 'に当てる DESIGN.md の節が決まらない(' || 理由 || ')。', '調べる範囲を、当てる節が決まる画面のファイルに絞って、もう一度依頼する。', 5 FROM 決まらない WHERE NOT EXISTS (SELECT 1 FROM 外れ)
  UNION ALL SELECT 0, 0, '範囲の中に、', '画面のファイルがありません。範囲: ' || (SELECT 中身 ->> '調べる範囲' FROM ファイル WHERE 名前 = '入力'), '画面のファイルがある範囲を書いて、もう一度依頼する。', 5
    FROM ファイル WHERE 名前 = '組' AND json_type(中身) = 'array' AND json_array_length(中身) = 0
) ORDER BY a, b;
-- 外れも決まらないファイルもないときだけ、そろえた組を書き直す
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '画面のファイルの数', (SELECT count(*) FROM 件) WHERE NOT EXISTS (SELECT 1 FROM 問題)
  UNION ALL SELECT '組', (SELECT json_group_array(json(iif(json_type(v, '$.sections') = 'array', json_set(v, '$.sections', json((SELECT json_group_array(名) FROM (SELECT 名 FROM 後 WHERE 後.k = 件.k ORDER BY j)))), v))) FROM (SELECT * FROM 件 ORDER BY k) AS 件)
    WHERE NOT EXISTS (SELECT 1 FROM 問題) AND EXISTS (SELECT 1 FROM 後 WHERE 名 <> 元);
