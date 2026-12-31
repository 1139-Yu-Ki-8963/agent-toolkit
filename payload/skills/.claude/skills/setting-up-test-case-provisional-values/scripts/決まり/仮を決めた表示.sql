-- 決めた値の一覧から件数を数え、前提条件の仮は決まったが文に決めていない仮が残るテストケースを挙げて、「仮を決めました」を出す(step 8-4)。
-- 入力は 一覧(決めた値の一覧.json。--形 で確かめる)、元(元のテストケースの JSON)、新(新しい版の JSON)、記録:=、HTML:=。書き直さなかった物は 変更なし:=1、記録の変更なし:=1、HTMLの変更なし:=1
-- 案内: {"名": ["一覧"], "読めない": "外れた箇所のファイルを作った step を、もう一度実行する", "形": "外れた箇所のファイルを作った step を、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引数(名前 TEXT);
INSERT INTO 引数 VALUES('一覧のパス'), ('元のパス'), ('新のパス'), ('記録'), ('HTML');
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '一覧のパス') AS 一覧, (SELECT 値 FROM 値 WHERE 名前 = '元のパス') AS 元, (SELECT 値 FROM 値 WHERE 名前 = '新のパス') AS 新, (SELECT 値 FROM 値 WHERE 名前 = '記録') AS 記録, (SELECT 値 FROM 値 WHERE 名前 = 'HTML') AS html,
  CASE WHEN EXISTS (SELECT 1 FROM 値 WHERE 名前 = '変更なし') THEN '(変更なし)' ELSE '' END AS 新の印, CASE WHEN EXISTS (SELECT 1 FROM 値 WHERE 名前 = '記録の変更なし') THEN '(変更なし)' ELSE '' END AS 記録の印, CASE WHEN EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'HTMLの変更なし') THEN '(変更なし)' ELSE '' END AS html印;
CREATE VIEW 読めない(順, 理由, 次) AS
  SELECT 1, '元のテストケースの JSON ' || (SELECT 元 FROM v) || ' を読めない(' || CASE WHEN 値 GLOB 'E[A-Z]*:*' THEN substr(値, 1, instr(値, ':') - 1) ELSE 値 END || ')。', 'step 3-1 を実行したかを確かめてから、もう一度実行する。' FROM 値 WHERE 名前 = '元の誤り'
  UNION ALL SELECT 2, '新しい版のテストケースの JSON ' || (SELECT 新 FROM v) || ' を読めない(' || CASE WHEN 値 GLOB 'E[A-Z]*:*' THEN substr(値, 1, instr(値, ':') - 1) ELSE 値 END || ')。', 'step 7-1 を実行したかを確かめてから、もう一度実行する。' FROM 値 WHERE 名前 = '新の誤り';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 5 個でない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/仮を決めた表示.sql --形 一覧=../references/決めた値の一覧.schema.json 一覧="<決めた値の一覧.json>" 元="<元のテストケースの JSON のパス>" 新="<新しい版の JSON のパス>" 記録:="<決めた記録のパス>" HTML:="<HTML のパス>" の形で、もう一度実行する。', 2
    WHERE EXISTS (SELECT 1 FROM 引数 WHERE 名前 NOT IN (SELECT 名前 FROM 値)) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT * FROM (SELECT '読み込み', 理由, 次, 1 FROM 読めない ORDER BY 順);
CREATE TABLE ケース AS SELECT f.名前 AS 版, t.key AS 順, t.value ->> 'ID' AS id, t.value AS o,
  ifnull(json_array_length(t.value, '$."前提条件"."実施する利用者"."仮の番号"'), 0) + ifnull(json_array_length(t.value, '$."前提条件"."開始する画面"."仮の番号"'), 0) + ifnull(json_array_length(t.value, '$."前提条件"."事前のデータ"."仮の番号"'), 0) AS 仮の数
  FROM ファイル f, json_each(f.中身, '$."テストケース"') t WHERE f.名前 IN ('元', '新');
CREATE VIEW 文 AS SELECT 順, id, o ->> '準備' AS s FROM ケース WHERE 版 = '新' AND json_type(o, '$."準備"') = 'text'
  UNION ALL SELECT k.順, k.id, s.value ->> j.column1 FROM ケース k, json_each(k.o, '$."手順"') s, (VALUES ('手順'), ('期待結果')) j WHERE k.版 = '新' AND json_type(s.value, '$."' || j.column1 || '"') = 'text';
CREATE VIEW 残る AS SELECT k.順, k.id FROM ケース k WHERE k.版 = '新' AND k.仮の数 = 0
  AND (SELECT 仮の数 FROM ケース b WHERE b.版 = '元' AND b.id IS k.id ORDER BY b.順 DESC LIMIT 1) > 0
  AND EXISTS (SELECT 1 FROM ファイル f, json_each(f.中身, '$."今は決めない"') n, 文 WHERE f.名前 = '一覧' AND 文.順 = k.順 AND 文.s REGEXP ('仮-' || n.value || '(?![0-9])'));
CREATE VIEW 件数 AS SELECT (SELECT count(*) FROM ファイル f, json_each(f.中身, '$."決めた値"') d WHERE f.名前 = '一覧' AND d.value ->> '由来' = '今回の答え') AS 今回,
  (SELECT count(*) FROM ファイル f, json_each(f.中身, '$."決めた値"') d WHERE f.名前 = '一覧' AND d.value ->> '由来' = '前の回の決定') AS 前回,
  (SELECT count(*) FROM ファイル f, json_each(f.中身, '$."今は決めない"') WHERE f.名前 = '一覧') AS 保留;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('**仮を決めました**', '- 決めた仮の件数: ' || 今回 || ' 件', '- 今は決めない仮の件数: ' || 保留 || ' 件', '- 前の回の決定を使った仮の件数: ' || 前回 || ' 件',
  '- 前提条件の仮は決まったが、文に決めていない仮が残るテストケース: ' || ifnull((SELECT group_concat(id, '、' ORDER BY 順) FROM 残る), 'なし'),
  '- 新しい版のテストケースの JSON: ' || 新 || 新の印, '- 決めた記録: ' || 記録 || 記録の印, '- テスト仕様書の HTML: ' || html || html印) FROM v, 件数;
