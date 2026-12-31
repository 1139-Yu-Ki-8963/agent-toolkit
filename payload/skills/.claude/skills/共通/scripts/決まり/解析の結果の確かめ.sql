-- 解析のあとに止まるかと、仕様の番号を書いた場所を決める。台帳の部品.mjs が、入力 解析(中身 = { 要件: 要件の記載の件数, 前の回: 前の回の spec.db があるか, 形: 仕様の番号の形の正規表現, 参照: コードとテストに書いた番号を [ファイル, 行, 字] にした一覧 })を渡す。要件の記載が 0 件のときは、番号は見ない
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 原 AS SELECT 中身 AS m FROM ファイル WHERE 名前 = '解析';
-- 仕様の番号(REQ-、BD-、DD-)だけを数え、文書の番号は数えない
-- 形は先に 1 回だけ取り出す(番号の 1 件ごとに 中身の全体を読み直さないため)
CREATE TABLE 形 AS SELECT m ->> '$."形"' AS re FROM 原;
CREATE TABLE 番 AS SELECT e.key AS k, (e.value ->> 0) || ':' || coalesce(e.value ->> 1, 'null') || ' の ' || (e.value ->> 2) AS v
  FROM 原, json_each(m, '$."参照"') e WHERE regexp((SELECT re FROM 形), e.value ->> 2);
CREATE TABLE 元 AS SELECT m ->> '$."要件"' AS 要件, m ->> '$."前の回"' AS 前の回, (SELECT json_group_array(v ORDER BY k) FROM 番) AS 番号 FROM 原;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '要件', '要件の記載が 0 件', '設計の文書のフォルダの下の要件のフォルダに、要件の文書を置くか、文書の読み方の設定の「文書のフォルダ」を確かめてから、もう一度実行する', 1 FROM 元 WHERE 要件 = 0
  UNION ALL SELECT '番号', '前の回の spec.db がないのに、コードかテストに仕様の番号がある('
      || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(番号) WHERE key < 5)
      || CASE WHEN json_array_length(番号) > 5 THEN '、ほか ' || (json_array_length(番号) - 5) || ' 件' ELSE '' END || ')',
    '前の回の spec.db を仕様管理のフォルダの直下に置くか、コードとテストの番号を設計の文書に書いた番号に直してから、もう一度実行する', 1
    FROM 元 WHERE 要件 <> 0 AND NOT 前の回 AND json_array_length(番号) > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '番号', 番号 FROM 元;
