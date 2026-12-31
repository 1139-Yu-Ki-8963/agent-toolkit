-- 行 select-breaks(決まり/e2eを動かす.json)の、引数と道の計算。値(名前, 中身=JSON)を読み、表「出力」(名前, 値=JSON)を作る
-- rest があるときは、旗と値の組(opt。旗でない語か、値のない旗があるときは null)
-- sarif があるときは、指摘の配列を持つか(hasResults)、一覧の絶対の道(file)、DESIGN.md の道(designPath。引数にないときは null)と、プロジェクトのフォルダ(project)。
-- 崩れの一覧の場所のパスは、点検を実行したフォルダからの相対パスなので、一覧の置き場(レポートの置き場)からそのフォルダを求める。求まらないときは null。置き場が絶対の道のときは、実行した場所
CREATE VIEW v(名, j) AS SELECT 名前, 中身 FROM 値;
CREATE VIEW 語(i, w) AS SELECT CAST(e.key AS INTEGER), e.value FROM json_each((SELECT j FROM v WHERE 名 = 'rest')) e;
CREATE VIEW 組(i, 旗, 値) AS SELECT a.i, a.w, b.w FROM 語 a LEFT JOIN 語 b ON b.i = a.i + 1 WHERE a.i % 2 = 0;
CREATE VIEW 入(file, place, sep) AS SELECT 解く((SELECT j ->> '$' FROM v WHERE 名 = 'list')), j ->> '$.runs[0].properties.レポートの置き場', substr(道('a', 'b'), 2, 1) FROM v WHERE 名 = 'sarif';
-- 末尾の区切り文字の違いで同じ場所が別の場所にならないように、区切りを除く
CREATE VIEW 尾(t, 絶対) AS SELECT sep || rtrim(道(place, ''), '/\'), つなぐ('甲', place) = つなぐ('乙', place) FROM 入;
CREATE VIEW 上(n, d) AS WITH RECURSIVE u(n, d) AS (SELECT 0, 親(file) FROM 入 UNION ALL SELECT n + 1, 親(d) FROM u WHERE 親(d) <> d) SELECT n, d FROM u WHERE 親(d) <> d;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'opt', CASE WHEN EXISTS (SELECT 1 FROM 組 WHERE 旗 NOT IN ('--design', '--screen') OR ifnull(値, '') = '') THEN 'null'
    ELSE json_object('design', ifnull((SELECT 値 FROM 組 WHERE 旗 = '--design' ORDER BY i DESC LIMIT 1), ''), 'screen', ifnull((SELECT 値 FROM 組 WHERE 旗 = '--screen' ORDER BY i DESC LIMIT 1), '')) END
  FROM v WHERE 名 = 'rest';
INSERT INTO 出力 SELECT 'hasResults', iif(json_type(j, '$.runs[0].results') IS 'array', 'true', 'false') FROM v WHERE 名 = 'sarif';
INSERT INTO 出力 SELECT 'file', json_quote(file) FROM 入;
INSERT INTO 出力 SELECT 'designPath', json_quote(解く(nullif((SELECT j ->> '$.design' FROM v WHERE 名 = 'opt'), ''))) FROM 入;
INSERT INTO 出力 SELECT 'project', json_quote(CASE WHEN 絶対 THEN 解く('.')
    ELSE (SELECT ifnull(nullif(substr(d, 1, length(d) - length(t)), ''), sep) FROM 上 WHERE length(d) >= length(t) AND substr(d, length(d) - length(t) + 1) = t ORDER BY n LIMIT 1) END) FROM 入, 尾;
