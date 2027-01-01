-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ check-html.sql
-- 突き合わせのレポートの HTML の章の順、件数、差分の並び、読めなかった資料の一覧、詳細設計にだけある仕様の振り分け、原文の欄が、一時フォルダの JSON と元のファイルに合うかを確かめる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-html.sql dir:=<一時フォルダ> repo:=<リポジトリのフォルダ> html:=<結果の HTML> feature:=<機能の名前>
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

-- HTML の中の記事と欄。始まりのタグの中の欄は、文字参照を戻す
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
CREATE TABLE 材料 AS SELECT CASE WHEN json_array_length(全部の語('<pre id="material"[^>]*>([\s\S]*?)</pre>', H.t)) = 0 THEN -1 ELSE
  (SELECT count(*) FROM json_each(分ける(replace(replace(replace(replace(replace(coalesce(全部の語('<pre id="material"[^>]*>([\s\S]*?)</pre>', H.t) ->> 0, ''), '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&'), '[\n\r\u2028\u2029]')) x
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
-- ■ cut-source.sql
-- 記載の場所の JSON の 1 件ごとに、ファイルの行の範囲を切り出し、突き合わせる語句が範囲にあるかを確かめて書く。
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/cut-source.sql" 場所=<記載の場所の JSON> フォルダ:=<リポジトリのフォルダ> 先:=<書く JSON>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = 'フォルダ'), '') AS dir, ifnull((SELECT 値 FROM 値 WHERE 名前 = '先'), '') AS 先, ifnull((SELECT 値 FROM 値 WHERE 名前 = '場所のパス'), '') AS 元, (SELECT 中身 FROM ファイル WHERE 名前 = '場所') AS 場所;
CREATE VIEW 件 AS SELECT j.key AS n, j.value AS v, CASE WHEN json_type(j.value, '$.file') IS NULL THEN 'undefined' WHEN json_type(j.value, '$.file') = 'null' THEN 'null' ELSE json_extract(j.value, '$.file') END AS f名, CASE json_type(j.value, '$.start') WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE ifnull(json_extract(j.value, '$.start'), 'undefined') END AS s字, CASE json_type(j.value, '$.end') WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE ifnull(json_extract(j.value, '$.end'), 'undefined') END AS e字, CASE json_type(j.value, '$.start') WHEN 'null' THEN 0 ELSE 数(json_extract(j.value, '$.start')) END AS s, CASE json_type(j.value, '$.end') WHEN 'null' THEN 0 ELSE 数(json_extract(j.value, '$.end')) END AS e, ifnull(json_extract(j.value, '$.phrase'), '') AS 語, CASE json_type(j.value, '$.phrase') WHEN 'null' THEN 'null' ELSE ifnull(json_extract(j.value, '$.phrase'), 'undefined') END AS 語字, CASE WHEN ifnull(json_extract(j.value, '$.file'), '') IN ('', 0) THEN NULL ELSE つなぐ(dir, json_extract(j.value, '$.file')) END AS 道 FROM v, json_each(CASE WHEN json_type(v.場所) = 'array' THEN v.場所 ELSE '[]' END) j;
CREATE VIEW 見つけた AS SELECT *, ifnull(ファイルか(道), 0) AS 在る FROM 件;
CREATE VIEW 範囲 AS SELECT *, CASE WHEN 在る THEN 行の数(道) END AS 行数 FROM 見つけた;
CREATE VIEW 切った AS SELECT *, CASE WHEN 在る AND ifnull(整数か(s), 0) AND ifnull(整数か(e), 0) AND s >= 1 AND e >= s AND e <= 行数 THEN 行の範囲(道, s, e) END AS 本文 FROM 範囲;
CREATE VIEW 判定 AS SELECT n, v, CASE
    WHEN NOT 在る THEN 'ファイル ' || f名 || ' がない'
    WHEN 本文 IS NULL THEN '行の範囲 ' || s字 || '〜' || e字 || ' 行目がファイルの外にある'
    WHEN 語 IN ('', 0) OR instr(ifnull((SELECT group_concat(value, '') FROM json_each(全部の語('\S+', 本文))), ''), ifnull((SELECT group_concat(value, '') FROM json_each(全部の語('\S+', 字(語)))), '')) = 0 AND ifnull((SELECT group_concat(value, '') FROM json_each(全部の語('\S+', 字(語)))), '') <> '' THEN '突き合わせる語句「' || 語字 || '」が ' || s字 || '〜' || e字 || ' 行目にない'
    ELSE '' END AS 理由, 本文 FROM 切った;
CREATE VIEW 結果 AS SELECT n, json_set(v, '$.state', CASE WHEN 理由 = '' THEN '切り出せた' ELSE '判定できない' END, '$.reason', 理由, '$.text', CASE WHEN 理由 = '' THEN 本文 ELSE '' END) AS r FROM 判定;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/cut-source.sql" 場所=<JSON> フォルダ:=<フォルダ> 先:=<JSON>', '引数の形を直して、もう一度実行する。', 2 FROM v WHERE dir = '' OR 先 = '' OR 元 = ''
  UNION ALL SELECT 元, '場所の JSON を読めない: ' || 元, '場所の JSON を確かめて、もう一度実行する。', 2 FROM v WHERE EXISTS(SELECT 1 FROM 値 WHERE 名前 = '場所の誤り')
  UNION ALL SELECT 元, '場所の JSON が配列でない: ' || 元, '場所の JSON を確かめて、もう一度実行する。', 2 FROM v WHERE 場所 IS NOT NULL AND json_type(場所) <> 'array'
  UNION ALL SELECT f名, 'ファイルを読めない: ' || f名, 'ファイルの読み取りの権限を確かめて、もう一度実行する。', 1 FROM 範囲 WHERE 在る AND 行数 IS NULL;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 先, 'json', json((SELECT json_group_array(json(r)) FROM (SELECT r FROM 結果 ORDER BY n))), '形', '../references/記載の一覧.schema.json')) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '切り出した JSON を書けない: {先}', '次', '書き先のフォルダに書けるかを確かめて、もう一度実行する。') FROM v;
-- ■ list-headings.sql
-- リポジトリのフォルダの一覧か、資料の置き場の資料の一覧を、全文を読まずに 1 回で読める大きさのファイルに書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/list-headings.sql 方式:=folders repo:=<リポジトリのフォルダ> 出力先:=<一時フォルダ>
--         node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/list-headings.sql 方式:=files repo:=<リポジトリのフォルダ> form:=<形のファイル> feature:=<機能の名前> 出力先:=<一時フォルダ>
-- 終了: 0 は正常。1 は形のファイルか資料かフォルダを読めないか、書けない。2 は呼び出しの誤りか、置き場が決まりに合わない
-- 2 つ以上の step が使う理由: 引数の違い
-- 読めないフォルダ: {"終了":1,"理由":"{道} を読めない({コード})","次":"フォルダを読む権限を確かめてから、もう一度実行する。"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引(方式, repo, form, feature, 出力先, 揃う);
INSERT INTO 引 SELECT 方式, repo, form, feature, 出力先, coalesce(repo <> '' AND 出力先 <> '' AND (方式 = 'folders' OR (方式 = 'files' AND form <> '' AND feature <> '')), 0)
  FROM (SELECT (SELECT 値 FROM 値 WHERE 名前 = '方式') AS 方式, (SELECT 値 FROM 値 WHERE 名前 = 'repo') AS repo, (SELECT 値 FROM 値 WHERE 名前 = 'form') AS form,
    (SELECT 値 FROM 値 WHERE 名前 = 'feature') AS feature, (SELECT 値 FROM 値 WHERE 名前 = '出力先') AS 出力先);
CREATE TABLE 根 AS SELECT 解く(repo) AS r FROM 引 WHERE 揃う AND フォルダか(repo) AND フォルダか(出力先);

-- 形のファイルの章「資料の置き場」の表の行
CREATE TABLE 形の行 AS SELECT CAST(j.key AS INTEGER) AS i, j.value AS s FROM 引, 根, json_each(分ける(全文(引.form), '\r?\n')) j WHERE 引.方式 = 'files' AND 全文(引.form) IS NOT NULL;
CREATE TABLE 置き場 AS SELECT i, 置換0, 別 FROM (SELECT i, c ->> 0 AS c0, c ->> 1 AS 別,
    CASE WHEN substr(c ->> 0, 1, 2) = './' THEN substr(c ->> 0, 3) ELSE c ->> 0 END AS 頭なし,
    CASE WHEN substr(CASE WHEN substr(c ->> 0, 1, 2) = './' THEN substr(c ->> 0, 3) ELSE c ->> 0 END, -1) = '/'
      THEN substr(CASE WHEN substr(c ->> 0, 1, 2) = './' THEN substr(c ->> 0, 3) ELSE c ->> 0 END, 1, length(CASE WHEN substr(c ->> 0, 1, 2) = './' THEN substr(c ->> 0, 3) ELSE c ->> 0 END) - 1)
      ELSE CASE WHEN substr(c ->> 0, 1, 2) = './' THEN substr(c ->> 0, 3) ELSE c ->> 0 END END AS 置換0
  FROM (SELECT a.i, (SELECT json_group_array(刈る(x.value) ORDER BY x.key) FROM json_each(分ける(substr(a.s, 2, length(a.s) - 1 - (substr(a.s, -1) = '|' AND length(a.s) > 1)), '\|')) x) AS c
    FROM 形の行 a WHERE substr(a.s, 1, 1) = '|' AND NOT regexp('^\|\s*-', a.s) AND NOT regexp('^\|\s*フォルダ', a.s)
      AND (SELECT 刈る(h.s) FROM 形の行 h WHERE h.i <= a.i AND regexp('^## ', h.s) ORDER BY h.i DESC LIMIT 1) = '## 資料の置き場'));
CREATE TABLE 場所 AS SELECT p.i, p.別, p.置換0 AS 名, つなぐ(根.r, p.置換0) AS full FROM 置き場 p, 根 WHERE p.別 IN ('基本設計', '詳細設計', '共通') AND 在るか(つなぐ(根.r, p.置換0));

-- 歩く元。順は置き場の行の順。folders はリポジトリのフォルダの 1 つだけ
CREATE TABLE 元 AS SELECT o, full, 別, ファイルか(full) AS ファイル指定,
    coalesce(rtrim(replace(hex(zeroblob(n - k)), '00', '../') || coalesce((SELECT group_concat(value, '/' ORDER BY key) FROM json_each(分ける(full, '/')) WHERE key >= k), ''), '/'), '') AS 前
  FROM (SELECT o, full, 別, json_array_length(分ける(r, '/')) AS n,
      coalesce((SELECT min(a.key) FROM json_each(分ける(r, '/')) a LEFT JOIN json_each(分ける(full, '/')) b ON b.key = a.key WHERE b.value IS NOT a.value), json_array_length(分ける(r, '/'))) AS k
    FROM (SELECT i AS o, full, 別 FROM 場所 UNION ALL SELECT 0, 根.r, NULL FROM 根, 引 WHERE 引.方式 = 'folders'), 根);
CREATE TABLE 歩き AS WITH RECURSIVE t(o, sub, full, dir) AS (
  SELECT o, '', full, 1 FROM 元 WHERE NOT ファイル指定
  UNION ALL SELECT t.o, CASE t.sub WHEN '' THEN j.value ELSE t.sub || '/' || j.value END, 道(t.full, j.value), フォルダか(道(t.full, j.value))
    FROM t, json_each(一覧(t.full, 0)) j WHERE t.dir AND NOT リンクか(道(t.full, j.value))
      AND NOT (フォルダか(道(t.full, j.value)) AND (substr(j.value, 1, 1) = '.' OR j.value = 'node_modules')))
  SELECT o, sub, full, dir FROM t;
CREATE TABLE 候補 AS SELECT o, sub, full, 名前(full) AS 名 FROM 歩き WHERE NOT dir AND ファイルか(full)
  UNION ALL SELECT o, '', full, 名前(full) FROM 元 WHERE ファイル指定;
-- 秘密の情報のファイルは数えない
CREATE TABLE 見つけた AS SELECT 元.o, replace(c.sub, '/', char(1)) AS 順, 元.別, 元.ファイル指定 AS named,
    CASE WHEN c.sub = '' THEN 元.前 WHEN 元.前 = '' THEN c.sub ELSE 元.前 || '/' || c.sub END AS file, c.full
  FROM 候補 c JOIN 元 ON 元.o = c.o
  WHERE NOT (substr(lower(c.名), 1, 4) = '.env' OR lower(c.名) GLOB '?*.pem' OR lower(c.名) GLOB '?*.key' OR lower(c.名) GLOB '?*.p12' OR lower(c.名) GLOB '?*.pfx'
    OR substr(lower(c.名), 1, 6) = 'id_rsa' OR substr(lower(c.名), 1, 10) = 'id_ed25519' OR instr(lower(c.名), 'credential') > 0);
CREATE TABLE 資料 AS SELECT o, 順, 別, named, file, full, regexp('[^/]\.(md|txt|html|csv|tsv|adoc|rst|xml|json|yaml|yml)$', lower(file)) AS 読める,
    CASE WHEN regexp('[^/]\.(md|rst|txt)$', lower(file)) THEN 'md' WHEN regexp('[^/]\.adoc$', lower(file)) THEN 'adoc' WHEN regexp('[^/]\.html$', lower(file)) THEN 'html' ELSE '' END AS 拡
  FROM (SELECT *, row_number() OVER (PARTITION BY file ORDER BY o, 順) AS n FROM 見つけた) WHERE n = 1;
CREATE TABLE 組 AS SELECT file, 順, CASE WHEN instr(file, '/') THEN rtrim(rtrim(file, replace(file, '/', '')), '/') ELSE '.' END AS 親, 名前(file) AS 名 FROM 資料, 引 WHERE 引.方式 = 'folders' AND 読める;
CREATE TABLE 組の順 AS SELECT 組.*, row_number() OVER (PARTITION BY 親 ORDER BY 順) AS n, count(*) OVER (PARTITION BY 親) AS 数 FROM 組;

-- 行に分ける(末尾の空の行は数えない)
CREATE TABLE 読む物 AS SELECT file, full, 拡 FROM 資料, 引 WHERE 読める AND (引.方式 = 'files' OR file IN (SELECT file FROM 組の順 WHERE n <= 3));
CREATE TABLE 行 AS SELECT f.file, f.拡, CAST(j.key AS INTEGER) AS i, j.value AS s, f.len
  FROM (SELECT file, 拡, a, json_array_length(a) - (json_array_length(a) > 1 AND a ->> '$[#-1]' = '') AS len FROM (SELECT file, 拡, 分ける(全文(full), '\r?\n') AS a FROM 読む物 WHERE 全文(full) IS NOT NULL)) f, json_each(f.a) j
  WHERE CAST(j.key AS INTEGER) < f.len;
CREATE INDEX 行の順 ON 行(file, i);
CREATE TABLE 見出し AS SELECT file, 見 FROM (SELECT file, 見, row_number() OVER (PARTITION BY file ORDER BY i) AS n FROM (
  SELECT file, i, CASE
      WHEN 拡 = 'md' AND regexp('^#{1,6}\s+\S', s) THEN 刈る(全部の語('^#{1,6}\s+([\s\S]*)$', s) ->> 0)
      WHEN 拡 = 'adoc' AND regexp('^={1,6}\s+\S', s) THEN 刈る(全部の語('^={1,6}\s+([\s\S]*)$', s) ->> 0)
      WHEN 拡 = 'html' AND regexp('<[hH][1-6][^>]*>(.*?)</[hH][1-6]>', s) THEN
        刈る((SELECT coalesce(group_concat(x.value, '' ORDER BY x.key), '') FROM json_each(分ける(全部の語('<[hH][1-6][^>]*>(.*?)</[hH][1-6]>', s) ->> 0, '<[^>]*>')) x))
    END AS 見 FROM 行 WHERE 拡 <> '') WHERE 見 IS NOT NULL) WHERE n = 1;
CREATE UNIQUE INDEX 見出しの名 ON 見出し(file);
CREATE TABLE 概要 AS SELECT file, 全部の語('^[\s\S]{0,100}', 刈る(s)) ->> 0 AS 概 FROM (SELECT file, s, row_number() OVER (PARTITION BY file ORDER BY i) AS n FROM 行, 引
  WHERE 引.方式 = 'files' AND 刈る(s) <> '' AND NOT regexp('^\s*(#{1,6}|={1,6})\s', s) AND NOT regexp('^\s*\|?\s*:?-{3,}', s) AND NOT regexp('^\s*</?[hH][1-6]', s) AND NOT regexp('^\s*---\s*$', s)) WHERE n = 1;
CREATE UNIQUE INDEX 概要の名 ON 概要(file);

CREATE TABLE 項目 AS SELECT o, 順, 別, named, file, 読める, lines, 見, 概, f AS feature,
    CASE WHEN NOT named AND 読める AND 別 <> '共通' AND NOT f THEN '別の機能の文書' ELSE '' END AS 除く
  FROM (SELECT d.o, d.順, d.別, d.named, d.file, d.読める,
      CASE WHEN d.読める THEN (SELECT max(len) FROM 行 WHERE 行.file = d.file) END AS lines,
      coalesce(h.見, '') AS 見, coalesce(a.概, '') AS 概,
      instr(NFC(d.file), NFC(引.feature)) > 0 OR instr(NFC(coalesce(h.見, '')), NFC(引.feature)) > 0 OR instr(NFC(coalesce(a.概, '')), NFC(引.feature)) > 0 AS f
    FROM 資料 d JOIN 引 LEFT JOIN 見出し h ON h.file = d.file LEFT JOIN 概要 a ON a.file = d.file WHERE 引.方式 = 'files');

-- 表の 1 行。「|」は「\|」に、改行は空白にする
CREATE TABLE 表の行(k INTEGER, s TEXT);
INSERT INTO 表の行
  SELECT row_number() OVER (ORDER BY 親), '| ' || replace(replace(replace(親, '|', '\|'), char(13, 10), ' '), char(10), ' ') || ' | ' || 数 || ' | ' || replace(replace(replace(heads, '|', '\|'), char(13, 10), ' '), char(10), ' ') || ' |'
    FROM (SELECT 親, 数, group_concat(名 || ': ' || coalesce(nullif(h.見, ''), 'なし'), ' / ' ORDER BY n) AS heads FROM 組の順 g LEFT JOIN 見出し h ON h.file = g.file WHERE n <= 3 GROUP BY 親)
  UNION ALL SELECT row_number() OVER (ORDER BY o, 順), '| ' || replace(replace(replace(file, '|', '\|'), char(13, 10), ' '), char(10), ' ') || ' | ' || 別 || ' | ' || iif(読める, '読める', '読めない') || ' | ' || iif(named, 'はい', 'いいえ') || ' | ' || coalesce(lines, 'なし') || ' | '
      || replace(replace(replace(coalesce(nullif(見, ''), 'なし'), '|', '\|'), char(13, 10), ' '), char(10), ' ') || ' | ' || replace(replace(replace(coalesce(nullif(概, ''), 'なし'), '|', '\|'), char(13, 10), ' '), char(10), ' ') || ' | ' || iif(feature, 'はい', 'いいえ') || ' |'
    FROM 項目 WHERE 除く = '';

CREATE VIEW 名前の元(接頭, 頭) AS SELECT iif(方式 = 'folders', 'フォルダの一覧', '資料の一覧'),
  iif(方式 = 'folders', json_array('| フォルダ | 文書の数 | 先頭の 3 ファイルの最初の見出し |', '|---|---|---|'),
    json_array('| パス | 別 | 読めるか | 名指しの指定 | 行の数 | 最初の見出し | 概要 | 機能の名前を持つか |', '|---|---|---|---|---|---|---|---|')) FROM 引 WHERE 揃う;
CREATE VIEW 一覧の束(k, 名, 中身) AS WITH RECURSIVE c(k) AS (SELECT 0 UNION ALL SELECT k + 1 FROM c WHERE (k + 1) * 100 < (SELECT count(*) FROM 表の行))
  SELECT k, printf('%s-%03d.md', 接頭, k + 1), (SELECT group_concat(value, char(10) ORDER BY key) FROM json_each(頭)) || coalesce(char(10) || (SELECT group_concat(s, char(10) ORDER BY 表の行.k) FROM 表の行 WHERE 表の行.k BETWEEN c.k * 100 + 1 AND c.k * 100 + 100), '') || char(10) FROM c, 名前の元;

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS o, '引数' AS 場所, '引数が、方式:=folders repo:=<フォルダ> 出力先:=<フォルダ> か、方式:=files repo:=<フォルダ> form:=<形のファイル> feature:=<機能の名前> 出力先:=<フォルダ> の形でない' AS 理由, '引数の形を直して、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 引 WHERE NOT 揃う
  UNION ALL SELECT 2, repo, 'リポジトリのフォルダがない: ' || repo, 'フォルダのパスを確かめてから、もう一度実行する。', 2 FROM 引 WHERE 揃う AND NOT フォルダか(repo)
  UNION ALL SELECT 3, 出力先, '書く先のフォルダがない: ' || 出力先, 'フォルダのパスを確かめてから、もう一度実行する。', 2 FROM 引 WHERE 揃う AND NOT フォルダか(出力先)
  UNION ALL SELECT 4, form, '形のファイルを読めない: ' || form, 'ファイルのパスと読む権限を確かめてから、もう一度実行する。', 1 FROM 引, 根 WHERE 方式 = 'files' AND 全文(form) IS NULL
  UNION ALL SELECT 10 + p.i, p.置換0, CASE WHEN p.別 IN ('基本設計', '詳細設計', '共通') THEN '形のファイルの資料の置き場がない: ' || p.置換0
      ELSE '形のファイルの資料の置き場の別が、基本設計、詳細設計、共通のどれでもない: ' || p.置換0 || ' ' || coalesce(p.別, 'undefined') END, '形のファイルの章「資料の置き場」を直してから、もう一度実行する。', 2
    FROM 置き場 p WHERE p.i NOT IN (SELECT i FROM 場所)
  UNION ALL SELECT 1000000, file, file || ' を読めない', 'ファイルを読む権限を確かめてから、もう一度実行する。', 1 FROM 読む物 WHERE 全文(full) IS NULL
) ORDER BY o;

CREATE VIEW 一覧のJSON(j) AS SELECT json_group_array(json(json_object('file', file, 'side', 別, 'readable', json(iif(読める, 'true', 'false')), 'named', json(iif(named, 'true', 'false')),
  'lines', lines, 'heading', 見, 'summary', 概, 'feature', json(iif(feature, 'true', 'false')), 'excluded', 除く)) ORDER BY o, 順) FROM 項目;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', (SELECT json_group_array(json(v) ORDER BY o) FROM (
      SELECT 0 AS o, json_object('先', 道(出力先, '資料の一覧.json'), 'json', json((SELECT j FROM 一覧のJSON)), '形', '../references/資料の一覧.schema.json') AS v FROM 引 WHERE 方式 = 'files'
      UNION ALL SELECT 1, json_object('先', 道(出力先, '除いた資料.json'), 'json', json((SELECT json_group_array(json(json_object('file', file, 'lines', lines, 'reason', 除く)) ORDER BY 項目.o, 順) FROM 項目 WHERE 除く <> '')), '形', '../references/除いた資料.schema.json') FROM 引 WHERE 方式 = 'files'
      UNION ALL SELECT 2 + k, json_object('先', 道(出力先, 名), '中身', 中身) FROM 一覧の束, 引))
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない', '次', 'フォルダに書けるかを確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '表示', json_array(CASE 方式 WHEN 'folders' THEN 'フォルダ ' || (SELECT count(*) FROM 表の行) || ' 件'
      ELSE '資料 ' || (SELECT count(*) FROM 項目) || ' 件、一覧に残した資料 ' || (SELECT count(*) FROM 項目 WHERE 除く = '') || ' 件、除いた資料 ' || (SELECT count(*) FROM 項目 WHERE 除く <> '') || ' 件('
        || coalesce((SELECT '別の機能の文書 ' || count(*) || ' 件' FROM 項目 WHERE 除く <> '' HAVING count(*) > 0), 'なし') || ')' END
    || '、一覧のファイル ' || (SELECT group_concat(名, '、' ORDER BY k) FROM 一覧の束)) FROM 引 WHERE 揃う;
