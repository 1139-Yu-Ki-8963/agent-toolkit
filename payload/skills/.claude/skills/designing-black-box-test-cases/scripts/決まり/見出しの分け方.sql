-- シナリオの JSON の見出しの一覧(節.読んだ範囲.見出しの分け方)と行の範囲から、結合と総合の「見出しの分け方」の途中の結果を書く(step 3-1)
-- 入力は 元=<シナリオの JSON のパス> 出力:=<途中の結果の JSON を書くパス>。終了は 0、1(読めない、行の範囲がない、書けない)、2(引数)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '元のパス') AS src, (SELECT 値 FROM 値 WHERE 名前 = '出力' AND 値 <> '') AS out,
  ifnull((SELECT json_type(中身, '$."節"."読んだ範囲"') = 'object' FROM ファイル WHERE 名前 = '元'), 0) AS 範囲がある,
  (SELECT json_type(中身, '$."節"."読んだ範囲"."見出しの分け方"') FROM ファイル WHERE 名前 = '元') AS 型;
CREATE VIEW 行 AS SELECT e.key AS i, e.value AS r FROM ファイル f, json_each(f.中身, '$."節"."読んだ範囲"."見出しの分け方"') e WHERE f.名前 = '元' AND json_type(f.中身, '$."節"."読んだ範囲"."見出しの分け方"') = 'array';
CREATE VIEW 出 AS SELECT i, r ->> '$."分け方"' AS 分け方, json_patch('{}', json_object('ファイル', r ->> '$."ファイル"', '見出し', r ->> '$."見出し"', '本文の行の範囲', r ->> '$."行の範囲"', '分け方', r ->> '$."分け方"',
    '参照の種類', CASE WHEN r ->> '$."分け方"' = '参照' AND r ->> '$."決め手になった文"' = '対象の名前も、リンクのつながりもない' THEN '指されていない参照' ELSE 'なし' END, '決め手になった文', r ->> '$."決め手になった文"')) AS o FROM 行;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が、元=<シナリオの JSON のパス> 出力:=<途中の結果の JSON を書くパス> の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了 FROM v
    WHERE src IS NULL OR out IS NULL OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, src, src || ' から見出しの一覧を読めない(' || CASE WHEN 値 GLOB 'E[A-Z]*:*' THEN substr(値, 1, instr(値, ':') - 1) ELSE 値 END || ')', 'シナリオの JSON のパスを確かめてから、もう一度実行する', 1 FROM v, 値 WHERE 名前 = '元の誤り'
  UNION ALL SELECT 3, src, src || ' から見出しの一覧を読めない(節.読んだ範囲 がない)', 'シナリオの JSON のパスを確かめてから、もう一度実行する', 1 FROM v WHERE NOT 範囲がある
  UNION ALL SELECT 4, src, src || ' に見出しの一覧(節.読んだ範囲.見出しの分け方)がない', 'designing-business-flow-test-scenarios でシナリオを作り直してから、もう一度実行する', 1 FROM v WHERE ifnull(型, '') <> 'array'
  UNION ALL SELECT 5, src, src || ' の節「読んだ範囲」の欄「見出しの分け方」に、行の範囲がない(古い版で作ったシナリオの JSON)', 'designing-business-flow-test-scenarios でシナリオを作り直してから、もう一度実行する', 1 FROM v
    WHERE EXISTS (SELECT 1 FROM 行 WHERE ifnull(r ->> '$."行の範囲"', '') IN ('', 0))) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', out, 'json', json_object('版', '1', 'step', '3-1', '対象の名前', 'なし', '範囲の見出しが0件か', CASE WHEN EXISTS (SELECT 1 FROM 出 WHERE 分け方 = '範囲') THEN 'いいえ' ELSE 'はい' END,
    '見出しの分け方', json((SELECT json_group_array(json(o) ORDER BY i) FROM 出))))) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', 'OS の一時フォルダに書けるかを確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '表示', json_array('書いた: ' || out || '(見出し ' || (SELECT count(*) FROM 出) || ' 件)') FROM v;
