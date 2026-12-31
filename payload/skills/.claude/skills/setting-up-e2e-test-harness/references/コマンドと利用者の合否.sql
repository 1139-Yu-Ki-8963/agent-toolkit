-- コマンドが成功したか、利用者の ID があるか、利用者が出力にあるか、DB の操作のファイルを書けたかを決める。test-env.mjs の openTrialDb、measure-login、find-users が judgeSync で読む
-- 入力: 事実 = {段: '終了', 終了コード} か {段: 'ID', 状態: 「なし」「空」「あり」} か {段: '出力', 当たった: 出力に ID があるか} か {段: '書き出し', 終了コード, 一行目: 標準エラーの 1 行目}。ID の字は渡さない
-- 出す物「合う」: 終了コードが 0(起動できないときや止められたときの null は合わない)か、ID に値があるか、出力に当たった
-- 出す物「文」: 段「書き出し」で合わないときの誤りの文。ほかは null
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '合う', (SELECT json(iif(CASE f.中身 ->> '$."段"'
    WHEN '終了' THEN coalesce((f.中身 ->> '$."終了コード"') = 0, 0)
    WHEN 'ID' THEN f.中身 ->> '$."状態"' = 'あり'
    WHEN '出力' THEN f.中身 ->> '$."当たった"'
    WHEN '書き出し' THEN coalesce((f.中身 ->> '$."終了コード"') = 0, 0) END, 'true', 'false')) FROM ファイル f WHERE f.名前 = '事実')
  UNION ALL SELECT '文', (SELECT json_quote(iif(f.中身 ->> '$."段"' = '書き出し' AND (f.中身 ->> '$."終了コード"') IS NOT 0,
    'DB の操作のファイルを書けない(' || (f.中身 ->> '$."一行目"') || ')', NULL)) FROM ファイル f WHERE f.名前 = '事実');
