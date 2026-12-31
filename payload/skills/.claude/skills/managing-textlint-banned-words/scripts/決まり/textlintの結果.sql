-- 検査せずに通すかと、textlint の終了コードから決める hook の終了コードと、指摘の前に添える文。textlint-hook.js の run が使う
-- 入力: 結果=<{ 段: 前, 読めた: 標準入力を JSON として読めたか, 有: 対象のファイルがあるか } か { 段: 後, 終了: textlint の終了コード。シグナルなどで終了コードがないときは null }>
-- 出す物の 答え: 段 前 は { 終了: 0 は検査せずに通す、null は検査へ進む }。段 後 は { 終了: 0 は合格、2 は指摘か失敗, 失敗の文: null か [設定の道の前の文, 後の文] }
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('結果');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- textlint は、指摘があるときに 1、設定を読めないなどの失敗のときにほかの値で終わる
CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', CASE 中身 ->> '$."段"'
  -- 標準入力が JSON でないときと、対象のファイルがないときは、通す
  WHEN '前' THEN json_object('終了', iif(中身 ->> '$."読めた"' AND 中身 ->> '$."有"', NULL, 0))
  ELSE json_object(
    '終了', iif(中身 ->> '$."終了"' IS 0, 0, 2),
    '失敗の文', CASE WHEN 中身 ->> '$."終了"' IS 0 OR 中身 ->> '$."終了"' IS 1 THEN NULL
      ELSE json_array('textlint が検査できない。', ' と、同じフォルダの ai-words-dict.json の形を確かめる。' || char(10)) END)
  END
  FROM ファイル WHERE 名前 = '結果';
