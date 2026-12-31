-- make-items.js が、ふだんの 1 行を取る途中で止まる条件と、入れ子の項目の名前を決める決まり。問題は判定の順に並び、make-items.js は先頭の 1 件の理由で止まる
-- 入力: 値 段(次のどれか)と、段ごとの材料(値を 1 つ入れた配列)
--   対象: 道([target.json の route]。読めないときは空の配列)
--   データの道: 道([target.json の dataFile])
--   並び: 並び([ふだんのデータの JSON の中身])、値 道(ふだんのデータのファイル)
--   応答の並び: 並び([API の応答の、行の所の値])、所([measure.json の api.rows])
--   名前: 名(vm で読んだファイルの、行の配列の名前の配列)、変数([target.json の dataVar])、値 道(ふだんのデータのファイル)
--   一式の行: 一式([kit-rows.json の中身])、欄の誤り([中身の欄を読めないときの誤りの文。読めるときは null])。欄を読めないときは、場所を「失敗」にして返す
--   入れ子: 記入([items-facts.json の中身。読めないときは null])、読めた([items-facts.json を読めたか。読めないときは、入れ子を数えずに先へ進む])、行([ふだんの 1 行])。出す物「入れ子」に、名前に . がある項目と、ふだんの 1 行の値がオブジェクトか配列の項目の名前を、記入の順に返す
--   次の段は、値 段と、事実(段ごとの欄を持つ 1 つの物)。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替えて渡す
--     中止(中止の表示を決める): 種(対象、行、入れ子、決まらない)、keys(--keys か)、見出しの数(記入の otherHeadings の件数)、理由、想定外(決まりの外の誤りか)、名(入れ子の項目の名前)、終了(決まりが決めた終了コード。ないときは 2)。出す物「中止」に {出力, 誤り, 終了}(標準出力と標準エラーに書く字と、終了コード)を返す
--     読めない: 名(ファイル)、何(JSON、型、vm、読み)、誤り(読めないときの文の 1 行目)
--     行の配列: 変数([vm で読んだ値の { 長さ, 要素 }。配列でない値は {}])。出す物「行の配列」に、1 件以上のオブジェクトだけの配列の番号を返す
--     最初の行: 行(項目の候補を取る最初の行。中身は空にして渡す。ないときは欄がない)
--     決まらない: 行([出す行])。「決まらない」の行があれば、終了 6 で、その行をつないだ理由を返す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 事(j) AS SELECT 中身 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 段(段) AS SELECT 値 FROM 値 WHERE 名前 = '段';
CREATE VIEW 材(名, v, 型) AS SELECT 名前, 中身 -> '$[0]', json_type(中身, '$[0]') FROM ファイル;
CREATE VIEW 変数(v, 型, ある) AS SELECT v, 型, 型 NOT IN ('null', 'false') AND NOT (型 IN ('integer', 'real') AND v ->> '$' = 0) AND NOT (型 = 'text' AND v ->> '$' = '') FROM 材 WHERE 名 = '変数';
CREATE VIEW 名(順, 名) AS SELECT n.key, n.value FROM ファイル, json_each(中身) n WHERE 名前 = '名';
CREATE VIEW 決まらない行(理由) AS SELECT group_concat(l.value, '、' ORDER BY l.key) FROM 段, 事, json_each(j, '$."行"') l WHERE 段 = '決まらない' AND substr(l.value, 1, 7) = '決まらない: ';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '決まらない', 理由, NULL, 6 FROM 決まらない行 WHERE 理由 IS NOT NULL
  UNION ALL SELECT 段, 理由, NULL, 2 FROM (
  SELECT 1 AS 順, 段, (j ->> '$."名"') || CASE j ->> '$."何"' WHEN 'JSON' THEN ' を JSON として読めない' WHEN '読み' THEN ' を読めない(' || (j ->> '$."誤り"') || ')' WHEN '型' THEN ' の型を除けない(' || (j ->> '$."誤り"') || ')' ELSE ' を vm で読めない(' || (j ->> '$."誤り"') || ')' END AS 理由 FROM 段, 事 WHERE 段 = '読めない'
  UNION ALL
  SELECT 1 AS 順, 段, 'target.json を読めないか、route が ブラウザ側、DB、API のどれでもない' AS 理由 FROM 段 WHERE 段 = '対象' AND NOT EXISTS (SELECT 1 FROM 材 WHERE 名 = '道' AND 型 = 'text' AND v ->> '$' IN ('ブラウザ側', 'DB', 'API'))
  UNION ALL SELECT 1, 段, 'target.json に dataFile がない' FROM 段 WHERE 段 = 'データの道' AND NOT EXISTS (SELECT 1 FROM 材 WHERE 名 = '道' AND 型 = 'text')
  UNION ALL SELECT 1, 段, iif(段 = '並び', (SELECT 値 FROM 値 WHERE 名前 = '道') || ' が、オブジェクトの行の並びでない(1 件のオブジェクトか、行が 0 件)', 'api-sample.json の ' || COALESCE((SELECT v ->> '$' FROM 材 WHERE 名 = '所' AND 型 = 'text' AND v ->> '$' <> ''), '先頭') || ' に、オブジェクトの行の並びがない') FROM 段 WHERE 段 IN ('並び', '応答の並び')
    AND NOT EXISTS (SELECT 1 FROM 材 WHERE 名 = '並び' AND 型 = 'array' AND json_array_length(v) > 0 AND NOT EXISTS (SELECT 1 FROM json_each(v) r WHERE r.type <> 'object'))
  UNION ALL SELECT 1, 段, (SELECT 値 FROM 値 WHERE 名前 = '道') || ' に、行の配列 ' || iif(型 = 'true', 型, v ->> '$') || ' がない' FROM 段, 変数 WHERE 段 = '名前' AND ある AND NOT (型 = 'text' AND v ->> '$' IN (SELECT 名 FROM 名))
  UNION ALL SELECT 2, 段, (SELECT 値 FROM 値 WHERE 名前 = '道') || ' の行の配列が 1 つに決まらない(' || COALESCE((SELECT group_concat(名, '、' ORDER BY 順) FROM 名), 'なし') || ')' FROM 段, 変数 WHERE 段 = '名前' AND NOT ある AND (SELECT count(*) FROM 名) <> 1
  UNION ALL SELECT 0, '失敗', v ->> '$' FROM 段, 材 WHERE 段 = '一式の行' AND 名 = '欄の誤り' AND 型 = 'text'
  UNION ALL SELECT 1, 段, 'kit-rows.json の row が、行のオブジェクトでない' FROM 段, 材 WHERE 段 = '一式の行' AND 名 = '一式' AND json_type(v, '$.row') IS NOT 'object'
  UNION ALL SELECT 2, 段, 'kit-rows.json の built が true か false でない' FROM 段, 材 WHERE 段 = '一式の行' AND 名 = '一式' AND COALESCE(json_type(v, '$.built'), '') NOT IN ('true', 'false')
  UNION ALL SELECT 3, 段, 'kit-rows.json の columns が、列ごとの { nullable, primaryKey } の真偽でない' FROM 段, 材 WHERE 段 = '一式の行' AND 名 = '一式'
    AND (json_type(v, '$.columns') IS NOT 'object' OR EXISTS (SELECT 1 FROM json_each(v, '$.columns') c WHERE c.type <> 'object' OR COALESCE(json_type(c.value, '$.nullable'), '') NOT IN ('true', 'false') OR COALESCE(json_type(c.value, '$.primaryKey'), '') NOT IN ('true', 'false')))
  UNION ALL SELECT 1, 段, '最初の行がオブジェクトでない' FROM 段, 事 WHERE 段 = '最初の行' AND json_type(j, '$."行"') IS NOT 'object'
  ORDER BY 順);
