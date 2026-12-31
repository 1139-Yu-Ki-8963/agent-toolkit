-- 1 回のログインができたかを決める。test-env.mjs の loginOnce が judgeSync で読む
-- 入力: 応答 = {形: 'JSON' か 'フォーム', 状態: [受けた応答の状態の数。JSON は 1 つ、フォームは転送を追った順], 転送が残る: 最後の応答が転送か, パスワードの欄: 最後の画面にログインのフォームがあるか} か {形: '応答なし'(要求が例外)か '利用者なし'}
-- 出す物: できた。終了(login の終了コード)。状態と送った形(形が「応答なし」「利用者なし」のときに login が出す字。ほかは null)
-- JSON は 2xx でできた。フォームは、どの応答も 400 より小さく、転送が残らず(残るときは最後の画面に着いていない)、ログインのフォームに戻っていないときにできた
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('応答');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 判定(できた, 返事がない) AS SELECT CASE f.中身 ->> '$."形"'
    WHEN '応答なし' THEN 0
    WHEN '利用者なし' THEN 0
    WHEN 'JSON' THEN (f.中身 ->> '$."状態"[0]') >= 200 AND (f.中身 ->> '$."状態"[0]') < 300
    ELSE NOT EXISTS (SELECT 1 FROM json_each(f.中身, '$."状態"') WHERE value >= 400) AND NOT (f.中身 ->> '$."転送が残る"') AND NOT (f.中身 ->> '$."パスワードの欄"') END,
    (f.中身 ->> '$."形"') IN ('応答なし', '利用者なし') FROM ファイル f WHERE f.名前 = '応答';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT 'できた', iif(できた, 'true', 'false') FROM 判定
  UNION ALL SELECT '終了', iif(できた, '0', '1') FROM 判定
  UNION ALL SELECT '状態', iif(返事がない, json_quote('応答なし'), 'null') FROM 判定
  UNION ALL SELECT '送った形', iif(返事がない, json_quote('JSON'), 'null') FROM 判定;