-- ■ make-batches.sql
-- 切り出せた記載を決まった件数の組に分け、組ごとの判定の依頼と組の一覧を書く。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/make-batches.sql" dir:=<一時フォルダ> template:=<判定の委任.md> feature:=<機能の名前> repo:=<リポジトリ> form:=<形のファイル> size:=<数>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'dir') AS dir, (SELECT 値 FROM 値 WHERE 名前 = 'template') AS tpl, (SELECT 値 FROM 値 WHERE 名前 = 'feature') AS feature,
  (SELECT 値 FROM 値 WHERE 名前 = 'repo') AS repo, (SELECT 値 FROM 値 WHERE 名前 = 'form') AS form, (SELECT 値 FROM 値 WHERE 名前 = 'size') AS size;
CREATE VIEW 引数よい AS SELECT *, CAST(size AS INTEGER) AS n, rtrim(dir, '/') || '/' AS d FROM a WHERE ifnull(dir, '') <> '' AND ifnull(tpl, '') <> '' AND ifnull(feature, '') <> '' AND ifnull(repo, '') <> '' AND ifnull(form, '') <> '' AND ifnull(size, '') <> '';
CREATE VIEW 件数よい AS SELECT * FROM 引数よい WHERE size NOT GLOB '*[^0-9]*' AND n >= 1;
-- 雛形の章「判定の委任の指示文」の、```` text のコードブロックの 1 つ目が指示文、2 つ目が記載の塊
CREATE VIEW 雛形 AS SELECT 全文(tpl) AS t FROM 件数よい;
CREATE VIEW 後ろ AS SELECT substr(t, instr(t, char(10) || '## 判定の委任の指示文' || char(10)) + 15) AS r FROM 雛形 WHERE instr(t, char(10) || '## 判定の委任の指示文' || char(10)) > 0;
CREATE VIEW 章 AS SELECT CASE WHEN instr(r, char(10) || '## ') > 0 THEN substr(r, 1, instr(r, char(10) || '## ') - 1) ELSE r END AS s FROM 後ろ;
CREATE VIEW 一つ目 AS SELECT substr(s, instr(s, '````text' || char(10)) + 9) AS x FROM 章 WHERE instr(s, '````text' || char(10)) > 0;
CREATE VIEW 指示 AS SELECT substr(x, 1, instr(x, char(10) || '````') - 1) AS 指示文, substr(x, instr(x, char(10) || '````') + 5) AS 残り FROM 一つ目 WHERE instr(x, char(10) || '````') > 0;
CREATE VIEW 二つ目 AS SELECT 指示文, substr(残り, instr(残り, '````text' || char(10)) + 9) AS y FROM 指示 WHERE instr(残り, '````text' || char(10)) > 0;
CREATE VIEW 塊 AS SELECT 指示文, substr(y, 1, instr(y, char(10) || '````') - 1) AS 記載 FROM 二つ目 WHERE instr(y, char(10) || '````') > 0;
CREATE VIEW 入力の一覧(名, j) AS SELECT k.value, 読み解く(全文(d || k.value)) FROM 件数よい, json_each('["記載の一覧.json","資料の一覧.json"]') k;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/make-batches.sql" dir:=<フォルダ> template:=<md> feature:=<名前> repo:=<フォルダ> form:=<md> size:=<数>', '引数をこの形にそろえて、もう一度実行する', 2 WHERE NOT EXISTS(SELECT 1 FROM 引数よい)
  UNION ALL SELECT 'size', '組の件数が 1 以上の整数でない: ' || size, '引数 size を直して、もう一度実行する', 2 FROM 引数よい WHERE NOT EXISTS(SELECT 1 FROM 件数よい)
  UNION ALL SELECT tpl, '雛形を読めない: ' || tpl, 'パスを確かめて、もう一度実行する', 2 FROM 件数よい WHERE 全文(tpl) IS NULL
  UNION ALL SELECT '雛形', '雛形に見出し「## 判定の委任の指示文」がない', '雛形を確かめて、もう一度実行する', 2 FROM 雛形 WHERE t IS NOT NULL AND NOT EXISTS(SELECT 1 FROM 後ろ)
  UNION ALL SELECT '雛形', '雛形の「判定の委任の指示文」の章に、指示文と記載の塊のコードブロックがない', '雛形を確かめて、もう一度実行する', 2 FROM 章 WHERE NOT EXISTS(SELECT 1 FROM 塊 WHERE 指示文 <> '' AND 記載 <> '')
  UNION ALL SELECT 名, CASE WHEN j IS NULL THEN 'JSON を読めない: ' ELSE 'JSON が配列でない: ' END || (SELECT d FROM 件数よい) || 名, '前の step が JSON を書いたかを確かめて、もう一度実行する', 2 FROM 入力の一覧 WHERE j IS NULL OR json_type(j) <> 'array';
CREATE VIEW 記載 AS SELECT CAST(row_number() OVER (ORDER BY CAST(e.key AS INTEGER)) - 1 AS INTEGER) AS i, e.value AS v FROM 入力の一覧 f, json_each(f.j) e WHERE f.名 = '記載の一覧.json' AND e.value ->> 'state' = '切り出せた';
CREATE VIEW 詳細 AS SELECT DISTINCT CAST(e.value ->> 'file' AS TEXT) AS file FROM 入力の一覧 f, json_each(f.j) e WHERE f.名 = '資料の一覧.json' AND e.value ->> 'side' = '詳細設計' AND json_type(e.value, '$.readable') = 'true' AND ifnull(e.value ->> 'excluded', '') IN ('', 0);
CREATE VIEW 組 AS SELECT i / n AS g, count(*) AS 件数, json_group_array(CAST(v ->> 'id' AS TEXT) ORDER BY i) AS ids,
  group_concat(replace(replace(replace(replace(replace(replace(記載, '<記載の識別の値>', char(1) || '1' || char(1)), '<基本設計の場所>', char(1) || '2' || char(1)), '<基本設計の原文>', char(1) || '3' || char(1)),
    char(1) || '1' || char(1), v ->> 'id'), char(1) || '2' || char(1), (v ->> 'file') || ' の ' || (v ->> 'start') || '〜' || (v ->> 'end') || ' 行目'), char(1) || '3' || char(1), ifnull(v ->> 'text', 'null')), char(10) || char(10) ORDER BY i) AS 並び
  FROM 記載, 件数よい, 塊 GROUP BY i / n;
