-- 目的: 仕様台帳の検査.mjs の read-current-entries、check-layers、write-results が、書く前に止まる条件と、止まる文を決める
-- 入力: 事実(中身)。段ごとに要る欄だけを持つ
--   上書き: {段, 上書き(--overwrite があるか), 違うファイル: [書くと中身が変わる、今あるファイルの表示の道]}。--overwrite がないときに、出す物の 止める に道を返す
--   要件の記載: {段, 件数, 文書: 設計の文書のフォルダ}。今の回: {段, 道: spec.db, ある}。検査の結果: {段, 道, ある}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 事 AS SELECT 中身 AS d, 中身 ->> '$."段"' AS 段 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '要件の記載', '今の文書に要件の記載がない(' || (d ->> '$."文書"') || ')', '文書のフォルダのパスを確かめてから、もう一度実行する(要件の文書は、前の回の spec.db に残る読み方が決める要件のフォルダに置く)', 1 FROM 事 WHERE 段 = '要件の記載' AND d ->> '$."件数"' = 0
  UNION ALL SELECT '今の回', (d ->> '$."道"') || ' に今の回がない(今の文書、コード、テストを読み直していない)', '今の文書、コード、テストを読み直す step を行ってから、もう一度実行する', 1 FROM 事 WHERE 段 = '今の回' AND NOT d ->> '$."ある"'
  UNION ALL SELECT '検査の結果', (d ->> '$."道"') || ' に今の回の検査の結果がない(疎通、抜け、ずれを決めていない)', '疎通、抜け、ずれを決める step を行ってから、もう一度実行する', 1 FROM 事 WHERE 段 = '検査の結果' AND NOT d ->> '$."ある"';
CREATE VIEW 出す物(名前, 中身) AS SELECT '止める', json_group_array(f.value ORDER BY f.key) FROM 事, json_each(事.d, '$."違うファイル"') f WHERE 段 = '上書き' AND NOT d ->> '$."上書き"';
