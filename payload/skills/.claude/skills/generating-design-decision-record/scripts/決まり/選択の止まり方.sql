-- 目的: 決定の選択の中身の外れ(決まり/決定の選択の中身.sql の問題の行)で止まるか、終了コード、止まる理由、直す所、案内の種類を決める。find-choices.mjs と write-decisions.mjs が、read-decisions.mjs の selectionStop で使う
-- 入力: 止まり(中身は {場面, 問題: 外れの行, 道: 選択のファイル, 印: 選択の確かめの印, 版: 決定の候補の版の先頭 12 字})。場面は、中身、承認(find-choices.mjs の確かめ)、振り分け、書く中身、書く承認(write-decisions.mjs)
-- 出す物: 止まり。外れがないときは null。あるときは {終了, 理由, 場所(直す所の配列か null), 案内(直し、頼み直し、選び直し、作り直し)}。字は、NUL と片方だけのサロゲートを変えないように、JSON の字のままつなぐ
CREATE TABLE 要る入力 AS SELECT '止まり' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS d, 中身 ->> '$."場面"' AS 場面 FROM ファイル WHERE 名前 = '止まり';
CREATE TABLE 行 AS SELECT q.key AS n, q.value AS v FROM 元, json_each(d, '$."問題"') q;
CREATE TABLE 字 AS SELECT substr(d -> '$."道"', 2, length(d -> '$."道"') - 2) AS 道, substr(d -> '$."印"', 2, length(d -> '$."印"') - 2) AS 印, substr(d -> '$."版"', 2, length(d -> '$."版"') - 2) AS 版 FROM 元;
CREATE TABLE 版違い AS SELECT 1 AS x FROM 行 WHERE v ->> '$."直し方"' IS '版';
CREATE TABLE 読めない AS SELECT v FROM 行 WHERE n = 0 AND v ->> '$."終了"' IS 2;
-- 場所のある外れの、直す所(外れの順)。振り分けの場面は、場所のない行もそのまま渡す
CREATE VIEW 場所の列 AS SELECT '[' || coalesce((SELECT group_concat(v -> '$."場所"', ',' ORDER BY n) FROM 行, 元 WHERE 場面 = '振り分け' OR json_type(v, '$."場所"') <> 'null'), '') || ']' AS 列;
CREATE VIEW 理由の列(区切り, 件) AS SELECT '。', 10 FROM 元 WHERE 場面 = '中身' UNION ALL SELECT '、', 20 FROM 元 WHERE 場面 = '振り分け';
CREATE VIEW 並び AS SELECT group_concat(substr(v -> '$."理由"', 2, length(v -> '$."理由"') - 2), 区切り ORDER BY n) AS 字 FROM 行, 理由の列 WHERE n < 件;
CREATE VIEW 決め(終了, 理由, 場所, 案内) AS
  SELECT 1, '"選択のファイル ' || 道 || ' の版(決定の候補の sha256)か確かめの印が、今の決定の候補と合わない。"', 'null', '直し' FROM 元, 字 WHERE 場面 = '中身' AND EXISTS (SELECT 1 FROM 版違い)
  UNION ALL SELECT 1, '"選択の中身が合わない(' || 並び.字 || ')。"', 列, '直し' FROM 元, 並び, 場所の列 WHERE 場面 = '中身' AND NOT EXISTS (SELECT 1 FROM 版違い)
  UNION ALL SELECT 5, '"承認の記録に、今の決定の選択(確かめの印 ' || 印 || ')の承認がない(選択が承認のあとに書き直されたか、承認の版が今の決定の候補と違う)。"', 'null', '頼み直し' FROM 元, 字 WHERE 場面 = '承認'
  UNION ALL SELECT 2, v -> '$."理由"', 'null', '作り直し' FROM 元, 読めない WHERE 場面 = '振り分け'
  UNION ALL SELECT 1, '"決まりの取り出しの結果の振り分けが、選択と違う(' || 並び.字 || ')。"', 列, '直し' FROM 元, 並び, 場所の列 WHERE 場面 = '振り分け' AND NOT EXISTS (SELECT 1 FROM 読めない)
  UNION ALL SELECT 1, '"選択の版(決定の候補の sha256)か確かめの印か中身が、決定の候補と合わない。"', 列, '選び直し' FROM 元, 場所の列 WHERE 場面 = '書く中身'
  UNION ALL SELECT 5, '"承認の記録に、今の決定の候補(版 ' || 版 || ')と今の選択(確かめの印 ' || 印 || ')の承認がない。"', 'null', '頼み直し' FROM 元, 字 WHERE 場面 = '書く承認';
CREATE VIEW 出す物(名前, 中身) AS SELECT '止まり', coalesce((SELECT '{"終了":' || 終了 || ',"理由":' || 理由 || ',"場所":' || 場所 || ',"案内":"' || 案内 || '"}' FROM 決め WHERE EXISTS (SELECT 1 FROM 行)), 'null');
