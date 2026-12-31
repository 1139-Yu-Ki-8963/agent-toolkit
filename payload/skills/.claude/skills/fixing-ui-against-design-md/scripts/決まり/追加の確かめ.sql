-- 目的: append-skip-list.mjs が追加する件を、直さないと決めた箇所の一覧に書いてよいかの合否と、止まる文と、外れの行を決める。件を作る前の、直しの案が欄 skip_rows を持つかと、指摘の一覧を読めるかと、skip_rows の番号が指摘の一覧にあるかの合否も決める
-- 引数: 材料。欄の確かめでは(道=直しの案のパス、skip_rowsがない)、一覧の確かめでは(一覧=指摘の一覧のパス、読めない、次=次にすること)、番号の確かめでは(一覧=指摘の一覧のパス、番号=[{番号, ある}])、書く前の確かめでは(DESIGN.md のパス、DESIGNがある、形の外れの行、つながりの外れの行、書く前の中身の引用の外れの行、今の中身の引用の外れの行)。つながりと引用の合否は、shared/つながり.sql と shared/引用.sql が先に決める
-- 終了コード: 2 は、欄がないか、一覧を読めないか、番号が一覧にない。1 は、外れの行が 1 件以上
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 元 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
-- 外れの行は、形、DESIGN.md かつながり、書く前の引用、今の引用の順に並べる
CREATE VIEW 外れ(組, 順, 行) AS
  SELECT 1, key, value FROM 元, json_each(元.j -> '$."形"')
  UNION ALL SELECT 2, 0, '/: DESIGN.md(' || coalesce(j ->> '$."DESIGN"', '指摘の一覧の DESIGN.md のパス') || ')がない。直し方: プロジェクトのフォルダを確かめる' FROM 元 WHERE j ->> '$."DESIGNがある"' = 0
  UNION ALL SELECT 2, key, value FROM 元, json_each(元.j -> '$."つながり"')
  UNION ALL SELECT 3, key, value FROM 元, json_each(元.j -> '$."書く前"')
  UNION ALL SELECT 4, key, value FROM 元, json_each(元.j -> '$."今"');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', (j ->> '$."道"') || ' が、欄「skip_rows」を持たない。', 'step 3-2 から、もう一度返事をする。', 2 FROM 元 WHERE j ->> '$."skip_rowsがない"'
  UNION ALL SELECT '', '指摘の一覧 ' || (j ->> '$."一覧"') || ' を読めないか、JSON として読めない。', j ->> '$."次"', 2 FROM 元 WHERE j ->> '$."読めない"'
  UNION ALL SELECT '', '追加する件が、直さないと決めた箇所の一覧の形かつながりの確かめに外れた(' || count(*) || ' 件)。', '標準エラーの外れの行を確かめ、プロジェクトのフォルダと指摘の一覧が合うかを確かめてから、もう一度返事をする。', 1 FROM 外れ HAVING count(*) > 0
  UNION ALL SELECT '', 文, 'step 3-2 から、もう一度返事をする。', 2 FROM (SELECT '直しの案の skip_rows の番号 ' || (e.value ->> '$."番号"') || ' が、指摘の一覧 ' || (元.j ->> '$."一覧"') || ' にない。' AS 文 FROM 元, json_each(元.j -> '$."番号"') e WHERE e.value ->> '$."ある"' = 0 ORDER BY e.key LIMIT 1);
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(行) FROM (SELECT 行 FROM 外れ ORDER BY 組, 順));
