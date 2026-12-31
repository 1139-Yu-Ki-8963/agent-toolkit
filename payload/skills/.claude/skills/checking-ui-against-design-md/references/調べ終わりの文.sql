-- step 8-6: 調べ終わりの文(指摘が 1 件以上、0 件、調べ直し)を作って出す。表示の行の決まりは assets/手順の進め方/調べ終わりの文の表示.md
-- 呼び方: node ../共通/scripts/shared/書き出す.mjs ../references/調べ終わりの文.sql 一時:=<一時フォルダのパス>
-- 先に: 表示の決まり.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 一 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '一時') AS 一時;
CREATE TABLE 入 AS SELECT 読み解く(全文(一時 || '/確定した入力.json')) AS v FROM 一;
CREATE TABLE 回 AS SELECT ifnull(v ->> '$."調べ直しか"' = '調べ直し', 0) AS 再, v ->> CASE WHEN v ->> '$."調べ直しか"' = '調べ直し' THEN '$."書く先のフォルダ"' ELSE '$."結果のフォルダ"' END AS 所 FROM 入;
CREATE TABLE 路 AS SELECT 再, 所,
  CASE WHEN substr(所, 1, 1) = '/' THEN 基準内(所 || '/' || CASE WHEN 再 THEN '調べ直しの結果.json' ELSE '指摘の一覧.json' END) ELSE 所 || '/' || CASE WHEN 再 THEN '調べ直しの結果.json' ELSE '指摘の一覧.json' END END AS 一覧,
  CASE WHEN substr(所, 1, 1) = '/' THEN 基準内(所 || '/' || CASE WHEN 再 THEN '調べ直しの結果.html' ELSE '指摘の一覧.html' END) ELSE 所 || '/' || CASE WHEN 再 THEN '調べ直しの結果.html' ELSE '指摘の一覧.html' END END AS html
  FROM 回;
CREATE TABLE 一覧 AS SELECT 読み解く(全文(一覧)) AS v FROM 路;
CREATE TABLE 権限 AS SELECT 一時 || '/画面の権限.json' AS 路, 在るか(一時 || '/画面の権限.json') AS 有, 読み解く(全文(一時 || '/画面の権限.json')) AS v FROM 一;

-- 表示の名前は、表示の決め方.sql と同じ 表示の決まり.sql が決める
INSERT INTO 表示の事実 SELECT j.key, ifnull(j.value ->> '$.properties."直さない記録との照合"', ''), ifnull(j.value ->> '$.properties."前の回との比較"', ''),
    ifnull(json_type(j.value, '$.properties."直しで書き換えた行"') = 'true', 0), ifnull(json_type(j.value, '$.properties."範囲の外"') = 'true', 0),
    ifnull(json_type(j.value, '$.properties."規則が消えた"') = 'true', 0), ifnull(json_type(j.value, '$.properties."直した記録にある"') = 'true', 0)
  FROM 一覧, json_each(一覧.v, '$.runs[0].results') j;
CREATE TABLE 指 AS
  WITH r AS (SELECT j.key AS i, j.value AS r, j.value -> '$.properties' AS p FROM 一覧, json_each(一覧.v, '$.runs[0].results') j)
  SELECT i, p ->> '$.number' AS 番号, p ->> '$."重さ"' AS 重さ, r ->> '$.message.text' AS 問題文,
    ifnull(r ->> '$.locations[0].physicalLocation.artifactLocation.uri', '') AS ファイル,
    CASE WHEN json_type(r, '$.locations[0].physicalLocation.region.startLine') = 'integer' THEN r ->> '$.locations[0].physicalLocation.region.startLine' ELSE 0 END AS 行,
    ifnull(p ->> '$."画面".url', '') AS url,
    (SELECT 表示 FROM 表示の名前 n WHERE n.i = r.i) AS 表示,
    ifnull(json_type(p, '$.decision_needed') = 'true', 0) AS 決,
    CASE WHEN json_type(p, '$.fix_after') = 'array' THEN p -> '$.fix_after' ELSE json_array(p ->> '$.fix_after') END AS 案,
    p ->> '$."勧める案"' AS 勧, 刈る(ifnull(p ->> '$."勧める理由"', '')) AS 理由
  FROM r;
CREATE TABLE 場 AS SELECT i, CASE WHEN ファイル <> '' THEN ファイル || ':' || 行 ELSE url END AS 場所 FROM 指;
CREATE TABLE 選べる AS SELECT * FROM 指 WHERE 表示 IN ('残っている', '新しく出た(直しで書き換えた行)', '新しく出た(書き換えていない行)');

-- 案の文: 改行と前後の空白を 1 つの空白にし、値の中のバッククォートの並びより 1 つ長い並びで囲む
CREATE TABLE 案文 AS SELECT i, k, ifnull((SELECT max(length(value)) FROM json_each(全部の語('(`+)', s))), 0) AS n, s FROM
  (SELECT 指.i AS i, o.key AS k, 刈る((SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(o.value, '\s*\r?\n\s*')))) AS s FROM 指, json_each(指.案) o);
