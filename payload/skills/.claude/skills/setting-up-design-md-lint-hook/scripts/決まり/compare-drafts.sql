-- 書く中身のフォルダの下書きを、プロジェクトの今のファイルと比べ、書くファイルの一覧、上書きするファイルの一覧、中身が同じファイルの一覧を出す。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/compare-drafts.sql 下書き:=<書く中身のフォルダ> 先:=<プロジェクトのフォルダ>
-- 終了コード: 0 は上書きするファイルがない。1 はファイルを読めない。2 は引数の誤り。3 は書くものがない。4 は中身が違う既存のファイルがある。5 は下書きが 0 件
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '下書き'), '') AS d, ifnull((SELECT 値 FROM 値 WHERE 名前 = '先'), '') AS p, 解く('.') || '/' AS cwd;
-- 相対の指定は、相対のまま「.」と「..」を畳んで出す
CREATE VIEW 形(d, p) AS SELECT
  CASE WHEN substr(d, 1, 1) <> '/' AND substr(解く(d), 1, length(cwd)) = cwd THEN substr(解く(d), length(cwd) + 1) ELSE 解く(d) END,
  CASE WHEN substr(p, 1, 1) <> '/' AND substr(解く(p), 1, length(cwd)) = cwd THEN substr(解く(p), length(cwd) + 1) ELSE 解く(p) END FROM v;
CREATE TABLE 下書き一覧 AS SELECT j.value AS rel, 形.d || '/' || j.value AS a, 形.p || '/' || j.value AS b
  FROM v, 形, json_each(CASE WHEN v.p <> '' AND フォルダか(v.d) THEN 一覧(v.d, 1) ELSE '[]' END) j
  WHERE ファイルか(形.d || '/' || j.value) AND NOT リンクか(形.d || '/' || j.value);
CREATE TABLE 行 AS SELECT *, 在るか(b) AS 有, ifnull(ハッシュ(a) = ハッシュ(b), 0) AS 同じ FROM 下書き一覧;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 2 つない。', '書く中身のフォルダとプロジェクトのフォルダを渡す。', 2 FROM v WHERE d = '' OR p = ''
  UNION ALL SELECT d, '処理の途中で止まった(' || d || ' がフォルダでないか、ない)。', '一時フォルダとプロジェクトのフォルダを読めるかを確かめてから、もう一度実行する。', 1 FROM v WHERE d <> '' AND p <> '' AND NOT フォルダか(d)
  UNION ALL SELECT a, '処理の途中で止まった(' || a || ' か ' || b || ' を読めない)。', '一時フォルダとプロジェクトのフォルダを読めるかを確かめてから、もう一度実行する。', 1 FROM 行 WHERE 有 AND (ハッシュ(a) IS NULL OR ハッシュ(b) IS NULL)
  UNION ALL SELECT d, d || ' に下書きがない。', 'スキルをもう一度最初から実行する。', 5 FROM v WHERE d <> '' AND p <> '' AND フォルダか(d) AND NOT EXISTS(SELECT 1 FROM 行);
CREATE VIEW 出す物(名前, 中身)
  AS SELECT '表示', json_array(json_object(
    '書く一覧', json((SELECT json_group_array(json_object('書く先', b, '一時フォルダの中のパス', a, '既にあるか', json(CASE WHEN 有 THEN 'true' ELSE 'false' END))) FROM (SELECT * FROM 行 WHERE NOT 同じ ORDER BY rel))),
    '上書きするファイル', json((SELECT json_group_array(rel) FROM (SELECT rel FROM 行 WHERE 有 AND NOT 同じ ORDER BY rel))),
    '変更なし', json((SELECT json_group_array(rel) FROM (SELECT rel FROM 行 WHERE 同じ ORDER BY rel)))))
  UNION ALL SELECT '終了', CASE WHEN EXISTS(SELECT 1 FROM 行 WHERE 有 AND NOT 同じ) THEN '4' WHEN EXISTS(SELECT 1 FROM 行 WHERE NOT 同じ) THEN '0' ELSE '3' END;
