-- places-to-headings.mjs を直接実行したとき、シナリオの JSON の欄「確定した置き場」が読めたかを決める
-- 入力(中身): 読み={道: シナリオの JSON のパス, 型: 欄の値の型。並びは array。JSON を読めないときと欄が無いときは array でない型}
CREATE TABLE 要る入力 AS SELECT '読み' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 中身 ->> '$.道', (中身 ->> '$.道') || ' から欄「確定した置き場」を読めない', 'シナリオを作り直してから、もう一度実行する', 2
    FROM ファイル WHERE 名前 = '読み' AND 中身 ->> '$.型' IS NOT 'array';
