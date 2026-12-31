-- 目的: 依頼から取った画面、e2e/ のフォルダ、ログインの状態のファイル、前の回の結果から検査の入力を決められるかを確かめ、e2e/ の準備情報の稼働中の URL を返す。decide-inputs.mjs が流す
-- 引数: スキルのフォルダ:=<SKILL.md があるフォルダ> 画面:=<依頼の画面の配列の JSON> e2e:=<絶対パスか NULL> ログイン:=<絶対パスか NULL> 前:=<絶対パスか NULL>
-- 終了コード: 2 は、入力が足りないか、URL の形でないか、読めないか、形に合わない
-- 準備情報の読み取りと形の確かめは、次の決まりが行う
-- 後に: 検査の受け渡し.sql
CREATE TABLE 入 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'e2e') AS e2e, (SELECT 値 FROM 値 WHERE 名前 = 'ログイン') AS ログイン, (SELECT 値 FROM 値 WHERE 名前 = '前') AS 前;
CREATE TABLE 画面 AS SELECT key AS i, value AS 字, substr(value, 1, 1) = '/' AS パスか FROM json_each((SELECT 値 FROM 値 WHERE 名前 = '画面'));
CREATE TABLE 渡す件 AS SELECT 0 AS i, '準備情報' AS 名, '準備情報' AS 形, 道(e2e, 'info/準備情報.json') AS 道, 'setting-up-e2e-test-harness で e2e/ の準備を作り直すか、画面の URL を http:// か https:// から始めて渡してから、もう一度依頼する' AS 次 FROM 入 WHERE e2e IS NOT NULL AND EXISTS (SELECT 1 FROM 画面 WHERE パスか);
-- 準備情報には「なし」のような文も入るので、ブラウザが開ける形のときだけ使う
CREATE VIEW 稼働中(url) AS SELECT j ->> '$.categories.環境.shape.runningUrl.value' FROM 読 WHERE j ->> '$.categories.環境.shape.runningUrl.value' REGEXP '^https?://';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 2 FROM (
  SELECT 0 AS 組, 0 AS i, 0 AS 順, '画面' AS 場所, '検査する画面の URL がない' AS 理由, '検査する画面を、http:// か https:// か file:// で始まる URL か、/ から始まるパスで 1 つ以上書いて、もう一度依頼する' AS 直し方 WHERE NOT EXISTS (SELECT 1 FROM 画面)
  UNION ALL SELECT 1, i, 0, 字, 'パス ' || 字 || ' を URL にする e2e/ のフォルダがない', 'e2e/ のフォルダを渡すか、http:// から始まる URL を渡してから、もう一度依頼する' FROM 画面, 入 WHERE パスか AND e2e IS NULL
  UNION ALL SELECT 1, (SELECT min(i) FROM 画面 WHERE パスか), 1, 場所, 理由, 直し方 FROM 渡しの問題
  UNION ALL SELECT 1, i, 2, 字, e2e || '/info/準備情報.json の稼働中の URL が「なし」か、URL の形でない(アプリが検査のたびに起動する形)', 'アプリを起動して、http:// から始まる URL を渡してから、もう一度依頼する' FROM 画面, 入 WHERE パスか AND e2e IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 稼働中)
  -- 検査できるのは、ブラウザが開ける 3 つの URL の形だけなので、ほかの形は先頭の文字で止める
  UNION ALL SELECT 1, i, 0, 字, '画面 ' || 字 || ' が URL の形でない', 'http:// か https:// か file:// で始まる URL か、/ から始まるパスで書いて、もう一度依頼する' FROM 画面 WHERE NOT パスか AND NOT 字 REGEXP '^(https?|file)://'
  UNION ALL SELECT 2, 0, 0, ログイン, 'ログインの状態のファイル ' || ログイン || ' を JSON として読めない(' || ifnull(生の読めない文(ログイン) ->> '$."文"', iif(在るか(ログイン), 'JSON の書き方でないか、読む権限がない', 'ファイルがない')) || ')', 'e2e/ の準備のログインの setup を実行して、ログインの状態のファイルを作り直してから、もう一度依頼する' FROM 入 WHERE ログイン IS NOT NULL AND 読み解く(全文(ログイン)) IS NULL
  UNION ALL SELECT 3, 0, 0, 前, '前の回の結果 ' || 前 || ' がない', '前の回の結果のパスを確かめてから、もう一度依頼する' FROM 入 WHERE 前 IS NOT NULL AND NOT 在るか(前)
) ORDER BY 組, i, 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '稼働中のURL', json_quote((SELECT url FROM 稼働中));
