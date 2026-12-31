-- ひな形の書き方の確かめ。HTMLを作る.mjs が流す。材料は {札: [[印, 名], …]}(始まりと終わりの札を、出てくる順に)、{ない名前}(入れる値がない名前)、{ない部品}(定めのない部品の名前) のどれか。
-- 出す物の「文」が NULL でなければ、HTMLを作る.mjs はその文で止まる
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
WITH RECURSIVE
  材料(j) AS (SELECT 中身 FROM ファイル WHERE 名前 = '材料'),
  札(i, 印, 名) AS MATERIALIZED (SELECT key, value ->> 0, value ->> 1 FROM 材料, json_each(j, '$."札"')),
  辿る(i, 積み, 外れ) AS (
    SELECT 0, '[]', NULL
    UNION ALL
    SELECT 辿る.i + 1,
      CASE WHEN 札.印 = '/' THEN json_remove(積み, '$[#-1]') ELSE json_insert(積み, '$[#]', 札.名) END,
      CASE WHEN 札.印 = '/' AND (積み ->> '$[#-1]') IS NOT 札.名 THEN 'ひな形の {{/' || 札.名 || '}} に対応する始まりがない' END
    FROM 辿る JOIN 札 ON 札.i = 辿る.i WHERE 辿る.外れ IS NULL)
SELECT '文', json_quote(COALESCE(
  (SELECT 'ひな形の ' || (j ->> '$."ない名前"') || ' に入れる値がない' FROM 材料),
  (SELECT 'ひな形の部品 ' || (j ->> '$."ない部品"') || ' がない' FROM 材料),
  (SELECT COALESCE(外れ, 'ひな形の {{' || (積み ->> '$[#-1]') || '}} が閉じていない') FROM 辿る ORDER BY i DESC LIMIT 1)));
