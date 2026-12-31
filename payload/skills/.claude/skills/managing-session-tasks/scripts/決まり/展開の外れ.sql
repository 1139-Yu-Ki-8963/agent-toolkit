-- 目的: extract-zip.js が流す決まり。書き出した記録の zip の形の外れ(終わりの記録、中央ディレクトリ、ローカルヘッダ)と、項目の外れ(読めない方式、展開先の外を指す名前)を決める
-- 使い方: 項目(中身)は {終わり: 終わりの記録の位置(ないときは -1), 先: 展開先のフォルダの道の hex, 先の下: 展開先の道に区切りの字を足した字の hex, 並び: [{印: 中央ディレクトリの記録の印(記録が zip をはみ出すときは null), ローカル: ローカルヘッダの印(フォルダの項目と、zip の外を指すときはない), 誤り: ローカルヘッダが zip の外を指すときの誤りの文の hex(ほかはない), 方式, 名: 名前の hex, 絶対: 名前が絶対の道か, 行き先: 展開先から名前をたどった道の hex}]}
-- 出す物の 外れ は、展開を始める前に止める外れの文の hex(先頭を出す)。ローカル外れ は、[並びの番号, 文の hex, 終了コード] の組(その項目を書くところで止める)
-- 名前に NUL の字があっても字が切れないように、道と名前は UTF-8 の hex で受けて、hex のまま比べる
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 項 AS SELECT e.key AS i, e.value ->> '$."印"' AS 印, e.value ->> '$."ローカル"' AS ローカル, e.value ->> '$."誤り"' AS 誤り, e.value ->> '$."方式"' AS 方式, e.value ->> '$."名"' AS 名, e.value ->> '$."絶対"' AS 絶対, e.value ->> '$."行き先"' AS 行き先, 中身 ->> '$."先"' AS 先, 中身 ->> '$."先の下"' AS 先の下
  FROM ファイル, json_each(中身, '$."並び"') e WHERE 名前 = '項目';
-- 段の順に止める。0: 終わりの記録がない。1: 中央ディレクトリを読めない(印が 0x02014b50 でない)。2: 項目の外れ
CREATE VIEW 外れの行(段, i, 文) AS
  SELECT 0, 0, hex('zip でない(中央ディレクトリの終わりの記録がない)') FROM ファイル WHERE 名前 = '項目' AND 中身 ->> '$."終わり"' < 0
  UNION ALL SELECT 1, i, hex('中央ディレクトリを読めない') FROM 項 WHERE 印 IS NOT 33639248
  UNION ALL SELECT 2, i, CASE
  WHEN 方式 NOT IN (0, 8) THEN hex('方式 ' || 方式 || ' の項目がある(') || 名 || hex(')')
  WHEN 絶対 OR NOT (行き先 = 先 OR substr(行き先, 1, length(先の下)) = 先の下) THEN hex('展開先の外を指す項目がある(') || 名 || hex(')') END FROM 項;
CREATE VIEW 出す物(名前, 中身) AS SELECT '外れ', json_group_array(文 ORDER BY 段, i) FROM 外れの行 WHERE 文 IS NOT NULL
  UNION ALL SELECT 'ローカル外れ', json_group_array(json_array(i, iif(誤り IS NULL, hex('ローカルヘッダを読めない(') || 名, hex('zip を展開できない(') || 誤り) || hex(')'), 1) ORDER BY i) FROM 項 WHERE ローカル <> 67324752 OR 誤り IS NOT NULL;
