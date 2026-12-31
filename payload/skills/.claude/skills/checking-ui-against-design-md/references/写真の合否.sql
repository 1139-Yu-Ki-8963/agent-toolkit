-- 目的: scripts/photograph-screens.mjs が流す決まり。写真を撮れる前提と、撮ったあとの合否と、JSON が形のファイルに合うかの合否を決め、理由の文を作る
-- 引数: 事=<{問い, …} の JSON>。問いごとの欄は次のとおり
--   前提: 画面(依頼の画面のパスの配列)、e2e(e2e/ の道)、流す(lib/run-e2e.mjs があるか)、設定(e2e.config.ts があるか)、集め(権限の材料を集めた結果の {status, stderr}。集める前は欄がない)
--   書くか: 状態(直しの案の 1 ファイルの status)
--   書き換え: ある(書くファイルがあるか)
--   前の写真、直したあと: 開けなかった(写真の一覧.json の欄「開けなかった画面」)
--   照合: 開けなかった(画面ごとの文の配列)
--   前で開けない: 試した数(試した利用者の数)、group(画面の権限のグループ。決まらないときは null)、理由の並び(利用者ごとの「<名前>: <理由>」)
--   照合で開けない: パス(画面のパス)、理由の並び(利用者と幅ごとの理由。試した利用者がないときは空)
--   前提の次: 数(/ で始まる画面のパスの数)。前提がそろわないときに、ユーザーが次にすることの文を返す
--   直したあとで開けない: 理由(開けなかった理由)
--   準備情報の読み: 誤り(準備情報.json を JSON として読めないときの誤りの文)
--   形: 名(確かめた JSON のファイルの名前)、形の名、任意(形のファイルがないときに確かめないか)、形がある(形のファイルがあるか)、code と lines(確かめる.mjs の runShape の結果)
-- 出す物: 値。問いが「書くか」なら真偽、「準備情報の読み」なら {status, stderr}、ほかは理由の文。問題がないときは null
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('事');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事 AS SELECT 中身 AS j, 中身 ->> '$.問い' AS 問い FROM ファイル WHERE 名前 = '事';
CREATE VIEW 画面(順, パス, 斜線で始まる) AS SELECT e.key, e.value, substr(e.value, 1, 1) = '/' FROM 事, json_each(事.j, '$.画面') AS e;
CREATE VIEW 開けない(順, パス, 理由) AS SELECT e.key, e.value ->> '$.画面のパス', e.value ->> '$.理由' FROM 事, json_each(事.j, '$.開けなかった') AS e;
CREATE VIEW 直したあとの開けない AS SELECT * FROM 開けない WHERE substr(理由, 1, 6) = '直したあとに';
CREATE VIEW 出す物(名前, 中身) AS SELECT '値', CASE 問い
    WHEN '前提' THEN json_quote(CASE
      WHEN NOT EXISTS (SELECT 1 FROM 画面) THEN '画面のパスが、依頼の文にない'
      WHEN EXISTS (SELECT 1 FROM 画面 WHERE NOT 斜線で始まる) THEN '画面のパス ' || (SELECT group_concat(パス, '、' ORDER BY 順) FROM 画面 WHERE NOT 斜線で始まる) || ' が、/ で始まらない(URL でなく、/app/orders/search の形のパスで書く)'
      WHEN NOT (j ->> '$.流す' AND j ->> '$.設定') THEN (j ->> '$.e2e') || ' に lib/run-e2e.mjs か e2e.config.ts がない(e2e/ の仕組みがない)'
      -- 集めの結果の status が数の 0 でないときは、標準エラーの最初の「理由: 」の行を理由に入れる
      WHEN json_type(j, '$.集め') IS NOT NULL AND NOT (coalesce(json_type(j, '$.集め.status') = 'integer', 0) AND coalesce(j ->> '$.集め.status' = 0, 0))
        THEN '権限の材料を集められない(' || coalesce((SELECT value FROM json_each(分ける(j ->> '$.集め.stderr', char(10))) WHERE substr(value, 1, 4) = '理由: ' ORDER BY key LIMIT 1), '理由不明') || ')' END)
    WHEN '書くか' THEN iif(coalesce(json_type(j, '$.状態') = 'text' AND j ->> '$.状態' = '書く', 0), 'true', 'false')
    WHEN '書き換え' THEN json_quote(CASE WHEN NOT (j ->> '$.ある') THEN '書き換えたファイルがない' END)
    WHEN '前の写真' THEN json_quote((SELECT '開けない画面がある(' || group_concat(パス || ': ' || 理由, '。' ORDER BY 順) || ')' FROM 開けない HAVING count(*) > 0))
    WHEN '前で開けない' THEN json_quote('どの利用者でも開けなかった(' || CASE
      WHEN NOT (j ->> '$.試した数') THEN iif(j ->> '$.group' IS NULL, 'ログインできる利用者が e2e/ にいない', '権限のグループ「' || (j ->> '$.group') || '」の利用者が e2e/ にいない')
      ELSE (SELECT group_concat(value, '。' ORDER BY key) FROM json_each(j, '$.理由の並び')) END || ')')
    WHEN '直したあとで開けない' THEN json_quote('直したあとに開けなかった(' || (j ->> '$.理由') || ')')
    WHEN '照合で開けない' THEN json_quote((j ->> '$.パス') || ': どの利用者でも開けなかった(' || coalesce((SELECT group_concat(value, '。' ORDER BY key) FROM json_each(j, '$.理由の並び')), 'ログインできる利用者が e2e/ にいない') || ')')
    -- 誤りの文は 1 行目だけを理由に入れる
    WHEN '準備情報の読み' THEN json_object('status', 2, 'stderr', '理由: 権限の材料の集めが止まった(' || substr(j ->> '$.誤り', 1, instr((j ->> '$.誤り') || char(10), char(10)) - 1) || ')。' || char(10) || 'ユーザーが次にすること: e2e/info/準備情報.json と e2e/lib/users.mjs を確かめてから、もう一度依頼する。' || char(10))
    WHEN '前提の次' THEN json_quote(iif(j ->> '$.数' = 0, '画面のパスを書いて、もう一度依頼する', 'setting-up-e2e-test-harness で E2E テストを実行する仕組みを作る'))
    WHEN '直したあと' THEN json_quote((SELECT '直したあとに開けなくなった画面がある(' || group_concat(パス, '、' ORDER BY 順) || ')' FROM 直したあとの開けない HAVING count(*) > 0))
    WHEN '照合' THEN json_quote((SELECT '画面を開けない(' || group_concat(value, ' / ' ORDER BY key) || ')' FROM json_each(j, '$.開けなかった') HAVING count(*) > 0))
    -- 理由に入れる外れの行は、先頭の 3 件まで
    WHEN '形' THEN json_quote(CASE WHEN (j ->> '$.任意' AND NOT (j ->> '$.形がある')) OR j ->> '$.code' = 0 THEN NULL
      ELSE (j ->> '$.名') || ' が形のファイル ' || (j ->> '$.形の名') || '.schema.json に合わない(' || coalesce((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(j, '$.lines') WHERE key < 3), '') || ')' END)
  END FROM 事;
