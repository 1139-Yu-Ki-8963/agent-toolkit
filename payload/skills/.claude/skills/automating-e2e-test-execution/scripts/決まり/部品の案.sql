-- e2e-write.mjs parts の合否。入力は、次のどれか 1 つで、最初の 1 件で止まる。終了は、終了コード
--   案({道: 案の JSON のパス, 次: 止まるときのユーザーが次にすること, 案: 案の値}): 欄「部品」か「改造した部品」が 1 つだけで、配列で、件がパスと何を調べて書いたかの字を持つか。出す物は、その欄の名前
--   部品({持ち主の行, 行: [{パス, 道: 部品のファイルの道, 書: プロジェクトの置き場に当たるか, 頭: 頭の 5 行か、読めないときは null}]}): 置き場、読めるか、持ち主の行の順に決める。場所は、終了 1 のときの部品のパス
--   形({外れ: [共通/scripts/決まり/部品の件の形.sql の理由]}): 外れがあれば止まる
-- 2 つ以上の step が使う理由: AI の結果の確かめ
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 案 AS SELECT 中身 ->> '$."道"' AS 道, 中身 ->> '$."次"' AS 次, 中身 -> '$."案"' AS j FROM ファイル WHERE 名前 = '案';
CREATE TABLE 持 AS SELECT 道, 次, j, CASE WHEN json_type(j) = 'object' THEN json_type(j, '$."部品"') IS NOT NULL ELSE 0 END AS 新, CASE WHEN json_type(j) = 'object' THEN json_type(j, '$."改造した部品"') IS NOT NULL ELSE 0 END AS 直 FROM 案;
CREATE TABLE 選 AS SELECT 道, 次, j, 新 <> 直 AS 一, iif(新, '部品', '改造した部品') AS 欄 FROM 持;
CREATE TABLE 件 AS SELECT x.key AS k, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS v FROM 選, json_each(CASE WHEN 一 AND json_type(j, '$."' || 欄 || '"') = 'array' THEN j -> ('$."' || 欄 || '"') ELSE '[]' END) x;
CREATE TABLE 部 AS SELECT x.key AS k, x.value AS v, 中身 ->> '$."持ち主の行"' AS 行 FROM ファイル, json_each(中身, '$."行"') x WHERE 名前 = '部品';
CREATE VIEW 判 AS SELECT k, CASE
    WHEN NOT (v ->> '$."書"') THEN 1
    WHEN json_type(v, '$."頭"') = 'null' THEN 2
    WHEN NOT EXISTS (SELECT 1 FROM json_each(v, '$."頭"') h WHERE 刈る(h.value) = 行) THEN 3 END AS 種, v, 行 FROM 部;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '案', 道 || ' が、欄「部品」と欄「改造した部品」のどちらか 1 つだけを持たない。', 次, 2 FROM 選 WHERE NOT 一
  UNION ALL SELECT '案', 道 || ' の欄「' || 欄 || '」が配列でない。', 次, 2 FROM 選 WHERE 一 AND json_type(j, '$."' || 欄 || '"') IS NOT 'array'
  UNION ALL SELECT * FROM (SELECT '案', 道 || ' の欄「' || 欄 || '」の ' || (k + 1) || ' 件目が、パスと何を調べて書いたかの 2 つの字を持たない。', 次, 2 FROM 件, 選
    WHERE json_type(v, '$."パス"') IS NOT 'text' OR 空か(v ->> '$."パス"') OR json_type(v, '$."何を調べて書いたか"') IS NOT 'text' OR 空か(v ->> '$."何を調べて書いたか"') ORDER BY k LIMIT 1)
  UNION ALL SELECT * FROM (SELECT v ->> '$."パス"', CASE 種
      WHEN 1 THEN (v ->> '$."パス"') || ' は、定義 ../共通/assets/e2e-layout.json で、持ち主がプロジェクトで、このスキルに作るか書き換えるの扱いがある置き場にない。このスキルが改造してよい部品のパスを渡してください。'
      WHEN 2 THEN (v ->> '$."道"') || ' を読めない。部品のパスを確かめてください。'
      ELSE (v ->> '$."道"') || ' の頭の 5 行に「' || 行 || '」がない。改造するときも、この行を残してください。' END, NULL, iif(種 = 2, 2, 1) FROM 判 WHERE 種 IS NOT NULL ORDER BY k LIMIT 1)
  UNION ALL SELECT '形', '部品の件が形に合わない(' || group_concat(x.value, '、' ORDER BY x.key) || ')。', NULL, 2 FROM ファイル, json_each(中身, '$."外れ"') x WHERE 名前 = '形' HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '欄', json_quote(欄) FROM 選;
