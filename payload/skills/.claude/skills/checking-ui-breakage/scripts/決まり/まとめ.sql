-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ adjust-check-notes.sql
-- 先に: まとめ.sql/adjust-common.sql
-- 調べて合わせるサブエージェントが書いた adapter-notes.json の形を確かめる。hooks(アダプタの差し込み口に書いた処理)と fills(測る前に呼ばれて書き直した記入)を合わせて 1 つ以上を持つ
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/adjust-check-notes.sql tmp:=<一時フォルダ>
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
-- ■ adjust-check-reply.sql
-- 先に: まとめ.sql/adjust-common.sql
-- 先に: まとめ.sql/adjust-check-notes.sql
-- 調べて合わせるサブエージェントの返り値 adjust-reply.txt の形を確かめ、記録の外れ(決まり/まとめ.sql/adjust-check-notes.sql のビュー「欄」)と、同じ失敗が続いた回数から、次に進む道と、続け方を聞くときの判断の材料を JSON で出す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/adjust-check-reply.sql tmp:=<一時フォルダ> [called:=<測る前に呼んだ step>]
-- 書く: <一時フォルダ>/adjust-rounds.json(呼んだ回の結果、記録の外れ、次の指示文で伝えること)
-- 終了: 0 は次に進む道を 1 行の JSON で出した。2 は中止(返り値の形、記録の 2 回続いた外れ、読めないファイル、引数の誤り)
DROP VIEW 問題; DROP VIEW 出す物;
INSERT INTO 読むもの VALUES (2, 'adjust-rounds.json', 0);
-- 測る前の step と、合格のあとに進む道。SKILL.md の step の番号を振り直したときは、ここも同じ番号に直す
CREATE TABLE 段(step TEXT, 道 TEXT);
INSERT INTO 段 VALUES ('3-2', '点検の道を決め直す'), ('4-2', '点検のテストを書き直す'), ('4-4', '点検のテストを書き直す'), ('4-9', '点検のテストを書き直す');
-- 「step 」を付けて渡されても、番号だけで比べる
CREATE VIEW 呼んだ(step) AS SELECT NULLIF(CASE WHEN 値 GLOB 'step*' THEN ltrim(substr(値, 5)) ELSE 値 END, '') FROM (SELECT (SELECT 値 FROM 値 WHERE 名前 = 'called') AS 値);
CREATE VIEW 返り値(t) AS SELECT 全文(rtrim(d, '/') || '/adjust-reply.txt') FROM 一時;
CREATE TABLE 文 AS SELECT j.key AS i, 刈る(j.value) AS l FROM 返り値, json_each(分ける(t, '\n')) j WHERE t IS NOT NULL AND 刈る(j.value) <> '';
CREATE TABLE 頭(名 TEXT, 測る前 INTEGER, 語 TEXT);
INSERT INTO 頭 VALUES ('変えた', 0, '変えた差し込み口:'), ('変えた', 1, '書き直した記入:'), ('調べた', 0, '調べたこと:'), ('調べた', 1, '調べたこと:'), ('最後', 0, '測るテストの失敗の 1 行目:'), ('最後', 1, '止まった理由:');
CREATE VIEW 値の行(名, v) AS SELECT 名, 刈る(substr(l, length(語) + 1)) FROM 頭, 呼んだ, 文 WHERE 測る前 = (step IS NOT NULL) AND substr(l, 1, length(語)) = 語 AND i = (SELECT MIN(i) FROM 文 WHERE substr(l, 1, length(語)) = 語);
CREATE VIEW 結果(最初, r, 最後) AS SELECT f, CASE f WHEN '結果: 合格' THEN '合格' WHEN '結果: 不合格' THEN '不合格' END, (SELECT v FROM 値の行 WHERE 名 = '最後') FROM (SELECT (SELECT l FROM 文 ORDER BY i LIMIT 1) AS f);
CREATE VIEW 状態(s) AS SELECT COALESCE((SELECT j FROM 本 WHERE 名 = 'adjust-rounds.json'), json_object('rounds', json_array(), 'notesMissed', json('false'), 'pendingTell', NULL));
CREATE TABLE 外れ AS SELECT '外れ: ' || 道 || ': ' || 理由 AS 行 FROM 欄 ORDER BY 順, i, 次;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '返り値', 理由, 次, 2 FROM (
  SELECT 1 AS 順, '決まり/まとめ.sql/adjust-check-reply.sql の呼び出しの形が違う' AS 理由, 'SKILL.md の step のコマンドの形で実行し直す。' AS 次 WHERE NOT EXISTS (SELECT 1 FROM 一時) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り' OR (名前 NOT GLOB '*[^-A-Za-z0-9_]*' AND 名前 NOT IN ('tmp', 'called')))
  UNION ALL SELECT 2, '測る前に呼んだ step が ' || (SELECT group_concat(step, '、') FROM 段) || ' のどれでもない(' || step || ')', '標準エラーの理由を確かめてから、もう一度実行する。' FROM 呼んだ WHERE step NOT IN (SELECT step FROM 段)
  UNION ALL SELECT 3, rtrim(d, '/') || '/adjust-reply.txt を読めない', '調べて合わせた返り値を一時フォルダの adjust-reply.txt に書いてから、もう一度実行する。' FROM 返り値, 一時 WHERE t IS NULL
  UNION ALL SELECT 4, '調べて合わせるサブエージェントの返り値が決めた形と違う(' || COALESCE(最初, '空') || ')', 'サブエージェントを起動するツールが最終の報告を返すかを確かめてから、もう一度実行する。' FROM 結果 WHERE r IS NULL OR NOT EXISTS (SELECT 1 FROM 値の行 WHERE 名 = '変えた') OR NOT EXISTS (SELECT 1 FROM 値の行 WHERE 名 = '調べた') OR (r = '不合格' AND COALESCE(最後, '') = '')
  UNION ALL SELECT 5, '調べて合わせた記録を確かめられない(' || 理由 || ')', '標準エラーの理由を確かめてから、もう一度実行する。' FROM 読めない
  -- 記録が 2 回続けて外れたときは、同じ指示文で直らないので止める
  UNION ALL SELECT 6, '調べて合わせた記録が 2 回続けて確かめに外れた(' || (SELECT 行 FROM 外れ LIMIT 1) || ')', '外れの行が挙げた欄を確かめてから、もう一度実行する。' FROM 状態 WHERE EXISTS (SELECT 1 FROM 外れ) AND s ->> '$.notesMissed'
) ORDER BY 順;
-- 判断の材料。試したことは書き直した記入と差し込み口、分かったことは調べた結果と書き直した理由
CREATE VIEW 材料(試した, 分かった) AS SELECT
  COALESCE((SELECT group_concat(x, '、' ORDER BY k, i) FROM (SELECT 0 AS k, i, (f ->> '$.file') || ' の ' || (f ->> '$.path') || ': ' || (f ->> '$.what') AS x FROM 埋 UNION ALL SELECT 1, i, (h ->> '$.name') || ': ' || (h ->> '$.what') FROM 差)), 'なし'),
  COALESCE((SELECT group_concat(x, '、' ORDER BY k, i) FROM (SELECT 0 AS k, i, c ->> '$.found' AS x FROM 確 UNION ALL SELECT 1, i, f ->> '$.why' FROM 埋)), 'なし');
CREATE VIEW 道筋(j) AS SELECT CASE
  WHEN EXISTS (SELECT 1 FROM 外れ) THEN json_object('result', '記録の外れ')
  WHEN r = '合格' THEN json_object('result', COALESCE((SELECT 道 FROM 段 WHERE 段.step = 呼んだ.step), '合格'), 'count', k)
  ELSE json_object('result', iif(k >= 3, '続け方を聞く', 'やり直す'), 'count', k, 'happening', 最後, iif(step IS NULL, 'failure', 'stopped'), 最後, 'tried', 試した, 'found', 分かった) END
  FROM 結果, 呼んだ, 尾, 材料;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', rtrim(d, '/') || '/adjust-rounds.json', 'json', json(json_set(
    CASE WHEN EXISTS (SELECT 1 FROM 外れ) THEN json_set(s, '$.notesMissed', json('true'), '$.pendingTell', '記録の外れ: ' || (SELECT group_concat(行, '、') FROM 外れ)) ELSE json_set(s, '$.notesMissed', json('false')) END,
    '$.rounds[#]', json_object('called', step, 'result', iif(EXISTS (SELECT 1 FROM 外れ), '記録の外れ', r)))))) FROM 一時, 状態, 呼んだ, 結果
  UNION ALL SELECT '書けない', json_object('理由', '調べて合わせた返り値を確かめられない({先} を書けない)', '次', '標準エラーの理由を確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_array(j) FROM 道筋;
-- ■ adjust-check-result.sql
-- 先に: まとめ.sql/adjust-common.sql
-- facts.json と values.json から、合わせたあとの合格を決める。AI は決めない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/adjust-check-result.sql tmp:=<一時フォルダ>
-- 終了: 0 は合格。1 は外れ(「外れ: <道>: <理由>」を 1 行ずつ)。2 は読めないファイルか引数の誤り
INSERT INTO 中止の語 VALUES ('測った結果を確かめる');
INSERT INTO 読むもの VALUES (1, 'facts.json', 1), (2, 'values.json', 1);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '結果', '合わせたあとの測った結果を確かめられない(' || 理由 || ')', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM (SELECT * FROM 呼び UNION ALL SELECT * FROM 読めない) ORDER BY 順;
CREATE VIEW J AS SELECT (SELECT j FROM 本 WHERE 名 = 'facts.json') AS f, (SELECT j FROM 本 WHERE 名 = 'values.json') AS v;
CREATE VIEW 走(i, c, s, r) AS SELECT j.key, j.value ->> '$.condition', j.value ->> '$.state', j.value FROM J, json_each(J.f, '$.runs') j WHERE json_type(J.f, '$.runs') = 'array' AND j.type = 'object';
CREATE VIEW 点(r) AS SELECT DISTINCT COALESCE(j.value -> '$.row', 'u') FROM J, json_each(J.v, '$.values') j WHERE json_type(J.v, '$.values') = 'array' AND j.type = 'object' AND j.value ->> '$.state' = 'worst' AND json_type(j.value, '$.search') = 'array' AND json_array_length(j.value, '$.search') > 0;
CREATE VIEW 断(x, i, state) AS SELECT j.value, j.key, j.value ->> '$.state' FROM J, json_each(J.f, '$.rejected') j WHERE json_type(J.f, '$.rejected') = 'array' AND j.type = 'object';
CREATE VIEW 可(n) AS SELECT COUNT(*) FROM 点 WHERE r NOT IN (SELECT COALESCE(x -> '$.row', 'u') FROM 断 WHERE state = 'worst');
CREATE VIEW 悪(r) AS SELECT r FROM 走 WHERE c = 'normal' AND s = 'worst' ORDER BY i LIMIT 1;
CREATE VIEW 出(n) AS SELECT CASE WHEN json_type(r, '$.rowsFound') IN ('integer', 'real') THEN r ->> '$.rowsFound' ELSE 0 END FROM 悪;
CREATE VIEW ふ(r) AS SELECT r FROM 走 WHERE c = 'normal' AND s = 'sample' ORDER BY i LIMIT 1;
CREATE VIEW 生(i, s) AS SELECT e.id, CASE WHEN e.type = 'text' THEN e.value ELSE 字(e.value) END FROM J, json_each(J.v, '$.sets.sample[0]') e WHERE json_type(J.v, '$.sets.sample') = 'array' AND json_type(J.v, '$.sets.sample[0]') = 'object' AND e.type IN ('text', 'integer', 'real');
CREATE VIEW 詰(i, s) AS SELECT i, 刈る((SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(生.s, '[ \t\r\n]+')))) FROM 生;
CREATE VIEW 画(i, s) AS SELECT i, (SELECT group_concat(value, '0' ORDER BY key) FROM json_each(分ける(詰.s, '\d+'))) FROM 詰;
CREATE VIEW 針(i, s) AS SELECT MIN(i), s FROM 画 WHERE s <> '' AND NOT regexp('^[0\s.,:/+\-]*$', s) GROUP BY s;
CREATE VIEW 文(t) AS SELECT CASE WHEN instr(e.value, char(9)) > 0 THEN substr(e.value, instr(e.value, char(9)) + 1) ELSE CAST(e.value AS TEXT) END FROM ふ, json_each(ふ.r, '$.texts') e WHERE json_type(ふ.r, '$.texts') = 'array';
CREATE VIEW 欄(順, 道, 理由) AS
  SELECT 1, 'facts.json', 'condition normal、state worst の測った結果がない' WHERE NOT EXISTS (SELECT 1 FROM 悪)
  UNION ALL SELECT 1, 'values.json', '値の文字を持つ点検用の行がない' WHERE EXISTS (SELECT 1 FROM 悪) AND NOT EXISTS (SELECT 1 FROM 点)
  UNION ALL SELECT 1, 'facts.json', 'DB が、値の文字を持つ点検用の行を 1 行も受け付けなかった' FROM 可 WHERE EXISTS (SELECT 1 FROM 悪) AND EXISTS (SELECT 1 FROM 点) AND 可.n = 0
  UNION ALL SELECT 1, 'facts.json', '画面に出た点検用の行が ' || 字(出.n) || ' 行で、DB が受け付けた ' || 可.n || ' 行と違う' || iif(出.n > 0 AND 出.n < 可.n, '(一部だけ出た)', '') FROM 出, 可 WHERE EXISTS (SELECT 1 FROM 点) AND 可.n > 0 AND 出.n <> 可.n
  UNION ALL SELECT 2, 'facts.json', 'condition normal、state sample の測った結果がない' WHERE NOT EXISTS (SELECT 1 FROM ふ)
  UNION ALL SELECT 2, 'values.json', 'sets.sample[0] に、画面の文字で確かめられる文字か数の値がない' WHERE EXISTS (SELECT 1 FROM ふ) AND NOT EXISTS (SELECT 1 FROM 針)
  UNION ALL SELECT 2, 'facts.json', 'ふだんのデータの画面に、ふだんの 1 行の値の文字(' || (SELECT group_concat('「' || s || '」', '、' ORDER BY i) FROM (SELECT i, s FROM 針 ORDER BY i LIMIT 3)) || ')が出ていない' WHERE EXISTS (SELECT 1 FROM ふ) AND EXISTS (SELECT 1 FROM 針) AND NOT EXISTS (SELECT 1 FROM 文, 針 WHERE instr(文.t, 針.s) > 0);
-- 1,000 件の状態(状態 many)で、画面の一覧に出た行の数(listRows)が、DB が受け付けた行より少ないときの、受け付けた行の数。画面に出た行の数は、実行ごとに変わるので出さない
CREATE VIEW 多(n) AS SELECT inserted FROM (SELECT (SELECT r ->> '$.listRows' FROM 走 WHERE c = 'normal' AND s = 'many' AND json_type(r, '$.listRows') IN ('integer', 'real') AND i = (SELECT MIN(i) FROM 走 WHERE c = 'normal' AND s = 'many')) AS shown,
    json_array_length(v, '$.sets.many') - (SELECT COUNT(DISTINCT CASE WHEN json_type(x, '$.index') IS NULL THEN 'n' || i ELSE x -> '$.index' END) FROM 断 WHERE state = 'many' AND COALESCE(x ->> '$.unmakeable', 0) IN (0, '')) AS inserted
  FROM J WHERE json_type(v, '$.sets.many') = 'array') WHERE shown < inserted;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array('外れ: ' || 道 || ': ' || 理由 ORDER BY 順) FROM 欄) WHERE EXISTS (SELECT 1 FROM 欄)
  UNION ALL SELECT '表示', (SELECT json_group_array(s ORDER BY k) FROM (SELECT 1 AS k, '合格: 点検用の行 ' || n || ' 行がすべて画面に出て、ふだんの 1 行の値の文字も出た' AS s FROM 可
      UNION ALL SELECT 2, '一部だけ: 1,000 件の状態は、DB が受け付けた ' || n || ' 行のすべては画面に出なかった(画面が一度に出す数に上限がある(ページ分けか API の上限)。崩れではないので合わせず、レポートに理由を載せる)' FROM 多)) WHERE NOT EXISTS (SELECT 1 FROM 欄)
  UNION ALL SELECT '終了', 1 WHERE EXISTS (SELECT 1 FROM 欄);
-- ■ adjust-common.sql
-- まとめ.sql/adjust-*.sql の共通。使う決まりは、表「読むもの」に、一時フォルダから読むファイルと、要るかと、中止の「理由」の頭を入れる
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 読むもの(順 INTEGER, 名 TEXT, 要る INTEGER);
CREATE TABLE 中止の語(何 TEXT);
CREATE VIEW 一時(d) AS SELECT 値 FROM 値 WHERE 名前 = 'tmp' AND 値 <> '';
CREATE VIEW 道(順, 名, 要る, p) AS SELECT 順, 名, 要る, rtrim(d, '/') || '/' || 名 FROM 読むもの, 一時;
CREATE VIEW 本(名, j) AS SELECT 名, CASE WHEN json_valid(全文(p)) THEN json(全文(p)) END FROM 道 WHERE 在るか(p);
CREATE VIEW 読めない(順, 理由) AS
  SELECT 順, 名 || ' がない(' || p || ')' FROM 道 WHERE 要る AND NOT 在るか(p)
  UNION ALL SELECT 順, 名 || ' を JSON として読めない' FROM 道 WHERE 在るか(p) AND NOT COALESCE(json_valid(全文(p)), 0);
CREATE VIEW 呼び(順, 理由) AS SELECT 0, '引数が、' || 何 || 'の決まりの使い方に合わない' FROM 中止の語
  WHERE NOT EXISTS (SELECT 1 FROM 一時) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り' OR (名前 NOT GLOB '*[^-A-Za-z0-9_]*' AND 名前 <> 'tmp'));
-- ■ adjust-decide.sql
-- 先に: まとめ.sql/adjust-common.sql
-- DB に入れる道の測るテストが失敗したときに、failure.json と probe.json(all-rejected は kit-rows.json も)から、合わせ方を決めて adjust.json に書く。AI は決めない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/adjust-decide.sql tmp:=<一時フォルダ>
-- not-shown: probe.json の rejected が真か、tries に shown が真の回がないときは、合わせ方がない。最初に出た回の way の中の何回目か p から、narrow = { tries: p と 3 の大きい方, waitMs: 5000 とその回の秒の 2 倍のミリ秒の大きい方, reopen: way が reopen か }
-- all-rejected: 採番なしの主キーは、型が文字の型なら mark、数の型なら max(表が子の表なら keys.child、親の表なら keys.parent)。値なしは fill に、ふだんの 1 行のその列の値(null でないとき)か、型ごとの決まった値(数 0、真偽 false、ほかは空の文字)を追加する。長さと、一意の重なりと、型を決められない主キーは、合わせ方がない
-- unknown-headings: 見出しのすべてが、probe.json の columns で holdsRowValue が false なら、adjust.json を書かずに、項目にしない見出しを書く step を示す
-- 終了: 0 は書いた・書く step を示した。7 は機械の合わせ方がない(「合わせ方がない: …」を 1 行ずつ。合わせられる分は書く)。2 は読めないファイル、tag の食い違い、引数の誤り
INSERT INTO 中止の語 VALUES ('合わせ方を決める');
INSERT INTO 読むもの VALUES (1, 'failure.json', 1), (2, 'probe.json', 1), (4, 'adjust.json', 0);
INSERT INTO 読むもの SELECT 3, 'kit-rows.json', 1 FROM 値 v WHERE v.名前 = 'tmp' AND CASE WHEN json_valid(全文(v.値 || '/failure.json')) THEN 全文(v.値 || '/failure.json') ->> '$.tag' END = 'all-rejected';
CREATE VIEW F AS SELECT (SELECT j FROM 本 WHERE 名 = 'failure.json') AS f, (SELECT j FROM 本 WHERE 名 = 'probe.json') AS p, (SELECT j FROM 本 WHERE 名 = 'kit-rows.json') AS k, (SELECT j FROM 本 WHERE 名 = 'adjust.json') AS a;
CREATE VIEW 種(tag) AS SELECT CASE WHEN json_type(f) = 'object' AND f ->> '$.tag' IN ('not-shown', 'all-rejected', 'unknown-headings') THEN f ->> '$.tag' END FROM F;
CREATE VIEW 外(順, 理由) AS
  SELECT * FROM 呼び UNION ALL SELECT * FROM 読めない
  UNION ALL SELECT 10, 'failure.json の tag が not-shown、all-rejected、unknown-headings のどれでもない' FROM 種 WHERE tag IS NULL
  UNION ALL SELECT 11, 'probe.json の tag(' || CASE WHEN json_type(p) = 'object' THEN COALESCE(p ->> '$.tag', 'undefined') ELSE 'なし' END || ')が、failure.json の tag(' || tag || ')と違う' FROM F, 種 WHERE tag IS NOT NULL AND NOT COALESCE(json_type(p) = 'object' AND p ->> '$.tag' = tag, 0)
  UNION ALL SELECT 12, 'kit-rows.json の child.table がない' FROM F, 種 WHERE tag = 'all-rejected' AND NOT COALESCE(json_type(k) = 'object' AND json_type(k, '$.child') = 'object' AND json_type(k, '$.child.table') = 'text' AND 刈る(k ->> '$.child.table') <> '', 0);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '合わせ方', '合わせ方を決められない(' || 理由 || ')', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM 外 ORDER BY 順;
-- not-shown
CREATE VIEW 回(i, way, shown, s) AS SELECT j.key, j.value -> '$.way', json_type(j.value, '$.shown') = 'true', CASE WHEN json_type(j.value, '$.seconds') IN ('integer', 'real') AND j.value ->> '$.seconds' > 0 THEN j.value ->> '$.seconds' ELSE 0 END
  FROM F, json_each(F.p, '$.tries') j WHERE json_type(F.p, '$.tries') = 'array' AND j.type = 'object';
CREATE VIEW 出た(i, way, s) AS SELECT i, way, s FROM 回 WHERE shown ORDER BY i LIMIT 1;
CREATE VIEW 絞り(narrow) AS SELECT json_object('tries', max((SELECT COUNT(*) FROM 回 WHERE 回.i <= 出た.i AND 回.way IS 出た.way), 3), 'waitMs', max(5000, CAST(round(s * 2000) AS INTEGER)), 'reopen', json(iif(way IS '"reopen"', 'true', 'false'))) FROM 出た, F, 種 WHERE tag = 'not-shown' AND json_type(p, '$.rejected') IS NOT 'true';
-- all-rejected
CREATE VIEW 列(i, tbl, col, why, type, side) AS
  SELECT j.key, j.value ->> '$.table', j.value ->> '$.column', j.value ->> '$.why', COALESCE(j.value ->> '$.type', ''),
    CASE WHEN j.value ->> '$.table' = F.k ->> '$.child.table' THEN 'child' WHEN json_type(F.k, '$.parent') = 'object' AND j.value ->> '$.table' = F.k ->> '$.parent.table' THEN 'parent' END
  FROM F, 種, json_each(F.p, '$.columns') j WHERE tag = 'all-rejected' AND json_type(F.p, '$.columns') = 'array';
