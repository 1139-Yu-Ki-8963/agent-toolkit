-- test-data.mjs の inspect の結果の欄と、中止の理由を決める。judgeSync で読む
-- 入力は 元(テストケースの JSON の値)、外れ(形とつながりの外れの字の配列)、道(テストケースの JSON のパス)
-- 字は NUL と片方だけのサロゲートを変えないように、JSON の書き方(-> で取った字)のままつなぐ
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('元'), ('外れ'), ('道');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '元';
CREATE TABLE ID AS SELECT c.key AS i, 元.j -> (c.fullkey || '.ID') AS t FROM 元, json_each(元.j, '$."テストケース"') c
  WHERE json_type(元.j, '$."テストケース"') = 'array' AND c.type = 'object' AND json_type(元.j, c.fullkey || '.ID') = 'text';
CREATE TABLE 根 AS SELECT b.key AS i, 元.j -> b.fullkey AS t FROM 元, json_each(元.j, '$."テストベース"') b
  WHERE json_type(元.j, '$."テストベース"') = 'array' AND b.type = 'text';
-- 中身は、引用符を除いた JSON の字
CREATE TABLE 外れ AS SELECT e.key AS i, substr(f.中身 -> e.fullkey, 2, length(f.中身 -> e.fullkey) - 2) AS 中身 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '外れ';
CREATE TABLE 道 AS SELECT substr(中身, 2, length(中身) - 2) AS 中身 FROM ファイル WHERE 名前 = '道';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '結果', json_object(
    '工程', json((SELECT CASE WHEN json_type(j, '$."工程"') = 'text' THEN j -> '$."工程"' ELSE '""' END FROM 元)),
    '形の問題', json(CASE WHEN EXISTS (SELECT 1 FROM 外れ)
      THEN '"' || (SELECT group_concat(中身, ' / ' ORDER BY i) FROM 外れ WHERE i < 5) || '"' ELSE '"なし"' END),
    'ID', json((SELECT json_group_array(json(t) ORDER BY i) FROM ID)),
    'テストベース', json((SELECT json_group_array(json(t) ORDER BY i) FROM 根)),
    '中止', json(CASE
      WHEN EXISTS (SELECT 1 FROM 外れ) THEN json_object(
        '理由', json('"テストケースの JSON ' || (SELECT 中身 FROM 道) || ' が、shared/テストケース.sql の決めた形と違う(' || (SELECT count(*) FROM 外れ) || ' 件。最初の外れ: ' || (SELECT 中身 FROM 外れ WHERE i = 0) || ')。"'),
        '次', 'designing-black-box-test-cases でテストケースの JSON を作り直し、ユーザーが承認してから、もう一度依頼する。')
      WHEN NOT EXISTS (SELECT 1 FROM ID) THEN json_object(
        '理由', json('"テストケースの JSON ' || (SELECT 中身 FROM 道) || ' のテストケースが 0 件である。"'),
        '次', 'designing-black-box-test-cases でテストケースの JSON を作ってから、もう一度依頼する。')
      ELSE 'null' END));
