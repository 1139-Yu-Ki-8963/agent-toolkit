-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ DB の接続の形.sql
-- 準備情報の データ.db で、テスト用の DB に接続できる形かを決める。test-env.mjs の openTrialDb が judgeSync で読む
-- 入力: 接続 = {種類: db.kind の JSON の字, クライアント: 操作に渡す接続の欄がある種類か, 型: command を JSON として読んだ配列の要素の型(配列でないときは null), ファイル: sqlite の DB のファイルがあるか}
-- 出す物「結果」: project(接続しない)、配列、種類、ファイル、接続 のどれか
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('接続');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', (SELECT json_quote(CASE
    WHEN f.中身 ->> '$."種類"' = '"project"' THEN 'project'
    WHEN f.中身 ->> '$."種類"' = '"sqlite"' THEN iif(f.中身 ->> '$."ファイル"', '接続', 'ファイル')
    WHEN NOT (f.中身 ->> '$."クライアント"') THEN '種類'
    WHEN ifnull(json_array_length(f.中身, '$."型"'), 0) = 0 OR EXISTS (SELECT 1 FROM json_each(f.中身, '$."型"') WHERE value <> 'string') THEN '配列'
    ELSE '接続' END) FROM ファイル f WHERE f.名前 = '接続');
-- ■ node の版の範囲.sql
-- node の版が、engines の範囲に合うかを決める。test-env.mjs の satisfies が judgeSync で読む
-- 入力: 版 = {版: [版の 3 つの数], 範囲: [「||」で区切った範囲の 1 つずつ。JSON の字]}
-- 範囲は「^<版>」と「>=<版>」だけを受ける。前から順に見て、形が違うものか、合うものが先に来たほうで決まる
-- 出す物「結果」: {番: 決めた範囲の番号(0 始まり), 形: その範囲の形が合うか}。どれにも合わないときは null
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('版');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 範 AS SELECT c.key AS i, regexp('^"(\^|>=)\d+\.\d+\.\d+"$', c.value) AS 形, iif(substr(c.value, 2, 1) = '^', '^', '>=') AS 記号,
    分ける(substr(c.value, iif(substr(c.value, 2, 1) = '^', 3, 4), length(c.value) - iif(substr(c.value, 2, 1) = '^', 3, 4)), '\.') AS 元
  FROM ファイル f, json_each(f.中身, '$."範囲"') c WHERE f.名前 = '版';
CREATE TABLE 数 AS SELECT v.key AS k, v.value AS n FROM ファイル f, json_each(f.中身, '$."版"') v WHERE f.名前 = '版';
-- 版は、前の桁から比べて、最初に差のある桁で大小が決まる。「^」は、先頭の数が同じ版だけに合う
CREATE VIEW 合う AS SELECT i FROM 範 r WHERE 形
  AND coalesce((SELECT coalesce(d >= 0, 0) FROM (SELECT k, n - CAST(json_extract(r.元, '$[' || k || ']') AS REAL) AS d FROM 数) WHERE d IS NOT 0 ORDER BY k LIMIT 1), 1)
  AND (記号 = '>=' OR coalesce((SELECT n FROM 数 WHERE k = 0) = CAST(json_extract(r.元, '$[0]') AS REAL), 0));
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', (SELECT json_object('番', i, '形', 形) FROM 範 WHERE NOT 形 OR i IN (SELECT i FROM 合う) ORDER BY i LIMIT 1);
-- ■ コマンドと利用者の合否.sql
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
-- ■ ログインの成否.sql
-- 1 回のログインができたかを決める。test-env.mjs の loginOnce が judgeSync で読む
-- 入力: 応答 = {形: 'JSON' か 'フォーム', 状態: [受けた応答の状態の数。JSON は 1 つ、フォームは転送を追った順], 転送が残る: 最後の応答が転送か, パスワードの欄: 最後の画面にログインのフォームがあるか} か {形: '応答なし'(要求が例外)か '利用者なし'}
-- 出す物: できた。終了(login の終了コード)。状態と送った形(形が「応答なし」「利用者なし」のときに login が出す字。ほかは null)
-- JSON は 2xx でできた。フォームは、どの応答も 400 より小さく、転送が残らず(残るときは最後の画面に着いていない)、ログインのフォームに戻っていないときにできた
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('応答');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 判定(できた, 返事がない) AS SELECT CASE f.中身 ->> '$."形"'
    WHEN '応答なし' THEN 0
    WHEN '利用者なし' THEN 0
    WHEN 'JSON' THEN (f.中身 ->> '$."状態"[0]') >= 200 AND (f.中身 ->> '$."状態"[0]') < 300
    ELSE NOT EXISTS (SELECT 1 FROM json_each(f.中身, '$."状態"') WHERE value >= 400) AND NOT (f.中身 ->> '$."転送が残る"') AND NOT (f.中身 ->> '$."パスワードの欄"') END,
    (f.中身 ->> '$."形"') IN ('応答なし', '利用者なし') FROM ファイル f WHERE f.名前 = '応答';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT 'できた', iif(できた, 'true', 'false') FROM 判定
  UNION ALL SELECT '終了', iif(できた, '0', '1') FROM 判定
  UNION ALL SELECT '状態', iif(返事がない, json_quote('応答なし'), 'null') FROM 判定
  UNION ALL SELECT '送った形', iif(返事がない, json_quote('JSON'), 'null') FROM 判定;
