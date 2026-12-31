-- 目的: 画面の見た目の現状調査結果の項目に、中身から作る番号(欄 内容の番号)と、並びの順の番号(欄 id)を付ける。作り方は、content-id.mjs の頭の注釈「番号の決まり」が決める
-- 使い方: 決まりの「-- 先に:」で読み、表「番の元」に、引用の文を戻した形の項目を入れてから、ビュー「番号」(順, 名, i, id, 番)を読む。順は 1 調べた範囲のファイル、2 値の <分類>、3 部品、4 部品のまとまり、5 組、6 CSS変数、7 外部の読み込み、8 文書の候補、9 保留
CREATE TABLE 番の元(順 INTEGER, 名 TEXT, i INTEGER, v TEXT, PRIMARY KEY (順, 名, i)) WITHOUT ROWID;
CREATE VIEW 部品の番号 AS SELECT i, v ->> 'id' id, 'p-' || substr(sha256(刈る(NFC(v ->> 'タグ')) || char(10) || ifnull(刈る(NFC(v ->> '種類の属性')), '') || char(10) || ifnull((SELECT group_concat(c, ' ' ORDER BY c) FROM (SELECT DISTINCT 刈る(NFC(value)) c FROM json_each(v, '$.クラス'))), '')), 1, 16) 番 FROM 番の元 WHERE 順 = 3;
-- 材料が同じ項目が 2 件以上あるときは、2 件目から、何件目かを材料の末尾に付ける
CREATE VIEW 番号 AS WITH 部 AS MATERIALIZED (SELECT id, 番 FROM (SELECT *, row_number() OVER (PARTITION BY id ORDER BY i DESC) r FROM 部品の番号) WHERE r = 1)
  SELECT 3 順, '部品' 名, i, id, 番 FROM 部品の番号
  UNION ALL SELECT 順, 名, i, v ->> 'id', 'v-' || substr(sha256(刈る(NFC(substr(名, 4))) || char(10) || 刈る(NFC(v ->> '値'))), 1, 16) FROM 番の元 WHERE 順 = 2
  UNION ALL SELECT 順, 名, i, v ->> 'id', 'g-' || substr(sha256(ifnull((SELECT group_concat(ifnull(番, ''), char(10) ORDER BY 番 IS NULL, 番) FROM json_each(v, '$.変種') m LEFT JOIN 部 ON 部.id = m.value), '')), 1, 16) FROM 番の元 WHERE 順 = 4
  UNION ALL SELECT 順, 名, i, 字 || printf('%03d', i + 1), 頭 || substr(sha256(材 || iif(何 > 1, char(10) || 何, '')), 1, 16) FROM (SELECT *, row_number() OVER (PARTITION BY 順, 材 ORDER BY i) 何 FROM (
    SELECT 順, 名, i, substr('F---PDLWH', 順, 1) 字, substr('f---kdlwh', 順, 1) || '-' 頭, CASE 順
      WHEN 5 THEN (SELECT group_concat(ifnull(番, 'undefined'), char(10) ORDER BY 番 IS NULL, 番) FROM json_each(v, '$.部品') m LEFT JOIN 部 ON 部.id = m.value)
      ELSE (SELECT group_concat(刈る(NFC(v ->> k.value)), char(10) ORDER BY k.key) FROM json_each(CASE 順 WHEN 6 THEN '["名前","値","ファイル","セレクタ"]' WHEN 7 THEN '["種類","先","ファイル"]' WHEN 9 THEN '["種類","何が"]' ELSE '["パス"]' END) k) END 材 FROM 番の元 WHERE 順 NOT IN (2, 3, 4)));
