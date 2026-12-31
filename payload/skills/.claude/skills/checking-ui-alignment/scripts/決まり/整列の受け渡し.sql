-- 目的: スクリプトが受け渡す JSON を、読めるか、references/ の形に合うかで確かめて、中身を返す。書いた直後と読む直前に流す
-- 引数: スキルのフォルダ:=<SKILL.md があるフォルダ> 件:=<[{形, 道, 次, 一覧}] の JSON>(次 は、読めないか形に合わないときにユーザーがすること。一覧 が 1 の件は、整列の指摘の一覧と調べ直しの結果で、文が違う)
-- 終了コード: 2 は、読めないか、形に合わない。127 は、形の確かめを動かせない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('スキルのフォルダ'), ('件');
CREATE TABLE 読 AS SELECT *, CASE WHEN j IS NOT NULL THEN 形の外れ((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/' || 形 || '.schema.json', 道) END AS 外れ
  FROM (SELECT key AS i, value ->> '形' AS 形, value ->> '道' AS 道, ifnull(value ->> '次', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す') AS 次, ifnull(value ->> '一覧', 0) AS 一覧, 読み解く(全文(value ->> '道')) AS j FROM json_each((SELECT 値 FROM 値 WHERE 名前 = '件')));
-- 原因ごとにユーザーがすることが違うので、読めない、形に合わない、確かめる道具がない、を分ける
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 道,
    CASE WHEN j IS NULL THEN iif(一覧, '一覧 ' || 道 || ' を読めない(', 道 || ' を JSON として読めない(') || ifnull(生の読めない文(道) ->> '$."文"', iif(在るか(道), 'JSON の書き方でないか、読む権限がない', 'ファイルがない')) || ')'
      WHEN 外れ ->> 'code' > 1 THEN 道 || ' の形を確かめられない(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(外れ, '$.lines')) || ')'
      ELSE 道 || iif(一覧, ' が、整列の指摘の一覧の形に合わない(', ' が、形のファイル ' || 形 || '.schema.json に合わない(') || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(外れ, '$.lines') WHERE key < 3) || ')' END,
    CASE WHEN 外れ ->> 'code' > 1 THEN '理由の行が示す原因を除いてから、もう一度依頼する' ELSE 次 END, iif(外れ ->> 'code' > 1, 127, 2)
  FROM 読 WHERE j IS NULL OR 外れ ->> 'code' <> 0 ORDER BY i;
CREATE VIEW 出す物(名前, 中身) AS SELECT i, j FROM 読;
