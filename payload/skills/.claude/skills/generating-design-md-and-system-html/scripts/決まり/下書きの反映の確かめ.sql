-- 決定の記録の値、トークン、規則、消す規則、出典が、DESIGN.md の下書きに反映されているかを確かめる。build-design-md.mjs の unreflected が、ファイル「記録」と「下書き」に読み取った中身を渡し、出す物の「反映されない」に文の配列を返す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 列(元, 名, i, v) AS SELECT 名前, n.key, e.key, e.value FROM ファイル, json_each(中身) n, json_each(CASE WHEN n.type IN ('array', 'object') THEN n.value ELSE '[]' END) e;
CREATE TABLE 事(元 TEXT, 名 TEXT, i, v);
INSERT INTO 事 SELECT * FROM 列;
CREATE TABLE 今の値 AS SELECT v ->> '$[0]' AS 名, v ->> '$[1]' AS 値, v ->> '$[2]' AS そろえ FROM 事 WHERE 名 = 'tokens' AND 元 = '下書き';
CREATE INDEX 今の値の名 ON 今の値(名);
CREATE TABLE 決め AS SELECT i, v ->> 'id' AS id, v ->> 'token' AS t, coalesce(v ->> 'value', 'undefined') AS 値, v ->> 'そろえ' AS そろえ FROM 事 WHERE 名 = 'values' AND v ->> 'token' NOT GLOB 'elevation.*';
CREATE TABLE 塊 AS SELECT v ->> '$.id' AS id, v ->> '$.heading' AS 見出し, v -> '$.lines' AS 行 FROM 事 WHERE 名 = 'blocks';
CREATE INDEX 塊の番号 ON 塊(id);
CREATE TABLE 塊の行 AS SELECT 塊.id AS id, e.value AS 行 FROM 塊, json_each(塊.行) e;
CREATE INDEX 塊の行の番号 ON 塊の行(id, 行);
CREATE TABLE 言った(s TEXT);
INSERT INTO 言った SELECT 中身 ->> '$.said' FROM ファイル WHERE 名前 = '下書き';
CREATE TABLE 外(o INTEGER, i INTEGER, j INTEGER, m TEXT);
INSERT INTO 外 SELECT 1, i, 0, id || ': front matter の ' || t || ' が ' || 値 || ' でない(今の値: ' || coalesce((SELECT 値 FROM 今の値 WHERE 名 = 決め.t), 'なし') || ')'
  FROM 決め WHERE coalesce((SELECT そろえ FROM 今の値 WHERE 名 = 決め.t), '') IS NOT そろえ;
-- 部品のトークンは、部品の名前ごとに 1 回だけ確かめる
INSERT INTO 外 SELECT 2, i, 0, 'ルールの文書のトークン ' || 名 || '(' || 値 || ')が、下書きの front matter にも、組み立ての記録の名前の違いにも、ない'
  FROM (SELECT i, 名, 値, そろえ, CASE WHEN 名 GLOB 'components.?*.*' AND substr(名, 12, 1) <> '.' THEN substr(名, 12, instr(substr(名, 12), '.') - 1) END AS 部品
          FROM (SELECT i, v ->> 'name' AS 名, coalesce(v ->> 'value', 'undefined') AS 値, v ->> 'そろえ' AS そろえ FROM 事 WHERE 名 = 'tokens' AND 元 = '記録')) x, 言った
  WHERE 名 NOT IN (SELECT t FROM 決め)
    AND NOT EXISTS (SELECT 1 FROM 今の値 n WHERE n.名 = x.名 AND n.そろえ = x.そろえ)
    AND NOT instr(s, 名) AND NOT (部品 IS NOT NULL AND (instr(s, 'components.' || 部品) OR EXISTS (SELECT 1 FROM 今の値 n WHERE n.名 = x.名)));
CREATE TABLE 則 AS SELECT i, v ->> 'id' AS id, v ->> '対象が空' AS 空, v -> 'want' AS want FROM 事 WHERE 名 = 'rules';
INSERT INTO 外 SELECT 3, i, 0, '規則 ' || id || ' の塊が下書きにない' FROM 則 WHERE id NOT IN (SELECT id FROM 塊);
INSERT INTO 外 SELECT 3, i, 1, '規則 ' || 則.id || ' の見出しが決定の記録と違う' FROM 則 JOIN 塊 USING (id) WHERE 塊.見出し IS NOT (則.want ->> '$[0][0]');
INSERT INTO 外 SELECT 3, i, 2, '規則 ' || id || ' の決まりの対象が空なのに、下書きが「- 決まりの対象:」の行を持つ'
  FROM 則 WHERE 空 AND EXISTS (SELECT 1 FROM 塊の行 r WHERE r.id = 則.id AND r.行 GLOB '- 決まりの対象:*');
-- トークンと番号の由来の行は、組み立てが DESIGN.md に書かない行なので、比べない
INSERT INTO 外 SELECT 3, 則.i, 3 + w.key, '規則 ' || 則.id || ' の行「' || (w.value ->> '$[1]') || '」が下書きにない'
  FROM 則, json_each(則.want) w WHERE w.key > 0 AND 則.id IN (SELECT id FROM 塊) AND NOT regexp('^- (トークン|番号の由来): ', w.value ->> '$[0]')
    AND NOT EXISTS (SELECT 1 FROM 塊の行 r WHERE r.id = 則.id AND r.行 = w.value ->> '$[0]');
-- 消す規則は、番号を使い回さないように、見出しだけを「(消した規則)」で残す
INSERT INTO 外 SELECT 4, i, 0, '消す規則 ' || v || ' の見出しが「(消した規則)」でない' FROM 事 JOIN 塊 ON 塊.id = 事.v WHERE 名 = 'removed' AND NOT regexp('\(消した規則\)\s*$', 塊.見出し);
CREATE TABLE 出典 AS SELECT i, v ->> 'id' AS id, v ->> 'state' AS 状態, coalesce(v ->> 'version', 'undefined') AS 版,
  (SELECT r.v FROM 事 r WHERE r.名 = 'rows' AND instr(r.v, '- ' || (s.v ->> 'id') || ': ') = 1 ORDER BY r.i LIMIT 1) AS 行 FROM 事 s WHERE 名 = 'sources';
INSERT INTO 外 SELECT 5, i, 0, '出典 ' || id || ' の行が ## Sources にない' FROM 出典 WHERE 状態 IS NOT '作り直さない' AND 行 IS NULL;
INSERT INTO 外 SELECT 5, i, 0, '出典 ' || id || ' の version が ' || 版2 || ' でない'
  FROM (SELECT i, id, 行, CASE 状態 WHEN '決定の記録' THEN (SELECT 中身 ->> '$.recordSha' FROM ファイル WHERE 名前 = '記録') ELSE 版 END AS 版2 FROM 出典 WHERE 状態 IS NOT '作り直さない') WHERE 行 IS NOT NULL AND NOT instr(行, 'version: ' || 版2 || ')');
INSERT INTO 外 SELECT 6, i, 0, 'front matter に ' || v || ' がない' FROM 事 WHERE 名 = 'ない';
CREATE VIEW 出す物(名前, 中身) AS SELECT '反映されない', (SELECT json_group_array(m ORDER BY o, i, j) FROM 外);
