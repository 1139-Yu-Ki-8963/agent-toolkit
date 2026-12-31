-- 目的: スクリプトが受け渡す JSON を、読めるか、references/ の形に合うかで確かめて中身を返し、書いたファイルが、書くはずだった中身と同じかを確かめる。書いた直後と読む直前に流す
-- 引数: スキルのフォルダ:=<SKILL.md があるフォルダ> 読む:=<[{名, 形, 道, 次}] の JSON> 比べる:=<[{名, 道, 文}] の JSON>(任意)。決まり/show-summary.sql は、表「渡す件」を自分で作り、この決まりを「後に」で流す
-- 終了コード: 1 は、書いたファイルがないか中身が違う。2 は、読めないか、形に合わない。127 は、形の確かめを動かせない
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE IF NOT EXISTS 要る入力(名前 TEXT);
CREATE TABLE IF NOT EXISTS 渡す件 AS SELECT key AS i, value ->> '名' AS 名, value ->> '形' AS 形, value ->> '道' AS 道, value ->> '次' AS 次 FROM json_each((SELECT 値 FROM 値 WHERE 名前 = '読む'));
CREATE TABLE 読 AS SELECT *, CASE WHEN j IS NOT NULL THEN 形の外れ((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/' || 形 || '.schema.json', 道) END AS 外れ FROM (SELECT *, 読み解く(全文(道)) AS j FROM 渡す件);
-- 原因ごとにユーザーがすることが違うので、読めない、形に合わない、確かめる道具がない、を分ける
CREATE VIEW 渡しの問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 組, i, 場所,
    CASE WHEN 誤り IS NOT NULL THEN '想定していない失敗が起きた(' || 誤り || ')' ELSE 名 || ': ' || 場所 || iif(在る, ' の中身が、この回の検査結果と違う', ' がない') END AS 理由,
    CASE WHEN 誤り IS NOT NULL THEN '理由の行が指すファイルかフォルダを読み書きできるかを確かめてから、もう一度依頼する' WHEN 在る THEN '出力先に書くほかの処理がないかを確かめてから、もう一度依頼する' ELSE '出力先のファイルを消すほかの処理がないかを確かめてから、もう一度依頼する' END AS 直し方,
    iif(誤り IS NOT NULL, 2, 1) AS 終了
    -- 出力先にあるのに読めないときは、中身の違いと取り違えないように、読んだときの誤りで断る
    FROM (SELECT key AS i, value ->> '道' AS 場所, value ->> '名' AS 名, value ->> '文' AS 文, 在るか(value ->> '道') AS 在る,
        iif(在るか(value ->> '道'), 生の読めない文(value ->> '道') ->> '$."文"', NULL) AS 誤り FROM json_each((SELECT 値 FROM 値 WHERE 名前 = '比べる'))) WHERE 全文(場所) IS NOT 文
  UNION ALL SELECT 1, i, 道, 道 || CASE WHEN j IS NULL THEN ' を JSON として読めない(' || ifnull(生の読めない文(道) ->> '$."文"', CASE WHEN 在るか(道) THEN 'JSON の書き方でないか、読む権限がない' ELSE 'ファイルがない' END) || ')'
      WHEN 外れ ->> 'code' = 1 THEN ' が、形のファイル ' || 形 || '.schema.json に合わない(' || 行 || ')' ELSE ' の形を確かめられない(' || 行 || ')' END,
    CASE WHEN 外れ ->> 'code' > 1 THEN '理由の行が示す原因を除いてから、もう一度依頼する' ELSE ifnull(次, 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す') END, iif(外れ ->> 'code' > 1, 127, 2)
    FROM (SELECT *, (SELECT group_concat(replace(value, char(10), ' '), '、' ORDER BY key) FROM json_each(外れ, '$.lines') WHERE key < 3) AS 行 FROM 読) WHERE j IS NULL OR 外れ ->> 'code' <> 0
  ORDER BY 組, i);
CREATE VIEW IF NOT EXISTS 問題 AS SELECT * FROM 渡しの問題;
CREATE VIEW IF NOT EXISTS 出す物(名前, 中身) AS SELECT 名, j FROM 読;