CREATE VIEW 主(i, side, way) AS SELECT i, side, CASE WHEN regexp('uuid', lower(type)) THEN NULL WHEN regexp('char|text|clob|string|uuid', lower(type)) THEN 'mark' WHEN regexp('int|num|dec|real|float|double|serial', lower(type)) THEN 'max' END FROM 列 WHERE why = '採番なしの主キー';
CREATE VIEW 鍵(side, way, 順) AS SELECT side, (SELECT way FROM 主 z WHERE z.side = m.side AND z.way IS NOT NULL ORDER BY i DESC LIMIT 1), MIN(i) FROM 主 m WHERE side IS NOT NULL AND way IS NOT NULL GROUP BY side;
CREATE VIEW 埋(i, side, col, v) AS SELECT c.i, c.side, c.col, COALESCE(
    (SELECT CASE e.type WHEN 'text' THEN json_quote(e.value) WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' WHEN 'object' THEN e.value WHEN 'array' THEN e.value ELSE F.k -> e.fullkey END FROM F, json_each(F.k, '$.' || c.side || '.row') e WHERE json_type(F.k, '$.' || c.side || '.row') = 'object' AND e.key = c.col AND e.type <> 'null'),
    CASE WHEN regexp('bool|bit', lower(c.type)) THEN 'false' WHEN regexp('int|num|dec|real|float|double|serial', lower(c.type)) THEN '0' ELSE '""' END)
  FROM 列 c WHERE c.why = '値なし' AND c.side IS NOT NULL;
CREATE VIEW 埋める(i, side, col, v) AS SELECT * FROM 埋 a WHERE NOT EXISTS (SELECT 1 FROM 埋 b WHERE b.side = a.side AND b.col IS a.col AND b.i > a.i);
-- unknown-headings
CREATE VIEW 見(i, h, j) AS SELECT j.key, j.value, F.f -> j.fullkey FROM F, 種, json_each(F.f, '$.detail.headings') j WHERE tag = 'unknown-headings' AND json_type(F.f, '$.detail.headings') = 'array';
CREATE VIEW 見の列(i, c) AS SELECT 見.i, (SELECT c.value FROM F, json_each(F.p, '$.columns') c WHERE json_type(F.p, '$.columns') = 'array' AND c.type = 'object' AND c.value -> '$.heading' IS 見.j ORDER BY c.key LIMIT 1) FROM 見;
CREATE VIEW 無(組, i, 文) AS
  SELECT 1, 0, 'DB が、調べる行を受け付けなかった(probe.json の rejected が真)' FROM F, 種 WHERE tag = 'not-shown' AND json_type(p, '$.rejected') = 'true'
  UNION ALL SELECT 1, 0, '絞り込みのやり直しと開き直しのどの回でも、行が出なかった(probe.json の tries に shown が真の回がない)' FROM F, 種 WHERE tag = 'not-shown' AND json_type(p, '$.rejected') IS NOT 'true' AND NOT EXISTS (SELECT 1 FROM 出た)
  UNION ALL SELECT 1, 0, 'probe.json の columns が空(DB が受け付けない列が見つからない)' FROM 種 WHERE tag = 'all-rejected' AND NOT EXISTS (SELECT 1 FROM 列)
  UNION ALL SELECT 2, i, COALESCE(tbl, 'undefined') || '.' || COALESCE(col, 'undefined') || '(' || COALESCE(why, 'undefined') || ')' FROM 列
    WHERE CASE WHEN why = '採番なしの主キー' THEN side IS NULL OR (SELECT way FROM 主 WHERE 主.i = 列.i) IS NULL WHEN why = '値なし' THEN side IS NULL ELSE 1 END
  UNION ALL SELECT 1, 0, 'failure.json の detail.headings が空' FROM 種 WHERE tag = 'unknown-headings' AND NOT EXISTS (SELECT 1 FROM 見)
  UNION ALL SELECT 2, 見.i, '「' || h || '」' || CASE WHEN c IS NULL THEN '(probe.json の columns にない見出し)' ELSE '(列の行の文字が、ふだんの 1 行の値を含む)' END FROM 見 JOIN 見の列 USING (i) WHERE c IS NULL OR json_type(c, '$.holdsRowValue') IS NOT 'false';
CREATE VIEW 決めた(順, 名, v) AS
  SELECT 1, 'narrow', narrow FROM 絞り
  UNION ALL SELECT 2, 'keys', (SELECT json_group_object(side, way ORDER BY 順) FROM 鍵) WHERE EXISTS (SELECT 1 FROM 鍵)
  UNION ALL SELECT 3, 'fill', (SELECT json_group_array(json_object('side', side, 'column', col, 'value', json(v)) ORDER BY i) FROM 埋める) WHERE EXISTS (SELECT 1 FROM 埋める);
CREATE VIEW 前(a) AS SELECT CASE WHEN json_type(a) = 'object' THEN a ELSE '{}' END FROM F;
CREATE VIEW 鍵の重ね(k, v, 順) AS
  SELECT key, value, ord FROM (
    SELECT j.key AS key, COALESCE((SELECT way FROM 鍵 WHERE side = j.key), j.value) AS value, j.id AS ord FROM 前, json_each(前.a, '$.keys') j WHERE json_type(前.a, '$.keys') = 'object'
    UNION ALL SELECT side, way, 1000000000 + 順 FROM 鍵 WHERE NOT EXISTS (SELECT 1 FROM 前, json_each(前.a, '$.keys') j WHERE json_type(前.a, '$.keys') = 'object' AND j.key = 鍵.side));
CREATE VIEW 埋めの重ね(順, x) AS
  SELECT j.key, CASE j.type WHEN 'text' THEN json_quote(j.value) WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' WHEN 'null' THEN 'null' ELSE j.value END FROM 前, json_each(前.a, '$.fill') j
    WHERE json_type(前.a, '$.fill') = 'array' AND NOT (j.type = 'object' AND EXISTS (SELECT 1 FROM 埋める n WHERE n.side = json_extract(j.value, '$.side') AND n.col IS json_extract(j.value, '$.column')))
  UNION ALL SELECT 1000000000 + i, json_object('side', side, 'column', col, 'value', json(v)) FROM 埋める;
CREATE VIEW 重ね1(a) AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 絞り) THEN json_set(a, '$.narrow', json((SELECT narrow FROM 絞り))) ELSE a END FROM 前;
CREATE VIEW 重ね2(a) AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 鍵) THEN json_set(a, '$.keys', json((SELECT json_group_object(k, v ORDER BY 順) FROM 鍵の重ね))) ELSE a END FROM 重ね1;
CREATE VIEW 重ね3(a) AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 埋める) THEN json_set(a, '$.fill', json((SELECT json_group_array(json(x) ORDER BY 順) FROM 埋めの重ね))) ELSE a END FROM 重ね2;
CREATE VIEW 行(組, i, 文) AS
  SELECT 0, 0, '書いた: ' || (SELECT rtrim(d, '/') FROM 一時) || '/adjust.json(' || (SELECT group_concat(名, '、' ORDER BY 順) FROM 決めた) || ')' WHERE EXISTS (SELECT 1 FROM 決めた)
  UNION ALL SELECT 組, i, '合わせ方がない: ' || 文 FROM 無
  UNION ALL SELECT 3, 0, '書く: 項目にしない見出し ' || (SELECT group_concat('「' || h || '」', '、' ORDER BY i) FROM 見) || '(step 6-2)' FROM 種 WHERE tag = 'unknown-headings' AND NOT EXISTS (SELECT 1 FROM 無);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', (SELECT rtrim(d, '/') FROM 一時) || '/adjust.json', 'json', json((SELECT a FROM 重ね3)))) WHERE EXISTS (SELECT 1 FROM 決めた)
  UNION ALL SELECT '書けない', json_object('理由', '合わせ方を決められない({先} を書けない)', '次', '標準エラーの理由を確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', (SELECT json_group_array(文 ORDER BY 組, i) FROM 行)
  UNION ALL SELECT '終了', 7 WHERE EXISTS (SELECT 1 FROM 無);
-- ■ adjust-summary.sql
-- 先に: まとめ.sql/adjust-common.sql
-- adjust.json、items.json の others、adapter-notes.json、kit-rows.json、kit-db.json、values.json から、合わせたところの 1 行ずつを draft.json の adjusted に書く
-- kit-db.json の一意の列のうち項目の列は、共通の部品が、重なる値の末尾を行ごとの番号に置き換えて入れるので、合わせたところに載せる。識別用の文字を入れる列がなく、主キーの控えで点検用の行を見分けたときも、合わせたところに載せる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/adjust-summary.sql tmp:=<一時フォルダ>
-- 終了: 0 は書いた。2 は読めないファイルか引数の誤り
INSERT INTO 中止の語 VALUES ('合わせたところを書く');
INSERT INTO 読むもの VALUES (1, 'draft.json', 1), (2, 'adjust.json', 0), (3, 'items.json', 0), (4, 'adapter-notes.json', 0), (5, 'kit-rows.json', 0), (6, 'kit-db.json', 0), (7, 'values.json', 0);
CREATE VIEW J AS SELECT (SELECT j FROM 本 WHERE 名 = 'draft.json') AS d, (SELECT j FROM 本 WHERE 名 = 'adjust.json') AS a, (SELECT j FROM 本 WHERE 名 = 'items.json') AS it, (SELECT j FROM 本 WHERE 名 = 'adapter-notes.json') AS n,
  (SELECT j FROM 本 WHERE 名 = 'kit-rows.json') AS k, (SELECT j FROM 本 WHERE 名 = 'kit-db.json') AS db, (SELECT j FROM 本 WHERE 名 = 'values.json') AS v;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '合わせたところ', '合わせたところを下書きに書けない(' || 理由 || ')', '標準エラーの理由を確かめてから、もう一度実行する。', 2
  FROM (SELECT * FROM 呼び UNION ALL SELECT * FROM 読めない UNION ALL SELECT 10, 'draft.json がオブジェクトでない' FROM J WHERE d IS NOT NULL AND json_type(d) <> 'object') ORDER BY 順;
CREATE VIEW 名(n) AS SELECT e.value ->> '$.name' FROM J, json_each(J.it, '$.items') e WHERE json_type(J.it, '$.items') = 'array' AND e.type = 'object';
CREATE VIEW 値の名(n) AS SELECT c.key FROM J, json_each(J.v, '$.sets') s, json_each(CASE WHEN s.type = 'array' THEN s.value ELSE '[]' END) r, json_each(CASE WHEN r.type = 'object' THEN r.value ELSE '{}' END) c WHERE json_type(J.v, '$.sets') = 'object';
CREATE VIEW 控え分け(yes) AS SELECT 1 FROM J WHERE json_type(k, '$.marks') = 'array' AND NOT EXISTS (SELECT 1 FROM json_each(J.k, '$.marks') m WHERE m.type = 'object' AND json_type(m.value, '$.name') = 'text' AND 刈る(m.value ->> '$.name') <> ''
  AND m.value ->> '$.name' NOT IN (SELECT n FROM 名 WHERE n IS NOT NULL UNION ALL SELECT n FROM 値の名));
CREATE VIEW 部(side, p, 呼) AS
  SELECT 'child', CASE WHEN json_type(k, '$.child') = 'object' THEN k -> '$.child' END, '子の表' FROM J
  UNION ALL SELECT 'parent', CASE WHEN json_type(k, '$.parent') = 'object' THEN k -> '$.parent' END, '親の表' FROM J;
CREATE VIEW 表名(side, t) AS SELECT side, CASE WHEN json_type(p, '$.table') = 'text' AND 刈る(p ->> '$.table') <> '' THEN p ->> '$.table' ELSE 呼 END FROM 部;
CREATE VIEW 主列(n) AS SELECT e.key FROM J, json_each(J.k, '$.columns') e WHERE json_type(J.k, '$.columns') = 'object' AND e.type = 'object' AND json_type(e.value, '$.primaryKey') = 'true';
CREATE VIEW 子列(n) AS SELECT e.key FROM J, json_each(J.k, '$.child.row') e WHERE json_type(J.k, '$.child') = 'object' AND json_type(J.k, '$.child.row') = 'object';
CREATE VIEW 鍵列(side, c, i) AS SELECT 部.side, e.key, e.id FROM 部, json_each(部.p, '$.row') e WHERE json_type(部.p, '$.row') = 'object'
  AND CASE WHEN 部.side = 'child' THEN e.key IN (SELECT n FROM 主列)
    ELSE COALESCE(部.p ->> '$.table', 'undefined') || '__' || e.key IN (SELECT n FROM 主列) OR (e.key NOT IN (SELECT n FROM 子列) AND e.key IN (SELECT n FROM 主列)) END;
CREATE VIEW 鍵(side, way, o) AS SELECT s.side, CASE J.a ->> ('$.keys.' || s.side) WHEN 'mark' THEN '識別用の文字と番号' WHEN 'max' THEN '今ある最大の番号の次からの番号' END, s.o FROM J, (SELECT 'child' AS side, 1 AS o UNION ALL SELECT 'parent', 2) s WHERE json_type(J.a, '$.keys') = 'object';
CREATE VIEW 一意(o, i, side, c) AS
  SELECT 1, e.key, 'child', e.value ->> '$.column' FROM J, json_each(J.db, '$.child.unique') e WHERE json_type(J.db, '$.child') = 'object' AND json_type(J.db, '$.child.unique') = 'array' AND e.type = 'object' AND json_type(e.value, '$.column') = 'text' AND 刈る(e.value ->> '$.column') <> ''
  UNION ALL SELECT 2, e.key, 'parent', e.value ->> '$.column' FROM J, json_each(J.db, '$.parent.unique') e WHERE json_type(J.db, '$.parent') = 'object' AND json_type(J.db, '$.parent.unique') = 'array' AND e.type = 'object' AND json_type(e.value, '$.column') = 'text' AND 刈る(e.value ->> '$.column') <> '';
CREATE VIEW 親の短い名(s) AS SELECT (SELECT value FROM json_each(分ける(db ->> '$.parent.table', '\.')) ORDER BY key DESC LIMIT 1) FROM J;
CREATE VIEW 行(組, i, t) AS
  SELECT 1, 0, '点検用の行の見分け方: 識別用の文字を入れられる列が、すべて項目の列か、ないので、入れた行の主キーを控え(work/worst-case/inserted-keys.json)に書いて点検用の行を見分け、その主キーで消した' FROM 控え分け
  UNION ALL SELECT 2, 0, '絞り込みのやり直し: ' || COALESCE(a ->> '$.narrow.tries', 'undefined') || ' 回まで、1 回 ' || 字(round(COALESCE(a ->> '$.narrow.waitMs', 0) / 100.0) / 10) || ' 秒待つ(' || iif(COALESCE(a ->> '$.narrow.reopen', 0) IN (0, ''), '開き直さない', '開き直す') || ')' FROM J WHERE json_type(a, '$.narrow') = 'object'
  UNION ALL SELECT 3, o, '主キーの値の作り方: ' || t || COALESCE('.' || (SELECT c FROM 鍵列 x WHERE x.side = 鍵.side ORDER BY i LIMIT 1), ' の主キー') || ' は' || way FROM 鍵 JOIN 表名 USING (side) WHERE way IS NOT NULL
  UNION ALL SELECT 4, e.key, '値なしの列に入れた値: ' || (SELECT t FROM 表名 WHERE side = iif(e.value ->> '$.side' IS 'child', 'child', 'parent')) || '.' || COALESCE(e.value ->> '$.column', iif(json_type(e.value, '$.column') = 'null', 'null', 'undefined')) FROM J, json_each(J.a, '$.fill') e WHERE json_type(J.a, '$.fill') = 'array' AND e.type = 'object'
  UNION ALL SELECT 5, o * 1000000 + i, '一意の項目の列の値: ' || COALESCE(J.db ->> ('$.' || side || '.table'), 'undefined') || '.' || c || ' は、同じ値の行を入れられないので、DB か同じ状態の前の行と重なる点検用の値だけ、末尾 4 文字を行ごとの番号に置き換えた' FROM 一意, J
    WHERE CASE WHEN side = 'parent' AND c IN (SELECT n FROM 子列) THEN (SELECT COALESCE(s, 'undefined') FROM 親の短い名) || '__' || c ELSE c END IN (SELECT n FROM 名 WHERE n IS NOT NULL)
  UNION ALL SELECT 6, e.key, '項目にしない見出し: 「' || COALESCE(e.value ->> '$.text', iif(json_type(e.value, '$.text') = 'null', 'null', 'undefined')) || '」(' || COALESCE(e.value ->> '$.reason', iif(json_type(e.value, '$.reason') = 'null', 'null', 'undefined')) || ')' FROM J, json_each(J.it, '$.others') e WHERE json_type(J.it, '$.others') = 'array' AND e.type = 'object'
  UNION ALL SELECT 7, e.key, '記入で合わせたところ: ' || COALESCE(e.value ->> '$.file', iif(json_type(e.value, '$.file') = 'null', 'null', 'undefined')) || ' の ' || COALESCE(e.value ->> '$.path', iif(json_type(e.value, '$.path') = 'null', 'null', 'undefined')) || '(' || (SELECT CASE WHEN w = '' OR substr(w, -1) = '。' THEN w ELSE w || '。' END FROM (SELECT 刈る(COALESCE(e.value ->> '$.what', iif(json_type(e.value, '$.what') = 'null', 'null', 'undefined'))) AS w)) || COALESCE(e.value ->> '$.why', iif(json_type(e.value, '$.why') = 'null', 'null', 'undefined')) || ')' FROM J, json_each(J.n, '$.fills') e WHERE json_type(J.n, '$.fills') = 'array' AND e.type = 'object'
  UNION ALL SELECT 8, e.key, 'アダプタで合わせたところ: ' || COALESCE(e.value ->> '$.name', iif(json_type(e.value, '$.name') = 'null', 'null', 'undefined')) || '(' || (SELECT CASE WHEN w = '' OR substr(w, -1) = '。' THEN w ELSE w || '。' END FROM (SELECT 刈る(COALESCE(e.value ->> '$.what', iif(json_type(e.value, '$.what') = 'null', 'null', 'undefined'))) AS w)) || COALESCE(e.value ->> '$.why', iif(json_type(e.value, '$.why') = 'null', 'null', 'undefined')) || ')' FROM J, json_each(J.n, '$.hooks') e WHERE json_type(J.n, '$.hooks') = 'array' AND e.type = 'object'
  UNION ALL SELECT 9, e.key, 'アダプタの前に調べたこと: ' || COALESCE(e.value ->> '$.found', iif(json_type(e.value, '$.found') = 'null', 'null', 'undefined')) FROM J, json_each(J.n, '$.checks') e WHERE json_type(J.n, '$.checks') = 'array' AND e.type = 'object';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', (SELECT rtrim(d, '/') FROM 一時) || '/draft.json', 'json', json(json_set(J.d, '$.adjusted', json((SELECT json_group_array(t ORDER BY 組, i) FROM 行)))))) FROM J
  UNION ALL SELECT '書けない', json_object('理由', '合わせたところを下書きに書けない({先} を書けない)', '次', '標準エラーの理由を確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_array('書いた: ' || (SELECT rtrim(d, '/') FROM 一時) || '/draft.json(合わせたところ ' || (SELECT COUNT(*) FROM 行) || ' 件)');
-- ■ check-adapter-version.sql
-- project-parts.mjs の compare が、プロジェクトの adapter.ts と雛形の、頭の 1 行「// 雛形: <名前> <版>」の版を比べる決まり
-- NUL の字は SQL の関数に渡すと字がそこで切れるので、x に替えてから 1 行目を読む(部品の雛形の名前は出さないので、出す行は変わらない)
-- 入力: 値 部品 と 雛形(ファイルのパス)。出す物: 行(出す行の配列)と、差分(雛形のほうが新しく、差分を出すとき 1)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 頭 AS SELECT 名前, 値 AS p, 全文(値) AS s, 分ける(分ける(replace(replace(json_quote(全文(値)), '\\', '\u005c'), '\u0000', 'x') ->> '$', '\n') ->> '$[0]', '^// 雛形: (\S+) (\d+)\.(\d+)\.(\d+)$') AS m , 在るか(値) AS 在 FROM 値 WHERE 名前 IN ('部品', '雛形');
CREATE VIEW 版 AS SELECT 名前, p, m ->> '$[1]' AS 雛, (m ->> '$[2]') || '.' || (m ->> '$[3]') || '.' || (m ->> '$[4]') AS 字, CAST(m ->> '$[2]' AS INTEGER) AS a, CAST(m ->> '$[3]' AS INTEGER) AS b, CAST(m ->> '$[4]' AS INTEGER) AS c, NOT 在 AS ない, s IS NULL AS 読めない FROM 頭;
CREATE VIEW 比べ AS SELECT c.p, c.ない, c.読めない, c.字 AS 今, t.字 AS 元, t.雛, (t.a, t.b, t.c) > (c.a, c.b, c.c) AS 古い FROM 版 c, 版 t WHERE c.名前 = '部品' AND t.名前 = '雛形';
-- 部品がないときは雛形も部品も読まない。あるのに読めないときは、雛形、部品の順に、読んだときの誤りの文で断る(「なし」と取り違えて上書きしないため)
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 名前, 生の読めない文(p) ->> '$."文"', 'ファイルの権限と、ファイルであることを確かめる', 2 FROM 版
    WHERE 読めない AND NOT (SELECT ない FROM 比べ) AND (名前 = '雛形' OR NOT EXISTS (SELECT 1 FROM 版 WHERE 名前 = '雛形' AND 読めない))
  UNION ALL SELECT '雛形', '雛形 ' || p || ' の 1 行目が「// 雛形: <名前> <版>」の形でない。', 'スキルを入れ直す', 2 FROM 版 WHERE 名前 = '雛形' AND 字 IS NULL AND NOT (SELECT ない OR 読めない FROM 比べ);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '差分', 1 FROM 比べ WHERE NOT ない AND (今 IS NULL OR 古い)
  UNION ALL SELECT '行', CASE WHEN ない THEN json_array('なし: ' || p || '(初回なので、雛形から作る)')
    WHEN 今 IS NULL THEN json_array('雛形が新しい: ' || p || ' の 1 行目に雛形の名前と版がない(雛形は ' || 雛 || ' ' || 元 || ')', '直す提案: 次の差分のうち、4 つの差し込み口の外の行を、プロジェクトの adapter.ts に追加する。差し込み口の中身は変えない。')
    WHEN 古い THEN json_array('雛形が新しい: ' || p || ' は ' || 今 || '、雛形は ' || 元, '直す提案: 次の差分のうち、4 つの差し込み口の外の行を、プロジェクトの adapter.ts に追加し、頭の版の行を雛形の版にする。差し込み口の中身は変えない。')
    ELSE json_array('同じか新しい: ' || p || '(' || 今 || '。雛形は ' || 元 || ')') END FROM 比べ;
-- ■ check-answers-file.sql
-- read-target.js --decide が、答えのファイル target-answers.json がないときに返す行と終了コードを決める決まり。直せる外れは、終了コード 0 と「外れ:」の行で返す(確かめの step が、その行で答えを決める step へ戻るため)
-- 入力: 値 ある(答えのファイルがあるときは 1、ないときは空)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('ある');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 'target-answers.json', '外れ: target-answers.json: ファイルがない', '答えのファイルを書く', 0 FROM 値 WHERE 名前 = 'ある' AND 値 = '';
-- ■ check-data-file.sql
-- 目的: 点検用のデータのファイルを書く前に、values.json に sets があるかと、--name の変数の名前の形を確かめる(make-values.js が動かす)
-- 入力: sets(型だけを残した値)、形(--window、--module、--json)、名前(字でなければ null)。values.json を JSON として読めないときは、入力の代わりに 読みの誤り({文})
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 元 AS SELECT json_type(中身, '$."sets"') AS sets型, 中身 ->> '$."形"' AS 形, 中身 ->> '$."名前"' AS 名前 FROM ファイル WHERE 名前 = '入力';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '読み', 中身 ->> '$."文"', '', 2 FROM ファイル WHERE 名前 = '読みの誤り'
  UNION ALL
  SELECT 'sets', 'values.json に sets がない。make-values.js で values.json を作り直してください。', '', 2 FROM 元 WHERE sets型 IS NOT 'object'
  UNION ALL
  -- window. や export const の後に置ける名前だけを使うため。字数とバイト数が違う名前は、NUL か ASCII でない字を持つ
  SELECT 'name', 形 || ' は --name に、英数字と _ と $ でできた変数の名前を要る', '', 2 FROM 元
  WHERE 形 <> '--json' AND (名前 IS NULL OR 名前 = '' OR length(名前) <> length(CAST(名前 AS BLOB))
    OR 名前 GLOB '*[^A-Za-z0-9_$.]*' OR 名前 GLOB '[0-9.]*' OR 名前 GLOB '*.[0-9.]*' OR 名前 GLOB '*.');
-- ■ check-db-tests.sql
-- make-db-tests.js が、記入の JSON の読み、雛形の空欄の入れ残し、values.json の形を確かめる決まり
-- 入力: 値 段と、事実(「段」の値ごとの欄を持つ 1 つの物)。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替えて渡す
--   読み: 何(読む物の呼び名)、ファイル。JSON として読めなかったときだけ呼ぶ
--   読みの止まり: 読み の欄と、呼び方(--verify、--plan-only、ふつう)。理由は、標準エラーに出す文の全部
--   雛形の空欄: 値「印」([雛形の中の { 字: 空欄の全体, 名 }])、値の名([入れる値の名前])
--   残った空欄: 残り([値を入れたあとに残った最初の空欄。ないときは空の配列])
--   sets の形: sets(values.json の sets。中身は空にして渡す。ないときは欄がない)、組([sets の組ごとの {型(配列、ほか), 数}])。出す物「行の数」は、配列の組の行の合計
--   控え: 読めた、組([控えの child と parent の {型, 数}])。出す物「残す」は、主キーの控えを残すか
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 事(段, j) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '段'), 中身 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 読めない(呼び方, 文) AS SELECT 呼び方, substr(文, 1, instr(文 || char(10), char(10)) - 1) FROM
  (SELECT j ->> '$."呼び方"' AS 呼び方, (j ->> '$."何"') || ' を JSON として読めない(' || (j ->> '$."ファイル"') || ')' AS 文 FROM 事 WHERE 段 = '読みの止まり');
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '行の数', (SELECT COALESCE(SUM(g.value ->> '$."数"'), 0) FROM 事, json_each(j, '$."組"') g WHERE 段 = 'sets の形' AND g.value ->> '$."型"' = '配列')
  -- 読めないときも残す(消すと、入れた行を見分けられなくなる)
  UNION ALL SELECT '残す', iif(EXISTS (SELECT 1 FROM 事 WHERE 段 = '控え' AND (NOT (j ->> '$."読めた"') OR EXISTS (SELECT 1 FROM json_each(j, '$."組"') g WHERE g.value ->> '$."型"' = '配列' AND g.value ->> '$."数"' > 0))), 'true', 'false');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 段, (j ->> '$."何"') || ' を JSON として読めない(' || (j ->> '$."ファイル"') || ')', '', 2 FROM 事 WHERE 段 = '読み'
  UNION ALL SELECT '読みの止まり', '失敗: ' || 文 || iif(呼び方 = '--verify', '', char(10) || '理由: ' || iif(呼び方 = '--plan-only', 'テスト用の DB に入れる行の計画を書けない', '点検用の設定とテストを書けない') || '(' || 文 || ')' || char(10) || 'ユーザーが次にすること: 理由の行が挙げたファイルと記入を確かめてから、もう一度実行する'), '', 2 FROM 読めない
  UNION ALL SELECT * FROM (SELECT 段, '雛形に値を入れていない空欄がある: ' || (m.value ->> '$."字"'), '', 2 FROM 事, json_each(j, '$."印"') m
    WHERE 段 = '雛形の印' AND (m.value ->> '$."名"') NOT IN (SELECT value FROM json_each(j, '$."値の名"')) ORDER BY m.key LIMIT 1)
  UNION ALL SELECT 段, '雛形に値を入れていない空欄がある: ' || (j ->> '$."残り"[0]'), '', 2 FROM 事 WHERE 段 = '残った印' AND json_array_length(j, '$."残り"') > 0
  UNION ALL SELECT 段, 'values.json に sets がない', '', 2 FROM 事 WHERE 段 = 'sets の形' AND json_type(j, '$."sets"') IS NOT 'object';
-- ■ check-facts.sql
-- 先に: まとめ.sql/check-items.sql
-- 先に: まとめ.sql/check-kit.sql
-- 後に: まとめ.sql/facts-common.sql
-- AI が書いた記入 1 つ(target-answers、items、switch、kit、kit-db、overwrite)を、決まり/まとめ.sql/facts-common.sql の確かめ(形、根拠、決まらない、外れた回数)と、問いの答えの id の過不足で確かめる
-- 使い方: node ../../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-facts.sql 種類:=<記入の種類> 記入:=<JSON のファイル> tmp:=<一時フォルダ> [base:=<根拠のファイルの基準のフォルダ。既定は今のフォルダ>]
-- 読む: 記入、references/<種類>.schema.json、根拠のファイル、<一時フォルダ>/target-questions.json(種類 target-answers のとき。読めないときは id を確かめない)
-- 終了: 0 は合格、1 は外れ(「外れ:」の行)、6 は決まらない(「決まらない:」の行)か 2 回直しても外れた(「止まる:」の行)、2 は引数の誤りか、形のファイルを読めない
-- 種類 items は、値 行(ふだんの 1 行の JSON。字は空にしてよい)と 道(点検の道)があるとき、決まり/まとめ.sql/check-items.sql の確かめを加える。種類 kit と kit-db は、決まり/まとめ.sql/check-kit.sql の確かめを加える
-- 値 追加([{ path, reason }])は、切り替えの組み立てで見つかった外れ。値 下見 があるときは、合格しても外れた回数を消さない(あとの確かめが残っているため)
-- 消してよい: {"フォルダ": "{tmp}/attempts", "名前": "{種類}"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数(種類, 道, 基準, tmp) AS SELECT max(iif(名前 = '種類', 値, NULL)), max(iif(名前 = '記入', 値, NULL)), COALESCE(max(iif(名前 = 'base', 値, NULL)), ''), max(iif(名前 = 'tmp', 値, NULL)) FROM 値;
CREATE VIEW 記入(種類, 道, 基準, tmp) AS SELECT 種類, 道, 基準, tmp FROM 引数 WHERE 種類 IN ('request', 'target-answers', 'items', 'switch', 'kit', 'kit-db', 'texts', 'overwrite') AND 道 <> '' AND tmp <> '' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/まとめ.sql/check-facts.sql の引数の形が違う。', 'SKILL.md の step のコマンドの形で実行し直す。', 2 WHERE NOT EXISTS (SELECT 1 FROM 記入)
  UNION ALL SELECT '記入', '記入を確かめられない(' || 理由 || ')。', '記入の JSON のファイルを確かめてから、もう一度実行する。', 2 FROM 確かめられない;
CREATE TABLE 問い AS SELECT key AS i, value ->> '$.id' AS id FROM (SELECT 読み解く(全文(rtrim(tmp, '/') || '/target-questions.json')) AS q FROM 記入 WHERE 種類 = 'target-answers'), json_each(q, iif(json_type(q) = 'array', '$', '$.questions')) WHERE json_type(value, '$.id') = 'text';
CREATE VIEW 答え(i, id) AS SELECT e.key, e.value ->> '$.id' FROM 記入の中身, json_each(iif(種類 = 'target-answers' AND 形 ->> '$.code' = 0, j, '{}'), '$.answers') e WHERE EXISTS (SELECT 1 FROM 問い);
CREATE VIEW 追加の外れ(順, 道, 理由) AS
  SELECT printf('1%06d1', i), 'answers[' || i || '].id', 'id「' || id || '」の答えが 2 回ある' FROM 答え a WHERE EXISTS (SELECT 1 FROM 答え b WHERE b.id = a.id AND b.i < a.i)
  UNION ALL SELECT printf('1%06d2', i), 'answers[' || i || '].id', 'id「' || id || '」は、問いの一覧にない' FROM 答え WHERE id NOT IN (SELECT id FROM 問い)
  UNION ALL SELECT printf('2%06d', i), 'answers', 'id「' || id || '」の答えがない' FROM 問い WHERE id NOT IN (SELECT id FROM 答え)
  UNION ALL SELECT printf('3%06d', 順), 道, 理由 FROM 項目の事実の外れ
  UNION ALL SELECT printf('3%06d', 順), 道, 理由 FROM 準備の外れ
  UNION ALL SELECT printf('4%06d', e.key), e.value ->> '$.path', e.value ->> '$.reason' FROM 値, json_each(値) e WHERE 名前 = '追加';
CREATE VIEW 並び(頭, s) AS SELECT substr(行, 1, instr(行, ': ') - 1), group_concat(行, '、' ORDER BY n) FROM 確かめの行 GROUP BY 1;
-- read-target.js --decide(値 段 が decide)は、答えを直して続けられる外れ(外れと、2 回直しても外れた)を、終了コード 0 と「外れ:」「進展なし:」の行で返す。決まらないは読み替えない
CREATE VIEW 読み替え(する) AS SELECT 1 FROM 値, 記入の中身, 判定 WHERE 名前 = '段' AND 値 = 'decide' AND 種類 = 'target-answers' AND 結果 IN ('外れ', '進展なし');
CREATE VIEW 出す行(n, 行) AS SELECT n, iif(種類 IN ('items', 'switch', 'kit', 'kit-db'), 行, replace(行, '進展なし: ' || 種類 || ' を', '止まる: ' || 種類 || ' を')) FROM 確かめの行, 記入の中身;
-- 読み替えるときは、行の中の改行の字のあとの「止まる: 」も「進展なし: 」にする
CREATE VIEW 表示の行(n, 行) AS SELECT n, iif(EXISTS (SELECT 1 FROM 読み替え),
  substr(replace(replace(replace(replace(char(10) || 行, char(10) || '止まる: ', char(10) || '進展なし: '), char(13) || '止まる: ', char(13) || '進展なし: '), char(8232) || '止まる: ', char(8232) || '進展なし: '), char(8233) || '止まる: ', char(8233) || '進展なし: '), 2), 行) FROM 出す行;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json(j)) FROM 回数を書く
  UNION ALL SELECT '消す', json_array(p) FROM 回数の道, 判定 WHERE 結果 = '合格' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '下見')
  UNION ALL SELECT '表示', (SELECT json_group_array(行 ORDER BY n) FROM 表示の行)
  UNION ALL SELECT '後で中止', CASE 結果
      WHEN '外れ' THEN json_object('終了', iif(EXISTS (SELECT 1 FROM 読み替え), 0, 1),'理由', '記入が確かめに外れた(' || s || ')', '次', '外れの行が挙げた欄を直してから、もう一度実行する。')
      WHEN '進展なし' THEN json_object('終了', iif(EXISTS (SELECT 1 FROM 読み替え), 0, 6),'理由', '記入を 2 回直しても外れた(' || s || ')', '次', '外れの行が挙げた欄の根拠のファイルと行を確かめてから、もう一度実行する。')
      ELSE json_object('終了', 6, '理由', '記入の答えが決まらない(' || s || ')', '次', 'その行が挙げた問いの答えを、依頼の文か会話で決めてから、もう一度実行する。') END FROM 判定, 並び WHERE 頭 IN ('外れ', '決まらない');
-- ■ check-findings-login.sql
-- findings-list.js が、ログインの値の根拠の行を確かめる決まり
-- 入力: 値 段と、事実(「段」の値ごとの欄を持つ 1 つの物)。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替えて渡す
--   値の位置: 位置([根拠の行の中の、ログインの値の位置。行にない値は null])
--   材料なし: 欄なし。一覧に点検の材料を残せないときの理由を返す
--   根拠の行: ファイル(根拠のファイル)、根拠(前の点検の行の sha256)、行([今のファイルの行の sha256])。出す物「行」は、根拠と同じ最初の行の番号(0 から)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 事(段, j) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '段'), 中身 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 当たる行(k) AS SELECT min(l.key) FROM 事, json_each(j, '$."行"') l WHERE 段 = '根拠の行' AND l.value IS (j ->> '$."根拠"');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 段, 'ログインの値が、根拠の 1 行の中にない', '', 2 FROM 事 WHERE 段 = '材料なし' OR 段 = '値の位置' AND EXISTS (SELECT 1 FROM json_each(j, '$."位置"') p WHERE p.type = 'null')
  UNION ALL SELECT 段, 'ログインの値の根拠の行が、前の点検から変わった(' || (j ->> '$."ファイル"') || ')', '', 2 FROM 事, 当たる行 WHERE 段 = '根拠の行' AND k IS NULL;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', k FROM 当たる行 WHERE k IS NOT NULL;
-- ■ check-items.sql
-- 項目の事実の記入 items-facts.json を、ふだんの 1 行、列の定義、失敗の種類、画面で調べた列と比べる確かめ。決まり/まとめ.sql/check-facts.sql が、形が合ったときに 項目の事実の外れ を外れに加える
-- 2 つ以上の step が使う理由: AI の結果の確かめ
-- 読む: 値 行(ふだんの 1 行の JSON。名前と型だけを使う)と 道(点検の道。DB のときだけ列の定義を読む)、<一時フォルダ> の kit-rows.json(built と columns)、failure.json(tag)、probe.json(columns)
-- 画面の名前に書かない物: 英字だけの括弧(項目の名前)と、「3 列目」「第2列」のような列の番号
CREATE VIEW 材(m, 記, 基準) AS SELECT json_object('row', json(行), 'isDb', 道 = 'DB', 'built', 道 = 'DB' AND K ->> '$.built', 'columns', iif(道 = 'DB', json(K -> '$.columns'), NULL), 'tag', iif(json_type(E, '$.tag') = 'text', E ->> '$.tag', NULL), 'probe', iif(json_type(P, '$.columns') = 'array', json(P -> '$.columns'), json('[]'))), 記, 基準
  FROM (SELECT v.値 AS 行, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, 読み解く(全文(rtrim(tmp, '/') || '/kit-rows.json')) AS K, 読み解く(全文(rtrim(tmp, '/') || '/failure.json')) AS E, 読み解く(全文(rtrim(tmp, '/') || '/probe.json')) AS P, n.j AS 記, n.基準 FROM 記入の中身 n JOIN 値 v ON v.名前 = '行' WHERE n.種類 = 'items' AND n.形 ->> '$.code' = 0 LIMIT 1);
CREATE VIEW 列 AS SELECT key AS 名, type AS 型, id AS 順 FROM 材, json_each(m, '$.row');
CREATE VIEW 項目 AS SELECT i.key AS i, i.value AS v, i.value ->> '$.name' AS 名, 列.型, (SELECT c.value FROM 材, json_each(m, '$.columns') c WHERE c.key = i.value ->> '$.name') AS 定義,
  i.value -> '$.heading' ->> '$.text' AS 見出し, i.value -> '$.normalValue' AS nv, i.value -> '$.type.q2.evidence' AS q2, row_number() OVER (PARTITION BY i.value ->> '$.name' ORDER BY i.key) AS 回,
  COALESCE(m ->> '$.built' AND 列.型 = 'null' AND i.value ->> '$.type.q2.answer' = 'はい', 0) AS 要る, 基準
  FROM 材 CROSS JOIN json_each(記, '$.items') i LEFT JOIN 列 ON 列.名 = i.value ->> '$.name';
CREATE VIEW 値の字(i, s) AS SELECT i, iif(json_type(nv, '$.value') IN ('true', 'false'), json_type(nv, '$.value'), nv ->> '$.value') FROM 項目;
CREATE VIEW 項目の外れ(i, 順, 道, 理由) AS
  SELECT i, 1, '.name', '項目の名前「' || 名 || '」が 2 回ある' FROM 項目 WHERE 回 > 1
  UNION ALL SELECT i, 2, '.name', 'ふだんの 1 行にない項目の名前「' || 名 || '」(ふだんの 1 行のキー: ' || COALESCE((SELECT group_concat(名, '、' ORDER BY 順) FROM 列), '') || ')' FROM 項目 WHERE 型 IS NULL
  UNION ALL SELECT i, 2, '.name', '「' || 名 || '」の値が入れ子(オブジェクトか配列)' FROM 項目 WHERE 型 IN ('object', 'array')
  UNION ALL SELECT i, 3, '.type.q0', '欄「q0」がない(DB の道は、問い 0 に答える)' FROM 項目, 材 WHERE m ->> '$.isDb' AND v -> '$.type.q0' IS NULL
  UNION ALL SELECT i, 4, '.heading.text', '文字「' || 見出し || '」が、根拠の引用にない' FROM 項目 WHERE NOT instr(v ->> '$.heading.evidence.quote', 見出し)
  UNION ALL SELECT i, 順, '.heading.text', '「' || 見出し || '」に、' || 何 || 'がある(画面の文字だけを書く)' FROM (SELECT 5 AS 順, '英字の項目の名前の括弧' AS 何, '[(（]\s*[A-Za-z_][A-Za-z0-9_.\-]*\s*[)）]' AS 式 UNION ALL SELECT 5.5, '列の番号', '(第\s*[0-9０-９]+\s*列|[0-9０-９]+\s*列目)') CROSS JOIN 項目 WHERE regexp(式, 見出し)
  UNION ALL SELECT i, 6, '.limit.value', '上限 ' || (v ->> '$.limit.value') || ' が、根拠の引用にない' FROM 項目 WHERE NOT instr(v ->> '$.limit.evidence.quote', v ->> '$.limit.value')
  UNION ALL SELECT i, 7, '.normalValue', '欄「normalValue」がない(テストが作ったふだんの 1 行で値が null、問い 2 が「はい」の項目は、問い 2 の根拠の行の決まった値の一覧の最初の値を書く)' FROM 項目 WHERE 要る AND nv IS NULL
  UNION ALL SELECT i, 7, '.normalValue', '欄「normalValue」は、kit-rows.json の built が true で、ふだんの 1 行の値が null で、問い 2 が「はい」の項目だけに書く' FROM 項目 WHERE NOT 要る AND nv IS NOT NULL
  UNION ALL SELECT i, 8, '.normalValue.evidence', '根拠が、問い 2 の根拠と同じファイルの同じ行でない' FROM 項目 WHERE 要る AND nv IS NOT NULL AND NOT COALESCE(つなぐ(基準, nv ->> '$.evidence.file') = つなぐ(基準, q2 ->> '$.file') AND nv ->> '$.evidence.line' = q2 ->> '$.line', 0)
  UNION ALL SELECT i, 9, '.normalValue.value', '値「' || s || '」が、根拠の引用にない' FROM 項目 JOIN 値の字 USING (i) WHERE 要る AND NOT instr(nv ->> '$.evidence.quote', s)
  UNION ALL SELECT i, 10, '.name', '「' || 名 || '」が、kit-rows.json の columns(列の定義)にない' FROM 項目, 材 WHERE json_type(m, '$.columns') = 'object' AND 定義 IS NULL
  UNION ALL SELECT i, 10, '.required', '欄「required」がない(DB の道以外は、必須かを答える)' FROM 項目, 材 WHERE json_type(m, '$.columns') IS NOT 'object' AND v -> '$.required' IS NULL;
-- 項目にしない見出し(任意の欄 otherHeadings)
CREATE VIEW ほか AS SELECT o.key AS i, o.value ->> '$.text' AS t, o.value ->> '$.evidence.quote' AS q, (SELECT json_object('値', c.value -> '$.holdsRowValue') FROM 材, json_each(m, '$.probe') c WHERE c.type = 'object' AND c.value ->> '$.heading' = o.value ->> '$.text' ORDER BY c.key LIMIT 1) AS 組
  FROM 材 CROSS JOIN json_each(記, '$.otherHeadings') o;
CREATE VIEW ほかの外れ(i, 順, 道, 理由) AS
  SELECT i, 1, '.evidence.quote', '引用が、ふだんの 1 行の列の名前(' || group_concat(名, '、' ORDER BY 列.順) || ')を含む(行の値を描く列は、項目にする)' FROM ほか JOIN 列 ON regexp('(?<![A-Za-z0-9_])' || 逃がす(名) || '(?![A-Za-z0-9_])', q) GROUP BY i
  UNION ALL SELECT i, 2, '.text', '見出し「' || t || '」の組が、probe.json の columns にない' FROM ほか WHERE 組 IS NULL
  UNION ALL SELECT i, 2, '.text', '見出し「' || t || '」は、probe.json の columns で holdsRowValue が false でない(行の値を持つ列は、項目にする)' FROM ほか WHERE 組 IS NOT NULL AND json_type(組, '$."値"') IS NOT 'false'
  UNION ALL SELECT i, 3, '.text', '見出し「' || t || '」が、項目の画面に出す名前と同じ' FROM ほか WHERE そろえ(t) IN (SELECT そろえ(COALESCE(見出し, 名)) FROM 項目);
CREATE VIEW 項目の事実の外れ(順, 道, 理由) AS SELECT row_number() OVER (ORDER BY 段, i, 順), 場所, 理由 FROM (
  SELECT 1 AS 段, i, 順, 'items[' || i || ']' || 道 AS 場所, 理由 FROM 項目の外れ
  UNION ALL SELECT 2, 0, 0, 'otherHeadings', '項目にしない見出しは、測るテストの失敗の種類が unknown-headings のときだけ書ける(failure.json の tag: ' || COALESCE(NULLIF(m ->> '$.tag', ''), 'なし') || ')' FROM 材
    WHERE json_type(記, '$.otherHeadings') = 'array' AND m ->> '$.tag' IS NOT 'unknown-headings'
  UNION ALL SELECT 3, i, 順, 'otherHeadings[' || i || ']' || 道, 理由 FROM ほかの外れ);
-- ■ check-kit-parts.sql
-- read-target.js が、準備の一式に足りない部品を挙げる決まり。足りない部品は中止にせず、出す物の「足りない」(文の配列)で返す
-- 入力: 値 一式(フォルダの絶対パス)と 設定(e2e.config.ts の絶対パス)、置き場(形ごとの run、info、auth、data、users の相対パス。users は前の形では null)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 置き場 AS SELECT k.key AS 種, k.value AS f, つなぐ((SELECT 値 FROM 値 WHERE 名前 = '一式'), k.value) AS p FROM ファイル, json_each(中身) k WHERE 名前 = '置き場' AND k.type = 'text';
CREATE VIEW 足りない(順, 文) AS
  SELECT 1, '設定のファイル(e2e.config.ts の defineConfig)' FROM 値 WHERE 名前 = '設定' AND NOT regexp('\bdefineConfig\s*\(', 全文(値))
  UNION ALL SELECT 2, 'e2e を呼ぶスクリプト(' || f || ')' FROM 置き場 WHERE 種 = 'run' AND NOT ファイルか(p)
  UNION ALL SELECT 3, '準備情報(' || f || ' の `データ.db`)' FROM (SELECT f, 読み解く(全文(p)) AS j FROM 置き場 WHERE 種 = 'info') WHERE json_type(j, '$.categories."データ".db.kind.value') IS NOT 'text' OR 刈る(j ->> '$.categories."データ".db.kind.value') IN ('', 'なし')
  UNION ALL SELECT 4, 'ログインの状態を保存する setup(' || f || ' の session.save)' FROM 置き場 WHERE 種 = 'auth' AND NOT regexp('session\.save\(', 全文(p))
  UNION ALL SELECT 5, '利用者を役割で引く部品(' || f || ' の userFor)' FROM 置き場 WHERE 種 = 'users' AND NOT regexp('\buserFor\b', 全文(p))
  UNION ALL SELECT 6, '汎用の DB の操作の 6 つの関数(' || f || ' の insertRows、selectRows、countWhere、listColumns、updateRows、deleteRows)' FROM 置き場 WHERE 種 = 'data' AND EXISTS (SELECT 1 FROM json_each('["insertRows","selectRows","countWhere","listColumns","updateRows","deleteRows"]') o WHERE NOT regexp('export\s+(async\s+)?function\s+' || o.value || '\s*\(', 全文(p)));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 1 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '足りない', (SELECT json_group_array(文 ORDER BY 順) FROM 足りない);
-- ■ check-kit-ready.sql
-- 点検のテストを書く前に、準備の一式が、ふだんの 1 行を取る処理の呼ぶ物を持つかを確かめる。最初の 1 件で中止する
-- 使い方: node ../../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-kit-ready.sql 一式:=<準備の一式のフォルダ> サービス:=<DB のサービスの名前> [記入:=<kit-db.json のパス>]
-- 読む: 一式の e2e.config.ts、package.json、node_modules/e2e/package.json、ログインの setup、サービスのファイル、info/準備情報.json の有無(あれば新しい形、なければ前の形)と、記入
-- 終了: 0 は持つ、2 は中止
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 一式 AS SELECT d, サービス, 設定, iif(新, 'lib/auth.setup.e2e.ts', 'tests/auth.setup.e2e.ts') AS 入口, iif(新, './lib/services/', './services/') AS 置き場, substr(設定, length(分ける(設定, '\btargets\s*:') ->> '$[0]') + 1) AS 対象, 読み解く(全文(つなぐ(d, 'package.json'))) -> '$.devDependencies' AS 部品
  FROM (SELECT d, サービス, 全文(つなぐ(d, 'e2e.config.ts')) AS 設定, ファイルか(つなぐ(d, 'info/準備情報.json')) AS 新 FROM (SELECT (SELECT 値 FROM 値 WHERE 名前 = '一式') AS d, (SELECT 値 FROM 値 WHERE 名前 = 'サービス') AS サービス));
-- 設定がサービスを読み込む行の、ファイルの道と中身
CREATE TABLE 読む部品 AS SELECT 道, 全文(つなぐ(d, 道)) AS 中身 FROM (SELECT d, 分ける(設定, 'import\s*\{[^}]*\b' || サービス || '\b[^}]*\}\s*from\s*[''"](' || replace(置き場, '.', '\.') || '[^''"]+)[''"]') ->> '$[1]' AS 道 FROM 一式);
CREATE VIEW 足りない(順, 理由) AS
  SELECT 1, '準備の一式の e2e.config.ts がない(' || d || ')' FROM 一式 WHERE NOT 在るか(つなぐ(d, 'e2e.config.ts'))
  UNION ALL SELECT 2, 'e2e.config.ts が defineConfig と targets を持たない' FROM 一式 WHERE NOT regexp('defineConfig\s*\(', 設定) OR NOT regexp('\btargets\s*:', 設定)
  UNION ALL SELECT 4, '準備の一式の package.json が、e2e と @e2e-dev/web を持たない' FROM 一式 WHERE COALESCE(部品 ->> '$.e2e', '') = '' OR COALESCE(部品 ->> '$."@e2e-dev/web"', '') = ''
  UNION ALL SELECT 10000, '準備の一式の node_modules に e2e のパッケージがない(' || d || ')' FROM 一式 WHERE COALESCE(部品 ->> '$.e2e', '') <> '' AND COALESCE(部品 ->> '$."@e2e-dev/web"', '') <> '' AND NOT ファイルか(つなぐ(d, 'node_modules/e2e/package.json'))
  UNION ALL SELECT 5, 入口 || ' がないか、test.setup と session.save を持たない' FROM (SELECT 入口, COALESCE(全文(つなぐ(d, 入口)), '') AS s FROM 一式) WHERE NOT regexp('test\.setup\s*\(', s) OR NOT regexp('session\.save\s*\(', s)
  UNION ALL SELECT 6, 'e2e.config.ts が、サービス ' || サービス || ' を ' || 置き場 || ' から読み込んでいない' FROM 一式, 読む部品 WHERE 道 IS NULL
  UNION ALL SELECT 7, 道 || ' がない' FROM 読む部品 WHERE 中身 IS NULL
  UNION ALL SELECT 8, 道 || ' が defineService を持たない' FROM 読む部品 WHERE NOT regexp('defineService\s*\(', 中身)
  UNION ALL SELECT 9 + key, 道 || ' が yield する値に ' || value || ' がない' FROM 読む部品, json_each('["insertRows","selectRows","deleteRows","countWhere","listColumns"]') WHERE NOT regexp('\b' || value || '\b\s*[:,}]', 中身);
-- ログインした人に結ぶ列が、親の表に結ぶ列と同じときは、行ごとに作る親の行が、その人に結ばれない
-- あるのに読めないファイルは、ないと取り違えないように、読んだときの誤りの文で断る(終了 3。make-db-tests.js は、この文を想定していない失敗として出す)
CREATE VIEW 読めない(順, 道) AS
  SELECT 1, つなぐ(d, 'e2e.config.ts') FROM 一式 WHERE 設定 IS NULL
  UNION ALL SELECT 5, つなぐ(d, 入口) FROM 一式
  UNION ALL SELECT 7, つなぐ(d, 道) FROM 一式, 読む部品 WHERE 道 IS NOT NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '準備の一式', 理由, 次, iif(読, 3, 2) FROM (
  SELECT 0 AS 順, 0 AS 読, 'ログインした人に結ぶ列 ' || (j ->> '$.login.column') || ' が、子の表を親の表 ' || (j ->> '$.parent.table') || ' に結ぶ列と同じで、点検用の行ごとに作る親の行が、ログインした人に結ばれない。DB の道では扱えない' AS 理由, 'ブラウザ側か API の道で点検できる画面を選ぶか、別の画面を選んで、もう一度実行する' AS 次
    FROM (SELECT 読み解く(全文(値)) AS j FROM 値 WHERE 名前 = '記入') WHERE j ->> '$.login.column' = j ->> '$.parent.joinColumn'
  UNION ALL SELECT 3, 0, '準備の一式の設定の targets が 1 つに決まらない(' || n || ' 個)', 'ふだんのテストを実行する設定を 1 つにしてから、もう一度実行する' FROM (SELECT json_array_length(分ける(対象, '(?<=^|\n)[^\S\n]*name\s*:\s*[''"][^''"]+[''"]')) - 1 AS n FROM 一式 WHERE 設定 IS NOT NULL) WHERE n <> 1
  UNION ALL SELECT 順, 0, 理由, iif(順 = 10000, 'SKILL.md の章「前提ツール」のとおりに、入れてよいかを 1 回だけ聞き、入れてから、この step を続ける', 'setting-up-e2e-test-harness で、テスト用の DB の操作を用意してから、もう一度実行する') FROM 足りない
  UNION ALL SELECT 順, 1, 生の読めない文(道) ->> '$."文"', '理由の行が挙げたファイルの権限と、ファイルであることを確かめる' FROM 読めない WHERE 在るか(道) AND 全文(道) IS NULL
  ORDER BY 1, 2 DESC);
-- ■ check-kit-result.sql
-- make-db-tests.js が、kit.json と kit-db.json の 決まり/まとめ.sql/check-facts.sql の結果を合わせて、この段の終了コードと出す行を決める決まり
-- 入力: 結果([{ code, out }]。kit、kit-db の順の終了コードと標準出力)、値 頭(調べて合わせるに回すときの頭の行)
-- 出す物: 終わる({ code, lines, stopped }。外れも決まらないもないときは出さない)。code 7 は調べて合わせるに回す。直せる外れと進展がないときは 0(進展がないときは stopped が真)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 回 AS SELECT e.key AS k, e.value ->> '$.code' AS code, e.value ->> '$.out' AS out FROM ファイル, json_each(中身) e WHERE 名前 = '結果';
CREATE TABLE 全行 AS SELECT k, l.key AS n, l.value AS 行 FROM 回, json_each(分ける(out, '\n')) l WHERE l.value <> '';
-- 外れがあるときは、「決まらない:」の行を出さずに、外れを先に直させる
CREATE TABLE 見方 AS SELECT
  EXISTS (SELECT 1 FROM 全行 WHERE substr(行, 1, 4) = '外れ: ') AS 外,
  EXISTS (SELECT 1 FROM 回, (SELECT char(10) AS c UNION ALL SELECT char(13) UNION ALL SELECT char(8232) UNION ALL SELECT char(8233)) WHERE substr(out, 1, 6) = '進展なし: ' OR instr(out, c || '進展なし: ')) AS 止,
  COALESCE((SELECT code FROM 回 WHERE code <> 0 ORDER BY k LIMIT 1), 0) AS 初;
