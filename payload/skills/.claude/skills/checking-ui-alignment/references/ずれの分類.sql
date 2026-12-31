-- 組と項目を、ずれの候補に分ける。measure-screens.mjs の findCandidates が judgeSync で動かす。入力: 差 {合格, ずれ, 一覧: [{有, 候補の線の数, 差: [線からの px]}]}
--   有 は基準の線が決まった組。差 は、有 の組の項目ごとの、線からの px
-- 2 つ以上の step が使う理由: 引数の違い
-- 線が決まらない組は、候補の線が 2 本以上なら「決めてほしい線」、少なければ「決まらない」。項目は、差が 合格 以下なら候補にせず(null)、ずれ 以上なら「ずれ」、間は「参考」
CREATE TABLE 要る入力 AS SELECT '差' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 組 AS SELECT CAST(e.key AS INTEGER) AS g, e.value ->> '$.有' AS 有, e.value ->> '$.候補の線の数' AS 本, e.value AS 中身,
    f.中身 ->> '$.合格' AS 合格, f.中身 ->> '$.ずれ' AS ずれ
  FROM ファイル f, json_each(f.中身, '$.一覧') e WHERE f.名前 = '差';
CREATE VIEW 出す物(名前, 中身) AS SELECT '分類', json_group_array(json(o) ORDER BY g) FROM (
  SELECT g, CASE WHEN NOT 有 THEN json_quote(iif(本 >= 2, '決めてほしい線', '決まらない'))
    ELSE (SELECT json_group_array(CASE WHEN abs(d.value) <= 合格 THEN NULL WHEN abs(d.value) >= ずれ THEN 'ずれ' ELSE '参考' END ORDER BY d.key) FROM json_each(組.中身, '$.差') d) END AS o
  FROM 組);
