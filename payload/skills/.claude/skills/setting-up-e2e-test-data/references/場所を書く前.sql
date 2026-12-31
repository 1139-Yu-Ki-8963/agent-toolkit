-- test-data.mjs の place が judgeSync で読む。入力は 元(元のテストケースの JSON の値)
-- 欄「工程」は、場所の JSON のフォルダの名前になるので、空でなく、パスの区切りを持たない字だけを通す
-- 出す物「前の行」は、前提条件の字が、別の行の ID か「前の行」を書く行の番号(違反にせず、提案にする)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('元');
CREATE TABLE 工程 AS SELECT json_type(中身, '$."工程"') AS 型, 表示(中身 -> '$."工程"') AS 字 FROM ファイル WHERE 名前 = '元';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', '元の JSON の欄「工程」が、単体、結合、総合のどれでもない', 'designing-black-box-test-cases で作り直し、ユーザーが承認してから、もう一度依頼してもらう', 2
    FROM 工程 WHERE ifnull(型, '') <> 'text' OR 字 = '' OR 字 REGEXP '[/\\]';
CREATE TABLE 行 AS SELECT x.key AS i, x.value AS o FROM ファイル f,
  json_each(CASE WHEN json_type(f.中身, '$."テストケース"') = 'array' THEN f.中身 -> '$."テストケース"' ELSE '[]' END) x
  WHERE f.名前 = '元' AND x.type = 'object';
CREATE TABLE 前提の字 AS SELECT 行.i, 表示(行.o -> p.column1) AS 字 FROM 行,
  (VALUES ('$."前提条件"."実施する利用者"."役割"'), ('$."前提条件"."開始する画面"."名前"'), ('$."前提条件"."事前のデータ"."内容"')) p
  WHERE json_type(行.o, p.column1) = 'text';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '前の行', json_object('文', '前提条件が前の行を指している', '行',
    json((SELECT json_group_array(i) FROM (SELECT DISTINCT i FROM 前提の字 WHERE 字 REGEXP '([A-Za-z]+-[0-9]+|前の行)' ORDER BY i))));
