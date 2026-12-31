-- 先に: adjust-common.sql
-- 先に: adjust-check-notes.sql
-- 調べて合わせるサブエージェントの返り値 adjust-reply.txt の形を確かめ、記録の外れ(決まり/adjust-check-notes.sql のビュー「欄」)と、同じ失敗が続いた回数から、次に進む道と、続け方を聞くときの判断の材料を JSON で出す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/adjust-check-reply.sql tmp:=<一時フォルダ> [called:=<測る前に呼んだ step>]
-- 書く: <一時フォルダ>/adjust-rounds.json(呼んだ回の結果、記録の外れ、次の指示文で伝えること)
-- 終了: 0 は次に進む道を 1 行の JSON で出した。2 は中止(返り値の形、記録の 2 回続いた外れ、読めないファイル、引数の誤り)
DROP VIEW 問題; DROP VIEW 出す物;
INSERT INTO 読むもの VALUES (2, 'adjust-rounds.json', 0);
-- 測る前の段と、合格のあとに進む道。SKILL.md の step の番号を振り直したときは、ここも同じ番号に直す
CREATE TABLE 段(step TEXT, 道 TEXT);
INSERT INTO 段 VALUES ('3-2', '点検の道を決め直す'), ('4-2', '点検のテストを書き直す'), ('4-4', '点検のテストを書き直す'), ('4-9', '点検のテストを書き直す');
-- 「step 」を付けて渡されても、番号だけで比べる
CREATE VIEW 呼んだ(step) AS SELECT NULLIF(CASE WHEN 値 GLOB 'step*' THEN ltrim(substr(値, 5)) ELSE 値 END, '') FROM (SELECT (SELECT 値 FROM 値 WHERE 名前 = 'called') AS 値);
CREATE VIEW 返り値(t) AS SELECT 全文(rtrim(d, '/') || '/adjust-reply.txt') FROM 一時;
CREATE TABLE 文 AS SELECT j.key AS i, 刈る(j.value) AS l FROM 返り値, json_each(分ける(t, '\n')) j WHERE t IS NOT NULL AND 刈る(j.value) <> '';
CREATE TABLE 頭(名 TEXT, 測る前 INTEGER, 語 TEXT);
INSERT INTO 頭 VALUES ('変えた', 0, '変えた差し込み口:'), ('変えた', 1, '書き直した記入:'), ('調べた', 0, '調べたこと:'), ('調べた', 1, '調べたこと:'), ('最後', 0, '測るテストの失敗の 1 行目:'), ('最後', 1, '止まった理由:');
CREATE VIEW 値の行(名, v) AS SELECT 名, 刈る(substr(l, length(語) + 1)) FROM 頭, 呼んだ, 文 WHERE 測る前 = (step IS NOT NULL) AND substr(l, 1, length(語)) = 語 AND i = (SELECT MIN(i) FROM 文 WHERE substr(l, 1, length(語)) = 語);
CREATE VIEW 結果(最初, r, 最後) AS SELECT f, CASE f WHEN '結果: 合格' THEN '合格' WHEN '結果: 不合格' THEN '不合格' END, (SELECT v FROM 値の行 WHERE 名 = '最後') FROM (SELECT (SELECT l FROM 文 ORDER BY i LIMIT 1) AS f);
CREATE VIEW 状態(s) AS SELECT COALESCE((SELECT j FROM 本 WHERE 名 = 'adjust-rounds.json'), json_object('rounds', json_array(), 'notesMissed', json('false'), 'pendingTell', NULL));
CREATE TABLE 外れ AS SELECT '外れ: ' || 道 || ': ' || 理由 AS 行 FROM 欄 ORDER BY 順, i, 次;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '返り値', 理由, 次, 2 FROM (
  SELECT 1 AS 順, '決まり/adjust-check-reply.sql の呼び出しの形が違う' AS 理由, 'SKILL.md の step のコマンドの形で実行し直す。' AS 次 WHERE NOT EXISTS (SELECT 1 FROM 一時) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り' OR (名前 NOT GLOB '*[^-A-Za-z0-9_]*' AND 名前 NOT IN ('tmp', 'called')))
  UNION ALL SELECT 2, '測る前に呼んだ step が ' || (SELECT group_concat(step, '、') FROM 段) || ' のどれでもない(' || step || ')', '標準エラーの理由を確かめてから、もう一度実行する。' FROM 呼んだ WHERE step NOT IN (SELECT step FROM 段)
  UNION ALL SELECT 3, rtrim(d, '/') || '/adjust-reply.txt を読めない', '調べて合わせた返り値を一時フォルダの adjust-reply.txt に書いてから、もう一度実行する。' FROM 返り値, 一時 WHERE t IS NULL
  UNION ALL SELECT 4, '調べて合わせるサブエージェントの返り値が決めた形と違う(' || COALESCE(最初, '空') || ')', 'サブエージェントを起動するツールが最終の報告を返すかを確かめてから、もう一度実行する。' FROM 結果 WHERE r IS NULL OR NOT EXISTS (SELECT 1 FROM 値の行 WHERE 名 = '変えた') OR NOT EXISTS (SELECT 1 FROM 値の行 WHERE 名 = '調べた') OR (r = '不合格' AND COALESCE(最後, '') = '')
  UNION ALL SELECT 5, '調べて合わせた記録を確かめられない(' || 理由 || ')', '標準エラーの理由を確かめてから、もう一度実行する。' FROM 読めない
  -- 記録が 2 回続けて外れたときは、同じ指示文で直らないので止める
  UNION ALL SELECT 6, '調べて合わせた記録が 2 回続けて確かめに外れた(' || (SELECT 行 FROM 外れ LIMIT 1) || ')', '外れの行が挙げた欄を確かめてから、もう一度実行する。' FROM 状態 WHERE EXISTS (SELECT 1 FROM 外れ) AND s ->> '$.notesMissed'
) ORDER BY 順;
-- 判断の材料。試したことは書き直した記入と差し込み口、分かったことは調べた結果と書き直した理由
CREATE VIEW 材料(試した, 分かった) AS SELECT
  COALESCE((SELECT group_concat(x, '、' ORDER BY k, i) FROM (SELECT 0 AS k, i, (f ->> '$.file') || ' の ' || (f ->> '$.path') || ': ' || (f ->> '$.what') AS x FROM 埋 UNION ALL SELECT 1, i, (h ->> '$.name') || ': ' || (h ->> '$.what') FROM 差)), 'なし'),
  COALESCE((SELECT group_concat(x, '、' ORDER BY k, i) FROM (SELECT 0 AS k, i, c ->> '$.found' AS x FROM 確 UNION ALL SELECT 1, i, f ->> '$.why' FROM 埋)), 'なし');
