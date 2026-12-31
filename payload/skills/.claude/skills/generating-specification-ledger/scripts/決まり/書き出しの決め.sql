-- 目的: write-ledger が 3 つのファイルを書くか、上書きの指定がなくて止まるか、変更なしで終わるかを決める(仕様台帳.mjs の writeLedger が使う)
-- 入力: 事実(中身は {上書き: --overwrite があるか, ファイル: [{ある: 書き先にあるか, 同じ: 今の中身が書く中身と同じか}, …]})
-- 出す物: 決め({終了: 4 は上書きの指定がなくて書かない、3 はすべて同じで書かない、0 は書く, 上書き: 上書きになるファイルの場所の配列, 書く: ファイルごとに書くか})
CREATE TABLE 要る入力 AS SELECT '事実' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS d FROM ファイル WHERE 名前 = '事実';
CREATE TABLE 一つ AS SELECT e.key AS i, e.value ->> '$."ある"' AS ある, e.value ->> '$."同じ"' AS 同じ FROM 元, json_each(d, '$."ファイル"') e;
CREATE VIEW 上書き AS SELECT i FROM 一つ WHERE ある AND NOT 同じ;
CREATE VIEW 出す物(名前, 中身) AS SELECT '決め', json_object(
  '終了', CASE WHEN EXISTS (SELECT 1 FROM 上書き) AND NOT (SELECT d ->> '$."上書き"' FROM 元) THEN 4 WHEN NOT EXISTS (SELECT 1 FROM 一つ WHERE NOT 同じ) THEN 3 ELSE 0 END,
  '上書き', json((SELECT json_group_array(i ORDER BY i) FROM 上書き)),
  '書く', json((SELECT json_group_array(json(iif(同じ, 'false', 'true')) ORDER BY i) FROM 一つ)));