CREATE VIEW 終了(code) AS SELECT iif(外, iif(止, 6, 1), 初) FROM 見方;
CREATE VIEW 残り(順, 行) AS SELECT row_number() OVER (ORDER BY k, n), 行 FROM 全行, 見方 WHERE NOT (外 AND substr(行, 1, 7) = '決まらない: ');
-- 「決まらない」の欄だけのときは、実行者が準備情報とコードから決められなかった事実なので、中止せずに、調べて合わせるに回す
CREATE VIEW 回し(する) AS SELECT 1 FROM 終了 WHERE code = 6 AND NOT EXISTS (SELECT 1 FROM 残り WHERE substr(行, 1, 7) <> '決まらない: ');
CREATE VIEW 回す行(順, 行) AS
  SELECT -1, 値 FROM 値 WHERE 名前 = '頭'
  UNION ALL SELECT 0, '理由: 準備の記入(kit.json か kit-db.json)に、事実が決まらない欄がある(' || COALESCE((SELECT group_concat(substr(行, 8), '、' ORDER BY 順) FROM 残り), '') || ')'
  UNION ALL SELECT 順, 行 FROM 残り;
CREATE VIEW 出す物(名前, 中身) AS SELECT '終わる', CASE
  WHEN EXISTS (SELECT 1 FROM 回し) THEN json_object('code', 7, 'lines', json((SELECT json_group_array(行 ORDER BY 順) FROM 回す行)))
  ELSE json_object('code', 0, 'lines', json((SELECT json_group_array(行 ORDER BY 順) FROM 残り)), 'stopped', json(iif(code = 6, 'true', 'false'))) END
  FROM 終了 WHERE code <> 0;
-- ■ check-kit.sql
-- 準備の記入(種類 kit と kit-db)だけの確かめ。決まり/まとめ.sql/check-facts.sql が、形が合ったときに 準備の外れ を外れに加える。根拠の行そのものは 決まり/まとめ.sql/facts-common.sql が確かめる
-- 読む: 基準のフォルダ(準備の一式)の info/準備情報.json の有無と lib/users.mjs、根拠のファイル、<一時フォルダ>/kit.json(種類 kit-db のとき)
-- 語「最初の利用者」と「ログインする利用者の ID」は、lib/users.mjs を持つ新しい形の一式だけで使える。表の名前は、スキーマを除いた部分で照らし合わせる
CREATE VIEW 準備の記入(種類, 基準, j, 前の形, 絞る欄) AS SELECT 種類, 基準, j, NOT ファイルか(つなぐ(基準, 'info/準備情報.json')), (SELECT iif(json_type(k, '$.filter.inputSelector') = 'text', k ->> '$.filter.inputSelector', NULL) FROM (SELECT 読み解く(全文(rtrim(tmp, '/') || '/kit.json')) AS k)) FROM 記入の中身 WHERE 種類 IN ('kit', 'kit-db') AND 形 ->> '$.code' = 0;
-- 子、親、絞る列の表と引用。親と絞る列は「ない」のことがある
CREATE VIEW 表の記入(基準, 絞る欄, 子, 子名, 親, 親名, 親引用, 親file, 絞る, 絞る表, 絞る名, 絞る列, 絞る引用, 絞るfile) AS SELECT 基準, 絞る欄, 子, iif(子 = '決まらない', NULL, 分ける(子, '\.') ->> '$[#-1]'), 親, 分ける(親, '\.') ->> '$[#-1]', P ->> '$.evidence.quote', P ->> '$.evidence.file', 絞る, F ->> '$.table', 分ける(F ->> '$.table', '\.') ->> '$[#-1]', F ->> '$.column', F ->> '$.evidence.quote', F ->> '$.evidence.file'
  FROM (SELECT *, j ->> '$.child.table' AS 子, P ->> '$.table' AS 親 FROM (SELECT *, iif(json_type(j, '$.parent') = 'object', j -> '$.parent', '{}') AS P, iif(json_type(j, '$.filterColumn') = 'object', j -> '$.filterColumn', '{}') AS F, iif(json_type(j, '$.filterColumn') = 'object', 'ある', j ->> '$.filterColumn') AS 絞る FROM 準備の記入 WHERE 種類 = 'kit-db'));
CREATE VIEW ログインの記入(基準, 前の形, 列, 値, 引用, 値の引用, 探す, 引く列) AS SELECT 基準, 前の形, j ->> '$.login.column', j ->> '$.login.value', j ->> '$.login.evidence.quote', j ->> '$.login.valueEvidence.quote', iif(json_type(j, '$.login.lookup') = 'object', j -> '$.login.lookup.where', '{}'), j ->> '$.login.lookup.pick' FROM 準備の記入 WHERE 種類 = 'kit-db' AND json_type(j, '$.login') = 'object';
CREATE VIEW 準備の外れ(順, 道, 理由) AS
  SELECT 1, 'authState.' || iif(前の形, 'value', 'evidence'), iif(前の形, '「最初の利用者」は新しい形の一式(lib/users.mjs を持つ)だけで使える。前の形は、準備情報の アカウント.accounts の e2eName を書く', '「最初の利用者」の根拠は、lib/users.mjs の users を書き出す行(例: export const users)にする')
    FROM 準備の記入 WHERE 種類 = 'kit' AND j ->> '$.authState.value' = '最初の利用者' AND (前の形 OR NOT regexp('(^|/)lib/users\.mjs$', j ->> '$.authState.evidence.file') OR NOT regexp('\busers\b', j ->> '$.authState.evidence.quote'))
  UNION ALL SELECT 2, 'login.evidence', '引用「' || 引用 || '」が、ログインした人に結ぶ列の名前「' || 列 || '」を含まない(画面の行を読む問い合わせの、その列で行を絞る行を引く)' FROM ログインの記入 WHERE 列 <> '決まらない' AND NOT instr(引用, 列)
  UNION ALL SELECT 3, 'login.value', '語「ログインする利用者の ID」は、lookup の where の値にだけ書ける' FROM ログインの記入 WHERE 値 = 'ログインする利用者の ID'
  UNION ALL SELECT 4, 'login.valueEvidence', '引用「' || 値の引用 || '」が、ログインした人の値「' || 値 || '」を含まない(その人の値を含む行を引く)' FROM ログインの記入 WHERE 値 NOT IN ('決まらない', 'ログインする利用者の ID') AND NOT instr(値の引用, 値)
  UNION ALL SELECT 100 + w.id, 'login.valueEvidence', '引用「' || 値の引用 || '」が、lookup の where の列「' || w.key || iif(w.value = 'ログインする利用者の ID', '」の名前を含まない(ログインのコードの、この列で利用者を引く行を引く)', '」の値「' || w.value || '」を含まない(準備情報か、lib/users.mjs、lib/data.ts の、その値を含む行を引く。secrets/ の下のファイルは根拠にしない)')
    FROM ログインの記入, json_each(探す) w WHERE w.value <> '決まらない' AND NOT instr(値の引用, iif(w.value = 'ログインする利用者の ID', w.key, w.value))
  UNION ALL SELECT 100000, 'login.lookup.pick', 'pick の列「' || 引く列 || '」が、where で語「ログインする利用者の ID」を書いた列と同じ(ID が書くファイルに出るので、ID でない列を引く)' FROM ログインの記入 WHERE EXISTS (SELECT 1 FROM json_each(探す) w WHERE w.value = 'ログインする利用者の ID' AND w.key = 引く列)
  UNION ALL SELECT 100001, 'login.lookup.where', iif(前の形, '語「ログインする利用者の ID」は新しい形の一式(lib/users.mjs を持つ)だけで使える', '準備の一式の lib/users.mjs が credentialsFromSecrets を持たないので、語「ログインする利用者の ID」を使えない')
    FROM ログインの記入 WHERE EXISTS (SELECT 1 FROM json_each(探す) w WHERE w.value = 'ログインする利用者の ID') AND (前の形 OR NOT regexp('\bcredentialsFromSecrets\b', COALESCE(全文(つなぐ(基準, 'lib/users.mjs')), '')))
  UNION ALL SELECT 100002, 'parent.evidence', '引用「' || 親引用 || '」が、表の名前「' || 親名 || '」を含まない(画面の行を読む問い合わせの、親の表の名前を含む行(JOIN の行)を引く)' FROM 表の記入 WHERE 親 <> '決まらない' AND NOT instr(親引用, 親名)
  UNION ALL SELECT 100003, 'parent.evidence', '根拠のファイル ' || 親file || ' が、子の表の名前「' || 子名 || '」を含まない(子の表を読む問い合わせのファイルを引く)' FROM 表の記入 WHERE 親file IS NOT NULL AND NOT instr(COALESCE(全文(つなぐ(基準, 親file)), ''), 子名)
  UNION ALL SELECT 100004, 'filterColumn', 'kit.json の filter は絞り込みの欄がある(inputSelector「' || 絞る欄 || '」)のに、filterColumn が「ない」(絞り込みの欄が探す列を書く)' FROM 表の記入 WHERE 絞る欄 <> 'ない' AND 絞る = 'ない'
  UNION ALL SELECT 100005, 'filterColumn', 'kit.json の filter は絞り込みの欄がない(inputSelector「ない」)のに、filterColumn に列が書いてある(「ない」と書く)' FROM 表の記入 WHERE 絞る欄 = 'ない' AND 絞る = 'ある'
  UNION ALL SELECT 100006, 'filterColumn.table', '表「' || 絞る表 || '」が、子の表「' || 子 || '」でも親の表でもない' FROM 表の記入 WHERE 絞る表 <> '決まらない' AND 絞る名 <> 分ける(子, '\.') ->> '$[#-1]' AND 絞る名 IS NOT 親名
  UNION ALL SELECT 100007, 'filterColumn.evidence', '引用「' || 絞る引用 || '」が、絞り込みの欄が探す列の名前「' || 絞る列 || '」を含まない(画面の行を読む問い合わせの、その列で絞る行を引く)' FROM 表の記入 WHERE 絞る列 <> '決まらない' AND NOT instr(絞る引用, 絞る列)
  UNION ALL SELECT 100008, 'filterColumn.evidence', '引用「' || 絞る引用 || '」が、比べる式(=、LIKE、IN、<、> のどれか)を含まない(列で絞る行を引く)' FROM 表の記入 WHERE 絞る引用 IS NOT NULL AND NOT regexp('[=<>]|\b([Ll][Ii][Kk][Ee]|[Ii][Nn])\b', 絞る引用)
  UNION ALL SELECT 100009, 'filterColumn.evidence', '根拠のファイル ' || 絞るfile || ' が、子の表の名前「' || 子名 || '」を含まない(子の表を読む問い合わせのファイルを引く)' FROM 表の記入 WHERE 絞るfile IS NOT NULL AND NOT instr(COALESCE(全文(つなぐ(基準, 絞るfile)), ''), 子名);
-- ■ check-marks.sql
-- make-db-tests.js が、項目が決まったあと(items.json か values.json があるとき)に、点検用の行を見分けられるかと、一意の列に 1,000 行の連番が入るかを確かめる決まり
-- 入力: 値 tmp(一時フォルダ。items.json、values.json、ふだんの 1 行を読むテストが書いた kit-rows.json を読む)、KIT(記入から作った値)
-- 問題の終了: 7 は調べて合わせるに回す(識別用の文字を入れる列も主キーの控えも使えない。主キーの列の記入の誤りは、書き直して直せる)、2 は中止、1 は kit-rows.json を読めない。出す物: 控えで見分ける(識別用の文字を入れる列がなく、主キーの控えを使えるとき 1)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 材 AS SELECT K, 読み解く(全文(tmp || '/items.json')) AS I, 読み解く(全文(tmp || '/values.json')) AS V, 在るか(tmp || '/kit-rows.json') AS ある, 読み解く(全文(tmp || '/kit-rows.json')) AS R, tmp FROM (SELECT 中身 AS K, (SELECT rtrim(値, '/') FROM 値 WHERE 名前 = 'tmp') AS tmp FROM ファイル WHERE 名前 = 'KIT');
DELETE FROM 材 WHERE COALESCE(I, 'null') IN ('null', '0', 'false', '""') AND COALESCE(V, 'null') IN ('null', '0', 'false', '""');
CREATE TABLE 項目の名 AS SELECT i.value ->> '$.name' AS 名 FROM 材, json_each(I, '$.items') i WHERE json_type(I, '$.items') = 'array' AND i.type = 'object' AND json_type(i.value, '$.name') = 'text'
  UNION SELECT k.key FROM 材, json_each(V, '$.sets') s, json_each(iif(s.type = 'array', s.value, '[]')) r, json_each(iif(r.type = 'object', r.value, '{}')) k WHERE json_type(V, '$.sets') IN ('object', 'array');
CREATE TABLE 目印 AS SELECT m.key AS n, m.value ->> '$.name' AS 名, iif(m.value ->> '$.side' = 'parent' AND json_type(K, '$.parent') = 'object', K ->> '$.parent.table', K ->> '$.child.table') || '.' || (m.value ->> '$.column') AS 列 FROM 材, json_each(R, '$.marks') m WHERE json_type(R, '$.marks') = 'array' AND m.type = 'object' AND json_type(m.value, '$.name') = 'text' AND json_type(m.value, '$.column') = 'text';
CREATE VIEW 目印がない AS SELECT K, R FROM 材 WHERE json_type(R, '$.marks') = 'array' AND NOT EXISTS (SELECT 1 FROM 目印 WHERE 名 NOT IN (SELECT 名 FROM 項目の名));
CREATE VIEW 主キーがない(n, 列) AS SELECT p.key, (T ->> '$.table') || '.' || (T ->> '$.primaryKey') FROM (SELECT p.key, R, K -> ('$.' || p.value) AS T, p.value AS 側 FROM 目印がない, json_each('["child","parent"]') p) p
  WHERE json_type(T) = 'object' AND NOT EXISTS (SELECT 1 FROM json_each(iif(json_type(R, '$.' || 側 || '.row') = 'object', R -> ('$.' || 側 || '.row'), '{}')) k WHERE k.key = T ->> '$.primaryKey');
-- 項目が親の表の列のときの名前は「<親の表>__<列>」。子の表に同じ名前の列があるときだけ、この名前になる
CREATE VIEW 一意(側, n, 列, 桁, 長さ, 項目か) AS SELECT 側, n, 列, 桁, 長さ, CASE WHEN 側 = 0 THEN 列 IN (SELECT 名 FROM 項目の名) WHEN 子 IS NULL THEN 列 IN (SELECT 名 FROM 項目の名) OR 頭 || 列 IN (SELECT 名 FROM 項目の名)
    ELSE iif(EXISTS (SELECT 1 FROM json_each(子) c WHERE c.key = 列), 頭 || 列, 列) IN (SELECT 名 FROM 項目の名) END
  FROM (SELECT p.key AS 側, u.key AS n, u.value ->> '$.column' AS 列, u.value ->> '$.digits' AS 桁, u.value ->> '$.maxLength' AS 長さ, (分ける(K ->> '$.parent.table', '\.') ->> '$[#-1]') || '__' AS 頭, iif(json_type(R, '$.child.row') = 'object', R -> '$.child.row', NULL) AS 子 FROM 材, json_each('["child","parent"]') p, json_each(K, '$.' || p.value || '.unique') u);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 'kit-rows.json', 理由, 次, 終了 FROM (
  SELECT 0 AS 順, 0 AS n, 'kit-rows.json を JSON として読めない(' || tmp || '/kit-rows.json)' AS 理由, '' AS 次, 1 AS 終了 FROM 材 WHERE ある AND R IS NULL
  UNION ALL SELECT 1, 0, '識別用の文字を入れられる列(' || COALESCE((SELECT group_concat(列, '、' ORDER BY n) FROM 目印), 'なし') || ')が、すべて項目の列か、なく、kit-rows.json のふだんの 1 行が主キーの列(' || group_concat(列, '、' ORDER BY n) || ')を持たないので、主キーの控えでも点検用の行を見分けられない', '', 7 FROM 主キーがない HAVING count(*)
  UNION ALL SELECT 2 + 側, n, '一意の列 ' || 列 || ' の長さが ' || 長さ || ' 文字で、1,000 行の連番が入らない(連番の桁が ' || 桁 || ' になる)', '一意の列の長さを 12 文字以上にするか、別の画面を選んで、もう一度実行する', 2 FROM 一意 WHERE NOT 項目か AND 桁 < 3 ORDER BY 1, 2);
CREATE VIEW 出す物(名前, 中身) AS SELECT '控えで見分ける', 1 FROM 目印がない;
-- ■ check-measured-stops.sql
-- measure-breaks.js が、止まる条件とパッケージがそろっているかを決める決まり。問題は判定の順に並び、measure-breaks.js は先頭の 1 件の理由で止まる。
-- 崩れを決める前(--facts と測る道)の条件(順 1〜5)は runs を持つ事実だけに当て、ほかに、測り始めの見出しの比べ(順 6)と、--check のパッケージの版とファイル(出す物 パッケージ)を決める
-- ほかに、項目の一覧 items.json と見出しを比べるかを決め、比べるときは比べる名前の並びを返す(出す物 項目)
-- 入力: 事実([{ 読めた(items.json があって読めたか), 配列(items が配列か), 名(items の label), 他(others の text) }]、[{ runs(測った結果の run。state、condition、noScope、texts、errors、rowsFound だけを使う), db(DB の道か), rejected(DB が受け付けなかった行), values(点検用の値の一覧の values), worst(点検用のデータの行の数), scope(点検する範囲) }])、[{ 見出し(画面の列の見出し), 項目(項目の画面に出す名前と、項目にしない見出し) }]、[{ 欲(tools.package.json の版), 版(入っているパッケージの版), 有(要るファイルがあるか) }]
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 材 AS SELECT 中身 -> '$[0]' AS F FROM ファイル WHERE 名前 = '事実';
CREATE TABLE 走 AS SELECT r.key AS i, r.value ->> '$.state' AS 状, r.value ->> '$.condition' AS 条, json_type(r.value, '$.noScope') AS 外型, r.value ->> '$.noScope' AS 外, json_array_length(r.value, '$.texts') AS 字, json_array_length(r.value, '$.errors') AS 誤, r.value ->> '$.errors[0]' AS 誤1, r.value ->> '$.rowsFound' AS 出た FROM 材, json_each(F, '$.runs') r;
CREATE VIEW 初(字, 誤, 誤1) AS SELECT 字, 誤, 誤1 FROM 走 WHERE 条 = 'normal' AND 状 = 'sample' ORDER BY i LIMIT 1;
CREATE VIEW 極(字, 出た) AS SELECT 字, 出た FROM 走 WHERE 条 = 'normal' AND 状 = 'worst' ORDER BY i LIMIT 1;
CREATE VIEW 悪(誤1) AS SELECT 誤1 FROM 走 WHERE 状 = 'worst' AND 誤 > 0 ORDER BY i LIMIT 1;
CREATE VIEW 探す行(行) AS SELECT DISTINCT COALESCE(v.value -> '$.row', 'undefined') FROM 材, json_each(F, '$.values') v WHERE v.value ->> '$.state' = 'worst' AND json_array_length(v.value, '$.search') > 0;
CREATE VIEW 断った行(行) AS SELECT DISTINCT COALESCE(r.value -> '$.row', 'undefined') FROM 材, json_each(F, '$.rejected') r WHERE r.value ->> '$.state' = 'worst';
CREATE VIEW 数(断, 入れられる) AS SELECT (SELECT count(*) FROM 断った行), (SELECT count(*) FROM 探す行 WHERE 行 NOT IN (SELECT 行 FROM 断った行));
CREATE VIEW 外れ(順, 見出し) AS SELECT h.key, h.value FROM 材, json_each(F, '$."見出し"') h WHERE h.value NOT IN (SELECT value FROM 材, json_each(F, '$."項目"') WHERE type = 'text');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 'facts.json', 理由, NULL, 1 FROM (
  SELECT 1 AS 順, '点検する範囲 ' || (F ->> '$.scope') || ' に当たる要素がない' AS 理由 FROM 材 WHERE EXISTS (SELECT 1 FROM 走 WHERE 外型 IS NOT NULL AND 外型 NOT IN ('null', 'false') AND NOT (外型 IN ('integer', 'real') AND 外 = 0) AND NOT (外型 = 'text' AND 外 = '') AND COALESCE(状, '') NOT IN ('empty', 'stop'))
  UNION ALL SELECT 2, 'ふだんのデータでも、ふだんの幅の画面に文字が描かれない' || COALESCE((SELECT '(' || 誤1 || ')' FROM 初 WHERE 誤 > 0), '') WHERE NOT EXISTS (SELECT 1 FROM 初 WHERE 字 > 0 AND 誤 = 0)
  UNION ALL SELECT 3, '点検用のデータの画面が描かれない' || COALESCE((SELECT '(' || 誤1 || ')' FROM 悪), '(点検用の行の値の文字が、ふだんの幅の画面に 1 つも出ていない)')
    WHERE EXISTS (SELECT 1 FROM 悪) OR NOT EXISTS (SELECT 1 FROM 極 WHERE iif(EXISTS (SELECT 1 FROM 探す行), COALESCE(出た > 0, 0), 字 > 0))
  UNION ALL SELECT 4, 'DB が、入れた点検用の行の半分を超える ' || 断 || ' 行を受け付けなかった' FROM 材, 数 WHERE F ->> '$.db' AND 断 * 2 > F ->> '$.worst'
  UNION ALL SELECT 5, '画面に出た点検用の行が、入れた行の半分より少ない(' || COALESCE(出た, 'undefined') || ' 行 / ' || 入れられる || ' 行)' FROM 材, 数, 極 WHERE F ->> '$.db' AND COALESCE(出た * 2 < 入れられる, 1)
  UNION ALL SELECT 6, '止まる: 項目にない見出し ' || group_concat('「' || 見出し || '」', '、' ORDER BY 順) FROM 外れ HAVING count(*) > 0
  ORDER BY 順) WHERE 順 = 6 OR EXISTS (SELECT 1 FROM 材 WHERE json_type(F, '$.runs') IS NOT NULL);
-- 版は、型も含めて JSON の字が一致するときだけ同じとする
-- 比べるのは、ファイルがあって読め、items が配列のとき。ほかは null で、見出しの比べを飛ばす
CREATE VIEW 出す物(名前, 中身) AS SELECT '項目', (SELECT iif(ifnull(F ->> '$."読めた"' AND F ->> '$."配列"', 0),
    (SELECT json_group_array(名 ORDER BY 組, k) FROM (SELECT 1 AS 組, key AS k, value AS 名 FROM json_each(F, '$."名"') UNION ALL SELECT 2, key, value FROM json_each(F, '$."他"'))), 'null') FROM 材)
  UNION ALL SELECT '見出し', (SELECT json_group_array(見出し ORDER BY 順) FROM 外れ)
  UNION ALL SELECT 'パッケージ', (SELECT iif(ifnull(json_type(F, '$."欲"') = 'text' AND F -> '$."版"' = F -> '$."欲"' AND F ->> '$."有"', 0), 'true', 'false') FROM 材);
-- ■ check-normal-row.sql
-- make-items.js が、ふだんの 1 行を取る途中で止まる条件と、入れ子の項目の名前を決める決まり。問題は判定の順に並び、make-items.js は先頭の 1 件の理由で止まる
-- 入力: 値 段(次のどれか)と、「段」の値ごとの材料(値を 1 つ入れた配列)
--   対象: 道([target.json の route]。読めないときは空の配列)
--   データの道: 道([target.json の dataFile])
--   並び: 並び([ふだんのデータの JSON の中身])、値 道(ふだんのデータのファイル)
--   応答の並び: 並び([API の応答の、行の所の値])、所([measure.json の api.rows])
--   名前: 名(vm で読んだファイルの、行の配列の名前の配列)、変数([target.json の dataVar])、値 道(ふだんのデータのファイル)
--   一式の行: 一式([kit-rows.json の中身])、欄の誤り([中身の欄を読めないときの誤りの文。読めるときは null])。欄を読めないときは、場所を「失敗」にして返す
--   入れ子: 記入([items-facts.json の中身。読めないときは null])、読めた([items-facts.json を読めたか。読めないときは、入れ子を数えずに先へ進む])、行([ふだんの 1 行])。出す物「入れ子」に、名前に . がある項目と、ふだんの 1 行の値がオブジェクトか配列の項目の名前を、記入の順に返す
--   「段」が次の値のときは、値 段と、事実(「段」の値ごとの欄を持つ 1 つの物)。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替えて渡す
--     中止(中止の表示を決める): 種(対象、行、入れ子、決まらない)、keys(--keys か)、見出しの数(記入の otherHeadings の件数)、理由、想定外(決まりの外の誤りか)、名(入れ子の項目の名前)、終了(決まりが決めた終了コード。ないときは 2)。出す物「中止」に {出力, 誤り, 終了}(標準出力と標準エラーに書く字と、終了コード)を返す
--     読めない: 名(ファイル)、何(JSON、型、vm、読み)、誤り(読めないときの文の 1 行目)
--     行の配列: 変数([vm で読んだ値の { 長さ, 要素 }。配列でない値は {}])。出す物「行の配列」に、1 件以上のオブジェクトだけの配列の番号を返す
--     最初の行: 行(項目の候補を取る最初の行。中身は空にして渡す。ないときは欄がない)
--     決まらない: 行([出す行])。「決まらない」の行があれば、終了 6 で、その行をつないだ理由を返す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 事(j) AS SELECT 中身 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 段(段) AS SELECT 値 FROM 値 WHERE 名前 = '段';
CREATE VIEW 材(名, v, 型) AS SELECT 名前, 中身 -> '$[0]', json_type(中身, '$[0]') FROM ファイル;
CREATE VIEW 変数(v, 型, ある) AS SELECT v, 型, 型 NOT IN ('null', 'false') AND NOT (型 IN ('integer', 'real') AND v ->> '$' = 0) AND NOT (型 = 'text' AND v ->> '$' = '') FROM 材 WHERE 名 = '変数';
CREATE VIEW 名(順, 名) AS SELECT n.key, n.value FROM ファイル, json_each(中身) n WHERE 名前 = '名';
CREATE VIEW 決まらない行(理由) AS SELECT group_concat(l.value, '、' ORDER BY l.key) FROM 段, 事, json_each(j, '$."行"') l WHERE 段 = '決まらない' AND substr(l.value, 1, 7) = '決まらない: ';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '決まらない', 理由, NULL, 6 FROM 決まらない行 WHERE 理由 IS NOT NULL
  UNION ALL SELECT 段, 理由, NULL, 2 FROM (
  SELECT 1 AS 順, 段, (j ->> '$."名"') || CASE j ->> '$."何"' WHEN 'JSON' THEN ' を JSON として読めない' WHEN '読み' THEN ' を読めない(' || (j ->> '$."誤り"') || ')' WHEN '型' THEN ' の型を除けない(' || (j ->> '$."誤り"') || ')' ELSE ' を vm で読めない(' || (j ->> '$."誤り"') || ')' END AS 理由 FROM 段, 事 WHERE 段 = '読めない'
  UNION ALL
  SELECT 1 AS 順, 段, 'target.json を読めないか、route が ブラウザ側、DB、API のどれでもない' AS 理由 FROM 段 WHERE 段 = '対象' AND NOT EXISTS (SELECT 1 FROM 材 WHERE 名 = '道' AND 型 = 'text' AND v ->> '$' IN ('ブラウザ側', 'DB', 'API'))
  UNION ALL SELECT 1, 段, 'target.json に dataFile がない' FROM 段 WHERE 段 = 'データの道' AND NOT EXISTS (SELECT 1 FROM 材 WHERE 名 = '道' AND 型 = 'text')
  UNION ALL SELECT 1, 段, iif(段 = '並び', (SELECT 値 FROM 値 WHERE 名前 = '道') || ' が、オブジェクトの行の並びでない(1 件のオブジェクトか、行が 0 件)', 'api-sample.json の ' || COALESCE((SELECT v ->> '$' FROM 材 WHERE 名 = '所' AND 型 = 'text' AND v ->> '$' <> ''), '先頭') || ' に、オブジェクトの行の並びがない') FROM 段 WHERE 段 IN ('並び', '応答の並び')
    AND NOT EXISTS (SELECT 1 FROM 材 WHERE 名 = '並び' AND 型 = 'array' AND json_array_length(v) > 0 AND NOT EXISTS (SELECT 1 FROM json_each(v) r WHERE r.type <> 'object'))
  UNION ALL SELECT 1, 段, (SELECT 値 FROM 値 WHERE 名前 = '道') || ' に、行の配列 ' || iif(型 = 'true', 型, v ->> '$') || ' がない' FROM 段, 変数 WHERE 段 = '名前' AND ある AND NOT (型 = 'text' AND v ->> '$' IN (SELECT 名 FROM 名))
  UNION ALL SELECT 2, 段, (SELECT 値 FROM 値 WHERE 名前 = '道') || ' の行の配列が 1 つに決まらない(' || COALESCE((SELECT group_concat(名, '、' ORDER BY 順) FROM 名), 'なし') || ')' FROM 段, 変数 WHERE 段 = '名前' AND NOT ある AND (SELECT count(*) FROM 名) <> 1
  UNION ALL SELECT 0, '失敗', v ->> '$' FROM 段, 材 WHERE 段 = '一式の行' AND 名 = '欄の誤り' AND 型 = 'text'
  UNION ALL SELECT 1, 段, 'kit-rows.json の row が、行のオブジェクトでない' FROM 段, 材 WHERE 段 = '一式の行' AND 名 = '一式' AND json_type(v, '$.row') IS NOT 'object'
  UNION ALL SELECT 2, 段, 'kit-rows.json の built が true か false でない' FROM 段, 材 WHERE 段 = '一式の行' AND 名 = '一式' AND COALESCE(json_type(v, '$.built'), '') NOT IN ('true', 'false')
  UNION ALL SELECT 3, 段, 'kit-rows.json の columns が、列ごとの { nullable, primaryKey } の真偽でない' FROM 段, 材 WHERE 段 = '一式の行' AND 名 = '一式'
    AND (json_type(v, '$.columns') IS NOT 'object' OR EXISTS (SELECT 1 FROM json_each(v, '$.columns') c WHERE c.type <> 'object' OR COALESCE(json_type(c.value, '$.nullable'), '') NOT IN ('true', 'false') OR COALESCE(json_type(c.value, '$.primaryKey'), '') NOT IN ('true', 'false')))
  UNION ALL SELECT 1, 段, '最初の行がオブジェクトでない' FROM 段, 事 WHERE 段 = '最初の行' AND json_type(j, '$."行"') IS NOT 'object'
  ORDER BY 順);
CREATE VIEW 入れ子(順, 名) AS SELECT min(i.key), i.value ->> '$.name' FROM 段, 材 f, json_each(iif(json_type(f.v, '$.items') = 'array', f.v -> '$.items', '[]')) i
  WHERE 段 = '入れ子' AND f.名 = '記入' AND f.型 = 'object' AND EXISTS (SELECT 1 FROM 材 WHERE 名 = '読めた' AND 型 = 'true') AND iif(i.type = 'object', json_type(i.value, '$.name'), NULL) = 'text'
    AND (instr(i.value ->> '$.name', '.') OR EXISTS (SELECT 1 FROM 材 r, json_each(r.v) k WHERE r.名 = '行' AND k.key = i.value ->> '$.name' AND k.type IN ('object', 'array')))
  GROUP BY 2;
CREATE VIEW 行の配列(順) AS SELECT v.key FROM 段, 事, json_each(j, '$."変数"') v
  WHERE 段 = '行の配列' AND (v.value ->> '$."長さ"') > 0 AND NOT EXISTS (SELECT 1 FROM json_each(v.value, '$."要素"') e WHERE e.type <> 'object');
-- 中止の表示の、前置きと、ユーザーが次にすること。場面は、項目の候補(keys)、項目の記入(items)、項目にしない見出しの記入(headings)
CREATE TABLE 中止の次(場面 TEXT, 前置き TEXT, 次 TEXT, 決まらない次 TEXT);
INSERT INTO 中止の次 VALUES
  ('keys', '項目の候補を取れない', 'ふだんのデータのファイルか、API の応答か、ふだんの 1 行を読むテストの結果を確かめてから、もう一度実行する', NULL),
  ('items', '項目の型の一覧を作れない', '項目を 1 段の値にした行の並びのデータを持つ画面のパスを確かめてから、もう一度実行する', 'その行が挙げた項目の事実を、対象のファイルと references/問いの例.md で確かめて書き直してから、もう一度実行する'),
  ('headings', '項目にしない見出しを確かめられない', '理由の行が挙げたファイルを確かめてから、もう一度実行する', 'その行が挙げた項目にしない見出しを、対象のファイルと、測るテストの失敗の見出しで確かめてから、もう一度実行する');
CREATE VIEW 中止の元 AS SELECT j ->> '$."種"' AS 種, j ->> '$."keys"' AS keys, iif(j ->> '$."keys"', 'keys', iif(j ->> '$."見出しの数"', 'headings', 'items')) AS 場面,
    iif(j ->> '$."種"' = '入れ子', 'ふだんのデータに入れ子の項目(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(j, '$."名"')) || ')がある', j ->> '$."理由"') AS 理由,
    j ->> '$."想定外"' AS 想定外, coalesce(j ->> '$."終了"', 2) AS 終了
  FROM 段, 事 WHERE 段 = '中止';
CREATE VIEW 中止の表示 AS SELECT
    iif(m.種 = '行', '止まる: ふだんの 1 行を取れない(' || m.理由 || ')' || char(10), '') AS 出力,
    CASE m.種
      WHEN '対象' THEN '失敗: ' || m.理由 || char(10) || '理由: ' || (SELECT 前置き FROM 中止の次 WHERE 場面 = iif(m.keys, 'keys', 'items')) || '(' || m.理由 || ')' || char(10) || 'ユーザーが次にすること: 理由の行が挙げたファイルを確かめてから、もう一度実行する'
      WHEN '行' THEN iif(m.想定外, '失敗: ' || m.理由 || char(10), '') || '理由: ' || n.前置き || '(ふだんの 1 行を取れない(' || m.理由 || '))' || char(10) || 'ユーザーが次にすること: ' || n.次
      WHEN '入れ子' THEN '理由: ' || m.理由 || char(10) || 'ユーザーが次にすること: ' || (SELECT 次 FROM 中止の次 WHERE 場面 = 'items')
      ELSE '理由: ' || m.理由 || char(10) || 'ユーザーが次にすること: ' || n.決まらない次
    END || char(10) AS 誤り, m.終了
  FROM 中止の元 m JOIN 中止の次 n USING (場面);
CREATE VIEW 出す物(名前, 中身) AS SELECT '中止', (SELECT json_object('出力', 出力, '誤り', 誤り, '終了', 終了) FROM 中止の表示)
  UNION ALL SELECT '入れ子', (SELECT json_group_array(名 ORDER BY 順) FROM 入れ子)
  UNION ALL SELECT '行の配列', (SELECT json_group_array(順 ORDER BY 順) FROM 行の配列);
-- ■ check-part-record.sql
-- project-parts.mjs の record と record-preview の、引数 --wrote と --check の形と、部品の記録が準備情報の形に合うかの合否
-- 2 つ以上の step が使う理由: 引数の違い
-- 入力: 記録(呼ぶ側が持つ値)。引数の確かめでは欄 wrote と check(ないときは空の字)、記録の確かめでは欄 対象(書く準備情報のパス)と 外れ(決まり/まとめ.sql/部品の件の形.sql が返した理由の配列)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('記録');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '--wrote は空でない 1 行、--check は「合格」か「不合格: <理由>」か「未確認」にする。', '', 2 FROM ファイル
  WHERE 名前 = '記録' AND json_type(中身, '$.wrote') IS NOT NULL AND (中身 ->> '$.wrote' = '' OR NOT (中身 ->> '$.check') REGEXP '^(合格|未確認|不合格: .+)$')
  UNION ALL
  SELECT '記録',
    (中身 ->> '$."対象"') || ' の欄「プロジェクトが持つ部品」の記録が、準備情報の形に合わない(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(中身, '$."外れ"')) || ')',
    (中身 ->> '$."対象"') || ' の欄「プロジェクトが持つ部品」を、理由の行の直し方のとおりに直してから、もう一度実行する。', 2 FROM ファイル
  WHERE 名前 = '記録' AND json_array_length(中身, '$."外れ"') > 0;