CREATE VIEW 依頼 AS SELECT g, printf('%03d', g + 1) AS no, ids,
  replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(指示文,
    '<機能の名前>', char(1) || '1' || char(1)), '<リポジトリのフォルダ>', char(1) || '2' || char(1)), '<形のファイルのパス>', char(1) || '3' || char(1)), '<組の番号>', char(1) || '4' || char(1)), '<組の数>', char(1) || '5' || char(1)), '<記載の件数>', char(1) || '6' || char(1)), '<詳細設計の資料の一覧>', char(1) || '7' || char(1)), '<記載の塊の並び>', char(1) || '8' || char(1)),
    char(1) || '1' || char(1), feature), char(1) || '2' || char(1), repo), char(1) || '3' || char(1), form), char(1) || '4' || char(1), g + 1), char(1) || '5' || char(1), (SELECT count(*) FROM 組)), char(1) || '6' || char(1), 件数),
    char(1) || '7' || char(1), ifnull((SELECT group_concat('- ' || file, char(10) ORDER BY file) FROM 詳細), 'なし')), char(1) || '8' || char(1), 並び) || char(10) AS 文
  FROM 組, 塊, 件数よい;
CREATE VIEW 書く物(k, o) AS
  SELECT g, json_object('先', d || '判定の依頼-' || no || '.txt', '中身', 文) FROM 依頼, 件数よい
  UNION ALL SELECT 1000000, json_object('先', d || '組の一覧.json', 'json', json((SELECT json_group_array(json_object('no', no, 'request', '判定の依頼-' || no || '.txt', 'ids', json(ids)) ORDER BY g) FROM 依頼)), '形', '../references/組の一覧.schema.json') FROM 件数よい;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_group_array(json(o) ORDER BY k) FROM 書く物
  UNION ALL SELECT '書けない', json_object('理由', '判定の依頼を書けない: {先}', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する')
  UNION ALL SELECT '表示', json_array('組の数: ' || (SELECT count(*) FROM 組) || char(10) || '詳細設計の資料: ' || (SELECT count(*) FROM 詳細) || ' 件' || ifnull((SELECT group_concat(char(10) || '判定の依頼-' || no || '.txt', '' ORDER BY g) FROM 依頼), ''));
-- ■ read-verdicts.sql
-- 判定者の返り値のファイルを読み、値の決まりとの照らし合わせ(確かめる)、判定の結果の書き出し(書く)、書いた結果の確かめ(照らす)のどれかを行う
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/read-verdicts.sql すること:=確かめる|書く|照らす 作業:=<一時フォルダ> 根:=<リポジトリのフォルダ> [指示:=<判定の委任.md> 組:=<番号> 書き直し:=はい]
-- 終了: 0 は外れた箇所なし。1 は外れた箇所あり。2 は呼び出しの誤りか、読めないか、書けない
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
-- 何度も引く中間の結果は表にする(ビューのままだと、引くたびに計算し直して遅くなる)
CREATE VIEW 引数(事, 作業, 根) AS SELECT a.値, b.値, c.値 FROM 値 a, 値 b, 値 c
  WHERE a.名前 = 'すること' AND b.名前 = '作業' AND c.名前 = '根' AND a.値 IN ('確かめる', '書く', '照らす') AND b.値 <> '' AND c.値 <> '';
CREATE VIEW 指示(道) AS SELECT 値 FROM 値 WHERE 名前 = '指示' AND 値 <> '';
CREATE VIEW 番号(no) AS SELECT iif(length(値) >= 3, 値, substr('000' || 値, -3)) FROM 値 WHERE 名前 = '組' AND 値 <> '';
CREATE VIEW 直し(済) AS SELECT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '書き直し' AND 値 <> '');
-- 一時フォルダの JSON。どれを読むかは、することで決まる
CREATE VIEW 要る(o, 名) AS SELECT o, 名 FROM 引数, (SELECT 1 AS o, '組の一覧.json' AS 名, '' AS 事の
    UNION ALL SELECT 2, '記載の一覧.json', '書く照らす' UNION ALL SELECT 3, '判定の結果.json', '照らす' UNION ALL SELECT 4, '引用の場所.json', '照らす')
  WHERE 事の = '' OR instr(事の, 事);
CREATE TABLE 入力 AS WITH t(o, 名, 道, 字, j) AS ( SELECT o, 名, 作業 || '/' || 名, 全文(作業 || '/' || 名), 読み解く(全文(作業 || '/' || 名)) FROM 要る, 引数) SELECT * FROM t;
CREATE TABLE 組 AS WITH t(bi, no, ids, 依頼) AS ( SELECT CAST(j.key AS INTEGER), j.value ->> 'no', j.value -> 'ids', j.value ->> 'request'
  FROM 入力, json_each(入力.j) j, 引数 WHERE 名 = '組の一覧.json' AND json_type(入力.j) = 'array' AND (事 <> '確かめる' OR j.value ->> 'no' IS (SELECT no FROM 番号))) SELECT * FROM t;
CREATE TABLE 返り値 AS WITH t(bi, no, ids, 道) AS ( SELECT bi, no, ids, 作業 || '/判定の返り値-' || no
    || iif(iif(事 = '確かめる', (SELECT 済 FROM 直し), 在るか(作業 || '/判定の返り値-' || no || '-書き直し.txt')), '-書き直し', '') || '.txt'
  FROM (SELECT * FROM 組 GROUP BY iif((SELECT 事 FROM 引数) = '確かめる', 0, bi) HAVING bi = MIN(bi)), 引数) SELECT * FROM t;
-- 「記載: 」で始まる行から空行の前までが 1 つの塊
CREATE TABLE 塊行 AS WITH t(bi, b, i, name, value) AS (   WITH l AS MATERIALIZED (SELECT r.bi, CAST(j.key AS INTEGER) AS i, j.value AS s FROM (SELECT bi, 分ける(全文(道), '\r?\n') AS a FROM 返り値 WHERE 全文(道) IS NOT NULL) r, json_each(r.a) j),
  g AS (SELECT bi, i, s, SUM(substr(s, 1, 4) = '記載: ' OR 刈る(s) = '') OVER (PARTITION BY bi ORDER BY i) AS g FROM l),
  h AS (SELECT bi, i, s, g, FIRST_VALUE(s) OVER (PARTITION BY bi, g ORDER BY i) AS 頭, FIRST_VALUE(i) OVER (PARTITION BY bi, g ORDER BY i) AS b FROM g)
  SELECT bi, b, i, iif(instr(s, ': '), substr(s, 1, instr(s, ': ') - 1), ''), iif(instr(s, ': '), 刈る(substr(s, instr(s, ': ') + 2)), s) FROM h WHERE substr(頭, 1, 4) = '記載: ') SELECT * FROM t;
CREATE TABLE 塊 AS WITH t(bi, b, id, 中, 重) AS ( SELECT h.bi, h.b, h.value,
  EXISTS (SELECT 1 FROM 返り値 r, json_each(r.ids) x WHERE r.bi = h.bi AND x.type = 'text' AND x.value = h.value),
  row_number() OVER (PARTITION BY h.bi, h.value ORDER BY h.b) > 1
  FROM 塊行 h WHERE h.i = h.b) SELECT * FROM t;
CREATE TABLE 値行 AS WITH t(bi, b, id, name, i, value) AS ( SELECT k.bi, k.b, k.id, h.name, h.i, h.value FROM 塊 k JOIN 塊行 h ON h.bi = k.bi AND h.b = k.b WHERE k.中 AND NOT k.重) SELECT * FROM t;
CREATE TABLE 一つ AS WITH t(bi, b, id, 判定, 重さ, 理由) AS (   WITH v AS MATERIALIZED (SELECT * FROM 値行)
  SELECT k.bi, k.b, k.id,
    (SELECT value FROM v WHERE v.bi = k.bi AND v.b = k.b AND name = '判定' ORDER BY i LIMIT 1),
    (SELECT value FROM v WHERE v.bi = k.bi AND v.b = k.b AND name = '重さ' ORDER BY i LIMIT 1),
    (SELECT value FROM v WHERE v.bi = k.bi AND v.b = k.b AND name = '理由' ORDER BY i LIMIT 1)
  FROM 塊 k WHERE k.中 AND NOT k.重) SELECT * FROM t;
CREATE TABLE 文数 AS WITH t(bi, b, id, n, 理由) AS ( SELECT bi, b, id, length(理由) - length(replace(理由, '。', '')) + (刈る(全部の語('([^。]*)$', 理由) ->> 0) <> ''), 理由 FROM 一つ WHERE 理由 IS NOT NULL) SELECT * FROM t;
-- 場所と語句の行は、出た順に組にする
CREATE VIEW 種類(kk, kind) AS SELECT 10, '詳細設計' UNION ALL SELECT 11, '決定の記録';
CREATE TABLE 場 AS WITH t(bi, b, kind, n, v) AS ( SELECT bi, b, kind, row_number() OVER (PARTITION BY bi, b, kind ORDER BY i) - 1, value FROM 値行 JOIN 種類 ON name = kind || 'の場所') SELECT * FROM t;
CREATE TABLE 句 AS WITH t(bi, b, kind, n, v) AS ( SELECT bi, b, kind, row_number() OVER (PARTITION BY bi, b, kind ORDER BY i) - 1, value FROM 値行 JOIN 種類 ON name = kind || 'の照合する語句') SELECT * FROM t;
CREATE TABLE 調べ AS WITH t(bi, b, id, kk, kind, 組数, 句数, なし有) AS (   WITH p AS MATERIALIZED (SELECT * FROM 場), q AS MATERIALIZED (SELECT * FROM 句)
  SELECT o.bi, o.b, o.id, t.kk, t.kind,
    (SELECT COUNT(*) FROM p WHERE p.bi = o.bi AND p.b = o.b AND p.kind = t.kind),
    (SELECT COUNT(*) FROM q WHERE q.bi = o.bi AND q.b = o.b AND q.kind = t.kind),
    (SELECT COUNT(*) FROM p WHERE p.bi = o.bi AND p.b = o.b AND p.kind = t.kind AND p.v = 'なし')
  FROM 一つ o, 種類 t
  -- 判定が「不一致」でないのに決定の記録の場所があるときは、中を確かめない
  WHERE NOT (t.kind = '決定の記録' AND o.判定 IS NOT '不一致' AND EXISTS (SELECT 1 FROM p WHERE p.bi = o.bi AND p.b = o.b AND p.kind = t.kind AND p.v <> 'なし'))) SELECT * FROM t;
CREATE TABLE 組場 AS WITH t(bi, b, id, kk, kind, n, 場所, 語句, 分) AS (   WITH p AS MATERIALIZED (SELECT * FROM 場), q AS MATERIALIZED (SELECT * FROM 句)
  SELECT s.bi, s.b, s.id, s.kk, s.kind, p.n, p.v, q.v, iif(regexp('^(.+) の (\d+)〜(\d+) 行目$', p.v), p.v, '')
  FROM 調べ s JOIN p ON p.bi = s.bi AND p.b = s.b AND p.kind = s.kind JOIN q ON q.bi = p.bi AND q.b = p.b AND q.kind = p.kind AND q.n = p.n
  WHERE s.組数 > 0 AND s.組数 = s.句数) SELECT * FROM t;
CREATE TABLE 解 AS WITH t(bi, b, id, kk, kind, n, 場所, 語句, 合, file, s, e) AS ( SELECT bi, b, id, kk, kind, n, 場所, 語句, 分 <> '',
  全部の語('^(.+) の \d+〜\d+ 行目$', 分) ->> 0, CAST(全部の語('の (\d+)〜\d+ 行目$', 分) ->> 0 AS INTEGER), CAST(全部の語('〜(\d+) 行目$', 分) ->> 0 AS INTEGER) FROM 組場) SELECT * FROM t;
CREATE TABLE 解道 AS WITH t(bi, b, id, kk, kind, n, 場所, 語句, 合, file, s, e, 道) AS ( SELECT 解.*, iif(substr(つなぐ(実体(根), file), 1, length(実体(根)) + 1) = 実体(根) || '/' AND ファイルか(つなぐ(実体(根), file)), つなぐ(実体(根), file), NULL) FROM 解, 引数) SELECT * FROM t;
CREATE TABLE 外れ AS WITH t(bi, b, k, k2, k3, id, name, how, rule) AS (   SELECT bi, b, 0, 0, 0, id, '記載', iif(中, '同じ記載の塊が 2 つ以上ある', '組にない記載'), '組の記載の識別の値と過不足なく 1 つずつ一致する' FROM 塊 WHERE NOT 中 OR 重
  UNION ALL SELECT o.bi, o.b, 1, n.key, 0, o.id, n.value, iif(c.n IS NULL, '行がない', '行が 2 つ以上ある'), '塊は「' || n.value || ': 」の行を 1 つ持つ'
    FROM 一つ o, json_each('["判定","重さ","理由"]') n LEFT JOIN (SELECT bi, b, name, COUNT(*) AS n FROM 値行 GROUP BY bi, b, name) c ON c.bi = o.bi AND c.b = o.b AND c.name = n.value
    WHERE c.n IS NULL OR c.n > 1
  UNION ALL SELECT bi, b, 4, i, 0, id, iif(name = '', '(名前のない行)', name), '決めた名前の行でない(' || value || ')', '塊は「記載」「判定」「重さ」「詳細設計の場所」「詳細設計の照合する語句」「決定の記録の場所」「決定の記録の照合する語句」「理由」の行だけを持つ'
    FROM 値行 WHERE name NOT IN ('記載', '判定', '重さ', '詳細設計の場所', '詳細設計の照合する語句', '決定の記録の場所', '決定の記録の照合する語句', '理由')
  UNION ALL SELECT bi, b, 5, 0, 0, id, '判定', '値が「' || 判定 || '」', '「一致」「不一致」「判定できない」のどれか 1 つ' FROM 一つ WHERE 判定 NOT IN ('一致', '不一致', '判定できない')
  UNION ALL SELECT bi, b, 6, 0, 0, id, '重さ', '値が「' || 重さ || '」', '判定が「不一致」なら「重大」「中」「軽」のどれか 1 つ' FROM 一つ WHERE 判定 IS '不一致' AND 重さ NOT IN ('重大', '中', '軽')
  UNION ALL SELECT bi, b, 7, 0, 0, id, '重さ', '値が「' || 重さ || '」', '判定が「不一致」でなければ「なし」' FROM 一つ WHERE 判定 IS NOT '不一致' AND 重さ <> 'なし'
  UNION ALL SELECT bi, b, 8, 0, 0, id, '理由', n || ' 文ある', '1〜2 文' FROM 文数 WHERE n < 1 OR n > 2
  UNION ALL SELECT bi, b, 9, 0, 0, id, '理由', '行の番号を持つ', '「<数字> 行目」の形の行の番号を持たない' FROM 文数 WHERE regexp('\d+\s*行目', 理由)
  UNION ALL SELECT o.bi, o.b, 11, 0, 0, o.id, '決定の記録の場所', '判定が「不一致」でないのに場所がある', '判定が「不一致」でなければ「なし」' FROM 一つ o
    WHERE o.判定 IS NOT '不一致' AND EXISTS (SELECT 1 FROM 場 p WHERE p.bi = o.bi AND p.b = o.b AND p.kind = '決定の記録' AND p.v <> 'なし')
  UNION ALL SELECT bi, b, kk, 0, 0, id, kind || 'の場所', '行がない', '「<相対パス> の <開始の行>〜<終了の行> 行目」か「なし」' FROM 調べ WHERE 組数 = 0
  UNION ALL SELECT bi, b, kk, 0, 0, id, kind || 'の照合する語句', '組の行がそろわない', '場所の行と突き合わせる語句の行を 1 組ずつ持つ' FROM 調べ WHERE 組数 > 0 AND 組数 <> 句数
  UNION ALL SELECT bi, b, kk, 0, 0, id, kind || 'の場所', '「なし」とほかの場所が並ぶ', '「なし」は、組が 1 つだけのときに限る' FROM 調べ WHERE 組数 > 1 AND 組数 = 句数 AND なし有
  UNION ALL SELECT bi, b, kk, 1, n, id, kind || 'の照合する語句', '場所が「なし」なのに語句が「なし」でない', '場所が「なし」なら「なし」' FROM 解 WHERE 場所 = 'なし' AND 語句 <> 'なし'
  UNION ALL SELECT bi, b, kk, 1, n, id, kind || 'の場所', '形が違う(' || 場所 || ')', '「<相対パス> の <開始の行>〜<終了の行> 行目」か「なし」' FROM 解 WHERE 場所 <> 'なし' AND NOT 合
  UNION ALL SELECT bi, b, kk, 1, n, id, kind || 'の場所', '行の範囲が逆か 0 から始まる(' || 場所 || ')', '開始の行と終了の行が 1 以上の整数で、開始の行が終了の行以下' FROM 解 WHERE 合 AND (s < 1 OR e < s)
  UNION ALL SELECT bi, b, kk, 1, n, id, kind || 'の場所', 'パス ' || file || ' のファイルがリポジトリのフォルダの中にない', 'リポジトリのフォルダからの相対パスで、あるファイルを指す' FROM 解道 WHERE 合 AND s >= 1 AND e >= s AND 道 IS NULL
  UNION ALL SELECT bi, b, kk, 1, n, id, kind || 'の場所', '行の範囲がファイルの外にある(' || 場所 || ')', '終了の行がファイルの行の数以下' FROM 解道 WHERE 合 AND s >= 1 AND e >= s AND 道 IS NOT NULL AND e > 行の数(道)
  UNION ALL SELECT bi, b, kk, 1, n, id, kind || 'の照合する語句', '場所があるのに語句がない', '場所の行の範囲にある語句をそのまま写した 1 句' FROM 解道 WHERE 合 AND s >= 1 AND e >= s AND 道 IS NOT NULL AND e <= 行の数(道) AND 語句 IN ('', 'なし')
  UNION ALL SELECT bi, b, kk, 1, n, id, kind || 'の照合する語句', '語句「' || 語句 || '」が ' || 場所 || ' にない', '場所の行の範囲にある語句をそのまま写した 1 句' FROM 解道 WHERE 合 AND s >= 1 AND e >= s AND 道 IS NOT NULL AND e <= 行の数(道) AND 語句 NOT IN ('', 'なし')
    AND instr(COALESCE((SELECT group_concat(value, '') FROM json_each(全部の語('\S+', NFC(行の範囲(道, s, e))))), ''), COALESCE((SELECT group_concat(value, '') FROM json_each(全部の語('\S+', NFC(語句)))), '')) = 0
  -- 組の記載のうち、塊のないもの
  UNION ALL SELECT r.bi, 1e9, 0, x.key, 0, x.value, '記載', '塊がない', '組の記載の識別の値と過不足なく 1 つずつ一致する' FROM 返り値 r, json_each(r.ids) x
    WHERE x.type <> 'text' OR NOT EXISTS (SELECT 1 FROM 塊 k WHERE k.bi = r.bi AND k.id = x.value)) SELECT * FROM t;
