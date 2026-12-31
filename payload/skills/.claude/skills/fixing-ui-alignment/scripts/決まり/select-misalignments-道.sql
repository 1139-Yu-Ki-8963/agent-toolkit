-- 行 select-misalignments(決まり/e2eを動かす.json)の、引数と道の計算。値(名前, 中身=JSON)を読み、表「出力」(名前, 値=JSON)を作る
-- rest があるときは、旗と値の組(opt。旗でない語か、値のない旗があるときは null)と、一覧の絶対の道(file)
-- props があるときは、一覧のフォルダ(listDir)、プロジェクトのフォルダ(project)、DESIGN.md の道(designPath。引数にも一覧にもないときは null)、一覧の版(version)
CREATE VIEW v(名, j) AS SELECT 名前, 中身 FROM 値;
CREATE VIEW 語(i, w) AS SELECT CAST(e.key AS INTEGER), e.value FROM json_each((SELECT j FROM v WHERE 名 = 'rest')) e;
CREATE VIEW 組(i, 旗, 値) AS SELECT a.i, a.w, b.w FROM 語 a LEFT JOIN 語 b ON b.i = a.i + 1 WHERE a.i % 2 = 0;
CREATE VIEW 道(listDir, project, design) AS SELECT 親(f), nullif(o ->> '$.project', ''), nullif(o ->> '$.design', '')
  FROM (SELECT (SELECT j ->> '$' FROM v WHERE 名 = 'file') AS f, (SELECT j FROM v WHERE 名 = 'opt') AS o);
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'opt', CASE WHEN EXISTS (SELECT 1 FROM 組 WHERE 旗 NOT IN ('--design', '--project') OR ifnull(値, '') = '') THEN 'null'
    ELSE json_object('design', ifnull((SELECT 値 FROM 組 WHERE 旗 = '--design' ORDER BY i DESC LIMIT 1), ''), 'project', ifnull((SELECT 値 FROM 組 WHERE 旗 = '--project' ORDER BY i DESC LIMIT 1), '')) END
  FROM v WHERE 名 = 'rest';
INSERT INTO 出力 SELECT 'file', json_quote(解く(j ->> '$')) FROM v WHERE 名 = 'list' AND EXISTS (SELECT 1 FROM v WHERE 名 = 'rest');
INSERT INTO 出力 SELECT 'listDir', json_quote(listDir) FROM 道 WHERE EXISTS (SELECT 1 FROM v WHERE 名 = 'props');
INSERT INTO 出力 SELECT 'project', json_quote(CASE WHEN project IS NOT NULL THEN 解く(project) ELSE つなぐ(listDir, p.j ->> '$.プロジェクトの場所') END) FROM 道, v p WHERE p.名 = 'props';
INSERT INTO 出力 SELECT 'designPath', json_quote(CASE WHEN design IS NOT NULL THEN 解く(design) WHEN ifnull(p.j ->> '$.DESIGNの場所', '') <> '' THEN つなぐ(listDir, p.j ->> '$.DESIGNの場所') END) FROM 道, v p WHERE p.名 = 'props';
INSERT INTO 出力 SELECT 'version', json_quote(ハッシュ((SELECT j ->> '$' FROM v WHERE 名 = 'file'))) FROM v WHERE 名 = 'props';
