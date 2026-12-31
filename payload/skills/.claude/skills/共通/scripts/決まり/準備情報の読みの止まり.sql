-- 目的: 手順の進め方が「準備情報の中身」の JSON を読むときに止めるかと、止める文を決める。step の値かファイルを読めないときの文と終了コードも決める。e2e-setup-common.mjs の baseCtx と runFlow が流し、checkPrep はスキルの next.mjs も呼ぶ
-- 入力: 材料(中身 = { 段, step, 道 })。段 が 読む のときの 道 は読めなかったファイル(読めないか、JSON でないか、null)。段 が shape か node か dbKind のときは、有(値か行があるか)を足し、道 は書く先のファイル。dbKind は、どの呼ぶ側でも step 5-8 を渡す。段 が 想定外 のときは、誤り(誤りの文の 1 行目)を足し、道 は一時フォルダ
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 材 AS SELECT 中身 ->> '$."段"' AS 段, 中身 ->> '$."step"' AS step, 中身 ->> '$."道"' AS 道, 中身 ->> '$."有"' AS 有, 中身 ->> '$."誤り"' AS 誤り FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', '読めないファイル: ' || 道 || '。渡し方: step ' || step || ' で JSON の形で書き直してから、もう一度実行する。', '', 2 FROM 材 WHERE 段 = '読む'
  UNION ALL SELECT '', '足りない値: 「準備情報の中身」の 環境.shape.shape。渡し方: step ' || step || ' で ' || 道 || ' に書いてから、もう一度実行する。', '', 2 FROM 材 WHERE 段 = 'shape' AND 有 IS NOT 1
  UNION ALL SELECT '', '足りない値: 「準備情報の中身」の 環境.facts の行「使う node のパスと版」。渡し方: step ' || step || ' で ' || 道 || ' に書いてから、もう一度実行する。', '', 2 FROM 材 WHERE 段 = 'node' AND 有 IS NOT 1
  UNION ALL SELECT '', '足りない値: 「準備情報の中身」の データ.db.kind。渡し方: step ' || step || ' で ' || 道 || ' に書いてから、もう一度実行する。', '', 2 FROM 材 WHERE 段 = 'dbKind' AND 有 IS NOT 1
  UNION ALL SELECT '', '理由: step ' || step || ' の値かファイルを読めない(' || 誤り || ')。', 'ユーザーが次にすること: ' || 道 || ' の、step ' || step || ' が読む JSON のファイルを確かめてから、もう一度実行する。', 1 FROM 材 WHERE 段 = '想定外';