CREATE TABLE 案行 AS SELECT i, group_concat('案 ' || (k + 1) || ': ' || CASE WHEN n = 0 THEN '`' || s || '`' ELSE replace(hex(zeroblob(n + 1)), '00', '`') || ' ' || s || ' ' || replace(hex(zeroblob(n + 1)), '00', '`') END || '。', '' ORDER BY k) AS 文 FROM 案文 GROUP BY i;

CREATE TABLE 性 AS SELECT v ->> '$.runs[0].properties' AS p, ifnull(json_array_length(v, '$.runs[0].properties."直し方の案を出せなかった箇所"'), 0) AS 出せない,
  ifnull(json_array_length(v, '$.runs[0].properties."DESIGN.md の形に合わない点"'), 0) AS 形, ifnull(json_array_length(v, '$.runs[0].properties."画面で確かめていない規則"'), 0) AS 未 FROM 一覧;
CREATE TABLE 不明行 AS SELECT '利用者を決められず、ログインできる利用者を順に開いた画面: ' || group_concat(ifnull(s.value ->> '$."画面のパス"', ''), '、' ORDER BY s.key) AS 文 FROM 権限, json_each(権限.v, '$."決まらない画面"') s WHERE 権限.有 HAVING count(*) > 0;

CREATE TABLE 行(順 INTEGER, 小 INTEGER, 文 TEXT);
-- 調べ直し
INSERT INTO 行 SELECT 1, 0, '調べ直しました。結果の HTML: ' || html FROM 路 WHERE 再;
INSERT INTO 行 SELECT 2, 0, '直った: ' || ifnull((SELECT group_concat(番号, '、' ORDER BY i) FROM 指 WHERE 表示 = '直った'), 'なし') FROM 路 WHERE 再;
INSERT INTO 行 SELECT 3, 0, '直ったに入れなかった: 範囲の外 ' || ifnull((SELECT group_concat(番号, '、' ORDER BY i) FROM 指 WHERE 表示 = '範囲の外'), 'なし')
  || '、直さないと決めた ' || ifnull((SELECT group_concat(番号, '、' ORDER BY i) FROM 指 WHERE 表示 = '直さないと決めた'), 'なし')
  || '、規則が消えた ' || ifnull((SELECT group_concat(番号, '、' ORDER BY i) FROM 指 WHERE 表示 = '規則が消えた'), 'なし') FROM 路 WHERE 再;
INSERT INTO 行 SELECT 4, 0, '直さないと決めた箇所への、別の決まりの指摘: ' || ifnull((SELECT group_concat(番号, '、' ORDER BY i) FROM 指 WHERE 表示 = '直さないと決めた箇所への、別の決まりの指摘'), 'なし') FROM 路 WHERE 再;
INSERT INTO 行 SELECT g.順, 指.i, g.名 || ': ' || 指.番号 || '. ' || 場.場所 || ' ' || 指.問題文
  FROM 路, (SELECT 5 AS 順, '新しく出た(直しで書き換えた行)' AS 名 UNION ALL SELECT 6, '新しく出た(書き換えていない行)') g JOIN 指 ON 指.表示 = g.名 JOIN 場 ON 場.i = 指.i WHERE 路.再;
