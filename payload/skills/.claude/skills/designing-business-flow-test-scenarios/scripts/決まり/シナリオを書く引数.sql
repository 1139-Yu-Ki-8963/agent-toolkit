-- write-scenarios-json.js の引数の形の確かめ。入力 引数 は {数: 位置の引数の数, 工程: 2 つ目の位置の引数, 前: --prev の値, 部分: --parts-dir の値}(渡されていない値は null)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('引数');
CREATE TABLE 引 AS SELECT 中身 ->> '$."数"' AS 数, 中身 ->> '$."工程"' AS 工程, 中身 ->> '$."前"' AS 前, 中身 ->> '$."部分"' AS 部分 FROM ファイル WHERE 名前 = '引数';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が、node write-scenarios-json.js <出力の JSON のパス> <結合か総合> <部分の JSON のパス>... [--prev <前の回の JSON のパス>] の形でない', '引数をこの形にそろえて、もう一度実行する', 2
    FROM 引 WHERE 数 < 3 OR coalesce(工程, '') NOT IN ('結合', '総合') OR 前 = '' OR 部分 = '';
