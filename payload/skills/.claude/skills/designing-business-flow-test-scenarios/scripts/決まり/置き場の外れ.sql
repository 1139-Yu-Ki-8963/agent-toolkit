-- 確定した置き場の外れ(ファイルを読めない、見出しが無い)と、実行を止めるかどうかを決める。places-to-headings.mjs が、judgeSync で動かす
-- 置き場(中身)は [{ファイル, 見出し: そろえた名前(指定なしは空), 読めたか, 名前が合う見出しの数, 番号を省いて合う数}]。出す物の 外れ は、並びの順の重なりのない外れの文。止まり は、外れがあるときの {終了, 文}(無ければ null)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 項 AS SELECT e.key AS i, e.value ->> '$."ファイル"' AS 先, e.value ->> '$."見出し"' AS 見出し, e.value ->> '$."読めたか"' AS 読めたか,
  e.value ->> '$."名前が合う見出しの数"' AS 名前の数, e.value ->> '$."番号を省いて合う数"' AS 番号なしの数 FROM ファイル, json_each(中身) e WHERE 名前 = '置き場';
CREATE TABLE 外れ AS SELECT 文, min(i) AS i FROM (SELECT i, CASE
  WHEN NOT 読めたか THEN 'ファイルを読めない: ' || 先
  WHEN 見出し <> '' AND 名前の数 = 0 AND 番号なしの数 = 0 THEN '見出し「' || 見出し || '」が無い: ' || 先 END AS 文 FROM 項) WHERE 文 IS NOT NULL GROUP BY 文;
CREATE VIEW 出す物(名前, 中身) AS SELECT '外れ', json_group_array(文 ORDER BY i) FROM 外れ
  UNION ALL SELECT '止まり', CASE WHEN count(*) THEN json_object('終了', 1, '文', '理由: 確定した置き場が、今の資料と合わない' || char(10) || group_concat(文, char(10) ORDER BY i) || char(10) || 'ユーザーが次にすること: シナリオを作り直してから、もう一度実行する') ELSE 'null' END FROM 外れ;
