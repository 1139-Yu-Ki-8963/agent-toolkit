-- 形の外れを、直し方が分かる件に絞り、日本語の文にする。入力「外れ」は 形の制約が返す外れの配列 [{種, 場, 形, 限, i, j, 文}](種は keyword、場は instancePath、形は schemaPath、限と i と j は params の値、文は 確かめる.mjs の describeError の文)。anyOf の外れは、選べる形の数だけ外れを並べるので、選べる形の型の外れを除き、同じ場所かその下にほかの外れが残るときは、anyOf の外れも除く。json-files.mjs の shapeProblems が渡して流す
-- 任意の入力「読んだ」は、json-files.mjs の readShaped が読んだあとに渡す事実 {道, ファイル名, 形, 書く元, 誤り(JSON として読めないときの 1 行目), 外れの数, 外れの並び(理由に並べる 1 行)}。問題は、JSON として読めない(終了 2)か、形に合わない(終了 1)。直し方は、ユーザーが次にすること
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('外れ');
CREATE VIEW 読んだ AS SELECT 中身 ->> '$."道"' AS 道, 中身 ->> '$."形"' AS 形, 中身 ->> '$."誤り"' AS 誤り, 中身 ->> '$."外れの数"' AS 数, 中身 ->> '$."外れの並び"' AS 並び,
  (中身 ->> '$."書く元"') || ' で ' || (中身 ->> '$."ファイル名"') || ' を書き直してから、もう一度実行する。' AS 次 FROM ファイル WHERE 名前 = '読んだ';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 道, 道 || ' を JSON として読めない(' || 誤り || ')', 次, 2 FROM 読んだ WHERE 誤り IS NOT NULL
  UNION ALL SELECT 道, 道 || ' が形のファイル ' || 形 || '.schema.json に合わない(' || 並び || ')', 次, 1 FROM 読んだ WHERE 数 > 0;
CREATE TABLE 外 AS SELECT e.key AS k, e.value ->> '$.種' AS 種, e.value ->> '$.場' AS 場, e.value ->> '$.形' AS 形, e.value ->> '$.限' AS 限, e.value ->> '$.i' AS i, e.value ->> '$.j' AS j, e.value ->> '$.文' AS 文 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '外れ';
CREATE TABLE 残 AS SELECT * FROM 外 AS e WHERE NOT (e.種 = 'type' AND EXISTS (SELECT 1 FROM 外 AS u WHERE u.種 = 'anyOf' AND substr(e.形, 1, length(u.形) + 1) = u.形 || '/' AND e.場 = u.場));
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '文', json_group_array(CASE 種
      WHEN 'minimum' THEN 所 || ': 値が ' || 限 || ' より小さい。直し方: ' || 限 || ' 以上の数にする'
      WHEN 'maximum' THEN 所 || ': 値が ' || 限 || ' より大きい。直し方: ' || 限 || ' 以下の数にする'
      WHEN 'maxItems' THEN 所 || ': 配列の要素が ' || 限 || ' 件より多い。直し方: 要素を減らす'
      WHEN 'uniqueItems' THEN 所 || ': 配列の ' || (j + 1) || ' 件目と ' || (i + 1) || ' 件目が同じ値で重なる。直し方: 片方を消す'
      WHEN 'minProperties' THEN 所 || ': 欄が ' || 限 || ' 個より少ない。直し方: 形のファイルが決めた数の欄を持たせる'
      WHEN 'maxProperties' THEN 所 || ': 欄が ' || 限 || ' 個より多い。直し方: どれか 1 つだけを持つ欄の、片方を消す'
      WHEN 'anyOf' THEN 所 || ': 値が、形のファイルが決めたどの形にも合わない。直し方: どれか 1 つの形に合わせる'
      ELSE 文 END ORDER BY k)
  FROM (SELECT *, iif(場 = '', '/', 場) AS 所 FROM 残 AS u
    WHERE NOT (u.種 = 'anyOf' AND EXISTS (SELECT 1 FROM 残 AS x WHERE x.種 <> 'anyOf' AND substr(x.形, 1, length(u.形) + 1) = u.形 || '/' AND substr(x.場, 1, length(u.場)) = u.場)));
