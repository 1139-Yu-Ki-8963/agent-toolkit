-- measure-breaks.js が、止まる条件と道具がそろっているかを決める決まり。問題は判定の順に並び、measure-breaks.js は先頭の 1 件の理由で止まる。
-- 崩れを決める前(--facts と測る道)の条件(順 1〜5)は runs を持つ事実だけに当て、ほかに、測り始めの見出しの比べ(順 6)と、--check の道具の版とファイル(出す物 道具)を決める
-- ほかに、項目の一覧 items.json と見出しを比べるかを決め、比べるときは比べる名前の並びを返す(出す物 項目)
-- 入力: 事実([{ 読めた(items.json があって読めたか), 配列(items が配列か), 名(items の label), 他(others の text) }]、[{ runs(測った結果の run。state、condition、noScope、texts、errors、rowsFound だけを使う), db(DB の道か), rejected(DB が受け付けなかった行), values(点検用の値の一覧の values), worst(点検用のデータの行の数), scope(点検する範囲) }])、[{ 見出し(画面の列の見出し), 項目(項目の画面に出す名前と、項目にしない見出し) }]、[{ 欲(tools.package.json の版), 版(入っている道具の版), 有(要るファイルがあるか) }]
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 材 AS SELECT 中身 -> '$[0]' AS F FROM ファイル WHERE 名前 = '事実';
CREATE TABLE 走 AS SELECT r.key AS i, r.value ->> '$.state' AS 状, r.value ->> '$.condition' AS 条, json_type(r.value, '$.noScope') AS 外型, r.value ->> '$.noScope' AS 外, json_array_length(r.value, '$.texts') AS 字, json_array_length(r.value, '$.errors') AS 誤, r.value ->> '$.errors[0]' AS 誤1, r.value ->> '$.rowsFound' AS 出た FROM 材, json_each(F, '$.runs') r;
CREATE VIEW 初(字, 誤, 誤1) AS SELECT 字, 誤, 誤1 FROM 走 WHERE 条 = 'normal' AND 状 = 'sample' ORDER BY i LIMIT 1;
CREATE VIEW 極(字, 出た) AS SELECT 字, 出た FROM 走 WHERE 条 = 'normal' AND 状 = 'worst' ORDER BY i LIMIT 1;
CREATE VIEW 悪(誤1) AS SELECT 誤1 FROM 走 WHERE 状 = 'worst' AND 誤 > 0 ORDER BY i LIMIT 1;
CREATE VIEW 探す行(行) AS SELECT DISTINCT COALESCE(v.value -> '$.row', 'undefined') FROM 材, json_each(F, '$.values') v WHERE v.value ->> '$.state' = 'worst' AND json_array_length(v.value, '$.search') > 0;
CREATE VIEW 断った行(行) AS SELECT DISTINCT COALESCE(r.value -> '$.row', 'undefined') FROM 材, json_each(F, '$.rejected') r WHERE r.value ->> '$.state' = 'worst';
CREATE VIEW 数(断, 入れられる) AS SELECT (SELECT count(*) FROM 断った行), (SELECT count(*) FROM 探す行 WHERE 行 NOT IN (SELECT 行 FROM 断った行));
CREATE VIEW 外れ(順, 見出し) AS SELECT h.key, h.value FROM 材, json_each(F, '$."見出し"') h WHERE h.value NOT IN (SELECT value FROM 材, json_each(F, '$."項目"') WHERE type = 'text');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 'facts.json', 理由, NULL, 1 FROM (
  SELECT 1 AS 順, '点検する範囲 ' || (F ->> '$.scope') || ' に当たる要素がない' AS 理由 FROM 材 WHERE EXISTS (SELECT 1 FROM 走 WHERE 外型 IS NOT NULL AND 外型 NOT IN ('null', 'false') AND NOT (外型 IN ('integer', 'real') AND 外 = 0) AND NOT (外型 = 'text' AND 外 = '') AND COALESCE(状, '') NOT IN ('empty', 'stop'))
  UNION ALL SELECT 2, 'ふだんのデータでも、ふだんの幅の画面に文字が描かれない' || COALESCE((SELECT '(' || 誤1 || ')' FROM 初 WHERE 誤 > 0), '') WHERE NOT EXISTS (SELECT 1 FROM 初 WHERE 字 > 0 AND 誤 = 0)
  UNION ALL SELECT 3, '点検用のデータの画面が描かれない' || COALESCE((SELECT '(' || 誤1 || ')' FROM 悪), '(点検用の行の値の文字が、ふだんの幅の画面に 1 つも出ていない)')
    WHERE EXISTS (SELECT 1 FROM 悪) OR NOT EXISTS (SELECT 1 FROM 極 WHERE iif(EXISTS (SELECT 1 FROM 探す行), COALESCE(出た > 0, 0), 字 > 0))
  UNION ALL SELECT 4, 'DB が、入れた点検用の行の半分を超える ' || 断 || ' 行を受け付けなかった' FROM 材, 数 WHERE F ->> '$.db' AND 断 * 2 > F ->> '$.worst'
  UNION ALL SELECT 5, '画面に出た点検用の行が、入れた行の半分より少ない(' || COALESCE(出た, 'undefined') || ' 行 / ' || 入れられる || ' 行)' FROM 材, 数, 極 WHERE F ->> '$.db' AND COALESCE(出た * 2 < 入れられる, 1)
  UNION ALL SELECT 6, '止まる: 項目にない見出し ' || group_concat('「' || 見出し || '」', '、' ORDER BY 順) FROM 外れ HAVING count(*) > 0
  ORDER BY 順) WHERE 順 = 6 OR EXISTS (SELECT 1 FROM 材 WHERE json_type(F, '$.runs') IS NOT NULL);
-- 版は、型も含めて JSON の字が一致するときだけ同じとする
-- 比べるのは、ファイルがあって読め、items が配列のとき。ほかは null で、見出しの比べを飛ばす
CREATE VIEW 出す物(名前, 中身) AS SELECT '項目', (SELECT iif(ifnull(F ->> '$."読めた"' AND F ->> '$."配列"', 0),
    (SELECT json_group_array(名 ORDER BY 組, k) FROM (SELECT 1 AS 組, key AS k, value AS 名 FROM json_each(F, '$."名"') UNION ALL SELECT 2, key, value FROM json_each(F, '$."他"'))), 'null') FROM 材)
  UNION ALL SELECT '見出し', (SELECT json_group_array(見出し ORDER BY 順) FROM 外れ)
  UNION ALL SELECT '道具', (SELECT iif(ifnull(json_type(F, '$."欲"') = 'text' AND F -> '$."版"' = F -> '$."欲"' AND F ->> '$."有"', 0), 'true', 'false') FROM 材);
