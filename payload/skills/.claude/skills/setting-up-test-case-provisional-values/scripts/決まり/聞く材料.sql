-- 未決で、使える決定にもない仮と、使う人が決め直すと挙げた仮ごとに、使う人へ聞く材料を一時フォルダに書く(step 4-2)。前に挙げた決め直す仮は残す
-- 入力は テスト=<テストケースの JSON> 一時:=<一時フォルダ> 使える決定の一覧=<一時>/使える決定の一覧.json 仮ごとの材料の一覧=<一時>/仮ごとの材料の一覧.json(なくてよい) [依頼の文:=<パス>] [直す点の文:=<パス>]
-- 終了は 0、5(材料が 0 件。書く)、1(読めない、形の外れ、書けない)、2(引数)、3(挙げた番号が節にないか、決めた仮)、6(決め直す番号を読み取れない)
-- 先に: 仮の共通.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'テストのパス') AS p, (SELECT 値 FROM 値 WHERE 名前 = '一時' AND 値 <> '') AS 一時;
-- 依頼の文と直す点の文から、決め直す仮の番号を読む。全角の数字と記号でも読めるように、NFKC でそろえる
CREATE TABLE 文 AS SELECT 名前 AS 名, 値 AS 道, CASE WHEN 値 = '' THEN '' ELSE NFKC(全文(値)) END AS 字 FROM 値 WHERE 名前 IN ('依頼の文', '直す点の文');
-- 頭 は「仮-4」「仮の番号 4」「仮の4」の数の前の字。一覧 は、頭の付いた数と、それに続けて並べた数(「仮-4、7」「仮-4 と 仮-7」)と範囲(「仮-4〜6」)。ファイル名の中の数字は拾わない
-- 「仮」の付かない続きの数は、後ろに単位などがないときだけ番号にする(「仮-4、30分にして」の 30 は拾わない)
CREATE TABLE 形 AS SELECT 頭, 頭 || '\d+(?:\s*(?:[、,・]|と|および|及び|[~〜])\s*(?:' || 頭 || '\d+|\d+(?=\s*(?:番|[、,・。)」~〜]|と|を|も|は|の|および|及び|決|(?![^\n\r\u2028\u2029])))))*' AS 一覧
  FROM (SELECT '仮(?:の番号|番号|の)?\s*[-−‐‑–]?\s*' AS 頭);
-- 依頼は文ごとに見る。「決め直して:」の次の行からの箇条書きは、同じ文として読む。「決め直さないで」「決め直しは不要」のような打ち消しの文は読まない
CREATE TABLE 読む文 AS SELECT '依頼' AS 名, t.key AS 文順, t.value AS 字 FROM json_each(分ける((SELECT group_concat(x.value, '、' ORDER BY x.key) FROM 文, json_each(分ける(文.字, '(?<=:(?:\s*\n\s*[-・*]?\s*仮[^\n]*)*)\s*\n\s*[-・*]?\s*(?=仮)')) x WHERE 名 = '依頼の文'), '[。\r\n]+')) t
    WHERE t.value REGEXP '決め直|決めなお' AND NOT t.value REGEXP '決め(?:直|なお)(?:さな|さず|し(?:は|も)?(?:不要|しな|せず|いらな|なし))'
  UNION ALL SELECT '直し', 0, 刈る(字) FROM 文 WHERE 名 = '直す点の文' AND 字 IS NOT NULL;
-- 一覧の中の範囲は、間の番号も入れる(1 つの一覧で 1000 件まで)
CREATE TABLE 範囲 AS SELECT b.名, b.文順, m.key AS 一覧順, r.key AS 範囲順, 全部の語('\d+', r.value) AS 端
  FROM 読む文 b, 形, json_each(全部の語(形.一覧, b.字)) m, json_each(全部の語('\d+(?:\s*[~〜]\s*(?:' || 形.頭 || ')?\d+)?', m.value)) r;
CREATE TABLE 並べた AS WITH RECURSIVE 展開(名, 文順, 一覧順, 範囲順, n, 終, 数) AS (
    SELECT 名, 文順, 一覧順, 範囲順, 読み解く(coalesce(nullif(ltrim(端 ->> 0, '0'), ''), '0')) ->> '$', 読み解く(coalesce(nullif(ltrim(coalesce(端 ->> 1, 端 ->> 0), '0'), ''), '0')) ->> '$', 1 FROM 範囲
    UNION ALL SELECT 名, 文順, 一覧順, 範囲順, n + 1, 終, 数 + 1 FROM 展開 WHERE n < 終 AND 数 < 1000)
  SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY 名, 文順, 一覧順 ORDER BY 範囲順, 数) AS 位 FROM 展開 WHERE n <= 終) WHERE 位 <= 1000;