CREATE VIEW 道筋(j) AS SELECT CASE
  WHEN EXISTS (SELECT 1 FROM 外れ) THEN json_object('result', '記録の外れ')
  WHEN r = '合格' THEN json_object('result', COALESCE((SELECT 道 FROM 段 WHERE 段.step = 呼んだ.step), '合格'), 'count', k)
  ELSE json_object('result', iif(k >= 3, '続け方を聞く', 'やり直す'), 'count', k, 'happening', 最後, iif(step IS NULL, 'failure', 'stopped'), 最後, 'tried', 試した, 'found', 分かった) END
  FROM 結果, 呼んだ, 尾, 材料;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', rtrim(d, '/') || '/adjust-rounds.json', 'json', json(json_set(
    CASE WHEN EXISTS (SELECT 1 FROM 外れ) THEN json_set(s, '$.notesMissed', json('true'), '$.pendingTell', '記録の外れ: ' || (SELECT group_concat(行, '、') FROM 外れ)) ELSE json_set(s, '$.notesMissed', json('false')) END,
    '$.rounds[#]', json_object('called', step, 'result', iif(EXISTS (SELECT 1 FROM 外れ), '記録の外れ', r)))))) FROM 一時, 状態, 呼んだ, 結果
  UNION ALL SELECT '書けない', json_object('理由', '調べて合わせた返り値を確かめられない({先} を書けない)', '次', '標準エラーの理由を確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_array(j) FROM 道筋;
