-- HTML にする入力の JSON を読めないときの止まる文と終了コード。HTMLを作る.mjs が流す。材料は {道, 誤り(読み手の誤りの符号か文), 読めないとき(定義の次にすること), 中止の終了(定義の 終了 の 中止)}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身)
AS SELECT '理由', json_quote((中身 ->> '$."道"') || ' を読めない(' || (中身 ->> '$."誤り"') || ')') FROM ファイル WHERE 名前 = '材料'
UNION ALL SELECT '次', json_quote(COALESCE(中身 ->> '$."読めないとき"', 'JSON のパスと中身の書き方を確かめてから、もう一度実行する')) FROM ファイル WHERE 名前 = '材料'
UNION ALL SELECT '終了', json_quote(COALESCE(中身 ->> '$."中止の終了"', 1)) FROM ファイル WHERE 名前 = '材料';
