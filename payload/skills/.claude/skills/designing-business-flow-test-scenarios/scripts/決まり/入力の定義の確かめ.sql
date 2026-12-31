-- 目的: 入力の定義の欄、名前、値、資料のパスの外れと、使わない名前の知らせを、定義に書いた順に出す
-- 使い方: read-definition.mjs が、judgeSync で動かす。定義(ファイル 定義)、情報の項目(ファイル 項目)、決めごと(ファイル 決めごと)、資料ごとの当たったファイルの件数と、調べたファイルごとの見出しの外れ(ファイル 当たり)、定義のフォルダ(値 場所)を渡す
CREATE TABLE 要る入力(名前 TEXT);
-- 定義の値を、JSON ポインタ(p)と親(上)を持つ行にする。字 は、外れの文に出す形
CREATE TABLE 節 AS WITH 木 AS (SELECT t.id, t.parent, t.key, t.type, t.atom, iif(t.type IN ('array', 'object'), t.value, NULL) AS j FROM ファイル f, json_tree(f.中身) t WHERE f.名前 = '定義'), 下 AS (
  SELECT id, NULL AS 上, NULL AS k, '' AS p, type, atom AS v, j FROM 木 WHERE parent IS NULL UNION ALL SELECT 木.id, p, 木.key, p || '/' || 欄の道(木.key), 木.type, 木.atom, 木.j FROM 下 JOIN 木 ON 木.parent = 下.id)
  SELECT *, CASE type WHEN 'object' THEN '[object Object]' WHEN 'array' THEN (SELECT ifnull(group_concat(ifnull(value, ''), ',' ORDER BY key), '') FROM json_each(j)) WHEN 'text' THEN v WHEN 'integer' THEN v WHEN 'real' THEN v ELSE type END AS 字 FROM 下;
CREATE INDEX 節の場所 ON 節(p); CREATE INDEX 節の上 ON 節(上);
CREATE TABLE 欄 AS SELECT column1 AS n, column2 AS f, column3 AS 型 FROM (VALUES (1, 'チャットで渡す情報', 'array'), (2, '資料のフォルダ', 'object'), (3, 'パスの中の値', 'array'), (4, '資料との対応', 'object'), (5, 'テストの決めごと', 'object'));
CREATE TABLE 出る(n, i, m, 文, 知らせ);
INSERT INTO 出る SELECT 0, n, 0, '欄「' || f || '」が無い', 0 FROM 欄 WHERE '/' || f NOT IN (SELECT p FROM 節) UNION ALL SELECT n, 0, 0, '欄「' || f || '」が' || iif(型 = 'array', '並び', 'オブジェクト') || 'でない', 0 FROM 欄 JOIN 節 ON p = '/' || f WHERE type <> 型;
CREATE TABLE 行 AS SELECT 節.*, n, f FROM 欄 JOIN 節 AS 親 ON 親.p = '/' || f AND 親.type = 型 JOIN 節 ON 節.上 = 親.p;
INSERT INTO 出る SELECT 1, 行.id, 0, iif(形, f || ' の情報「' || a.v || '」は、このスキルが知らない名前なので使わない', f || ' の ' || (行.k + 1) || ' 件目が {情報, 必須} でない'), 形 FROM (SELECT 行.*, EXISTS(SELECT 1 FROM 節 x WHERE x.p = 行.p || '/情報' AND x.type = 'text' AND x.v <> '') AND EXISTS(SELECT 1 FROM 節 x WHERE x.p = 行.p || '/必須' AND x.type IN ('true', 'false')) AS 形 FROM 行 WHERE n = 1) 行 LEFT JOIN 節 a ON a.p = 行.p || '/情報'
  WHERE NOT 形 OR a.v NOT IN ('業務の名前', '工程', 'この定義のファイル', '出力先のフォルダ', 'テストケースまでの依頼');