CREATE TABLE 指摘 AS WITH t(o, bi, 行) AS ( SELECT row_number() OVER (ORDER BY bi, b, k, k2, k3), bi, json_object('id', id, 'name', name, 'how', how, 'rule', rule) FROM 外れ) SELECT * FROM t;
-- 書き直しの依頼の雛形
CREATE VIEW 雛形(後) AS SELECT substr(全文(道), instr(全文(道), char(10) || '## 書き直しの指示文' || char(10))) FROM 指示 WHERE instr(全文(道), char(10) || '## 書き直しの指示文' || char(10));
CREATE VIEW 指示文(t) AS SELECT 全部の語('````text\n([\s\S]*?)\n````', 後) ->> 0 FROM 雛形 WHERE regexp('````text\n[\s\S]*?\n````', 後);
-- ここから書くと照らす。返り値の判定を、記載の一覧の順に並べる
CREATE VIEW 後塊(id, bi, b) AS SELECT id, bi, b FROM (SELECT id, bi, b, row_number() OVER (PARTITION BY id ORDER BY bi DESC, b DESC) AS n FROM 塊) WHERE n = 1;
CREATE VIEW 記(o, id, 切れた, 理由) AS SELECT CAST(j.key AS INTEGER), CAST(j.value ->> 'id' AS TEXT), j.value ->> 'state' IS '切り出せた', COALESCE(CAST(j.value ->> 'reason' AS TEXT), 'undefined')
  FROM 入力, json_each(入力.j) j WHERE 名 = '記載の一覧.json' AND json_type(入力.j) = 'array';
CREATE TABLE 判 AS WITH t(o, id, verdict, severity, reason, bi, b) AS (   WITH k AS MATERIALIZED (SELECT * FROM 後塊), o1 AS MATERIALIZED (SELECT * FROM 一つ)
  SELECT m.o, m.id, iif(m.切れた, o1.判定, '判定できない'), iif(m.切れた, o1.重さ, 'なし'), iif(m.切れた, o1.理由, m.理由), iif(m.切れた, k.bi, NULL), iif(m.切れた, k.b, NULL)
  FROM 記 m LEFT JOIN k ON k.id = m.id LEFT JOIN o1 ON o1.bi = k.bi AND o1.b = k.b) SELECT * FROM t;
-- 「なし」を除いた場所に 1 から番号を付け、同じ番号の順の語句を当てる
CREATE TABLE 引 AS WITH t(o, kk, n, owner, kind, file, s, e, phrase) AS (   WITH j AS MATERIALIZED (SELECT * FROM 判), p AS MATERIALIZED (SELECT *, row_number() OVER (PARTITION BY bi, b, kind ORDER BY n) - 1 AS n2 FROM 解 WHERE 場所 <> 'なし'), q AS MATERIALIZED (SELECT * FROM 句)
  SELECT j.o, p.kk, p.n2 + 1, j.id, p.kind, p.file, p.s, p.e, q.v
  FROM j JOIN p ON p.bi = j.bi AND p.b = j.b LEFT JOIN q ON q.bi = p.bi AND q.b = p.b AND q.kind = p.kind AND q.n = p.n2
  WHERE p.kind = '詳細設計' OR j.verdict = '不一致') SELECT * FROM t;
CREATE VIEW 鍵(k) AS SELECT json_array(owner, kind, file, CAST(s AS TEXT), CAST(e AS TEXT), phrase) FROM 引;
CREATE TABLE 済 AS WITH t(id, v) AS ( SELECT id, v FROM (SELECT CAST(j.value ->> 'id' AS TEXT) AS id, j.value AS v, row_number() OVER (PARTITION BY j.value ->> 'id' ORDER BY CAST(j.key AS INTEGER) DESC) AS n
  FROM 入力, json_each(入力.j) j WHERE 名 = '判定の結果.json' AND json_type(入力.j) = 'array') WHERE n = 1) SELECT * FROM t;
CREATE VIEW 場所の字(k) AS SELECT json_array(COALESCE(CAST(j.value ->> 'owner' AS TEXT), ''), COALESCE(j.value ->> 'kind', ''), COALESCE(j.value ->> 'file', ''), COALESCE(CAST(j.value ->> 'start' AS TEXT), ''), COALESCE(CAST(j.value ->> 'end' AS TEXT), ''), COALESCE(CAST(j.value ->> 'phrase' AS TEXT), ''))
  FROM 入力, json_each(入力.j) j WHERE 名 = '引用の場所.json' AND j.value ->> 'kind' IN ('詳細設計', '決定の記録') AND CAST(j.value ->> 'owner' AS TEXT) IN (SELECT id FROM 記);
CREATE VIEW 合わない(o, k, t) AS
  SELECT b.o, n.key, iif(w.id IS NULL, '合わない: 判定の結果.json に記載 ' || b.id || ' がない', '合わない: 判定の結果.json の記載 ' || b.id || ' の ' || n.value || ' が返り値と違う')
    FROM 判 b, json_each('["verdict","severity","reason"]') n LEFT JOIN 済 w ON w.id = b.id
    WHERE (w.id IS NULL AND n.key = 0) OR (w.id IS NOT NULL AND COALESCE(CAST(w.v ->> n.value AS TEXT), 'undefined') <> CASE n.key WHEN 0 THEN b.verdict WHEN 1 THEN b.severity ELSE b.reason END)
  UNION ALL SELECT 1e9, 0, '合わない: 判定の結果.json の件数 ' || (SELECT COUNT(*) FROM 済) || ' が返り値の件数 ' || (SELECT COUNT(*) FROM 判) || ' と違う' WHERE (SELECT COUNT(*) FROM 済) <> (SELECT COUNT(*) FROM 判)
  UNION ALL SELECT 2e9, 0, '合わない: 引用の場所.json の詳細設計と決定の記録の場所が、返り値の場所と違う' WHERE (SELECT json_group_array(k ORDER BY k) FROM 鍵) <> (SELECT json_group_array(k ORDER BY k) FROM 場所の字);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS o, 0 AS p, 0 AS r, '引数' AS 場所, '使い方: すること:=確かめる|書く|照らす、作業:=、根:= が要る。' AS 理由, '引数を足して、もう一度実行する。' AS 直し方, 2 AS 終了 WHERE NOT EXISTS (SELECT 1 FROM 引数)
  UNION ALL SELECT 0, 1, 0, '引数', '確かめるには、指示:= と 組:= が要る。', '引数を足して、もう一度実行する。', 2 FROM 引数 WHERE 事 = '確かめる' AND (NOT EXISTS (SELECT 1 FROM 指示) OR NOT EXISTS (SELECT 1 FROM 番号))
  UNION ALL SELECT 1, o, 0, 道, 'ファイルを読めない: ' || 道, '一時フォルダのファイルを確かめる。', 2 FROM 入力 WHERE 字 IS NULL
  UNION ALL SELECT 1, o, 1, 道, 'JSON を読めない: ' || 道, '一時フォルダの JSON を確かめる。', 2 FROM 入力 WHERE 字 IS NOT NULL AND j IS NULL
  UNION ALL SELECT 1, o, 2, 道, 'JSON が配列でない: ' || 道, '一時フォルダの JSON を確かめる。', 2 FROM 入力 WHERE j IS NOT NULL AND json_type(j) <> 'array'
  UNION ALL SELECT 2, 0, 0, '組', '組の一覧.json に組 ' || no || ' がない', '組の番号を確かめる。', 2 FROM 引数, 番号 WHERE 事 = '確かめる' AND NOT EXISTS (SELECT 1 FROM 組)
  UNION ALL SELECT 3, bi, 0, 道, 'ファイルを読めない: ' || 道, '判定の返り値のファイルを確かめる。', 2 FROM 返り値 WHERE 全文(道) IS NULL
  UNION ALL SELECT 3, bi, 1, 道, '返り値 ' || 名前(道) || ' が値の決まりに合わない(記載 ' || (行 ->> 'id') || ' の ' || (行 ->> 'name') || ': ' || (行 ->> 'how') || ')', '返り値を確かめる。', 2
    FROM (SELECT *, MIN(o) FROM 指摘 GROUP BY bi) JOIN 返り値 USING (bi), 引数 WHERE 事 <> '確かめる'
  UNION ALL SELECT 4, 0, 0, '指示', iif(全文(道) IS NULL, 'ファイルを読めない: ' || 道, iif(EXISTS (SELECT 1 FROM 雛形), '雛形の「## 書き直しの指示文」の章に指示文のコードブロックがない', '雛形に見出し「## 書き直しの指示文」がない')), '指示の文書を確かめる。', 2
    FROM 指示, 引数 WHERE 事 = '確かめる' AND (SELECT 済 FROM 直し) = 0 AND EXISTS (SELECT 1 FROM 外れ) AND NOT EXISTS (SELECT 1 FROM 指示文)
  UNION ALL SELECT 4, 1, 0, '依頼', 'ファイルを読めない: ' || 作業 || '/' || 依頼, '判定の依頼のファイルを確かめる。', 2 FROM 組, 引数 WHERE 事 = '確かめる' AND (SELECT 済 FROM 直し) = 0 AND EXISTS (SELECT 1 FROM 外れ) AND 全文(作業 || '/' || 依頼) IS NULL
  UNION ALL SELECT 5, o, 0, id, '記載 ' || id || ' の返り値がない', '判定の返り値を確かめる。', 2 FROM 判, 引数 WHERE 事 <> '確かめる' AND verdict IS NULL
  ) ORDER BY o, p, r;
CREATE VIEW 一覧の行(t) AS SELECT '- 記載 ' || (行 ->> 'id') || ' の ' || (行 ->> 'name') || ': ' || (行 ->> 'how') || '(決まり: ' || (行 ->> 'rule') || ')' FROM 指摘 ORDER BY o;
CREATE VIEW 出す物(名前, 中身) AS
  WITH 行 AS MATERIALIZED (SELECT t FROM 一覧の行), 結 AS MATERIALIZED (SELECT * FROM 判 ORDER BY o), 用 AS MATERIALIZED (SELECT * FROM 引 ORDER BY o, kk, n), 違 AS MATERIALIZED (SELECT t FROM 合わない ORDER BY o, k),
  事 AS (SELECT 事, 作業 FROM 引数)
  SELECT '書く', json_array(json_object('先', 作業 || '/書き直しの依頼-' || no || '.txt', '中身',
      rtrim_1 || char(10) || char(10) || '前に返した返り値:' || char(10) || 返_1 || char(10) || char(10) || replace_1 || char(10)))
    FROM (SELECT 作業, no,
      iif(substr(全文(作業 || '/' || 依頼), -1) = char(10), substr(全文(作業 || '/' || 依頼), 1, length(全文(作業 || '/' || 依頼)) - 1), 全文(作業 || '/' || 依頼)) AS rtrim_1,
      iif(substr(全文(道), -1) = char(10), substr(全文(道), 1, length(全文(道)) - 1), 全文(道)) AS 返_1,
      replace(t, '<外れた箇所の一覧>', (SELECT group_concat(t, char(10)) FROM 行)) AS replace_1
      FROM 事, 組 JOIN 返り値 USING (bi, no, ids), 指示文 WHERE 事 = '確かめる' AND (SELECT 済 FROM 直し) = 0 AND EXISTS (SELECT 1 FROM 行))
  UNION ALL SELECT '書く', json_array(
      json_object('先', 作業 || '/判定の結果.json', 'json', json((SELECT json_group_array(json_object('id', id, 'verdict', verdict, 'severity', severity, 'reason', reason)) FROM 結)), '形', '../references/判定の結果.schema.json'),
      json_object('先', 作業 || '/判定の引用.json', 'json', json((SELECT json_group_array(json_object('id', owner || '/' || kind || '/' || n, 'owner', owner, 'kind', kind, 'file', file, 'start', s, 'end', e, 'phrase', phrase)) FROM 用)), '形', '../references/判定の引用.schema.json'))
    FROM 事 WHERE 事 = '書く'
  UNION ALL SELECT '表示', CASE 事
      WHEN '確かめる' THEN iif(EXISTS (SELECT 1 FROM 行), (SELECT json_group_array(t) FROM 行), json_array('外れた箇所: なし'))
      WHEN '書く' THEN json_array('判定: ' || (SELECT COUNT(*) FROM 結) || ' 件、詳細設計と決定の記録の場所: ' || (SELECT COUNT(*) FROM 用) || ' 件')
      ELSE iif(EXISTS (SELECT 1 FROM 違), (SELECT json_group_array(t) FROM 違), json_array('返り値との一致: 判定の結果.json と引用の場所.json が返り値と合う')) END FROM 事
  UNION ALL SELECT '終了', CAST(CASE 事 WHEN '確かめる' THEN EXISTS (SELECT 1 FROM 行) WHEN '照らす' THEN EXISTS (SELECT 1 FROM 違) ELSE 0 END AS TEXT) FROM 事
  UNION ALL SELECT '書けない', json_object('理由', iif(事 = '書く', '判定の結果.json か判定の引用.json を書けない', '{先} を書けない。'), '次', '一時フォルダに書けるかを確かめる。', '終了', iif(事 = '書く', 2, 1)) FROM 事;
