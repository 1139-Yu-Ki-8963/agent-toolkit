-- step 8-7: 終わり方と突き合わせた結果の件数から、次に行うことを決める。使い方は ../共通/scripts/shared/順に動かす.mjs の step 8-7
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 読む(順 INTEGER, 名 TEXT, 書く元 TEXT);
INSERT INTO 読む VALUES (1, '入力', 'step 2-4 の resolve-inputs.mjs'), (2, '結果', 'step 7-1 の compare-findings.mjs');
CREATE VIEW 外れ AS SELECT 順, (SELECT 値 FROM 値 WHERE 名前 = 名 || 'のパス') AS 路, (SELECT 値 FROM 値 WHERE 名前 = 名 || 'の誤り') AS 誤り,
  (SELECT group_concat(e.value, ' / ') FROM ファイル f, json_each(f.中身) e WHERE f.名前 = 名 || 'の外れ') AS 点, 書く元 FROM 読む;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, '引数' AS 場所, '次に行うこと.sql に、確定した入力.json と突き合わせた結果.json が渡されていない' AS 理由, '../共通/scripts/shared/順に動かす.mjs の step 8-7 の形で、もう一度実行する。' AS 直し方, 2 AS 終了 WHERE (SELECT count(*) FROM 値 WHERE 名前 IN ('入力のパス', '結果のパス')) <> 2
  UNION ALL SELECT 順, 路, 路 || ' を JSON として読めない(' || 誤り || ')', 書く元 || ' で書き直してから、もう一度実行する。', 2 FROM 外れ WHERE 誤り IS NOT NULL
  UNION ALL SELECT 順, 路, 路 || ' が形のファイルに合わない(' || 点 || ')', 書く元 || ' で書き直してから、もう一度実行する。', 1 FROM 外れ WHERE 誤り IS NULL AND 点 IS NOT NULL
) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(json_object(
    '次に行うこと', CASE WHEN i.中身 ->> '終わり方' = '修正まで' AND r.中身 ->> '$.件数.remaining_count' >= 1 THEN '指摘を直す'
      WHEN i.中身 ->> '終わり方' = '直した行の直しまで' AND json_array_length(r.中身, '$.件数.new_on_fixed_lines') >= 1 THEN '直した行を直す' ELSE '終える' END,
    '直した行の番号', json(r.中身 -> '$.件数.new_on_fixed_lines')) || '')
  FROM ファイル i, ファイル r WHERE i.名前 = '入力' AND r.名前 = '結果';