-- ■ 件数の出力.sql
-- 件数を数えるコマンドの結果を、件数として受け取るかを決める。test-env.mjs の counter が judgeSync で読む
-- 入力: 結果 = {終了コード, 出力: 前後の空白を除いた標準出力の JSON の字。終了コードが 0 でないときは null}
-- 見出しや単位の付いた出力を、件数と読み違えないように、終了コード 0 で、数だけの出力に限る
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('結果');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '受け取る', (SELECT coalesce(f.中身 ->> '$."終了コード"' = 0 AND regexp('^"\d+"$', f.中身 ->> '$."出力"'), 0) FROM ファイル f WHERE f.名前 = '結果');
-- ■ 件数を数えるコマンドの有無.sql
-- DB が project のときに、件数を数えるコマンドがあるかを決める。test-env.mjs の counter が judgeSync で読む
-- 入力: 数 = コマンドの数
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('数');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '受け取る', (SELECT json(iif(中身 ->> '$' > 0, 'true', 'false')) FROM ファイル WHERE 名前 = '数');
-- ■ 利用者がいるか.sql
-- secrets/ の利用者がいるかを決める。test-env.mjs の userIn が judgeSync で読む
-- 入力: 利用者 = {ファイル, 値: [ID、ROLE、PASSWORD の順の状態]}。状態は「なし」「空」「あり」で、秘密の値は渡さない
-- users.env の利用者は 3 行に値がそろうとき、ほかのファイルは 1 行でもあるときに、いるとする
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('利用者');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT 'いる', (SELECT iif(f.中身 ->> '$."ファイル"' = 'users.env',
    NOT EXISTS (SELECT 1 FROM json_each(f.中身, '$."値"') WHERE value <> 'あり'),
    EXISTS (SELECT 1 FROM json_each(f.中身, '$."値"') WHERE value <> 'なし')) FROM ファイル f WHERE f.名前 = '利用者');
-- ■ 確かめるだけ.sql
-- 書き出す.mjs の --確かめ で、形の外れだけを調べる(問題は出さない)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 問題(場所 TEXT, 理由 TEXT, 直し方 TEXT, 終了 INTEGER);
-- ■ 読めない入力.sql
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
-- ■ 長い行の受け付け.sql
-- 1 万字の行を試せるかと、受け付けたかを決める。test-env.mjs の long-rows が judgeSync で読む
-- 入力: 事実 = {段, ...}。「段」の値ごとの事実と、出す物「合う」の意味
--   試す前: 形 = 段「形」の合否、DB = 接続できる DB があるか。行を試せる。試せないときは、出す物「理由」と「終了」(long-rows の終了コード)を返す
--   形: 値 = db.checkColumn の値(NUL と片方だけのサロゲートは、同じく「.」に当たる字に替える)。「<表>: <列>」の形
--   列: 列 = 列の名前の JSON の字、ある列 = 表の列の名前の JSON の字の配列(表がないときは空)。列がある
--   追加: 外れた数 = 追加に失敗した行の数。全部の行を受け付けた
--   残り: 前、後 = 試す前と試した行を消したあとの件数。同じ
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 試せない(理由) AS SELECT CASE
    WHEN NOT (f.中身 ->> '$."形"') THEN 'データ.db.checkColumn の値が「<表>: <列>」の形でない'
    WHEN NOT (f.中身 ->> '$."DB"') THEN 'データ.db.kind が project で、接続の形が決まらないので、試していない(step 5-27 の準備の確かめが、同じ 1 万字の行を追加して確かめる)' END
  FROM ファイル f WHERE f.名前 = '事実' AND f.中身 ->> '$."段"' = '試す前';
CREATE VIEW 出す物(名前, 中身) AS SELECT '合う', (SELECT json(iif(CASE f.中身 ->> '$."段"'
    WHEN '試す前' THEN (SELECT 理由 FROM 試せない) IS NULL
    WHEN '形' THEN regexp('^(.+?)\s*[:：]\s*(.+)$', f.中身 ->> '$."値"')
    WHEN '列' THEN (f.中身 ->> '$."列"') IN (SELECT value FROM json_each(f.中身, '$."ある列"'))
    WHEN '追加' THEN (f.中身 ->> '$."外れた数"') = 0
    WHEN '残り' THEN (f.中身 -> '$."前"') IS (f.中身 -> '$."後"') END, 'true', 'false')) FROM ファイル f WHERE f.名前 = '事実')
  UNION ALL SELECT '理由', json_quote((SELECT 理由 FROM 試せない))
  UNION ALL SELECT '終了', iif((SELECT 理由 FROM 試せない) IS NULL, 'null', '5');