-- ■ render-html.sql
-- 突き合わせのレポートの画面の値を作る。詳細設計と決定の記録の原文は、引用の場所.json の行の範囲で、元のファイルから切り出す
-- 表 入力(j) は記載の一覧.json。表 ファイル の名: 観点、判定、余分(基本設計に無い仕様.json)、引用、repo、feature、request、started、指定基本、指定詳細、指定決定
CREATE TABLE 準備 AS SELECT
  定め('e', '{"手順":[["&","g","&amp;"],["<","g","&lt;"],[">","g","&gt;"],["\"","g","&quot;"],["''","g","&#39;"]]}') AS a,
  定め('詰め', '{"手順":[["\\s+","g",""]]}') AS b, 定め('1行', '{"手順":[["\\n","g"," / "]]}') AS c;
CREATE TABLE 引 AS SELECT
  coalesce((SELECT 本文 FROM ファイル WHERE 名 = 'repo'), '') AS repo, coalesce((SELECT 本文 FROM ファイル WHERE 名 = 'feature'), '') AS feature,
  coalesce((SELECT 本文 FROM ファイル WHERE 名 = 'request'), '') AS request, coalesce((SELECT 本文 FROM ファイル WHERE 名 = 'started'), '') AS started,
  coalesce((SELECT 本文 FROM ファイル WHERE 名 = '指定基本'), '') AS 指定基本, coalesce((SELECT 本文 FROM ファイル WHERE 名 = '指定詳細'), '') AS 指定詳細,
  coalesce((SELECT 本文 FROM ファイル WHERE 名 = '指定決定'), '') AS 指定決定;
CREATE TABLE 読む(o, 名, ファイル名, 道, j);
INSERT INTO 読む SELECT n.o, n.名, n.ファイル名, coalesce(f.パス, ''), f.本文 FROM (SELECT 1 AS o, '観点' AS 名, '観点と資料の場所.json' AS ファイル名 UNION ALL SELECT 3, '判定', '判定の結果.json'
  UNION ALL SELECT 4, '余分', '基本設計に無い仕様.json' UNION ALL SELECT 5, '引用', '引用の場所.json') n LEFT JOIN ファイル f ON f.名 = n.名;
INSERT INTO 読む SELECT 2, '記載', '記載の一覧.json', (SELECT 本文 FROM ファイル WHERE 名 = '入力の道'), j FROM 入力;
CREATE TABLE 元 AS SELECT r.名, CAST(e.key AS INTEGER) AS i, e.value AS v FROM 読む r, json_each(CASE WHEN json_valid(r.j) AND json_type(r.j) = 'array' THEN r.j ELSE '[]' END) e;
CREATE TABLE 記載 AS SELECT i, v, coalesce(v ->> '$.id', 'undefined') || '' AS id FROM 元 WHERE 名 = '記載';
CREATE TABLE 余分 AS SELECT i, v, coalesce(v ->> '$.id', 'undefined') || '' AS id FROM 元 WHERE 名 = '余分';
CREATE TABLE 観点 AS SELECT id, v, i FROM (SELECT coalesce(v ->> '$.id', 'undefined') || '' AS id, v, i, row_number() OVER (PARTITION BY coalesce(v ->> '$.id', 'undefined') || '' ORDER BY i DESC) AS n FROM 元 WHERE 名 = '観点') WHERE n = 1;
CREATE TABLE 全観点 AS SELECT i, v FROM 元 WHERE 名 = '観点';
CREATE TABLE 判定 AS SELECT id, v FROM (SELECT coalesce(v ->> '$.id', 'undefined') || '' AS id, v, row_number() OVER (PARTITION BY coalesce(v ->> '$.id', 'undefined') || '' ORDER BY i DESC) AS n FROM 元 WHERE 名 = '判定') WHERE n = 1;

-- 引用の原文を切り出す
CREATE TABLE 引用0 AS SELECT i, v, coalesce(v ->> '$.owner', 'undefined') || '' AS owner, coalesce(v ->> '$.kind', 'undefined') || '' AS kind,
  CASE WHEN coalesce(v ->> '$.file', '') IN ('', 0) THEN NULL ELSE v ->> '$.file' END AS file,
  v ->> '$.start' AS s0, v ->> '$.end' AS e0 FROM 元 WHERE 名 = '引用' AND (v ->> '$.kind') IS NOT '読めない資料';
CREATE TABLE 引用1 AS SELECT *, CASE WHEN substr(file, 1, 1) = '/' THEN file ELSE 道((SELECT repo FROM 引), file) END AS 道,
  CASE WHEN typeof(s0) IN ('integer', 'real') THEN s0 WHEN regexp('^\s*\d+\s*$', s0) THEN CAST(s0 AS INTEGER) END AS s,
  CASE WHEN typeof(e0) IN ('integer', 'real') THEN e0 WHEN regexp('^\s*\d+\s*$', e0) THEN CAST(e0 AS INTEGER) END AS e FROM 引用0;
CREATE TABLE 引用2 AS SELECT *, CASE WHEN file IS NOT NULL AND 全文(道) IS NOT NULL THEN 分ける(全文(道), '\r?\n') END AS 行 FROM 引用1;
CREATE TABLE 引用3 AS SELECT i, v, owner, kind, file, 道,
  CASE WHEN 行 IS NULL THEN 'ファイル ' || coalesce(v ->> '$.file', CASE json_type(v, '$.file') WHEN 'null' THEN 'null' ELSE 'undefined' END) || ' がない'
    WHEN s IS NULL OR e IS NULL OR s <> CAST(s AS INTEGER) OR e <> CAST(e AS INTEGER) OR s < 1 OR e < s OR e > json_array_length(行)
      THEN '行の範囲 ' || coalesce(s0, 'undefined') || '〜' || coalesce(e0, 'undefined') || ' 行目がファイルの外にある' END AS 外,
  CASE WHEN 行 IS NOT NULL AND s >= 1 AND e >= s AND e <= json_array_length(行) THEN (SELECT group_concat(l.value, char(10) ORDER BY CAST(l.key AS INTEGER)) FROM json_each(行) l WHERE CAST(l.key AS INTEGER) BETWEEN s - 1 AND e - 1) END AS 字, s, e FROM 引用2;
CREATE TABLE 引用 AS SELECT i, v, owner, kind, file, 道,
  CASE WHEN 理由 = '' THEN '切り出せた' ELSE '判定できない' END AS state, 理由, CASE WHEN 理由 = '' THEN 字 ELSE '' END AS text FROM (
  SELECT *, coalesce(外, CASE WHEN coalesce(v ->> '$.phrase', '') IN ('', 0) OR instr(当て('詰め', 字), 当て('詰め', v ->> '$.phrase')) = 0
    THEN '突き合わせる語句「' || coalesce(v ->> '$.phrase', CASE json_type(v, '$.phrase') WHEN 'null' THEN 'null' ELSE 'undefined' END) || '」が ' || CAST(s AS INTEGER) || '〜' || CAST(e AS INTEGER) || ' 行目にない' ELSE '' END) AS 理由 FROM 引用3);
CREATE INDEX 引用の持ち主 ON 引用(owner, kind, i);

-- 場所の表示。出す物は、記載と引用の行を、同じ形の欄にしてから使う
CREATE TABLE 欠片(鍵 TEXT PRIMARY KEY, state TEXT, file TEXT, s TEXT, e TEXT, text TEXT);
INSERT INTO 欠片 SELECT 'q' || i, state, CASE WHEN coalesce(v ->> '$.file', '') IN ('', 0) THEN NULL ELSE v ->> '$.file' END,
  coalesce(v ->> '$.start', 'undefined'), coalesce(v ->> '$.end', 'undefined'), text FROM 引用;
INSERT INTO 欠片 SELECT 'i' || i, v ->> '$.state', CASE WHEN coalesce(v ->> '$.file', '') IN ('', 0) THEN NULL ELSE v ->> '$.file' END,
  coalesce(v ->> '$.start', 'undefined'), coalesce(v ->> '$.end', 'undefined'), coalesce(v ->> '$.text', '') FROM 記載;
CREATE VIEW 場所の字(鍵, place, shown, quoted, source) AS SELECT 鍵,
  CASE WHEN file IS NULL THEN 'なし' ELSE file || ' の ' || s || '〜' || e || ' 行目' END,
  CASE WHEN file IS NULL THEN 'なし' ELSE 名前(file) || ' の ' || s || '〜' || e || ' 行目' END,
  CASE WHEN file IS NULL THEN 'なし' ELSE file || ' の ' || s || '〜' || e || ' 行目' END || '「' || 当て('1行', text) || '」',
  CASE WHEN state IS NOT '切り出せた' THEN '' ELSE ' data-file="' || 当て('e', file) || '" data-start="' || 当て('e', s) || '" data-end="' || 当て('e', e) || '">' || 当て('e', text) END
  FROM 欠片;
CREATE TABLE 場所 AS SELECT * FROM 場所の字;
CREATE UNIQUE INDEX 場所の鍵 ON 場所(鍵);

-- 読めない資料と、観点に割り当てた読めない資料
CREATE TABLE 読めない AS SELECT i, v, v ->> '$.file' AS file, v ->> '$.side' AS side FROM 元 WHERE 名 = '引用' AND (v ->> '$.kind') IS '読めない資料';
CREATE TABLE 振り分け AS SELECT DISTINCT NFC(coalesce(e.value ->> '$.file', '')) AS file FROM 全観点, (SELECT '$.basic' AS p UNION ALL SELECT '$.detailed') k,
  json_each(coalesce(全観点.v -> k.p, '[]')) e WHERE json_type(e.value, '$.readable') = 'false';
CREATE TABLE 共通の妨げ AS SELECT i, file FROM (SELECT i, v, file, side, NFC(coalesce(file, '')) AS n, 名前(NFC(coalesce(file, ''))) AS b FROM 読めない)
  WHERE n NOT IN (SELECT file FROM 振り分け) AND ((side IS NOT '詳細設計' AND instr(NFC(CASE WHEN regexp('^.+\.[^.]*$', b) AND b <> '..' THEN 全部の語('^(.+)\.[^.]*$', b) ->> 0 ELSE b END), (SELECT NFC(feature) FROM 引)) > 0)
    OR (json_type(v, '$.specified') = 'true' AND side = '基本設計'));

-- 仕様: 記載(g = 0)と、基本設計に無い仕様(g = 1)
CREATE TABLE 仕様の観点 AS
  SELECT 0 AS g, r.i, CAST(j.key AS INTEGER) AS k, coalesce(j.value, 'null') || '' AS vp FROM 記載 r, json_each(r.v, '$.viewpoints') j WHERE json_type(r.v, '$.viewpoints') = 'array'
  UNION ALL SELECT 0, i, 0, (v ->> '$.viewpoint') || '' FROM 記載 WHERE coalesce(json_type(v, '$.viewpoints'), '') <> 'array' AND coalesce(v ->> '$.viewpoint', '') NOT IN ('', 0)
  UNION ALL SELECT 1, x.i, CAST(j.key AS INTEGER), coalesce(j.value, 'null') || '' FROM 余分 x, json_each(x.v, '$.viewpoints') j WHERE json_type(x.v, '$.viewpoints') = 'array'
  UNION ALL SELECT 1, i, 0, coalesce(v ->> '$.viewpoint', 'undefined') || '' FROM 余分 WHERE coalesce(json_type(v, '$.viewpoints'), '') <> 'array' OR json_array_length(v, '$.viewpoints') = 0;
CREATE TABLE 名札 AS SELECT p.vp,
  CASE WHEN p.vp = '' THEN '観点なし' ELSE 成 || ' / ' || (分ける(element, ': ') ->> 0) END AS 札, CASE WHEN p.vp = '' THEN '観点なし' ELSE 成 END AS 成
  FROM (SELECT q.vp, CASE WHEN a.id IS NULL THEN ' / ' ELSE coalesce(a.v ->> '$.area', 'undefined') || ' / ' || coalesce(a.v ->> '$.deliverable', 'undefined') END AS 成,
    CASE WHEN a.id IS NULL THEN q.vp ELSE coalesce(a.v ->> '$.element', 'undefined') END AS element FROM (SELECT vp FROM 仕様の観点 UNION SELECT '') q LEFT JOIN 観点 a ON a.id = q.vp) p;
-- 観点ごとの、読めない基本設計の資料(観点の資料、共通の資料の順)
CREATE TABLE 妨げ AS SELECT vp, file, min(o) AS o FROM (
  SELECT p.vp, e.value ->> '$.file' AS file, CAST(e.key AS INTEGER) AS o FROM (SELECT DISTINCT vp FROM 仕様の観点 WHERE g = 1) p JOIN 観点 a ON a.id = p.vp, json_each(a.v, '$.basic') e WHERE json_type(e.value, '$.readable') = 'false'
  UNION ALL SELECT p.vp, c.file, 1000000 + c.i FROM (SELECT DISTINCT vp FROM 仕様の観点 WHERE g = 1) p, 共通の妨げ c) GROUP BY vp, file;

-- 記載ごとの判定。引用は、同じ場所のものを 1 つにする(順は先の行、中身は後の行)
CREATE TABLE 別の引用 AS SELECT owner, kind, min(i) AS o, max(i) AS i FROM 引用 WHERE kind IN ('詳細設計', '決定の記録')
  GROUP BY owner, kind, coalesce(v ->> '$.file', ''), coalesce(v ->> '$.start', ''), coalesce(v ->> '$.end', '');
CREATE TABLE 記載の引用 AS SELECT r.i AS r, d.kind, d.o, q.state, q.理由, q.i AS q FROM 記載 r JOIN 別の引用 d ON d.owner = r.id JOIN 引用 q ON q.i = d.i;
CREATE INDEX 記載の引用の順 ON 記載の引用(r, kind, o);
CREATE TABLE 判定0 AS SELECT r.i, r.v, r.id, h.v AS h, h.v ->> '$.verdict' AS verdict, h.v ->> '$.severity' AS severity,
  (SELECT '詳細設計の場所 ' || 場所.place || ' を切り出せない(' || q.理由 || ')' FROM 記載の引用 q JOIN 場所 ON 場所.鍵 = 'q' || q.q WHERE q.r = r.i AND q.kind = '詳細設計' AND q.state <> '切り出せた' ORDER BY q.o LIMIT 1) AS 壊れ
  FROM 記載 r LEFT JOIN 判定 h ON h.id = r.id;
