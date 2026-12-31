-- step 4-1: ルールの文書 1 件の候補の文を、assets/文の振り分けの表.json の 2 つの表で振り分けの案に分けて、一時フォルダの 振り分け-<番号>.json に書く(AI は振り分けを決めない)。案が選べる振り分けにあることは、書く前に references/文の振り分け.schema.json の選択肢で確かめる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/classify-sentences.sql --確かめ rule=../references/ルールの文書の読み取り.schema.json:決まり/形だけ.sql 一時:=<一時フォルダ> 番号:=<番号> "rule=<一時フォルダ>/rule-<番号>.json"
-- 終了コード: 0 は書いた。2 は呼び出しの誤りか、表か rule-<番号>.json か先の振り分けを読めないか、書けない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW a AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp, ifnull((SELECT 値 FROM 値 WHERE 名前 = '番号'), '') AS num,
  (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/assets/文の振り分けの表.json' AS 表の道;
CREATE VIEW 呼び誤り(x) AS SELECT 1 FROM a WHERE tmp = '' OR NOT regexp('^\d+$', num)
  OR (SELECT count(*) FROM 値 WHERE 名前 = 'ruleのパス') <> 1
  OR EXISTS(SELECT 1 FROM 値 WHERE 名前 NOT IN ('一時', '番号', 'スキルのフォルダ', 'ruleのパス', 'ruleの整形', 'ruleの誤り'));
CREATE VIEW 表(j) AS SELECT 読み解く(全文(表の道)) FROM a;
CREATE VIEW 行(i, 順, 条件, 値, 案) AS SELECT key, value ->> '$."順"', value ->> '$."条件"', value -> '$."値"', value ->> '$."案"' FROM 表, json_each(j, '$."振り分けの表"');
CREATE VIEW 節(i, 節, 語) AS SELECT key, value ->> '$."節"', value -> '$."当たる語"' FROM 表, json_each(j, '$."節の語の表"');
-- 先に読んだ振り分け(番号の小さい順)
CREATE VIEW 先の名(m, 道) AS SELECT CAST(substr(value, 6, length(value) - 10) AS INTEGER), rtrim(tmp, '/') || '/' || value
  FROM a, json_each(一覧(tmp, 0)) WHERE regexp('^振り分け-\d+\.json$', value) AND CAST(substr(value, 6, length(value) - 10) AS INTEGER) < CAST(num AS INTEGER);
CREATE VIEW 先の中身(m, 道, j) AS SELECT m, 道, 読み解く(全文(道)) FROM 先の名;
CREATE VIEW 先の誤り(m, why) AS
  SELECT m, 名前(道) || ' が、形のファイルと合わない(JSON として読めない)' FROM 先の中身 WHERE j IS NULL
  UNION ALL SELECT m, 名前(道) || ' が、形のファイルと合わない(/文: 配列でない)' FROM 先の中身 WHERE j IS NOT NULL AND ifnull(json_type(j, '$."文"'), '') <> 'array'
  UNION ALL SELECT m, 名前(道) || ' が、形のファイルと合わない(/文/' || v.key || ': 欄の抜けか型の違いがある)' FROM 先の中身, json_each(j, '$."文"') v
    WHERE json_type(j, '$."文"') = 'array' AND CASE WHEN v.type <> 'object' THEN 1 ELSE
      ifnull(json_type(v.value, '$."番号"'), '') <> 'integer' OR ifnull(json_type(v.value, '$.text'), '') <> 'text' OR ifnull(json_type(v.value, '$."順"'), '') <> 'integer'
      OR ifnull(json_type(v.value, '$."重複元"'), '') NOT IN ('null', 'object') END;
-- 重複を見分けるための、空白、記号、句読点を除いた文字。4.5 と 45、-1 と 1、3 以上の印のように、数の意味を変える小数点、負の号、不等号は、消えない印(1 から 6 の番号の字)に替えて残す
CREATE TABLE 文(i INTEGER, c TEXT, text TEXT, weight TEXT, 見出し行 INTEGER, 表 INTEGER);
INSERT INTO 文 SELECT v.key, v.value, v.value ->> '$.text', ifnull(v.value ->> '$.weight', ''),
  ifnull(v.value ->> '$."見出し行"', 0) NOT IN (0, ''), ifnull(v.value ->> '$."表"', 0) NOT IN (0, '')
  FROM ファイル f, json_each(f.中身, '$.candidates') v WHERE f.名前 = 'rule';
CREATE INDEX 文の索引 ON 文(i);
CREATE VIEW 全部の字(s) AS SELECT text FROM 文 UNION SELECT v.value ->> '$.text' FROM 先の中身, json_each(j, '$."文"') v WHERE v.type = 'object';
CREATE TABLE 鍵の表(s TEXT, k TEXT);
INSERT INTO 鍵の表   WITH t1 AS (SELECT s, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(s, '^\s*(?:[-*+]|\d+\.)\s+'))) AS k FROM 全部の字),
  t2 AS (SELECT s, (SELECT group_concat(value, char(1) ORDER BY key) FROM json_each(分ける(k, '(?<=\d)\.(?=\d)'))) AS k FROM t1),
  t3 AS (SELECT s, (SELECT group_concat(value, char(2) ORDER BY key) FROM json_each(分ける(k, '[-−](?=\d)'))) AS k FROM t2),
  t4 AS (SELECT s, (SELECT group_concat(value, char(3) ORDER BY key) FROM json_each(分ける(k, '>=|≥'))) AS k FROM t3),
  t5 AS (SELECT s, (SELECT group_concat(value, char(4) ORDER BY key) FROM json_each(分ける(k, '<=|≤'))) AS k FROM t4),
  t6 AS (SELECT s, (SELECT group_concat(value, char(5) ORDER BY key) FROM json_each(分ける(k, '>'))) AS k FROM t5),
  t7 AS (SELECT s, (SELECT group_concat(value, char(6) ORDER BY key) FROM json_each(分ける(k, '<'))) AS k FROM t6)
  SELECT s, ifnull((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(k, '[^\p{L}\p{N}\u0001-\u0006]'))), '') FROM t7;
