-- 先に: 読む物の確かめ.sql
-- step 8-2: 決めてもらう指摘の直し方の案を次の順に並べ、最も前の案を勧める案(recommended)にして、勧める案.json に書く
--   (a) 定義のある CSS の変数か、DESIGN.md のトークンの色の値だけを使い、(b) DESIGN.md を書き換えない(案の文に語「DESIGN.md」がない)案を先にする
--   (c) 背景か文字の色を変える案は、変えたあとの色の組の比を、測った値、トークンの値、CSS の変数の値で計算し(半透明の色は下の色に重ねる)、4.5:1 以上、比を出せない、4.5:1 より低い、の順にする。ここまで同じなら、案の番号の小さい案を先にする
-- 呼び方は 決まり/順に動かす.json の step 8-2。測った= のファイルは、ないときは測った値なしとする
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 読む物 AS SELECT 1 AS 順, '指摘' AS 名, 'step 8-1' AS 書く元, '一覧の指摘' AS 形, 2 AS 形の終了, 0 AS 任意
  UNION ALL SELECT 2, '変数', 'step 5-4', 'CSSの変数', 2, 0 UNION ALL SELECT 3, '測った', 'step 6-1', '測った値', 2, 1;
CREATE TABLE 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '設計') AS 設計, (SELECT 値 FROM 値 WHERE 名前 = '先') AS 先;

-- 決めてもらう指摘と、その案(案 0 は直す前の文)
CREATE TABLE 指 AS SELECT j.key AS i, j.value ->> '$.number' AS 番号, ifnull(j.value ->> '$.url', '') AS url, ifnull(j.value ->> '$.selector', '') AS 指定, j.value ->> '$.fix_before' AS 前, j.value -> '$.fix_after' AS 後
  FROM ファイル f, json_each(f.中身) j WHERE f.名前 = '指摘' AND json_type(j.value, '$.decision_needed') = 'true' AND json_type(j.value, '$.fix_after') = 'array';
CREATE TABLE 文 AS SELECT i, o.key + 1 AS 案, o.value AS 元 FROM 指, json_each(指.後) o UNION ALL SELECT i, 0, ifnull(前, '') FROM 指;

-- CSS の変数を値に置き換える。分ける は囲みに当たった字も返すので、4 つおきに 地の文、全体、名前、代わりの値 が並ぶ。値の中の変数は、互いを指す変数でも終わるように、5 段までたどる
CREATE TABLE 変 AS SELECT v.key AS 名, v.value ->> '$[0].value' AS 値 FROM ファイル f, json_each(f.中身, '$.vars') v WHERE f.名前 = '変数' AND json_array_length(v.value) > 0;
CREATE UNIQUE INDEX 変の名 ON 変(名);
CREATE TABLE 要 AS WITH RECURSIVE r(名) AS (SELECT n.value FROM 文, json_each(全部の語('var\(\s*(--[A-Za-z0-9_-]+)', 文.元)) n UNION SELECT n.value FROM r JOIN 変 ON 変.名 = r.名, json_each(全部の語('var\(\s*(--[A-Za-z0-9_-]+)', 変.値)) n) SELECT 名 FROM r;
CREATE TABLE 節 AS SELECT 群, 名, 案, p.key / 4 AS k, max(p.value) FILTER (WHERE p.key % 4 = 0) AS 地, max(p.value) FILTER (WHERE p.key % 4 = 1) AS 全, max(p.value) FILTER (WHERE p.key % 4 = 2) AS 指名, max(p.value) FILTER (WHERE p.key % 4 = 3) AS 代
  FROM (SELECT '変' AS 群, 名, 0 AS 案, 値 AS 字 FROM 変 WHERE instr(値, 'var(') > 0 AND 名 IN (SELECT 名 FROM 要) UNION ALL SELECT '文', i, 案, 元 FROM 文), json_each(分ける(字, '(var\(\s*(--[A-Za-z0-9_\-]+)\s*(?:,\s*([^()]*))?\))')) p GROUP BY 群, 名, 案, p.key / 4;