CREATE VIEW 入れ子(順, 名) AS SELECT min(i.key), i.value ->> '$.name' FROM 段, 材 f, json_each(iif(json_type(f.v, '$.items') = 'array', f.v -> '$.items', '[]')) i
  WHERE 段 = '入れ子' AND f.名 = '記入' AND f.型 = 'object' AND EXISTS (SELECT 1 FROM 材 WHERE 名 = '読めた' AND 型 = 'true') AND iif(i.type = 'object', json_type(i.value, '$.name'), NULL) = 'text'
    AND (instr(i.value ->> '$.name', '.') OR EXISTS (SELECT 1 FROM 材 r, json_each(r.v) k WHERE r.名 = '行' AND k.key = i.value ->> '$.name' AND k.type IN ('object', 'array')))
  GROUP BY 2;
CREATE VIEW 行の配列(順) AS SELECT v.key FROM 段, 事, json_each(j, '$."変数"') v
  WHERE 段 = '行の配列' AND (v.value ->> '$."長さ"') > 0 AND NOT EXISTS (SELECT 1 FROM json_each(v.value, '$."要素"') e WHERE e.type <> 'object');
-- 中止の表示の、前置きと、ユーザーが次にすること。場面は、項目の候補(keys)、項目の記入(items)、項目にしない見出しの記入(headings)
CREATE TABLE 中止の次(場面 TEXT, 前置き TEXT, 次 TEXT, 決まらない次 TEXT);
INSERT INTO 中止の次 VALUES
  ('keys', '項目の候補を取れない', 'ふだんのデータのファイルか、API の応答か、ふだんの 1 行を読むテストの結果を確かめてから、もう一度実行する', NULL),
  ('items', '項目の型の一覧を作れない', '項目を 1 段の値にした行の並びのデータを持つ画面のパスを確かめてから、もう一度実行する', 'その行が挙げた項目の事実を、対象のファイルと references/問いの例.md で確かめて書き直してから、もう一度実行する'),
  ('headings', '項目にしない見出しを確かめられない', '理由の行が挙げたファイルを確かめてから、もう一度実行する', 'その行が挙げた項目にしない見出しを、対象のファイルと、測るテストの失敗の見出しで確かめてから、もう一度実行する');