INSERT INTO 出る SELECT 2, id, 0, f || CASE WHEN k NOT IN ('業務の資料', '詳細設計') THEN ' の資料の種類「' || k || '」は受け付けない(受け付ける種類: 業務の資料、詳細設計)' WHEN type <> 'text' OR v = '' THEN ' の「' || k || '」のフォルダが文字列でない' WHEN NOT フォルダか(つなぐ(値, v)) THEN ' の「' || k || '」のフォルダ「' || v || '」が無い' END, 0 FROM 行, 値 WHERE n = 2 AND 名前 = '場所';
-- 波かっこの中が空か、入れ子の名前は、パスの中で見つけられないので、定義の段階で止める
CREATE TABLE 値の行 AS SELECT 行.id, 行.k, f, a.v AS 名, a.type = 'text' AND regexp('^\{[^{}]+\}$', a.v) IS 1 AS 形, ifnull(b.字, 'undefined') AS 方, b.type = 'text' AS 方の字 FROM 行 LEFT JOIN 節 a ON a.p = 行.p || '/値' LEFT JOIN 節 b ON b.p = 行.p || '/決まり方' WHERE n = 3;
INSERT INTO 出る SELECT 3, id, 0, f || ' の ' || (k + 1) || ' 件目の値が {名前} の形でない', 0 FROM 値の行 WHERE 形 IS NOT 1
  UNION ALL SELECT 3, id, 0, f || ' の値「' || 名 || '」が 2 回ある', 0 FROM 値の行 a WHERE 形 AND EXISTS(SELECT 1 FROM 値の行 b WHERE b.形 AND b.名 = a.名 AND b.id < a.id)
  UNION ALL SELECT 3, id, 1, f || ' の「' || 名 || '」の決まり方「' || 方 || '」は選べない(選べる値: チャットで渡す、業務の流れのページから、フォルダにあるものを全部)', 0 FROM 値の行 WHERE 形 AND (方の字 IS NOT 1 OR 方 NOT IN ('チャットで渡す', '業務の流れのページから', 'フォルダにあるものを全部'))
  UNION ALL SELECT 3, id, 2, f || ' の「{業務}」の決まり方は「チャットで渡す」にする', 0 FROM 値の行 WHERE 形 AND 名 = '{業務}' AND (方の字 IS NOT 1 OR 方 <> 'チャットで渡す');
INSERT INTO 出る SELECT n, id, 0, f || iif(k IN ('結合', '総合'), ' の ' || k || ' が並びでない', ' の工程「' || k || '」は無い(工程: 結合、総合)'), 0 FROM 行 WHERE n > 3 AND (k NOT IN ('結合', '総合') OR type <> 'array');
CREATE TABLE 工程の行 AS SELECT 節.*, 行.n, f || ' の ' || 行.k AS 所, 行.k AS 工程, a.type = 'text' AND a.v <> '' AS 名あり, ifnull(a.字, 'undefined') AS 名, a.type = 'text' AS 名の字 FROM 行 JOIN 節 ON 節.上 = 行.p LEFT JOIN 節 a ON a.p = 節.p || iif(行.n = 4, '/情報', '/決めごと') WHERE 行.n > 3 AND 行.type = 'array' AND 行.k IN ('結合', '総合');
INSERT INTO 出る SELECT n, id, 0, 所 || ' の ' || (k + 1) || ' 件目がオブジェクトでない', 0 FROM 工程の行 WHERE type <> 'object' UNION ALL SELECT n, id, 0, 所 || ' の ' || (k + 1) || ' 件目に情報が無い', 0 FROM 工程の行 WHERE n = 4 AND type = 'object' AND 名あり IS NOT 1;
CREATE TABLE 対応 AS SELECT *, 所 || ' の「' || 名 || '」' AS 先 FROM 工程の行 WHERE n = 4 AND type = 'object' AND 名あり;
INSERT INTO 出る SELECT 4, id, 1, 所 || ' の情報「' || 名 || '」は、このスキルが知らない名前なので読まない', 1 FROM 対応 WHERE 名 NOT IN (SELECT e.value ->> '項目' FROM ファイル f, json_each(f.中身 -> 工程 -> '項目') e WHERE f.名前 = '項目')
  UNION ALL SELECT 4, r.id, 2, 先 || ' の備考が文字列でない', 0 FROM 対応 r JOIN 節 a ON a.p = r.p || '/備考' WHERE a.type <> 'text' UNION ALL SELECT 4, id, 3, 先 || ' の資料が並びでない', 0 FROM 対応 r WHERE NOT EXISTS(SELECT 1 FROM 節 a WHERE a.p = r.p || '/資料' AND a.type = 'array');
