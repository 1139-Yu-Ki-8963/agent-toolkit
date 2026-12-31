-- 前の回の決めた記録のうち、仮が節に残り未決で、中身のハッシュが今と同じ行を、使える決定として一時フォルダに書く(step 4-1)。そういう行が 2 つ以上あるときは、後ろの行を使う。
-- 入力は テスト=<テストケースの JSON> 出力:=<出力先のフォルダ> 一時:=<一時フォルダ> 記録=<出力先のフォルダ>/決めた記録-<工程>.json 元の記録=<テストケースの JSON があるフォルダ>/決めた記録-<工程>.json(どちらもないときは、前の回の記録なし)
-- 先に: 仮の共通.sql
-- 先に: 前の記録.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 順, 場所, 理由, 直し方, 終了 FROM 記録の問題
  UNION ALL SELECT 6, 一時, '節「仮に決めた点」が配列でない', 'テストケースの JSON の形を確かめる', 1 FROM v WHERE 使う記録 IS NOT NULL AND 配列 = 0
  UNION ALL SELECT 7, 一時, '一時フォルダがない: ' || 一時, '一時フォルダの道を確かめて、もう一度実行する', 1 FROM v WHERE NOT フォルダか(一時)) ORDER BY 順;
-- 仮の番号の小さい順
CREATE VIEW 仮ごと AS SELECT g.n, (SELECT 1 FROM 仮の行 x WHERE x.番号 = g.n AND x.順 = (SELECT min(順) FROM 仮の行 m WHERE m.番号 = g.n) AND x.決めた = 0) AS 残る,
  (SELECT 記.d FROM 記録の行 記 WHERE 記.n = g.n AND 記.h = (SELECT h FROM 中身 WHERE 番号 = g.n) ORDER BY 記.順 DESC LIMIT 1) AS 当
  FROM (SELECT DISTINCT n FROM 記録の行) g;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 一時 || '/使える決定の一覧.json', 'json', json_object('版', '1',
    '使える決定', json((SELECT json_group_array(json_object('仮の番号', n, '決めた値', 当 ->> '$."決めた値"', '決めた人', 当 ->> '$."決めた人"', '決めた日', 当 ->> '$."決めた日"') ORDER BY n) FROM 仮ごと WHERE 残る AND 当 IS NOT NULL)),
    '使えなかった', json((SELECT json_group_array(json_object('仮の番号', n, '理由', CASE WHEN 残る IS NULL THEN '節に残っていない' ELSE 'ハッシュが違う' END) ORDER BY n) FROM 仮ごと WHERE 残る IS NULL OR 当 IS NULL))))) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダの権限を確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '表示', json_array('' || json_object('使える決定の件数', (SELECT count(*) FROM 仮ごと WHERE 残る AND 当 IS NOT NULL), '使えなかった件数', (SELECT count(*) FROM 仮ごと WHERE 残る IS NULL OR 当 IS NULL),
    '前の回の記録', ifnull(使う記録, '前の回の記録なし'))) FROM v;
