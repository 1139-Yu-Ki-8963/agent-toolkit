-- 記載の場所の JSON の 1 件ごとに、ファイルの行の範囲を切り出し、突き合わせる語句が範囲にあるかを確かめて書く。
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/cut-source.sql" 場所=<記載の場所の JSON> フォルダ:=<リポジトリのフォルダ> 先:=<書く JSON>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = 'フォルダ'), '') AS dir, ifnull((SELECT 値 FROM 値 WHERE 名前 = '先'), '') AS 先, ifnull((SELECT 値 FROM 値 WHERE 名前 = '場所のパス'), '') AS 元, (SELECT 中身 FROM ファイル WHERE 名前 = '場所') AS 場所;
CREATE VIEW 件 AS SELECT j.key AS n, j.value AS v, CASE WHEN json_type(j.value, '$.file') IS NULL THEN 'undefined' WHEN json_type(j.value, '$.file') = 'null' THEN 'null' ELSE json_extract(j.value, '$.file') END AS f名, CASE json_type(j.value, '$.start') WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE ifnull(json_extract(j.value, '$.start'), 'undefined') END AS s字, CASE json_type(j.value, '$.end') WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE ifnull(json_extract(j.value, '$.end'), 'undefined') END AS e字, CASE json_type(j.value, '$.start') WHEN 'null' THEN 0 ELSE 数(json_extract(j.value, '$.start')) END AS s, CASE json_type(j.value, '$.end') WHEN 'null' THEN 0 ELSE 数(json_extract(j.value, '$.end')) END AS e, ifnull(json_extract(j.value, '$.phrase'), '') AS 語, CASE json_type(j.value, '$.phrase') WHEN 'null' THEN 'null' ELSE ifnull(json_extract(j.value, '$.phrase'), 'undefined') END AS 語字, CASE WHEN ifnull(json_extract(j.value, '$.file'), '') IN ('', 0) THEN NULL ELSE つなぐ(dir, json_extract(j.value, '$.file')) END AS 道 FROM v, json_each(CASE WHEN json_type(v.場所) = 'array' THEN v.場所 ELSE '[]' END) j;
CREATE VIEW 見つけた AS SELECT *, ifnull(ファイルか(道), 0) AS 在る FROM 件;
CREATE VIEW 範囲 AS SELECT *, CASE WHEN 在る THEN 行の数(道) END AS 行数 FROM 見つけた;
CREATE VIEW 切った AS SELECT *, CASE WHEN 在る AND ifnull(整数か(s), 0) AND ifnull(整数か(e), 0) AND s >= 1 AND e >= s AND e <= 行数 THEN 行の範囲(道, s, e) END AS 本文 FROM 範囲;
CREATE VIEW 判定 AS SELECT n, v, CASE
    WHEN NOT 在る THEN 'ファイル ' || f名 || ' がない'
    WHEN 本文 IS NULL THEN '行の範囲 ' || s字 || '〜' || e字 || ' 行目がファイルの外にある'
    WHEN 語 IN ('', 0) OR instr(ifnull((SELECT group_concat(value, '') FROM json_each(全部の語('\S+', 本文))), ''), ifnull((SELECT group_concat(value, '') FROM json_each(全部の語('\S+', 字(語)))), '')) = 0 AND ifnull((SELECT group_concat(value, '') FROM json_each(全部の語('\S+', 字(語)))), '') <> '' THEN '突き合わせる語句「' || 語字 || '」が ' || s字 || '〜' || e字 || ' 行目にない'
    ELSE '' END AS 理由, 本文 FROM 切った;
CREATE VIEW 結果 AS SELECT n, json_set(v, '$.state', CASE WHEN 理由 = '' THEN '切り出せた' ELSE '判定できない' END, '$.reason', 理由, '$.text', CASE WHEN 理由 = '' THEN 本文 ELSE '' END) AS r FROM 判定;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/cut-source.sql" 場所=<JSON> フォルダ:=<フォルダ> 先:=<JSON>', '引数の形を直して、もう一度実行する。', 2 FROM v WHERE dir = '' OR 先 = '' OR 元 = ''
  UNION ALL SELECT 元, '場所の JSON を読めない: ' || 元, '場所の JSON を確かめて、もう一度実行する。', 2 FROM v WHERE EXISTS(SELECT 1 FROM 値 WHERE 名前 = '場所の誤り')
  UNION ALL SELECT 元, '場所の JSON が配列でない: ' || 元, '場所の JSON を確かめて、もう一度実行する。', 2 FROM v WHERE 場所 IS NOT NULL AND json_type(場所) <> 'array'
  UNION ALL SELECT f名, 'ファイルを読めない: ' || f名, 'ファイルの読み取りの権限を確かめて、もう一度実行する。', 1 FROM 範囲 WHERE 在る AND 行数 IS NULL;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 先, 'json', json((SELECT json_group_array(json(r)) FROM (SELECT r FROM 結果 ORDER BY n))), '形', '../references/記載の一覧.schema.json')) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '切り出した JSON を書けない: {先}', '次', '書き先のフォルダに書けるかを確かめて、もう一度実行する。') FROM v;