-- 今の欄は、配列のときだけ引き継ぐ(入力は欄 欄の型。配列でないときは、空の配列から作り直す)
CREATE VIEW 出す物(名前, 中身) AS SELECT '引き継ぐ', iif(中身 ->> '$."欄の型"' = 'array', 'true', 'false') FROM ファイル WHERE 名前 = '記録' AND json_type(中身, '$."欄の型"') IS NOT NULL;
-- ■ check-recheck-list.sql
-- recheck.js が、引数の形と、渡された一覧が調べ直せる崩れの指摘の一覧かと、組み込んだ点検用の物が前の点検の記録と同じかと、直しの依頼の文が同じ番号に読めるかを確かめ、結び付けた崩れが変わらないかを決める決まり
-- 入力は次のどれか: 値 読めない一覧(一覧を JSON として読めなかったとき)。作り直しの行(写しの HTML を作り直した出力の行の配列)。書いた行(DB の道の設定とテストを書いた出力の行の配列)。値 測定の結果(画面を測った結果の JSON の字)。引数(main が受けた引数の配列)。読み返し({古い版, 読めない数, 読めた, 渡した, 番号})。組と対(下の説明の配列)。一覧([読んだ一覧の JSON])と値 道(一覧のパス)。組み込み(一覧の「組み込み」の行の配列)。値 データ(組み込んだ点検用のデータの全文)と 値の字(今の点検用の値の JSON の字)。根拠([記入の JSON]。中の file と quote を持つ物の、quote の 1 行目が file にあるかを見る)。基準のフォルダは、根拠の file と組み込みのパスの基準
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 一覧(j, 理由) AS SELECT j, iif(json_type(j, '$.runs[0].properties."点検の材料"."できない理由"') IN ('null', 'false'), NULL, j ->> '$.runs[0].properties."点検の材料"."できない理由"') FROM (SELECT 中身 -> '$[0]' AS j FROM ファイル WHERE 名前 = '一覧');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  -- 理由の {0} は、recheck.js が読めなかった訳の字に替える
  SELECT '一覧', '前の崩れの指摘の一覧を読めない({0})', '崩れのチェックが書いた「<部品の名前>.崩れの指摘の一覧.json」のパスを書いて、もう一度頼む。', 2 FROM 値 WHERE 名前 = '読めない一覧'
  UNION ALL SELECT '一覧', (SELECT 値 FROM 値 WHERE 名前 = '道') || ' が、崩れの指摘の一覧でない', '崩れのチェックが書いた「<部品の名前>.崩れの指摘の一覧.json」のパスを書いて、もう一度頼む。', 2 FROM 一覧 WHERE j ->> '$.version' IS NOT '2.1.0' OR json_type(j, '$.version') <> 'text' OR j ->> '$.runs[0].tool.driver.name' IS NOT 'checking-ui-breakage'
  UNION ALL SELECT '一覧', 'この一覧では調べ直せない(' || 理由 || ')', '前の点検の組み込みを元に戻してから、調べ直しでなく、はじめからの点検を頼む。', 2 FROM 一覧 WHERE 理由 IS NOT NULL AND 理由 IS NOT '' AND 理由 IS NOT 0
  UNION ALL SELECT * FROM (SELECT '組み込み', '組み込んだ点検用の物が、前の点検の記録と違う(' || (r.value ->> '$."パス"') || ')', '前の点検の組み込みを元に戻してから、調べ直しでなく、はじめからの点検を頼む。', 2 FROM ファイル, json_each(中身) r WHERE 名前 = '組み込み'
    AND (NOT 在るか(r.value ->> '$."パス"') OR iif(r.value ->> '$."種類"' = '書き換え', EXISTS (SELECT 1 FROM json_each(r.value, '$."断片"') d WHERE NOT instr(全文(r.value ->> '$."パス"'), d.value ->> '$."後"')), ハッシュ(r.value ->> '$."パス"') IS NOT r.value ->> '$.sha256')) ORDER BY r.key LIMIT 1)
  -- スキルの版が変わって値が変わると、前の指摘と比べられない
  UNION ALL SELECT '値', '点検用の値が、前の点検と違う', '前の点検の組み込みを元に戻してから、調べ直しでなく、はじめからの点検を頼む。', 2 WHERE NOT instr((SELECT 値 FROM 値 WHERE 名前 = 'データ'), (SELECT 値 FROM 値 WHERE 名前 = '値の字'))
  -- 読めないファイルが先にあるときは、挙げない(recheck.js が、読めないことを先に知らせる)
  UNION ALL SELECT '根拠', f || ' に、前の点検が根拠にした文「' || 頭 || '」がない', '前の点検の組み込みを元に戻してから、調べ直しでなく、はじめからの点検を頼む。', 2 FROM (SELECT f, 頭, 全文(f) AS 文 FROM (SELECT t.id, t.value ->> '$.file' AS f, substr(t.value ->> '$.quote', 1, instr((t.value ->> '$.quote') || char(10), char(10)) - 1) AS 頭 FROM ファイル, json_tree(中身) t WHERE 名前 = '根拠' AND t.type = 'object' AND json_type(t.value, '$.file') = 'text' AND json_type(t.value, '$.quote') = 'text')
    WHERE 全文(f) IS NULL OR NOT instr(全文(f), 頭) ORDER BY id LIMIT 1) WHERE 文 IS NOT NULL
  -- 引数(main が受けた引数の配列)は「--list <パス> [--look]」の形にする
  UNION ALL SELECT '引数', '引数が「--list <前の崩れの指摘の一覧のパス> [--look]」の形でない', 'SKILL.md の step の引数のとおりに、もう一度実行する。', 2 FROM (SELECT 中身 AS j, (SELECT min(key) FROM json_each(中身) WHERE value = '--list') AS at FROM ファイル WHERE 名前 = '引数')
    WHERE at IS NULL OR ifnull((SELECT value FROM json_each(j) WHERE key = at + 1), '') = '' OR EXISTS (SELECT 1 FROM json_each(j) WHERE key NOT IN (at, at + 1) AND value <> '--look')
  -- 読み返し(直しの依頼の文を読んだ結果)は、版が合い、読めない文がなく、番号が渡したとおりにする
  -- 写しの HTML を作り直した出力(行の配列)に、外れか進展なしの行がない
  UNION ALL SELECT '作り直し', '写しの HTML を作り直せない({0})', '前の点検の組み込みを元に戻してから、調べ直しでなく、はじめからの点検を頼む。', 2 FROM ファイル WHERE 名前 = '作り直しの行' AND EXISTS (SELECT 1 FROM json_each(中身) WHERE substr(value, 1, 4) = '外れ: ' OR substr(value, 1, 6) = '進展なし: ')
  -- DB の道の設定とテストを書いた出力(行の配列)は、書いたの行を持つ
  UNION ALL SELECT '書いた', '点検用の設定とテストを書けない({0})', '前の点検の組み込みを元に戻してから、調べ直しでなく、はじめからの点検を頼む。', 2 FROM ファイル WHERE 名前 = '書いた行' AND NOT EXISTS (SELECT 1 FROM json_each(中身) WHERE substr(value, 1, 5) = '書いた: ')
  -- 画面を測った結果(JSON の字。欄がないときは undefined)
  UNION ALL SELECT '測定', '前の点検と同じ方法で画面を測れない({0})', '前の点検の組み込みを元に戻してから、調べ直しでなく、はじめからの点検を頼む。', 2 FROM 値 WHERE 名前 = '測定の結果' AND 値 <> '"測った"'
  UNION ALL SELECT '依頼の文', '直しの依頼の文を読み返すと、番号が変わる(' || (中身 ->> '$."番号"') || ')', '', 2 FROM ファイル WHERE 名前 = '読み返し' AND (中身 ->> '$."古い版"' OR 中身 ->> '$."読めない数"' OR 中身 ->> '$."読めた"' <> 中身 ->> '$."渡した"');
-- 組(前の崩れと結び付けた今回の崩れの組の配列)の 1 つは、[前の指摘の識別コード, 今の識別コード, 前の重さ, 今の重さ, 前の条件, 今の条件, 前の状態, 今の状態] の字。条件と状態は、並べ替えた配列の JSON の字で、作れないときは null。
-- still は、組ごとに 1(変わらない)、0(変わった)、null(比べる条件か状態を作れない)
CREATE VIEW still(k, s) AS SELECT p.key, CASE
    WHEN p.value ->> 0 IS NOT p.value ->> 1 OR p.value ->> 2 IS NOT p.value ->> 3 THEN 0
    WHEN p.value ->> 4 IS NULL OR p.value ->> 5 IS NULL THEN NULL
    WHEN p.value ->> 4 <> p.value ->> 5 THEN 0
    WHEN p.value ->> 6 IS NULL OR p.value ->> 7 IS NULL THEN NULL
    ELSE p.value ->> 6 = p.value ->> 7 END
  FROM ファイル, json_each(中身) p WHERE 名前 = '組';
-- 対は、前の指摘の順に、結び付けた組の番号か、結び付かないときの null。結果は、前の指摘ごとの なくなった、変わらない、変わった(比べられないときは null)。新は、結び付かない今回の指摘の結果
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '結果', json_group_array(r ORDER BY k) FROM (SELECT p.key AS k, CASE WHEN p.type = 'null' THEN 'なくなった' ELSE (SELECT CASE s WHEN 1 THEN '変わらない' WHEN 0 THEN '変わった' END FROM still WHERE still.k = p.value) END AS r
    FROM ファイル, json_each(中身) p WHERE 名前 = '対')
  UNION ALL SELECT '新', json_quote('新しく出た')
  -- 直さないと決めた崩れの記録を読めないときは、止めずに 0 件とする
  UNION ALL SELECT '直さない記録', '[]' FROM ファイル WHERE 名前 = '直さない記録の誤り';
-- ■ check-report.sql
-- 後に: まとめ.sql/facts-common.sql
-- 文の欄だけの記入 texts.json を、形と直す場所(決まり/まとめ.sql/facts-common.sql)で確かめ、レポートの下書き draft.json の番号と、文の決まりと照らし合わせ、合うときは 2 つからレポートの中身 report.json を書く。数で決まる欄は、下書きのままにする
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/check-report.sql" tmp:=<一時フォルダ> [base:=<直す場所のファイルの基準にする作業フォルダ。既定は今のフォルダ>]
-- 読む: <一時フォルダ> の draft.json、texts.json、photos.json(ないときは、photo.frames が空の直すところだけが、赤い枠が囲んでいるところを空にできる)
-- 終了: 0 は合格(「合っている:」の 1 行)、1 は直せる外れ(「外れ:」の行。2 回直しても外れたときは「進展なし:」の行も)、6 は決まらない、2 は読めないファイルか引数の誤り
-- 消してよい: {"フォルダ": "{tmp}/attempts", "名前": "texts"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 一時(d) AS SELECT rtrim(値, '/') FROM 値 WHERE 名前 = 'tmp' AND 値 <> '';
CREATE VIEW 記入(種類, 道, 基準, tmp) AS SELECT 'texts', d || '/texts.json', COALESCE((SELECT 値 FROM 値 WHERE 名前 = 'base'), ''), d FROM 一時;
CREATE TABLE 下書き AS SELECT 読み解く(全文(d || '/draft.json')) AS j, 読み解く(全文(d || '/photos.json')) AS 写真 FROM 一時;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '文の欄', '文の欄を確かめられない(' || 理由 || ')。', 'texts.json が JSON の形かを確かめてから、もう一度実行する。', 2 FROM (
  SELECT '使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/check-report.sql" tmp:=<一時フォルダ> [base:=<作業フォルダ>]' AS 理由 WHERE NOT EXISTS (SELECT 1 FROM 一時) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 'draft.json を JSON として読めない' FROM 下書き WHERE j IS NULL
  UNION ALL SELECT '下書きが fixes と decisions の配列を持たない。draft.json に fixes と decisions の配列を書いてください。' FROM 下書き WHERE j IS NOT NULL AND NOT (json_type(j, '$.fixes') IS 'array' AND json_type(j, '$.decisions') IS 'array')
  UNION ALL SELECT 'texts.json を JSON として読めない' FROM 記入の中身 WHERE j IS NULL
  UNION ALL SELECT 理由 FROM 確かめられない);
CREATE TABLE 区分(p INTEGER, part TEXT, label TEXT);
INSERT INTO 区分 VALUES (1, 'fixes', '直すところ'), (2, 'decisions', '決めてほしいこと');
CREATE TABLE 欄(p INTEGER, k INTEGER, 名 TEXT, 呼び名 TEXT);
INSERT INTO 欄 VALUES (1, 1, 'title', '題'), (1, 2, 'expected', '本来の表示'), (1, 3, 'actual', '実際の表示'), (1, 4, 'frameLabel', '赤い枠が囲んでいるところ'), (1, 5, 'fix', '直し方'),
  (2, 1, 'title', '題'), (2, 2, 'expected', '本来の表示'), (2, 3, 'actual', '実際の表示'), (2, 4, 'candidates', '候補'), (2, 5, 'recommend', '勧めと理由');
CREATE TABLE 語(種 INTEGER, w TEXT);
INSERT INTO 語 VALUES (1, '確かめていない'), (1, '未確認'), (2, '最悪'), (2, '見本'), (3, '入れ物'), (3, '箱'), (3, '帯'), (3, '要素'), (3, 'サロゲートペア'), (3, '禁則'), (3, 'null'),
  (4, 'ふだんの幅'), (4, '320px'), (4, '狭い画面'), (4, '広い画面'), (4, '最大の幅'), (4, '拡大'), (4, '暗い配色');
CREATE VIEW 書いた件(p, i, no, t) AS SELECT p, e.key, e.value ->> '$.no', e.value FROM 区分, 記入の中身, json_each(j, '$.' || part) e WHERE 形 ->> '$.code' = 0;
CREATE VIEW 下書きの件(p, i, no, x) AS SELECT p, e.key, e.value ->> '$.no', e.value FROM 区分, 下書き, json_each(j, '$.' || part) e;
-- 下書きの件に、同じ番号の最後の文の欄を入れる。決めてほしいことの「実際の表示」は、下書きに文があれば下書きの文を使う
CREATE VIEW 件(p, i, 位置, no, x, t, r) AS SELECT d.p, d.i, COALESCE(w.i, d.i), d.no, d.x, w.t, CASE WHEN w.t IS NULL THEN d.x WHEN d.p = 1
    THEN json_set(d.x, '$.title', w.t ->> '$.title', '$.expected', w.t ->> '$.expected', '$.actual', w.t ->> '$.actual', '$.frameLabel', w.t ->> '$.frameLabel', '$.fix', w.t ->> '$.fix', '$.where', json(w.t -> '$.where'))
    ELSE json_set(d.x, '$.title', w.t ->> '$.title', '$.expected', w.t ->> '$.expected', '$.actual', iif(刈る(d.x ->> '$.actual') <> '', d.x ->> '$.actual', w.t ->> '$.actual'), '$.candidates', w.t ->> '$.candidates', '$.recommend', w.t ->> '$.recommend') END
  FROM 下書きの件 d LEFT JOIN 書いた件 w ON w.p = d.p AND w.i = (SELECT MAX(i) FROM 書いた件 z WHERE z.p = d.p AND z.no = d.no);
CREATE VIEW 文(p, i, 所, no, k, 名, 呼び名, v) AS SELECT c.p, i, part || '[' || 位置 || ']', no, k, 名, 呼び名, r ->> ('$.' || 名) FROM 件 c JOIN 区分 USING (p) JOIN 欄 USING (p);
CREATE VIEW 指す(p, i, k, 所, 呼び名, m, label, n) AS SELECT p, i, k, 所 || '.' || 名, 呼び名, a.value, iif(a.value GLOB '直すところ*', '直すところ', '決めてほしいこと'), CAST(ltrim(replace(replace(a.value, '直すところ', ''), '決めてほしいこと', '')) AS INTEGER) FROM 文, json_each(全部の語('(?:直すところ|決めてほしいこと) ?\d+', COALESCE(v, ''))) a;
CREATE VIEW 番号の外れ(順, 道, 理由) AS
  SELECT printf('0%d0%05d', p, w.i), part || '[' || w.i || '].no', label || ' ' || no || CASE WHEN EXISTS (SELECT 1 FROM 下書きの件 d WHERE d.p = w.p AND d.no = w.no) THEN ' が 2 回ある' ELSE ' は、下書きにない番号' END FROM 書いた件 w JOIN 区分 USING (p)
    WHERE NOT EXISTS (SELECT 1 FROM 下書きの件 d WHERE d.p = w.p AND d.no = w.no) OR EXISTS (SELECT 1 FROM 書いた件 z WHERE z.p = w.p AND z.no = w.no AND z.i < w.i)
  UNION ALL SELECT printf('0%d1%05d', p, i), part, label || ' ' || no || ' の文の欄が、texts.json にない' FROM 件 JOIN 区分 USING (p) WHERE t IS NULL;
CREATE VIEW 文の外れ(p, i, k, s, 道, 理由) AS
  SELECT p, i, k, 0, 所 || '.' || 名, 呼び名 || 'が空' FROM 文 WHERE COALESCE(刈る(v), '') = '' AND NOT (名 = 'frameLabel' AND EXISTS (SELECT 1 FROM 下書きの件 d, 下書き WHERE d.p = 1 AND d.i = 文.i AND (d.x -> '$.photo.frames' = '[]' OR 写真 -> ('$.fixes."' || d.no || '".frames') = '0')))
  UNION ALL SELECT p, i, k, 種 * 100 + 語.rowid, 所 || '.' || 名, 呼び名 || CASE 種 WHEN 1 THEN 'が「' || w || '」を持つ' WHEN 2 THEN 'が「' || w || '」を持つ(「点検用のデータ」「ふだんのデータ」と書く)' ELSE 'が、直し方と直す場所のほかに書かない語「' || w || '」を持つ' END FROM 文, 語
    -- 作りの言葉は、かぎかっこで引いた画面の文字を除いて探す
    WHERE 種 < 4 AND (種 < 3 OR 名 <> 'fix') AND instr(iif(種 = 3, (SELECT group_concat(value, '') FROM json_each(分ける(v, '「[^」]*」'))), v), w) > 0
  UNION ALL SELECT p, i, k, 400, 所, 呼び名 || iif(instr(m, ' ') = 0, 'が、空白のない「' || m || '」を持つ(「' || label || ' ' || n || '」と書く)', 'が、ない「' || label || ' ' || n || '」を指す') FROM 指す WHERE instr(m, ' ') = 0 OR NOT EXISTS (SELECT 1 FROM 下書きの件 d JOIN 区分 b USING (p) WHERE b.label = 指す.label AND d.no = n)
  UNION ALL SELECT c.p, c.i, 6, w.key * 1000 + iif(語.rowid IS NULL, 0, 語.rowid), 'fixes[' || 位置 || '].where[' || w.key || '].text', CASE 種 WHEN 1 THEN 'text が「' || 語.w || '」を持つ' WHEN 2 THEN 'text が「' || 語.w || '」を持つ(「点検用のデータ」「ふだんのデータ」と書く)' ELSE 'text が空' END
    FROM 件 c, json_each(r, '$.where') w LEFT JOIN 語 ON 種 < 3 AND instr(w.value ->> '$.text', 語.w) > 0 WHERE c.p = 1 AND w.type = 'object' AND (語.w IS NOT NULL OR 刈る(w.value ->> '$.text') = '')
  UNION ALL SELECT p, i, 7, 0, 所 || '.recommend', 呼び名 || 'が「。」を持たない(勧めを 1 文で言い切り、続けて理由を書く)' FROM 文 WHERE 名 = 'recommend' AND 刈る(v) <> '' AND instr(v, '。') = 0
  -- 候補は読点で並べさせ、候補が 1 つで勧めの初めの 1 文と同じときだけ許す
  UNION ALL SELECT c.p, c.i, 7, 1, c.所 || '.candidates', c.呼び名 || 'が読点「、」を持たない(候補を読点で並べる)' FROM 文 c JOIN 文 m ON m.p = c.p AND m.i = c.i AND m.名 = 'recommend' WHERE c.名 = 'candidates' AND 刈る(c.v) <> '' AND instr(c.v, '、') = 0
    AND iif(substr(刈る(c.v), -1) = '。', substr(刈る(c.v), 1, length(刈る(c.v)) - 1), 刈る(c.v)) <> 刈る(分ける(COALESCE(m.v, ''), '。') ->> '$[0]')
  UNION ALL SELECT p, i, 8, 0, 所 || '.title', '題が 40 字を超える(' || length(v) || ' 字)' FROM 文 WHERE 名 = 'title' AND length(v) > 40
  UNION ALL SELECT p, i, 8, 語.rowid, 所 || '.title', '題が条件の語「' || w || '」を持つ' FROM 文, 語 WHERE 名 = 'title' AND 種 = 4 AND instr(v, w) > 0;
CREATE VIEW 追加の外れ(順, 道, 理由) AS SELECT * FROM 番号の外れ UNION ALL SELECT printf('1%d%05d%d%09d', p, i, k, s), 道, 理由 FROM 文の外れ;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json(j)) FROM 回数を書く
  UNION ALL SELECT '書く', json_array(json_object('先', d || '/report.json', 'json', json(json_set(j, '$.fixes', json((SELECT json_group_array(json(r) ORDER BY i) FROM 件 WHERE p = 1)), '$.decisions', json((SELECT json_group_array(json(r) ORDER BY i) FROM 件 WHERE p = 2)))))) FROM 一時, 下書き, 判定 WHERE 結果 = '合格'
  UNION ALL SELECT '書けない', json_object('理由', '文の欄を確かめられない({先} を書けない)。', '次', 'texts.json が JSON の形かを確かめてから、もう一度実行する。')
  UNION ALL SELECT '消す', json_array(p) FROM 回数の道, 判定 WHERE 結果 = '合格'
  UNION ALL SELECT '表示', iif(結果 = '合格', (SELECT json_array('合っている: 直すところ ' || json_array_length(j, '$.fixes') || ' 件、決めてほしいこと ' || json_array_length(j, '$.decisions') || ' 件(書いた: ' || 解く(d) || '/report.json)') FROM 下書き, 一時), (SELECT json_group_array(行 ORDER BY n) FROM 確かめの行)) FROM 判定
  UNION ALL SELECT '終了', 1 FROM 判定 WHERE 結果 IN ('外れ', '進展なし')
  UNION ALL SELECT '後で中止', json_object('理由', (SELECT group_concat(行, '、' ORDER BY n) FROM 確かめの行), '次', 'その行が挙げた欄を、リファレンス references/記入の書き方.md の「文の欄の書き方」の章で確かめて書き直してから、もう一度実行する。', '終了', 6) FROM 判定 WHERE 結果 = '決まらない';
-- ■ check-save-adapter.sql
-- save-adapter.mjs が、一時フォルダの記入を読めないときと、書く先に中身の違うものがあるときに止める決まり
-- 入力は次のどれか: 値 読めない(記入を読めなかったとき)。差し込み口({型(adapter-notes.json の hooks が「配列」か「ほか」)})。上書き({answer(ないときは空の字), preview(project-parts.mjs record-preview の出力), 組(写すファイルごとの なし、同じ、違う)})。
-- 理由の {0}、{1} は、save-adapter.mjs がパスと訳の字に替える
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '一時フォルダ', '{0} を読めない({1})。', 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。', 2 FROM 値 WHERE 名前 = '読めない'
  -- 答えがないまま、中身の違うファイルか準備情報の記録があるときは、何も書かずに止める
  UNION ALL SELECT '書く先', '**上書きするアダプタと記録と準備情報**', '', 4 FROM 上書き WHERE 中身 ->> '$.answer' = '' AND (EXISTS (SELECT 1 FROM json_each(中身, '$."組"') WHERE value = '違う') OR substr(中身 ->> '$.preview', 1, 3) = '違う:');
CREATE VIEW 上書き AS SELECT 中身 FROM ファイル WHERE 名前 = '上書き';
-- 行は、止めるときに見出しに続ける行の [組の番号(準備情報の行は null), 文]
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '記録が違う', iif(EXISTS (SELECT 1 FROM 上書き WHERE substr(中身 ->> '$.preview', 1, 3) = '違う:'), 'true', 'false')
  -- hooks が配列でないときは、ない扱いにして先へ進む
  UNION ALL SELECT '差し込み口を読む', iif(EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '差し込み口' AND 中身 ->> '$."型"' = '配列'), 'true', 'false')
  UNION ALL SELECT '行', json_group_array(json_array(k, t) ORDER BY n) FROM (
    SELECT p.key AS n, p.key AS k, '- {0}: 中身が違う' AS t FROM 上書き, json_each(中身, '$."組"') p WHERE p.value = '違う'
    UNION ALL SELECT 1000, NULL, '- {0}: 欄「プロジェクトが持つ部品」の screens/{1}/adapter.ts の件を追加するか直し、項目の「識別」と「番号」と、空の字の値を補う' FROM 上書き WHERE substr(中身 ->> '$.preview', 1, 3) = '違う:');
-- ■ check-server-scripts.sql
-- read-target.js が、調べて合わせるサブエージェントの書いた target-fix.json の serverScripts を確かめる決まり。どの行も根拠 { file, line, quote }
-- 根拠のファイルは、探す範囲の下の、サーバーの言語のファイル(画面のファイルと、画面が読み込むファイルと、準備の一式のフォルダの下と、パスに auth、seed、secret、credential、password を含むファイルを除く)とする。除くファイルは開かない
-- 記入がない(target-fix.json がない)ときは、終了 0 の問題(調べて合わせるに回す理由)を 1 件出す
-- 入力: 値 対象(依頼の対象のパス)、記入(target-fix.json の中身を 1 件だけ持つ配列。ファイルがないときは空の配列)、画面(画面のファイルと、画面が読み込むファイルの絶対パス)、値 作業フォルダ、探す範囲、一式。出す物: 道(合った根拠のファイルの絶対パス)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 一覧の形 AS SELECT 中身 -> '$[0].serverScripts' AS l FROM ファイル WHERE 名前 = '記入';
CREATE TABLE 根拠 AS SELECT e.key AS i, iif(e.type = 'object', e.value, '{}') AS v, つなぐ((SELECT 値 FROM 値 WHERE 名前 = '作業フォルダ'), e.value ->> '$.file') AS p FROM 一覧の形, json_each(l) e WHERE json_type(l) = 'array' AND e.type = 'object';
INSERT INTO 根拠 SELECT e.key, '{}', '' FROM 一覧の形, json_each(l) e WHERE json_type(l) = 'array' AND e.type <> 'object';
-- リンクの道で書いたパスも見分けるため、実体のパスで比べる。ない道は、ある所まで上へたどる
CREATE TABLE 実の道 AS WITH RECURSIVE 上(元, p, 残) AS (SELECT p, p, '' FROM 根拠 UNION SELECT つなぐ(値, ''), つなぐ(値, ''), '' FROM 値 WHERE 名前 = '一式' UNION ALL SELECT 元, 親(p), '/' || 名前(p) || 残 FROM 上 WHERE 実体(p) IS NULL AND 親(p) <> p)
  SELECT 元, rtrim(実体(p), '/') || 残 AS 実 FROM 上 WHERE 実体(p) IS NOT NULL;
CREATE TABLE 見る根拠 AS SELECT i, v, v ->> '$.file' AS f, v ->> '$.line' AS n, v ->> '$.quote' AS q, p, substr(p, length(範囲) + 2) AS 中の道,
  NOT (p = 範囲 OR substr(p, 1, length(範囲) + 1) = 範囲 || '/') OR substr(p, length(範囲) + 2, 2) = '..' OR (SELECT r.実 = k.実 OR substr(r.実, 1, length(k.実) + 1) = k.実 || '/' FROM 実の道 r, 実の道 k WHERE r.元 = p AND k.元 = 一式) AS 外
  FROM 根拠, (SELECT rtrim(つなぐ((SELECT 値 FROM 値 WHERE 名前 = '探す範囲'), ''), '/') AS 範囲, つなぐ((SELECT 値 FROM 値 WHERE 名前 = '一式'), '') AS 一式);
CREATE TABLE 前の外れ AS SELECT i, CASE
  WHEN json_type(v, '$.file') IS NOT 'text' OR json_type(v, '$.line') IS NOT 'integer' OR n < 1 OR json_type(v, '$.quote') IS NOT 'text' THEN ': file、line(1 以上の整数)、quote の形でない'
  WHEN length(q) < 4 THEN '.quote: 4 文字未満'
  WHEN 外 THEN '.file: ' || f || ' が、サーバーのコードを探す範囲の下にないか、準備の一式のフォルダの下にある'
  WHEN NOT regexp('[^/]\.(py|rb|php|js|mjs|cjs|ts|go|java|cs|kt|rs|ex|exs|pl|scala|groovy|swift)$', lower(p)) OR p IN (SELECT s.value FROM ファイル w, json_each(w.中身) s WHERE w.名前 = '画面') THEN '.file: ' || f || ' が、サーバーの言語のファイルでないか、画面のファイルか画面が読み込むファイル'
  WHEN regexp('auth|seed|secret|credential|password', lower(中の道)) THEN '.file: ' || f || ' のパスが、auth、seed、secret、credential、password のどれかを含む' END AS 理由 FROM 見る根拠;
CREATE TABLE 読む根拠 AS SELECT k.*, iif(全文(p) IS NULL, NULL, 分ける(全文(p), '\n')) AS 行 FROM 見る根拠 k JOIN 前の外れ m USING (i) WHERE m.理由 IS NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 'target-fix.json', '外れ: target-fix.json の serverScripts' || 理由, '記入を直す', 1 FROM (
  SELECT -1 AS i, ': 1 つ以上の配列でない' AS 理由 FROM 一覧の形 WHERE NOT EXISTS (SELECT 1 FROM 根拠) AND (SELECT json_array_length(中身) FROM ファイル WHERE 名前 = '記入') > 0
  UNION ALL SELECT i, '[' || i || ']' || 理由 FROM 前の外れ WHERE 理由 IS NOT NULL
  UNION ALL SELECT i, '[' || i || ']' || 理由 FROM (SELECT i, CASE WHEN 行 IS NULL THEN '.file: ' || f || ' を読めない'
    WHEN n > json_array_length(行) THEN '.line: ' || f || ' は ' || json_array_length(行) || ' 行しかない'
    WHEN NOT instr(iif(substr(s, -1) = char(13), substr(s, 1, length(s) - 1), s), q) THEN '.quote: ' || f || ':' || n || ' の行にその文字がない' END AS 理由 FROM (SELECT *, 行 ->> ('$[' || (n - 1) || ']') AS s FROM 読む根拠)
-- 記入がないときは、根拠も外れもないので、この行だけになる
  ) WHERE 理由 IS NOT NULL ORDER BY 1)
  UNION ALL SELECT 'target-fix.json', (SELECT 値 FROM 値 WHERE 名前 = '対象') || ' と同じ名前か、画面が呼ぶ API のパスを持つサーバー側のスクリプトが 0 件で、画面に値を渡すサーバーのコードを見つけられない。', '記入を書く', 0 FROM ファイル WHERE 名前 = '記入' AND json_array_length(中身) = 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '道', json_group_array(p ORDER BY i) FROM 読む根拠;
-- ■ check-switch-build.sql
-- make-switch.js が、切り替えを組み立てる前と途中で、止まるかと、引用の行の外れを決める決まり。中止の順を保つために、確かめるところごとに呼ぶ
-- 入力: 値 段(確かめるところ)と、事実(「段」の値ごとの欄を持つ 1 つの物)。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替えて渡す
-- 問題の場所: 中止(呼び出しの誤りで中止)、置く場所(切り替えを置く場所を決められない。理由の欄は原因)、外れ(記入の外れ。理由の欄は外れの文)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 事(段, j) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '段'), 中身 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 箇所(n, ファイル) AS SELECT json_array_length(j, '$."ファイル"'),
  (SELECT group_concat(f, '、' ORDER BY k) FROM (SELECT value AS f, min(key) AS k FROM json_each(j, '$."ファイル"') GROUP BY value)) FROM 事;
CREATE VIEW 行(k, 行) AS SELECT l.key, l.value FROM 事, json_each(j, '$."行"') l WHERE 段 = '終了';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  -- 段 終了 は、make-switch.js の終了コード(1 は直せる外れ、6 は決まらない)を決める
  SELECT '終了', '', '', 1 FROM 事 WHERE 段 = '終了' AND j ->> '$."code"' = 0 AND EXISTS (SELECT 1 FROM 行 WHERE substr(行, 1, 4) = '外れ: ')
  UNION ALL SELECT '終了', COALESCE((SELECT 行 FROM 行 WHERE substr(行, 1, 7) = '決まらない: ' ORDER BY k LIMIT 1), '決まらない: switch'), '', 6 FROM 事 WHERE 段 = '終了' AND j ->> '$."code"' = 6
  UNION ALL
  SELECT '中止', '点検の道が「ブラウザ側」でない(' || (j ->> '$."道"') || ')', '', 2 FROM 事 WHERE 段 = '道' AND NOT (j ->> '$."字か"' AND j ->> '$."道"' = 'ブラウザ側')
  UNION ALL SELECT '中止', '切り替えの組み込みの案を作れない(' || (j ->> '$."何"') || ' を読めない(' || (j ->> '$."誤り"') || '))。', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM 事 WHERE 段 = '読み'
  UNION ALL SELECT '中止', '点検用のデータのファイルを作れない(' || (j ->> '$."誤り"') || ')。', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM 事 WHERE 段 = '値の生成' AND j ->> '$."終了"' IS NOT 0
  -- ある は、書く先のパスが JavaScript で真の値かどうか
  UNION ALL SELECT '中止', 'confirmed-input.json の「書く先のパス」がない', '', 2 FROM 事 WHERE 段 = '書く先' AND (NOT j ->> '$."ある"' OR j ->> '$."字"' IS 'なし')
  UNION ALL SELECT '置く場所', 'ふだんのデータを読み込む文が ' || n || ' か所ある(' || COALESCE(ファイル, '') || ')', '', 2 FROM 事, 箇所 WHERE 段 = '読み込む文' AND j ->> '$."形"' <> '--window' AND n > 1
  UNION ALL SELECT '置く場所', 'ふだんのデータが `' || (j ->> '$."種類"') || '` で、`window.' || (j ->> '$."名前"') || '` に読めない', '', 2 FROM 事 WHERE 段 = '定義' AND j ->> '$."種類"' IN ('const', 'let')
  UNION ALL SELECT '置く場所', '定義の右辺の式が ' || n || ' か所ある', '', 2 FROM 事, 箇所 WHERE 段 = '右辺の式' AND n > 1
  UNION ALL SELECT '外れ', '--module は import の文の行を書く', '', 1 FROM 事 WHERE 段 = 'fetch の行' AND j ->> '$."形"' = '--module' AND j ->> '$."fetch"'
  -- ここから下は、引用の行が決まった形の行かの確かめ。1 段につき、最初の外れ 1 つを返す
  UNION ALL SELECT '外れ', CASE WHEN NOT j ->> '$."ある"' THEN '<script src> の行でない(parse5 で、その行から始まる src を持つ <script> がない)' ELSE '<script src> が、ふだんのデータのファイル ' || (j ->> '$."ファイル"') || ' を指さない' END, '', 1 FROM 事 WHERE 段 = 'script src' AND (NOT j ->> '$."ある"' OR j ->> '$."先"' IS NOT j ->> '$."ファイル"')
  UNION ALL SELECT '外れ', CASE WHEN j ->> '$."読めない"' IS NOT NULL THEN 'import の文を' || (j ->> '$."読めない"') WHEN NOT j ->> '$."ある"' THEN '根拠の行から始まる import の文がない(es-module-lexer が見つけた import の文の中にない)' WHEN j ->> '$."型だけ"' THEN 'import type は書き換えない' ELSE 'import の文が、import ... from "..." の形でない' END, '', 1 FROM 事 WHERE 段 = 'import の文' AND (j ->> '$."読めない"' IS NOT NULL OR NOT j ->> '$."ある"' OR j ->> '$."型だけ"' OR NOT j ->> '$."形"')
  UNION ALL SELECT '外れ', 'import の読み込み先が、ふだんのデータのファイル ' || (j ->> '$."ファイル"') || ' でない', '', 1 FROM 事 WHERE 段 = 'import の先' AND j ->> '$."先"' IS NOT j ->> '$."元"'
  UNION ALL SELECT '外れ', CASE WHEN j ->> '$."種類"' = 'ほか' THEN 'import の中身が、既定の import か名前付きの import でない' WHEN EXISTS (SELECT 1 FROM json_each(j, '$."指定"') WHERE type = 'false') THEN '名前付きの import の中身を読めない' ELSE 'import の名前が 2 つ以上あり、ふだんのデータの変数を決められない' END, '', 1 FROM 事 WHERE 段 = 'import の中身' AND (j ->> '$."種類"' = 'ほか' OR j ->> '$."種類"' = '名前付き' AND (EXISTS (SELECT 1 FROM json_each(j, '$."指定"') WHERE type = 'false') OR NOT j ->> '$."選べた"'))
  UNION ALL SELECT '外れ', CASE WHEN NOT j ->> '$."ある"' THEN '行に fetch( がない' WHEN NOT j ->> '$."閉じる"' THEN 'fetch の括弧が閉じない' ELSE 'fetch の引数が、URL の式 1 つでない' END, '', 1 FROM 事 WHERE 段 = 'fetch の式' AND (NOT j ->> '$."ある"' OR NOT j ->> '$."閉じる"' OR NOT j ->> '$."一つ"')
  -- type がないか JavaScript の MIME の型の script だけを、module でない script として扱う
  UNION ALL SELECT '外れ', CASE WHEN NOT j ->> '$."ある"' THEN 'fetch が <script> の中にない(parse5)' ELSE 'fetch を持つ <script> の type「' || (j ->> '$."型"') || '」が、module でも JavaScript でもない' END, '', 1 FROM 事 WHERE 段 = 'fetch の script' AND (NOT j ->> '$."ある"' OR j ->> '$."型"' NOT IN ('', 'module', 'text/javascript', 'text/ecmascript', 'text/x-javascript', 'text/x-ecmascript', 'application/javascript', 'application/ecmascript', 'application/x-javascript', 'application/x-ecmascript'))
  UNION ALL SELECT '外れ', 'fetch を持つファイルを読み込む入口の <script src> が見つからない', '', 1 FROM 事 WHERE 段 = '入口' AND NOT j ->> '$."ある"'
  UNION ALL SELECT '外れ', '行が window.<名前> =、var、const、let のどれかの定義の行でない', '', 1 FROM 事 WHERE 段 = '定義の行' AND NOT j ->> '$."ある"'
  UNION ALL SELECT '外れ', '行が <script> の中にない(parse5)', '', 1 FROM 事 WHERE 段 = '定義の script' AND NOT j ->> '$."ある"'
  UNION ALL SELECT '外れ', '定義の右辺の式がない', '', 1 FROM 事 WHERE 段 = '右辺' AND NOT j ->> '$."ある"'
  UNION ALL SELECT '置く場所', 'ふだんのデータのファイル ' || (j ->> '$."ファイル"') || ' を' || (j ->> '$."誤り"'), '', 2 FROM 事 WHERE 段 = 'データの読み'
  UNION ALL SELECT '外れ', 'fetch を持つファイルを' || (j ->> '$."誤り"'), '', 1 FROM 事 WHERE 段 = 'fetch の読み'
  UNION ALL SELECT '中止', '書く先がファイルでない: ' || (j ->> '$."先"'), '', 2 FROM 事 WHERE 段 = '書く先の比べ' AND j ->> '$."ある"' AND NOT j ->> '$."ファイル"'
  -- 「決まらない:」の行は、行の頭(改行の字のあと)だけを見る
  UNION ALL SELECT '決まらない', '', '', 6 FROM 事 WHERE 段 = '記入の結果' AND (substr(j ->> '$."出力"', 1, 7) = '決まらない: '
    OR EXISTS (SELECT 1 FROM (SELECT char(10) AS c UNION ALL SELECT char(13) UNION ALL SELECT char(8232) UNION ALL SELECT char(8233)) WHERE instr(j ->> '$."出力"', c || '決まらない: ')));
-- 書く中身と書く先の比べ。同じ は、バイトの並びが同じかどうか
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', json_quote(CASE WHEN NOT j ->> '$."ある"' THEN 'なし' WHEN j ->> '$."同じ"' THEN '同じ' ELSE '違う' END) FROM 事 WHERE 段 = '書く先の比べ'
  -- 読めなくても止めない JSON(ないときを含む)は、読めたときだけ中身を使う
  UNION ALL SELECT '結果', json_quote(CASE WHEN j ->> '$."誤り"' IS NULL THEN '使う' ELSE 'ない' END) FROM 事 WHERE 段 IN ('package.json', 'compare.json');
