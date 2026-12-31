-- 同じ場所にまとめた候補を「ずれ」にするかを決める。build-candidates.mjs の mergeCandidates が judgeSync で動かす。入力: 候補 {一覧: [{組: まとめた先の番号, 種類: 種類の JSON の字}]}
-- どれか 1 つの幅が「ずれ」なら、まとめた 1 件も「ずれ」にする。出す物の ずれ は、「ずれ」にする組の番号
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力 AS SELECT '候補' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT 'ずれ', json_group_array(組) FROM (
  SELECT DISTINCT e.value ->> '$.組' AS 組 FROM ファイル f, json_each(f.中身, '$.一覧') e WHERE f.名前 = '候補' AND e.value ->> '$.種類' = '"ずれ"');
