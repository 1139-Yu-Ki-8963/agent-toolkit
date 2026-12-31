-- 決めた結果や下書きの JSON を読めないときの、止まる理由と次にすることを決める。test-env.mjs と decide-e2e-install.mjs が judgeSync で読む
-- 入力: 誤り = {段: 'measure-login'、'long-rows'、'users'、'decide' のどれか, ファイル: 読んだパス, 文: 読み取りの誤りの文}
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('誤り');
CREATE TABLE e AS SELECT 中身 ->> '$."段"' AS 段, 中身 ->> '$."ファイル"' AS f, 中身 ->> '$."文"' AS 文 FROM ファイル WHERE 名前 = '誤り';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', CASE 段
      WHEN 'measure-login' THEN '準備情報の下書きか、ログインの手段を読めない(' || 文 || ')。'
      WHEN 'long-rows' THEN '準備情報の下書きを読めない(' || 文 || ')。'
      WHEN 'users' THEN f || ' を読めない(' || 文 || ')。'
      ELSE f || ' を読めないか、JSON でない(' || 文 || ')。' END,
    CASE 段
      WHEN 'measure-login' THEN '2 つの JSON のパスと書き方を確かめてから、もう一度依頼する。'
      WHEN 'long-rows' THEN 'JSON のパスと書き方を確かめてから、もう一度依頼する。'
      WHEN 'users' THEN f || ' を書いた step から、もう一度実行する。'
      ELSE 'リファレンス「決めた結果の JSON の形」の章「依存と e2e の入れ方の JSON の形」の形で書き直してから、もう一度実行する。' END, 2 FROM e WHERE 段 IS NOT 'package';
-- 段 package: e2e のフォルダの package.json を読めないときは、止めずに、依存がない {} とする
CREATE VIEW 出す物(名前, 中身) AS SELECT 'pkg', '{}' FROM e WHERE 段 = 'package';
