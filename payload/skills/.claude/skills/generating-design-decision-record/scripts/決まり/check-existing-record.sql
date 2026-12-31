-- 目的: step 3-3 で、プロジェクトの直下に DESIGN.mdの決定の記録.json があるとき、読む直前に、形のファイル(../共通/references/DESIGN.mdの決定の記録.schema.json)で確かめる(前の決定の引き継ぎが、形の違う項目を黙って落とさないため)。ファイルがないときは、前の決定がないものとして、何もせずに終わる。前の記録が指す番号は、前の画面の見た目の現状調査結果の番号なので、今の画面の見た目の現状調査結果とのつながりは、ここでは確かめない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/check-existing-record.sql プロジェクト:="<プロジェクトのフォルダ>"
-- 書くもの: なし(標準出力に JSON の 1 行({"記録": あるか、"値": 件数、"部品": 件数}))
-- 終了コード: 0 は読める(記録がないときを含む)。1 は読めない項目がある。2 は呼び出しの誤りか、記録を読めない
-- 字を守る
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = 'プロジェクト'), '') AS project;
CREATE VIEW 記録 AS SELECT rtrim(project, '/') || '/DESIGN.mdの決定の記録.json' AS file FROM 引数;
-- 前の版の記録は、欄の名前「役割」を「値の使いみち」に読み替え、番号を付けてから確かめる。先頭に BOM を持つ記録は、「読めない」の外れにする
CREATE TABLE 前 AS SELECT file, skill, j, iif(json_type(j) = 'object', 決まりの結果(skill || '/../共通/scripts/決まり/記録に番号を付ける.sql', json_object('記録', json_object('値', file)), '') -> '$.出す物', NULL) AS r
  FROM (SELECT file, 読み解く(全文(file)) AS j, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS skill FROM 記録, 引数 WHERE project <> '');
CREATE TABLE 読み替え AS SELECT iif(json_type(j, '$.値') = 'array', json_set(j, '$.値', json((SELECT json_group_array(iif(e.type = 'object', iif(json_type(o, '$.役割') IS NOT NULL AND json_type(o, '$.値の使いみち') IS NULL, json_set(json_remove(o, '$.役割'), '$.値の使いみち', o -> '役割'), json(o)), e.value) ORDER BY e.key)
    FROM (SELECT key, type, value, iif(type = 'object', value, '{}') AS o FROM json_each(j, '$.値')) e))), j) AS j FROM (SELECT iif(r ->> '古い', r -> '番号を付けた記録', j) AS j FROM 前 WHERE r IS NOT NULL);
-- 元の版の行は、欄の名前が NUL の手前で切れ、理由は全部が残る。NUL の字は「字を守る」が替えた字で探す
CREATE TABLE 行 AS SELECT l.key AS i, substr(iif(instr(l.value, 読み解く('["\u0000"]') ->> 0), substr(l.value, 1, instr(l.value, 読み解く('["\u0000"]') ->> 0) - 1) || substr(l.value, instr(l.value, 読み解く('["\u0000"]') ->> 0) + instr(substr(l.value, instr(l.value, 読み解く('["\u0000"]') ->> 0)), ': ') - 1), l.value), 1, 120) AS l FROM (SELECT CASE WHEN JSONの誤り(file) IS NOT NULL THEN json_array('確かめる JSON ' || file || ' を読めない(' || JSONの誤り(file) || ')。直し方: パスと JSON の書き方を確かめる')
    WHEN r IS NOT NULL THEN 形の外れ(形, file, (SELECT j FROM 読み替え)) -> '$.lines' WHEN j IS NOT NULL THEN 形の外れ(形, file) -> '$.lines' ELSE '[]' END AS s FROM (SELECT *, skill || '/references/DESIGN.mdの決定の記録.schema.json' AS 形 FROM 前)), json_each(s) l;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/check-existing-record.sql の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/check-existing-record.sql" プロジェクト:="<プロジェクトのフォルダ>" の形で、もう一度実行する。', 2 FROM 引数
    WHERE project = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT file, file || ' を読めない(' || 読めない理由(file) || ')。', 'そのファイルの権限を確かめてから、もう一度依頼する。', 2 FROM 記録 WHERE 読めない理由(file) IS NOT NULL
  UNION ALL SELECT file, file || ' の ' || (SELECT count(*) FROM 行) || ' 件が、形のファイルと合わない(' || (SELECT l FROM 行 WHERE i = 0) || ')。', 'その項目を、標準エラーの直し方のとおりに直すか、前の決定を引き継がないときは、そのファイルを移してから、もう一度依頼する。', 1 FROM 記録 WHERE EXISTS(SELECT 1 FROM 行);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(json_object('記録', json(iif(在るか(file), 'true', 'false')),
    '値', ifnull((SELECT json_array_length(j, '$.値') FROM 読み替え), 0), '部品', ifnull((SELECT json_array_length(j, '$.部品') FROM 読み替え), 0)) || '') FROM 記録;
