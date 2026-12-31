-- measure-screen.js が、測るテストと調べるテストの失敗から、失敗の 1 行目と、合わせずに中止する失敗かを決める決まり
-- 入力: 結果([{ out(標準出力), err(標準エラー), code(終了コード) }])
-- 出す物: 行(Playwright の list の報告の「Error: 」の行の文。ないときは、標準エラー、標準出力の順で、最初の空でない行。どれもないときは「終了コード <数>」)、止める(アプリごとの作りの違いでは起きない失敗(残った行、権限)のとき 1)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 1 WHERE 0;
CREATE VIEW 材(o, e, c) AS SELECT 中身 ->> '$[0].out', 中身 ->> '$[0].err', 中身 ->> '$[0].code' FROM ファイル WHERE 名前 = '結果';
CREATE VIEW 行(行) AS SELECT COALESCE(
  (SELECT 刈る(substr(刈る(l.value), 8)) FROM json_each(分ける(o || char(10) || e, '\n')) l WHERE regexp('^\s*Error: ', l.value) ORDER BY l.key LIMIT 1),
  (SELECT 刈る(l.value) FROM json_each(分ける(e, '\n')) l WHERE 刈る(l.value) <> '' ORDER BY l.key LIMIT 1),
  (SELECT 刈る(l.value) FROM json_each(分ける(o, '\n')) l WHERE 刈る(l.value) <> '' ORDER BY l.key LIMIT 1),
  '終了コード ' || c) FROM 材;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', json_quote(行) FROM 行
  UNION ALL SELECT '止める', regexp('頭が WC の行が|入れる前とあとで件数が違う', 行) OR regexp('EPERM|Operation not permitted|EACCES', o || char(10) || e) FROM 行, 材;