CREATE TABLE 資料 AS SELECT d.id, d.p, 先, a.type = 'text' AND a.v <> '' AND b.type = 'text' AND b.v <> '' IS 1 AS 形, a.v AS 種, b.v AS 道 FROM 対応 r JOIN 節 o ON o.p = r.p || '/資料' AND o.type = 'array' JOIN 節 d ON d.上 = o.p LEFT JOIN 節 a ON a.p = d.p || '/種類' LEFT JOIN 節 b ON b.p = d.p || '/パス';
INSERT INTO 出る SELECT 4, id, 0, 先 || ' の資料が {種類, パス} でない', 0 FROM 資料 WHERE 形 IS NOT 1 UNION ALL SELECT 4, d.id, 1, 先 || ' の見出しが文字列でない', 0 FROM 資料 d JOIN 節 a ON a.p = d.p || '/見出し' WHERE 形 AND a.type <> 'text';
-- Windows のドライブの名前で始まるパスも、絶対パスとして止める
CREATE TABLE 使えない AS SELECT id, 2 AS m, ' の資料の種類「' || 種 || '」は受け付けない(受け付ける種類: 業務の資料、詳細設計)' AS 文 FROM 資料 WHERE 形 AND 種 NOT IN ('業務の資料', '詳細設計') UNION ALL SELECT id, 3, ' のパス「' || 道 || '」が、資料のフォルダからの相対でない' FROM 資料 WHERE 形 AND regexp('^(\/|[A-Za-z]:)', 道)
  UNION ALL SELECT id, 4, ' のパス「' || 道 || '」が「\」を含む' FROM 資料 WHERE 形 AND instr(道, '\') UNION ALL SELECT id, 5, ' のパス「' || 道 || '」が「..」を含む' FROM 資料 WHERE 形 AND instr(道, '..');
CREATE TABLE 使う AS SELECT 資料.*, a.type AS フォルダの型, a.v AS フォルダ, w.value AS 当 FROM 資料 LEFT JOIN 節 a ON a.p = '/資料のフォルダ/' || 種 LEFT JOIN (SELECT key, value FROM ファイル, json_each(中身) WHERE 名前 = '当たり') w ON w.key = 資料.p WHERE 形 AND 資料.id NOT IN (SELECT id FROM 使えない);
INSERT INTO 出る SELECT 4, id, m, 先 || 文, 0 FROM 資料 JOIN 使えない USING (id)
  UNION ALL SELECT 4, 資料.id, 6 + min(e.key), 先 || ' のパス「' || 道 || '」の ' || e.value || ' が、パスの中の値 の表に無い', 0 FROM 資料, json_each(全部の語('\{[^{}]*\}', 道)) e WHERE 形 AND e.value NOT IN (SELECT 名 FROM 値の行 WHERE 形) GROUP BY 資料.id, e.value
  UNION ALL SELECT 4, id, 1000000, 先 || ' の種類「' || 種 || '」のフォルダが、資料のフォルダ に無い', 0 FROM 使う WHERE 当 IS NULL AND (フォルダの型 IS NULL OR フォルダの型 IN ('null', 'false') OR フォルダ IN ('', 0))
  UNION ALL SELECT 4, id, 1000000, 先 || ' のパス「' || 道 || '」に当たるファイルが、フォルダ「' || フォルダ || '」に無い', 0 FROM 使う WHERE 当 ->> '件数' = 0
  UNION ALL SELECT 4, 使う.id, 1000001 + f.key * 1000000 + e.key, e.value, 0 FROM 使う, json_each(当, '$.ファイルごと') f, json_each(iif(f.type = 'array', f.value, '[]')) e
    -- 全部に要るパスは、見出しが無いファイルの全部を出す。ほかは、どのファイルにも見出しが無いときに、最初のファイルの分を出す
    WHERE 当 IS NOT NULL AND (当 ->> '$.全部に要る' OR f.key = 0 AND NOT EXISTS (SELECT 1 FROM json_each(当, '$.ファイルごと') x WHERE x.type = 'null'));
CREATE TABLE 決め AS SELECT r.id, r.p, r.所, r.工程, r.名, (SELECT e.value -> '選べる値' FROM ファイル f, json_each(f.中身 -> r.工程) e WHERE f.名前 = '決めごと' AND r.名の字 AND e.value ->> '決めごと' = r.名) AS 値 FROM 工程の行 r WHERE n = 5 AND type = 'object';
INSERT INTO 出る SELECT 5, id, 0, 所 || ' の決めごと「' || 名 || '」は無い(決めごと: ' || (SELECT ifnull(group_concat(e.value ->> '決めごと', '、' ORDER BY e.key), '') FROM ファイル f, json_each(f.中身 -> 工程) e WHERE f.名前 = '決めごと') || ')', 0 FROM 決め WHERE 値 IS NULL
  UNION ALL SELECT 5, id, 1, 所 || ' の「' || 名 || '」が 2 回ある', 0 FROM 決め a WHERE 値 IS NOT NULL AND EXISTS(SELECT 1 FROM 決め b WHERE b.工程 = a.工程 AND b.名 = a.名 AND b.値 IS NOT NULL AND b.id < a.id)
  UNION ALL SELECT 5, r.id, 2, 所 || ' の「' || 名 || '」の値「' || ifnull(a.字, 'undefined') || '」は選べない(選べる値: ' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(値)) || ')', 0 FROM 決め r LEFT JOIN 節 a ON a.p = r.p || '/値' WHERE 値 IS NOT NULL AND (a.type IS NOT 'text' OR a.v NOT IN (SELECT value FROM json_each(値)))
  UNION ALL SELECT 5, r.id, 3, 所 || ' の「' || 名 || '」の根拠が文字列でない', 0 FROM 決め r JOIN 節 a ON a.p = r.p || '/根拠' WHERE 値 IS NOT NULL AND a.type <> 'text';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '入力の定義', '定義が JSON のオブジェクトでない', NULL, 1 FROM 節 WHERE p = '' AND type <> 'object'
  UNION ALL SELECT * FROM (SELECT '入力の定義', 文, NULL, 1 FROM 出る WHERE NOT 知らせ AND 文 IS NOT NULL AND (SELECT type FROM 節 WHERE p = '') = 'object' ORDER BY n, i, m);
CREATE VIEW 知らせ(文) AS SELECT 文 FROM 出る WHERE 知らせ AND (SELECT type FROM 節 WHERE p = '') = 'object' ORDER BY n, i, m;