CREATE TABLE 中止の行(o INTEGER, 理由 TEXT, 次 TEXT);
INSERT INTO 中止の行 SELECT -1, '引数が足りない(repo:=、feature:=、request:=、started:= を渡す)', '呼び出しの引数を直してから、もう一度実行する' FROM 引 WHERE repo = '' OR feature = '' OR request = '' OR started = '';
INSERT INTO 中止の行 SELECT o, CASE WHEN j IS NULL OR NOT json_valid(j) THEN ファイル名 || ' を読めない: ' || 道 ELSE ファイル名 || ' が配列でない' END, '一時フォルダのファイルを確かめてから、もう一度実行する'
  FROM 読む WHERE j IS NULL OR NOT json_valid(j) OR json_type(j) <> 'array';
INSERT INTO 中止の行 SELECT 10 + i, '引用の場所.json の読めない資料 ' || coalesce(file, 'undefined') || ' の side が基本設計、詳細設計、共通のどれでもない: ' || coalesce(side, 'undefined'), '引用の場所.json を直してから、もう一度実行する'
  FROM 読めない WHERE side IS NULL OR side NOT IN ('基本設計', '詳細設計', '共通');
INSERT INTO 中止の行 SELECT 1000000 + i, '判定の結果.json の' || CASE WHEN verdict IN ('不一致', '判定できない', '一致') THEN '重さの値が重大、中、軽にない: ' || coalesce(severity, 'undefined') ELSE '判定の値が 3 つの区分にない: ' || coalesce(verdict, 'undefined') END,
  '判定の結果.json を直してから、もう一度実行する' FROM 判定0 WHERE (v ->> '$.state') IS '切り出せた' AND h IS NOT NULL
    AND (verdict IS NULL OR verdict NOT IN ('不一致', '判定できない', '一致') OR (verdict = '不一致' AND (severity IS NULL OR severity NOT IN ('重大', '中', '軽'))));
INSERT INTO 中止の行 SELECT 2000000 + i, 道 || ' を読めない(' || 読めない理由(道) || ')', 'ファイルを読む権限を確かめてから、もう一度実行する' FROM 引用 WHERE file IS NOT NULL AND 読めない理由(道) NOT IN ('ENOENT', 'EISDIR', 'ENOTDIR');

CREATE TABLE 仕様(g INTEGER, i INTEGER, id TEXT, verdict TEXT, severity TEXT, kind TEXT, reason TEXT, basic TEXT, blocked INTEGER, 成 TEXT);
INSERT INTO 仕様 SELECT 0, i, v ->> '$.id', verdict, CASE WHEN verdict = '不一致' THEN severity ELSE 'なし' END,
  CASE WHEN verdict = '不一致' THEN CASE WHEN EXISTS (SELECT 1 FROM 記載の引用 q WHERE q.r = 判定0.i AND q.kind = '詳細設計') THEN '内容が違う' ELSE '詳細設計に無い' END END,
  coalesce(h ->> '$.reason', CASE json_type(h, '$.reason') WHEN 'null' THEN 'null' ELSE 'undefined' END) || CASE WHEN verdict = '不一致' THEN coalesce((SELECT group_concat('(決定の記録の場所 ' || 場所.place || ' を切り出せない: ' || q.理由 || ')', '' ORDER BY q.o)
    FROM 記載の引用 q JOIN 場所 ON 場所.鍵 = 'q' || q.q WHERE q.r = 判定0.i AND q.kind = '決定の記録' AND q.state <> '切り出せた'), '') ELSE '' END,
  'i' || i, 0, NULL FROM 判定0 WHERE (v ->> '$.state') IS '切り出せた' AND h IS NOT NULL AND 壊れ IS NULL;
INSERT INTO 仕様 SELECT 0, i, v ->> '$.id', '判定できない', 'なし', NULL,
  CASE WHEN (v ->> '$.state') IS NOT '切り出せた' THEN coalesce(v ->> '$.reason', '') WHEN h IS NULL THEN '判定の結果がない' ELSE 壊れ END, 'i' || i, 0, NULL
  FROM 判定0 WHERE (v ->> '$.state') IS NOT '切り出せた' OR h IS NULL OR 壊れ IS NOT NULL;
-- 基本設計に無い仕様
CREATE TABLE 余分の引用 AS SELECT x.i, q.i AS q, q.state, q.理由 FROM 余分 x LEFT JOIN 引用 q ON q.i = (SELECT min(i) FROM 引用 y WHERE y.owner = x.id AND y.kind = '基本設計に無い仕様');
CREATE TABLE 全体 AS SELECT i, NOT EXISTS (SELECT 1 FROM 仕様の観点 p WHERE p.g = 1 AND p.i = x.i AND NOT EXISTS (SELECT 1 FROM 妨げ b WHERE b.vp = p.vp)) AS whole FROM 余分 x;
CREATE TABLE 全体の妨げ AS SELECT i, group_concat(coalesce(file, ''), '、' ORDER BY o) AS 並び FROM (SELECT w.i, b.file, min(p.k * 10000000 + b.o) AS o FROM 全体 w JOIN 仕様の観点 p ON p.g = 1 AND p.i = w.i JOIN 妨げ b ON b.vp = p.vp WHERE w.whole GROUP BY w.i, b.file) GROUP BY i;
INSERT INTO 仕様 SELECT 1, x.i, x.v ->> '$.id', NULL, 'なし', '基本設計に無い',
  CASE WHEN w.whole THEN '基本設計の資料 ' || coalesce((SELECT 並び FROM 全体の妨げ t WHERE t.i = x.i), '') || ' を読めないので、基本設計に元の記載があるかを確かめられない。' ELSE '' END
  || coalesce(x.v ->> '$.searched', CASE json_type(x.v, '$.searched') WHEN 'null' THEN 'null' ELSE 'undefined' END)
  || CASE WHEN q.q IS NULL THEN '(詳細設計の場所がない)' WHEN q.state <> '切り出せた' THEN '(詳細設計の原文を切り出せない: ' || q.理由 || ')' ELSE '' END
  || CASE WHEN w.whole THEN '' ELSE coalesce((SELECT group_concat('(観点 ' || n.札 || ' の基本設計の資料 ' || (SELECT group_concat(coalesce(file, ''), '、' ORDER BY o) FROM 妨げ b WHERE b.vp = p.vp) || ' を読めないので、その観点では基本設計に元の記載があるかを確かめられない)', '' ORDER BY p.k)
      FROM 仕様の観点 p JOIN 名札 n ON n.vp = p.vp WHERE p.g = 1 AND p.i = x.i AND EXISTS (SELECT 1 FROM 妨げ b WHERE b.vp = p.vp)), '') END,
  NULL, w.whole, NULL FROM 余分 x JOIN 全体 w ON w.i = x.i JOIN 余分の引用 q ON q.i = x.i;
UPDATE 仕様 SET 成 = (SELECT n.成 FROM 名札 n WHERE n.vp = coalesce((SELECT vp FROM 仕様の観点 p WHERE p.g = 仕様.g AND p.i = 仕様.i AND p.k = 0), ''));
CREATE TABLE 札の並び AS SELECT s.g, s.i, coalesce((SELECT group_concat(n.札, '、' ORDER BY p.k) FROM 仕様の観点 p JOIN 名札 n ON n.vp = p.vp WHERE p.g = s.g AND p.i = s.i), '観点なし') AS 札 FROM 仕様 s;
CREATE UNIQUE INDEX 札の並びの鍵 ON 札の並び(g, i);

-- 仕様ごとの、詳細設計と決定の記録の欄
CREATE TABLE 欄(g INTEGER, i INTEGER, kind TEXT, o INTEGER, 鍵 TEXT);
INSERT INTO 欄 SELECT 0, q.r, q.kind, q.o, 'q' || q.q FROM 記載の引用 q JOIN 仕様 s ON s.g = 0 AND s.i = q.r
  WHERE s.verdict <> '判定できない' AND (q.kind = '詳細設計' OR (s.verdict = '不一致' AND q.state = '切り出せた'));
INSERT INTO 欄 SELECT 1, i, '詳細設計', 0, 'q' || q FROM 余分の引用 WHERE state = '切り出せた';
INSERT INTO 欄 SELECT 1, x.i, '決定の記録', q.i, 'q' || q.i FROM 余分 x JOIN 引用 q ON q.owner = x.id AND q.kind = '決定の記録' AND q.state = '切り出せた';
CREATE INDEX 欄の順 ON 欄(g, i, kind, o);

CREATE TABLE 差分 AS SELECT row_number() OVER (ORDER BY CASE WHEN g = 1 THEN 3 ELSE CASE severity WHEN '重大' THEN 0 WHEN '中' THEN 1 ELSE 2 END END, i) AS n, * FROM 仕様
  WHERE (g = 0 AND verdict = '不一致') OR (g = 1 AND NOT blocked);
CREATE TABLE 不明 AS SELECT * FROM 仕様 WHERE (g = 0 AND verdict = '判定できない') OR (g = 1 AND blocked);
CREATE TABLE 数 AS SELECT (SELECT count(*) FROM 仕様 WHERE g = 0) AS 仕様, (SELECT count(*) FROM 仕様 WHERE g = 0 AND verdict = '一致') AS 一致, (SELECT count(*) FROM 差分 WHERE g = 0) AS 記載の差,
  (SELECT count(*) FROM 不明 WHERE g = 0) AS 記載の不明, (SELECT count(*) FROM 仕様 WHERE g = 1) AS 余分, (SELECT count(*) FROM 差分 WHERE g = 1) AS 余分の差, (SELECT count(*) FROM 不明 WHERE g = 1) AS 余分の不明,
  (SELECT count(*) FROM 差分) AS 差, (SELECT count(*) FROM 不明) AS 不明, (SELECT count(*) FROM 差分 d WHERE EXISTS (SELECT 1 FROM 欄 r WHERE r.g = d.g AND r.i = d.i AND r.kind = '決定の記録')) AS 記録あり;

CREATE TABLE 側 AS SELECT d.n, r.kind, r.o, '<div class="side"><span class="where">' || r.kind || ' ' || 当て('e', p.shown) || '</span><pre class="source" data-kind="' || r.kind || '"' || CASE WHEN p.source = '' THEN '>' ELSE ' tabindex="0" role="group" aria-label="原文"' || p.source END || '</pre></div>' AS s, p.quoted, p.source <> '' AS 切れた
  FROM 差分 d JOIN 欄 r ON r.g = d.g AND r.i = d.i JOIN 場所 p ON p.鍵 = r.鍵;
CREATE INDEX 側の順 ON 側(n, kind, o);
CREATE TABLE 箱 AS SELECT d.n, d.g, d.severity, '<article class="diff" data-id="' || 当て('e', d.id) || '" data-items="' || 当て('e', d.id) || '" data-kind="' || d.kind || '" data-severity="' || d.severity || '">'
  || '<div class="tags">' || CASE WHEN d.severity = 'なし' THEN '' ELSE '<span class="tag sev">' || d.severity || '</span>' END || '<span class="tag kind">' || d.kind || '</span>'
  || CASE WHEN EXISTS (SELECT 1 FROM 側 WHERE 側.n = d.n AND kind = '決定の記録') THEN '<span class="tag note">決定の記録あり</span>' ELSE '' END
  || '<span class="viewpoint">' || 当て('e', (SELECT 札 FROM 札の並び a WHERE a.g = d.g AND a.i = d.i)) || '</span></div>'
  || '<div class="pair"><div class="side"><span class="where">基本設計 ' || 当て('e', coalesce(b.shown, 'なし')) || '</span><pre class="source" data-kind="基本設計"' || CASE WHEN coalesce(b.source, '') = '' THEN '>' ELSE ' tabindex="0" role="group" aria-label="原文"' || b.source END || '</pre></div>'
  || coalesce((SELECT group_concat(s, '' ORDER BY o) FROM 側 WHERE 側.n = d.n AND kind = '詳細設計'), '<div class="side"><span class="where">詳細設計 なし</span><pre class="source" data-kind="詳細設計"></pre></div>')
  || coalesce((SELECT group_concat(s, '' ORDER BY o) FROM 側 WHERE 側.n = d.n AND kind = '決定の記録'), '') || '</div>'
  || '<p class="reason">理由: ' || 当て('e', d.reason) || '</p></article>' AS s,
  '- 番号: ' || d.n || char(10) || '  種類: ' || d.kind || char(10) || '  重さ: ' || d.severity || char(10) || '  観点: ' || (SELECT 札 FROM 札の並び a WHERE a.g = d.g AND a.i = d.i) || char(10)
  || '  基本設計: ' || CASE WHEN d.g = 0 AND b.source <> '' THEN b.quoted ELSE 'なし' END || char(10)
  || '  詳細設計: ' || coalesce((SELECT group_concat(quoted, '、' ORDER BY o) FROM 側 WHERE 側.n = d.n AND kind = '詳細設計' AND 切れた), 'なし') || char(10)
  || '  決定の記録: ' || coalesce((SELECT group_concat(quoted, '、' ORDER BY o) FROM 側 WHERE 側.n = d.n AND kind = '決定の記録'), 'なし') || char(10)
  || '  理由: ' || d.reason AS 材
  FROM 差分 d LEFT JOIN 場所 b ON b.鍵 = d.basic;

CREATE VIEW まとまり(o, 名, html) AS SELECT o, 名, CASE WHEN (SELECT count(*) FROM 箱 WHERE CASE WHEN g = 1 THEN '基本設計に無い' ELSE severity END = 名) THEN
  '<details class="group" data-group="' || 名 || '"' || CASE WHEN (名 = '基本設計に無い' AND (SELECT 記載の差 FROM 数) = 0)
    OR 名 = (SELECT severity FROM 箱 WHERE g = 0 ORDER BY n LIMIT 1) THEN ' open' ELSE '' END || '><summary>' || 名 || '(' || (SELECT count(*) FROM 箱 WHERE CASE WHEN g = 1 THEN '基本設計に無い' ELSE severity END = 名) || ' 件)</summary>'
  || (SELECT group_concat(s, '' ORDER BY n) FROM 箱 WHERE CASE WHEN g = 1 THEN '基本設計に無い' ELSE severity END = 名) || '</details>' ELSE '' END
  FROM (SELECT 0 AS o, '重大' AS 名 UNION ALL SELECT 1, '中' UNION ALL SELECT 2, '軽' UNION ALL SELECT 3, '基本設計に無い');
CREATE VIEW 不明の行(g, i, s) AS SELECT s.g, s.i, '<article class="unknown" data-id="' || 当て('e', s.id) || '" data-items="' || 当て('e', s.id) || '" data-kind="' || CASE s.g WHEN 0 THEN '基本設計' ELSE '詳細設計にだけある仕様' END || '"><div class="tags"><span class="viewpoint">'
  || 当て('e', (SELECT 札 FROM 札の並び a WHERE a.g = s.g AND a.i = s.i)) || '</span></div><span class="where">' || CASE s.g WHEN 0 THEN '基本設計' ELSE '詳細設計' END || ' ' || 当て('e', coalesce(p.shown, 'なし'))
  || '</span><pre class="source" data-kind="' || CASE s.g WHEN 0 THEN '基本設計' ELSE '詳細設計' END || '"' || CASE WHEN coalesce(p.source, '') = '' THEN '>' ELSE ' tabindex="0" role="group" aria-label="原文"' || p.source END || '</pre><p class="reason">理由: ' || 当て('e', s.reason) || '</p></article>'
  FROM 不明 s LEFT JOIN 場所 p ON p.鍵 = CASE s.g WHEN 0 THEN s.basic ELSE (SELECT 鍵 FROM 欄 r WHERE r.g = 1 AND r.i = s.i AND r.kind = '詳細設計') END;

