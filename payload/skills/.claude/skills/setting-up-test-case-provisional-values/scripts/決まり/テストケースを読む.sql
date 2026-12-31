-- テストケースの JSON から、仮の件数、未決の件数、決めた仮の番号、仮ごとのテストケースの ID を数え、元ファイルのハッシュを一時フォルダに書く(step 3-2)。
-- 入力は テスト=<テストケースの JSON> 一時:=<一時フォルダ>。終了は 0、1(読めない、節が配列でない、書けない)、2(引数)、5(未決の仮が 0 件)
-- 先に: 仮の共通.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'テストのパス') AS p, (SELECT 値 FROM 値 WHERE 名前 = '一時' AND 値 <> '') AS 一時,
  ifnull((SELECT json_type(j, '$."節"."仮に決めた点"') = 'array' FROM テスト), 0) AS 配列;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が足りない' AS 理由, '<テストケースの JSON> <一時フォルダ> を渡す' AS 直し方, 2 AS 終了 FROM v WHERE p IS NULL OR 一時 IS NULL
  UNION ALL SELECT 2, 道, 理由, 次, 1 FROM 読めない WHERE 名 = 'テスト'
  UNION ALL SELECT 3, 一時, '一時フォルダがない: ' || 一時, '一時フォルダの道を確かめて、もう一度実行する', 1 FROM v WHERE NOT フォルダか(一時)) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 一時 || '/元のハッシュ.json', 'json', json_object('版', '1', '元のハッシュ', ハッシュ(p)))) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダの権限を確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '後で中止', CASE WHEN NOT 配列 THEN json_object('理由', '節「仮に決めた点」が配列でない', '次', 'テストケースの JSON の形を確かめる', '終了', 1)
    WHEN NOT EXISTS (SELECT 1 FROM 仮の行 WHERE 決めた = 0) THEN json_object('理由', '未決の仮が 0 件', '次', '決める仮がないので、このスキルの作業は要らない', '終了', 5)
    ELSE 'null' END FROM v
  UNION ALL SELECT '表示', CASE WHEN 配列 THEN json_array('' || json_patch(
    CASE WHEN (SELECT json_type(j, '$."工程"') FROM テスト) IS NULL THEN '{}' ELSE json_object('工程', json((SELECT json(j -> '$."工程"') FROM テスト))) END,
    json_object('仮の件数', (SELECT count(*) FROM 仮の行), '未決の件数', (SELECT count(*) FROM 仮の行 WHERE 決めた = 0),
      '決めた仮の番号', json((SELECT json_group_array(json(r -> '$."番号"') ORDER BY 順) FROM 仮の行 WHERE 決めた)),
      '仮ごとのテストケース', json((SELECT json_group_object('' || n.番号, json((SELECT json_group_array(u.id ORDER BY u.id, u.順) FROM 使う u WHERE u.番号 = n.番号)) ORDER BY n.番号) FROM 番号たち n))))) ELSE json_array() END FROM v;
