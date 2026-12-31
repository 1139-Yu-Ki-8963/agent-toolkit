-- report <report.json>...: 選んだテストのすべてが合格し、時々落ちたテストも、止まったテストもない
-- 先に: 前.sql
-- 後に: 後.sql
CREATE VIEW 確かめ AS SELECT 'report' AS 名, 'e2e の実行の結果(report.json)の落ちたテストを、落ちた理由から直し、同じコマンドで実行し直す' AS 直し方;
INSERT INTO 誤り SELECT 0, 'report <report.json>...。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 WHERE NOT EXISTS (SELECT 1 FROM 引数);
INSERT INTO 読む(道) SELECT v FROM 引数 ORDER BY i;
CREATE VIEW 回 AS SELECT n, 道, j -> '$.run' AS r FROM 読む;
INSERT INTO 外れ SELECT 文 FROM (
  SELECT n, 0 AS o, 0 AS k, 道 || ': run.status が ' || ifnull(r ->> '$.status', 'undefined') AS 文 FROM 回 WHERE r ->> '$.status' IS NOT 'passed'
  UNION ALL SELECT n, 1, x.key, 道 || ': summary.' || x.value || ' が ' || ifnull(r ->> ('$.summary.' || x.value), 'undefined') FROM 回, json_each('["failed","interrupted","flaky","skipped"]') x WHERE r ->> ('$.summary.' || x.value) IS NOT 0
  UNION ALL SELECT n, 2, 0, 道 || ': summary.passed が ' || ifnull(r ->> '$.summary.passed', 'undefined') || '、selected が ' || ifnull(r ->> '$.summary.selected', 'undefined') FROM 回 WHERE r ->> '$.summary.selected' IS 0 OR r ->> '$.summary.passed' IS NOT r ->> '$.summary.selected'
  UNION ALL SELECT n, 3, 0, 道 || ': run.errors が ' || json_array_length(r, '$.errors') || ' 件' FROM 回 WHERE json_array_length(r, '$.errors') > 0
) ORDER BY n, o, k;
