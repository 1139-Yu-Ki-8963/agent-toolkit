-- e2e の出力が、OS がブラウザの起動かポートの待ち受けを拒んだことを示すかを決める。measure-screens.mjs の measureScreen が judgeSync で動かす。入力: 出力 {行: [e2e の出力の行。NUL は空白にしてある]}
-- アプリの誤りと分けて、承認を受けてサンドボックスの外で実行するために使う。出す物の 番号 は、拒みの語を持つ最初の行の番号で、なければ null
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力 AS SELECT '出力' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '番号', json_quote((SELECT min(e.key) FROM ファイル f, json_each(f.中身, '$.行') e
  WHERE f.名前 = '出力' AND regexp('Operation not permitted|Permission denied|\bEPERM\b|\bEACCES\b', e.value)));