CREATE INDEX 鍵の表の索引 ON 鍵の表(s);
-- 「0 件」と「0件」を同じに見るため、空白を除き、英字の大文字と小文字をそろえる
CREATE VIEW 語の元(s) AS SELECT text FROM 文
  UNION SELECT h.value FROM 文, json_each(c, '$."見出し"') h
  UNION SELECT w.value FROM 行, json_each(値) w WHERE 条件 = '画面の外'
  UNION SELECT w.value FROM 節, json_each(語) w;
CREATE TABLE 平(s TEXT, f TEXT);
INSERT INTO 平 SELECT s, lower(ifnull((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(s, '\s+'))), '')) FROM 語の元;
CREATE INDEX 平の索引 ON 平(s);
-- 文末の形を見るため、強調とコードの記号を外し、後ろの記号、句読点、丸括弧の注記を外す
CREATE TABLE 文末の元(i INTEGER, t TEXT);
INSERT INTO 文末の元 SELECT i, 刈る((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(
  CASE WHEN 表 THEN ifnull((SELECT 刈る(value) FROM json_each(分ける(text, '\|')) WHERE 刈る(value) <> '' ORDER BY key DESC LIMIT 1), '') ELSE text END, '\*\*|__|`')))) FROM 文;
CREATE INDEX 文末の元の索引 ON 文末の元(i);
CREATE TABLE 文末(i INTEGER, t TEXT);
INSERT INTO 文末 WITH RECURSIVE r(i, t, n) AS (
  SELECT i, t, 0 FROM 文末の元
  UNION ALL SELECT i, ifnull(ifnull(分ける(ifnull(分ける(t, '[\s|。．.、,!?！？:：」』】\]]+$') ->> '$[0]', ''), '[(（][^()（）]*[)）]$') ->> '$[0]', ''), ''), n + 1 FROM r
    WHERE t <> ifnull(分ける(ifnull(分ける(t, '[\s|。．.、,!?！？:：」』】\]]+$') ->> '$[0]', ''), '[(（][^()（）]*[)）]$') ->> '$[0]', ''))
  SELECT i, t FROM r WHERE n = (SELECT max(n) FROM r x WHERE x.i = r.i);
