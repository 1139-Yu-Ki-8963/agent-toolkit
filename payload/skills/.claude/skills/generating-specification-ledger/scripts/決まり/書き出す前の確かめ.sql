-- 台帳を書き出す前に、人の答えがまだない項目がないかを確かめる。仕様台帳.mjs の write-ledger が流す
-- 入力: 候補(人の答えを待つ候補と、承認したときの指紋が今の中身と違う承認の一覧。種類が「聞き直し」の行は後者)、未回答(上流か下流のつながりがなく、上流なしか下流なしの答えも、今は決めないの答えもない記載の一覧)
-- 出すもの: 外れ(人の答えがまだない項目の文の配列)
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '候補' AS 名前 UNION ALL SELECT '未回答');
CREATE TABLE 残り AS SELECT 0 AS 組, key AS i, (value ->> '上流の記載') || CASE WHEN ifnull(value ->> '下流の記載', '') <> '' THEN ' と ' || (value ->> '下流の記載') ELSE '' END AS 字 FROM json_each((SELECT 中身 FROM ファイル WHERE 名前 = '候補')) WHERE value ->> '種類' = '聞き直し'
  UNION ALL SELECT 1, key, trim((value ->> '種類') || ': ' || ifnull(value ->> '上流の記載', '') || ' ' || ifnull(value ->> '下流の記載', '')) FROM json_each((SELECT 中身 FROM ファイル WHERE 名前 = '候補')) WHERE value ->> '種類' <> '聞き直し'
  UNION ALL SELECT 2, key, (value ->> 'key') || '(' || (value ->> 'pair') || ')' FROM json_each((SELECT 中身 FROM ファイル WHERE 名前 = '未回答'));
-- 同じ種類の項目は、始めの 3 つの名前と残りの件数にまとめる
CREATE TABLE 外 AS SELECT 組, CASE 組 WHEN 0 THEN '承認したときの指紋が今の中身と違い、聞き直しの答えも、今は決めないの答えもない承認(つながり、上流なし、下流なし)が ' WHEN 1 THEN '答えを待つ候補が ' ELSE '上流か下流のつながりがなく、上流なしか下流なしの答えも、今は決めないの答えもない記載が ' END
    || count(*) || ' 件ある(' || group_concat(字, '、' ORDER BY i) FILTER (WHERE 順 <= 3) || CASE WHEN count(*) > 3 THEN '、ほか ' || (count(*) - 3) || ' 件' ELSE '' END || ')' AS 文
  FROM (SELECT *, row_number() OVER (PARTITION BY 組 ORDER BY i) AS 順 FROM 残り) GROUP BY 組;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '台帳', '人の答えがまだない項目がある(' || group_concat(文, '。' ORDER BY 組) || ')', '承認の候補を集めて聞く step(step 6-1 から)に戻り、答えをもらってから、もう一度実行する', 1 FROM 外 HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '外れ', json_group_array(文 ORDER BY 組) FROM 外;
