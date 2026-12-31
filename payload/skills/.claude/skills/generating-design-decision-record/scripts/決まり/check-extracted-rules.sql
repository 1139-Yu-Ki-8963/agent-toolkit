-- step 5-6: compose-rules.mjs が組み立てた、ルールの文書 1 件の決まりの取り出しの結果の、空と改行、引用が本文にあるか、重さ、トークンの名前、すべての候補の文がどれか 1 つの欄にあるかを確かめる(形と選択肢は、references/決まりの取り出しの結果.schema.json が先に確かめる)
-- 入力: 結果(rules-<番号>.json の中身)、文書(rule-<番号>.json の中身)、照合({ 平: [[文, 記号とタグを外した字]], ある: [本文にある引用] }。rule-examples.mjs の quoteFacts が作る)と、値 トークンの名前(正規表現)
-- 問題の「理由」が、外れの 1 件。番号の抜けと重なりは、ほかの問題がないときだけ見る
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 件 AS SELECT t.key AS 節, j.key + 1 AS i, t.key || ' ' || (j.key + 1) AS 所, j.value AS r FROM ファイル f, json_each(f.中身) t, json_each(t.value) j WHERE f.名前 = '結果';
CREATE TABLE 平 AS SELECT DISTINCT j.value ->> '$[0]' AS s, j.value ->> '$[1]' AS k FROM ファイル f, json_each(f.中身, '$."平"') j WHERE f.名前 = '照合';
CREATE INDEX 平の索引 ON 平(s);
CREATE TABLE 候補 AS SELECT c.value ->> '$."番号"' AS n, c.value ->> '$.weight' AS w, k FROM ファイル f, json_each(f.中身, '$.candidates') c JOIN 平 ON s = c.value ->> '$.text' WHERE f.名前 = '文書';
-- 改行: 0 は許す、1 は前後の改行だけを許す、2 は許さない(決定の記録の 1 行に書くため)
CREATE TABLE 欄(節 TEXT, 名 TEXT, 改行 INTEGER, 引用 INTEGER);
INSERT INTO 欄 VALUES ('規則', '規則の文', 1, 0), ('規則', '引用', 1, 1), ('規則', '合格の例', 1, 0), ('規則', '違反の例', 1, 0), ('トークンの定義', '値', 2, 0), ('トークンの定義', '引用', 2, 1), ('Overview の文', '引用', 2, 1),
  ('入れなかった決まり', '引用', 0, 0), ('入れなかった決まり', '理由', 0, 0), ('食い違う決まりの組', '勧める側の引用', 0, 1), ('食い違う決まりの組', '採らなかった側の引用', 0, 1), ('食い違う決まりの組', '理由', 0, 0);
CREATE VIEW 番(節, i, 所, r, 順, n, 回) AS SELECT 節, i, 所, r, v.key, v.value, row_number() OVER (PARTITION BY v.value ORDER BY 節 DESC, i, v.key) FROM 件, json_each(r, '$."番号"') v WHERE 節 IN ('規則', '入れなかった決まり');
CREATE VIEW 採らない(n) AS SELECT n FROM 候補 WHERE k <> '' AND EXISTS (SELECT 1 FROM 件 JOIN 平 ON s = r ->> '$."採らなかった側の引用"' WHERE 平.k <> '' AND (instr(候補.k, 平.k) OR instr(平.k, 候補.k)));
CREATE VIEW 中身の外れ(順, 理由) AS
  SELECT 1, 所 || ' の「' || 名 || CASE WHEN 改行 = 2 THEN '」が、空か改行を持つ' WHEN 刈る(v) = '' THEN '」が空' ELSE '」が改行を持つ(1 行にする)' END FROM (SELECT *, r ->> ('$."' || 名 || '"') AS v FROM 件 JOIN 欄 USING (節)) WHERE 刈る(v) = '' OR (改行 = 1 AND instr(刈る(v), char(10))) OR (改行 = 2 AND instr(v, char(10)))
  UNION ALL SELECT 2, 所 || ' の' || iif(名 = '引用', '引用', '「' || 名 || '」') || '「' || v || '」が、ルールの文書の本文にない' FROM (SELECT *, r ->> ('$."' || 名 || '"') AS v FROM 件 JOIN 欄 USING (節) WHERE 引用)
    WHERE 刈る(v) <> '' AND NOT (改行 = 2 AND instr(v, char(10))) AND v NOT IN (SELECT j.value FROM ファイル f, json_each(f.中身, '$."ある"') j WHERE f.名前 = '照合')
  UNION ALL SELECT 3, 所 || ' の重さ「' || (r ->> '$."重さ"') || '」が、強さの語で決まる重さ「' || COALESCE(NULLIF(w, ''), '直す') || '」と違う' FROM 件 JOIN 候補 ON n = r ->> '$."番号"[0]' WHERE 節 = '規則' AND 刈る(r ->> '$."引用"') <> '' AND r ->> '$."重さ"' <> COALESCE(NULLIF(w, ''), '直す')
  UNION ALL SELECT 4, 所 || ' の' || 種 || ' "' || t || '" が、トークンの名前の形' || iif(種 = '名前', '', '(colors.<名前>、typography.<名前>.<プロパティ>、rounded.<名前>、spacing.<名前>、components.<名前>.<プロパティ>)') || 'でない'
    FROM (SELECT 所, 'トークン' AS 種, v.value AS t FROM 件, json_each(r, '$."トークン"') v UNION ALL SELECT 所, '名前', r ->> '$."名前"' FROM 件 WHERE 節 = 'トークンの定義') WHERE NOT regexp((SELECT 値 FROM 値 WHERE 名前 = 'トークンの名前'), t)
  UNION ALL SELECT 5, 所 || ' の名前 ' || (r ->> '$."名前"') || ' が重なっている' FROM 件 WHERE 節 = 'トークンの定義' AND regexp((SELECT 値 FROM 値 WHERE 名前 = 'トークンの名前'), r ->> '$."名前"') AND EXISTS (SELECT 1 FROM 件 x WHERE x.節 = 件.節 AND x.i < 件.i AND x.r ->> '$."名前"' = 件.r ->> '$."名前"')
  UNION ALL SELECT 6, 所 || ' の「理由」が「決まらない」' FROM 件 WHERE 節 = '入れなかった決まり' AND r ->> '$."理由"' = '決まらない';
