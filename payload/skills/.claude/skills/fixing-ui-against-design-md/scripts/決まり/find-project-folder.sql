-- find-project-folder の行(決まり/e2eを動かす.json)の計算。値 argv(引数の並び)、sarif(指摘の一覧の中身)、cwd(作業フォルダ)、abs(プロジェクトのフォルダの絶対パス)のうち、渡された物の分だけ、表「出力」を作る
CREATE VIEW v(名, j) AS SELECT 名前, 中身 FROM 値;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
-- 引数を前から読む。--screen の次の値は画面のパス(空か、ないときは呼び出しの誤り)、ほかは位置の引数
CREATE VIEW 語(i, 種, 語, 待ち) AS
  WITH RECURSIVE s(i, 種, 語, 待ち) AS (
    SELECT -1, NULL, NULL, 0
    UNION ALL SELECT e.key, CASE WHEN s.待ち THEN iif(e.value <> '', '画面', '誤り') WHEN e.value = '--screen' THEN NULL ELSE '位置' END, e.value, NOT s.待ち AND e.value = '--screen'
      FROM s, v, json_each(v.j) e WHERE v.名 = 'argv' AND e.key = s.i + 1)
  SELECT i, 種, 語, 待ち FROM s;
CREATE VIEW 位置(n, 語) AS SELECT row_number() OVER (ORDER BY i) - 1, 語 FROM 語 WHERE 種 = '位置';
INSERT INTO 出力 SELECT 'bad', iif(EXISTS (SELECT 1 FROM 語 WHERE 種 = '誤り') OR (SELECT 待ち FROM 語 ORDER BY i DESC LIMIT 1)
    OR (SELECT count(*) FROM 位置) NOT IN (1, 2) OR ifnull((SELECT 語 FROM 位置 WHERE n = 0), '') = '', 'true', 'false') FROM v WHERE 名 = 'argv';
INSERT INTO 出力 SELECT 'folder', json_quote((SELECT 語 FROM 位置 WHERE n = 0)) FROM v WHERE 名 = 'argv';
INSERT INTO 出力 SELECT 'asked', json_quote((SELECT 語 FROM 位置 WHERE n = 1 AND 取り出し(語, '^\s*([\s\S]*?)\s*$') <> '')) FROM v WHERE 名 = 'argv';
INSERT INTO 出力 SELECT 'screens', (SELECT json_group_array(語 ORDER BY i) FROM 語 WHERE 種 = '画面') FROM v WHERE 名 = 'argv';
-- 指摘の一覧の run の properties「プロジェクトのフォルダ」(前後の空白を除く。空なら null)と「画面」の / で始まる文字列
INSERT INTO 出力 SELECT 'place', json_quote(CASE WHEN json_type(j, '$.runs[0].properties."プロジェクトのフォルダ"') = 'text' THEN nullif(取り出し(j ->> '$.runs[0].properties."プロジェクトのフォルダ"', '^\s*([\s\S]*?)\s*$'), '') END) FROM v WHERE 名 = 'sarif';
INSERT INTO 出力 SELECT 'list', (SELECT json_group_array(e.value ORDER BY e.key) FROM json_each(v.j, '$.runs[0].properties."画面"') e
    WHERE json_type(v.j, '$.runs[0].properties."画面"') = 'array' AND e.type = 'text' AND substr(e.value, 1, 1) = '/') FROM v WHERE 名 = 'sarif';
-- 作業フォルダから親へたどる順の相対パス(. .. ../.. …)。区切りの数より 1 つ多く出せば、根まで届く
INSERT INTO 出力 SELECT 'ups', (WITH RECURSIVE u(k, p) AS (SELECT 0, '.' UNION ALL SELECT k + 1, iif(k = 0, '..', p || '/..') FROM u
      WHERE k < length(j ->> '$') - length(replace(replace(j ->> '$', '/', ''), '\', '')))
    SELECT json_group_array(p ORDER BY k) FROM u) FROM v WHERE 名 = 'cwd';
-- 指摘の一覧のフォルダの引数(folder)の絶対パス
INSERT INTO 出力 SELECT 'dir', json_quote(解く(j ->> '$')) FROM v WHERE 名 = 'folder';
-- プロジェクトのフォルダ(project)を作業フォルダ(at)から解いた絶対パスと、区切りを / にした字
CREATE TABLE 先 AS SELECT つなぐ((SELECT j ->> '$' FROM v WHERE 名 = 'at'), j ->> '$') AS p FROM v WHERE 名 = 'project';
INSERT INTO 出力 SELECT 'abs', json_quote(p) FROM 先;
INSERT INTO 出力 SELECT 'abs2', json_quote(CASE WHEN (SELECT j ->> '$' FROM v WHERE 名 = '区切り') = ';' THEN replace(p, char(92), '/') ELSE p END) FROM 先;
-- プロジェクトのフォルダ(abs)がフォルダか。調べられないときは、誤りの文と場所も返す
INSERT INTO 出力 SELECT 'isdir', フォルダか(j ->> '$', 1) FROM v WHERE 名 = 'abs';