-- 工程成果物ごとの件数
CREATE TABLE 成果物 AS SELECT 成, row_number() OVER (ORDER BY min(g * 10000000 + i)) AS o FROM 仕様 GROUP BY 成;
CREATE TABLE 件数 AS SELECT a.o, a.成, (SELECT count(*) FROM 仕様 s WHERE s.g = 0 AND s.成 = a.成) AS a, (SELECT count(*) FROM 仕様 s WHERE s.g = 0 AND s.verdict = '一致' AND s.成 = a.成) AS b,
  (SELECT count(*) FROM 差分 d WHERE d.成 = a.成) AS c, (SELECT count(*) FROM 不明 u WHERE u.成 = a.成) AS d FROM 成果物 a;

-- インプットの資料の一覧(出た順で、同じ名前は 1 つ)
CREATE TABLE 資料0(別 TEXT, o INTEGER, file TEXT);
INSERT INTO 資料0 SELECT CASE k.p WHEN '$.basic' THEN '基本設計' ELSE '詳細設計' END, v.i * 10000 + CAST(e.key AS INTEGER), e.value ->> '$.file'
  FROM 全観点 v, (SELECT '$.basic' AS p UNION ALL SELECT '$.detailed') k, json_each(coalesce(v.v -> k.p, '[]')) e WHERE coalesce(json_type(e.value, '$.readable'), '') <> 'false';
INSERT INTO 資料0 SELECT '基本設計', 1000000000000 + i, v ->> '$.file' FROM 記載;
INSERT INTO 資料0 SELECT '決定の記録', d.n * 10000000 + r.o, q.v ->> '$.file' FROM 差分 d JOIN 欄 r ON r.g = d.g AND r.i = d.i AND r.kind = '決定の記録' JOIN 引用 q ON 'q' || q.i = r.鍵;
INSERT INTO 資料0 SELECT '読めない', v.i * 10000 + (k.p = '$.detailed') * 1000 + CAST(e.key AS INTEGER), e.value ->> '$.file'
  FROM 全観点 v, (SELECT '$.basic' AS p UNION ALL SELECT '$.detailed') k, json_each(coalesce(v.v -> k.p, '[]')) e WHERE json_type(e.value, '$.readable') = 'false';
INSERT INTO 資料0 SELECT '読めない', 1000000000000 + i, file FROM 読めない;
CREATE TABLE 資料 AS SELECT 別, file, min(o) AS o FROM 資料0 GROUP BY 別, file;
CREATE TABLE 指定 AS SELECT 指定基本 <> '' OR 指定詳細 <> '' OR 指定決定 <> '' AS 有る FROM 引;
CREATE VIEW 資料の箱(o, html) AS SELECT n.o, '<div class="box"><h3>' || n.題 || '(' || (SELECT count(*) FROM 資料 WHERE 別 = n.別) || ')</h3><details class="full"><summary>詳しい記録</summary><ul class="files" data-kind="' || n.別 || '" data-count="' || (SELECT count(*) FROM 資料 WHERE 別 = n.別) || '">'
  || coalesce((SELECT group_concat('<li>' || 当て('e', file) || '</li>', '' ORDER BY 資料.o) FROM 資料 WHERE 別 = n.別),
    '<li>' || CASE WHEN n.別 = '決定の記録' AND (SELECT 有る FROM 指定) AND (SELECT 指定決定 FROM 引) = '' THEN '依頼で指定していないので、読んでいない' ELSE 'なし' END || '</li>') || '</ul></details></div>'
  FROM (SELECT 0 AS o, '基本設計としてインプットした資料' AS 題, '基本設計' AS 別 UNION ALL SELECT 1, '詳細設計としてインプットした資料', '詳細設計' UNION ALL SELECT 2, '決定の記録', '決定の記録' UNION ALL SELECT 3, '読めなかった資料', '読めない') n;

CREATE VIEW 札の値(o, kind, value, text, note, tone) AS
  SELECT 0, '結果', 差 + 不明, CASE WHEN 差 = 0 AND 不明 = 0 THEN '完全一致' ELSE '不一致 ' || 差 || ' 件' || CASE WHEN 差 = 0 THEN '(確かめられない ' || 不明 || ' 件)' ELSE '' END END,
    '基本設計の仕様 ' || 仕様 || ' 件: 一致 ' || 一致 || ' 件、不一致 ' || 記載の差 || ' 件、確かめられない ' || 記載の不明 || ' 件。ほかに、詳細設計にだけある仕様 ' || 余分 || ' 件: 基本設計に無い ' || 余分の差 || ' 件、確かめられない ' || 余分の不明 || ' 件', CASE WHEN 差 OR 不明 THEN 'ng' ELSE 'ok' END FROM 数
  UNION ALL SELECT 1, '一致', 一致, 一致 || ' 件', '確かめられない ' || 不明 || ' 件は別に数える', 'ok' FROM 数
  UNION ALL SELECT 2, '不一致', 差, 差 || ' 件', (SELECT group_concat(k.kind || ' ' || (SELECT count(*) FROM 差分 d WHERE d.kind = k.kind) || ' 件', '、' ORDER BY k.o) FROM (SELECT 0 AS o, '詳細設計に無い' AS kind UNION ALL SELECT 1, '内容が違う' UNION ALL SELECT 2, '基本設計に無い') k)
    || '。決定の記録あり ' || 記録あり || ' 件(種類を問わない)', CASE WHEN 差 THEN 'ng' ELSE 'ok' END FROM 数;

CREATE VIEW 出力 AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 中止の行) THEN (SELECT json_object('中止', json_object('理由', 理由, '次', 次)) FROM 中止の行 ORDER BY o LIMIT 1) ELSE (SELECT json_object(
  'feature', 当て('e', feature), 'request', 当て('e', request),
  '条件', (SELECT group_concat('<div class="meta"><span>' || k || '</span><span>' || 当て('e', v) || '</span></div>', '' ORDER BY o) FROM (
    SELECT 0 AS o, 'ユーザーが指定した機能' AS k, feature AS v UNION ALL SELECT 1, '調べたリポジトリ', repo
    UNION ALL SELECT 2, '突き合わせた日時', CASE WHEN regexp('^\d{4}-\d{2}-\d{2}-\d{4}$', started) THEN substr(started, 1, 10) || ' ' || substr(started, 12, 2) || ':' || substr(started, 14, 2) ELSE started END
    UNION ALL SELECT 3, '依頼で指定した資料', CASE WHEN (SELECT 有る FROM 指定) THEN '基本設計: ' || coalesce(nullif(指定基本, ''), 'なし(依頼で指定していないので、読んでいない)') || ' / 詳細設計: ' || coalesce(nullif(指定詳細, ''), 'なし(依頼で指定していないので、読んでいない)')
      || ' / 決定の記録: ' || coalesce(nullif(指定決定, ''), 'なし(依頼で指定していないので、読んでいない)') ELSE 'なし(リポジトリから資料を探した)' END)),
  '資料', (SELECT group_concat(html, '' ORDER BY o) FROM 資料の箱),
  'cards', (SELECT group_concat('<div class="card ' || tone || '"><span class="label">' || kind || '</span><span class="value" data-kind="' || kind || '" data-value="' || value || '">' || text || '</span><span class="note">' || note || '</span></div>', '' ORDER BY o) FROM 札の値),
  '件数の表', '<div class="scroll"><table><thead><tr><th>工程成果物</th><th>基本設計の仕様</th><th>一致</th><th>不一致</th><th>確かめられない</th></tr></thead><tbody>'
    || coalesce((SELECT group_concat('<tr class="count" data-name="' || 当て('e', 成) || '" data-values="' || a || ',' || b || ',' || c || ',' || d || '"><td>' || 当て('e', 成) || '</td><td>' || a || '</td><td>' || b || '</td><td>' || c || '</td><td>' || d || '</td></tr>', '' ORDER BY o) FROM 件数), '')
    || (SELECT '<tr class="total" data-values="' || a || ',' || b || ',' || c || ',' || d || '"><td>合計</td><td>' || a || '</td><td>' || b || '</td><td>' || c || '</td><td>' || d || '</td></tr></tbody></table></div>'
      FROM (SELECT coalesce(sum(a), 0) AS a, coalesce(sum(b), 0) AS b, coalesce(sum(c), 0) AS c, coalesce(sum(d), 0) AS d FROM 件数)),
  '差分の一覧', CASE WHEN (SELECT 差 FROM 数) THEN (SELECT group_concat(html, '' ORDER BY o) FROM まとまり) ELSE '<p>差分はない。</p>' END,
  '不明', CASE WHEN (SELECT 不明 FROM 数) THEN '<details class="group" data-group="確かめられない"><summary>' || (SELECT 不明 FROM 数) || ' 件</summary>' || (SELECT group_concat(s, '' ORDER BY g, i) FROM 不明の行) || '</details>' ELSE '<p>なし</p>' END,
  '材料の字', 当て('e', '機能: ' || feature || char(10) || '基本設計の資料: ' || coalesce((SELECT nullif(group_concat(coalesce(file, ''), '、' ORDER BY o), '') FROM 資料 WHERE 別 = '基本設計'), 'なし') || char(10)
    || '詳細設計の資料: ' || coalesce((SELECT nullif(group_concat(coalesce(file, ''), '、' ORDER BY o), '') FROM 資料 WHERE 別 = '詳細設計'), 'なし') || char(10) || char(10)
    || coalesce((SELECT group_concat(材, char(10) ORDER BY n) FROM 箱), '差分はない'))
) FROM 引) END AS json;
-- ■ split-records.sql
-- 基本設計の資料の見出しと空行を除くすべての行を、決まった区切りで記載に切り、見出しの範囲で観点を付けて、記載の場所.json に書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/split-records.sql 一覧=<資料の一覧.json> 観点=<観点と資料の場所.json> 除外=<除いた資料.json> 形:=<形のファイル> 根:=<リポジトリのフォルダ> 作業:=<一時フォルダ> [確かめるだけ:=はい]
-- 終了: 0 は正常。1 は形のファイルか資料を読めないか、書けない。2 は呼び出しの誤りか、入力が決まりに合わない
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
-- 何度も引く中間の結果は表にする(ビューのままだと、引くたびに計算し直して遅くなる)
CREATE VIEW 引数(形, 根, 作業) AS SELECT a.値, b.値, c.値 FROM 値 a, 値 b, 値 c WHERE a.名前 = '形' AND b.名前 = '根' AND c.名前 = '作業' AND a.値 <> '' AND b.値 <> '' AND c.値 <> '';
CREATE VIEW 配列(名前, 中身) AS SELECT 名前, 中身 FROM ファイル WHERE json_type(中身) = 'array';
-- 置き場の決め方の章で、2 つの言い方のうち先に出る行が決める
CREATE VIEW 形の行(i, s) AS SELECT CAST(j.key AS INTEGER), j.value FROM 引数, json_each(分ける(全文(引数.形), '\r?\n')) j WHERE 全文(引数.形) IS NOT NULL;
CREATE VIEW 決め方(m) AS SELECT iif(instr(s, '依頼で指定した資料'), 'specified', 'searched') FROM 形の行 a
  WHERE (instr(s, '依頼で指定した資料') OR instr(s, 'リポジトリから探した')) AND NOT regexp('^## ', s)
  AND (SELECT 刈る(h.s) FROM 形の行 h WHERE h.i < a.i AND regexp('^## ', h.s) ORDER BY h.i DESC LIMIT 1) = '## 置き場の決め方' ORDER BY i LIMIT 1;
CREATE VIEW 観点(vi, id, v) AS SELECT CAST(j.key AS INTEGER), CAST(j.value ->> 'id' AS TEXT), j.value FROM 配列, json_each(配列.中身) j WHERE 配列.名前 = '観点' AND j.value ->> 'scope' = '対象';
CREATE VIEW 基本(vi, ei, id, 表記, file, 見出し) AS SELECT v.vi, CAST(e.key AS INTEGER), v.id, e.value ->> 'file', NFC(COALESCE(e.value ->> 'file', '')), COALESCE(e.value ->> 'heading', '')
  FROM 観点 v, json_each(v.v, '$.basic') e WHERE json_type(e.value, '$.readable') IS NOT 'false';
CREATE VIEW 除く(file) AS SELECT NFC(COALESCE(j.value ->> 'file', '')) FROM 配列, json_each(配列.中身) j WHERE 配列.名前 = '除外';
CREATE TABLE 対象 AS WITH t(file, 道) AS ( SELECT file, つなぐ(根, file) FROM 引数, (
    SELECT NFC(COALESCE(j.value ->> 'file', '')) AS file FROM 配列, json_each(配列.中身) j, 決め方 WHERE m = 'specified' AND 配列.名前 = '一覧' AND j.value ->> 'side' = '基本設計' AND json_type(j.value, '$.readable') = 'true'
    UNION SELECT file FROM 基本, 決め方 WHERE m = 'searched')
  WHERE file NOT IN (SELECT file FROM 除く)) SELECT * FROM t;
-- 全文の分け方は 1 回だけ計算する(行ごとに呼ぶと、大きい資料で記憶が足りなくなる)
CREATE TABLE 行0 AS WITH t(file, i, n, s) AS (   WITH f AS MATERIALIZED (SELECT file, 分ける(全文(道), '\r?\n') AS a FROM 対象 WHERE ファイルか(道) AND 全文(道) IS NOT NULL)
  SELECT file, CAST(j.key AS INTEGER) + 1, json_array_length(a) - (json_array_length(a) > 1 AND a ->> '$[#-1]' = ''), j.value
  FROM f, json_each(a) j) SELECT * FROM t;
CREATE TABLE 行1 AS WITH t(file, i, n, s, t, 拡, 見, 芯0) AS ( SELECT file, i, n, s, 刈る(s),
  CASE WHEN regexp('[^/]\.(html|xml|json|yaml|yml)$', lower(file)) THEN 'line' WHEN regexp('[^/]\.(csv|tsv)$', lower(file)) THEN 'row' ELSE 'md' END,
  iif(regexp('^#{1,6}\s+', s), length(全部の語('^(#{1,6})\s', s) ->> 0), 0),
  iif(substr(刈る(s), 1, 1) = '|', substr(刈る(s), 2), 刈る(s))
  FROM 行0 WHERE i <= n) SELECT * FROM t;