CREATE INDEX 文末の索引 ON 文末(i);
-- 先に読んだ文(番号の小さい文書から)と、この文書の見出しでない文。同じ鍵の最初の 1 件が重複元になる
CREATE TABLE 覚え(k TEXT, 段 INTEGER, m INTEGER, i INTEGER, doc INTEGER, 番号 INTEGER);
INSERT INTO 覚え   SELECT 鍵の表.k, 0, 先の中身.m, v.key, 先の中身.m, v.value ->> '$."番号"' FROM 先の中身, json_each(j, '$."文"') v JOIN 鍵の表 ON 鍵の表.s = v.value ->> '$.text'
    WHERE v.value ->> '$."重複元"' IS NULL AND v.value ->> '$."順"' <> 0
  UNION ALL SELECT 鍵の表.k, 1, 0, 文.i, CAST(num AS INTEGER), 文.c ->> '$."番号"' FROM a, 文 JOIN 鍵の表 ON 鍵の表.s = 文.text WHERE NOT 見出し行;
CREATE INDEX 覚えの索引 ON 覚え(k, 段, m, i);
CREATE TABLE 重複(i INTEGER, doc INTEGER, 番号 INTEGER);
INSERT INTO 重複 SELECT 文.i, o.doc, o.番号 FROM 文 JOIN 鍵の表 ON 鍵の表.s = 文.text
  JOIN 覚え o ON o.rowid = (SELECT rowid FROM 覚え WHERE k = 鍵の表.k ORDER BY 段, m, i LIMIT 1) AND (o.段 = 0 OR o.i < 文.i);
CREATE INDEX 重複の索引 ON 重複(i);
CREATE TABLE 節の当たり(i INTEGER, 節 TEXT);
INSERT INTO 節の当たり SELECT i, 節 FROM (
  SELECT t.i, 節.節, row_number() OVER (PARTITION BY t.i ORDER BY t.n, 節.i) AS r
  FROM (SELECT i, 0 AS n, text AS s FROM 文 UNION ALL SELECT i, h.key + 1, h.value FROM 文, json_each(c, '$."見出し"') h) t
  JOIN 平 ON 平.s = t.s JOIN 節 ON EXISTS(SELECT 1 FROM json_each(節.語) w JOIN 平 wf ON wf.s = w.value WHERE instr(平.f, wf.f) > 0)) WHERE r = 1;
CREATE INDEX 節の当たりの索引 ON 節の当たり(i);
-- 表の上の行から見て、最初に当たった行
CREATE TABLE 当たり(i INTEGER, r INTEGER);
INSERT INTO 当たり SELECT 文.i, min(行.i) FROM 文, 行 LEFT JOIN 文末 ON 文末.i = 文.i WHERE CASE 行.条件
  WHEN '見出しの行' THEN 文.見出し行
  WHEN '重複' THEN length((SELECT k FROM 鍵の表 WHERE s = 文.text)) >= CAST(行.値 ->> '$[0]' AS INTEGER) AND EXISTS(SELECT 1 FROM 重複 WHERE 重複.i = 文.i)
  WHEN '点検の問い' THEN 文.weight = '' AND EXISTS(SELECT 1 FROM json_each(行.値) w WHERE substr(文末.t, -length(w.value)) = w.value)
  WHEN '画面の外' THEN EXISTS(SELECT 1 FROM json_each(行.値) w JOIN 平 wf ON wf.s = w.value JOIN 平 tf ON tf.s = 文.text WHERE instr(tf.f, wf.f) > 0)
  WHEN '背景' THEN 文.weight = '' AND NOT 文.表 AND (EXISTS(SELECT 1 FROM json_each(行.値) w WHERE substr(文末.t, -length(w.value)) = w.value)
    -- 「です」は文末が「す」だが動詞でないので、先に外す
    OR NOT (regexp('(ない|こと)$', 文末.t) OR (regexp('[うくぐすつぬぶむる]$', 文末.t) AND NOT regexp('です$', 文末.t))))
  WHEN '節の語' THEN EXISTS(SELECT 1 FROM 節の当たり n WHERE n.i = 文.i)
  WHEN '決まらない' THEN 1 ELSE 0 END GROUP BY 文.i;