CREATE TABLE 段 AS WITH RECURSIVE r(n, 値) AS (SELECT 0, '{}' UNION ALL SELECT n + 1, (SELECT json_group_object(名, 字) FROM (
    SELECT 名, group_concat(地 || ifnull(coalesce(r.値 ->> ('$."' || 指名 || '"'), (SELECT 値 FROM 変 WHERE 変.名 = 指名), 代, 全), ''), '' ORDER BY k) AS 字 FROM 節 WHERE 群 = '変' GROUP BY 名)) FROM r WHERE n < 5)
  SELECT 値 FROM r WHERE n = 5;
CREATE TABLE 解 AS SELECT 名 AS i, 案, group_concat(地 || ifnull(coalesce((SELECT 値 FROM 段) ->> ('$."' || 指名 || '"'), (SELECT 値 FROM 変 WHERE 変.名 = 指名), 代, 全), ''), '' ORDER BY k) AS 字 FROM 節 WHERE 群 = '文' GROUP BY 名, 案;

-- 宣言「名前: 値」。値は、括弧(2 段の入れ子まで)の中のカンマを含めて読み、前後の引用符を除く。文字の色と背景の色の、それぞれ最初の宣言だけを使う
CREATE TABLE 宣 AS SELECT i, 案, 群, 値 FROM (SELECT i, 案, k, 値, 群, row_number() OVER (PARTITION BY i, 案, 群 ORDER BY k) AS n FROM (
  SELECT i, 案, p.key / 3 AS k, max(p.value) FILTER (WHERE p.key % 3 = 2) AS 値, CASE max(p.value) FILTER (WHERE p.key % 3 = 1) WHEN 'color' THEN '字' WHEN 'background' THEN '地' WHEN 'background-color' THEN '地' WHEN 'backgroundColor' THEN '地' END AS 群
  FROM 解, json_each(分ける(字, '(?<![\w\-])([A-Za-z][A-Za-z\-]*)\s*:\s*[''"`]?((?:[^;,''"`{}\n:()]|\((?:[^()]|\([^()]*\))*\))+?)[''"`]?\s*(?=[;,}\n]|$)')) p GROUP BY i, 案, p.key / 3) WHERE 群 IS NOT NULL) WHERE n = 1;

-- 測った値の文字と、ページの背景
CREATE TABLE 測 AS SELECT row_number() OVER (ORDER BY m.key, c.key) AS n, c.value ->> '$.selector' AS 指定, c.value ->> '$.kind' AS 種, c.value ->> '$.color' AS 字の色, c.value ->> '$.background' AS 地の色
  FROM ファイル f, json_each(f.中身) m, json_each(m.value, '$.contrast') c WHERE f.名前 = '測った' AND ifnull(c.value ->> '$.color', '') <> '' AND ifnull(c.value ->> '$.background', '') <> '';
CREATE TABLE 面 AS SELECT ifnull((SELECT json_array_length(中身) FROM ファイル WHERE 名前 = '測った'), 0) > 0 AS ある, (SELECT m.value ->> '$.page_background' FROM ファイル f, json_each(f.中身) m WHERE f.名前 = '測った' AND ifnull(m.value ->> '$.page_background', '') <> '' ORDER BY m.key LIMIT 1) AS 字;

-- DESIGN.md の front matter の行と、その行より前で最後の、字下げのない行
CREATE TABLE 行 AS SELECT key AS n, value AS 字, regexp('^\S', value) AS 外 FROM 引, json_each(分ける(全文(設計), '\r?\n')) WHERE 全文(設計) IS NOT NULL;
CREATE TABLE 頭 AS SELECT n, 字, (SELECT x.字 FROM 行 x WHERE x.n < 行.n AND x.n > 0 AND x.外 ORDER BY x.n DESC LIMIT 1) AS 上 FROM 行
  WHERE n > 0 AND NOT 外 AND n < ifnull((SELECT min(n) FROM 行 WHERE n > 0 AND 字 = '---'), 1e9) AND (SELECT 字 FROM 行 WHERE n = 0) = '---';