INSERT INTO 行 SELECT g.順, 0, g.名 || ': なし' FROM 路, (SELECT 5 AS 順, '新しく出た(直しで書き換えた行)' AS 名 UNION ALL SELECT 6, '新しく出た(書き換えていない行)') g WHERE 路.再 AND NOT EXISTS (SELECT 1 FROM 指 WHERE 表示 = g.名);
INSERT INTO 行 SELECT 7, 0, '残り: ' || (SELECT count(*) FROM 選べる) || ' 件' FROM 路 WHERE 再;
INSERT INTO 行 SELECT 8, 0, 文 FROM 不明行, 路 WHERE 再;
INSERT INTO 行 SELECT 9, 0, '続けて直すときは、調べ直しの結果の HTML の「直す指摘を選ぶ」で直す指摘にチェックを入れ、「チャットに貼る文をコピー」でできた文をチャットに貼るか、番号を書いてください。' FROM 路 WHERE 再;
-- 最初の突き合わせで 0 件
CREATE TABLE 回の形 AS SELECT CASE WHEN 再 THEN '再' WHEN EXISTS (SELECT 1 FROM 選べる) THEN '有' ELSE '無' END AS 形 FROM 路;
INSERT INTO 行 SELECT 1, 0, '調べ終わりました。範囲の中に、DESIGN.md の規則に合わない箇所はありませんでした。一覧のファイル: ' || html FROM 路, 回の形 WHERE 回の形.形 = '無';
INSERT INTO 行 SELECT 2, 0, '直し方の案を出せなかった箇所: ' || 出せない || ' 件' FROM 性, 回の形 WHERE 回の形.形 = '無';
INSERT INTO 行 SELECT 3, 0, 'DESIGN.md の形に合わない点: ' || 性.形 || ' 件' FROM 性, 回の形 WHERE 回の形.形 = '無';
INSERT INTO 行 SELECT 4, 0, 文 FROM 不明行, 回の形 WHERE 回の形.形 = '無';
-- 最初の突き合わせで 1 件以上
INSERT INTO 行 SELECT 1, 0, '調べ終わりました。指摘は ' || (SELECT count(*) FROM 選べる) || ' 件です。一覧のファイル: ' || html FROM 路, 回の形 WHERE 回の形.形 = '有';
INSERT INTO 行 SELECT w.順, -1, w.名 || '(' || (SELECT count(*) FROM 選べる WHERE 重さ = w.名) || ' 件)' FROM (SELECT 2 AS 順, '直す' AS 名 UNION ALL SELECT 3, 'できれば直す') w, 回の形 WHERE 回の形.形 = '有';
INSERT INTO 行 SELECT w.順, s.i, s.番号 || '. ' || 場.場所 || ' ' || s.問題文 FROM (SELECT 2 AS 順, '直す' AS 名 UNION ALL SELECT 3, 'できれば直す') w JOIN 選べる s ON s.重さ = w.名 JOIN 場 ON 場.i = s.i, 回の形 WHERE 回の形.形 = '有';
INSERT INTO 行 SELECT 4, -1, '決めてもらうこと' FROM 回の形 WHERE 回の形.形 = '有';
INSERT INTO 行 SELECT 4, s.i, s.番号 || '. ' || ifnull(a.文, '') || 'おすすめ: 案 ' || ifnull(s.勧, 'なし') || '(' || s.理由 || ')' FROM 回の形, 選べる s LEFT JOIN 案行 a ON a.i = s.i WHERE 回の形.形 = '有' AND s.決;
INSERT INTO 行 SELECT 5, 0, '画面で確かめていない規則: ' || 未 || ' 件' FROM 性, 回の形 WHERE 回の形.形 = '有';
INSERT INTO 行 SELECT 6, 0, '直し方の案を出せなかった箇所: ' || 出せない || ' 件' FROM 性, 回の形 WHERE 回の形.形 = '有';
INSERT INTO 行 SELECT 7, 0, 'DESIGN.md の形に合わない点: ' || 性.形 || ' 件' FROM 性, 回の形 WHERE 回の形.形 = '有';
INSERT INTO 行 SELECT 8, 0, 文 FROM 不明行, 回の形 WHERE 回の形.形 = '有';
INSERT INTO 行 SELECT 9, 0, '直すときは、指摘の一覧の HTML の「直す指摘を選ぶ」で直す指摘にチェックを入れ、「チャットに貼る文をコピー」でできた文をチャットに貼るか、「全部直して」「1、3 を直して。9 は案 2」「4 は直さない(理由)」のように書いてください。' FROM 回の形 WHERE 形 = '有';

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '一時フォルダのパスを 1 つだけ渡していない。' AS 理由, 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/references/調べ終わりの文.sql" 一時:="<一時フォルダのパス>" の形で、もう一度実行する。' AS 直し方, 2 AS 終了
    FROM 一 WHERE ifnull(一時, '') = '' OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, 一時, 一時 || '/確定した入力.json を読めない。', 'step 2-4 で確定した入力を書いた一時フォルダのパスを渡して、もう一度実行する。', 2 FROM 一, 入 WHERE 入.v IS NULL
  UNION ALL SELECT 2, 一時, '確定した入力.json の中身が JSON のオブジェクトでない。', '一覧の JSON と確定した入力.json の中身を確かめてから、もう一度実行する。', 2 FROM 一, 入 WHERE json_type(入.v) <> 'object'
  UNION ALL SELECT 3, 一覧, 一覧 || ' を読めない。', 'step 8-1 から 8-5 で一覧のファイルを書いたかを確かめてから、もう一度依頼する。', 1 FROM 路, 一覧 WHERE 一覧.v IS NULL
  UNION ALL SELECT 4, 所, 所 || ' の一覧の JSON が SARIF の形(runs[0].results と runs[0].properties)でない。', 'step 8-1 で一覧の JSON を書いたかを確かめてから、もう一度依頼する。', 1
    FROM 路, 一覧 WHERE 一覧.v IS NOT NULL AND (ifnull(json_type(一覧.v, '$.runs[0].results'), '') <> 'array' OR ifnull(json_type(一覧.v, '$.runs[0].properties'), '') <> 'object')
  UNION ALL SELECT 5, 路, 路 || ' を読めない。', 'step 8-1 から 8-5 で一覧のファイルを書いたかを確かめてから、もう一度依頼する。', 1 FROM 権限 WHERE 有 AND v IS NULL
) ORDER BY 順;

CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array((SELECT group_concat(文, char(10) ORDER BY 順, 小) FROM 行));