CREATE VIEW 中止の元 AS SELECT j ->> '$."種"' AS 種, j ->> '$."keys"' AS keys, iif(j ->> '$."keys"', 'keys', iif(j ->> '$."見出しの数"', 'headings', 'items')) AS 場面,
    iif(j ->> '$."種"' = '入れ子', 'ふだんのデータに入れ子の項目(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(j, '$."名"')) || ')がある', j ->> '$."理由"') AS 理由,
    j ->> '$."想定外"' AS 想定外, coalesce(j ->> '$."終了"', 2) AS 終了
  FROM 段, 事 WHERE 段 = '中止';
CREATE VIEW 中止の表示 AS SELECT
    iif(m.種 = '行', '止まる: ふだんの 1 行を取れない(' || m.理由 || ')' || char(10), '') AS 出力,
    CASE m.種
      WHEN '対象' THEN '失敗: ' || m.理由 || char(10) || '理由: ' || (SELECT 前置き FROM 中止の次 WHERE 場面 = iif(m.keys, 'keys', 'items')) || '(' || m.理由 || ')' || char(10) || 'ユーザーが次にすること: 理由の行が挙げたファイルを確かめてから、もう一度実行する'
      WHEN '行' THEN iif(m.想定外, '失敗: ' || m.理由 || char(10), '') || '理由: ' || n.前置き || '(ふだんの 1 行を取れない(' || m.理由 || '))' || char(10) || 'ユーザーが次にすること: ' || n.次
      WHEN '入れ子' THEN '理由: ' || m.理由 || char(10) || 'ユーザーが次にすること: ' || (SELECT 次 FROM 中止の次 WHERE 場面 = 'items')
      ELSE '理由: ' || m.理由 || char(10) || 'ユーザーが次にすること: ' || n.決まらない次
    END || char(10) AS 誤り, m.終了
  FROM 中止の元 m JOIN 中止の次 n USING (場面);
CREATE VIEW 出す物(名前, 中身) AS SELECT '中止', (SELECT json_object('出力', 出力, '誤り', 誤り, '終了', 終了) FROM 中止の表示)
  UNION ALL SELECT '入れ子', (SELECT json_group_array(名 ORDER BY 順) FROM 入れ子)
  UNION ALL SELECT '行の配列', (SELECT json_group_array(順 ORDER BY 順) FROM 行の配列);
