-- 検査結果と書いた結果の記録から、検査の概要の文面を出す。使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/show-summary.sql 一時:=<一時フォルダのパス>
-- 一時フォルダの JSON が読めるかと、形に合うかは、次の決まりが確かめる
-- 後に: 検査の受け渡し.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 渡す件 AS SELECT 一時, i, 名, 形, 道(一時, 名) AS 道, NULL AS 次 FROM (SELECT 解く(値) AS 一時 FROM 値 WHERE 名前 = '一時' AND 値 <> ''),
  (SELECT 0 AS i, 'inputs.json' AS 名, '検査の入力' AS 形 UNION ALL SELECT 1, 'raw.json', 'axe-core の生の結果' UNION ALL SELECT 2, 'result.json', 'アクセシビリティの検査結果' UNION ALL SELECT 3, 'write-status.json', '書いた結果の記録' UNION ALL SELECT 4, 'previous.json', 'アクセシビリティの検査結果')
  WHERE i < 4 OR ifnull(読み解く(全文(道(一時, 'inputs.json'))) ->> '前の回の結果', '') <> '';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数 --tmp にあたる 一時:= がないか、引数が多い(使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/show-summary.sql" 一時:="<一時フォルダ>")', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す', 2
    WHERE NOT EXISTS (SELECT 1 FROM 渡す件) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT * FROM 渡しの問題;
CREATE VIEW f AS SELECT (SELECT j FROM 読 WHERE 名 = 'inputs.json') AS i, (SELECT j FROM 読 WHERE 名 = 'raw.json') AS raw, (SELECT j FROM 読 WHERE 名 = 'result.json') AS r,
  (SELECT j FROM 読 WHERE 名 = 'write-status.json') AS w, (SELECT j FROM 読 WHERE 名 = 'previous.json') AS p;
CREATE VIEW 件(側, i, k, 規則, 重さ, 文, n) AS SELECT 側, i, k, 規則, 重さ, 文, row_number() OVER (PARTITION BY 側, k, 規則 ORDER BY i) FROM (
  SELECT '前' AS 側, CAST(j.key AS INTEGER) AS i, j.value ->> '$.partialFingerprints."fileQuote/v1"' AS k, j.value ->> 'ruleId' AS 規則, j.value ->> 'level' AS 重さ, j.value ->> '$.message.text' AS 文 FROM f, json_each(f.p, '$.runs[0].results') j
  UNION ALL SELECT '今', CAST(j.key AS INTEGER), j.value ->> '$.partialFingerprints."fileQuote/v1"', j.value ->> 'ruleId', j.value ->> 'level', j.value ->> '$.message.text' FROM f, json_each(f.r, '$.runs[0].results') j);
-- 規則が同じ件を先に順に対応させ、残った件どうしは、同じ要素の指摘が別の規則に変わったとみなす
CREATE VIEW 対(k, 同じ) AS SELECT c.k, c.文 IS p.文 AND c.重さ IS p.重さ FROM 件 c JOIN 件 p ON p.側 = '前' AND c.側 = '今' AND p.k IS c.k AND p.規則 IS c.規則 AND p.n = c.n;
CREATE VIEW 残り(a, b) AS SELECT count(*) FILTER (WHERE 側 = '今') - (SELECT count(*) FROM 対 WHERE 対.k IS 件.k), count(*) FILTER (WHERE 側 = '前') - (SELECT count(*) FROM 対 WHERE 対.k IS 件.k) FROM 件 GROUP BY k;
CREATE VIEW 比較(s) AS SELECT '- 前の回との比較: 新しく出た ' || ifnull(sum(max(a - b, 0)), 0) || ' 件、変わらない ' || (SELECT count(*) FROM 対 WHERE 同じ) || ' 件、変わった ' || ((SELECT count(*) FROM 対 WHERE NOT 同じ) + ifnull(sum(min(a, b)), 0)) || ' 件、なくなった ' || ifnull(sum(max(b - a, 0)), 0) || ' 件' FROM 残り;
-- 同じ id の画面が 2 つあるときは、先の画面の利用者と注意を使う
CREATE VIEW 開き方(id, s) AS SELECT j.value ->> 'id', CASE WHEN ifnull(j.value ->> 'user', '') <> '' THEN '。利用者 ' || (j.value ->> 'user') || ' でログインして開いた' ELSE '' END
    || CASE WHEN j.value ->> 'password' THEN '。パスワードの欄がある画面を、ログインで変わらないまま検査した(ログインの画面なら、頼んだ画面を検査できていない)' ELSE '' END
  FROM f, json_each(f.raw, '$.screens') j WHERE j.key = (SELECT min(k.key) FROM json_each(f.raw, '$.screens') k WHERE k.value ->> 'id' IS j.value ->> 'id');
CREATE VIEW 画面(i, s) AS SELECT CAST(j.key AS INTEGER), '- ' || (j.value ->> 'id') || ' ' || (j.value ->> 'url') || ': ' || CASE WHEN j.value ->> '開けた'
    THEN '違反 ' || (j.value ->> '違反の数') || ' 件、要確認 ' || (j.value ->> '要確認の数') || ' 件(実行した規則 ' || (j.value ->> '実行した規則の数') || ' 件)' || ifnull((SELECT s FROM 開き方 WHERE id = j.value ->> 'id'), '')
    ELSE '開けなかった(' || (j.value ->> '理由') || ')' END
  FROM f, json_each(f.r, '$.runs[0].properties."画面"') j;
CREATE VIEW 行(a, i, s) AS
  SELECT 0, 0, '**アクセシビリティの検査結果(axe-core)**'
  UNION ALL SELECT 1, 0, '- 件数: 違反 ' || (r ->> '$.runs[0].properties."件数"."違反"') || ' 件、要確認 ' || (r ->> '$.runs[0].properties."件数"."要確認"') || ' 件、開けなかった画面 ' || (r ->> '$.runs[0].properties."件数"."開けなかった画面"') || ' 件' FROM f
  UNION ALL SELECT 2, i, s FROM 画面
  UNION ALL SELECT 3, 0, s FROM 比較, f WHERE f.p IS NOT NULL
  UNION ALL SELECT 4, 0, '- 結果の JSON: ' || (w ->> '$.json.path') || CASE WHEN w ->> '$.json.status' = '変更なし' THEN '(変更なし)' ELSE '' END FROM f
  UNION ALL SELECT 5, 0, '- 結果の HTML: ' || (w ->> '$.html.path') || CASE WHEN w ->> '$.html.status' = '変更なし' THEN '(変更なし)' ELSE '' END FROM f;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array((SELECT group_concat(s, char(10) ORDER BY a, i) FROM 行));
