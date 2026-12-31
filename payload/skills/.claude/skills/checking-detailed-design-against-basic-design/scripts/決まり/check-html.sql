-- 突き合わせのレポートの HTML の章の順、件数、差分の並び、読めなかった資料の一覧、詳細設計にだけある仕様の振り分け、原文の欄が、一時フォルダの JSON と元のファイルに合うかを確かめる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/check-html.sql dir:=<一時フォルダ> repo:=<リポジトリのフォルダ> html:=<結果の HTML> feature:=<機能の名前>
-- 終了: 0 は合う。1 は指摘あり(指摘を 1 行ずつ標準出力に出す)。2 は呼び出しの誤りか、ファイルを読めない
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'dir') AS dir, (SELECT 値 FROM 値 WHERE 名前 = 'repo') AS repo, (SELECT 値 FROM 値 WHERE 名前 = 'html') AS html, (SELECT 値 FROM 値 WHERE 名前 = 'feature') AS feature;
CREATE TABLE H AS SELECT coalesce(全文(html), '') AS t FROM 引;
CREATE TABLE 入(o INTEGER, 名 TEXT, j TEXT);
INSERT INTO 入 SELECT o, 名, 読み解く(全文(道(dir, 名))) FROM 引, (SELECT 1 AS o, '記載の一覧.json' AS 名 UNION ALL SELECT 2, '基本設計に無い仕様.json' UNION ALL SELECT 3, '観点と資料の場所.json' UNION ALL SELECT 4, '引用の場所.json');
CREATE TABLE 欠け AS SELECT coalesce(dir <> '' AND repo <> '' AND html <> '' AND feature <> '', 0) AS 揃う FROM 引;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 2 FROM (
  SELECT 0 AS o, '引数' AS 場所, '引数が、dir:=<一時フォルダ> repo:=<リポジトリのフォルダ> html:=<結果の HTML> feature:=<機能の名前> の形でない' AS 理由, '引数の形を直して、もう一度実行する。' AS 直し方 FROM 欠け WHERE NOT 揃う
  UNION ALL SELECT 1, html, '読めない: ' || html, 'HTML のパスと読む権限を確かめてから、もう一度実行する。' FROM 引, 欠け WHERE 揃う AND 全文(html) IS NULL
  UNION ALL SELECT 1 + o, 名, 名 || CASE WHEN j IS NULL THEN ' を JSON として読めない' ELSE ' が配列でない' END, '一時フォルダのファイルを確かめてから、もう一度実行する。' FROM 入, 欠け WHERE 揃う AND coalesce(json_type(j), '') <> 'array'
) ORDER BY o;

CREATE VIEW 元(名, i, v) AS SELECT 名, CAST(e.key AS INTEGER), e.value FROM 入, json_each(入.j) e WHERE json_type(入.j) = 'array';
CREATE TABLE 記載 AS SELECT i, v FROM 元 WHERE 名 = '記載の一覧.json';
CREATE TABLE 余分 AS SELECT i, v, coalesce(v ->> '$.id', 'undefined') || '' AS id FROM 元 WHERE 名 = '基本設計に無い仕様.json';
CREATE TABLE 観点 AS SELECT i, v, coalesce(v ->> '$.id', 'undefined') || '' AS id FROM 元 WHERE 名 = '観点と資料の場所.json';
CREATE TABLE 引用 AS SELECT i, v, v ->> '$.kind' AS kind, v ->> '$.file' AS file, v ->> '$.side' AS side, coalesce(v ->> '$.owner', 'undefined') || '' AS owner,
  coalesce(v ->> '$.id', 'undefined') || '' AS id, coalesce(v ->> '$.start', 'undefined') || '' AS s, coalesce(v ->> '$.end', 'undefined') || '' AS e FROM 元 WHERE 名 = '引用の場所.json';
CREATE TABLE 読めない AS SELECT * FROM 引用 WHERE kind = '読めない資料';
CREATE TABLE 振り分け AS SELECT DISTINCT NFC(coalesce(e.value ->> '$.file', '')) AS file FROM 観点, (SELECT '$.basic' AS p UNION ALL SELECT '$.detailed') k,
  json_each(coalesce(観点.v -> k.p, '[]')) e WHERE json_type(e.value, '$.readable') = 'false';
