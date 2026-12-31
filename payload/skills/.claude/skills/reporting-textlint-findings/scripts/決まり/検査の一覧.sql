-- 目的: 検査対象から、検査する md の一覧と、レポートのパスを決める(step 2-2、2-3)。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/検査の一覧.sql" 対象:=<md ファイルかフォルダのパス> [出力先:=<フォルダのパス>]
-- 出力先を渡さないときは、検査対象だけを確かめ、md の一覧だけを出す(step 2-2。出力先を聞く前に使う)
-- フォルダの下は、全階層の *.md を名前の順に挙げる。node_modules の下は除く。フォルダは作らない
-- 終了コード: 0 は決めた。2 は引数の誤り。3 は検査対象がないか、md が 1 つもない。4 は出力先がフォルダでない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('対象');
CREATE TABLE 入 AS SELECT 解く((SELECT 値 FROM 値 WHERE 名前 = '対象' AND 値 <> '')) AS 対象, 解く((SELECT 値 FROM 値 WHERE 名前 = '出力先' AND 値 <> '')) AS 出力先, strftime('%Y%m%d-%H%M%S', 'now', 'localtime') AS 時;
CREATE TABLE md AS
  SELECT 対象 AS 道 FROM 入 WHERE ファイルか(対象) AND 対象 GLOB '*.md'
  UNION ALL SELECT 道(対象, e.value) FROM 入, json_each(CASE WHEN フォルダか(対象) THEN 一覧(対象, 1) ELSE '[]' END) e
    WHERE e.value GLOB '*.md' AND '/' || replace(e.value, '\', '/') NOT GLOB '*/node_modules/*' AND ファイルか(道(対象, e.value));
CREATE VIEW 名(名) AS SELECT CASE WHEN ファイルか(対象) THEN substr(名前(対象), 1, length(名前(対象)) - 3) ELSE 名前(対象) END FROM 入;
CREATE VIEW 先(道) AS SELECT CASE WHEN 在るか(p || substr(時, 1, 13) || '.html') THEN p || 時 ELSE p || substr(時, 1, 13) END || '.html' FROM (SELECT 時, 道(出力先, 名 || '-textlint-') AS p FROM 入, 名);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '対象か出力先のパスがない', '対象:=<パス> 出力先:=<パス> の形で、もう一度実行する', 2 FROM 入 WHERE 対象 IS NULL OR (出力先 IS NULL AND EXISTS (SELECT 1 FROM 値 WHERE 名前 = '出力先'))
  UNION ALL SELECT 対象, '検査対象 ' || 対象 || ' がない', '検査する md ファイルまたはフォルダのパスを確かめる', 3 FROM 入 WHERE NOT 在るか(対象)
  UNION ALL SELECT 対象, '検査対象 ' || 対象 || ' に md が 1 つもない', '検査する md ファイルまたはフォルダのパスを確かめる', 3 FROM 入 WHERE 在るか(対象) AND NOT EXISTS (SELECT 1 FROM md)
  UNION ALL SELECT 出力先, '出力先 ' || 出力先 || ' がフォルダでない', 'レポートを書くフォルダのパスを確かめる', 4 FROM 入 WHERE 在るか(出力先) AND NOT フォルダか(出力先);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(CASE WHEN 出力先 IS NULL THEN json_object('md の一覧', json(一覧)) ELSE json_object('md の一覧', json(一覧), 'レポートのパス', (SELECT 道 FROM 先)) END) FROM 入, (SELECT json_group_array(道 ORDER BY 道) AS 一覧 FROM md);
