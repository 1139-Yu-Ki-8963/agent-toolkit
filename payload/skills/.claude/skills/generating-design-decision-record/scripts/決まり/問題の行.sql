-- 目的: read-decisions.mjs の shapeLinesMigrated と recordLinkLines が返す行を、決まりが返した問題の一覧から受け取る。parseDecisions と readDecisionItems が、決定の記録を外れにするかと、どの欄を読むかも決める
-- 入力: 問題(中身は {問題: [{場所, 理由, 直し方}]})。決定の記録を読むときは、中身に 記録({誤り: JSON の誤りの文の 1 行目か null, 組: JSON の組か, 配列: [値、部品、画面に出た部品の見た目の欄が配列か]})も持つ
-- 出す物: 行(「<場所>: <理由>。直し方: <直し方>」の配列)。記録 を渡したときは、読み({外れ: 外れの文の配列, 使う: 配列の欄ごとに読むか})。場所の「前 の 」(読み替えた値を確かめたときの入力の名前)は除く。NUL と片方だけのサロゲートを変えないように、JSON の字のままつなぐ
CREATE TABLE 要る入力 AS SELECT '問題' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', '[' || ifnull(group_concat('"' || iif(instr(場, '前 の ') > 0, substr(場, 1, instr(場, '前 の ') - 1) || substr(場, instr(場, '前 の ') + 4), 場) || ': ' || 理 || '。直し方: ' || 直 || '"', ',' ORDER BY 順), '') || ']'
  FROM (SELECT e.key AS 順, substr(e.value -> '$.場所', 2, length(e.value -> '$.場所') - 2) AS 場, substr(e.value -> '$.理由', 2, length(e.value -> '$.理由') - 2) AS 理, substr(e.value -> '$.直し方', 2, length(e.value -> '$.直し方') - 2) AS 直
    FROM ファイル f, json_each(f.中身, '$.問題') e WHERE f.名前 = '問題')
  -- 配列でない欄は、外れにせず、読まない。誤りの文は、片方だけのサロゲートを変えないように、JSON の字のままつなぐ
  UNION ALL SELECT '読み', '{"外れ":' || CASE WHEN json_type(中身, '$.記録.誤り') = 'text' THEN '["JSON として読めない(' || substr(中身 -> '$.記録.誤り', 2, length(中身 -> '$.記録.誤り') - 2) || ')"]'
      WHEN NOT 中身 ->> '$.記録.組' THEN '["決定の記録が、JSON の組(オブジェクト)でない"]' ELSE '[]' END || ',"使う":' || (中身 -> '$.記録.配列') || '}'
    FROM ファイル WHERE 名前 = '問題' AND json_type(中身, '$.記録') = 'object';
