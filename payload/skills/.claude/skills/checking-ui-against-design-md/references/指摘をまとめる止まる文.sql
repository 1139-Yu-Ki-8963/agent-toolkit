-- 目的: scripts/merge-findings.js が流す決まり。指摘をまとめるのを止める条件と文を決める
-- 引数: 事=<{問い, …} の JSON>。問いごとの欄は次のとおり
--   返り値を読めない: file(返り値のファイルの道)、符号(読む誤りの code。ないときは欄がない)、文(読む誤りの message)
--   返り値の形: file、外れの数(形のファイルに合わない点の数)、並び(その点を 1 行に並べた文)
--   崩れ: 理由(references/指摘の関係.sql が出した理由。ないときは欄がない)
--   同じ直し: 組(references/同じ直し.sql が出した「<番号> と <番号>」の配列)
-- 出す物: 問題の行(止まるときだけ 1 行)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('事');
CREATE TABLE 事 AS SELECT 中身 AS j, 中身 ->> '$.問い' AS 問い FROM ファイル WHERE 名前 = '事';
CREATE VIEW 書き直し(文) AS SELECT 'そのファイルを書いたレビュアーを起動し直し、step 6-4 の確かめに合格してから、もう一度実行する。';
CREATE VIEW 知らせ先(文) AS SELECT 'scripts/merge-findings.js の誤りなので、理由の行と、レビュアーの返り値のファイルを添えて、スキルを直す人に知らせる。';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', '返り値のファイル ' || (j ->> '$.file') || ' を JSON として読めない(' || ifnull(j ->> '$.符号', substr(j ->> '$.文', 1, instr((j ->> '$.文') || char(10), char(10)) - 1)) || ')', 書き直し.文, 2
    FROM 事, 書き直し WHERE 問い = '返り値を読めない'
  UNION ALL SELECT '', '返り値のファイル ' || (j ->> '$.file') || ' が決めた形と違う(' || (j ->> '$.並び') || ')', 書き直し.文, 2
    FROM 事, 書き直し WHERE 問い = '返り値の形' AND j ->> '$.外れの数' > 0
  UNION ALL SELECT '', 'まとめた ' || (j ->> '$.理由'), 知らせ先.文, 2 FROM 事, 知らせ先 WHERE 問い = '崩れ' AND j ->> '$.理由' IS NOT NULL
  UNION ALL SELECT '', '同じ直しの指摘が 2 件ある(番号 ' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(j, '$.組')) || ')', 知らせ先.文, 2 FROM 事, 知らせ先 WHERE 問い = '同じ直し' AND json_array_length(j, '$.組') > 0;