-- 「4番」は「決め直」の文の中でだけ番号にする
CREATE TABLE 依頼の番号 AS SELECT row_number() OVER (ORDER BY 文順, 種, a, b) AS 順, n FROM (
  SELECT 文順, 0 AS 種, 一覧順 AS a, 位 AS b, n FROM 並べた WHERE 名 = '依頼'
  UNION ALL SELECT 文順, 1, x.key, 0, 読み解く(coalesce(nullif(ltrim(x.value, '0'), ''), '0')) ->> '$' FROM 読む文, json_each(全部の語('(\d+)\s*番', 字)) x WHERE 名 = '依頼');
-- 「仮」のない回答は、番号だけの並びか、「4番」か、行の先頭の「4:」「4 を」の番号を読む
CREATE TABLE 直しの番号 AS SELECT row_number() OVER (ORDER BY n) AS 順, n FROM (
  SELECT n FROM 並べた WHERE 名 = '直し'
  UNION SELECT 読み解く(coalesce(nullif(ltrim((全部の語('\d+', x.value) ->> 0), '0'), ''), '0')) ->> '$' FROM 読む文, json_each(全部の語(CASE WHEN 字 REGEXP '^[\d\s、,・と番]+$' THEN '\d+' ELSE '\d+\s*番|(?<![^\n\r\u2028\u2029])\s*\d+\s*(?::|を)' END, 字)) x
    WHERE 名 = '直し' AND NOT EXISTS (SELECT 1 FROM 並べた WHERE 名 = '直し'));
CREATE VIEW 持ち越し AS SELECT e.key AS 順, e.value AS c, e.value ->> '$."仮の番号"' AS n FROM ファイル f, json_each(f.中身, '$."使える決定"') e WHERE f.名前 = '使える決定の一覧';
CREATE VIEW 挙げた(n, 順) AS SELECT n, min(順) FROM (
    SELECT e.value ->> '$."仮の番号"' AS n, e.key AS 順 FROM ファイル f, json_each(f.中身, '$."材料"') e WHERE f.名前 = '仮ごとの材料の一覧' AND json_type(e.value, '$."前の決定"') IS NOT NULL
    UNION ALL SELECT n, 100000 + 順 FROM 依頼の番号
    UNION ALL SELECT n, 200000 + 順 FROM 直しの番号) GROUP BY n;
CREATE VIEW 材料 AS SELECT r.番号 AS n, r.順, json_patch(json_object('仮の番号', r.番号),
    json_patch((SELECT json_group_object(column1, json(r.r -> ('$."' || column1 || '"'))) FROM (VALUES ('テストベースのどこが読めなかったか'), ('仮に決めた中身'), ('確かめる相手'), ('指摘')) WHERE json_type(r.r, '$."' || column1 || '"') IS NOT NULL),
      json_patch(json_object('使うテストケースの ID', json((SELECT json_group_array(u.id ORDER BY u.id, u.順) FROM 使う u WHERE u.番号 = r.番号)), '値が入る文', (SELECT 文 FROM 値の文 x WHERE x.番号 = r.番号)),
        ifnull((SELECT json_object('前の決定', json_object('決めた値', c ->> '$."決めた値"', '決めた人', c ->> '$."決めた人"', '決めた日', c ->> '$."決めた日"')) FROM 持ち越し m WHERE m.n = r.番号 AND r.番号 IN (SELECT n FROM 挙げた) ORDER BY m.順 DESC LIMIT 1), '{}')))) AS m
  FROM 仮の行 r WHERE r.決めた = 0 AND (r.番号 NOT IN (SELECT n FROM 持ち越し) OR r.番号 IN (SELECT n FROM 挙げた));