CREATE INDEX 当たりの索引 ON 当たり(i);
CREATE TABLE 結果(i INTEGER, j TEXT, 案 INTEGER, 重複 INTEGER);
INSERT INTO 結果 SELECT 文.i,
  json_object('番号', c -> '$."番号"', 'file', c ->> '$.file', 'line', c -> '$.line', 'text', 文.text, 'weight', 文.weight, '決まりの対象', ifnull(c ->> '$."決まりの対象"', ''),
    '案', CASE 行.条件 WHEN '重複' THEN NULL WHEN '節の語' THEN '規則: ' || (SELECT 節 FROM 節の当たり n WHERE n.i = 文.i) WHEN '決まらない' THEN '保留' ELSE 行.案 END,
    '順', 行.順, '重複元', CASE WHEN 行.条件 = '重複' THEN json((SELECT json_object('doc', doc, '番号', 番号) FROM 重複 WHERE 重複.i = 文.i)) END),
  CASE 行.条件 WHEN '決まらない' THEN 1 ELSE 0 END, 行.条件 = '重複'
  FROM 文 JOIN 当たり ON 当たり.i = 文.i JOIN 行 ON 行.i = 当たり.r;
CREATE INDEX 結果の索引 ON 結果(i);
CREATE VIEW できない(順, why) AS
  SELECT 1, CASE WHEN NOT 在るか((SELECT 値 FROM 値 WHERE 名前 = 'ruleのパス')) THEN 'rule-' || CAST(num AS INTEGER) || '.json がない'
    WHEN EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'ruleの誤り') THEN 'rule-' || CAST(num AS INTEGER) || '.json が、形のファイルと合わない(JSON として読めない)'
    ELSE 'rule-' || CAST(num AS INTEGER) || '.json が、形のファイルと合わない(' || (SELECT group_concat(replace(value, '中身 の ', ''), '。' ORDER BY key) FROM ファイル x, json_each(x.中身) WHERE x.名前 = 'ruleの外れ' AND key < 5) || ')' END
    FROM a WHERE NOT 在るか((SELECT 値 FROM 値 WHERE 名前 = 'ruleのパス')) OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'ruleの誤り') OR EXISTS(SELECT 1 FROM ファイル x, json_each(x.中身) WHERE x.名前 = 'ruleの外れ')
  UNION ALL SELECT 2, why FROM (SELECT why FROM 先の誤り ORDER BY m LIMIT 1)
  UNION ALL SELECT 0, '文の振り分けの表.json が、形のファイルと合わない' FROM 表 WHERE j IS NULL OR NOT EXISTS(SELECT 1 FROM 節)
    OR NOT EXISTS(SELECT 1 FROM 行 WHERE 条件 = '決まらない') OR EXISTS(SELECT 1 FROM 行 WHERE 条件 NOT IN ('見出しの行', '重複', '点検の問い', '画面の外', '背景', '節の語', '決まらない'));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/classify-sentences.sql の引数の形が違う。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/順に動かす.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/順に動かす.json" read-rule-documents "<プロジェクトのフォルダ>" "<一時フォルダのパス>" "<ルールの場所>"... の形で、もう一度実行する。', 2 FROM 呼び誤り
  UNION ALL SELECT '入力', '文の振り分けができない(' || why || ')。', 'スキルのフォルダの assets/文の振り分けの表.json と、一時フォルダの rule-<番号>.json を確かめてから、もう一度実行する。', 2
    FROM (SELECT why FROM できない ORDER BY 順 LIMIT 1) WHERE NOT EXISTS(SELECT 1 FROM 呼び誤り);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', rtrim(tmp, '/') || '/振り分け-' || CAST(num AS INTEGER) || '.json', 'json', json_object('文', json((SELECT json_group_array(json(j)) FROM (SELECT j FROM 結果 ORDER BY i)))), '形', '../references/文の振り分け.schema.json')) FROM a
  UNION ALL SELECT '形の外れ', json_object('理由', '文の振り分けができない(振り分け-の形の外れ: {最初})。', '次', 'スキルのフォルダの assets/文の振り分けの表.json と、一時フォルダの rule-<番号>.json を確かめてから、もう一度実行する。')
  UNION ALL SELECT '書けない', json_object('理由', '文の振り分けができない({先} を書けない)。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_array(json_object('文', (SELECT count(*) FROM 結果), '決まらない', (SELECT count(*) FROM 結果 WHERE 案), '重複', (SELECT count(*) FROM 結果 WHERE 重複)) || '');