-- 決まりが黙って落ちないように、すべての候補の文を、規則、入れなかった決まり、決まりでない文のどれか 1 つに入れさせる
CREATE VIEW 番号の外れ(順, 理由) AS
  SELECT 1, 所 || ' が ' || count(*) || ' 文を持つ(番号 ' || group_concat(n, '、' ORDER BY 順) || '。規則は 1 文を 1 件にする)' FROM 番 WHERE 節 = '規則' AND n NOT IN (SELECT n FROM 採らない) GROUP BY i HAVING count(*) > 1
  UNION ALL SELECT 2, '番号 ' || n || ' の文が、規則か入れなかった決まりに 2 回ある' FROM 番 WHERE 回 > 1
  UNION ALL SELECT 3, 所 || ' の番号 ' || n || ' の文が、引用にない' FROM 番 JOIN 候補 USING (n) JOIN 平 q ON q.s = r ->> '$."引用"' WHERE NOT (q.k <> '' AND (instr(候補.k, q.k) OR instr(q.k, 候補.k)))
  UNION ALL SELECT 4, 所 || '(番号 ' || (r ->> '$."番号"') || ')' || x.value FROM (SELECT *, r ->> '$."番号"' AS n FROM 件 WHERE 節 = '決まりでない') k, json_each(json_array(
    iif(r ->> '$."理由"' IN ('背景・由来', '印象', '部品の名前の一覧', '使う場所だけ', 'トークンの説明の文', '例', '目次・案内', '点検の問い'), NULL, ' の理由「' || (r ->> '$."理由"') || '」が、選択肢(背景・由来、印象、部品の名前の一覧、使う場所だけ、トークンの説明の文、例、目次・案内、点検の問い)にない'),
    iif(EXISTS (SELECT 1 FROM 候補 c WHERE c.n = k.n AND w <> ''), ' は強さの語を持つので、規則か入れなかった決まりにする', NULL), iif(EXISTS (SELECT 1 FROM 番 b WHERE b.n = k.n), ' が、規則か入れなかった決まりにもある', NULL))) x WHERE x.value IS NOT NULL
  UNION ALL SELECT 5, 'ない番号 ' || group_concat(DISTINCT n) || ' を書いている' FROM (SELECT n FROM 番 UNION SELECT r ->> '$."番号"' FROM 件 WHERE 節 = '決まりでない') WHERE n NOT IN (SELECT n FROM 候補) HAVING count(*) > 0
  UNION ALL SELECT 6, 'どの欄にもない番号が ' || count(*) || ' 件ある(' || group_concat(iif(m <= 30, n, NULL), '、') || ')' FROM (SELECT n, row_number() OVER () AS m FROM 候補 WHERE n NOT IN (SELECT n FROM 番) AND n NOT IN (SELECT r ->> '$."番号"' FROM 件 WHERE 節 = '決まりでない')) HAVING count(*) > 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '結果', 理由, 'values-<番号>.json を、理由のとおりに直す', 1 FROM (
  SELECT 0 AS 段, 順, 理由 FROM 中身の外れ UNION ALL SELECT 1, 順, 理由 FROM 番号の外れ WHERE NOT EXISTS (SELECT 1 FROM 中身の外れ) ORDER BY 1, 2);
