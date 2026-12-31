-- 先に: adjust-common.sql
-- 調べて合わせるサブエージェントが書いた adapter-notes.json の形を確かめる。hooks(アダプタの差し込み口に書いた処理)と fills(測る前に呼ばれて書き直した記入)を合わせて 1 つ以上を持つ
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/adjust-check-notes.sql tmp:=<一時フォルダ>
-- 終了: 0 は合格(最後の行に、同じ失敗が続いた回数)。1 は外れ(「外れ: <道>: <理由>」を 1 行ずつ)。2 は読めないファイルか引数の誤り
INSERT INTO 中止の語 VALUES ('記録を確かめる');
INSERT INTO 読むもの VALUES (1, 'adapter-notes.json', 1);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '記録', '調べて合わせた記録を確かめられない(' || 理由 || ')', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM (SELECT * FROM 呼び UNION ALL SELECT * FROM 読めない) ORDER BY 順;
CREATE VIEW N(n) AS SELECT j FROM 本 WHERE 名 = 'adapter-notes.json';
CREATE VIEW 場(probe, dir) AS SELECT CASE WHEN 在るか(rtrim(d, '/') || '/probe.json') THEN 'probe.json' ELSE 'なし' END, 解く(rtrim(d, '/') || '/probe') FROM 一時;
CREATE VIEW 確(i, t, c) AS SELECT j.key, j.type, j.value FROM N, json_each(N.n, '$.checks') j WHERE json_type(N.n, '$.checks') = 'array';
CREATE VIEW 確の道(i, test, a) AS SELECT i, c ->> '$.test', つなぐ((SELECT d FROM 一時), c ->> '$.test') FROM 確 WHERE t = 'object' AND json_type(c, '$.test') = 'text' AND 刈る(c ->> '$.test') <> '';
CREATE VIEW 埋(i, t, f) AS SELECT j.key, j.type, j.value FROM N, json_each(N.n, '$.fills') j WHERE json_type(N.n, '$.fills') = 'array';
CREATE VIEW 差(i, t, h) AS SELECT j.key, j.type, j.value FROM N, json_each(N.n, '$.hooks') j WHERE json_type(N.n, '$.hooks') = 'array';
CREATE VIEW 試(i, t, v) AS SELECT j.key, j.type, j.value FROM N, json_each(N.n, '$.attempts') j WHERE json_type(N.n, '$.attempts') = 'array';
CREATE VIEW 欄(順, i, 次, 道, 理由) AS
  SELECT 0, 0, 0, '$', 'オブジェクトでない' FROM N WHERE json_type(n) <> 'object'
  UNION ALL SELECT 1, 0, 0, 'failure', '測るテストの失敗の 1 行目の文字がない' FROM N WHERE json_type(n) = 'object' AND NOT COALESCE(json_type(n, '$.failure') = 'text' AND 刈る(n ->> '$.failure') <> '', 0)
  UNION ALL SELECT 2, 0, 0, 'probe', '「' || probe || '」でない(一時フォルダに probe.json が' || iif(probe = 'なし', 'ない', 'ある') || ')' FROM N, 場 WHERE json_type(n) = 'object' AND NOT COALESCE(json_type(n, '$.probe') = 'text' AND n ->> '$.probe' = probe, 0)
  UNION ALL SELECT 3, -1, 0, 'checks', '配列でない' FROM N WHERE json_type(n) = 'object' AND json_type(n, '$.checks') IS NOT 'array'
  UNION ALL SELECT 3, i, 0, 'checks[' || i || ']', 'オブジェクトでない' FROM 確 WHERE t <> 'object'
  UNION ALL SELECT 3, i, 1, 'checks[' || i || '].test', 'ファイルのパスがない' FROM 確 WHERE t = 'object' AND NOT EXISTS (SELECT 1 FROM 確の道 p WHERE p.i = 確.i)
  UNION ALL SELECT 3, i, 1, 'checks[' || i || '].test', '「' || test || '」が、' || dir || ' の下にない' FROM 確の道, 場 WHERE substr(a, 1, length(dir) + 1) <> dir || '/' OR substr(a, length(dir) + 2, 2) = '..'
  UNION ALL SELECT 3, i, 1, 'checks[' || i || '].test', '「' || test || '」のファイルがない' FROM 確の道, 場 WHERE substr(a, 1, length(dir) + 1) = dir || '/' AND substr(a, length(dir) + 2, 2) <> '..' AND NOT ファイルか(a)
  UNION ALL SELECT 3, i, 2, 'checks[' || i || '].found', '分かったことの文字がない' FROM 確 WHERE t = 'object' AND NOT COALESCE(json_type(c, '$.found') = 'text' AND 刈る(c ->> '$.found') <> '', 0)
  UNION ALL SELECT 4, -1, 0, 'fills', '配列でない' FROM N WHERE json_type(n) = 'object' AND json_type(n, '$.fills') IS NOT NULL AND json_type(n, '$.fills') <> 'array'
  UNION ALL SELECT 4, i, 0, 'fills[' || i || ']', 'オブジェクトでない' FROM 埋 WHERE t <> 'object'
  UNION ALL SELECT 4, i, 1, 'fills[' || i || '].file', '「' || COALESCE(f ->> '$.file', CASE WHEN json_type(f, '$.file') = 'null' THEN 'null' ELSE 'undefined' END) || '」が kit.json、kit-db.json、target-fix.json のどれでもない' FROM 埋 WHERE t = 'object' AND NOT COALESCE(f ->> '$.file' IN ('kit.json', 'kit-db.json', 'target-fix.json'), 0)
  UNION ALL SELECT 4, i, 2, 'fills[' || i || '].path', '書き直した欄の道の文字がない' FROM 埋 WHERE t = 'object' AND NOT COALESCE(json_type(f, '$.path') = 'text' AND 刈る(f ->> '$.path') <> '', 0)
  UNION ALL SELECT 4, i, 3, 'fills[' || i || '].what', '書き直したことの文字がない' FROM 埋 WHERE t = 'object' AND NOT COALESCE(json_type(f, '$.what') = 'text' AND 刈る(f ->> '$.what') <> '', 0)
  UNION ALL SELECT 4, i, 4, 'fills[' || i || '].why', '理由の文字がない' FROM 埋 WHERE t = 'object' AND NOT COALESCE(json_type(f, '$.why') = 'text' AND 刈る(f ->> '$.why') <> '', 0)
  UNION ALL SELECT 5, -1, 0, 'hooks', '配列でない' FROM N WHERE json_type(n) = 'object' AND json_type(n, '$.hooks') IS NOT 'array'
  UNION ALL SELECT 5, -1, 0, 'hooks', 'hooks と fills のどちらも空(差し込み口に書いた処理か、書き直した記入を 1 つ以上書く)' FROM N WHERE json_type(n) = 'object' AND json_type(n, '$.hooks') = 'array' AND NOT EXISTS (SELECT 1 FROM 差) AND NOT EXISTS (SELECT 1 FROM 埋)
  UNION ALL SELECT 5, i, 0, 'hooks[' || i || ']', 'オブジェクトでない' FROM 差 WHERE t <> 'object'
  UNION ALL SELECT 5, i, 1, 'hooks[' || i || '].name', '「' || COALESCE(h ->> '$.name', CASE WHEN json_type(h, '$.name') = 'null' THEN 'null' ELSE 'undefined' END) || '」が afterOpen、narrow、waitShown、patchRow のどれでもない' FROM 差 WHERE t = 'object' AND NOT COALESCE(h ->> '$.name' IN ('afterOpen', 'narrow', 'waitShown', 'patchRow'), 0)
  UNION ALL SELECT 5, i, 2, 'hooks[' || i || '].what', '変えたことの文字がない' FROM 差 WHERE t = 'object' AND NOT COALESCE(json_type(h, '$.what') = 'text' AND 刈る(h ->> '$.what') <> '', 0)
  UNION ALL SELECT 5, i, 3, 'hooks[' || i || '].why', '理由の文字がない' FROM 差 WHERE t = 'object' AND NOT COALESCE(json_type(h, '$.why') = 'text' AND 刈る(h ->> '$.why') <> '', 0)
  UNION ALL SELECT 6, 0, 0, 'attempts', '文字列の 1 つ以上の配列でない' FROM N WHERE json_type(n) = 'object' AND (NOT EXISTS (SELECT 1 FROM 試) OR EXISTS (SELECT 1 FROM 試 WHERE t <> 'text'));
CREATE VIEW 尾(k) AS SELECT COUNT(*) FROM 試 WHERE i > COALESCE((SELECT MAX(i) FROM 試 WHERE v IS NOT (SELECT v FROM 試 ORDER BY i DESC LIMIT 1)), -1);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array('外れ: ' || 道 || ': ' || 理由 ORDER BY 順, i, 次) FROM 欄) WHERE EXISTS (SELECT 1 FROM 欄)
  UNION ALL SELECT '表示', json_array('合格: ' || (SELECT rtrim(d, '/') FROM 一時) || '/adapter-notes.json', '同じ失敗が続いた回数: ' || (SELECT k FROM 尾)) WHERE NOT EXISTS (SELECT 1 FROM 欄)
  UNION ALL SELECT '終了', 1 WHERE EXISTS (SELECT 1 FROM 欄);
