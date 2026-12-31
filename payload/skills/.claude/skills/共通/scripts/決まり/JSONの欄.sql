-- test-cases.mjs が読む JSON の欄の確かめと、止まる文。入力は 種(値: 場所、突き合わせ、提案、計画、仕分け、利用者の呼び名、読むだけ。提案は突き合わせ.json の提案の欄だけを見る)、道(値: ファイルの道)、誤り(値: 読めないときだけ。誤りの符号か文)、中身(読めたときの JSON)
-- 出す物「判定」は {理由: 止まる文の配列(外れがなければ空), 行: 欄「対応」の使える行の番号}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '種') AS 種, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '誤り') AS 誤り, (SELECT 中身 FROM ファイル WHERE 名前 = '中身') AS j;
CREATE TABLE 要る配列(種 TEXT, 欄 TEXT, 文 TEXT);
INSERT INTO 要る配列 VALUES
  ('突き合わせ', '行', 'に、欄「行」か欄「テストケースの修正の提案」の配列がない'),
  ('突き合わせ', 'テストケースの修正の提案', 'に、欄「行」か欄「テストケースの修正の提案」の配列がない'),
  ('提案', 'テストケースの修正の提案', 'に、欄「テストケースの修正の提案」の配列がない'),
  ('計画', '行', 'に、欄「行」の配列がない'),
  ('仕分け', '行', 'に、欄「行」の配列がない'),
  ('利用者の呼び名', '対応', 'に、欄「対応」の配列がない');
CREATE TABLE 全体の外れ AS
  SELECT 道 || ' を JSON として読めない(' || 誤り || ')' AS 文 FROM a WHERE 誤り IS NOT NULL
  UNION ALL SELECT 道 || ' に、欄「テストケースの JSON」の値がない' FROM a
    WHERE 誤り IS NULL AND 種 = '場所' AND NOT (coalesce(json_type(j, '$."テストケースの JSON"'), '') = 'text' AND NOT 空か(j ->> '$."テストケースの JSON"'))
  UNION ALL SELECT DISTINCT a.道 || ' ' || r.文 FROM a JOIN 要る配列 r ON r.種 = a.種
    WHERE a.誤り IS NULL AND coalesce(json_type(a.j, '$."' || r.欄 || '"'), '') <> 'array';
-- 欄「対応」の 1 行は、空でない字の「呼び名」と、空でない字か、空でない字だけの 1 件以上の配列の「役割」を持つ
CREATE TABLE 対応 AS SELECT b.key AS n, b.fullkey AS 道, a.j AS j, a.道 AS ファイル FROM a, json_each(a.j, '$."対応"') b
  WHERE a.種 = '利用者の呼び名' AND NOT EXISTS (SELECT 1 FROM 全体の外れ);
CREATE TABLE 対応の合否 AS SELECT n, ファイル,
  coalesce(json_type(j, 道 || '."呼び名"') = 'text' AND NOT 空か(j ->> (道 || '."呼び名"')), 0)
  AND CASE WHEN coalesce(json_type(j, 道 || '."役割"'), '') = 'array'
    THEN json_array_length(j, 道 || '."役割"') > 0 AND NOT EXISTS (SELECT 1 FROM json_each(j, 道 || '."役割"') x WHERE x.type <> 'text' OR 空か(x.value))
    ELSE coalesce(json_type(j, 道 || '."役割"') = 'text' AND NOT 空か(j ->> (道 || '."役割"')), 0) END AS ok
  FROM 対応;
CREATE VIEW 出す物(名前, 中身) AS SELECT '判定', json_object(
  '理由', json((SELECT json_group_array(文) FROM (
    SELECT 文 FROM 全体の外れ
    UNION ALL SELECT * FROM (SELECT ファイル || ': 対応[' || n || '] の欄「呼び名」か欄「役割」が空か文字列でない' FROM 対応の合否 WHERE NOT ok ORDER BY n)))),
  '行', json((SELECT json_group_array(n) FROM (SELECT n FROM 対応の合否 WHERE ok ORDER BY n))));
