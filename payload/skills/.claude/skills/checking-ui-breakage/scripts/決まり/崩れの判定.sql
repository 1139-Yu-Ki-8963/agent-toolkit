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
