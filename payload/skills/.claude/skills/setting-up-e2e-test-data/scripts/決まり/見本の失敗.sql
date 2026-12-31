-- 目的: make-sample.mjs が流した build-preparation-info.mjs が失敗したかと、止まる文を決める
-- 入力: 実行=<{ 終了コード: 文(シグナルで終わったときは null の字), 出力: 標準出力と標準エラーをつないで前後の空白を除いた文 }>
-- 終了コード: 0 は成功した。2 は終了コードが 0 でない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('実行');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '実行', 'build-preparation-info.mjs が終了コード ' || (中身 ->> '$."終了コード"') || ' で終わった(' || (中身 ->> '$."出力"') || ')。章「前提ツール」の eta と minisearch が入っているかを確かめてください。', '', 2
    FROM ファイル WHERE 名前 = '実行' AND 中身 ->> '$."終了コード"' <> '0';