CREATE TABLE 指定 AS SELECT DISTINCT NFC(coalesce(file, '')) AS file FROM 読めない WHERE json_type(v, '$.specified') = 'true';
-- ファイルの名前(拡張子を除く)が機能の名前を持つか
CREATE TABLE 名指し AS SELECT file, instr(NFC(CASE WHEN regexp('^.+\.[^.]*$', b) AND b <> '..' THEN 全部の語('^(.+)\.[^.]*$', b) ->> 0 ELSE b END), NFC(引.feature)) > 0 AS 持つ
  FROM (SELECT file, 名前(NFC(coalesce(file, ''))) AS b FROM (SELECT DISTINCT file FROM 読めない)), 引;
CREATE TABLE 共通の妨げ AS SELECT i, file FROM 読めない r WHERE NFC(coalesce(file, '')) NOT IN (SELECT file FROM 振り分け)
  AND ((side IS NOT '詳細設計' AND (SELECT max(持つ) FROM 名指し n WHERE n.file IS r.file)) OR (json_type(v, '$.specified') = 'true' AND side = '基本設計'));
CREATE TABLE 余分の観点 AS SELECT x.i, x.id, CAST(j.key AS INTEGER) AS k, coalesce(j.value, 'null') || '' AS vp FROM 余分 x, json_each(x.v, '$.viewpoints') j WHERE json_type(x.v, '$.viewpoints') = 'array'
  UNION ALL SELECT i, id, 0, coalesce(v ->> '$.viewpoint', 'undefined') || '' FROM 余分 WHERE coalesce(json_type(v, '$.viewpoints'), '') <> 'array' OR json_array_length(v, '$.viewpoints') = 0;
CREATE VIEW 引ける観点 AS SELECT * FROM 観点 a WHERE i = (SELECT max(i) FROM 観点 b WHERE b.id = a.id);
-- 観点ごとの、読めない基本設計の資料(観点の資料、共通の資料の順)
CREATE TABLE 妨げ AS SELECT vp, file, min(o) AS o FROM (
  SELECT p.vp, e.value ->> '$.file' AS file, CAST(e.key AS INTEGER) AS o FROM (SELECT DISTINCT vp FROM 余分の観点) p JOIN 引ける観点 a ON a.id = p.vp, json_each(a.v, '$.basic') e WHERE json_type(e.value, '$.readable') = 'false'
  UNION ALL SELECT p.vp, c.file, 1000000 + c.i FROM (SELECT DISTINCT vp FROM 余分の観点) p, 共通の妨げ c) GROUP BY vp, file;
CREATE TABLE 名札 AS SELECT p.vp, coalesce(CASE WHEN a.id IS NULL THEN '' ELSE coalesce(a.v ->> '$.area', 'undefined') END, '') || ' / ' || CASE WHEN a.id IS NULL THEN '' ELSE coalesce(a.v ->> '$.deliverable', 'undefined') END || ' / '
  || (分ける(CASE WHEN a.id IS NULL THEN p.vp ELSE coalesce(a.v ->> '$.element', 'undefined') END, ': ') ->> 0) AS 札 FROM (SELECT DISTINCT vp FROM 余分の観点) p LEFT JOIN 引ける観点 a ON a.id = p.vp;
CREATE TABLE 全体 AS SELECT i, id, NOT EXISTS (SELECT 1 FROM 余分の観点 p WHERE p.i = x.i AND NOT EXISTS (SELECT 1 FROM 妨げ b WHERE b.vp = p.vp)) AS whole FROM 余分 x;
CREATE TABLE 全体の妨げ AS SELECT w.i, b.file, min(p.k * 10000000 + b.o) AS o FROM 全体 w JOIN 余分の観点 p ON p.i = w.i JOIN 妨げ b ON b.vp = p.vp WHERE w.whole GROUP BY w.i, b.file;

