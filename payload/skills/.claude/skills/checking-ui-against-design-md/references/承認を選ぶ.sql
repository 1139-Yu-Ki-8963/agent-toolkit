-- 直す指摘の選択.json の承認のうち、今の一覧に使える承認と、使える承認がないときの理由の 1 行を決める。入力「記録」は 直す指摘の選択.json の中身 {承認: […]}、入力「今」は {版: 今の一覧の版, 名前: 今の一覧の名前, 道: 記録のパス}。list-sarif.mjs の pickApproval と unusedReason が渡して流す
-- 出す物「承認」は、スクリプトが書き(欄「選んだもの」を持ち)、すべての件が指紋と規則を持ち、一覧の版と名前が今の一覧と合う承認のうち、最後の 1 件(ないときは null)。出す物「理由」は、承認が 0 件のときは null
-- 入力「外れ」(任意)は、選んだ承認か、書く前の承認を 指摘の識別の確かめ.sql で確かめた行 [{理由, 終了}]。出す物「分け」は {使う: 選んだ承認を使う, 止め: 外れがあるときの止める文, 理由: 承認を使わないときに出す 1 行}。終了 1 の外れがある承認は、別の指摘を指すので使わない。make-fix-request.mjs が list-sarif.mjs の judgeApproval で流す
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('記録'), ('今');
CREATE TABLE 今 AS SELECT 中身 ->> '$.版' AS 版, 中身 ->> '$.名前' AS 名前, 中身 ->> '$.道' AS 道 FROM ファイル WHERE 名前 = '今';
-- 指紋と規則を持たない件がある承認は、前の形とする
CREATE TABLE 承認 AS SELECT e.key AS 順, e.value AS j, json_type(e.value, '$.選んだもの') IS NOT NULL AS 書いた,
  NOT EXISTS (SELECT 1 FROM json_each(e.value) a, json_each(a.value) x WHERE a.key IN ('fix', 'skip') AND (json_type(x.value, '$.fingerprint') IS NULL OR json_type(x.value, '$.ruleId') IS NULL)) AS 識別,
  ifnull(e.value ->> '$.一覧の版' = 今.版 AND e.value ->> '$.一覧' = 今.名前, 0) AS 同じ FROM ファイル f, json_each(f.中身, '$.承認') e, 今 WHERE f.名前 = '記録';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE TABLE 外れ AS SELECT e.key AS 順, e.value ->> '$.理由' AS 理由, e.value ->> '$.終了' AS 終了 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '外れ';
-- 今の一覧への承認のうち、最も新しいものの理由を出す
CREATE VIEW 使わない理由(文) AS SELECT iif(NOT EXISTS (SELECT 1 FROM 承認), NULL, '前の承認は使わない: ' || 道 || ' の承認は、' || CASE (SELECT 書いた FROM 承認 WHERE 同じ ORDER BY 順 DESC LIMIT 1)
    WHEN 0 THEN '前の HTML が保存した形で、欄「選んだもの」がない' WHEN 1 THEN '前の形で、直す指摘と直さない指摘の、指紋と規則の番号を持たない' ELSE '一覧の名前か一覧の版が、今の一覧 ' || 名前 || '(版 ' || substr(版, 1, 12) || ')と合わない' END || '。') FROM 今;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '分け', json_object('使う', json(iif(EXISTS (SELECT 1 FROM 承認 WHERE 書いた AND 識別 AND 同じ) AND NOT EXISTS (SELECT 1 FROM 外れ WHERE 終了 = 1), 'true', 'false')),
    '止め', iif(EXISTS (SELECT 1 FROM 外れ), '承認 ' || 道 || ' が一覧の確かめに合わない(' || (SELECT group_concat(理由, ' / ' ORDER BY 順) FROM 外れ WHERE 順 < 3) || ')。', NULL),
    '理由', iif(EXISTS (SELECT 1 FROM 外れ WHERE 終了 = 1), '前の承認は使わない: ' || 道 || ' の承認は、番号と、指紋か規則が、今の一覧 ' || 名前 || ' の同じ指摘を指さない。',
      (SELECT 文 FROM 使わない理由))) FROM 今
  UNION ALL SELECT '承認', ifnull((SELECT j FROM 承認 WHERE 書いた AND 識別 AND 同じ ORDER BY 順 DESC LIMIT 1), 'null')
  UNION ALL SELECT '理由', iif(文 IS NULL, 'null', json_quote(文)) FROM 使わない理由;
