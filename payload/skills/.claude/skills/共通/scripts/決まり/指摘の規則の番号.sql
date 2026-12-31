-- 目的: 指摘の一覧の規則の番号が DESIGN.md にあるかの外れの行を作る(合否は shared/つながり.sql が決める)。外れの行の DESIGN.md のパスは、つながりの一覧の名前 DESIGN.md に戻す
-- 使い方: 表の手順 {"SQL": "../../共通/scripts/決まり/指摘の規則の番号.sql", "渡す": {"design": <DESIGN.md のパス>, "target": <指摘の一覧のパス>, "中身": <指摘の一覧の中身>}}
-- 出力: linked は外れの行の配列(合うときは空)
CREATE TABLE 入 AS SELECT 解く((SELECT 中身 ->> '$' FROM 値 WHERE 名前 = 'design')) AS design, (SELECT 中身 ->> '$' FROM 値 WHERE 名前 = 'target') AS target,
  (SELECT 中身 FROM 値 WHERE 名前 = '中身') AS 中身;
CREATE TABLE 一覧 AS SELECT json_object('つながり', json_group_array(json(CASE WHEN l.value ->> '$."先のファイル"' = 'DESIGN.md' THEN json_set(l.value, '$."先のファイル"', design) ELSE l.value END) ORDER BY l.key)) AS j
  FROM 入, json_each(全文(道(道(スキルのフォルダ(), 'references'), '指摘の一覧.つながり.json')), '$."つながり"') l;
CREATE TABLE 結果 AS SELECT 決まりの結果(道(道(道(スキルのフォルダ(), 'scripts'), 'shared'), 'つながり.sql'),
  json_object('一覧', json_object('中身', json((SELECT j FROM 一覧))), '中身', json_object('中身', json(中身))), 親(target)) AS r FROM 入;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'linked', json_group_array(replace((p.value ->> '$."場所"') || ': ' || (p.value ->> '$."理由"') || '。直し方: ' || (p.value ->> '$."直し方"'), design, 'DESIGN.md') ORDER BY p.key)
  FROM 入, json_each((SELECT r FROM 結果), '$."問題"') p;