CREATE TABLE 行2 AS WITH t(file, i, n, s, t, 拡, 段, 題, 芯) AS ( SELECT file, i, n, s, t, 拡, 見,
  iif(見, NFC(刈る(全部の語('^([\s\S]*?)(?:\s+#+\s*)?$', 全部の語('^#{1,6}\s+(.*)$', s) ->> 0) ->> 0)), NULL),
  iif(length(芯0) >= 2 AND substr(芯0, -1) = '|' AND substr(芯0, -2, 1) <> '\', substr(芯0, 1, length(芯0) - 1), 芯0)
  FROM 行1) SELECT * FROM t;
CREATE TABLE 行3 AS WITH t(file, i, n, s, t, 拡, 段, 題, 区切り, 数, 縦) AS ( SELECT file, i, n, s, t, 拡, 段, 題,
  regexp('(^|[^\\])\|', s) AND regexp('^\s*:?-+:?\s*(\|\s*:?-+:?\s*)*$', 芯),
  json_array_length(分ける(芯, '(?<!\\)\|')), regexp('(^|[^\\])\|', s) FROM 行2) SELECT * FROM t;
CREATE TABLE 行4 AS WITH t(file, i, n, s, t, 拡, 段, 題, 頭, 縦, 種) AS (   WITH w AS MATERIALIZED (SELECT * FROM 行3)
  SELECT a.file, a.i, a.n, a.s, a.t, a.拡, a.段, a.題,
  a.区切り = 0 AND COALESCE(b.区切り, 0) AND a.数 = b.数, a.縦,
  CASE WHEN a.t = '' THEN 'blank' WHEN a.段 OR regexp('^={1,6}\s+\S', a.s) THEN 'heading' WHEN regexp('^\s*(```|~~~)', a.s) THEN 'fence'
    WHEN substr(a.t, 1, 1) = '|' THEN iif(a.区切り OR COALESCE(b.区切り, 0), 'skip', 'row')
    WHEN regexp('^\s*([-*+]|\d+[.)])\s+', a.s) THEN 'item' ELSE 'text' END
  FROM w a LEFT JOIN w b ON b.file = a.file AND b.i = a.i + 1) SELECT * FROM t;
-- 1 行ずつ進め、囲みの中か、表の中か、前の記載の続きかを持つ。新は記載の始まり、続は前の記載の続き
CREATE TABLE 歩 AS WITH t(file, i, 中, 記, 新, 続) AS (   WITH RECURSIVE 元 AS MATERIALIZED (SELECT * FROM 行4 WHERE 拡 = 'md'),
  進(file, i, 中, 記, 新, 続) AS (
    SELECT file, 0, '', '', 0, 0 FROM 対象
    UNION ALL
    SELECT x.file, x.i,
      CASE WHEN p.中 = 'fence' THEN iif(x.種 = 'fence', '', 'fence') WHEN p.中 = 'sep' THEN 'table' WHEN p.中 = 'table' AND x.種 = 'text' AND x.縦 THEN 'table'
        WHEN x.種 = 'text' AND x.頭 THEN 'sep' WHEN x.種 = 'fence' THEN 'fence' ELSE '' END,
      CASE WHEN p.中 = 'fence' OR p.中 = 'sep' OR (p.中 = 'table' AND x.種 = 'text' AND x.縦) OR (x.種 = 'text' AND x.頭) THEN ''
        WHEN x.種 = 'item' OR (x.種 = 'text' AND p.記 = 'item' AND regexp('^\s', x.s)) THEN 'item' WHEN x.種 = 'text' THEN 'text' ELSE '' END,
      CASE WHEN p.中 = 'fence' OR p.中 = 'sep' THEN 0 WHEN p.中 = 'table' AND x.種 = 'text' AND x.縦 THEN 1 WHEN x.種 = 'text' AND x.頭 THEN 0
        WHEN x.種 IN ('row', 'fence', 'item') THEN 1 WHEN x.種 = 'text' THEN NOT (p.記 = 'text' OR (p.記 = 'item' AND regexp('^\s', x.s))) ELSE 0 END,
      CASE WHEN p.中 = 'fence' THEN 1 WHEN p.中 = 'sep' OR (x.種 = 'text' AND x.頭) THEN 0 WHEN p.中 = 'table' AND x.種 = 'text' AND x.縦 THEN 0
        WHEN x.種 = 'text' THEN p.記 = 'text' OR (p.記 = 'item' AND regexp('^\s', x.s)) ELSE 0 END
    FROM 進 p JOIN 元 x ON x.file = p.file AND x.i = p.i + 1)
  SELECT * FROM 進 WHERE i > 0) SELECT * FROM t;
CREATE TABLE 区間 AS WITH t(file, a, b) AS (   SELECT file, i, COALESCE(次 - 1, 末) FROM (SELECT file, i, 新, MIN(iif(続, NULL, i)) OVER (PARTITION BY file ORDER BY i ROWS BETWEEN 1 FOLLOWING AND UNBOUNDED FOLLOWING) AS 次,
    MAX(i) OVER (PARTITION BY file) AS 末 FROM 歩) WHERE 新
  UNION ALL SELECT file, i, i FROM 行1 WHERE 拡 <> 'md' AND t <> '' AND NOT (拡 = 'row' AND i = 1)
    AND NOT (拡 = 'line' AND (regexp('^[\[\]{}(),;]*$', t) OR regexp('^<\/?[\w:-]+[^>]*>$', t) OR regexp('^<!--.*-->$', t)))) SELECT * FROM t;
-- 観点の見出し(# と前後の空白を除いた字)が当てる範囲。空の見出しは全体
CREATE TABLE 当て AS WITH t(vi, ei, id, 表記, file, 題, 持つ, a, b) AS (   WITH h AS MATERIALIZED (SELECT file, i, n, 段, 題 FROM 行2),
  q AS (SELECT *, NFC(刈る(全部の語('^(?:#{1,6}\s*)?([\s\S]*)$', 見出し) ->> 0)) AS 題 FROM 基本 WHERE file IN (SELECT file FROM 対象))
  SELECT q.vi, q.ei, q.id, q.表記, q.file, q.見出し, EXISTS (SELECT 1 FROM h WHERE h.file = q.file AND h.段), 1, (SELECT MAX(i) FROM h WHERE h.file = q.file) FROM q WHERE q.題 = ''
  UNION ALL SELECT q.vi, q.ei, q.id, q.表記, q.file, q.見出し, 0, h.i, COALESCE((SELECT MIN(k.i) - 1 FROM h k WHERE k.file = h.file AND k.i > h.i AND k.段 BETWEEN 1 AND h.段), h.n)
    FROM q LEFT JOIN h ON h.file = q.file AND h.段 AND h.題 = q.題 WHERE q.題 <> '') SELECT * FROM t;
CREATE VIEW 順(id, o) AS SELECT id, MAX(vi) FROM 観点 GROUP BY id;
CREATE TABLE 記載 AS WITH t(no, file, a, b, ids, 語) AS (   -- 記載の最初の行は空行でないので、突き合わせる語句は始まりの行から取る
  WITH c AS MATERIALIZED (SELECT DISTINCT id, file, a, b FROM 当て WHERE a IS NOT NULL), l AS MATERIALIZED (SELECT file, i, t FROM 行1), k AS MATERIALIZED (SELECT * FROM 区間), ord AS MATERIALIZED (SELECT * FROM 順)
  SELECT row_number() OVER (ORDER BY r.file, r.a), r.file, r.a, r.b,
    (SELECT json_group_array(d.id ORDER BY ord.o) FROM (SELECT DISTINCT c.id FROM c WHERE c.file = r.file AND c.a <= r.a AND r.a <= c.b) d JOIN ord ON ord.id = d.id),
    全部の語('^([\s\S]{0,60})', l.t) ->> 0
  FROM k r JOIN l ON l.file = r.file AND l.i = r.a) SELECT * FROM t;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS o, 0 AS p, 0 AS r, '引数' AS 場所, '使い方: 一覧=、観点=、除外=、形:=、根:=、作業:= が要る。' AS 理由, '引数を足して、もう一度実行する。' AS 直し方, 2 AS 終了
    WHERE NOT EXISTS (SELECT 1 FROM 引数) OR (SELECT COUNT(*) FROM 値 WHERE 名前 IN ('一覧のパス', '観点のパス', '除外のパス')) < 3
  UNION ALL SELECT 1, 0, 0, 形, '形のファイルを読めない: ' || 形, '形のファイルのパスを確かめる。', 1 FROM 引数 WHERE 全文(形) IS NULL
  UNION ALL SELECT 2, 0, 0, 形, '形のファイルの置き場の決め方が「依頼で指定した資料」でも「リポジトリから探した」でもない: ' || 形, '形のファイルを直す。', 2 FROM 引数 WHERE NOT EXISTS (SELECT 1 FROM 決め方)
  UNION ALL SELECT 3, iif(名前 = '一覧の誤り', 0, iif(名前 = '観点の誤り', 1, 2)), 0, 値, '入力の JSON を読めない: ' || 値, '一時フォルダの JSON を確かめる。', 2 FROM 値 WHERE 名前 IN ('一覧の誤り', '観点の誤り', '除外の誤り')
  UNION ALL SELECT 3, iif(名前 = '一覧', 0, iif(名前 = '観点', 1, 2)), 1, 名前, 名前 || ' の JSON が配列でない。', '一時フォルダの JSON を確かめる。', 2 FROM ファイル WHERE 名前 IN ('一覧', '観点', '除外') AND json_type(中身) <> 'array'
  UNION ALL SELECT 4, 0, file, file, '基本設計の資料がない: ' || file, '資料の一覧と観点の資料のパスを確かめる。', 2 FROM 対象 WHERE NOT ファイルか(道)
  UNION ALL SELECT 4, 1, file, file, '基本設計の資料を読めない: ' || file, '読む権限を確かめる。', 1 FROM 対象 WHERE ファイルか(道) AND 全文(道) IS NULL
  UNION ALL SELECT 5, vi, ei, file, '観点 ' || id || ' の ' || 表記 || ' の見出しが空で、ファイルは見出しを持つ', '観点と資料の場所の見出しを直す。', 2 FROM 当て WHERE 持つ
  UNION ALL SELECT 5, vi, ei, file, '観点 ' || id || ' の見出し「' || 題 || '」が ' || 表記 || ' にない', '観点と資料の場所の見出しを直す。', 2 FROM 当て WHERE a IS NULL
  ) ORDER BY o, p, r;
CREATE TABLE 出力 AS WITH t(v, 全, 無) AS ( SELECT json_group_array(json_object('id', 'r' || no, 'viewpoint', COALESCE(ids ->> '$[0]', ''), 'viewpoints', json(ids), 'file', file, 'start', a, 'end', b, 'phrase', 語) ORDER BY no),
  COUNT(*), COALESCE(SUM(json_array_length(ids) = 0), 0) FROM 記載) SELECT * FROM t;
CREATE VIEW 確(だけ) AS SELECT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '確かめるだけ' AND 値 <> '');
CREATE VIEW 出す物(名前, 中身) AS
  WITH o AS MATERIALIZED (SELECT * FROM 出力)
  SELECT '書く', json_array(json_object('先', 作業 || '/記載の場所.json', 'json', json(v), '形', '../references/記載の場所.schema.json')) FROM 引数, o, 確 WHERE NOT だけ
  UNION ALL SELECT '表示', json_array(iif(だけ, '確かめた: ', '書いた: ') || '基本設計の資料 ' || (SELECT COUNT(*) FROM 対象) || ' 本、記載 ' || 全 || ' 件(観点なし ' || 無 || ' 件)') FROM o, 確
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかを確かめる。', '終了', 1);
-- ■ 観点と観点表.sql
-- 観点と資料の場所.json の観点が観点表の行と一致するかの決まり。値: table=<観点表.md> json=<観点と資料の場所.json>(指定がないときは空)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'table') t, (SELECT 値 FROM 値 WHERE 名前 = 'json') j;
CREATE TABLE b AS SELECT t, j, 全文(t) tt, 全文(j) jt FROM a;
CREATE TABLE d AS SELECT CASE WHEN 読み解く(jt) IS NULL THEN '[]' ELSE 読み解く(jt) END v, 読み解く(jt) ok FROM b;
CREATE TABLE 行 AS SELECT key k, value v FROM b, json_each(分ける(coalesce(tt, ''), '\r?\n'));
CREATE TABLE セル AS SELECT row_number() OVER (ORDER BY k) i, 分ける(substr(v, 2, length(v) - 1 - (substr(v, -1) = '|')), '\|') c FROM 行 r
  WHERE v LIKE '| %' AND v NOT LIKE '| 領域 |%' AND (SELECT 刈る(h.v) = '## 観点表' FROM 行 h WHERE h.k < r.k AND h.v LIKE '## %' ORDER BY h.k DESC LIMIT 1);
CREATE TABLE 表の行 AS SELECT i, 刈る(c ->> '$[0]') area, 刈る(c ->> '$[1]') deliverable, coalesce(刈る(c ->> '$[2]'), 'undefined') e FROM セル;
CREATE TABLE 観点 AS SELECT key + 1 i, CASE WHEN type = 'object' THEN value ELSE '{}' END o FROM d, json_each(CASE WHEN json_type(d.v) = 'array' THEN d.v ELSE '[]' END);
CREATE TABLE 対 AS SELECT i, r.area, r.deliverable, CASE WHEN instr(r.e, ': ') > 0 THEN 刈る(substr(r.e, 1, instr(r.e, ': ') - 1)) ELSE r.e END element, o,
  CASE WHEN coalesce(o ->> '$.element', 0) IN (0, '') THEN '' ELSE 表示(o -> '$.element') END n FROM 表の行 r JOIN 観点 USING (i);
CREATE TABLE 比べ AS SELECT i, area, deliverable, element, o, CASE WHEN instr(n, ': ') > 0 THEN 刈る(substr(n, 1, instr(n, ': ') - 1)) ELSE 刈る(n) END name FROM 対;
CREATE TABLE 候補(段 INTEGER, 順 INTEGER, 理由 TEXT, 終了 INTEGER);
INSERT INTO 候補 SELECT 1, 0, '使い方: node check-viewpoints.js --table <観点表.md> --json <観点と資料の場所.json>', 2 FROM b WHERE coalesce(t, '') = '' OR coalesce(j, '') = '';
INSERT INTO 候補 SELECT 2, 0, '読めない: ' || t, 2 FROM b WHERE tt IS NULL;
INSERT INTO 候補 SELECT 3, 0, '観点表の章の表の行がない: ' || t, 2 FROM b WHERE NOT EXISTS(SELECT 1 FROM 表の行);
INSERT INTO 候補 SELECT 4, 0, '読めない: ' || j, 2 FROM b WHERE jt IS NULL;
INSERT INTO 候補 SELECT 5, 0, j || ' を JSON として読めない', 2 FROM b, d WHERE ok IS NULL;
INSERT INTO 候補 SELECT 6, 0, j || ' が配列でない', 2 FROM b, d WHERE json_type(d.v) <> 'array';
INSERT INTO 候補 SELECT 7, 0, '合わない: 観点の件数が ' || json_array_length(v) || ' 件で、観点表の行は ' || (SELECT count(*) FROM 表の行) || ' 件', 1
  FROM d WHERE json_array_length(v) <> (SELECT count(*) FROM 表の行);
INSERT INTO 候補 SELECT 7, i * 3, '合わない: ' || i || ' 件目の領域が「' || 表示(o -> '$.area') || '」で、観点表は「' || area || '」', 1
  FROM 比べ WHERE json_type(o, '$.area') IS NOT 'text' OR o ->> '$.area' IS NOT area;
INSERT INTO 候補 SELECT 7, i * 3 + 1, '合わない: ' || i || ' 件目の工程成果物が「' || 表示(o -> '$.deliverable') || '」で、観点表は「' || deliverable || '」', 1
  FROM 比べ WHERE json_type(o, '$.deliverable') IS NOT 'text' OR o ->> '$.deliverable' IS NOT deliverable;
INSERT INTO 候補 SELECT 7, i * 3 + 2, '合わない: ' || i || ' 件目の構成要素の名前が「' || name || '」で、観点表は「' || element || '」', 1 FROM 比べ WHERE name IS NOT element;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 理由, '', 終了 FROM 候補 WHERE 段 = (SELECT min(段) FROM 候補) ORDER BY 順;
CREATE VIEW 知らせ AS SELECT '合う: 観点 ' || json_array_length(v) || ' 件が、観点表の行と、件数と、領域、工程成果物、構成要素の名前で一致する' AS 文 FROM d;