-- HTML の中の記事と欄。開きの印の中の欄は、文字参照を戻す
CREATE TABLE 記事 AS SELECT c.cls, CAST(a.key AS INTEGER) AS n, a.value AS attrs, b.value AS body
  FROM (SELECT 'diff' AS cls UNION ALL SELECT 'unknown') c, H, json_each(全部の語('<article class="' || c.cls || '"([^>]*)>[\s\S]*?</article>', H.t)) a,
    json_each(全部の語('<article class="' || c.cls || '"[^>]*>([\s\S]*?)</article>', H.t)) b WHERE b.key = a.key;
CREATE TABLE 記事の欄 AS SELECT cls, n, body,
  replace(replace(replace(replace(replace(全部の語('data-kind="([^"]*)"', attrs) ->> 0, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&') AS kind,
  replace(replace(replace(replace(replace(全部の語('data-id="([^"]*)"', attrs) ->> 0, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&') AS id,
  replace(replace(replace(replace(replace(全部の語('data-items="([^"]*)"', attrs) ->> 0, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&') AS items,
  replace(replace(replace(replace(replace(coalesce(全部の語('<p class="reason">理由: ([\s\S]*?)</p>', body) ->> 0, ''), '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&') AS reason
  FROM 記事;
CREATE VIEW 差分札 AS SELECT CAST(j.key AS INTEGER) AS n, replace(replace(replace(replace(replace(全部の語('data-kind="([^"]*)"', j.value) ->> 0, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&') AS kind,
  replace(replace(replace(replace(replace(全部の語('data-id="([^"]*)"', j.value) ->> 0, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&') AS id FROM H, json_each(全部の語('<article class="diff"([^>]*)>', H.t)) j;
CREATE TABLE 札 AS SELECT * FROM 差分札;
CREATE TABLE 不明札数 AS SELECT json_array_length(全部の語('<article class="unknown"([^>]*)>', H.t)) AS n FROM H;
CREATE VIEW 不明(n, id, reason) AS SELECT n, id, reason FROM 記事の欄 WHERE cls = 'unknown' AND kind = '詳細設計にだけある仕様';
CREATE VIEW 無い差分(n, id, reason) AS SELECT n, id, reason FROM 記事の欄 WHERE cls = 'diff' AND kind = '基本設計に無い';

-- 原文の欄。差分の中の欄と、HTML の全部の欄
CREATE TABLE 枠 AS SELECT d.n, CAST(j.key AS INTEGER) AS k, coalesce(全部の語('data-kind="([^"]*)"', j.value) ->> 0, '') AS kind,
  replace(replace(replace(replace(replace(coalesce(全部の語('data-file="([^"]*)"', j.value) ->> 0, ''), '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&') AS file,
  coalesce(全部の語('data-start="([^"]*)"', j.value) ->> 0, '') AS s, coalesce(全部の語('data-end="([^"]*)"', j.value) ->> 0, '') AS e
  FROM 記事の欄 d, json_each(全部の語('<pre class="source"([^>]*)>', d.body)) j WHERE d.cls = 'diff' AND d.kind IS NOT '基本設計に無い';
CREATE TABLE 鍵の枠 AS SELECT n, k, kind || '|' || file || '|' || s || '|' || e AS 鍵 FROM 枠;
CREATE INDEX 鍵の枠の順 ON 鍵の枠(n, 鍵);
CREATE TABLE 全枠 AS SELECT CAST(a.key AS INTEGER) AS n, 全部の語('data-file="([^"]*)"', a.value) ->> 0 AS file0, 全部の語('data-start="([^"]*)"', a.value) ->> 0 AS s, 全部の語('data-end="([^"]*)"', a.value) ->> 0 AS e, b.value AS body
  FROM H, json_each(全部の語('<pre class="source"([^>]*)>[\s\S]*?</pre>', H.t)) a, json_each(全部の語('<pre class="source"[^>]*>([\s\S]*?)</pre>', H.t)) b WHERE b.key = a.key;
CREATE TABLE 全枠の字 AS SELECT n, s, e, replace(replace(replace(replace(replace(file0, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&') AS file,
  replace(replace(replace(replace(replace(body, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&') AS t FROM 全枠;

-- 合計の行と、工程成果物の行の和
CREATE TABLE 数の字 AS SELECT CAST(r.key AS INTEGER) AS 行, CAST(x.key AS INTEGER) AS c, x.value AS w
  FROM H, json_each(全部の語('<tr class="count"([^>]*)>', H.t)) r, json_each(分ける(coalesce(全部の語('data-values="([^"]*)"', r.value) ->> 0, 'null'), ',')) x;
CREATE TABLE 和 AS SELECT c.c, coalesce((SELECT CASE WHEN count(*) < (SELECT json_array_length(全部の語('<tr class="count"([^>]*)>', t)) FROM H) OR max(NOT regexp('^\s*(-?\d+)?\s*$', w)) THEN 'NaN' ELSE CAST(sum(CAST(w AS INTEGER)) AS TEXT) END
  FROM 数の字 d WHERE d.c = c.c HAVING count(*) > 0), CASE WHEN (SELECT json_array_length(全部の語('<tr class="count"([^>]*)>', t)) FROM H) THEN 'NaN' ELSE '0' END) AS 和 FROM (SELECT 0 AS c UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3) c;
CREATE TABLE 合計 AS SELECT CAST(x.key AS INTEGER) AS c, CASE WHEN regexp('^\s*(-?\d+)?\s*$', x.value) THEN CAST(CAST(x.value AS INTEGER) AS TEXT) ELSE 'NaN' END AS w
  FROM H, json_each(全部の語('<tr class="total" data-values="([^"]*)"', H.t)) r, json_each(分ける(r.value, ',')) x WHERE r.key = 0;
CREATE TABLE T AS SELECT (SELECT w FROM 合計 WHERE c = 0) AS t0, (SELECT w FROM 合計 WHERE c = 1) AS t1, (SELECT w FROM 合計 WHERE c = 2) AS t2, (SELECT w FROM 合計 WHERE c = 3) AS t3;
CREATE TABLE 件 AS SELECT (SELECT count(*) FROM 記載) AS 記載, (SELECT count(*) FROM 余分) AS 余分, (SELECT count(*) FROM 全体 WHERE whole) AS 妨げ,
  (SELECT count(*) FROM 札) AS 差分, (SELECT n FROM 不明札数) AS 不明, (SELECT count(*) FROM 札 WHERE kind = '基本設計に無い') AS 無い, (SELECT count(*) FROM 不明) AS 余分の不明;
CREATE TABLE 枠札 AS SELECT c.kind, 全部の語('class="value" data-kind="' || c.kind || '" data-value="([^"]*)">[^<]*<', H.t) ->> 0 AS v,
  replace(replace(replace(replace(replace(全部の語('class="value" data-kind="' || c.kind || '" data-value="[^"]*">([^<]*)<', H.t) ->> 0, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&') AS text
  FROM (SELECT '一致' AS kind UNION ALL SELECT '不一致' UNION ALL SELECT '結果') c, H;
CREATE TABLE まとまり AS SELECT row_number() OVER (ORDER BY CAST(j.key AS INTEGER)) AS n, j.value AS 名, CASE j.value WHEN '重大' THEN 0 WHEN '中' THEN 1 WHEN '軽' THEN 2 ELSE 3 END AS o
  FROM H, json_each(全部の語('<details class="group" data-group="([^"]*)"', H.t)) j WHERE j.value IN ('重大', '中', '軽', '基本設計に無い');
CREATE TABLE 一覧の箱 AS SELECT CAST(a.key AS INTEGER) AS n, a.value AS attrs, b.value AS body FROM H, json_each(全部の語('<ul class="files"([^>]*)>[\s\S]*?</ul>', H.t)) a,
  json_each(全部の語('<ul class="files"[^>]*>([\s\S]*?)</ul>', H.t)) b WHERE b.key = a.key;
CREATE TABLE 読めない欄 AS SELECT CAST(j.key AS INTEGER) AS n, replace(replace(replace(replace(replace(j.value, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&') AS file
  FROM H, json_each(全部の語('<li>([^<]*)</li>', coalesce(全部の語('<ul class="files" data-kind="読めない" data-count="\d+">([\s\S]*?)</ul>', H.t) ->> 0, ''))) j
  WHERE (全部の語('<ul class="files" data-kind="読めない" data-count="(\d+)">[\s\S]*?</ul>', H.t) ->> 0) <> '0';
CREATE TABLE 材料 AS SELECT CASE WHEN json_array_length(全部の語('<pre id="material">([\s\S]*?)</pre>', H.t)) = 0 THEN -1 ELSE
  (SELECT count(*) FROM json_each(分ける(replace(replace(replace(replace(replace(coalesce(全部の語('<pre id="material">([\s\S]*?)</pre>', H.t) ->> 0, ''), '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&'), '[\n\r\u2028\u2029]')) x
    WHERE x.value GLOB '- 番号: *') END AS n FROM H;

CREATE VIEW 見つけた(g, a, b, 文) AS
  SELECT 1, 0, 0, '合わない: 引用の場所.json の id ' || (SELECT group_concat(id, '、' ORDER BY o) FROM (SELECT id, (SELECT i FROM 引用 y WHERE y.id = x.id ORDER BY i LIMIT 1 OFFSET 1) AS o FROM 引用 x GROUP BY id HAVING count(*) > 1)) || ' が 2 つ以上の行で重なる'
    WHERE EXISTS (SELECT 1 FROM 引用 GROUP BY id HAVING count(*) > 1)
  UNION ALL SELECT 2, i, 0, '合わない: 引用の場所.json の読めない資料 ' || coalesce(file, 'undefined') || ' の owner か id が、ファイルの相対パスと「<ファイルの相対パス>/読めない資料」でない' FROM 読めない
    WHERE (v -> '$.owner') IS NOT (v -> '$.file') OR (v -> '$.id') IS NOT json_quote(coalesce(file, 'undefined') || '/読めない資料')
  UNION ALL SELECT 3, i, 0, '合わない: 引用の場所.json の読めない資料 ' || coalesce(file, 'undefined') || ' の side が「' || coalesce(side, 'undefined') || '」で、基本設計、詳細設計、共通のどれでもない' FROM 読めない WHERE side IS NULL OR side NOT IN ('基本設計', '詳細設計', '共通')
  UNION ALL SELECT 4, 0, 0, '合わない: 章の見出しが「' || replace(c, '|', '、') || '」で、決めた順は「突き合わせの条件とインプット、ひと目で分かる結果、仕様の件数と差分の件数、差分の一覧、確かめられなかった仕様、AI に渡す材料」'
    FROM (SELECT coalesce((SELECT group_concat(replace(replace(replace(replace(replace(j.value, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&'), '|' ORDER BY CAST(j.key AS INTEGER)) FROM H, json_each(全部の語('<h2>([^<]*)</h2>', H.t)) j), '') AS c)
    WHERE c <> '突き合わせの条件とインプット|ひと目で分かる結果|仕様の件数と差分の件数|差分の一覧|確かめられなかった仕様|AI に渡す材料'
  UNION ALL SELECT 5, 0, 0, '合わない: 仕様の件数と差分の件数の表の列が「' || replace(c, '|', '、') || '」で、決めた列は「工程成果物、基本設計の仕様、一致、不一致、確かめられない」'
    FROM (SELECT coalesce((SELECT group_concat(replace(replace(replace(replace(replace(j.value, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&'), '|' ORDER BY CAST(j.key AS INTEGER)) FROM H, json_each(全部の語('<th>([^<]*)</th>', coalesce(全部の語('<thead>([\s\S]*?)</thead>', H.t) ->> 0, ''))) j), '') AS c)
    WHERE c <> '工程成果物|基本設計の仕様|一致|不一致|確かめられない'
  UNION ALL SELECT 6, 0, 0, '合わない: 合計の行が「' || replace(total, ',', '、') || '」で、工程成果物の行を加えた値は「' || replace(sums, ',', '、') || '」' FROM (SELECT coalesce((SELECT group_concat(w, ',' ORDER BY c) FROM 合計), '') AS total, (SELECT group_concat(和, ',' ORDER BY c) FROM 和) AS sums) WHERE total <> sums
  -- 詳細設計にだけある仕様ごとに、4 つの順
  UNION ALL SELECT 7, w.i, 1, '合わない: 詳細設計にだけある仕様 ' || w.id || ' は、すべての観点に読めない基本設計の資料 ' || coalesce((SELECT group_concat(coalesce(file, ''), '、' ORDER BY o) FROM 全体の妨げ t WHERE t.i = w.i), '') || ' が当たるので確かめられなかった仕様に入るはずが、入っていない'
    FROM 全体 w WHERE w.whole AND (w.id NOT IN (SELECT id FROM 不明 WHERE id IS NOT NULL) OR w.id IN (SELECT id FROM 無い差分 WHERE id IS NOT NULL))
  UNION ALL SELECT 7, w.i, 2, '合わない: 確かめられなかった仕様 ' || w.id || ' の理由に、読めなかった資料 ' || group_concat(t.file, '、' ORDER BY t.o) || ' の名前がない'
    FROM 全体 w JOIN 全体の妨げ t ON t.i = w.i, (SELECT id, reason FROM 不明 a WHERE n = (SELECT max(n) FROM 不明 b WHERE b.id = a.id)) u WHERE u.id = w.id AND w.whole AND instr(u.reason, t.file) = 0 GROUP BY w.i
  UNION ALL SELECT 7, w.i, 3, '合わない: 詳細設計にだけある仕様 ' || w.id || ' は、すべての観点には読めない基本設計の資料が当たらないので基本設計に無い差分に入るはずが、入っていない'
    FROM 全体 w WHERE NOT w.whole AND (w.id NOT IN (SELECT id FROM 無い差分 WHERE id IS NOT NULL) OR w.id IN (SELECT id FROM 不明 WHERE id IS NOT NULL))
  UNION ALL SELECT 7, w.i, 4, '合わない: 基本設計に無い差分 ' || w.id || ' の理由に、観点 ' || group_concat(n.札, '、' ORDER BY p.k) || ' の読めなかった資料の添え書きがない'
    FROM 全体 w JOIN (SELECT id, reason FROM 無い差分 a WHERE n = (SELECT max(n) FROM 無い差分 b WHERE b.id = a.id)) u ON u.id = w.id JOIN 余分の観点 p ON p.i = w.i JOIN 名札 n ON n.vp = p.vp
    WHERE NOT w.whole AND EXISTS (SELECT 1 FROM 妨げ b WHERE b.vp = p.vp)
      AND instr(u.reason, '(観点 ' || n.札 || ' の基本設計の資料 ' || (SELECT group_concat(coalesce(file, ''), '、' ORDER BY o) FROM 妨げ b WHERE b.vp = p.vp) || ' を読めないので、その観点では基本設計に元の記載があるかを確かめられない)') = 0 GROUP BY w.i
  -- 差分ごとに、同じ場所の枠の重なり、次に記載の場所の抜け
  UNION ALL SELECT 8, d.n, 0, '合わない: 差分 ' || coalesce(d.id, 'null') || ' が、同じ場所の原文の枠を 2 つ以上持つ(' || (SELECT group_concat(replace(鍵, '|', ' '), '、' ORDER BY o) FROM (SELECT 鍵, (SELECT k FROM 鍵の枠 y WHERE y.n = x.n AND y.鍵 = x.鍵 ORDER BY k LIMIT 1 OFFSET 1) AS o FROM 鍵の枠 x WHERE x.n = d.n GROUP BY 鍵 HAVING count(*) > 1)) || ')'
    FROM 記事の欄 d WHERE d.cls = 'diff' AND d.kind IS NOT '基本設計に無い' AND EXISTS (SELECT 1 FROM 鍵の枠 x WHERE x.n = d.n GROUP BY 鍵 HAVING count(*) > 1)
  UNION ALL SELECT 8, d.n, 1 + CAST(x.key AS INTEGER) * 1000000 + q.i, '合わない: 差分 ' || coalesce(d.id, 'null') || ' が、記載 ' || x.value || ' の' || q.kind || 'の場所 ' || coalesce(q.file, 'undefined') || ' の ' || q.s || '〜' || q.e || ' 行目 を持たない'
    FROM 記事の欄 d, json_each(分ける(coalesce(d.items, 'null'), ',')) x JOIN 引用 q ON q.owner = x.value AND q.kind IN ('詳細設計', '決定の記録')
    WHERE d.cls = 'diff' AND d.kind IS NOT '基本設計に無い'
      AND NOT EXISTS (SELECT 1 FROM 鍵の枠 y WHERE y.n = d.n AND y.鍵 = q.kind || '|' || coalesce(q.v ->> '$.file', '') || '|' || coalesce(q.v ->> '$.start', '') || '|' || coalesce(q.v ->> '$.end', ''))
      AND instr(d.reason, coalesce(q.file, 'undefined') || ' の ' || q.s || '〜' || q.e || ' 行目') = 0
  UNION ALL SELECT 9, 0, 0, '合わない: 基本設計の仕様の合計が ' || coalesce(t0, 'undefined') || ' 件で、記載の一覧.json の記載の数 ' || 記載 || ' と違う' FROM T, 件 WHERE t0 IS NOT CAST(記載 AS TEXT)
  UNION ALL SELECT 10, 0, 0, '合わない: 基本設計に無い差分が ' || 無い || ' 件で、読めない基本設計の資料を持たない詳細設計にだけある仕様は ' || (余分 - 妨げ) || ' 件' FROM 件 WHERE 無い <> 余分 - 妨げ
  UNION ALL SELECT 11, 0, 0, '合わない: 確かめられなかった仕様のうち詳細設計にだけある仕様が ' || 余分の不明 || ' 件で、読めない基本設計の資料を持つ詳細設計にだけある仕様は ' || 妨げ || ' 件' FROM 件 WHERE 余分の不明 <> 妨げ
  UNION ALL SELECT 12, 0, 0, '合わない: 不一致の合計が ' || coalesce(t2, 'undefined') || ' 件で、差分の一覧は ' || 差分 || ' 件' FROM T, 件 WHERE t2 IS NOT CAST(差分 AS TEXT)
  UNION ALL SELECT 13, 0, 0, '合わない: 確かめられないの合計が ' || coalesce(t3, 'undefined') || ' 件で、確かめられなかった仕様は ' || 不明 || ' 件' FROM T, 件 WHERE t3 IS NOT CAST(不明 AS TEXT)
  UNION ALL SELECT 14, 0, 0, '合わない: 基本設計の仕様 ' || coalesce(t0, 'undefined') || ' 件が、一致、基本設計の側の不一致、基本設計の側の確かめられないの和と違う' FROM T, 件
    WHERE t0 IS NULL OR t1 IS NULL OR t2 IS NULL OR t3 IS NULL OR 'NaN' IN (t0, t1, t2, t3) OR CAST(t0 AS INTEGER) <> CAST(t1 AS INTEGER) + (CAST(t2 AS INTEGER) - (余分 - 妨げ)) + (CAST(t3 AS INTEGER) - 妨げ)
  UNION ALL SELECT 15, 0, 0, '合わない: 一致の枠の件数が、合計の行の一致 ' || coalesce((SELECT t1 FROM T), 'undefined') || ' 件と違う' FROM 枠札, T WHERE kind = '一致' AND (v IS NULL OR NOT regexp('^\s*(-?\d+)?\s*$', v) OR CAST(CAST(v AS INTEGER) AS TEXT) IS NOT t1)
  UNION ALL SELECT 16, 0, 0, '合わない: 不一致の枠の件数が、差分の一覧の ' || 差分 || ' 件と違う' FROM 枠札, 件 WHERE kind = '不一致' AND (v IS NULL OR NOT regexp('^\s*(-?\d+)?\s*$', v) OR CAST(v AS INTEGER) <> 差分)
  UNION ALL SELECT 17, 0, 0, '合わない: 結果の枠が「' || coalesce(text, 'なし') || '」で、差分から決まる値は「' || 決 || '」' FROM 枠札,
    (SELECT CASE WHEN 差分 = 0 AND 不明 = 0 THEN '完全一致' ELSE '不一致 ' || 差分 || ' 件' || CASE WHEN 差分 = 0 THEN '(確かめられない ' || 不明 || ' 件)' ELSE '' END END AS 決 FROM 件) WHERE kind = '結果' AND text IS NOT 決
  UNION ALL SELECT 18, 0, 0, '合わない: 差分の一覧のまとまりが「' || (SELECT group_concat(名, '、' ORDER BY n) FROM まとまり) || '」で、重大、中、軽、基本設計に無いの順でない'
    WHERE EXISTS (SELECT 1 FROM まとまり a JOIN まとまり b ON b.n = a.n + 1 WHERE b.o <= a.o)
  UNION ALL SELECT 19, n, 0, '合わない: インプットの資料の一覧「' || coalesce(kind, 'null') || '」の行の数 ' || 行 || ' が、見出しの件数 ' || expected || ' と違う' FROM (
    SELECT n, body, replace(replace(replace(replace(replace(全部の語('data-kind="([^"]*)"', attrs) ->> 0, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&') AS kind,
      CAST(coalesce(全部の語('data-count="([^"]*)"', attrs) ->> 0, '0') AS INTEGER) AS expected, json_array_length(全部の語('<li>', body)) AS 行 FROM 一覧の箱)
    WHERE NOT (expected = 0 AND body IN ('<li>なし</li>', '<li>依頼で指定していないので、読んでいない</li>')) AND 行 <> expected
  UNION ALL SELECT 20, 0, 0, '合わない: 読めなかった資料 ' || group_concat(file, '、' ORDER BY n) || ' が、観点に振り分けた資料でも、ファイルの名前に機能の名前を持つ資料でも、依頼で指定した資料でもない'
    FROM 読めない欄, 引 WHERE NFC(file) NOT IN (SELECT file FROM 振り分け) AND NFC(file) NOT IN (SELECT file FROM 指定)
      AND instr(NFC(CASE WHEN regexp('^.+\.[^.]*$', 名前(NFC(file))) AND 名前(NFC(file)) <> '..' THEN 全部の語('^(.+)\.[^.]*$', 名前(NFC(file))) ->> 0 ELSE 名前(NFC(file)) END), NFC(feature)) = 0 HAVING count(*) > 0
  UNION ALL SELECT 21, 0, 0, '合わない: AI に渡す材料の差分が ' || 材料.n || ' 件で、差分の一覧は ' || 差分 || ' 件' FROM 材料, 件 WHERE 材料.n <> 差分
  UNION ALL SELECT 22, n, 0, '合わない: 場所を持たない原文の欄に文がある(' || (分ける(t, '\n') ->> 0) || ')' FROM 全枠の字 WHERE file IS NULL AND t <> ''
  UNION ALL SELECT 22, n, 0, '合わない: ' || file || ' の ' || coalesce(s, 'null') || '〜' || coalesce(e, 'null') || ' 行目の原文の欄が、元のファイルの行と違う' FROM 全枠の字, 引
    WHERE file IS NOT NULL AND (NOT ファイルか(つなぐ(repo, file)) OR 行の範囲(つなぐ(repo, file), s, e) IS NOT t);

CREATE TABLE 結果 AS SELECT 文 FROM 見つけた WHERE NOT EXISTS (SELECT 1 FROM 問題) ORDER BY g, a, b;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', CASE WHEN EXISTS (SELECT 1 FROM 結果) THEN (SELECT json_group_array(文) FROM 結果)
    ELSE json_array('合う: 章 6 個、記載 ' || 記載 || ' 件、差分 ' || 差分 || ' 件、確かめられなかった仕様 ' || 不明 || ' 件、読めなかった資料 ' || (SELECT count(*) FROM 読めない欄) || ' 件、元のファイルと比べた原文の欄 ' || (SELECT count(*) FROM 全枠の字 WHERE file IS NOT NULL) || ' 個') END FROM 件
  UNION ALL SELECT '終了', EXISTS (SELECT 1 FROM 結果);
