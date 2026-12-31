-- 目的: 決まり/e2eを動かす.json の行 select-findings と find-selection の、パス、承認の返事の小さい計算。渡された物の分だけ、表「出力」に出す
-- 引数(表「値」): arg(指摘の一覧のフォルダの引数)、folder(読めるかを見るフォルダ)、list(直す対象の一覧のパス)、out(選んだ指摘の JSON のパス)、hash(一覧の版を作るファイルのパス)、reply(返事のファイルのパス)
-- 出力: folder。isdir と names。name、dir、dirAt。outDir。version と hashed(版と、読めないときの誤りの文と場所)。sel(返事が欄「承認」を持つ object のときは中身、ほかは null)
-- 2 つ以上の step が使う理由: 引数の違い
CREATE VIEW v(名, p) AS SELECT 名前, 中身 ->> '$' FROM 値;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'folder', json_quote(解く(p)) FROM v WHERE 名 = 'arg';
INSERT INTO 出力 SELECT 'isdir', フォルダか(p) FROM v WHERE 名 = 'folder';
INSERT INTO 出力 SELECT 'names', 一覧(p, 0) FROM v WHERE 名 = 'folder';
CREATE TABLE 版 AS SELECT ハッシュ(p, 1) AS j FROM v WHERE 名 = 'hash';
INSERT INTO 出力 SELECT 'hashed', j FROM 版;
INSERT INTO 出力 SELECT 'version', json_quote(j ->> '$."値"') FROM 版;
INSERT INTO 出力 SELECT 'name', json_quote(名前(p)) FROM v WHERE 名 = 'list';
INSERT INTO 出力 SELECT 'dir', json_quote(親(p)) FROM v WHERE 名 = 'list';
INSERT INTO 出力 SELECT 'dirAt', json_quote(解く(親(p))) FROM v WHERE 名 = 'list';
INSERT INTO 出力 SELECT 'outDir', json_quote(親(p)) FROM v WHERE 名 = 'out';
-- 返事の字は SQL の JSON の関数に通さない(NUL で字が切れず、深い入れ子も同じに読むため、読み解く と 指す で見る)
CREATE TABLE 返事 AS SELECT CASE WHEN JSONの誤り(p) IS NULL THEN 読み解く(全文(p)) END AS t FROM v WHERE 名 = 'reply';
INSERT INTO 出力 SELECT 'sel', CASE WHEN substr(t, 1, 1) = '{' AND 指す(t, '/承認') IS NOT NULL THEN t END FROM 返事;