-- 色の字(#rrggbb、rgb()、rgba()、transparent)を、使う所ごとに集めて読む。読めない字は色としない
CREATE TABLE 色の所 AS SELECT 所, i, 案, c.key AS k, c.value AS 字 FROM (
    SELECT '宣' || 群 AS 所, i, 案, 値 AS 文 FROM 宣
    UNION ALL SELECT '直', i, 案, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(元, 'var\([^)]*\)'))) FROM 文 WHERE 案 > 0
    UNION ALL SELECT '測地', n, 0, 地の色 FROM 測 UNION ALL SELECT '面', 0, 0, 字 FROM 面 WHERE 字 IS NOT NULL
  ), json_each(全部の語('#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\btransparent\b', 文)) c
  UNION ALL SELECT '測字', n, 0, 0, 字の色 FROM 測
  UNION ALL SELECT '印', 0, 0, n, 分ける(字, '^\s+[\w\-]+:\s*["'']?([^"''#\s][^"'']*|#[0-9a-fA-F]{3,8})["'']?\s*$') ->> '$[1]' FROM 頭 WHERE 上 GLOB 'colors:*' AND regexp('^colors:\s*$', 上);
CREATE TABLE 色 AS SELECT 字, CASE WHEN 小 = 'transparent' THEN '[0,0,0,0]'
    WHEN regexp('^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$', 小) THEN (SELECT json_array(((instr('0123456789abcdef', substr(h, 1, 1)) - 1) * 16 + instr('0123456789abcdef', substr(h, 2, 1)) - 1), ((instr('0123456789abcdef', substr(h, 3, 1)) - 1) * 16 + instr('0123456789abcdef', substr(h, 4, 1)) - 1), ((instr('0123456789abcdef', substr(h, 5, 1)) - 1) * 16 + instr('0123456789abcdef', substr(h, 6, 1)) - 1), CASE length(h) WHEN 8 THEN ((instr('0123456789abcdef', substr(h, 7, 1)) - 1) * 16 + instr('0123456789abcdef', substr(h, 8, 1)) - 1) / 255.0 ELSE 1 END) FROM (SELECT CASE WHEN length(小) < 6 THEN (SELECT group_concat(value || value, '' ORDER BY key) FROM json_each(分ける(substr(小, 2), ''))) ELSE substr(小, 2) END AS h))
    ELSE (SELECT json_array(数(p ->> '$[1]'), 数(p ->> '$[2]'), 数(p ->> '$[3]'), CASE WHEN p ->> '$[4]' IS NULL THEN 1 WHEN p ->> '$[4]' LIKE '%\%' ESCAPE '\' THEN 数(rtrim(p ->> '$[4]', '%')) / 100 ELSE 数(p ->> '$[4]') END)
      FROM (SELECT 分ける(小, '^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)$') AS p) WHERE json_array_length(p) > 1) END AS c
  FROM (SELECT DISTINCT 字, lower(刈る(字)) AS 小 FROM 色の所 WHERE 字 IS NOT NULL);
CREATE TABLE 色々 AS SELECT o.所, o.i, o.案, o.k, c ->> '$[0]' AS r, c ->> '$[1]' AS g, c ->> '$[2]' AS b, c ->> '$[3]' AS a FROM 色の所 o JOIN 色 ON 色.字 = o.字 WHERE c IS NOT NULL;
CREATE INDEX 色々の所 ON 色々(所, i, 案, k);
-- 8 桁の 16 進と rgba() の丸めの差を違う色としないため、透明度は差が 0.01 より小さければ同じとする
CREATE TABLE 同じ AS SELECT x.所, x.i, x.案, x.k, y.所 AS 所2, min(y.i) AS n FROM 色々 x JOIN (SELECT 所, r, g, b, a, min(i) AS i FROM 色々 WHERE 所 IN ('測字', '測地', '印') GROUP BY 所, r, g, b, a) y ON y.r = x.r AND y.g = x.g AND y.b = x.b AND abs(y.a - x.a) < 0.01
  WHERE x.所 = '直' OR (x.案 = 0 AND x.所 IN ('宣字', '宣地')) GROUP BY x.所, x.i, x.案, x.k, y.所;
CREATE INDEX 同じの所 ON 同じ(所, i, 案, k);

-- 案ごとに、比べる相手の測った文字。画面の指摘は同じ場所の文字(案内の文字の案は、案内の文字を先に見る)、ほかは、直す前の文字の色か背景の色が同じ、最初の文字
CREATE TABLE 同所 AS SELECT 指.i, 測.n, 種 IS 'placeholder' AS 案内 FROM 指, json_each(分ける(指.指定, ',')) s JOIN 測 ON 測.指定 = 刈る(s.value) WHERE 指.url <> '' AND 指.指定 <> '';
CREATE TABLE 相 AS SELECT 文.i, 文.案, coalesce((SELECT min(n) FROM 同所 d WHERE d.i = 文.i AND 案内 AND instr(文.元, '::placeholder') > 0), (SELECT min(n) FROM 同所 d WHERE d.i = 文.i),
    (SELECT min(n) FROM 同じ s WHERE s.所 IN ('宣字', '宣地') AND s.i = 文.i AND s.案 = 0 AND s.所2 = replace(s.所, '宣', '測') AND s.k = (SELECT min(k) FROM 色々 c WHERE c.所 = s.所 AND c.i = s.i AND c.案 = 0))) AS n
  FROM 文 WHERE 文.案 > 0;
CREATE TABLE 白 AS SELECT ifnull(r * a + 255 * (1 - a), 255) AS r, ifnull(g * a + 255 * (1 - a), 255) AS g, ifnull(b * a + 255 * (1 - a), 255) AS b FROM (SELECT 1) LEFT JOIN (SELECT * FROM 色々 WHERE 所 = '面' ORDER BY k LIMIT 1);
-- 文字の色(前)と、背景の色(後。グラデーションのときは 2 つ以上)。半透明の背景は、ページの背景に重ねる
CREATE TABLE 前後 AS SELECT 相.i, 相.案, f.r AS fr, f.g AS fg, f.b AS fb, f.a AS fa, d.r * d.a + 白.r * (1 - d.a) AS r, d.g * d.a + 白.g * (1 - d.a) AS g, d.b * d.a + 白.b * (1 - d.a) AS b
  FROM 相 JOIN 白 LEFT JOIN 宣 字 ON 字.i = 相.i AND 字.案 = 相.案 AND 字.群 = '字' LEFT JOIN 宣 地 ON 地.i = 相.i AND 地.案 = 相.案 AND 地.群 = '地'
  JOIN 色々 f ON f.所 = CASE WHEN 字.i IS NULL THEN '測字' ELSE '宣字' END AND f.i = CASE WHEN 字.i IS NULL THEN 相.n ELSE 相.i END AND f.案 = CASE WHEN 字.i IS NULL THEN 0 ELSE 相.案 END
    AND f.k = (SELECT min(k) FROM 色々 x WHERE x.所 = f.所 AND x.i = f.i AND x.案 = f.案)
  JOIN (SELECT * FROM 色々 UNION ALL SELECT '測なし', 0, 0, k, r, g, b, a FROM 色々 WHERE 所 = '面' UNION ALL SELECT '測なし', 0, 0, 0, 255, 255, 255, 1 WHERE NOT EXISTS (SELECT 1 FROM 色々 WHERE 所 = '面')) d
    ON d.所 = CASE WHEN 地.i IS NOT NULL THEN '宣地' WHEN 相.n IS NOT NULL THEN '測地' WHEN (SELECT ある FROM 面) THEN '測なし' END AND d.i = CASE WHEN 地.i IS NOT NULL THEN 相.i ELSE ifnull(相.n, 0) END AND d.案 = CASE WHEN 地.i IS NOT NULL THEN 相.案 ELSE 0 END
  WHERE 字.i IS NOT NULL OR 地.i IS NOT NULL;
-- WCAG 2.2 の relative luminance と contrast ratio の式。背景が 2 色以上のときは、最も低い比にする
CREATE TABLE 比 AS SELECT i, 案, floor(min((max(前, 後) + 0.05) / (min(前, 後) + 0.05)) * 100 + 0.5) / 100 AS 比 FROM (
  SELECT i, 案, 0.2126 * (CASE WHEN fr / 255.0 <= 0.04045 THEN fr / 255.0 / 12.92 ELSE pow((fr / 255.0 + 0.055) / 1.055, 2.4) END) + 0.7152 * (CASE WHEN fg / 255.0 <= 0.04045 THEN fg / 255.0 / 12.92 ELSE pow((fg / 255.0 + 0.055) / 1.055, 2.4) END) + 0.0722 * (CASE WHEN fb / 255.0 <= 0.04045 THEN fb / 255.0 / 12.92 ELSE pow((fb / 255.0 + 0.055) / 1.055, 2.4) END) AS 前, 0.2126 * (CASE WHEN r / 255.0 <= 0.04045 THEN r / 255.0 / 12.92 ELSE pow((r / 255.0 + 0.055) / 1.055, 2.4) END) + 0.7152 * (CASE WHEN g / 255.0 <= 0.04045 THEN g / 255.0 / 12.92 ELSE pow((g / 255.0 + 0.055) / 1.055, 2.4) END) + 0.0722 * (CASE WHEN b / 255.0 <= 0.04045 THEN b / 255.0 / 12.92 ELSE pow((b / 255.0 + 0.055) / 1.055, 2.4) END) AS 後
    FROM (SELECT i, 案, fr * fa + r * (1 - fa) AS fr, fg * fa + g * (1 - fa) AS fg, fb * fa + b * (1 - fa) AS fb, r, g, b FROM 前後)) GROUP BY i, 案;

CREATE TABLE 評 AS SELECT 文.i, 文.案, NOT regexp('var\(\s*--', 解.字) AND NOT EXISTS (SELECT 1 FROM 色々 c WHERE c.所 = '直' AND c.i = 文.i AND c.案 = 文.案 AND c.a <> 0 AND NOT EXISTS (SELECT 1 FROM 同じ s WHERE s.所 = '直' AND s.i = c.i AND s.案 = c.案 AND s.k = c.k AND s.所2 = '印')) AS 既知,
    instr(元, 'DESIGN.md') > 0 AS 決まり, 比.比 FROM 文 JOIN 解 ON 解.i = 文.i AND 解.案 = 文.案 LEFT JOIN 比 ON 比.i = 文.i AND 比.案 = 文.案 WHERE 文.案 > 0;
CREATE TABLE 結 AS SELECT 指.i, json_object('number', 番号, 'recommended', (SELECT 案 FROM 評 WHERE 評.i = 指.i ORDER BY 既知 AND NOT 決まり DESC, CASE WHEN 比 IS NULL THEN 1 WHEN 比 >= 4.5 THEN 0 ELSE 2 END, 案 LIMIT 1),
    'options', json((SELECT json_group_array(json_object('option', 案, 'uses_known_values', json(iif(既知, 'true', 'false')), 'changes_design_md', json(iif(決まり, 'true', 'false')), 'ratio', CASE WHEN 比 = CAST(比 AS INTEGER) THEN CAST(比 AS INTEGER) ELSE 比 END, 'ratio_ok', json(CASE WHEN 比 IS NULL THEN 'null' WHEN 比 >= 4.5 THEN 'true' ELSE 'false' END)) ORDER BY 案) FROM 評 WHERE 評.i = 指.i))) AS j FROM 指;

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, '引数' AS 場所, '指摘=、変数=、設計:=、先:= のどれかが渡されていない。' AS 理由, 'step 8-2 を、手順の進め方のスクリプト(順に動かす.mjs next)で、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 引
    WHERE ifnull(設計, '') = '' OR ifnull(先, '') = '' OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR (SELECT count(*) FROM 値 WHERE 名前 IN ('指摘のパス', '変数のパス')) < 2
  UNION ALL SELECT * FROM 読めない物
  UNION ALL SELECT 9, 設計, 'DESIGN.md ' || 設計 || ' を読めない。', 'DESIGN.md のパスと権限を確かめてから、もう一度実行する。', 2 FROM 引 WHERE 全文(設計) IS NULL
) ORDER BY 順;

CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', (SELECT 先 FROM 引), 'json', json((SELECT json_group_array(json(j) ORDER BY i) FROM 結)), '形', '../references/勧める案.schema.json'))
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_array('並べた: ' || (SELECT count(*) FROM 結) || ' 件の決めてもらう指摘');
