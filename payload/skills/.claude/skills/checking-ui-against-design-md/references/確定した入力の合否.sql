-- 目的: scripts/resolve-inputs.mjs が流す決まり。前の回の一覧の形と、確定した入力の形の外れで止まる条件と文を決める
-- 引数: 事=<{問い, …} の JSON>。問いごとの欄は次のとおり
--   前の回の一覧: 型(runs[0].properties の値の型。typeof の字)、空(その値がないか、偽の値か)、画面の型、照合した画面のファイルの型(欄の値の型。配列は array)
--   確定した入力: 外れの数(形のファイルに合わない点の数)、並び(その点を 1 行に並べた文)
-- 2 つ以上の step が使う理由: 引数の違い
-- 出す物: 問題の行(止まるときだけ 1 行)。出す物の 使う は、前の回の一覧の 2 つの欄を使うか(配列でない欄は、止めずに空の配列にする)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('事');
CREATE TABLE 事 AS SELECT 中身 AS j, 中身 ->> '$.問い' AS 問い FROM ファイル WHERE 名前 = '事';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', '前の回の一覧の JSON が SARIF の形(runs[0].properties)でない', 'step 8-1 で書いた指摘の一覧.json か 調べ直しの結果.json かを確かめてから、もう一度依頼する。', 1
    FROM 事 WHERE 問い = '前の回の一覧' AND (j ->> '$.空' OR j ->> '$.型' <> 'object')
  UNION ALL SELECT '', '確定した入力が、形のファイル 確定した入力.schema.json に合わない(' || (j ->> '$.並び') || ')', '依頼の文の空の値と、前の回の一覧の JSON の中身を確かめてから、もう一度依頼する。', 1
    FROM 事 WHERE 問い = '確定した入力' AND j ->> '$.外れの数' > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '使う', json_object('画面', json(iif(j ->> '$.画面の型' = 'array', 'true', 'false')), '照合した画面のファイル', json(iif(j ->> '$.照合した画面のファイルの型' = 'array', 'true', 'false'))) FROM 事;