-- ■ check-switch-edits.sql
-- make-switch.js が、書き換えた全文を書く前に、決まった行(書き換える範囲の行と、挿し込む行)のほかが 1 行も変わっていないことを、元の全文と行で突き合わせて確かめる決まり
-- 入力: 元と後(全文の行の配列)、直し([{ 始, 終, 字 }]。始と終は元の全文の中の位置)。字の位置と SQL の字の数がそろうように、呼ぶ側が NUL とサロゲートを 1 単位ずつ別の字に替えて渡す
CREATE TABLE 要る入力(名前 TEXT);
-- 頭 は、その行が始まる位置
CREATE TABLE 元の行 AS SELECT v.key AS k, v.value AS s, COALESCE(sum(length(v.value) + 1) OVER (ORDER BY v.key ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS 頭 FROM ファイル f, json_each(f.中身) v WHERE f.名前 = '元';
CREATE TABLE 後の行(n INTEGER PRIMARY KEY, s TEXT);
INSERT INTO 後の行 SELECT v.key + 1, v.value FROM ファイル f, json_each(f.中身) v WHERE f.名前 = '後';
CREATE TABLE 指定 AS SELECT v.key AS m, v.value ->> '$."始"' AS p, v.value ->> '$."終"' AS q, v.value ->> '$."字"' AS t FROM ファイル f, json_each(f.中身) v WHERE f.名前 = '直し';
-- 行の頭の位置で、改行で終わる字を追加する直しは、行の挿し込み。ほかは、始の行から終の行までの書き換え
CREATE TABLE 当たる行 AS SELECT m, p, q, t, p = q AND substr(t, -1) = char(10) AND EXISTS (SELECT 1 FROM 元の行 WHERE 頭 = p) AS 挿す,
  (SELECT max(k) FROM 元の行 WHERE 頭 <= p) AS 始, (SELECT max(k) FROM 元の行 WHERE 頭 <= max(p, q - 1)) AS 終 FROM 指定;
CREATE TABLE 下書き AS SELECT m, 始, iif(挿す, 始, 終) AS 終, 挿す, iif(挿す, substr(t, 1, length(t) - 1), substr(a.s, 1, p - a.頭) || t || substr(b.s, q - b.頭 + 1)) AS 字
  FROM 当たる行 d JOIN 元の行 a ON a.k = d.始 JOIN 元の行 b ON b.k = d.終;
CREATE TABLE 字の行 AS WITH RECURSIVE r(m, i, s, 残り) AS (SELECT m, -1, '', 字 || char(10) FROM 下書き
  UNION ALL SELECT m, i + 1, substr(残り, 1, instr(残り, char(10)) - 1), substr(残り, instr(残り, char(10)) + 1) FROM r WHERE 残り <> '') SELECT m, i, s FROM r WHERE i >= 0;
-- 同じ行への同じ種類の直しは、最後の 1 件が効く
CREATE TABLE 直し AS SELECT 始, 終, 挿す, max(m) AS 番 FROM 下書き GROUP BY 1, 3;
-- 前の範囲に入る直しは、効かない
CREATE TABLE 範囲 AS WITH RECURSIVE r(始, 終) AS (SELECT * FROM (SELECT 始, 終 FROM 直し WHERE NOT 挿す ORDER BY 始 LIMIT 1)
  UNION ALL SELECT d.始, d.終 FROM r JOIN 直し d ON d.始 = (SELECT min(x.始) FROM 直し x WHERE NOT x.挿す AND x.始 > r.終) AND NOT d.挿す) SELECT * FROM r;
CREATE TABLE あるべき行 AS SELECT row_number() OVER (ORDER BY k, 種, m) AS n, k, 種, s FROM (
  SELECT d.始 AS k, 1 - d.挿す AS 種, v.i AS m, v.s AS s FROM 直し d JOIN 字の行 v ON v.m = d.番 WHERE iif(挿す, NOT EXISTS (SELECT 1 FROM 範囲 r WHERE d.始 > r.始 AND d.始 <= r.終), 始 IN (SELECT 始 FROM 範囲))
  UNION ALL SELECT k, 2, 0, s FROM 元の行 WHERE NOT EXISTS (SELECT 1 FROM 範囲 r WHERE k BETWEEN r.始 AND r.終));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '全文', COALESCE(
  (SELECT '元の ' || (k + 1) || ' 行目の付近が決まった行と違う(' || CASE 種 WHEN 0 THEN '追加した行が違う' WHEN 1 THEN '書き換えた行が違う' ELSE '決まっていない行が変わった' END || ')' FROM あるべき行 a LEFT JOIN 後の行 b USING (n) WHERE a.s IS NOT b.s ORDER BY n LIMIT 1),
  '書き換えた全文に、決まった行のほかの行がある'), '切り替えの組み込みの決まりを確かめる', 2
  WHERE EXISTS (SELECT 1 FROM あるべき行 a FULL JOIN 後の行 b USING (n) WHERE a.s IS NOT b.s);
-- ■ check-target-files.sql
-- read-target.js --collect が、対象のファイルを集める前と後に、中止にする入力の外れを挙げる決まり。read-target.js は先頭の 1 件の理由と直し方で中止する
-- 入力: 材(JSON。「段」の値ごとに分かる欄だけを持つ。対象の型と対象の字(依頼の対象の値の typeof の字と、String にした字。null の型は null)、対象(対象のパスの字)、件数、上限、読めない(読めなかったファイルのパスの配列))。JSONを読めない(記入や途中のファイルを JSON として読めなかったとき。理由の {0}、{1}、{2} は、read-target.js が名前、パス、訳の字に替える)。importmapの誤り(HTML の importmap を読めなかったときの誤りの文。ファイルと行を添える)は、止めずに無視する(出す物の 無視)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('材');
CREATE VIEW 元 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '入力', '失敗: {0} を読めない({1}: {2})', '', 2 FROM 元 WHERE json_type(j, '$."JSONを読めない"') = 'true'
  UNION ALL SELECT 'target', '<対象のパス> を読めない。', '確かめる部品か画面のパスを書く(パスを確かめてから、もう一度実行する)。', 2 FROM 元 WHERE j ->> '$."対象の型"' IN ('null', 'undefined') OR (j ->> '$."対象の型"' = 'string' AND j ->> '$."対象の字"' IN ('ない', 'なし', ''))
    OR (j ->> '$."対象の型"' = 'boolean' AND j ->> '$."対象の字"' = 'false') OR (j ->> '$."対象の型"' = 'number' AND j ->> '$."対象の字"' = '0')
  UNION ALL SELECT 'target', '集めたファイルが ' || (j ->> '$."件数"') || ' 件あり、上限の ' || (j ->> '$."上限"') || ' 件を超える。', '確かめる部品か画面のファイルを 1 つに絞ったパスを書いて、もう一度実行する。', 2 FROM 元 WHERE (j ->> '$."件数"') > (j ->> '$."上限"')
  UNION ALL SELECT 'target', (j ->> '$."対象"') || ' を読めない。', '確かめる部品か画面のパスを書く(パスを確かめてから、もう一度実行する)。', 2 FROM 元 WHERE (j ->> '$."件数"') = 0
  UNION ALL SELECT 'target', (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(j, '$."読めない"')) || ' を読めない。', 'そのファイルの権限を確かめてから、もう一度実行する。', 2 FROM 元 WHERE json_array_length(j, '$."読めない"') > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '無視', 'true' FROM 元 WHERE json_type(j, '$."importmapの誤り"') = 'text';
-- ■ check-target-stops.sql
-- read-target.js --decide が、答えから点検の道を決めて target.json を書く前に、中止にする入力の外れを挙げる決まり。問題は判定の順に並び、read-target.js は先頭の 1 件の理由と直し方で中止する
-- 入力: 値 tmp(一時フォルダの絶対パス。target-scan.json、target-questions.json、target-answers.json を読む)、一式のファイル(準備の一式が 1 つのときの、その下のファイルの、一式からの相対パスの配列)。基準のフォルダは作業フォルダ
-- 点検の道は、ふだんのデータがブラウザ側のファイルにあれば「ブラウザ側」、準備の一式がそろっていれば「DB」、開発サーバーの URL と API の候補があれば「API」、どれでもなければ「なし」
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('tmp');
CREATE TABLE 材 AS SELECT 読み解く(全文(値 || '/target-scan.json')) AS S, 読み解く(全文(値 || '/target-questions.json')) AS Q, 読み解く(全文(値 || '/target-answers.json')) AS A FROM 値 WHERE 名前 = 'tmp';
CREATE TABLE はい AS SELECT a.value ->> '$.id' AS id FROM 材, json_each(A, '$.answers') a WHERE a.value ->> '$.answer' = 'はい';
CREATE TABLE 問い AS SELECT q.value ->> '$.kind' AS 種, q.value ->> '$.file' AS f, q.value ->> '$.id' IN (SELECT id FROM はい) AS 答え FROM 材, json_each(Q, '$.questions') q;
CREATE TABLE 的 AS SELECT t.value AS f FROM 材, json_each(S, '$.targetFiles') t;
CREATE TABLE データ全 AS SELECT DISTINCT f FROM 問い WHERE 種 = 'q1' AND 答え AND f NOT IN (SELECT f FROM 問い WHERE 種 = 'q2' AND 答え);
CREATE TABLE データ AS SELECT f FROM データ全 WHERE f NOT IN (SELECT f FROM 的);
CREATE TABLE 辺 AS SELECT e.key AS n, e.value AS v, e.value ->> '$.status' AS 状 FROM 材, json_each(S, '$.edges') e;
CREATE TABLE 入口 AS SELECT DISTINCT v ->> '$.from' AS f FROM 辺, json_each(v, '$.to') t WHERE 状 = 'resolved' AND (SELECT count(*) FROM データ) = 1 AND t.value = (SELECT f FROM データ);
CREATE TABLE API AS SELECT DISTINCT a.value ->> '$.path' AS p FROM 材, json_each(S, '$.apiCandidates') a;
CREATE TABLE 一式 AS SELECT S ->> '$.kit.items.dir' AS dir, S ->> '$.kit.items.layout' AS 形, json_array_length(S, '$.kit.configs') AS 数, S -> '$.kit.items.missing' AS 足りない FROM 材;
CREATE TABLE 道 AS SELECT 対象, URL, だけ, CASE WHEN (SELECT count(*) FROM データ) = 1 OR EXISTS (SELECT 1 FROM データ全 WHERE f IN (SELECT f FROM 的)) THEN 'ブラウザ側' WHEN 数 = 1 AND json_array_length(足りない) = 0 THEN 'DB' WHEN URL AND EXISTS (SELECT 1 FROM API) THEN 'API' ELSE 'なし' END AS 道
  FROM (SELECT S ->> '$.request.targetPath' AS 対象, COALESCE(S ->> '$.request.devUrl', '') <> '' AS URL, COALESCE(S ->> '$.request.dataOnly', 0) AS だけ FROM 材), 一式;
-- 前の実行の残り。名前に worst-case を持つファイルと、点検用の関数の名前を持つ、lib/(前の形では prep/ と services/)の下のファイル
CREATE VIEW 残り(f) AS SELECT DISTINCT 道(dir, k.value) FROM 一式, ファイル, json_each(中身) k WHERE 名前 = '一式のファイル'
  AND (instr(名前(k.value), 'worst-case') OR (regexp(iif(形 = '前の形', '^(prep|services)/', '^lib/'), k.value) AND regexp('worstCaseMark|insertWorstCaseRows|removeWorstCaseRows|countLeftoverWorstCaseRows|countWorstCaseTables|\bworstCase\b', 全文(道(dir, k.value)))));
CREATE VIEW 見つからない(名, 探した) AS SELECT
  (SELECT group_concat(s, '、' ORDER BY n) FROM (SELECT v ->> '$.spec' AS s, min(n) AS n FROM 辺 WHERE 状 = 'unresolved' GROUP BY 1)),
  COALESCE((SELECT group_concat(s, '、' ORDER BY n) FROM (SELECT x.value AS s, min(n * 1000000 + x.key) AS n FROM 辺, json_each(v, '$.searched') x WHERE 状 = 'unresolved' GROUP BY 1)), '');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 'target-answers.json', 理由, 次, 2 FROM (
  SELECT 1 AS 順, group_concat(r.value, '、' ORDER BY r.key) || ' に、前の実行の切り替えか、点検用のデータの読み込みが残っている。' AS 理由, '直しを確かめるときは、前の点検が書いた「<部品の名前>.崩れの指摘の一覧.json」のパスを書いて、調べ直しを頼む。はじめから点検するときは、前の実行が書き換えた箇所を元に戻し、前の実行が写した `worst-case-switch.js` と前の実行が書いた点検用のデータのファイルを消してから、もう一度実行する。' AS 次
    FROM 材, json_each(S, '$.residue') r WHERE r.value IN (SELECT f FROM 的) OR r.value IN (SELECT f FROM データ全) HAVING count(*)
  UNION ALL SELECT 2, 'ふだんのデータのファイルが 2 つ以上ある(' || group_concat(f, '、' ORDER BY f) || ')。', '点検する画面が読むふだんのデータのファイルを 1 つにしてから、もう一度実行する。' FROM データ HAVING count(*) >= 2
  UNION ALL SELECT 3, group_concat(f, '、' ORDER BY f) || ' が 2 つ以上あり、切り替えを置く場所を 1 つに決められない。', '入口か公開用のフォルダの読み込み先を 1 つにしてから、もう一度実行する。' FROM 入口 HAVING count(*) >= 2
  UNION ALL SELECT 4, COALESCE((SELECT group_concat(f, '、' ORDER BY f) FROM (SELECT DISTINCT t.value AS f FROM 辺, json_each(v, '$.to') t WHERE v ->> '$.suffixMatches' >= 2)), '') || ' が 2 つ以上あり、切り替えを置く場所を 1 つに決められない。', '入口か公開用のフォルダの読み込み先を 1 つにしてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 辺 WHERE v ->> '$.suffixMatches' >= 2)
  UNION ALL SELECT 5, 対象 || ' に、切り替えを置く場所を決められない。', 'ふだんのデータを読み込む箇所か、ふだんのデータを持つ部品のパスを確かめてから、もう一度実行する。' FROM 道 WHERE (SELECT count(*) FROM データ) = 1 AND NOT EXISTS (SELECT 1 FROM 入口)
  UNION ALL SELECT 6, 対象 || ' は、パッケージの名前で ' || (SELECT group_concat(p.value, '、' ORDER BY p.key) FROM 材, json_each(S, '$.packages') p) || ' を import するので、開発サーバーがないと画面を開いて測れない。', '開発サーバーを起動して、その URL を依頼の文に添えて、もう一度実行する。' FROM 道, 材 WHERE 道 = 'ブラウザ側' AND NOT だけ AND NOT URL AND json_array_length(S, '$.packages') > 0
  UNION ALL SELECT 7, '測るページを決められない。', '開発サーバーを起動して、その URL を依頼の文に添えて、もう一度実行する。' FROM 道 WHERE 道 = 'ブラウザ側' AND NOT だけ AND NOT URL AND NOT EXISTS (SELECT 1 FROM (SELECT f FROM 入口 UNION ALL SELECT f FROM 的) WHERE regexp('\.[hH][tT][mM][lL]?$', f))
  UNION ALL SELECT 8, 名 || ' を見つけられない(探したパス: ' || 探した || ')。', 探した || ' に、そのファイルを置くか写してから、もう一度実行する。' FROM 道, 一式, 見つからない WHERE 道 IN ('API', 'なし') AND 名 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 問い WHERE 種 = 'q2' AND 答え) AND NOT (URL AND EXISTS (SELECT 1 FROM API))
  UNION ALL SELECT 9, '設定のファイル e2e.config.ts が ' || 数 || ' 個あり、一式のフォルダを 1 つに決められない。', '一式のフォルダを依頼の文に書いてから、もう一度実行する。' FROM 道, 一式 WHERE 道 = 'なし' AND 数 <> 1
  UNION ALL SELECT 10, 対象 || ' の画面の値がブラウザ側のファイルになく、テスト用の DB に行を入れる E2E のテストの準備の一式のうち、' || m || ' がなく、開発サーバーの API から行を取る画面でもない。', m || ' をプロジェクトに用意するか、開発サーバーの URL を依頼の文に添えるか、ふだんのデータをファイルで持つ画面のパスを確かめてから、もう一度実行する。'
    FROM 道, (SELECT (SELECT group_concat(x.value, '、' ORDER BY x.key) FROM json_each(足りない) x) AS m, 数 FROM 一式) WHERE 道 = 'なし' AND 数 = 1
  UNION ALL SELECT 11, '対象が描く行を返す API が 2 つ以上ある(' || (SELECT group_concat(p, '、' ORDER BY p) FROM API) || ')。', '点検する画面が行を取る API を 1 つにしてから、もう一度実行する。' FROM 道 WHERE 道 = 'API' AND (SELECT count(*) FROM API) >= 2
  UNION ALL SELECT 12, 'API の道は、点検用のデータと切り替えを作らないので、作る範囲「点検用のデータと切り替えだけ」で作るものがない。', '作る範囲を「すべての流れ」にするか、ふだんのデータをファイルで持つ画面のパスを確かめてから、もう一度実行する。' FROM 道 WHERE 道 = 'API' AND だけ
  UNION ALL SELECT 13, 'ログインの状態のファイル ' || st || ' がない。', 'プロジェクトの E2E の準備(global setup など)を実行して、ログインの状態のファイルを作ってから、もう一度実行する。' FROM 道, (SELECT S ->> '$.storageState.path' AS st FROM 材) WHERE 道 = 'API' AND st <> '' AND NOT ファイルか(st)
  UNION ALL SELECT 14, 'DB に入れる道では、対象のパスがフォルダで、点検する画面のファイルを 1 つに決められない。', '点検する画面のファイルのパスを書いて、もう一度実行する。' FROM 道 WHERE 道 = 'DB' AND フォルダか(対象)
  UNION ALL SELECT 15, 'DB の道は、点検用のデータと切り替えのファイルを作らないので、作る範囲「点検用のデータと切り替えだけ」で作るものがない。', '作る範囲を「すべての流れ」にするか、ふだんのデータをファイルで持つ画面のパスを確かめてから、もう一度実行する。' FROM 道 WHERE 道 = 'DB' AND だけ
  -- 前の形の一式に残った主キーの控えは、新しい置き場へ移すと、次の実行の点検のテストが、初めにその主キーで点検用の行を消す
  UNION ALL SELECT 16, 控え || ' に、前の実行の点検用の行の主キーの控えが残っている。', 控え || ' を ' || 道(dir, 'work/worst-case/inserted-keys.json') || ' に移してから、もう一度実行する。次の実行の点検のテストが、初めにその主キーで点検用の行を消す。'
    FROM 道, (SELECT dir, 形, 道(dir, '.e2e/worst-case/inserted-keys.json') AS 控え FROM 一式) WHERE 道 = 'DB' AND 形 = '前の形' AND ファイルか(控え)
  UNION ALL SELECT 17, (SELECT group_concat(f, '、' ORDER BY f) FROM 残り) || ' に、前の実行の点検のテストか、点検用の関数が残っている。', '前の実行が書いた点検のテスト(`*.worst-case.*.e2e.ts`)と、' || iif(形 = '前の形', '`prep/` と `services/`', '`lib/`') || ' に追加した点検用の関数とサービス `worstCase` を消してから、もう一度実行する。' FROM 道, 一式 WHERE 道 = 'DB' AND EXISTS (SELECT 1 FROM 残り)
  UNION ALL SELECT 18, '入れた行のうち、画面に出るのは 1 件だけなので、点検できない。', '行を並べて出す画面のパスを書いて、もう一度実行する。' FROM 道 WHERE 道 = 'DB' AND 'q3' NOT IN (SELECT id FROM はい)
  ORDER BY 順);
-- ■ check-test-failure.sql
-- measure-screen.js が、測るテストと調べるテストの失敗から、失敗の 1 行目と、合わせずに中止する失敗かを決める決まり
-- 入力: 結果([{ out(標準出力), err(標準エラー), code(終了コード) }])
-- 出す物: 行(Playwright の list の報告の「Error: 」の行の文。ないときは、標準エラー、標準出力の順で、最初の空でない行。どれもないときは「終了コード <数>」)、止める(アプリごとの作りの違いでは起きない失敗(残った行、権限)のとき 1)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 1 WHERE 0;
CREATE VIEW 材(o, e, c) AS SELECT 中身 ->> '$[0].out', 中身 ->> '$[0].err', 中身 ->> '$[0].code' FROM ファイル WHERE 名前 = '結果';
CREATE VIEW 行(行) AS SELECT COALESCE(
  (SELECT 刈る(substr(刈る(l.value), 8)) FROM json_each(分ける(o || char(10) || e, '\n')) l WHERE regexp('^\s*Error: ', l.value) ORDER BY l.key LIMIT 1),
  (SELECT 刈る(l.value) FROM json_each(分ける(e, '\n')) l WHERE 刈る(l.value) <> '' ORDER BY l.key LIMIT 1),
  (SELECT 刈る(l.value) FROM json_each(分ける(o, '\n')) l WHERE 刈る(l.value) <> '' ORDER BY l.key LIMIT 1),
  '終了コード ' || c) FROM 材;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', json_quote(行) FROM 行
  UNION ALL SELECT '止める', regexp('頭が WC の行が|入れる前とあとで件数が違う', 行) OR regexp('EPERM|Operation not permitted|EACCES', o || char(10) || e) FROM 行, 材;
-- ■ check-values-input.sql
-- make-values.js が、項目の型の一覧(items.json の中身)を、値を作る前に確かめる決まり。先頭の 1 件だけを使う
-- 入力: 入力(項目の型の一覧を 1 件だけ持つ配列)、型(使える型の名前の配列)。項目の型の一覧を JSON として読めないときは、この 2 つの代わりに 読みの誤り({文})
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 全体 AS SELECT 中身 -> '$[0]' AS d, 中身 -> '$[0].normal' AS 行 FROM ファイル WHERE 名前 = '入力';
CREATE VIEW 項目 AS SELECT i.key AS i, i.type IN ('null', 'false') OR i.type <> 'true' AND i.value IN (0, '') AS 空, iif(i.type = 'object', i.value, '{}') AS v, 行 FROM 全体, json_each(d, '$.items') i WHERE json_type(d, '$.items') = 'array';
CREATE VIEW 項目の字 AS SELECT *, v ->> '$.name' AS 名, iif(json_type(v, '$.label') = 'text', v ->> '$.label', '') AS 見出し FROM 項目;
CREATE VIEW 外れ(順, 理由) AS
  SELECT -1, 中身 ->> '$."文"' FROM ファイル WHERE 名前 = '読みの誤り'
  UNION ALL
  SELECT iif(i IS NULL, 0, 10 + i * 10), '項目の型の一覧に scope がある(点検する範囲は measure.json が決める。依頼の文が範囲を書くときだけ、measure.json に手で追加する)' FROM (SELECT NULL AS i, d IN ('null', 'false', '0', '""') OR json_type(d, '$.scope') IS NOT NULL AS 悪い FROM 全体 UNION ALL SELECT i, 空 OR json_type(v, '$.scope') IS NOT NULL FROM 項目) WHERE 悪い
  UNION ALL SELECT 1, 'items が 1 件以上の配列でない。項目の型の一覧の items に、項目を 1 件以上書いてください。' FROM 全体 WHERE NOT EXISTS (SELECT 1 FROM 項目)
  UNION ALL SELECT 2, 'normal がふだんの 1 行のオブジェクトでない。normal に、項目の名前と値の組のオブジェクトを書いてください。' FROM 全体 WHERE json_type(行) IS NOT 'object'
  UNION ALL SELECT 11 + i * 10, '項目 ' || (i + 1) || ' の name が normal の項目でない。name を normal のキーのどれかに直してください。' FROM 項目の字 WHERE json_type(v, '$.name') IS NOT 'text' OR NOT EXISTS (SELECT 1 FROM json_each(iif(json_type(行) = 'object', 行, '{}')) k WHERE k.key = 名)
  UNION ALL SELECT 12 + i * 10, '項目「' || 名 || '」の type が ' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(f.中身)) || ' のどれでもない。type を 7 つの型のどれかに直してください。' FROM 項目の字, ファイル f WHERE f.名前 = '型' AND (json_type(v, '$.type') IS NOT 'text' OR v ->> '$.type' NOT IN (SELECT value FROM json_each(f.中身)))
  UNION ALL SELECT 13 + i * 10, '項目「' || 名 || '」の required か stops が true か false でない。どちらも true か false にしてください。' FROM 項目の字 WHERE COALESCE(json_type(v, '$.required'), '') NOT IN ('true', 'false') OR COALESCE(json_type(v, '$.stops'), '') NOT IN ('true', 'false')
  UNION ALL SELECT 14 + i * 10, '項目「' || 名 || '」の label(画面の見出しか列名)がない。画面に出る見出しの文字を label に書いてください。' FROM 項目の字 WHERE NOT regexp('\S', 見出し)
  UNION ALL SELECT 15 + i * 10, '項目「' || 名 || '」の label「' || 見出し || '」に、英字の項目の名前の括弧がある(画面の文字だけを書く)' FROM 項目の字 WHERE regexp('[(（]\s*[A-Za-z_][A-Za-z0-9_.\-]*\s*[)）]', 見出し)
  UNION ALL SELECT 16 + i * 10, '項目「' || 名 || '」の label「' || 見出し || '」に、列の番号がある(画面の文字だけを書く)' FROM 項目の字 WHERE regexp('(第\s*[0-9０-９]+\s*列|[0-9０-９]+\s*列目)', 見出し);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 'items.json', 理由, '項目の型の一覧を直す', 2 FROM 外れ ORDER BY 順;
-- ■ check-written-tests.sql
-- make-db-tests.js の --verify が、測る前に、work/worst-case/ のファイルが雛形から書いた中身のままかを確かめる決まり
-- 入力: 値 フォルダ、あるべき([{ 名, 字 }]。字は雛形から書いた中身。アダプタは直してよいので null)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE あるべき AS SELECT v.key AS n, v.value ->> '$."名"' AS 名, v.value ->> '$."字"' AS 字, フォルダ, フォルダ || '/' || (v.value ->> '$."名"') AS p FROM (SELECT 値 AS フォルダ FROM 値 WHERE 名前 = 'フォルダ'), ファイル f, json_each(f.中身) v WHERE f.名前 = 'あるべき';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 'work/worst-case', 理由, '書き直す', 1 FROM (
  SELECT 0 AS 順, n, 名 || iif(在るか(p), ': 雛形から書いた中身と違う', ': ファイルがない') AS 理由 FROM あるべき WHERE NOT 在るか(p) OR 字 IS NOT NULL AND 全文(p) IS NOT 字
  UNION ALL SELECT 1, l.key, l.value || ': 雛形にないテストのファイルがある(調べるために書いた一時のテストは、一時フォルダの probe/ に移す)' FROM (SELECT 値 AS d FROM 値 WHERE 名前 = 'フォルダ'), json_each(一覧(d, 0)) l WHERE regexp('\.e2e\.ts$', l.value) AND l.value NOT IN (SELECT 名 FROM あるべき) ORDER BY 1, 2);
-- ■ confirm-write-to.sql
-- 書く先のパスを聞くかを決め、聞かないときと、答えを受けたときは、確定した入力 confirmed-input.json を書いて中身を出す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/confirm-write-to.sql tmp:=<一時フォルダ> [answer:=<「候補 <番号>」か、ユーザーが入れたパス>]
-- 読む: <一時フォルダ> の confirmed-request.json と target.json。書く: confirmed-input.json と、聞くかを決めたときの place-question.json({ needed, items: [{ key, words }], text })
-- 終了: 0 は確定した入力を書いた。5 は書く先のパスを聞く(標準出力に質問の文)。2 は中止(書く先が、画面を配るフォルダの外のときを含む)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 一時(d) AS SELECT rtrim(値, '/') FROM 値 WHERE 名前 = 'tmp' AND 値 <> '' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE VIEW 答え(a) AS SELECT 刈る(値) FROM 値 WHERE 名前 = 'answer';
CREATE TABLE 元 AS SELECT 読み解く(全文(d || '/confirmed-request.json')) AS r, 読み解く(全文(d || '/target.json')) AS g FROM 一時;
CREATE VIEW 欄(k, v) AS SELECT 'req.' || j.key, iif(j.value IN ('', 'ない', 'なし'), NULL, j.value) FROM 元, json_each(r) j UNION ALL SELECT j.key, iif(j.value IN ('', 'ない', 'なし'), NULL, j.value) FROM 元, json_each(g) j;
-- 候補の語の指すフォルダ。まだない対象のパスは、拡張子がなければフォルダとして扱う
CREATE VIEW 対象(p) AS SELECT 道(iif(iif(在るか(t), フォルダか(t), NOT regexp('\.[A-Za-z0-9]+$', t)), t, 親(t)), '') FROM (SELECT r ->> '$.target' AS t FROM 元);
CREATE VIEW 候補(n, 語, p) AS SELECT 1, 'ふだんのデータのファイルと同じフォルダ', COALESCE((SELECT 道(親(v), '') FROM 欄 WHERE k = 'dataFile' AND v IS NOT NULL), p) FROM 対象
  UNION ALL SELECT 2, '確かめる部品のファイルと同じフォルダ', p FROM 対象;
-- 書く先。DB の道は、点検のテストの置き場(work/worst-case/)。.json のデータは、並べて置く。NULL は、聞く
CREATE VIEW 決めた(p) AS SELECT CASE WHEN g ->> '$.route' = 'API' THEN 'なし'
  WHEN g ->> '$.route' = 'DB' THEN ltrim(replace('|' || rtrim(道((SELECT v FROM 欄 WHERE k = 'kitDir'), ''), '/') || '/work/worst-case', '|./', ''), '|')
  WHEN regexp('\.[jJ][sS][oO][nN]$', (SELECT v FROM 欄 WHERE k = 'dataFile')) THEN 道(親((SELECT v FROM 欄 WHERE k = 'dataFile')), '')
  ELSE (SELECT v FROM 欄 WHERE k = 'req.writeTo') END FROM 元;
-- 聞く候補。2 つが同じフォルダになるときは、1 つだけにする
CREATE VIEW 聞く(n, 語) AS SELECT n, 語 FROM 候補 WHERE (SELECT p FROM 決めた) IS NULL AND (n = 1 OR (SELECT COUNT(DISTINCT p) FROM 候補) = 2);
CREATE VIEW 番号(n) AS SELECT CAST(NFKC(全部の語('^候補\s*([0-9０-９]+)', a) ->> '$[0]') AS INTEGER) FROM 答え WHERE regexp('^候補\s*[0-9０-９]', a);
-- 前の形の「項目の名前=答え」の答えも受ける
CREATE VIEW 選んだ(語) AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 番号) THEN (SELECT 語 FROM 聞く JOIN 番号 USING (n)) ELSE 刈る(iif(substr(a, 1, 7) = '書く先のパス=', substr(a, 8), a)) END FROM 答え;
CREATE VIEW 書く先(p) AS SELECT COALESCE((SELECT p FROM 決めた), (SELECT COALESCE((SELECT p FROM 候補 WHERE 候補.語 = 選んだ.語), 語) FROM 選んだ));
-- 配るフォルダ。点検の道が「ブラウザ側」で、測るページ measure.page と配るフォルダ measure.root があり、書く先を依頼か回答で決めるときだけ、書く先がこの中にあるかを確かめる
CREATE VIEW 配る(根) AS SELECT rtrim(replace(g ->> '$.measure.root', char(92), '/'), '/') FROM 元 WHERE g ->> '$.route' = 'ブラウザ側' AND json_type(g, '$.measure.page') = 'text' AND json_type(g, '$.measure.root') = 'text'
  AND r ->> '$.range' IS NOT '点検用のデータと切り替えだけ' AND NOT ifnull(regexp('\.[jJ][sS][oO][nN]$', g ->> '$.dataFile'), 0);
CREATE VIEW 先の絶対(p) AS SELECT rtrim(replace(道(iif(p GLOB '/*' OR p GLOB '?:*', p, 実体('.') || '/' || p), ''), char(92), '/'), '/') FROM 書く先 WHERE p <> '';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '書く先のパスを決められない(引数の形が違う)', 'step の引数の形を確かめてから、もう一度実行する。', 2 WHERE NOT EXISTS (SELECT 1 FROM 一時)
  UNION ALL SELECT '入力', iif(EXISTS (SELECT 1 FROM 答え), '確定した入力を作れない(', '書く先のパスを聞く質問の文を作れない(') || x || ')', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM (
    SELECT 'confirmed-request.json を読めない' AS x FROM 元 WHERE r IS NULL UNION ALL SELECT 'target.json を読めない' FROM 元 WHERE g IS NULL
    UNION ALL SELECT 'confirmed-request.json に対象のパス target がない' FROM 元 WHERE json_type(r, '$.target') IS NOT 'text'
    UNION ALL SELECT 'target.json に、崩れのレポートを書くフォルダ reportsDir がない' FROM 元 WHERE r ->> '$.range' IS NOT '点検用のデータと切り替えだけ' AND json_type(g, '$.reportsDir') IS NOT 'text')
  UNION ALL SELECT '答え', '書く先のパスの答えを読めない(回答の候補 ' || n || ' が、質問の候補にない)', '書く先のパスの質問に、候補の番号か、フォルダのパスで答え直して、もう一度実行する。', 2 FROM 番号 WHERE n NOT IN (SELECT n FROM 聞く)
  UNION ALL SELECT '答え', '確定した入力を作れない(答えが空: 書く先のパス)', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM 選んだ WHERE 語 = '' AND (SELECT p FROM 決めた) IS NULL
  UNION ALL SELECT '書く先', '確定した入力を作れない(書く先が、画面を配るフォルダ ' || 根 || ' の外: ' || p || ')', '書く先のパスを、' || 根 || ' の中のフォルダにして、もう一度実行する。', 2 FROM 配る, 先の絶対 WHERE substr(p || '/', 1, length(根) + 1) <> 根 || '/';
CREATE VIEW 整えた(k, v) AS SELECT k, 道(v, '') FROM 欄 WHERE k IN ('reportsDir', 'kitDir', 'screensDir') AND v IS NOT NULL;
CREATE VIEW 入力(j) AS SELECT json_object('対象のパス', r ->> '$.target', '書く先のパス', (SELECT p FROM 書く先), 'レポートの置き場', iif(短い, 'なし', (SELECT v FROM 整えた WHERE k = 'reportsDir')), '作る範囲', iif(短い, '点検用のデータと切り替えだけ', 'すべての流れ'),
  '開発サーバーの URL', COALESCE((SELECT v FROM 欄 WHERE k = 'req.devUrl'), 'なし'), '点検する範囲', (SELECT v FROM 欄 WHERE k = 'req.scope'), '点検の道', g ->> '$.route', 'ふだんのデータのファイルのパス', COALESCE((SELECT v FROM 欄 WHERE k = 'dataFile'), 'なし'),
  'プロジェクトの有無', NULLIF(g ->> '$.project', ''), 'プロジェクトのフォルダ', NULLIF(g ->> '$.projectDir', ''), '部品の名前', g ->> '$.componentName', '対象のファイル', json(iif(json_type(g, '$.readFiles') = 'array', g -> '$.readFiles', '[]')),
  '準備の一式のフォルダ', COALESCE((SELECT v FROM 整えた WHERE k = 'kitDir'), 'なし'), '準備の一式の形', COALESCE(NULLIF(g ->> '$.kitLayout', ''), 'なし'), '移す手順', json(iif(json_type(g, '$.kitMigrate') = 'array', g -> '$.kitMigrate', '[]')), 'アダプタの置き場', COALESCE((SELECT v FROM 整えた WHERE k = 'screensDir'), 'なし'))
  FROM (SELECT *, r ->> '$.range' IS '点検用のデータと切り替えだけ' AS 短い FROM 元);
CREATE VIEW 文(n, t) AS SELECT 0, '点検用のデータを書くフォルダを教えてください。' WHERE EXISTS (SELECT 1 FROM 聞く)
  UNION ALL SELECT n, iif(n = 1, '候補 1(推奨): ' || 語 || '。理由: ふだんのデータと並べて置くと、切り替えからふだんのデータと同じ形で読み込めるため。', '候補 2: ' || 語 || '。') FROM 聞く;