-- 書く材料が、形(仮ごとの材料の一覧.schema.json)の字の欄を満たすか
CREATE VIEW 欠け AS SELECT n FROM 材料 WHERE EXISTS (SELECT 1 FROM (VALUES ('テストベースのどこが読めなかったか'), ('仮に決めた中身'), ('確かめる相手')) WHERE ifnull(json_type(m, '$."' || column1 || '"'), '') <> 'text' OR m ->> ('$."' || column1 || '"') = '')
  OR ifnull(json_type(m, '$."指摘"'), '') <> 'text' OR NOT (m ->> '$."指摘"' REGEXP '^(指摘-[0-9]+)?$');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が足りないか、多い' AS 理由, 'テスト= 一時:= 使える決定の一覧= 仮ごとの材料の一覧= [依頼の文:=<パス>] [直す点の文:=<パス>] を渡す' AS 直し方, 2 AS 終了 FROM v
    WHERE p IS NULL OR 一時 IS NULL OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR (SELECT count(*) FROM 値 WHERE 名前 IN ('使える決定の一覧のパス', '仮ごとの材料の一覧のパス')) < 2
      OR EXISTS (SELECT 1 FROM 値 WHERE 名前 IN ('依頼の文', '直す点の文') AND 値 = '')
  UNION ALL SELECT * FROM (SELECT 2, 道, 'ファイルを読めない: ' || 道, 'パスを確かめて、もう一度実行する', 1 FROM 文 WHERE 字 IS NULL ORDER BY 名 = '直す点の文' LIMIT 1)
  UNION ALL SELECT 3, '依頼の文', '決め直す仮の番号を読み取れない', '「仮-<番号> を決め直して」の形で、決め直す番号を挙げて、もう一度依頼する', 6 FROM v
    WHERE EXISTS (SELECT 1 FROM 読む文 WHERE 名 = '依頼') AND (NOT EXISTS (SELECT 1 FROM 依頼の番号) OR EXISTS (SELECT 1 FROM 読む文 WHERE 名 = '依頼' AND instr(字, '以外')))
  UNION ALL SELECT 4, 道, 理由, 次, 1 FROM 読めない WHERE 名 = 'テスト' OR 名 = '使える決定の一覧' OR ない = 0
  UNION ALL SELECT 5, 名, 理由, 次, 1 FROM 外れの問題
  UNION ALL SELECT 6, p, '節「仮に決めた点」が配列でない', 'テストケースの JSON の形を確かめる', 1 FROM v WHERE ifnull((SELECT json_type(j, '$."節"."仮に決めた点"') FROM テスト), '') <> 'array'
  UNION ALL SELECT 7, p, '挙げた仮の番号が、テストケースの JSON の仮にない: ' || (SELECT group_concat('仮-' || n, '、' ORDER BY 順) FROM 挙げた WHERE n NOT IN (SELECT 番号 FROM 仮の行 WHERE 番号 IS NOT NULL)), '節「仮に決めた点」の番号を確かめて、挙げ直す', 3
    FROM v WHERE EXISTS (SELECT 1 FROM 挙げた WHERE n NOT IN (SELECT 番号 FROM 仮の行 WHERE 番号 IS NOT NULL))
  UNION ALL SELECT 8, p, '挙げた仮は、このテストケースの JSON では決めた値が文に書き込まれていて、決め直せない: ' || (SELECT group_concat('仮-' || n, '、' ORDER BY 順) FROM 挙げた WHERE n IN (SELECT 番号 FROM 仮の行 WHERE 決めた)),
    '仮を決める前のテストケースの JSON(名前に「仮を決めた版」がないもの)を渡して、もう一度依頼する', 3 FROM v WHERE EXISTS (SELECT 1 FROM 挙げた WHERE n IN (SELECT 番号 FROM 仮の行 WHERE 決めた))
  UNION ALL SELECT 9, p, '書く仮ごとの材料の一覧が形に外れる(仮-' || (SELECT group_concat(n, '、仮-') FROM 欠け) || ' の欄)', 'テストケースの JSON の節「仮に決めた点」を確かめる', 1 FROM v WHERE EXISTS (SELECT 1 FROM 欠け)
  UNION ALL SELECT 10, 一時, '一時フォルダがない: ' || 一時, '一時フォルダの道を確かめて、もう一度実行する', 1 FROM v WHERE NOT フォルダか(一時)) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 一時 || '/仮ごとの材料の一覧.json', 'json', json_object('版', '1', '材料', json((SELECT json_group_array(json(m) ORDER BY n, 順) FROM 材料))))) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダの権限を確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '終了', CASE WHEN EXISTS (SELECT 1 FROM 材料) THEN 0 ELSE 5 END
  UNION ALL SELECT '表示', json_array('' || json_object('件数', (SELECT count(*) FROM 材料), '聞き直す番号', json((SELECT json_group_array(n ORDER BY 順) FROM 直しの番号))));
