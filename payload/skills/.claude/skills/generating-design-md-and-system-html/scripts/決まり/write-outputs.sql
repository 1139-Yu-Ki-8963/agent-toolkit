-- 一時フォルダの DESIGN.md の下書きを、プロジェクトの DESIGN.md と比べ(compare:=1)、承認のあとに書く(yes:=1)。同じ中身なら書かずに 3。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/write-outputs.sql from:=<一時フォルダ> design:=<DESIGN.md のパス> compare:=1(か yes:=1)
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'from'), '') AS dir,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'design'), '') AS design,
  EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'compare') AS compare,
  EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'yes') AS yes;
CREATE VIEW w AS SELECT v.*, dir || '/DESIGN.mdの下書き.md' AS src, 全文(dir || '/DESIGN.mdの下書き.md') AS draft FROM v;
CREATE VIEW x AS SELECT w.*, 在るか(design) AS found, ifnull(全文(design) = draft, 0) AS same FROM w;
CREATE VIEW 使い方(s) AS SELECT 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/write-outputs.sql" from:="<一時フォルダのパス>" design:="<DESIGN.md のパス>" compare:=1 か yes:=1 の形で、もう一度実行する。';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '知らない引数 ' || CASE WHEN 名前 = '余り' THEN 値 ELSE 名前 END || ' を渡した。', (SELECT s FROM 使い方), 2 FROM 値 WHERE 名前 NOT IN ('from', 'design', 'compare', 'yes', 'スキルのフォルダ')
  UNION ALL SELECT '引数', 'from、design と、compare か yes のどちらか 1 つがそろっていない。', (SELECT s FROM 使い方), 2 FROM v WHERE dir = '' OR design = '' OR compare = yes
  UNION ALL SELECT src, src || ' を読めない。', 'もう一度依頼する。DESIGN.md の下書きは、スキルが作り直す。', 2 FROM w WHERE draft IS NULL
  UNION ALL SELECT design, design || ' を読めない。', 'DESIGN.md の権限を確かめてから、もう一度依頼する。', 1 FROM x WHERE found AND 全文(design) IS NULL
  UNION ALL SELECT design, design || ' を書けない(書く先のフォルダがない)。', 'DESIGN.md の権限を確かめてから、もう一度依頼する。', 2 FROM x WHERE yes AND NOT same AND NOT フォルダか(親(design));
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', CASE WHEN yes AND NOT same THEN json_array(json_object('先', design, '中身', draft)) ELSE '[]' END FROM x
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', 'DESIGN.md の権限を確かめてから、もう一度依頼する。')
  UNION ALL SELECT '表示', json_array(json_object('書き換えの有無', CASE WHEN same THEN '変更なし' ELSE '書く' END, '上書きする DESIGN.md', CASE WHEN found AND NOT same THEN design END) || '') FROM x
  UNION ALL SELECT '終了', CASE WHEN same THEN '3' ELSE '0' END FROM x;