CREATE VIEW 止まる(x) AS SELECT 1 WHERE EXISTS (SELECT 1 FROM 聞く) AND NOT EXISTS (SELECT 1 FROM 答え);
CREATE VIEW 書き(n, o) AS
  SELECT 1, json_object('先', d || '/place-question.json', 'json', json_object('needed', json(iif(EXISTS (SELECT 1 FROM 聞く), 'true', 'false')),
    'items', json(iif(EXISTS (SELECT 1 FROM 聞く), json_array(json_object('key', '書く先のパス', 'words', json((SELECT json_group_array(語 ORDER BY n) FROM 聞く)))), '[]')), 'text', COALESCE((SELECT group_concat(t, char(10) ORDER BY n) FROM 文), ''))) FROM 一時 WHERE NOT EXISTS (SELECT 1 FROM 答え)
  UNION ALL SELECT 2, json_object('先', d || '/confirmed-input.json', 'json', json(j)) FROM 一時, 入力 WHERE NOT EXISTS (SELECT 1 FROM 止まる);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_group_array(json(o) ORDER BY n) FROM 書き
  UNION ALL SELECT '書けない', json_object('理由', '確定した入力を作れない({先} を書けない)', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', iif(EXISTS (SELECT 1 FROM 止まる), (SELECT json_group_array(t ORDER BY n) FROM 文), (SELECT json_array(json(j)) FROM 入力))
  UNION ALL SELECT '終了', 5 FROM 止まる;
-- ■ db-confirm.sql
-- テスト用の DB に入れる行の計画 db-plan.json(make-db-tests.js が書く)から、step 4-9 の確認の表示を作る。書く先と比べた結果が「なし」のファイルは追加するファイル、「違う」のファイルは書き換えるファイルにする
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/db-confirm.sql 計画=<一時フォルダ>/db-plan.json
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('計画');
CREATE VIEW 計(j) AS SELECT 中身 FROM ファイル WHERE 名前 = '計画';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '計画', 'db-plan.json を読めない(' || COALESCE((SELECT 値 FROM 値 WHERE 名前 = '計画の誤り'), '引数がない') || ')', '標準エラーの理由を確かめてから、もう一度実行する。', 2 WHERE NOT EXISTS (SELECT 1 FROM 計);
CREATE VIEW 並び(名, t) AS SELECT '表', group_concat(v.value, '、' ORDER BY v.key) FROM 計, json_each(j, '$.tables') v UNION ALL SELECT '採番', group_concat(v.value, '、' ORDER BY v.key) FROM 計, json_each(j, '$.seqTables') v
  UNION ALL SELECT 'なし', group_concat(v.value ->> '$.path', '、' ORDER BY v.key) FROM 計, json_each(j, '$.files') v WHERE v.value ->> '$.result' = 'なし'
  UNION ALL SELECT '違う', group_concat((v.value ->> '$.path') || ': ' || (v.value ->> '$.change'), '、' ORDER BY v.key) FROM 計, json_each(j, '$.files') v WHERE v.value ->> '$.result' = '違う';
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('**テスト用の DB に入れる行**', '- 入れる表: ' || COALESCE((SELECT t FROM 並び WHERE 名 = '表'), 'なし'), '- 行の数: ' || (j ->> '$.rowCount'), '- 使う環境: ' || (j ->> '$.env'),
  '- 追加するファイル: ' || COALESCE((SELECT t FROM 並び WHERE 名 = 'なし'), 'なし'), '- 書き換えるファイル: ' || COALESCE((SELECT t FROM 並び WHERE 名 = '違う'), 'なし'), '- 採番: ' || COALESCE((SELECT t || ' の採番が、入れた行の数だけ進む' FROM 並び WHERE 名 = '採番'), '進まない')) FROM 計;
-- ■ declare.sql
-- 後に: まとめ.sql/request-values.sql
-- 作業の開始の宣言(step 2-2)の文面を作る。一時フォルダを作る前に出すので、値を、依頼の記入の引用(引用がない欄は「ない」)から、確定した依頼(決まり/まとめ.sql/read-request.sql)と同じ取り出し方で決める
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/declare.sql target:=<引用> writeTo:=<引用> devUrl:=<引用> scope:=<引用> [normalWidth:=<引用>] [wideWidth:=<引用>] noReport:=<はい か いいえ か 決まらない>
-- 成果物の行は、対象を読むまで決まらない所を、最終出力の表の見分け方の書き方(山かっこ)のまま、作る点検の道の条件と一緒に書く
-- 終了: 0 は文面を出した。2 は引数の誤りか、SKILL.md を読めない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('target'), ('writeTo'), ('devUrl'), ('scope'), ('noReport');
CREATE VIEW 引用(k, q) AS SELECT 名前, 値 FROM 値 WHERE 名前 IN ('target', 'writeTo', 'devUrl', 'scope', 'normalWidth', 'wideWidth') AND 値 NOT IN ('', 'ない', 'なし');
CREATE VIEW 値取り(k, 道, URL, 幅, 範囲) AS SELECT k, COALESCE(NULLIF(道, ''), q), COALESCE(NULLIF(URL, ''), q), 幅, 範囲 FROM 取り出し JOIN 引用 USING (k);
CREATE VIEW 先(p) AS SELECT rtrim(道, '/') FROM 値取り WHERE k = 'writeTo';
CREATE VIEW 根(sk, cwd) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/.tools/', rtrim(解く('.'), '/') || '/';
CREATE VIEW 目的(t) AS SELECT 全部の語('(?:^|\n)- 目的: ([^\n]*)', 全文((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/SKILL.md')) ->> '$[0]';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', 'ユーザーに見せる文面を作れない(' || 理由 || ')。', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM (
  SELECT '宣言には target:=、writeTo:=、devUrl:=、scope:=、noReport:= が要る(引用がない欄は「ない」)' AS 理由 WHERE EXISTS (SELECT 1 FROM 要る入力 WHERE 名前 NOT IN (SELECT 名前 FROM 値)) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 'SKILL.md に「- 目的: 」の行がない' FROM 目的 WHERE t IS NULL);
CREATE TABLE 成果物(n INTEGER PRIMARY KEY, 名 TEXT, 所 TEXT, 道の条件 TEXT, 全部だけ INTEGER);
INSERT INTO 成果物(名, 所, 道の条件, 全部だけ) VALUES
  ('ツールのフォルダ', 'ツール', NULL, 0), ('表示する値の一覧', NULL, NULL, 0),
  ('点検用のデータ', '<書く先のパス>/<ふだんのデータのファイルの名前>.worst-case.<拡張子>', 'ブラウザ側', 0), ('切り替えの組み込み', '<書く先のパス>/worst-case-switch.js', 'ブラウザ側', 0),
  ('崩れのレポートの置き場', '<レポートの置き場>/', NULL, 1), ('崩れのレポート', '<レポートの置き場>/<部品の名前>.崩れのレポート.html', NULL, 1), ('崩れの指摘の一覧', '<レポートの置き場>/<部品の名前>.崩れの指摘の一覧.json', NULL, 1),
  ('アダプタの置き場', '<準備の一式のフォルダ>/screens/<部品の名前>/', 'DB', 1), ('アダプタ', '<準備の一式のフォルダ>/screens/<部品の名前>/adapter.ts', 'DB', 1), ('調べて合わせた記録', '<準備の一式のフォルダ>/screens/<部品の名前>/adapter-notes.json', 'DB', 1), ('合わせ方', '<準備の一式のフォルダ>/screens/<部品の名前>/adjust.json', 'DB', 1),
  ('点検の作業用のフォルダ', '<準備の一式のフォルダ>/work/', 'DB', 1), ('プロジェクトが持つ部品の記録', '<準備の一式のフォルダ>/info/準備情報.json', 'DB', 1), ('崩れの一覧', NULL, NULL, 1);
CREATE VIEW 範囲(v) AS SELECT CASE 値 WHEN 'はい' THEN '点検用のデータと切り替えだけ' WHEN 'いいえ' THEN 'すべての流れ' ELSE '依頼の文から決まらない' END FROM 値 WHERE 名前 = 'noReport';
CREATE VIEW 行(n, t) AS
  SELECT 1, '**次の内容で始めます**'
  UNION ALL SELECT 2, '- 目的: ' || iif(instr(t, '。'), substr(t, 1, instr(t, '。')), t) FROM 目的
  UNION ALL SELECT 3, '- 対象のパス: ' || COALESCE((SELECT 道 FROM 値取り WHERE k = 'target'), 'なし')
  UNION ALL SELECT 4, '- 書く先のパス: ' || COALESCE((SELECT 道 FROM 値取り WHERE k = 'writeTo'), '依頼の文にない(対象のファイルを読んだあとに決める)')
  UNION ALL SELECT 5, '- 作る範囲: ' || v FROM 範囲
  UNION ALL SELECT 6, '- 開発サーバーの URL: ' || COALESCE((SELECT URL FROM 値取り WHERE k = 'devUrl'), 'なし')
  UNION ALL SELECT 7, '- 点検する範囲: ' || COALESCE((SELECT 範囲 FROM 値取り WHERE k = 'scope'), 'スクリプトが決める')
  UNION ALL SELECT 8, '- ふだんの幅: ' || COALESCE((SELECT NULLIF(幅, 0) || 'px' FROM 値取り WHERE k = 'normalWidth'), 'なし')
  UNION ALL SELECT 9, '- 広い画面の幅: ' || COALESCE((SELECT NULLIF(幅, 0) || 'px' FROM 値取り WHERE k = 'wideWidth'), 'なし')
  UNION ALL SELECT 10, '- 対象のファイル: ' || COALESCE((SELECT 道 FROM 値取り WHERE k = 'target' AND ファイルか(道)), '対象のパスの中のファイル(対象のファイルを読んだあとに集める)')
  UNION ALL SELECT 11, '- E2E テストの準備の一式: 点検の道が「DB」のときだけ読む(対象のファイルを読んだあとに見分ける)'
  -- ツールのフォルダは、作業フォルダの中なら相対パス、外なら絶対パスで書く
  UNION ALL SELECT 20 + n, '- 成果物: ' || 名 || '(' || CASE WHEN 所 IS NULL THEN 'チャットに表示' WHEN 所 = 'ツール' THEN (SELECT iif(substr(sk, 1, length(cwd)) = cwd, substr(sk, length(cwd) + 1), sk) FROM 根)
      ELSE '`' || COALESCE(replace(所, '<書く先のパス>', (SELECT p FROM 先)), 所) || '`' || COALESCE('。点検の道が「' || 道の条件 || '」のときだけ', '') END || ')' FROM 成果物, 範囲 WHERE NOT (全部だけ AND v = '点検用のデータと切り替えだけ');
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_group_array(t ORDER BY n) FROM 行;
-- ■ facts-common.sql
-- AI が書いた記入の JSON の確かめの共通(使う決まりが「-- 後に:」で流す)。形(references/<種類>.schema.json)、根拠(file と line の行に quote があるか)、決まらない(答えが「決まらない」か)の順で確かめ、外れた回数を <一時フォルダ>/attempts/<種類> に数える
-- 使う決まりが作る物: ビュー 記入(種類, 道, 基準, tmp)(0 行か 1 行。基準は根拠の相対パスの基準で、空は今のフォルダ)と、ビュー 追加の外れ(順, 道, 理由)(形が合ったあとの、その記入だけの確かめ。順は並べられる字)
-- ここが作る物: 表 外れ(n, 道, 理由)、表 決まらない(n, 道)、ビュー 判定(結果 = 合格、外れ、進展なし、決まらない)、確かめの行(n, 行)、確かめられない(理由)、回数を書く(j)、回数の道(p)
-- 根拠の形: { file, line(1 から), quote(その行の字そのまま) }。file、line、text の組は、ファイルとその行があるかだけを確かめ、file は作業フォルダからの相対パスとする
CREATE TABLE 記入の中身 AS SELECT 種類, 基準, tmp, 読み解く(全文(道)) AS j, json(形の外れ((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/' || 種類 || '.schema.json', 道)) AS 形 FROM 記入;
-- 準備の記入の根拠が secrets/ の下か .env のファイルのときは、ファイルを開かずに、それだけを外れにする(記入の中身を空にして、あとの確かめを止める)
CREATE TABLE 秘密の根拠 AS SELECT id, iif(fullkey = '$', '$', ltrim(substr(fullkey, 2), '.')) AS 道, value ->> '$.file' AS f FROM (SELECT t.id, t.fullkey, t.value FROM 記入の中身, json_tree(j) t WHERE 種類 IN ('kit', 'kit-db') AND t.type = 'object') WHERE json_type(value, '$.file') = 'text' AND regexp('(^|/)secrets/|(^|/)\.env[^/]*$|\.env$', replace(value ->> '$.file', '\', '/'));
UPDATE 記入の中身 SET j = 'null', 形 = '{"code":9}' WHERE EXISTS (SELECT 1 FROM 秘密の根拠);
CREATE VIEW 確かめられない(理由) AS SELECT 形 ->> '$.lines[0]' FROM 記入の中身 WHERE 形 ->> '$.code' = 2 AND j IS NOT NULL;
CREATE TABLE 形の行 AS SELECT j.key AS i, substr(j.value, 1, instr(j.value, ': ') - 1) AS 所, substr(j.value, instr(j.value, ': ') + 2) AS 理由
  FROM 記入の中身, json_each(形, '$.lines') j WHERE 形 ->> '$.code' = 1 AND NOT regexp('must match "(then|else)" schema', j.value);
-- 形の外れの場所(/items/0/draw)を、記入の JSON の道(items[0].draw)にする
CREATE VIEW 形の道(i, 道) AS SELECT f.i, COALESCE((SELECT ltrim(group_concat(CASE WHEN p.value GLOB '[0-9]*' AND NOT p.value GLOB '*[^0-9]*' THEN '[' || p.value || ']' ELSE '.' || replace(replace(p.value, '~1', '/'), '~0', '~') END, '' ORDER BY p.key), '.') FROM json_each(分ける(f.所, '/')) p WHERE p.key > 0 AND p.value <> ''), '$') FROM 形の行 f;
-- 共有の確かめの文を、この記入の文(欄「X」がない、など)にする。request と texts は、共有の文のまま使う。2 つ以上の型を持てる欄は、形のファイルが型を分けて書くので、持てる型を並べる
CREATE TABLE 持てる型(種類, 欄, 型);
INSERT INTO 持てる型 VALUES ('items', '\.(heading|limit)$', 'object か string'), ('items', '\.normalValue\.value$', 'string か number か boolean'), ('kit-db', '^(parent|login|filterColumn)$', 'string か object'),
  ('kit-db', '^login\.(value|lookup\.where\..+)$', 'string か number'), ('kit-db', '\.unique$', 'array か string'), ('kit-db', '\.maxLength$', 'integer か string');
CREATE VIEW 形の外れの文(i, 道, 理由) AS SELECT i, 道, CASE
  WHEN (SELECT 種類 FROM 記入の中身) IN ('request', 'texts') THEN CASE WHEN s LIKE 'must be >= %' THEN substr(s, 12) || ' 以上でない' || substr(理由, length(s) + 1) ELSE 理由 END
  WHEN s = '必須の欄がない' THEN '欄「' || k || '」がない'
  WHEN s = '形にない欄がある' THEN '決まっていない欄「' || k || '」がある'
  WHEN s LIKE '値の型が %' THEN '型が違う(期待: ' || COALESCE((SELECT 型 FROM 持てる型 t, 記入の中身 n WHERE t.種類 = n.種類 AND regexp(t.欄, 道)), substr(s, 6, length(s) - 9)) || ')'
  WHEN s LIKE '値が [%' THEN '選択肢(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(substr(s, 4, length(s) - 11))) || ')のどれでもない'
  WHEN s LIKE '値が "%' THEN '値は「' || (substr(s, 4, length(s) - 7) ->> '$') || '」だけ'
  WHEN s LIKE '文字列が %' THEN CAST(substr(s, 6) AS INTEGER) || ' 文字以上でない'
  WHEN s LIKE '配列の要素が %' THEN CAST(substr(s, 8) AS INTEGER) || ' 件以上でない'
  WHEN s LIKE '値が正規表現 %' THEN '決まった形(' || substr(s, 8, length(s) - 13) || ')でない'
  WHEN s = '値が空' THEN '決まった形(\S)でない'
  WHEN s LIKE 'must be >= %' THEN substr(s, 12) || ' 以上でない'
  WHEN s = 'must NOT be valid' THEN '使えない値'
  WHEN s LIKE 'must NOT have fewer than % properties' THEN '欄を ' || CAST(substr(s, 26) AS INTEGER) || ' 個以上持たない'
  WHEN s = 'boolean schema is false' THEN 'この欄は、ほかの欄と一緒に書けない'
  WHEN s = 'property name must be valid' THEN '欄の名前「' || ((SELECT json_group_array(e.key ORDER BY e.id) FROM 記入の中身, json_each(j, '$.' || 道) e WHERE regexp('[\s''"\\]|^$', e.key)) ->> ('$[' || (SELECT count(*) FROM 形の行 b WHERE b.i < a.i AND b.所 = a.所 AND b.理由 = a.理由) || ']')) || '」が決まった形でない'
  ELSE s END FROM (SELECT f.i, f.所, f.理由, d.道, substr(f.理由, 1, instr(f.理由, '。直し方') - 1) AS s, replace(replace(分ける(f.所, '/') ->> '$[#-1]', '~1', '/'), '~0', '~') AS k FROM 形の行 f JOIN 形の道 d USING (i)) a;
CREATE TABLE 木 AS SELECT t.id, CASE WHEN t.fullkey = '$' THEN '$' ELSE substr(t.fullkey, iif(substr(t.fullkey, 2, 1) = '.', 3, 2)) END AS 道, t.type, t.atom, iif(t.type = 'object', t.value, NULL) AS o FROM 記入の中身, json_tree(j) t WHERE 形 ->> '$.code' = 0;
CREATE TABLE 根拠 AS SELECT id, 道, o ->> '$.file' AS f, o ->> '$.line' AS n, CASE WHEN json_type(o, '$.quote') = 'text' THEN o ->> '$.quote' END AS q, つなぐ(基準, o ->> '$.file') AS p
  FROM 木, 記入の中身 WHERE type = 'object' AND json_type(o, '$.file') = 'text' AND json_type(o, '$.line') = 'integer' AND o ->> '$.line' >= 1 AND (json_type(o, '$.quote') = 'text' OR json_type(o, '$.text') = 'text');
CREATE VIEW 根拠の外れ(id, 道, 理由) AS SELECT id, 道, 理由 FROM (SELECT id, 道, CASE
  WHEN q IS NULL AND regexp('^(/|[A-Za-z]:)|(^|[\\/])\.\.([\\/]|$)', f) THEN 'file「' || f || '」が、作業フォルダからの相対パスでない(絶対パスと「..」は使えない)'
  WHEN 行の数(p) IS NULL THEN 'ファイル ' || f || ' を読めない'
  WHEN n > 行の数(p) THEN f || ' は ' || CAST(行の数(p) AS INTEGER) || ' 行までで、' || n || ' 行目がない'
  WHEN regexp('[\r\n]', q) THEN '引用が 2 行以上にまたがる(1 行の中の文字だけを書く)'
  WHEN instr(行の文(p, n), q) = 0 THEN f || ' の ' || n || ' 行目に引用「' || q || '」がない' END AS 理由 FROM 根拠) WHERE 理由 IS NOT NULL;
CREATE TABLE 外れ(n INTEGER PRIMARY KEY, 道 TEXT, 理由 TEXT);
INSERT INTO 外れ(道, 理由) SELECT 道, '根拠のファイル ' || f || ' が secrets/ の下か .env のファイル(秘密のファイルは開かず、根拠にしない)' FROM 秘密の根拠 ORDER BY id;
INSERT INTO 外れ(道, 理由) SELECT '$', 'JSON として読めない' || iif(種類 = 'texts', '', '(' || substr(行, instr(行, 'を読めない(') + 6, instr(行, ')。直し方: パスと') - instr(行, 'を読めない(') - 6) || ')') FROM (SELECT 種類, 形 ->> '$.lines[0]' AS 行 FROM 記入の中身 WHERE j IS NULL);
INSERT INTO 外れ(道, 理由) SELECT 道, 理由 FROM (SELECT * FROM 形の外れの文 UNION ALL SELECT i + 0.5, 道, '型が違う(期待: object)' FROM 形の外れの文 WHERE 理由 IN ('型が違う(期待: object か string)', '型が違う(期待: string か object)')) GROUP BY 道, 理由 ORDER BY min(i);
INSERT INTO 外れ(道, 理由) SELECT 道, 理由 FROM 根拠の外れ ORDER BY id;
INSERT INTO 外れ(道, 理由) SELECT 道, 理由 FROM 追加の外れ WHERE (SELECT 形 ->> '$.code' FROM 記入の中身) = 0 ORDER BY 順;
CREATE TABLE 決まらない(n INTEGER PRIMARY KEY, 道 TEXT);
INSERT INTO 決まらない(道) SELECT 道 FROM 木 WHERE type = 'text' AND atom = '決まらない' AND NOT EXISTS (SELECT 1 FROM 外れ) ORDER BY id;
-- 外れた回数。3 回目(2 回直しても外れた)は「進展なし」にする。合格したら、使う決まりが 回数の道 を消す
CREATE VIEW 回数の道(p) AS SELECT rtrim(tmp, '/') || '/attempts/' || 種類 FROM 記入の中身;
CREATE VIEW 回数(n) AS SELECT CAST(COALESCE(全文(p), '0') AS INTEGER) + 1 FROM 回数の道;
CREATE VIEW 判定(結果) AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 外れ) THEN iif(n >= 3, '進展なし', '外れ') WHEN EXISTS (SELECT 1 FROM 決まらない) THEN '決まらない' ELSE '合格' END FROM 回数;
CREATE VIEW 確かめの行(n, 行) AS SELECT n, '外れ: ' || 道 || ': ' || 理由 FROM 外れ UNION ALL SELECT n, '決まらない: ' || 道 FROM 決まらない
  UNION ALL SELECT 1000000, '進展なし: ' || 種類 || ' を 2 回直しても外れた' FROM 記入の中身, 判定 WHERE 結果 = '進展なし';
CREATE VIEW 回数を書く(j) AS SELECT json_object('先', p, '中身', n || char(10)) FROM 回数の道, 回数, 判定 WHERE 結果 IN ('外れ', '進展なし');
-- ■ final-output-values.sql
-- 最終出力の表の見分け方の山かっこの名前ごとの値を、点検の道と確定した入力の値から決め、「<名前>=<値>」の 8 行を出す。その点検の道で作らない値は「なし」
-- 使い方 1(step 8-10): node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/final-output-values.sql 入力=<一時フォルダ>/confirmed-input.json tools:=<ツールのフォルダ>
-- 使い方 2(recheck.js): … tools:=<ツールのフォルダ> route:=<点検の道> [writeTo:= dataFile:= project:= reportDir:= component:= kitDir:= round:=]
-- 終了: 0 は出した。2 は中止か呼び出しの誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 入 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '入力';
CREATE VIEW 欄(名, 鍵) AS VALUES ('route', '点検の道'), ('writeTo', '書く先のパス'), ('dataFile', 'ふだんのデータのファイルのパス'), ('project', 'プロジェクトの有無'), ('reportDir', 'レポートの置き場'), ('component', '部品の名前'), ('kitDir', '準備の一式のフォルダ');
-- 引数の値を先に使い、ないものは confirmed-input.json の欄、どちらにもなければ「なし」
CREATE VIEW 値の(名, v) AS SELECT 名, COALESCE((SELECT 値 FROM 値 WHERE 値.名前 = 欄.名),
    (SELECT CASE json_type(j, '$."' || 鍵 || '"') WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE CAST(json_extract(j, '$."' || 鍵 || '"') AS TEXT) END FROM 入), 'なし') FROM 欄;
CREATE VIEW a AS SELECT
  (SELECT 値 FROM 値 WHERE 名前 = 'tools') AS tools,
  (SELECT v FROM 値の WHERE 名 = 'route') AS route, (SELECT v FROM 値の WHERE 名 = 'writeTo') AS writeTo, (SELECT v FROM 値の WHERE 名 = 'dataFile') AS dataFile,
  (SELECT v FROM 値の WHERE 名 = 'project') AS project, (SELECT v FROM 値の WHERE 名 = 'reportDir') AS reportDir, (SELECT v FROM 値の WHERE 名 = 'component') AS component,
  (SELECT v FROM 値の WHERE 名 = 'kitDir') AS kitDir, COALESCE(NULLIF((SELECT 値 FROM 値 WHERE 名前 = 'round'), ''), 'なし') AS round;
CREATE VIEW f AS SELECT a.*, 名前(dataFile) AS base FROM a;
CREATE VIEW g AS SELECT f.*, (SELECT j.value FROM json_each(分ける(base, '\.')) j ORDER BY CAST(j.key AS INTEGER) DESC LIMIT 1) AS ext,
  route = 'ブラウザ側' AND project <> 'プロジェクトがない' AS 取る FROM f;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '値', '最終出力の見分け方の値を決められない(' || 内 || ')。', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM (
    SELECT 順, 内 FROM (
      SELECT 1 AS 順, '使い方: 入力=<confirmed-input.json> か route:=<点検の道> と、tools:=<ツールのフォルダのパス> の形でない' AS 内 FROM a
        WHERE tools IS NULL OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR (NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 IN ('入力のパス', 'route')))
      UNION ALL SELECT 2, (SELECT 値 FROM 値 WHERE 名前 = '入力のパス') || ' を読めない(' || 値 || ')' FROM 値 WHERE 名前 = '入力の誤り'
      UNION ALL SELECT 3, '点検の道が ブラウザ側、API、DB のどれでもない: ' || route FROM a WHERE route NOT IN ('ブラウザ側', 'API', 'DB')
      UNION ALL SELECT 4, 'ツールのフォルダのパスが /.tools で終わらない: ' || tools FROM a WHERE NOT regexp('^.+/\.tools/?$', tools)
      UNION ALL SELECT 5, 'ふだんのデータのファイルから名前と拡張子を取れない: ' || dataFile FROM g WHERE 取る AND (dataFile IN ('なし', '') OR NOT regexp('^.+\.[^.]*$', base))
    ) ORDER BY 順 LIMIT 1);
CREATE VIEW 行(k, 文) AS
  SELECT 1, 'SKILL.md があるフォルダの実体=' || substr(tools, 1, length(tools) - iif(substr(tools, -1) = '/', 8, 7)) FROM g
  UNION ALL SELECT 2, '書く先のパス=' || iif(route = 'ブラウザ側', writeTo, 'なし') FROM g
  UNION ALL SELECT 3, 'ふだんのデータのファイルの名前=' || CASE WHEN route <> 'ブラウザ側' THEN 'なし' WHEN NOT 取る THEN component ELSE substr(base, 1, length(base) - length(ext) - 1) END FROM g
  UNION ALL SELECT 4, '拡張子=' || CASE WHEN route <> 'ブラウザ側' THEN 'なし' WHEN NOT 取る THEN 'js' ELSE ext END FROM g
  UNION ALL SELECT 5, 'レポートの置き場=' || reportDir FROM g
  UNION ALL SELECT 6, '部品の名前=' || component FROM g
  UNION ALL SELECT 7, '準備の一式のフォルダ=' || iif(route = 'DB', kitDir, 'なし') FROM g
  UNION ALL SELECT 8, '回=' || round FROM g;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', (SELECT json_group_array(文 ORDER BY k) FROM 行);
-- ■ make-adjust-prompt.sql
-- 調べて合わせるサブエージェントに渡す委任の指示文を、references/調べて合わせる.md の章のコードブロックの空欄に値を書き込んで作り、表示する。
-- 入力: tmp:=<一時フォルダ> skill:=<SKILL.md があるフォルダ> scan=<tmp>/target-scan.json target=<tmp>/target.json run=<tmp>/db-run.json 失敗=<tmp>/failure.json 記録=<tmp>/adjust-rounds.json
--       測る前の step からは called:=<呼んだ step> stopped:=<止まった理由>、測る step からは failure:=<失敗の 1 行目>。ユーザーが続け方を決めたときだけ user-way:=<続け方>
-- 書くもの: <一時フォルダ>/adjust-rounds.json(使った pendingTell を消す)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT
  (SELECT 値 FROM 値 WHERE 名前='tmp') AS tmp, (SELECT 値 FROM 値 WHERE 名前='skill') AS skill,
  (SELECT 値 FROM 値 WHERE 名前='called') AS called0, (SELECT 値 FROM 値 WHERE 名前='stopped') AS stopped,
  (SELECT 値 FROM 値 WHERE 名前='failure') AS failure, (SELECT 値 FROM 値 WHERE 名前='user-way') AS userway;
-- 「step 」を付けて渡されても、番号だけで比べる
CREATE VIEW 呼び AS SELECT CASE WHEN COALESCE(called0, '')='' THEN NULL WHEN called0 GLOB 'step*' THEN json_extract(分ける(called0, '^step\s*'), '$[1]') ELSE called0 END AS called FROM 引数;
CREATE VIEW 道 AS SELECT replace(解く(tmp), char(92), '/') AS T, replace(解く(skill), char(92), '/') AS S, replace(解く('.'), char(92), '/') AS W, tmp, 解く(tmp) AS 一時 FROM 引数;
CREATE VIEW 中身 AS SELECT
  (SELECT 中身 FROM ファイル WHERE 名前='scan') AS scan, (SELECT 中身 FROM ファイル WHERE 名前='target') AS target,
  (SELECT 中身 FROM ファイル WHERE 名前='run') AS run, (SELECT 中身 FROM ファイル WHERE 名前='失敗') AS fail,
  (SELECT 中身 FROM ファイル WHERE 名前='記録') AS 記録;
CREATE VIEW 状態 AS SELECT COALESCE(記録, '{"rounds":[],"notesMissed":false,"pendingTell":null}') AS st FROM 中身;
CREATE VIEW 段 AS SELECT (SELECT called FROM 呼び) IS '3-2' AS 読む段;
CREATE VIEW 一式 AS SELECT
  CASE WHEN 読む段 THEN CASE WHEN COALESCE(json_extract(scan, '$.kit.items.dir'), '')<>'' THEN replace(解く(json_extract(scan, '$.kit.items.dir')), char(92), '/') ELSE 'なし' END
       ELSE CASE WHEN COALESCE(json_extract(target, '$.kitDir'), '')<>'' THEN replace(解く(json_extract(target, '$.kitDir')), char(92), '/') ELSE 'なし' END END AS kitDir,
  CASE WHEN 読む段 THEN json_extract(scan, '$.kit.items.layout') ELSE json_extract(target, '$.kitLayout') END AS layout
  FROM 段, 中身;
CREATE VIEW 指示の文書 AS SELECT 全文(つなぐ(S, 'references/調べて合わせる.md')) AS md FROM 道;
CREATE VIEW 文書の行 AS SELECT CAST(j.key AS INTEGER) AS i, j.value AS v FROM 指示の文書, json_each(分ける(md, '\n')) j;
CREATE VIEW 章 AS SELECT t.title, h.i AS h, (SELECT MIN(i) FROM 文書の行 o WHERE o.i>h.i AND o.v='```text') AS 開き
  FROM (SELECT '委任の指示文' AS title UNION ALL SELECT '測る前の委任の指示文' UNION ALL SELECT '古い方法') t
  LEFT JOIN 文書の行 h ON h.i=(SELECT MIN(i) FROM 文書の行 m WHERE m.v='## ' || t.title);
CREATE VIEW 塊 AS SELECT title, h, 開き, (SELECT MIN(i) FROM 文書の行 c WHERE c.i>開き AND c.v='```') AS 閉じ FROM 章;
CREATE VIEW 使う章 AS SELECT CASE WHEN (SELECT called FROM 呼び) IS NULL THEN '委任の指示文' ELSE '測る前の委任の指示文' END AS title;
CREATE VIEW 古い文 AS SELECT (SELECT group_concat(d.v, char(10) ORDER BY d.i) FROM 文書の行 d WHERE d.i>b.開き AND d.i<b.閉じ) AS 文 FROM 塊 b WHERE title='古い方法';
-- 親の AI から伝えること。ユーザーが決めた続け方、記録の外れ(pendingTell)、親の確かめで外れたことの順に選ぶ
CREATE VIEW 伝える元 AS SELECT CASE
  WHEN userway IS NOT NULL THEN 'ユーザーが決めた続け方: ' || userway
  WHEN COALESCE(json_extract(st, '$.pendingTell'), '') NOT IN ('', 0) THEN json_extract(st, '$.pendingTell')
  WHEN (SELECT json_extract(r.value, '$.result') FROM json_each(st, '$.rounds') r WHERE json_extract(r.value, '$.called')=(SELECT called FROM 呼び) ORDER BY CAST(r.key AS INTEGER) DESC LIMIT 1)='合格'
    THEN '親の確かめで外れた: ' || stopped
  ELSE 'なし' END AS tell FROM 引数, 状態;
CREATE VIEW 伝える AS SELECT CASE WHEN layout='前の形' THEN CASE WHEN tell='なし' THEN (SELECT 文 FROM 古い文) ELSE tell || ' ' || (SELECT 文 FROM 古い文) END ELSE tell END AS tell FROM 伝える元, 一式;
CREATE VIEW コマンド AS SELECT
  '作業フォルダで node "' || S || '/scripts/make-db-tests.js" --tmp "' || T || '" --kit "' || kitDir || '"' AS build,
  json_extract(run, '$.cwd') || ' で ' || json_extract(run, '$.normalRow') AS normal,
  '作業フォルダで node "' || S || '/scripts/make-db-tests.js" --plan-only --tmp "' || T || '" --kit "' || kitDir || '"' AS plan,
  '作業フォルダで node "' || S || '/scripts/read-target.js" --decide --tmp "' || T || '"' AS 読む
  FROM 道, 一式, 中身;
CREATE VIEW 確かめるコマンド AS SELECT CASE (SELECT called FROM 呼び)
  WHEN '3-2' THEN 読む WHEN '4-2' THEN build WHEN '4-4' THEN build || '、' || normal WHEN '4-9' THEN build || '、' || normal || '、' || plan END AS 文 FROM コマンド;
CREATE VIEW 値の組 AS
  SELECT '一時フォルダのパス' AS 名, T AS 値 FROM 道
  UNION ALL SELECT '準備の一式のフォルダのパス', kitDir FROM 一式
  UNION ALL SELECT '親の AI から伝えること', tell FROM 伝える
  UNION ALL SELECT 'adapter-notes.json の有無', CASE WHEN 在るか(つなぐ(一時, 'adapter-notes.json')) THEN 'ある' ELSE 'ない' END FROM 道
  UNION ALL SELECT v.名, v.値 FROM (
    SELECT '作業フォルダのパス' AS 名, (SELECT W FROM 道) AS 値 UNION ALL SELECT '呼んだ step', (SELECT called FROM 呼び)
    UNION ALL SELECT '止まった理由', (SELECT stopped FROM 引数) UNION ALL SELECT '確かめるコマンド', (SELECT 文 FROM 確かめるコマンド)) v
    WHERE (SELECT called FROM 呼び) IS NOT NULL
  UNION ALL SELECT v.名, v.値 FROM (
    SELECT 'コマンドを実行するフォルダ' AS 名, COALESCE((SELECT json_extract(run, '$.cwd') FROM 中身), 'undefined') AS 値
    UNION ALL SELECT '測るテストのコマンド', COALESCE((SELECT json_extract(run, '$.measure') FROM 中身), 'undefined')
    UNION ALL SELECT '調べるテストのコマンド', COALESCE((SELECT json_extract(run, '$.probe') FROM 中身), 'undefined')
    UNION ALL SELECT '雛形と同じかを確かめるコマンド', (SELECT 'node "' || S || '/scripts/make-db-tests.js" --verify --tmp "' || T || '" --kit "' || kitDir || '"' FROM 道, 一式)
    UNION ALL SELECT '合わせたあとの結果を確かめるコマンド', (SELECT 'node "' || S || '/../共通/scripts/shared/書き出す.mjs" 決まり/まとめ.sql/adjust-check-result.sql tmp:="' || T || '"' FROM 道)
    UNION ALL SELECT '測るテストの失敗の 1 行目', (SELECT failure FROM 引数)
    UNION ALL SELECT 'failure.json の有無', (SELECT CASE WHEN 在るか(つなぐ(一時, 'failure.json')) THEN 'ある(失敗の種類 ' || COALESCE((SELECT json_extract(fail, '$.tag') FROM 中身), 'undefined') || ')' ELSE 'ない' END FROM 道)
    UNION ALL SELECT 'probe.json の有無', (SELECT CASE WHEN 在るか(つなぐ(一時, 'probe.json')) THEN 'ある' ELSE 'ない' END FROM 道)
    UNION ALL SELECT 'adjust.json の有無', (SELECT CASE WHEN 在るか(つなぐ(一時, 'adjust.json')) THEN 'ある' ELSE 'ない' END FROM 道)) v
    WHERE (SELECT called FROM 呼び) IS NULL;
-- 空欄は「状況:」の行から次の空行までの山かっこの名前。1 行を 1 回で分けて組み立て、値の中の山かっこは置き換えない
CREATE VIEW 本文の行 AS SELECT d.i - b.開き - 1 AS n, d.v FROM 塊 b JOIN 文書の行 d ON d.i>b.開き AND d.i<b.閉じ WHERE b.title=(SELECT title FROM 使う章);
CREATE VIEW 状況 AS SELECT MIN(n) AS s FROM 本文の行 WHERE v='状況:';
CREATE VIEW 状況の終わり AS SELECT COALESCE((SELECT MIN(n) FROM 本文の行, 状況 WHERE n>s AND 刈る(v)=''), 1000000) AS e;
CREATE VIEW 埋めた行 AS SELECT n, CASE WHEN n>(SELECT s FROM 状況) AND n<(SELECT e FROM 状況の終わり)
  THEN (SELECT group_concat(CASE WHEN p.key%2=0 THEN p.value WHEN EXISTS(SELECT 1 FROM 値の組 w WHERE w.名=p.value) THEN (SELECT w.値 FROM 値の組 w WHERE w.名=p.value) ELSE '<' || p.value || '>' END, '' ORDER BY p.key) FROM json_each(分ける(v, '<([^<>\n]+)>')) p)
  ELSE v END AS v FROM 本文の行;
CREATE VIEW 中止 AS
  SELECT 1 AS 順, 'make-adjust-prompt の呼び出しの形が違う(' || 名前 || ')' AS 理由, 'SKILL.md の step のコマンドの形で実行し直す。' AS 次 FROM 値 WHERE (名前 = '余り' OR 名前 NOT GLOB '*[^-A-Za-z0-9_]*') AND 名前 NOT IN ('tmp','skill','called','stopped','failure','user-way','scanのパス','targetのパス','runのパス','失敗のパス','記録のパス','scanの誤り','targetの誤り','runの誤り','失敗の誤り','記録の誤り')
  UNION ALL SELECT 2, 'make-adjust-prompt に tmp がない', 'SKILL.md の step のコマンドの形で実行し直す。' FROM 引数 WHERE COALESCE(tmp, '')='' OR COALESCE(skill, '')=''
  UNION ALL SELECT 3, 'called には stopped が要る', 'SKILL.md の step のコマンドの形で実行し直す。' FROM 引数, 呼び WHERE called IS NOT NULL AND stopped IS NULL
  UNION ALL SELECT 4, '測る step から呼ぶときは failure が要る', 'SKILL.md の step のコマンドの形で実行し直す。' FROM 引数, 呼び WHERE called IS NULL AND failure IS NULL
  UNION ALL SELECT 5, '調べて合わせる委任の指示文を作れない(references/調べて合わせる.md を読めない)', '標準エラーの理由を確かめてから、もう一度実行する。' FROM 指示の文書 WHERE md IS NULL
  -- 読むファイルが読めないときは、そのファイルの名前と読み取りの失敗を理由にする
  UNION ALL SELECT 6, f.file || ' を読めない(' || COALESCE((SELECT 値 FROM 値 WHERE 名前=f.名 || 'の誤り'), '引数がない') || ')', 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。'
    FROM (SELECT '記録' AS 名, 'adjust-rounds.json' AS file, (SELECT 在るか(つなぐ(一時, 'adjust-rounds.json')) FROM 道) AS 要る
      UNION ALL SELECT 'scan', 'target-scan.json', (SELECT 読む段 FROM 段)
      UNION ALL SELECT 'target', 'target.json', NOT (SELECT 読む段 FROM 段)
      UNION ALL SELECT 'run', 'db-run.json', COALESCE((SELECT called FROM 呼び), 'm') IN ('m', '4-4', '4-9')
      UNION ALL SELECT '失敗', 'failure.json', (SELECT called FROM 呼び) IS NULL AND (SELECT 在るか(つなぐ(一時, 'failure.json')) FROM 道)) f
    WHERE f.要る AND NOT EXISTS(SELECT 1 FROM ファイル x WHERE x.名前=f.名)
  UNION ALL SELECT 7, '測る前に呼んだ step が 3-2、4-2、4-4、4-9 のどれでもない(' || called || ')', '標準エラーの理由を確かめてから、もう一度実行する。' FROM 呼び WHERE called IS NOT NULL AND called NOT IN ('3-2', '4-2', '4-4', '4-9')
  UNION ALL SELECT 8, 'references/調べて合わせる.md に「' || b.title || '」の章がない', 'スキルを入れ直してから、もう一度実行する。' FROM 塊 b, 一式 WHERE b.h IS NULL AND (b.title=(SELECT title FROM 使う章) OR (b.title='古い方法' AND layout='前の形'))
  UNION ALL SELECT 9, 'references/調べて合わせる.md の「' || b.title || '」の章にコードブロックがない', 'スキルを入れ直してから、もう一度実行する。' FROM 塊 b, 一式 WHERE b.h IS NOT NULL AND (b.開き IS NULL OR b.閉じ IS NULL) AND (b.title=(SELECT title FROM 使う章) OR (b.title='古い方法' AND layout='前の形'));
CREATE VIEW 問題 AS SELECT '引数' AS 場所, 理由, 次 AS 直し方, 2 AS 終了 FROM 中止 ORDER BY 順;
CREATE VIEW 出す物 AS
  SELECT '書く' AS 名前, json_array(json_object('先', つなぐ(tmp, 'adjust-rounds.json'), 'json', json(json_set(st, '$.pendingTell', json('null'))))) AS 中身 FROM 道, 状態
  UNION ALL SELECT '表示', json_array(group_concat(v, char(10) ORDER BY n)) FROM 埋めた行
  UNION ALL SELECT '書けない', json_object('理由', '調べて合わせる委任の指示文を作れない({先} を書けない)', '次', '標準エラーの理由を確かめてから、もう一度実行する。');
-- ■ read-request.sql
-- 後に: まとめ.sql/request-values.sql
-- 後に: まとめ.sql/facts-common.sql
-- 依頼の文の写し request.txt と、AI が項目ごとに依頼の文の引用を書いた request.json から、引用が依頼の文にあるかを確かめ、引用から値を取り出して confirmed-request.json を書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/read-request.sql tmp:=<一時フォルダ>
-- 書く: <一時フォルダ>/confirmed-request.json(書かれていない項目は「ない」。range は「点検用のデータと切り替えだけ」か「すべての流れ」。finish は、依頼の文が語「修正まで」を持つときだけ「修正まで」)と、空のフォルダ write/(後の step が、書く前に比べる中身を置く)
-- 終了: 0 は合格、1 は外れ(「外れ:」の行)、6 は止まる(2 回直しても外れた「止まる:」か、「決まらない:」)、2 は引数の誤りか、request.txt を読めない
-- 消してよい: {"フォルダ": "{tmp}/attempts", "名前": "request"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 一時(d) AS SELECT rtrim(値, '/') FROM 値 WHERE 名前 = 'tmp' AND 値 <> '' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE VIEW 記入(種類, 道, 基準, tmp) AS SELECT 'request', d || '/request.json', '', d FROM 一時;
CREATE VIEW 依頼(t) AS SELECT 全文(d || '/request.txt') FROM 一時;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '依頼を読み取れない(引数が tmp:=<一時フォルダ> の形でない)', 'step の引数の形を確かめてから、もう一度実行する。', 2 WHERE NOT EXISTS (SELECT 1 FROM 一時)
  UNION ALL SELECT 'request.txt', '依頼を読み取れない(request.txt を読めない(' || d || '/request.txt))', '一時フォルダに request.txt があり、読めるかを確かめてから、もう一度実行する。', 2 FROM 依頼, 一時 WHERE t IS NULL
  UNION ALL SELECT 'request.json', '依頼を読み取れない(' || 理由 || ')', '理由が挙げたことを確かめてから、もう一度実行する。', 2 FROM 確かめられない WHERE (SELECT j FROM 記入の中身) IS NOT NULL;
CREATE TABLE 欄(n INTEGER PRIMARY KEY, k TEXT, ない理由 TEXT);
INSERT INTO 欄(k, ない理由) VALUES ('target', 'パスの形(「/」か拡張子を持つ語)の語がない'), ('writeTo', 'パスの形(「/」か拡張子を持つ語)の語がない'), ('devUrl', 'http か https の URL がない'), ('scope', '範囲の文字がない'), ('normalWidth', '「<数>px」の形の数がない'), ('wideWidth', '「<数>px」の形の数がない');
CREATE VIEW 引用(k, q) AS SELECT k, j ->> ('$.' || k || '.quote') FROM 欄, 記入の中身 WHERE 形 ->> '$.code' = 0 AND json_type(j, '$.' || k) = 'object';
CREATE VIEW 値取り(k, v) AS SELECT k, CASE k WHEN 'devUrl' THEN URL WHEN 'scope' THEN 範囲 WHEN 'normalWidth' THEN 幅 WHEN 'wideWidth' THEN 幅 ELSE 道 END FROM 取り出し;
CREATE VIEW 追加の外れ(順, 道, 理由) AS
  SELECT n, iif(k = 'writeTo' AND 理由 LIKE 'フォルダのパスでない%', k, k || '.quote'), 理由 FROM (SELECT n, k, CASE
    WHEN instr(t, q) = 0 THEN '引用「' || q || '」が依頼の文(request.txt)にない'
    WHEN COALESCE(v, '') = '' THEN '引用から値を取り出せない(' || ない理由 || ')'
    WHEN k IN ('normalWidth', 'wideWidth') AND v < 320 THEN '幅 ' || v || ' は 320 以上の整数でない'
    WHEN k = 'writeTo' AND regexp('[^.]\.[A-Za-z0-9]{1,5}$', 名前(rtrim(v, '/'))) THEN 'フォルダのパスでない(' || v || ')。書く先は、フォルダのパスを書く' END AS 理由
    FROM 欄 JOIN 引用 USING (k) JOIN 値取り USING (k), 依頼) WHERE 理由 IS NOT NULL
  UNION ALL SELECT 9, 'noReport.quote', '引用「' || q || '」が依頼の文(request.txt)にない' FROM (SELECT j ->> '$.noReport.quote' AS q FROM 記入の中身 WHERE j ->> '$.noReport.answer' = 'はい'), 依頼 WHERE instr(t, q) = 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT 'フォルダ', json_array(d || '/write') FROM 一時
  UNION ALL SELECT '書く', json_array(json(j)) FROM 回数を書く
  UNION ALL SELECT '書く', json_array(json_object('先', d || '/confirmed-request.json', 'json', json(json_patch((SELECT json_group_object(k, COALESCE(v, 'ない') ORDER BY n) FROM 欄 LEFT JOIN 値取り USING (k)),
    json_object('range', iif(j ->> '$.noReport.answer' = 'はい', '点検用のデータと切り替えだけ', 'すべての流れ'), 'finish', iif(instr(t, '修正まで'), '修正まで', '報告まで')))))) FROM 一時, 記入の中身, 依頼, 判定 WHERE 結果 = '合格'
  UNION ALL SELECT '書けない', json_object('理由', '依頼を読み取れない({先} を書けない)', '次', 'OS の一時フォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '消す', json_array(p) FROM 回数の道, 判定 WHERE 結果 = '合格'
  UNION ALL SELECT '表示', iif(結果 = '合格', json_array('書いた: ' || d || '/confirmed-request.json'), (SELECT json_group_array(iif(n = 1000000, '止まる' || substr(行, 5), 行) ORDER BY n) FROM 確かめの行)) FROM 判定, 一時
  UNION ALL SELECT '終了', iif(結果 = '外れ', 1, 6) FROM 判定 WHERE 結果 <> '合格';
-- ■ read-route.sql
-- 一時フォルダの confirmed-input.json の点検の道(ブラウザ側、DB、API のどれか)を 1 行で出し、step が点検の道で行き先を分けられるようにする
-- 2 つ以上の step が使う理由: 引数の違い
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/read-route.sql 入力=<一時フォルダ>/confirmed-input.json
-- 終了: 0 は出した。2 は読めないか、点検の道が 3 つのどれでもないか、呼び出しの誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 入 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '入力';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '入力', '点検の道を読めない(' || 内 || ')。', '一時フォルダが消されていないかを確かめてから、もう一度実行する。', 2 FROM (
    SELECT (SELECT 値 FROM 値 WHERE 名前 = '入力のパス') || ' を読めない(' || e.値 || ')' AS 内 FROM 値 e WHERE e.名前 = '入力の誤り'
    UNION ALL SELECT 'confirmed-input.json の点検の道が「ブラウザ側」「DB」「API」のどれでもない(' || CASE WHEN json_type(v, '$."点検の道"') IS NULL THEN 'undefined' ELSE json_quote(v ->> '点検の道') END || ')' FROM 入 WHERE ifnull(v ->> '点検の道', '') NOT IN ('ブラウザ側', 'DB', 'API')
    UNION ALL SELECT '呼び出しの形が違う' WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '入力のパス'));
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', (SELECT json_array(v ->> '点検の道') FROM 入);
-- ■ render-report.sql
-- 崩れのレポート(1 ファイルの HTML)に入れる値を作る。入力の JSON は report.json。画面の定義は assets/崩れのレポート.json
-- 使い方: node ../共通/scripts/shared/HTMLを作る.mjs <定義> <report.json> <書く HTML> photos=<photos.json> [list=<崩れの指摘の一覧> place:=<貼る文に書く一覧の場所>] --yes
-- 画面写真のパスは、カレントのフォルダからの道。base:=<フォルダ> を渡すと、そのフォルダからの道。project:=<フォルダ> は、直さないと決めた崩れの一覧を読むプロジェクト(既定はカレントのフォルダ)
-- 終了: 0 は書いた(「書いた: …」の 1 行)。2 は入力を読めないか形が違うか書けない(標準エラーに「失敗: …」)
CREATE VIEW D(j) AS SELECT j FROM 入力;
CREATE VIEW 外の(名, パス, 本文) AS SELECT 名, パス, 本文 FROM ファイル;
CREATE VIEW P(j) AS SELECT CASE WHEN json_valid((SELECT 本文 FROM 外の WHERE 名 = 'photos')) THEN (SELECT 本文 FROM 外の WHERE 名 = 'photos') END;
CREATE VIEW 基(b) AS SELECT (SELECT 本文 FROM 外の WHERE 名 = 'base');
CREATE VIEW 雛(名, s) AS SELECT 名, CASE WHEN substr(本文, -1) = char(10) THEN substr(本文, 1, length(本文) - 1) ELSE 本文 END FROM 外の WHERE 名 IN ('css', 'js');
CREATE VIEW 重さ(w, o, c) AS VALUES ('使う人が困る', 0, 'w1'), ('読みにくい', 1, 'w2'), ('気になる', 2, 'w3');
CREATE VIEW 結果色(k, c) AS VALUES ('直す', 'r-fix'), ('決める', 'r-decide'), ('問題なし', 'r-ok'), ('対象外', 'r-out'), ('別の観点に記載', 'r-out'), ('一部だけ点検', 'r-out');
-- 並びの欄
CREATE VIEW F(i, v) AS SELECT e.key, e.value FROM D, json_each(D.j, '$.fixes') e WHERE json_type(D.j, '$.fixes') = 'array';
CREATE VIEW K(i, v) AS SELECT e.key, e.value FROM D, json_each(D.j, '$.decisions') e WHERE json_type(D.j, '$.decisions') = 'array';
CREATE VIEW V(i, v) AS SELECT e.key, e.value FROM D, json_each(D.j, '$.viewpoints') e WHERE json_type(D.j, '$.viewpoints') = 'array';
CREATE VIEW C(i, v) AS SELECT e.key, e.value FROM D, json_each(D.j, '$.conditions') e WHERE json_type(D.j, '$.conditions') = 'array';
CREATE VIEW B(i, v) AS SELECT e.key, e.value FROM D, json_each(D.j, '$.baseline') e WHERE json_type(D.j, '$.baseline') = 'array';
-- 直すところの 1 件ごとの写真と枠
CREATE VIEW FP(i, v, no, s, 枠) AS
  SELECT i, v, COALESCE(v ->> '$.no', 'undefined'), (SELECT json_extract(P.j, '$.fixes."' || (v ->> '$.no') || '"') FROM P),
    json_type(v, '$.photo.frames') IS 'array' AND json_array_length(v, '$.photo.frames') > 0 FROM F;
CREATE VIEW 写真の道(順, f) AS
  SELECT 0, (SELECT j ->> '$.overview.sample' FROM P) UNION ALL SELECT 1, (SELECT j ->> '$.overview.worst' FROM P)
  UNION ALL SELECT 2 + i * 4 + k.o, s ->> k.p FROM FP, (SELECT 0 AS o, '$.sample.crop' AS p UNION ALL SELECT 1, '$.sample.full' UNION ALL SELECT 2, '$.worst.crop' UNION ALL SELECT 3, '$.worst.full') k;
CREATE VIEW 写真の実(順, 道の, 実) AS SELECT 順, f, CASE WHEN b IS NULL THEN f ELSE 道(b, f) END FROM 写真の道, 基 WHERE f IS NOT NULL;
CREATE VIEW 形の問題(順, 理由) AS
  SELECT 1, 'target、conclusion、counts、viewpoints、fixes、decisions、conditions のどれかがない' FROM D WHERE NOT COALESCE(
    json_type(j, '$.target') = 'text' AND 刈る(j ->> '$.target') <> '' AND json_type(j, '$.conclusion') = 'text' AND 刈る(j ->> '$.conclusion') <> ''
    AND COALESCE(j ->> '$.counts', 0) NOT IN (0, '') AND json_type(j, '$.viewpoints') = 'array' AND json_type(j, '$.fixes') = 'array' AND json_type(j, '$.decisions') = 'array' AND json_type(j, '$.conditions') = 'array', 0)
  UNION ALL SELECT 2, 'viewpoints が 12 の観点を持たない' FROM D WHERE COALESCE(json_array_length(j, '$.viewpoints'), 0) <> 12
  UNION ALL SELECT 3, (SELECT 道の || ' を JSON として読めない' FROM (SELECT パス AS 道の, 本文 FROM 外の WHERE 名 = 'photos') WHERE 本文 IS NOT NULL AND NOT json_valid(本文))
    WHERE EXISTS (SELECT 1 FROM 外の WHERE 名 = 'photos' AND 本文 IS NOT NULL AND NOT json_valid(本文))
  UNION ALL SELECT 3, COALESCE((SELECT パス FROM 外の WHERE 名 = 'photos'), '写真の一覧') || ' を読めない' WHERE NOT EXISTS (SELECT 1 FROM 外の WHERE 名 = 'photos' AND 本文 IS NOT NULL)
  UNION ALL SELECT 4, '写真の一覧が、まとめの 1 組か fixes を持たない' FROM P WHERE NOT COALESCE(
    json_type(j, '$.overview.sample') = 'text' AND 刈る(j ->> '$.overview.sample') <> '' AND json_type(j, '$.overview.worst') = 'text' AND 刈る(j ->> '$.overview.worst') <> '' AND json_type(j, '$.fixes') IN ('object', 'array'), 0)
  UNION ALL SELECT 100 + i * 2, '直すところ ' || no || ' の文の欄が空か、重さが違う' FROM FP WHERE NOT COALESCE(
    json_type(v, '$.title') = 'text' AND 刈る(v ->> '$.title') <> '' AND json_type(v, '$.expected') = 'text' AND 刈る(v ->> '$.expected') <> ''
    AND json_type(v, '$.actual') = 'text' AND 刈る(v ->> '$.actual') <> '' AND json_type(v, '$.fix') = 'text' AND 刈る(v ->> '$.fix') <> ''
    AND json_type(v, '$.where') = 'array' AND json_array_length(v, '$.where') > 0
    AND NOT EXISTS (SELECT 1 FROM json_each(FP.v, '$.where') w WHERE NOT COALESCE(w.type = 'object' AND json_type(w.value, '$.file') = 'text' AND 刈る(w.value ->> '$.file') <> ''
      AND (json_type(w.value, '$.line') = 'integer' OR (json_type(w.value, '$.line') = 'real' AND w.value ->> '$.line' = CAST(w.value ->> '$.line' AS INTEGER))) AND w.value ->> '$.line' >= 1 AND json_type(w.value, '$.text') = 'text', 0))
    AND ((json_type(v, '$.frameLabel') = 'text' AND 刈る(v ->> '$.frameLabel') <> '') OR NOT 枠 OR (json_type(s, '$.frames') IN ('integer', 'real') AND s ->> '$.frames' = 0))
    AND v ->> '$.weight' IN (SELECT w FROM 重さ), 0)
  UNION ALL SELECT 101 + i * 2, '直すところ ' || no || ' の写真が、ふだんのデータと点検用のデータの 1 組を持たない' FROM FP WHERE NOT COALESCE(
    json_type(s, '$.sample.full') = 'text' AND 刈る(s ->> '$.sample.full') <> '' AND json_type(s, '$.sample.crop') = 'text' AND 刈る(s ->> '$.sample.crop') <> ''
    AND json_type(s, '$.worst.full') = 'text' AND 刈る(s ->> '$.worst.full') <> '' AND json_type(s, '$.worst.crop') = 'text' AND 刈る(s ->> '$.worst.crop') <> '', 0)
  UNION ALL SELECT 100000 + i, '決めてほしいこと ' || COALESCE(v ->> '$.no', 'undefined') || ' の文の欄が空' FROM K WHERE NOT COALESCE(
    json_type(v, '$.title') = 'text' AND 刈る(v ->> '$.title') <> '' AND json_type(v, '$.expected') = 'text' AND 刈る(v ->> '$.expected') <> '' AND json_type(v, '$.actual') = 'text' AND 刈る(v ->> '$.actual') <> ''
    AND json_type(v, '$.candidates') = 'text' AND 刈る(v ->> '$.candidates') <> '' AND json_type(v, '$.recommend') = 'text' AND 刈る(v ->> '$.recommend') <> '', 0)
  UNION ALL SELECT 200000 + i, '観点 ' || (i + 1) || ' の result、values、rejected のどれかがない' FROM V WHERE NOT COALESCE(json_type(v, '$.result') = 'object' AND json_type(v, '$.values') = 'array' AND json_type(v, '$.rejected') = 'array', 0)
  UNION ALL SELECT 300000 + i, '直すところ ' || no || ' の photo、conditions、values のどれかがない' FROM FP WHERE NOT COALESCE(json_type(v, '$.photo') = 'object' AND json_type(v, '$.conditions') = 'array' AND (v ->> '$.viewpoint' IS '画面の条件' OR json_type(v, '$.values') = 'array'), 0)
  UNION ALL SELECT 400000 + i, '決めてほしいこと ' || COALESCE(v ->> '$.no', 'undefined') || ' の conditions か values がない' FROM K WHERE NOT COALESCE(json_type(v, '$.conditions') = 'array' AND json_type(v, '$.values') = 'array', 0)
  UNION ALL SELECT 500000 + i, 'ふだんの状態からある見た目 ' || (i + 1) || ' の conditions がない' FROM B WHERE json_type(v, '$.conditions') IS NOT 'array';
CREATE VIEW 問題(順, 理由) AS
  SELECT * FROM 形の問題
  UNION ALL SELECT 600000 + 順, 実 || ' を読めない(' || 読めない理由(実) || ')' FROM 写真の実 WHERE NOT EXISTS (SELECT 1 FROM 形の問題) AND 読めない理由(実) IS NOT NULL;
CREATE VIEW 絵(f, u) AS SELECT DISTINCT 道の, 画像(実) FROM 写真の実;
-- 文の中の「直すところ N」「決めてほしいこと N」を分ける
CREATE VIEW 文(s) AS
  SELECT COALESCE(v ->> k.p, '') FROM F, (SELECT '$.expected' AS p UNION ALL SELECT '$.actual' UNION ALL SELECT '$.fix') k
  UNION SELECT COALESCE(v ->> k.p, '') FROM K, (SELECT '$.expected' AS p UNION ALL SELECT '$.actual' UNION ALL SELECT '$.candidates' UNION ALL SELECT '$.recommend') k
  UNION SELECT COALESCE(v ->> '$.answer', '') FROM V;
CREATE VIEW 参照(s, a) AS SELECT s, (SELECT json_group_array(json_object('text', t, 'isRef', json(iif(kind IS '直すところ', 'true', 'false')), 'n', n) ORDER BY o) FROM (
    SELECT e.key AS o, CASE e.key % 3 WHEN 0 THEN e.value ELSE e.value || ' ' || (SELECT value FROM json_each(分ける(文.s, '(直すところ|決めてほしいこと) (\d+)')) WHERE key = e.key + 1) END AS t,
      iif(e.key % 3 = 1, e.value, NULL) AS kind, iif(e.key % 3 = 1, (SELECT value FROM json_each(分ける(文.s, '(直すところ|決めてほしいこと) (\d+)')) WHERE key = e.key + 1), '') AS n
    FROM json_each(分ける(文.s, '(直すところ|決めてほしいこと) (\d+)')) e WHERE e.key % 3 < 2) WHERE t <> '') FROM 文;
-- 「入れた値」の字
CREATE VIEW 値元(組, i, vs, 画面の条件) AS
  SELECT 'fix', i, v -> '$.values', v ->> '$.viewpoint' IS '画面の条件' FROM F
  UNION ALL SELECT 'dec', i, v -> '$.values', 0 FROM K;
CREATE VIEW 値字(組, i, t) AS SELECT 組, i, CASE WHEN 画面の条件 THEN 'なし(値によらない)' WHEN COALESCE(json_array_length(vs), 0) = 0 THEN 'なし' ELSE
    concat_ws('。',
      (SELECT group_concat(COALESCE(e.value ->> '$.label', 'undefined') || '(' || COALESCE(e.value ->> '$.item', 'undefined') || ')', '、' ORDER BY e.key) FROM json_each(vs) e WHERE COALESCE(e.value ->> '$.sameRow', 0) IN (0, '')),
      '同じ行に入れた値: ' || (SELECT group_concat(COALESCE(e.value ->> '$.label', 'undefined') || '(' || COALESCE(e.value ->> '$.item', 'undefined') || ')', '、' ORDER BY e.key) FROM json_each(vs) e WHERE COALESCE(e.value ->> '$.sameRow', 0) NOT IN (0, ''))) END FROM 値元;
CREATE VIEW 条件字(組, i, t) AS
  SELECT 'fix', i, COALESCE((SELECT group_concat(COALESCE(e.value, ''), '、' ORDER BY e.key) FROM json_each(v, '$.conditions') e), '') FROM F
  UNION ALL SELECT 'dec', i, COALESCE((SELECT group_concat(COALESCE(e.value, ''), '、' ORDER BY e.key) FROM json_each(v, '$.conditions') e), '') FROM K
  UNION ALL SELECT 'base', i, COALESCE((SELECT group_concat(COALESCE(e.value, ''), '、' ORDER BY e.key) FROM json_each(v, '$.conditions') e), '') FROM B;
CREATE VIEW 直す札(i, 観点, j) AS SELECT i, v ->> '$.viewpoint', json_object(
    'no', v -> '$.no', 'weight', v ->> '$.weight', 'weightClass', (SELECT c FROM 重さ WHERE w = v ->> '$.weight'), 'title', v ->> '$.title',
    'expected', json((SELECT a FROM 参照 WHERE s = COALESCE(v ->> '$.expected', ''))), 'actual', json((SELECT a FROM 参照 WHERE s = COALESCE(v ->> '$.actual', ''))),
    'valueText', (SELECT t FROM 値字 x WHERE x.組 = 'fix' AND x.i = FP.i), 'conditionLabel', v ->> '$.photo.conditionLabel',
    'sampleAlt', '直すところ ' || no || ' のふだんのデータの画面写真', 'sampleCrop', (SELECT u FROM 絵 WHERE f = s ->> '$.sample.crop'), 'sampleFull', (SELECT u FROM 絵 WHERE f = s ->> '$.sample.full'),
    'worstTag', COALESCE(NULLIF(v ->> '$.photo.stateLabel', ''), '点検用のデータ'), 'worstAlt', '直すところ ' || no || ' の点検用のデータの画面写真',
    'worstCrop', (SELECT u FROM 絵 WHERE f = s ->> '$.worst.crop'), 'worstFull', (SELECT u FROM 絵 WHERE f = s ->> '$.worst.full'),
    'frameText', CASE WHEN NOT 枠 THEN '赤い枠なし(画面の全体)' WHEN json_type(s, '$.frames') IN ('integer', 'real') AND s ->> '$.frames' = 0 THEN '赤い枠なし(隠れて写らない部分)' ELSE v ->> '$.frameLabel' END,
    'fix', json((SELECT a FROM 参照 WHERE s = COALESCE(v ->> '$.fix', ''))),
    'whereText', (SELECT group_concat((w.value ->> '$.file') || ':' || CAST(w.value ->> '$.line' AS INTEGER) || iif(w.value ->> '$.text' <> '', '(' || (w.value ->> '$.text') || ')', ''), '、' ORDER BY w.key) FROM json_each(FP.v, '$.where') w)) FROM FP;
CREATE VIEW 決める札(i, 観点, j) AS SELECT i, v ->> '$.viewpoint', json_object('no', v -> '$.no', 'title', v ->> '$.title',
    'expected', json((SELECT a FROM 参照 WHERE s = COALESCE(v ->> '$.expected', ''))), 'actual', json((SELECT a FROM 参照 WHERE s = COALESCE(v ->> '$.actual', ''))),
    'valueText', (SELECT t FROM 値字 x WHERE x.組 = 'dec' AND x.i = K.i), 'conditionsText', (SELECT t FROM 条件字 x WHERE x.組 = 'dec' AND x.i = K.i),
    'candidates', json((SELECT a FROM 参照 WHERE s = COALESCE(v ->> '$.candidates', ''))), 'recommend', json((SELECT a FROM 参照 WHERE s = COALESCE(v ->> '$.recommend', '')))) FROM K;
CREATE VIEW 観点の値(i, o, t) AS
  SELECT V.i, e.key, COALESCE(e.value ->> '$.label', 'undefined') || '(' || COALESCE(e.value ->> '$.item', 'undefined') || ')' FROM V, json_each(V.v, '$.values') e WHERE V.v ->> '$.id' IS NOT '画面の条件'
  UNION ALL SELECT V.i, 1000000 + e.key, COALESCE(e.value ->> '$.label', 'undefined') || '(' || COALESCE(e.value ->> '$.item', 'undefined') || ')、' || COALESCE(e.value ->> '$.reason', 'undefined') FROM V, json_each(V.v, '$.rejected') e WHERE V.v ->> '$.id' IS NOT '画面の条件';
CREATE VIEW 観(i, j) AS SELECT i, json_object(
    'viewId', 'vp' || (i + 1), 'label', v ->> '$.label', 'question', v ->> '$.question', 'answerText', v ->> '$.answer', 'answer', json((SELECT a FROM 参照 WHERE s = COALESCE(v ->> '$.answer', ''))),
    'resultClass', COALESCE((SELECT c FROM 結果色 WHERE k = v ->> '$.result.kind'), ''),
    'resultText', CASE WHEN v ->> '$.result.kind' IN ('問題なし', '一部だけ点検') OR (v ->> '$.result.kind' = '対象外' AND v ->> '$.result.n' = 0) THEN v ->> '$.result.kind' ELSE (v ->> '$.result.kind') || ' ' || (v ->> '$.result.n') END,
    'valuesNoneLayout', json(iif(v ->> '$.id' IS '画面の条件', 'true', 'false')),
    'valuesList', json(iif(v ->> '$.id' IS NOT '画面の条件' AND EXISTS (SELECT 1 FROM 観点の値 x WHERE x.i = V.i), 'true', 'false')),
    'valuesNone', json(iif(v ->> '$.id' IS NOT '画面の条件' AND NOT EXISTS (SELECT 1 FROM 観点の値 x WHERE x.i = V.i), 'true', 'false')),
    'valueItems', json((SELECT json_group_array(t ORDER BY o) FROM 観点の値 x WHERE x.i = V.i)),
    'hasPager', json(iif((SELECT COUNT(*) FROM F WHERE F.v ->> '$.viewpoint' IS V.v ->> '$.id') >= 2, 'true', 'false')),
    'pagerCount', (SELECT COUNT(*) FROM F WHERE F.v ->> '$.viewpoint' IS V.v ->> '$.id'),
    'pagerNos', COALESCE((SELECT group_concat(F.v ->> '$.no', '、' ORDER BY F.i) FROM F WHERE F.v ->> '$.viewpoint' IS V.v ->> '$.id'), ''),
    'pagerButtons', json((SELECT json_group_array(json_object('no', no, 'index', k) ORDER BY k) FROM (SELECT F.v -> '$.no' AS raw, F.v ->> '$.no' AS no, row_number() OVER (ORDER BY F.i) AS k FROM F WHERE F.v ->> '$.viewpoint' IS V.v ->> '$.id'))),
    'fixCards', json((SELECT json_group_array(json(x.j) ORDER BY x.i) FROM 直す札 x WHERE x.観点 IS V.v ->> '$.id')),
    'decisionCards', json((SELECT json_group_array(json(x.j) ORDER BY x.i) FROM 決める札 x WHERE x.観点 IS V.v ->> '$.id'))) FROM V;
CREATE VIEW 名前の(screen) AS SELECT CASE WHEN json_type(j, '$.name') = 'text' AND 刈る(j ->> '$.name') <> '' THEN j ->> '$.name' ELSE j ->> '$.target' END FROM D;
CREATE VIEW 組(made, stop) AS SELECT CASE WHEN json_type(j, '$.data.made') = 'array' THEN j -> '$.data.made' ELSE json_array('0 件', '1 件', '1,000 件') END,
    CASE WHEN COALESCE(j ->> '$.data.stopRows', 0) IN (0, '') THEN NULL ELSE j ->> '$.data.stopRows' END FROM D;
CREATE VIEW 組の字(s) AS SELECT COALESCE((SELECT group_concat(e.value, '、' ORDER BY e.key) FROM json_each(made) e), '') || COALESCE(iif(json_array_length(made) > 0, 'と、', '') || '値がない行 ' || stop || ' 行の処理が止まる値', '') FROM 組;
CREATE VIEW した(t) AS SELECT 'ふだんのデータは、画面がふだん読むデータです。点検用のデータは、観点ごとに決まった値を入れた ' || COALESCE(j ->> '$.data.worstRows', 'undefined') || ' 行のデータです。'
    || (SELECT iif(s <> '', 'このほかに、' || s || 'の組を入れ、', '') FROM 組の字) || (SELECT COUNT(*) FROM C) || ' つの条件で、画面の要素ごとの位置と大きさを測りました。'
    || COALESCE((SELECT group_concat(e.value, 'と ' ORDER BY e.key) FROM json_each(D.j, '$.data.unmade') e WHERE json_type(D.j, '$.data.unmade') = 'array') || 'の状態は、作れないので測っていません(理由は、その観点の答えに書きました)。', '')
    || COALESCE(iif(COALESCE(j ->> '$.data.limit', 0) IN (0, ''), NULL, COALESCE(j ->> '$.data.limit.state', 'undefined') || 'の組は、画面が' || COALESCE(j ->> '$.data.limit.reason', 'undefined') || 'ため、画面に出た行を測りました。'), '') FROM D;
CREATE VIEW 一覧(file, place) AS SELECT パス, (SELECT 本文 FROM 外の WHERE 名 = 'place') FROM 外の WHERE 名 = 'list';
CREATE VIEW 中身(json) AS SELECT json_object(
  'f', COALESCE(j ->> '$.counts.fixes', 'undefined'), 'd', COALESCE(j ->> '$.counts.decisions', 'undefined'), 'o', COALESCE(j ->> '$.counts.okValues', 'undefined'),
  'baseCss', (SELECT s FROM 雛 WHERE 名 = 'css'), 'baseJs', (SELECT s FROM 雛 WHERE 名 = 'js'),
  '選ぶ', json((SELECT json_object('file', file, 'place', place, 'project', COALESCE((SELECT 本文 FROM 外の WHERE 名 = 'project'), 絶対の道('.')), 'fixCount', (SELECT COUNT(*) FROM F),
      'pictures', json((SELECT json_group_object(no, (SELECT u FROM 絵 WHERE 絵.f = FP.s ->> '$.worst.crop')) FROM FP))) FROM 一覧)),
  'selectable', json(iif(EXISTS (SELECT 1 FROM 一覧), 'true', 'false')),
  'screenName', (SELECT screen FROM 名前の), 'conclusion', j ->> '$.conclusion',
  'showTarget', json(iif(j ->> '$.target' IS NOT (SELECT screen FROM 名前の), 'true', 'false')),
  'targetLabel', COALESCE(NULLIF(j ->> '$.targetLabel', ''), '場所'), 'target', j ->> '$.target', 'scope', j ->> '$.scope',
  'conditionLabels', COALESCE((SELECT group_concat(COALESCE(v ->> '$.label', ''), '、' ORDER BY i) FROM C), ''),
  'hasFixes', json(iif(EXISTS (SELECT 1 FROM F), 'true', 'false')),
  'sortedFixes', json((SELECT json_group_array(json_object('no', v -> '$.no', 'weight', v ->> '$.weight', 'weightClass', 重さ.c, 'title', v ->> '$.title', 'conditionsText', (SELECT t FROM 条件字 x WHERE x.組 = 'fix' AND x.i = F.i), 'viewpointLabel', v ->> '$.viewpointLabel') ORDER BY 重さ.o, v ->> '$.no', F.i) FROM F LEFT JOIN 重さ ON 重さ.w = F.v ->> '$.weight')),
  'viewpoints', json((SELECT json_group_array(json(観.j) ORDER BY 観.i) FROM 観)),
  'didText', (SELECT t FROM した),
  'hasBaseline', json(iif(EXISTS (SELECT 1 FROM B), 'true', 'false')),
  'baseline', json((SELECT json_group_array(json_object('kind', v ->> '$.kind',
      'where', CASE WHEN COALESCE(json_array_length(v, '$.texts'), 0) > 0 THEN (SELECT group_concat('「' || e.value || '」', '、' ORDER BY e.key) FROM json_each(B.v, '$.texts') e) || '(' || COALESCE(v ->> '$.place', 'undefined') || ')' ELSE v ->> '$.place' END,
      'conditionsText', (SELECT t FROM 条件字 x WHERE x.組 = 'base' AND x.i = B.i)) ORDER BY B.i) FROM B)),
  'overviewSample', (SELECT u FROM 絵, P WHERE 絵.f = P.j ->> '$.overview.sample'), 'overviewWorst', (SELECT u FROM 絵, P WHERE 絵.f = P.j ->> '$.overview.worst'),
  'conditions', json((SELECT json_group_array(json_object('label', v ->> '$.label', 'fixCount', v -> '$.fixes') ORDER BY i) FROM C)),
  'hasAdjusted', json(iif(EXISTS (SELECT 1 FROM json_each(D.j, '$.adjusted') e WHERE json_type(D.j, '$.adjusted') = 'array' AND e.type = 'text'), 'true', 'false')),
  'adjusted', json((SELECT json_group_array(e.value ORDER BY e.key) FROM json_each(D.j, '$.adjusted') e WHERE json_type(D.j, '$.adjusted') = 'array' AND e.type = 'text'))) FROM D;
CREATE VIEW 出力(json) AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 問題)
  THEN json_object('中止', json_object('理由', (SELECT 理由 FROM 問題 ORDER BY 順 LIMIT 1)))
  ELSE (SELECT json FROM 中身) END;
-- ■ request-values.sql
-- 依頼の文の引用から値を取り出す共通(決まり/まとめ.sql/read-request.sql と 決まり/まとめ.sql/declare.sql が「-- 後に:」で流す)。取り出せないときは NULL
-- 使う決まりが作る物: 引用(k, q)。k は欄の名前、q は引用
-- パスは、「/」を持つ最初の語か、なければ 1〜5 字の拡張子で終わる最初の語(文末のピリオドは除く)。URL は最初の http(s) の URL。幅は最初の「<数>px」の数。範囲は、`でくくった語か、なければ引用の全体
CREATE VIEW パスの語 AS SELECT k, j.key AS i, rtrim(j.value, '.') AS w FROM 引用, json_each(全部の語('[^\s"''`、。，,;；:：()（）「」『』<>]+', q)) j;
CREATE VIEW 取り出し(k, 道, URL, 幅, 範囲) AS SELECT k,
  COALESCE((SELECT w FROM パスの語 p WHERE p.k = 引用.k AND instr(w, '/') > 0 ORDER BY i LIMIT 1), (SELECT w FROM パスの語 p WHERE p.k = 引用.k AND regexp('\.[A-Za-z0-9]{1,5}$', w) ORDER BY i LIMIT 1)),
  rtrim(全部の語('https?://[^\s"''`、。，)）」』<>]+', q) ->> '$[0]', '.,;'),
  CAST(全部の語('(\d{2,5})\s*[pP][xX]', q) ->> '$[0]' AS INTEGER),
  刈る(COALESCE(全部の語('`([^`]+)`', q) ->> '$[0]', q)) FROM 引用;
-- ■ show-results.sql
-- step 8-11 でチャットに出す塊(崩れの一覧、準備の一式を新しい形へ移す手順、準備情報にアダプタの記録を追加する方法)のうち、当たるものだけを、この順に、空行で区切って出す。どれにも当たらないときは、何も出さない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/show-results.sql tmp:=<一時フォルダ>
-- 読む: <一時フォルダ> の confirmed-input.json、report-line.txt(レポートを作ったときの「書いた:」の行)、adapter-unasked.txt(save-adapter.mjs が、上書きを聞けなかったときに書く塊)
-- 終了: 0 は出した。2 は中止か引数の誤り。スキルは、使う人のファイルを消さず、移さない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 一時(d) AS SELECT rtrim(値, '/') FROM 値 WHERE 名前 = 'tmp' AND 値 <> '' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE TABLE 入力 AS SELECT 読み解く(全文(d || '/confirmed-input.json')) AS j, 全文(d || '/report-line.txt') AS 行, 全文(d || '/adapter-unasked.txt') AS 塊 FROM 一時;
CREATE VIEW 欄(範囲, 置き場, 部品, 形, 一式) AS SELECT j ->> '$."作る範囲"', rtrim(j ->> '$."レポートの置き場"', '/'), j ->> '$."部品の名前"', j ->> '$."準備の一式の形"', j ->> '$."準備の一式のフォルダ"' FROM 入力;
CREATE VIEW 数(名, v) AS SELECT x.value, 全部の語('直すところ \d+ 件、決めてほしいこと \d+ 件、問題がなかった値 \d+ 件', COALESCE(行, '')) ->> '$[0]' FROM 入力, json_each('["直すところ","決めてほしいこと","問題がなかった値"]') x;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が「tmp:=<一時フォルダのパス>」の形でない。', 'SKILL.md の step の引数のとおりに、もう一度実行する。', 2 WHERE NOT EXISTS (SELECT 1 FROM 一時)
  UNION ALL SELECT '入力', d || '/confirmed-input.json を読めない。', 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。', 2 FROM 入力, 一時 WHERE j IS NULL OR json_type(j) <> 'object'
  UNION ALL SELECT '行', '崩れの一覧の文面を作れない(' || iif(行 IS NULL, d || '/report-line.txt を読めない', 'report-line.txt が、レポートの作成の「書いた:」の行の形でない') || ')。', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM 入力, 一時, 欄 WHERE 範囲 = 'すべての流れ' AND EXISTS (SELECT 1 FROM 数 WHERE v IS NULL)
  UNION ALL SELECT '塊', d || '/adapter-unasked.txt を読めない。', 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。', 2 FROM 入力, 一時 WHERE 塊 IS NULL AND 在るか(d || '/adapter-unasked.txt');
CREATE VIEW 塊の文(n, t) AS
  SELECT 1, '**崩れの一覧**' || (SELECT group_concat(char(10) || '- ' || 名 || ': ' || (全部の語(名 || ' (\d+) 件', COALESCE(v, '')) ->> '$[0]') || ' 件', '') FROM 数) || '
- 崩れのレポート: ' || 置き場 || '/' || 部品 || '.崩れのレポート.html
- 直し方: 崩れのレポートの最初の画面「直す崩れを選ぶ」でチェックを入れ、できた文をチャットに貼る' FROM 欄 WHERE 範囲 = 'すべての流れ'
  UNION ALL SELECT 2, '**準備の一式を新しい形へ移す手順**
- 一式のフォルダ: ' || 一式 || COALESCE((SELECT group_concat(char(10) || '- ' || (m.value ->> '$.from') || ' → ' || (m.value ->> '$.to'), '' ORDER BY m.key) FROM 入力, json_each(j, '$."移す手順"') m), '') || '
- 移し方: 使う人が、書いたファイルを消さずに上の行のとおりに移し、setting-up-e2e-test-harness を実行し直して e2e.config.ts の読み込み(./services/ を ./lib/services/)と tests の探す先(lib/ と cases/)を書き直す。リポジトリの外に置いた前のパスワードのファイルは、中身を secrets/users.env の利用者ごとの 3 行の形に書き直して置く。
- この実行: 前の形のパスのまま点検し、点検のテストを ' || 一式 || '/work/worst-case/ に、アダプタを ' || 一式 || '/screens/ に、崩れのレポートを ' || 一式 || '/reports/ に書く。' FROM 欄 WHERE 形 = '前の形'
  UNION ALL SELECT 3, rtrim(塊, char(10)) FROM 入力 WHERE 塊 IS NOT NULL;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(group_concat(t, char(10) || char(10) ORDER BY n)) FROM 塊の文 HAVING COUNT(*) > 0;
-- ■ write-report.sql
-- write-report.js の合否。入力は 件(中身)1 つで、欄「種」で分ける。出す物の 答え が結果
--   読み({道, 誤り}): confirmed-input.json を読めないときは、問題の行(理由、直し方、終了 2)を出す
--   比べの失敗({道, 元, 誤り}): 書く中身(元)と書く先(道)を比べられない(compare.json が JSON でないときも含む)ときは、問題の行(終了 2)を出す
--   比べ({道, ある, ファイル, 同じ}): 書く先がファイルでなければ理由、ほかは結果(なし、同じ、違う)
--   書く({結果: [{to, result}]}): 違うファイルがあれば終了 4 で上書きするファイルの行、ほかは終了 0 で、行と、写すか
CREATE TABLE 要る入力 AS SELECT '件' AS 名前;
CREATE TABLE 件 AS SELECT 中身 AS j, 中身 ->> '$."種"' AS 種 FROM ファイル WHERE 名前 = '件';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 種, (j ->> '$."道"') || ' を読めない(' || (j ->> '$."誤り"') || ')。', 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。', 2 FROM 件 WHERE 種 = '読み'
  UNION ALL SELECT 種, (j ->> '$."道"') || ' と ' || (j ->> '$."元"') || ' を比べられない(' || (j ->> '$."誤り"') || ')。', '標準エラーの理由を確かめ、そのファイルの権限を確かめてから、もう一度実行する。', 2 FROM 件 WHERE 種 = '比べの失敗';
CREATE TABLE 結 AS SELECT x.key AS k, x.value ->> 'to' AS 先, x.value ->> 'result' AS 結果 FROM 件, json_each(j, '$."結果"') x WHERE 種 = '書く';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '答え', json_object('理由', iif(j ->> '$."ある"' AND NOT j ->> '$."ファイル"', '書く先がファイルでない: ' || (j ->> '$."道"'), NULL),
      '結果', CASE WHEN NOT j ->> '$."ある"' THEN 'なし' WHEN j ->> '$."同じ"' THEN '同じ' ELSE '違う' END) FROM 件 WHERE 種 = '比べ'
  UNION ALL SELECT '答え', iif(EXISTS (SELECT 1 FROM 結 WHERE 結果 = '違う'),
      json_object('終了', 4, '行', json((SELECT json_group_array(json_object('行', '上書きするファイル: ' || 先, '写す', json('false')) ORDER BY k) FROM 結 WHERE 結果 = '違う'))),
      json_object('終了', 0, '行', json((SELECT json_group_array(json_object('行', iif(結果 = '同じ', '変更なし: ', '書いた: ') || 先, '写す', json(iif(結果 = '同じ', 'false', 'true'))) ORDER BY k) FROM 結)))) FROM 件 WHERE 種 = '書く';
-- ■ write-switch-files.sql
-- make-switch.js が compare.json に書いた「点検用のデータ」と「切り替えの組み込み」の行ごとに、書く中身(writePath)を書く先(path。実行したフォルダが基準)に写す。「同じ」の行は書かない
-- 2 つ以上の step が使う理由: 書く前と書いたあとの確かめ
-- 組み込む前の元のファイルは、先に <一時フォルダ>/originals/ に写し、パスと写しの組を originals.json に書く(直す場所の行の文字を、元の行から読めるようにするため)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/write-switch-files.sql tmp:=<一時フォルダ> compare=<一時フォルダ>/compare.json [overwrite:=yes]
-- 終了: 0 は書き終えた。4 は上書きするファイルがある(overwrite:=yes がないとき。何も書かない)。2 は中止か呼び出しの誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 比 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = 'compare';
CREATE VIEW 一時(t) AS SELECT 値 FROM 値 WHERE 名前 = 'tmp';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が、使い方(tmp:=<一時フォルダ> compare=<compare.json> [overwrite:=yes])の形でない。', 'SKILL.md の step の引数のとおりに、もう一度実行する。', 2
    WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR NOT EXISTS (SELECT 1 FROM 一時) OR NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'compareのパス')
  UNION ALL SELECT 'compare', (SELECT 値 FROM 値 WHERE 名前 = 'compareのパス') || ' を読めない(' || 値 || ')。', '一時フォルダが消されていないかを確かめてから、もう一度実行する。', 2 FROM 値 WHERE 名前 = 'compareの誤り'
  UNION ALL SELECT path, path || ' を読めない(書き換える前の写しを作れない)。', 'そのファイルがあり、読めることを確かめてから、もう一度実行する。', 2 FROM 列 WHERE 組込 AND result IS NOT '同じ' AND NOT ファイルか(path) AND NOT EXISTS (SELECT 1 FROM 止める);
CREATE VIEW 行(組, i, v) AS
  SELECT 0, CAST(j.key AS INTEGER), j.value FROM 比, json_each(比.v, '$."点検用のデータ"') j
  UNION ALL SELECT 1, CAST(j.key AS INTEGER), j.value FROM 比, json_each(比.v, '$."切り替えの組み込み"') j;
CREATE VIEW 列(n, path, 元, result, 変, 組込) AS
  SELECT row_number() OVER (ORDER BY 組, i), v ->> 'path', v ->> 'writePath', v ->> 'result', v ->> 'change', (v -> 'edits') IS NOT NULL FROM 行;
CREATE VIEW 止める(x) AS SELECT 1 WHERE EXISTS (SELECT 1 FROM 列 WHERE result = '違う') AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'overwrite' AND 値 = 'yes');
CREATE VIEW 写し(i, path, 先) AS
  SELECT row_number() OVER (ORDER BY n) - 1, path, 道((SELECT t FROM 一時), 'originals/' || (row_number() OVER (ORDER BY n) - 1) || '-' || 名前(path)) FROM 列 WHERE 組込 AND result IS NOT '同じ';
CREATE VIEW 書き(順, i, o) AS
  SELECT 0, i, json_object('先', 先, '元', path, '済に出さない', json('true')) FROM 写し
  UNION ALL SELECT 1, 0, json_object('先', 道((SELECT t FROM 一時), 'originals.json'), 'json', json((SELECT json_group_object(path, 先 ORDER BY i) FROM 写し)), '済に出さない', json('true'))
  UNION ALL SELECT 2, n, json_object('先', path, '元', 元, '控え', path) FROM 列 WHERE result IS NOT '同じ';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', (SELECT json_group_array(json(o) ORDER BY 順, i) FROM 書き) WHERE NOT EXISTS (SELECT 1 FROM 止める)
  UNION ALL SELECT '表示', iif(EXISTS (SELECT 1 FROM 止める),
    (SELECT json_group_array(文 ORDER BY n) FROM (SELECT 0 AS n, '**書き換える既存のファイル**' AS 文 UNION ALL SELECT n, '- ' || path || ': ' || 変 FROM 列 WHERE result = '違う')),
    (SELECT json_group_array(iif(result = '同じ', '変更なし: ', '書いた: ') || path ORDER BY n) FROM 列))
  UNION ALL SELECT '終了', 4 FROM 止める
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない(この実行で書いたファイル: {済})。', '次', 'そのファイルのフォルダの権限を確かめてから、もう一度実行する。', '止める', json('true'));
-- ■ 崩れの判定.sql
-- measure-breaks.js の measurePage、decide、manyLimit の、崩れに当たるか、重さ、上限を超えたかの合否。段を値で、材料を事実(中身)で渡して judgeSync で動かす。
-- 数は、有限でない値も渡せるように字で受ける
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 1 WHERE 0;
CREATE VIEW 事(段, f) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '段'), 中身 FROM ファイル WHERE 名前 = '事実';
CREATE TABLE 答(中身 TEXT);

-- 画面の中: 画面の中で集めた候補ごとに、崩れに当たるかを返す。当たらなければ null、当たれば true(行の先頭の記号は、その記号)
--   重なる: 兄弟の要素が、縦も横も 1px を超えて重なる
--   つぶれる: 文字を置ける幅が 4 文字ぶんより狭く、3 行以上に折り返す
--   行の先頭の記号: 2 行目より後ろの行の先頭の文字のうち、最初に、下の記号に当たるもの
INSERT INTO 答 SELECT json_group_array(json(CASE e.value ->> '$."種"'
    WHEN '重なる' THEN iif(ifnull(e.value ->> '$.w' > 1 AND e.value ->> '$.h' > 1, 0), 'true', 'null')
    WHEN 'つぶれる' THEN iif(ifnull(e.value ->> '$.width' < (e.value ->> '$.size') * 4 AND e.value ->> '$.n' >= 3, 0), 'true', 'null')
    WHEN '行の先頭の記号' THEN json_quote((SELECT h.value FROM json_each(e.value, '$.heads') h WHERE instr('、。，．,.」』)）】ー!！?？', h.value) > 0 ORDER BY h.key LIMIT 1))
  END) ORDER BY e.key)
  FROM 事, json_each(f, '$."候補"') e WHERE 段 = '画面の中' HAVING count(*) > 0;

-- 処理が止まる: stop の状態で、ページの例外が 1 件以上ある
INSERT INTO 答 SELECT json_group_array(json(iif(ifnull(e.value ->> '$."状"' = 'stop' AND e.value ->> '$."有"', 0), 'true', 'false')) ORDER BY e.key)
  FROM 事, json_each(f, '$."走"') e WHERE 段 = '処理が止まる' HAVING count(*) > 0;

-- ふだんの状態からある見た目: ふだんのデータのふだんの幅で出て、ほかのすべての記録が、同じ条件のふだんのデータの 1 つの記録の、同じ要素で、すべての箱が縦横 1px の中にあるもの
CREATE TABLE 記(b INTEGER, n INTEGER, state, cond, key, boxes);
INSERT INTO 記 SELECT b.key, o.key, o.value ->> '$.state', o.value -> '$.cond', o.value -> '$.key', o.value -> '$.boxes'
  FROM 事, json_each(f, '$."崩れ"') b, json_each(b.value) o WHERE 段 = 'ふだんの見た目';
CREATE INDEX 記順 ON 記(b, cond, key);
-- 箱の 1 つ目の数 c で、比べる相手を絞る
CREATE TABLE 箱(b INTEGER, n INTEGER, c, 本);
INSERT INTO 箱 SELECT b, n, e.value ->> 0, e.value FROM 記, json_each(boxes) e;
CREATE INDEX 箱順 ON 箱(b, n, c);
CREATE VIEW 覆う(b, n) AS SELECT o.b, o.n FROM 記 o WHERE o.state IS 'sample' OR EXISTS (
  SELECT 1 FROM 記 s WHERE s.b = o.b AND s.state = 'sample' AND s.cond IS o.cond AND s.key IS o.key AND NOT EXISTS (
    SELECT 1 FROM 箱 x WHERE x.b = o.b AND x.n = o.n AND NOT EXISTS (
      SELECT 1 FROM 箱 y WHERE y.b = s.b AND y.n = s.n AND ifnull(y.c, 0) BETWEEN ifnull(x.c - 2, -9e999) AND ifnull(x.c + 2, 9e999)
        AND NOT EXISTS (SELECT 1 FROM json_each(x.本) a WHERE NOT ifnull(abs(a.value - (y.本 ->> a.key)) <= 1, 0)))));
INSERT INTO 答 SELECT json_group_array(json(iif(
    EXISTS (SELECT 1 FROM 記 o WHERE o.b = e.key AND o.state = 'sample' AND o.cond = '"normal"')
    AND NOT EXISTS (SELECT 1 FROM 記 o WHERE o.b = e.key AND NOT EXISTS (SELECT 1 FROM 覆う c WHERE c.b = o.b AND c.n = o.n)), 'true', 'false')) ORDER BY e.key)
  FROM 事, json_each(f, '$."崩れ"') e WHERE 段 = 'ふだんの見た目' HAVING count(*) > 0;

-- つぶれる: 幅がふだんのデータの 4 分の 3 より狭く、高さの違いが 1 割以内
CREATE VIEW 形(k, vw, bw, vh, bh) AS SELECT e.key,
  CASE e.value ->> 0 WHEN 'NaN' THEN NULL WHEN 'Infinity' THEN 9e999 WHEN '-Infinity' THEN -9e999 ELSE CAST(e.value ->> 0 AS REAL) END,
  CASE e.value ->> 1 WHEN 'NaN' THEN NULL WHEN 'Infinity' THEN 9e999 WHEN '-Infinity' THEN -9e999 ELSE CAST(e.value ->> 1 AS REAL) END,
  CASE e.value ->> 2 WHEN 'NaN' THEN NULL WHEN 'Infinity' THEN 9e999 WHEN '-Infinity' THEN -9e999 ELSE CAST(e.value ->> 2 AS REAL) END,
  CASE e.value ->> 3 WHEN 'NaN' THEN NULL WHEN 'Infinity' THEN 9e999 WHEN '-Infinity' THEN -9e999 ELSE CAST(e.value ->> 3 AS REAL) END
  FROM 事, json_each(f, '$."形"') e WHERE 段 = 'つぶれる';
INSERT INTO 答 SELECT json_group_array(json(iif(ifnull(vw < bw * 0.75 AND abs(vh - bh) <= bh * 0.1, 0), 'true', 'false')) ORDER BY k) FROM 形 HAVING count(*) > 0;

-- 値がないときの文字: ふだんのデータで読める文字があった要素で、まだ挙げていず、点検用のデータで読める文字も入れた値もない
INSERT INTO 答 SELECT json_group_array(json(iif(e.value ->> '$.had' AND NOT e.value ->> '$.got' AND NOT e.value ->> '$.word' AND NOT e.value ->> '$.known', 'true', 'false')) ORDER BY e.key)
  FROM 事, json_each(f, '$."字"') e WHERE 段 = '値がないときの文字' HAVING count(*) > 0;

-- 何も出ない: 0 件で消えた要素があり、代わりに出た文字がない
INSERT INTO 答 SELECT iif(f ->> '$."消えた数"' > 0 AND f ->> '$."増えた数"' = 0, 'true', 'false') FROM 事 WHERE 段 = '何も出ない';

-- 重さと、値によらない崩れか。切れる崩れで、どの記録も手がかりを持たなければ「気になる」。出た条件のすべてで、ふだんのデータにも出れば、値によらない
INSERT INTO 答 SELECT json_object(
  'weight', iif(f ->> '$.kind' = '切れる' AND NOT EXISTS (SELECT 1 FROM json_each(f, '$."記録"') WHERE value ->> '$.has'), '気になる', f ->> '$."重さ"'),
  'layout', json(iif(EXISTS (SELECT 1 FROM json_each(f, '$."記録"') o WHERE o.value ->> '$."条"' NOT IN
    (SELECT value ->> '$."条"' FROM json_each(f, '$."記録"') WHERE value ->> '$."ふだん"')), 'false', 'true')))
  FROM 事 WHERE 段 = '重さ';

-- 大きく崩れた行: 同じ条件のふだんのデータの崩れより 1px を超えて大きい
CREATE VIEW 量(k, a, top) AS SELECT e.key,
  CASE e.value WHEN 'NaN' THEN NULL WHEN 'Infinity' THEN 9e999 WHEN '-Infinity' THEN -9e999 ELSE CAST(e.value AS REAL) END,
  CASE f ->> '$."ふだん"' WHEN 'NaN' THEN NULL WHEN 'Infinity' THEN 9e999 WHEN '-Infinity' THEN -9e999 ELSE CAST(f ->> '$."ふだん"' AS REAL) END
  FROM 事, json_each(f, '$."行"') e WHERE 段 = '大きく崩れた行';
INSERT INTO 答 SELECT json_group_array(json(iif(ifnull(a > top + 1, 0), 'true', 'false')) ORDER BY k) FROM 量 HAVING count(*) > 0;

-- 1,000 件の上限を数えるか: 画面に出た行の数が数で、入れた行の配列がある(配列が null は材料がない時で、呼ぶ側が数える所で誤りにする)
INSERT INTO 答 SELECT iif(f ->> '$."型"' = 'number' AND (json_type(f, '$."配列"') = 'null' OR f ->> '$."配列"'), 'true', 'false') FROM 事 WHERE 段 = '上限の対象';

-- 1,000 件の上限: 画面に出た行が、入れた行より少ない
INSERT INTO 答 SELECT iif(ifnull(CASE f ->> '$."出た"' WHEN 'NaN' THEN NULL WHEN 'Infinity' THEN 9e999 WHEN '-Infinity' THEN -9e999 ELSE CAST(f ->> '$."出た"' AS REAL) END < f ->> '$."入れた"', 0), 'true', 'false')
  FROM 事 WHERE 段 = '上限';

CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', COALESCE((SELECT 中身 FROM 答 LIMIT 1), 'null');
-- ■ 止まりの文.sql
-- checking-ui-breakage のスクリプトの、止まる理由と次にすることの文と、失敗の文の行からの合否。段を値で、材料を事実(中身)で渡して judgeSync で動かす。
-- 呼ぶ側が持つ字(失敗の文、道)は、ここでは前と後の文だけを返し、呼ぶ側がそのまま挟む。照らし合わせに渡す字は、NUL とサロゲートを U+E000 に替えてある
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 事(段, f) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '段'), 中身 FROM ファイル WHERE 名前 = '事実';
-- project-parts.mjs の planRecord: 準備情報が JSON として読めないときは止める
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '準備情報', (f ->> '$."道"') || ' を JSON として読めない(' || (f ->> '$."行"') || ')', (f ->> '$."道"') || ' を JSON の形に直してから、もう一度実行する。', 2 FROM 事 WHERE 段 = '準備情報を読めない';
CREATE TABLE 答(n INTEGER, 中身 TEXT);

-- measure-breaks.js の readJson: JSON として読めないファイルは、読み取りの誤りの文で止める。終了コードは 2
INSERT INTO 答 SELECT 1, json_object('文', f ->> '$.msg', '終了', 2) FROM 事 WHERE 段 = 'JSON でない';

-- measure-breaks.js の captureStop: --capture の失敗の文から、止まり方を決める
CREATE VIEW 取得(m) AS SELECT f ->> '$.msg' FROM 事 WHERE 段 = '応答の取得';
INSERT INTO 答 SELECT 1, json_object('前', 'ログインの状態で画面を開けない(', '後', ')', '次', 'プロジェクトの E2E の準備(global setup)を実行して、ログインの状態のファイルを作り直してから、もう一度実行する。ログインの状態のファイルが「なし」のときは、プロジェクトの Playwright の設定の `storageState` にログインの状態のファイルを決めてから、もう一度実行する。') FROM 取得 WHERE instr(m, 'ログインの状態で画面を開けない');
INSERT INTO 答 SELECT 2, json_object('前', '', '後', '', '次', '開発サーバーと API のサーバーと開発 DB が動いているかと、依頼の文の URL が、その API を呼ぶ画面の URL かを確かめてから、もう一度実行する。') FROM 取得 WHERE instr(m, '秒で来ない');
INSERT INTO 答 SELECT 3, json_object('前', '', '後', '', '次', '開発 DB に、この画面が描く行を 1 件以上入れてから、もう一度実行する。') FROM 取得 WHERE instr(m, 'オブジェクトの配列がない');
INSERT INTO 答 SELECT 4, json_object('前', 'API の応答を取れない(', '後', ')', '次', (SELECT f ->> '$."ほか"' FROM 事)) FROM 取得;

-- measure-screen.js の passStop: 呼んだスクリプトの「理由: 」「ユーザーが次にすること: 」の最初の行を選ぶ。両方に続きの字があれば、その 2 行で止める
CREATE VIEW 渡行(n, 字) AS SELECT e.key, e.value FROM 事, json_each(f, '$."行"') e WHERE 段 = '呼んだ先の失敗';
CREATE VIEW 渡(理, 次) AS SELECT (SELECT min(n) FROM 渡行 WHERE substr(字, 1, 4) = '理由: '), (SELECT min(n) FROM 渡行 WHERE substr(字, 1, 13) = 'ユーザーが次にすること: ');
INSERT INTO 答 SELECT 1, json_object('理', 理, '次', 次) FROM 渡 WHERE (SELECT length(字) > 4 FROM 渡行 WHERE n = 理) AND (SELECT length(字) > 13 FROM 渡行 WHERE n = 次);

-- measure-screen.js の decideBreaks: 入れた行が DB に入らないか画面に出ないのは、アプリごとの作りの違いなので、合わせる
INSERT INTO 答 SELECT 1, 'true' FROM 事 WHERE 段 = '崩れの決定の失敗' AND regexp('^(DB が|画面に出た点検用の行が|点検用のデータの画面が描かれない)', f ->> '$.line');

-- measure-screen.js の fromStart: ブラウザ側と API を除いた点検の道は、DB でなければ止める
INSERT INTO 答 SELECT 1, json_object('前', '確定した入力の点検の道が「ブラウザ側」「API」「DB」のどれでもない(', '後', ')') FROM 事 WHERE 段 = '点検の道' AND f ->> '$.route' IS NOT 'DB';

-- measure-screen.js の fromHeadings: 項目にしない見出しの確かめの出力の「外れ:」「進展なし:」の行。あれば不合格
CREATE VIEW 出行(n, 字) AS SELECT e.key, e.value FROM 事, json_each(f, '$."行"') e WHERE 段 = '見出しの外れ';
INSERT INTO 答 SELECT 1, json_group_array(n ORDER BY 組, n) FROM (
  SELECT 1 AS 組, n FROM 出行 WHERE substr(字, 1, 3) = '外れ:' UNION ALL SELECT 2, n FROM 出行 WHERE substr(字, 1, 5) = '進展なし:') HAVING count(*) > 0;

-- measure-screen.js の readJson: 読めないか JSON でないときは、止めて終了コード 2。前と後の間に、呼ぶ側が誤りの文の 1 行目を挟む
INSERT INTO 答 SELECT 1, json_object('前', ' を読めない(', '後', ')', '次', 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。', '終了', 2) FROM 事 WHERE 段 = '記録を読めない';

-- measure-breaks.js の routeApi: 応答に行の配列がないときの外れの文。間に、呼ぶ側が道と場所を挟む
INSERT INTO 答 SELECT 1, json_object('前', ' の応答に、行の配列(場所: ', '後', ')がない', '本体', '応答そのもの') FROM 事 WHERE 段 = '応答の行がない' AND f ->> '$."無"';

-- measure-breaks.js の decide: 観点ごとの結果の種類。直す、決める、別の観点に記載、対象外、問題なしの順で決める
-- 画面に出た行が上限で少ない観点は、問題なしにせず「一部だけ点検」にする
INSERT INTO 答 SELECT 1, json_group_array(json_object('kind', iif(kind = '問題なし' AND 上限, '一部だけ点検', kind), 'n', n) ORDER BY k) FROM (
  SELECT e.key AS k, e.value ->> '$."上限"' AS 上限,
    CASE WHEN e.value ->> '$.f' THEN '直す' WHEN e.value ->> '$.d' THEN '決める' WHEN e.value ->> '$.e' THEN '別の観点に記載'
      WHEN e.value ->> '$.id' <> '画面の条件' AND (NOT e.value ->> '$.mine' OR e.value ->> '$.rej' = e.value ->> '$.mine') THEN '対象外' ELSE '問題なし' END AS kind,
    CASE WHEN e.value ->> '$.f' THEN e.value ->> '$.f' WHEN e.value ->> '$.d' THEN e.value ->> '$.d' WHEN e.value ->> '$.e' THEN e.value ->> '$.e'
      WHEN e.value ->> '$.id' <> '画面の条件' AND (NOT e.value ->> '$.mine' OR e.value ->> '$.rej' = e.value ->> '$.mine') THEN e.value ->> '$.rej' ELSE 0 END AS n
  FROM 事, json_each(f, '$."観点"') e WHERE 段 = '観点の結果') HAVING count(*) > 0;
-- take-photos.js の main: 画面写真を撮れないとき。前と後の間に、呼ぶ側が誤りの文の 1 行目を挟む
INSERT INTO 答 SELECT 1, json_object('前', '理由: 画面写真を撮れない(', '後', ')。' || char(10) || 'ユーザーが次にすること: 開発サーバーの URL を添えたときは、そのサーバーが動いているかを確かめてから、もう一度実行する。点検の道が「API」で、理由が「ログインの状態で画面を開けない」のときは、プロジェクトの E2E の準備(global setup)を実行して、ログインの状態のファイルを作り直してから、もう一度実行する。Claude Code の サンドボックス の中で「listen EPERM」か Chromium の起動の失敗が出るときは、同じコマンドを、コマンドを実行するツールの許可の確認でユーザーの承認を受けてから、サンドボックスの外で 1 回だけ実行する。' || char(10), '終了', 2) FROM 事 WHERE 段 = '写真を撮れない';

CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', COALESCE((SELECT 中身 FROM 答 ORDER BY n LIMIT 1), 'null');
-- ■ 測る設定の確かめ.sql
-- 測る設定の値の確かめ。measure-breaks.js の check、validModes、configFrom、buildConfig、writeConfig、scopeOf、readFacts が、段を値で、確かめる値を事実(中身)で渡して judgeSync で動かす
-- 段: 設定({c: 測る設定, DB の道})、道({opt: 引数の名前と値の組})、対象({all: target.json の中身, 絶対: {base, root}})、書く先({確定: confirmed-input.json のパス, 中身: その中身})、
--   項目({t: measure, 除く: [読まない項目]})、書く前({dir, opt, protocol, 絶対: {file, state, page, root, db}})、
--   引数({名: --config の引数の名前の並び, 対: どの名前にも値があるか, 先: 書く先のフォルダの引数})、範囲({候補: 設定と run の scope})、測った事実の有無({dir, 在})、測った事実の形({runs: runs の型})
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 事(段 TEXT, f TEXT);
INSERT INTO 事 SELECT (SELECT 値 FROM 値 WHERE 名前 = '段'), 中身 FROM ファイル WHERE 名前 = '事実';
CREATE TABLE 外(n INTEGER, 文 TEXT);

CREATE VIEW 字欄(欄) AS SELECT key FROM 事, json_each(f, '$.c') WHERE 段 = '設定' AND type = 'text' AND 刈る(value) <> '';
CREATE VIEW 設(c, db) AS SELECT f -> '$.c', f ->> '$."DB の道"' FROM 事 WHERE 段 = '設定';
INSERT INTO 外 SELECT 1, 'tools、outDir、values のどれかがない' FROM 設 WHERE (SELECT count(*) FROM 字欄 WHERE 欄 IN ('tools', 'outDir', 'values')) < 3;
INSERT INTO 外 SELECT 2, 'scope が空でない文字列でない' FROM 設 WHERE json_type(c, '$.scope') IS NOT NULL AND 'scope' NOT IN 字欄;
INSERT INTO 外 SELECT 3, 'api が、/ で始まる path を持つ url の設定でない' FROM 設 WHERE json_type(c, '$.api') IS NOT NULL
  AND NOT ifnull(json_type(c, '$.api.path') = 'text' AND regexp('^/[^?#\s]*$', c ->> '$.api.path') AND ifnull(json_type(c, '$.api.rows') = 'text', 1) AND 'url' IN 字欄, 0);
INSERT INTO 外 SELECT 4, 'storageState が空でない文字列でない' FROM 設 WHERE json_type(c, '$.storageState') IS NOT NULL AND 'storageState' NOT IN 字欄;
-- ブラウザの画面の大きさにできない値で測らないため
INSERT INTO 外 SELECT 5, 'actualWidth、maxWidth か height が整数でないか小さすぎる' FROM 設
  WHERE NOT ifnull(json_type(c, '$.actualWidth') = 'integer' AND c ->> '$.actualWidth' >= 320 AND json_type(c, '$.maxWidth') = 'integer' AND c ->> '$.maxWidth' >= 320 AND json_type(c, '$.height') = 'integer' AND c ->> '$.height' >= 200, 0);
INSERT INTO 外 SELECT 6, 'file が空でない文字列でない' FROM 設 WHERE json_type(c, '$.file') IS NOT NULL AND 'file' NOT IN 字欄;
INSERT INTO 外 SELECT 7, 'DB に入れる道の測る設定が、画面の名前 name も対象のファイルの名前 file も持たない' FROM 設 WHERE db AND NOT EXISTS (SELECT 1 FROM 字欄 WHERE 欄 IN ('url', 'page', 'name', 'file'));
INSERT INTO 外 SELECT 8, 'url と page のどちらか 1 つだけを持たない' FROM 設 WHERE NOT db AND ('url' IN 字欄) = ('page' IN 字欄);
INSERT INTO 外 SELECT 9, 'page を持つのに root がない' FROM 設 WHERE NOT db AND 'page' IN 字欄 AND 'root' NOT IN 字欄;

-- url、page、db のどれか 1 つの道。page は root と一緒、api は url と、storageState は api と、file は url と一緒
CREATE VIEW 引(o) AS SELECT f -> '$.opt' FROM 事 WHERE 段 IN ('道', '対象の道');
CREATE VIEW 道の良否(良) AS SELECT (json_type(o, '$."--url"') IS NOT NULL) + (json_type(o, '$."--page"') IS NOT NULL) + (json_type(o, '$."--db"') IS NOT NULL) = 1
  AND (json_type(o, '$."--page"') IS NULL) = (json_type(o, '$."--root"') IS NULL)
  AND NOT (json_type(o, '$."--api"') IS NOT NULL AND json_type(o, '$."--url"') IS NULL)
  AND NOT (json_type(o, '$."--storage-state"') IS NOT NULL AND json_type(o, '$."--api"') IS NULL)
  AND NOT (json_type(o, '$."--file"') IS NOT NULL AND json_type(o, '$."--url"') IS NULL) FROM 引;

INSERT INTO 外 SELECT 1, 'target.json がオブジェクトでない' FROM 事 WHERE 段 = '対象' AND json_type(f, '$.all') IS NOT 'object';
INSERT INTO 外 SELECT 2, 'target.json が、測る設定の値を持つ measure のオブジェクトを持たない' FROM 事 WHERE 段 = '対象' AND json_type(f, '$.all.measure') IS NOT 'object';
INSERT INTO 外 SELECT 3, 'target.json の measure が、worstCaseHtml と一緒に絶対パスの base と root を持たない' FROM 事 WHERE 段 = '対象' AND json_type(f, '$.all.measure.worstCaseHtml') = 'text' AND NOT (f ->> '$."絶対".base' AND f ->> '$."絶対".root');

INSERT INTO 外 SELECT 1, 'confirmed-input.json がない(' || (f ->> '$."確定"') || ')' FROM 事 WHERE 段 = '書く先' AND json_type(f, '$."中身"') IS NULL AND 実体(f ->> '$."確定"') IS NULL;
INSERT INTO 外 SELECT 2, 'confirmed-input.json の「書く先のパス」がない' FROM 事 WHERE 段 = '書く先' AND json_type(f, '$."中身"') IS NOT NULL
  AND NOT ifnull(json_type(f, '$."中身"."書く先のパス"') = 'text' AND f ->> '$."中身"."書く先のパス"' NOT IN ('', 'なし'), 0);

INSERT INTO 外 SELECT e.id, 'target.json の「' || e.key || '」が文字列か整数でない' FROM 事, json_each(f, '$.t') e
  WHERE 段 = '項目' AND e.key IN ('url', 'page', 'root', 'db', 'file', 'api', 'storageState', 'width', 'maxWidth', 'scope') AND e.key NOT IN (SELECT value FROM json_each(f, '$."除く"'))
    AND e.type NOT IN ('null', 'text', 'integer') AND NOT (e.type = 'real' AND e.value = CAST(e.value AS INTEGER));

-- 書く前: URL として読めないとき(protocol が null)は、url の道の確かめをしない(呼ぶ側が URL の誤りで止まる)
CREATE VIEW 前(dir, o, p, a) AS SELECT f ->> '$.dir', f -> '$.opt', f ->> '$.protocol', f -> '$."絶対"' FROM 事 WHERE 段 = '書く前';
INSERT INTO 外 SELECT 1, dir || ' がフォルダでない' FROM 前 WHERE NOT フォルダか(dir);
CREATE VIEW 通る(o, a) AS SELECT o, a FROM 前 WHERE json_type(o, '$."--url"') IS NULL OR p IS NOT NULL;
CREATE VIEW U(o, a) AS SELECT o, a FROM 通る WHERE json_type(o, '$."--url"') IS NOT NULL;
INSERT INTO 外 SELECT 2, '--url が http か https の URL でない' FROM 前 WHERE json_type(o, '$."--url"') IS NOT NULL AND p NOT IN ('http:', 'https:');
INSERT INTO 外 SELECT 3, '--file が絶対パスのファイルでない' FROM U WHERE json_type(o, '$."--file"') IS NOT NULL AND NOT (a ->> '$.file' AND ファイルか(o ->> '$."--file"'));
-- クエリのない、/ で始まる path だけを応答の待ち先にするため
INSERT INTO 外 SELECT 4, '--api が、/ で始まるクエリのない path でない' FROM U WHERE json_type(o, '$."--api"') IS NOT NULL AND NOT regexp('^/[^?#\s]*$', o ->> '$."--api"');
INSERT INTO 外 SELECT 5, '--storage-state が絶対パスのファイルでない' FROM U WHERE json_type(o, '$."--storage-state"') IS NOT NULL AND NOT (a ->> '$.state' AND ファイルか(o ->> '$."--storage-state"'));
CREATE VIEW G(o, a) AS SELECT o, a FROM 通る WHERE json_type(o, '$."--url"') IS NULL AND json_type(o, '$."--page"') IS NOT NULL;
INSERT INTO 外 SELECT 2, '--page と --root が絶対パスでない' FROM G WHERE NOT (a ->> '$.page' AND a ->> '$.root');
INSERT INTO 外 SELECT 3, '--root がフォルダでない' FROM G WHERE NOT フォルダか(o ->> '$."--root"');
INSERT INTO 外 SELECT 4, '--page がファイルでない' FROM G WHERE NOT ファイルか(o ->> '$."--page"');
CREATE VIEW 中(root, page) AS SELECT rtrim(実体(o ->> '$."--root"'), '/') || '/', 実体(o ->> '$."--page"') FROM G;
INSERT INTO 外 SELECT 5, '--page が --root の外にある' FROM 中 WHERE substr(page, 1, length(root)) <> root OR substr(page, length(root) + 1) = '' OR substr(page, length(root) + 1, 2) = '..';
CREATE VIEW D(o, a) AS SELECT o, a FROM 通る WHERE json_type(o, '$."--url"') IS NULL AND json_type(o, '$."--page"') IS NULL;
INSERT INTO 外 SELECT 2, '--db の対象が絶対パスのファイルでない' FROM D WHERE NOT ifnull(a ->> '$.db' AND 実体(o ->> '$."--db"') IS NOT NULL, 0);
INSERT INTO 外 SELECT 3, 'DB の道の対象がフォルダ' FROM D WHERE NOT ファイルか(o ->> '$."--db"');
INSERT INTO 外 SELECT 6, 'scope が空' FROM 通る WHERE json_type(o, '$."--scope"') IS NOT NULL AND 刈る(o ->> '$."--scope"') = '';
INSERT INTO 外 SELECT 7 + e.key, e.value || ' が整数でない' FROM 通る, json_each('["--width","--max-width"]') e
  WHERE json_type(o, '$."' || e.value || '"') IS NOT NULL AND NOT regexp('^\d+$', o ->> ('$."' || e.value || '"'));

-- --config の引数の組: 名前は決まった物で重ならず、どれも値を持ち、書く先のフォルダが -- で始まらない
CREATE VIEW 引数の良否(良) AS SELECT f ->> '$."対"' AND f ->> '$."先"' IS NOT NULL AND substr(f ->> '$."先"', 1, 2) <> '--'
  AND NOT EXISTS (SELECT 1 FROM json_each(f, '$."名"') WHERE value IS NULL OR value NOT IN ('--url', '--page', '--root', '--db', '--file', '--api', '--storage-state', '--width', '--max-width'))
  AND (SELECT count(*) = count(DISTINCT value) FROM json_each(f, '$."名"')) FROM 事 WHERE 段 = '引数';

-- 測った結果の点検する範囲は、空でない字を出た順に 1 つずつ数える
CREATE VIEW 範(順, 字) AS SELECT min(e.key), e.value FROM 事, json_each(f, '$."候補"') e WHERE 段 = '範囲' AND e.type = 'text' AND 刈る(e.value) <> '' GROUP BY e.value;
INSERT INTO 外 SELECT 1, '設定ごとに点検する範囲が違う(' || (SELECT group_concat(字, ' と ' ORDER BY 順) FROM 範) || ')' WHERE (SELECT count(*) FROM 範) > 1;

INSERT INTO 外 SELECT 1, (f ->> '$.dir') || ' に facts.json がない' FROM 事 WHERE 段 = '測った事実の有無' AND NOT f ->> '$."在"';
INSERT INTO 外 SELECT 1, 'facts.json が runs の配列を持たない' FROM 事 WHERE 段 = '測った事実の形' AND f ->> '$.runs' <> '[object Array]';

-- openPage: 状態の行の配列、開いた応答、ログインで移されていないか
INSERT INTO 外 SELECT 1, 'values.json の sets に ' || (f ->> '$.state') || ' の行の配列がない' FROM 事 WHERE 段 = '状態の行' AND NOT f ->> '$."在"';
INSERT INTO 外 SELECT 1, (f ->> '$.url') || ' を開けない(HTTP ' || (f ->> '$.status') || ')' FROM 事 WHERE 段 = '開いた応答' AND NOT f ->> '$."良"';
INSERT INTO 外 SELECT 1, 'ログインの状態で画面を開けない(' || (f ->> '$.url') || ' に移った)' FROM 事 WHERE 段 = '開いた先' AND NOT f ->> '$."同じ"';

-- capture: 測る設定の api と url、開いた応答、当たる応答、JSON、行の配列
INSERT INTO 外 SELECT 1, '測る設定に api がない(--config に --api を付けて書き直す)' FROM 事 WHERE 段 = '取得の設定' AND NOT f ->> '$."在"';
INSERT INTO 外 SELECT 1, (f ->> '$.path') || ' に当たる応答が ' || (f ->> '$."秒"') || ' 秒で来ない' FROM 事 WHERE 段 = '応答の到着' AND NOT f ->> '$."来た"';
INSERT INTO 外 SELECT 1, (f ->> '$.path') || ' の応答が HTTP ' || (f ->> '$.status') FROM 事 WHERE 段 = '応答の状態' AND NOT f ->> '$."良"';
INSERT INTO 外 SELECT 1, (f ->> '$.path') || ' の応答が JSON でない' FROM 事 WHERE 段 = '応答の形' AND NOT f ->> '$."読めた"';
INSERT INTO 外 SELECT 1, (f ->> '$.path') || ' の応答に、オブジェクトの配列がない(行が 1 件もないときも含む)' FROM 事 WHERE 段 = '応答の行の配列' AND NOT f ->> '$."在"';

-- withPages: api の設定は、行の配列の場所 rows を持つ
INSERT INTO 外 SELECT 1, '測る設定に api.rows がない(--capture を先に実行する)' FROM 事 WHERE 段 = '行の場所' AND f ->> '$."有"' AND f ->> '$."型"' <> 'string';

-- configFrom: target.json の項目の組
INSERT INTO 外 SELECT 1, 'target.json の項目の組が、--config の引数の組(url か page と root か db のどれか 1 つの道。api は url と、storageState は api と、file は url と一緒)でない'
  FROM 事 WHERE 段 = '対象の道' AND NOT ifnull((SELECT 良 FROM 道の良否), 0);

-- decide: 描けない文字があれば、崩れを決めない
INSERT INTO 外 SELECT 1, '描けない文字: ' || (f ->> '$."字"') FROM 事 WHERE 段 = '描けない文字' AND f ->> '$."数"' > 0;

-- decideScope: 点検用の行の値の文字を持つ要素が 1 つもなければ、描かれないとして止める
INSERT INTO 外 SELECT 1, '点検用のデータの画面が描かれない(' || iif(f ->> '$."誤りの数"' > 0, f ->> '$."誤り"', '点検用の行の値の文字が、ふだんの幅の画面に 1 つも出ていない') || ')' FROM 事 WHERE 段 = '点検用の描画' AND f ->> '$."数"' = 0;

-- 応答の形の外れは終了コード 2。「段」がほかの値のときの終了コードは、呼ぶ側の使い方のまま
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 文, '', iif((SELECT 段 FROM 事) = '応答の形', 2, 1) FROM 外 ORDER BY n;
CREATE VIEW 出す物(名前, 中身) AS SELECT '道', iif(ifnull((SELECT 良 FROM 道の良否), 0), 'true', 'false')
  UNION ALL SELECT '引数', iif(ifnull((SELECT 良 FROM 引数の良否), 0), 'true', 'false')
  UNION ALL SELECT '範囲', json_quote((SELECT 字 FROM 範 ORDER BY 順 LIMIT 1));
