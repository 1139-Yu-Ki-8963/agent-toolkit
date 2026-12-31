-- 目的: read-decisions.mjs の shapeLines が、JSON のファイルを形のファイル(references/<名前>.schema.json)で確かめた外れの行(場所と直し方)を受け取る。値 呼び名 を渡したときは、外れがあるかと、止まる文を決める(approval-record.mjs が、承認の記録の合否に使う)
-- 入力: 値 形(形のファイルの道)と、値 道(確かめる JSON の道)。呼び名を渡すときは、値 呼び名(止まる文の頭に書く、ファイルの呼び方)と、値 道の字(道の JSON の字)
-- 出す物: 行(外れの行の配列。合うときは空)。読めないファイルは「読めない」の外れにする。先頭に BOM を持つ JSON は、中身を読む側の JSON.parse が読めず、決定が 0 件に見えるので、形を確かめる前に「読めない」の外れにする。読めるかは、渡された道のまま読んで決め、行の中の道も、渡されたまま出す。呼び名を渡して外れがあるときは、文(呼び名と道と、外れの行の先頭 5 件を持つ、止まる文)も出す
-- 問題の行: 呼び名を渡して外れがあるときの 1 件。終了は 1
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '形' AS 名前 UNION ALL SELECT '道');
CREATE TABLE 元 AS SELECT 道, 誤り, CASE WHEN 誤り IS NULL THEN 形の外れ(形, 道) END AS 外れ
  FROM (SELECT 形, 道, coalesce(生の読めない文(道) ->> '文', CASE WHEN substr(生の全文(道), 1, 1) = char(65279) THEN JSONの誤り(道) END) AS 誤り FROM (SELECT (SELECT 値 FROM 値 WHERE 名前 = '形') AS 形, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道));
-- 行の字は、JSON の字のまま持つ(字に戻すと、片方だけのサロゲートが別の字になる)
CREATE TABLE 外れの行(n, 字);
INSERT INTO 外れの行 SELECT 0, json_quote('確かめる JSON ' || 道 || ' を読めない(' || 誤り || ')。直し方: パスと JSON の書き方を確かめる') FROM 元 WHERE 誤り IS NOT NULL;
INSERT INTO 外れの行 SELECT e.key, replace(元.外れ -> e.fullkey, substr(json_quote(解く(道)), 2, length(json_quote(解く(道))) - 2), substr(json_quote(道), 2, length(json_quote(道)) - 2)) FROM 元, json_each(元.外れ, '$.lines') e;
CREATE TABLE 文 AS SELECT '"' || substr(頭, 2, length(頭) - 2) || substr(道の字, 2, length(道の字) - 2) || ' が、形のファイルと合わない(' || (SELECT group_concat(replace(substr(字, 2, length(字) - 2), (SELECT substr(json_quote(道), 2, length(json_quote(道)) - 2) FROM 元), substr(道の字, 2, length(道の字) - 2)), '。' ORDER BY n) FROM 外れの行 WHERE n < 5) || ')"' AS 字
  FROM (SELECT (SELECT json_quote(値 || ' ') FROM 値 WHERE 名前 = '呼び名') AS 頭, (SELECT 値 FROM 値 WHERE 名前 = '道の字') AS 道の字) WHERE 頭 IS NOT NULL AND EXISTS (SELECT 1 FROM 外れの行);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, '形のファイルと合わない', NULL, 1 FROM 文;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(json(字) ->> '$' ORDER BY n) FROM 外れの行)
  UNION ALL SELECT '文', 字 FROM 文;
