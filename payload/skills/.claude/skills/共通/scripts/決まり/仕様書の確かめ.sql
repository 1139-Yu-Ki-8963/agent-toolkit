-- HTMLを作る.mjs が書いたテスト仕様書の HTML が、元のテストケースの JSON と件数と並びで合い、リンクの先があるかを確かめる。幅と画面の動きは、事実のプログラム「仕様書をブラウザで測る.js」が測り、その外れを後ろに並べる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/仕様書の確かめ.sql --事実 ../../共通/scripts/仕様書をブラウザで測る.js 元=<テストケースの JSON> 画面:=<HTML のパス> [画像:=<画像を書くフォルダ>]
-- 終了: 0 は問題なし。1 は問題あり(標準出力に 1 行 1 件)。2 は呼び出しの誤り。5 はブラウザを起動できない。6 は時間切れかブラウザの停止。7 は Playwright がない。8 は JSON か HTML を読めないか、形が違う、または画像を書けない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 引 AS SELECT d.中身 AS d, h.値 AS h, p.値 AS 道, g.値 AS 画面, d.中身 ->> '$.工程' AS 工, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS 根
  FROM ファイル d, 値 h, 値 p, 値 g WHERE d.名前 = '元' AND h.名前 = '画面の中身' AND p.名前 = '元のパス' AND g.名前 = '画面';
CREATE TABLE 事 AS SELECT CAST(e.key AS INTEGER) AS i, e.value AS c, e.value ->> '$.ID' AS id, coalesce(e.value ->> '$.シナリオ', '') AS シ, coalesce(e.value ->> '$.業務', '') AS 業,
  e.value ->> '$.結果.結果' AS 果, coalesce(e.value ->> '$.テストの種類', '') AS 種 FROM 引, json_each(引.d, '$.テストケース') e;
CREATE TABLE 果(k INTEGER, r TEXT, n INTEGER);
INSERT INTO 果 SELECT key, value, (SELECT count(*) FROM 事 WHERE 果 = value) FROM json_each('["合格","不合格","保留","実行前"]');
-- 埋めた欄と、HTML の切り出し(ないときは空の字)
CREATE TABLE 埋 AS SELECT 全部の語('<script[^>]*id="summary"[^>]*>([\s\S]*?)</script>', h) ->> 0 AS s, 全部の語('<script[^>]*id="data"[^>]*>([\s\S]*?)</script>', h) ->> 0 AS v FROM 引;
CREATE TABLE 切 AS SELECT
  coalesce(全部の語('<section class="view" id="state-' || 工 || '"[\s\S]*?</section>', h) ->> 0, '') AS 概要,
  coalesce(全部の語('<table[^>]*data-sec="一覧"[\s\S]*?</table>', h) ->> 0, '') AS 一覧,
  coalesce(全部の語('<div class="sec so-card scopebar"[\s\S]*?</div>', h) ->> 0, '') AS 帯,
  coalesce(全部の語('<select class="scn-select sc-select"[\s\S]*?</select>', h) ->> 0, '') AS 選,
  coalesce(全部の語('<select class="scn-select biz-select"[\s\S]*?</select>', h) ->> 0, '') AS 業選,
  coalesce(全部の語('<table[^>]*data-sec="種類ごとの件数"[\s\S]*?</table>', h) ->> 0, '') AS 種表 FROM 引;
CREATE TABLE 外(m TEXT);
-- 件数の比べは、ここに 1 行ずつ積んで、違う行を文にする
CREATE TABLE 比(得, 望, m TEXT);
CREATE TRIGGER 比べる AFTER INSERT ON 比 WHEN NEW.得 IS NOT NEW.望 BEGIN INSERT INTO 外 VALUES(NEW.m); END;

INSERT INTO 外 SELECT 'データ: HTML に埋めたデータが、JSON と違う' FROM 引, 埋
  WHERE (SELECT json_group_array(json_array(fullkey, type, atom)) FROM json_tree(埋.v)) IS NOT (SELECT json_group_array(json_array(fullkey, type, atom)) FROM json_tree(引.d));
CREATE VIEW 数(全, 済, 合) AS SELECT (SELECT count(*) FROM 事), (SELECT sum(n) FROM 果 WHERE k < 2), (SELECT n FROM 果 WHERE k = 0);
INSERT INTO 比 SELECT s ->> '$.total', 全, '件数: summary の全件が ' || coalesce(s ->> '$.total', 'undefined') || ' 件で、JSON の ' || 全 || ' 件でない' FROM 埋, 数;
INSERT INTO 比 SELECT s ->> ('$.counts.' || r), n, '件数: summary の ' || r || ' が JSON の ' || n || ' 件でない' FROM 果, 埋 ORDER BY k;
CREATE VIEW 箱(o, l, 望) AS
  SELECT 0, '全件', 全 || ' 件 全件の ' || CASE 全 WHEN 0 THEN 'なし' ELSE '100%' END FROM 数
  UNION ALL SELECT 1, '消化率', CASE 全 WHEN 0 THEN 'なし' ELSE CAST(済 * 100.0 / 全 + 0.5 AS INTEGER) || '%' END || ' ' || 済 || ' / ' || 全 || ' 件' FROM 数
  UNION ALL SELECT 2, '合格率', CASE 済 WHEN 0 THEN 'なし' ELSE CAST(合 * 100.0 / 済 + 0.5 AS INTEGER) || '%' END || ' ' || 合 || ' / ' || 済 || ' 件' FROM 数
  UNION ALL SELECT 3 + k, r, n || ' 件 全件の ' || CASE 全 WHEN 0 THEN 'なし' ELSE CAST(n * 100.0 / 全 + 0.5 AS INTEGER) || '%' END FROM 果, 数;
CREATE TABLE 箱得 AS SELECT o, l, 望, (SELECT 刈る(group_concat(x.value, ' ' ORDER BY x.key)) FROM json_each(分ける((SELECT group_concat(y.value, ' ' ORDER BY y.key) FROM json_each(分ける(b, '<[^>]+>')) y), '\s+')) x) AS 得
  FROM (SELECT 箱.*, 全部の語('<div class="kpi" data-stat="' || l || '">([\s\S]*?)</div></div>', 概要) ->> 0 AS b FROM 箱, 切);
INSERT INTO 外 SELECT CASE WHEN 得 IS NULL THEN '集計: 箱「' || l || '」がない' ELSE '集計: 箱「' || l || '」が「' || 得 || '」で、JSON から求めた「' || 望 || '」でない' END FROM 箱得
  WHERE 得 IS NULL OR substr(得, -length(望)) <> 望 OR substr(得, 1, length(l)) <> l ORDER BY o;
INSERT INTO 外 SELECT '絞り込み: ボタン「' || f || ' ' || n || '」がない' FROM (SELECT -1 AS k, 'すべて' AS f, 全 AS n FROM 数 UNION ALL SELECT k, r, n FROM 果), 引
  WHERE NOT instr(h, 'data-f="' || f || '" aria-pressed="' || CASE WHEN f = 'すべて' THEN 'true' ELSE 'false' END || '">' || f || ' ' || n || '</button>') ORDER BY k;

-- 一覧の列と並び
CREATE TABLE 有 AS SELECT json_type(d, '$.シナリオのファイル') IS 'text' AS シ, json_type(d, '$.シナリオのファイル') IS 'text' AND EXISTS (SELECT 1 FROM 事 WHERE 業 <> '') AS 業,
  工 <> '単体' AND EXISTS (SELECT 1 FROM 事 WHERE 種 <> '') AS 種, d ->> '$.シナリオのファイル' AS 名 FROM 引;
CREATE TABLE 複 AS SELECT 業 AND (SELECT count(DISTINCT 業) FROM 事) > 1 AS 業 FROM 有;
CREATE TABLE 筋 AS SELECT CASE WHEN 有.名 IS NOT NULL AND 有.名 <> '' THEN 全文(道(親(引.道), 有.名)) END AS t FROM 引, 有;
CREATE TABLE 話 AS SELECT e.value AS x FROM 筋, json_each(CASE WHEN json_valid(t) AND json_type(t, '$.シナリオ') = 'array' THEN t -> '$.シナリオ' ELSE '[]' END) e;
CREATE TABLE 列(k INTEGER, n TEXT);
INSERT INTO 列 SELECT 0, 'ID' UNION ALL SELECT 1, '種類' FROM 有 WHERE 種 UNION ALL SELECT 2, '業務' FROM 複 WHERE 業 UNION ALL SELECT 3, 'シナリオ' FROM 有 WHERE シ
  UNION ALL SELECT 4, '条件の組み合わせ' FROM 有, 引 WHERE 有.種 AND 工 = '総合' AND EXISTS (SELECT 1 FROM 話 WHERE coalesce(x ->> '$.条件の文', x ->> '$.条件', '') NOT IN ('', 0))
  UNION ALL SELECT 5, CASE WHEN 有.種 AND 工 = '総合' AND EXISTS (SELECT 1 FROM 事) AND NOT EXISTS (SELECT 1 FROM 事 WHERE NOT EXISTS (SELECT 1 FROM 話 WHERE x ->> '$.ID' IS 事.c ->> '$.シナリオ' AND coalesce(x ->> '$.業務の結果', '') NOT IN ('', 0))) THEN '確かめる業務の結果' ELSE '確かめること' END FROM 有, 引
  UNION ALL SELECT 6, '結果';
CREATE VIEW 列字(s, n) AS SELECT group_concat(n, '、' ORDER BY k), count(*) FROM 列;
CREATE TABLE 行 AS SELECT CAST(e.key AS INTEGER) AS i, e.value AS r FROM 切, json_each(全部の語('<tr class="tc-row"[\s\S]*?</tr>', 一覧)) e;
CREATE TABLE 塊 AS SELECT CAST(e.key AS INTEGER) AS k, replace(e.value, '&amp;', '&') AS b FROM 切, json_each(全部の語('<tbody class="biz-group" data-biz="([^"]*)">', 一覧)) e;
CREATE TABLE 順 AS SELECT row_number() OVER (ORDER BY 塊.k, 事.i) - 1 AS n, 事.i FROM 有, 事 LEFT JOIN 塊 ON 有.業 AND 塊.b = 事.業 WHERE NOT 有.業 OR 塊.b IS NOT NULL;
INSERT INTO 外 SELECT '塊: 一覧の業務ごとの塊(' || coalesce((SELECT group_concat(b, '、' ORDER BY k) FROM 塊), '') || ')が、テストケースが持つ業務(' || (SELECT group_concat(業, '、' ORDER BY 業) FROM (SELECT DISTINCT 業 FROM 事)) || ')と違う' FROM 有
  WHERE 業 AND (coalesce((SELECT group_concat(b, '|' ORDER BY b) FROM 塊), '') <> (SELECT group_concat(業, '|' ORDER BY 業) FROM (SELECT DISTINCT 業 FROM 事)) OR (SELECT count(DISTINCT b) FROM 塊) <> (SELECT count(*) FROM 塊));
INSERT INTO 比 SELECT CAST(得 AS INTEGER), 望, '塊: 業務「' || b || '」の塊の頭の件数が ' || coalesce(得, 'undefined') || ' で、' || 望 || ' 件でない' FROM
  (SELECT k, b, (SELECT count(*) FROM 事 WHERE 業 = b) AS 望, 全部の語('<tbody class="biz-group" data-biz="' || b || '"><tr class="biz-head"' || CASE WHEN 複.業 THEN '' ELSE ' hidden' END || '><th colspan="\d+">[^<]*<span class="biz-n">(\d+)</span> 件</th>', 一覧) ->> 0 AS 得 FROM 塊, 切, 複, 有 WHERE 有.業) ORDER BY k;
INSERT INTO 外 SELECT '塊: 業務を持たない JSON の一覧に、業務ごとの塊がある' FROM 有, 切 WHERE NOT 業 AND regexp('biz-group|biz-head', 一覧);
INSERT INTO 比 SELECT (SELECT count(*) FROM 行), 全, '件数: 一覧の行が ' || (SELECT count(*) FROM 行) || ' 行で、JSON の ' || 全 || ' 件でない' FROM 数;
CREATE VIEW 行順(i, r, シ, 業, id) AS SELECT 行.i, 行.r, 事.シ, 事.業, 事.id FROM 行 LEFT JOIN 順 ON 順.n = 行.i LEFT JOIN 事 ON 事.i = 順.i;
INSERT INTO 外 SELECT m FROM (
  SELECT i, 0 AS o, '列: 一覧の ' || (i + 1) || ' 行目が ' || ((length(r) - length(replace(r, '<td', ''))) / 3) || ' 列で、' || n || ' 列(' || s || ')でない' AS m FROM 行, 列字 WHERE (length(r) - length(replace(r, '<td', ''))) / 3 <> n
  UNION ALL SELECT i, 1, '列: 一覧の ' || (i + 1) || ' 行目の列「シナリオ」が、JSON の ' || coalesce(nullif(行順.シ, ''), '(なし)') || ' でない' FROM 行順, 有 WHERE 有.シ AND id IS NOT NULL AND NOT instr(r, '<td class="nw c-scn mono">' || 行順.シ || '</td>')
  UNION ALL SELECT i, 2, '列: 一覧の ' || (i + 1) || ' 行目の列「業務」が、JSON の ' || coalesce(nullif(行順.業, ''), '(なし)') || ' でない' FROM 行順, 複 WHERE 複.業 AND id IS NOT NULL AND NOT instr(r, '<td class="nw c-biz">' || replace(行順.業, '&', '&amp;') || '</td>')
  UNION ALL SELECT i, 3, '並び: 一覧の ' || (i + 1) || ' 行目の ID が、JSON の ' || id || ' のリンクでない' FROM 行順, 引 WHERE id IS NOT NULL AND NOT instr(r, '<a class="mono" href="#' || 工 || '-' || lower(id) || '">')
) ORDER BY i, o;
CREATE TABLE 頭 AS SELECT coalesce((SELECT group_concat(e.value, ',' ORDER BY e.key) FROM json_each(分ける(coalesce(全部の語('<thead>[\s\S]*?</thead>', 一覧) ->> 0, ''), '(?:<[^>]+>|,)+')) e), '') AS s FROM 切;
INSERT INTO 外 SELECT '列: 一覧の見出しが「' || 頭.s || '」で、' || 列字.s || ' でない' FROM 頭, 列字 WHERE 頭.s <> ',' || replace(列字.s, '、', ',') || ',';
INSERT INTO 比 SELECT json_array_length(全部の語('<template id="[^"]+" class="tc">', h)), 全, '件数: モーダルの中身が ' || json_array_length(全部の語('<template id="[^"]+" class="tc">', h)) || ' 個で、JSON の ' || 全 || ' 件でない' FROM 引, 数;

-- サイドバーの項目の件数と、各画面の表の行の数
CREATE TABLE 節(k TEXT PRIMARY KEY, n INTEGER);
INSERT INTO 節 SELECT value, coalesce(json_array_length(d, '$.節.' || replace(value, '-', '.')), 0) FROM 引, json_each('["網羅","トレーサビリティ","テスト技法の選定","仮に決めた点","足りない箇所","テストしない範囲","読んだ範囲-ファイル","読んだ範囲-候補","見出しの分け方"]');
INSERT INTO 節 SELECT '指摘', coalesce(json_array_length(d, '$.節.テストベースへの指摘'), 0) FROM 引;
CREATE TABLE 項(o INTEGER, v TEXT, id TEXT, n INTEGER);
INSERT INTO 項 SELECT 0, 'cases', 'cases-' || 工, 全 FROM 引, 数 UNION ALL SELECT 1, 'tmp', 'tmp-' || 工, n FROM 引, 節 WHERE k = '仮に決めた点' UNION ALL SELECT 2, 'gaps', 'gaps-' || 工, n FROM 引, 節 WHERE k = '足りない箇所'
  UNION ALL SELECT 3, 'trace', 'trace-' || 工, (SELECT count(*) FROM json_each(d, '$.節.トレーサビリティ') WHERE value ->> '$.扱い' = '決まりを挙げた') FROM 引
  UNION ALL SELECT 4, 'heads', 'heads-' || 工, n FROM 引, 節 WHERE k = '見出しの分け方' UNION ALL SELECT 5, 'findings-' || 工, 'findings-' || 工, n FROM 引, 節 WHERE k = '指摘';
INSERT INTO 比 SELECT CAST(得 AS INTEGER), n, '件数: サイドバーの項目「' || v || '」が ' || coalesce(CAST(得 AS INTEGER), 'null') || ' で、JSON の ' || n || ' 件でない' FROM
  (SELECT 項.*, 全部の語('<a class="item[^"]*" href="#' || id || '"[^>]*data-n="(\d+)"', h) ->> 0 AS 得 FROM 項, 引) ORDER BY o;
CREATE TABLE 画(v TEXT, t TEXT);
INSERT INTO 画 SELECT value, coalesce(全部の語('<section class="view" id="' || value || '-' || 工 || '"[\s\S]*?</section>', h) ->> 0, '') FROM 引, json_each('["tmp","gaps"]');
CREATE VIEW 本体(v, o, n) AS SELECT v, e.key, (length(e.value) - length(replace(e.value, '<tr', ''))) / 3 FROM 画, json_each(全部の語('<tbody>[\s\S]*?</tbody>', t)) e;
CREATE VIEW 仮行(n) AS SELECT coalesce((SELECT sum(n) FROM 本体 WHERE v = 'tmp'), 0);
CREATE VIEW 足行(n) AS SELECT coalesce((SELECT n FROM 本体 WHERE v = 'gaps' AND o = 0), 0);
INSERT INTO 比 SELECT 仮行.n, 節.n, '件数: 画面「仮に決めた点」の表が ' || 仮行.n || ' 行で、JSON の ' || 節.n || ' 件でない' FROM 仮行, 節 WHERE k = '仮に決めた点';
INSERT INTO 比 SELECT 足行.n, 節.n, '件数: 画面「足りない箇所」の表が ' || 足行.n || ' 行で、JSON の ' || 節.n || ' 件でない' FROM 足行, 節 WHERE k = '足りない箇所' AND 節.n > 0;

-- シナリオと業務の選択、上の帯
CREATE TABLE 出(id TEXT, o INTEGER);
INSERT INTO 出 SELECT シ, min(i) FROM 事 WHERE シ <> '' GROUP BY シ;
CREATE TABLE 択 AS SELECT CAST(a.key AS INTEGER) AS k, a.value AS v, b.value AS l FROM 切, json_each(全部の語('<option value="([^"]*)"(?: data-biz="[^"]*")?>[^<]*</option>', 選)) a
  JOIN json_each(全部の語('<option value="[^"]*"(?: data-biz="[^"]*")?>([^<]*)</option>', 選)) b ON b.key = a.key;
CREATE TABLE 業択 AS SELECT CAST(a.key AS INTEGER) AS k, a.value AS v, b.value AS l FROM 切, json_each(全部の語('<option value="([^"]*)">[^<]*</option>', 業選)) a
  JOIN json_each(全部の語('<option value="[^"]*">([^<]*)</option>', 業選)) b ON b.key = a.key;
CREATE VIEW 塊数(k, b, n) AS SELECT k, b, (SELECT count(*) FROM 事 WHERE 業 = b) FROM 塊;
INSERT INTO 外 SELECT '選択: 業務の選択の先頭が「すべて」でない' FROM 有 WHERE 業 AND NOT EXISTS (SELECT 1 FROM 業択 WHERE k = 0 AND v = '' AND l = 'すべて');
INSERT INTO 外 SELECT '選択: 業務の選択に「' || b || '(' || n || ')」がない' FROM 塊数, 有 WHERE 有.業 AND NOT EXISTS (SELECT 1 FROM 業択 WHERE v = b AND l = b || '(' || n || ')') ORDER BY k;
INSERT INTO 外 SELECT '選択: 業務が 1 つだけなのに、業務の選択が隠れていない' FROM 有, 複, 引 WHERE 有.業 AND NOT 複.業 AND NOT regexp('<label class="scn-pick" hidden>業務 ', h);
INSERT INTO 外 SELECT '選択: 業務の選択の項目が ' || ((SELECT count(*) FROM 業択) - 1) || ' 個で、業務の数 ' || (SELECT count(*) FROM 塊) || ' 個でない' FROM 有 WHERE 業 AND (SELECT count(*) FROM 業択) <> (SELECT count(*) FROM 塊) + 1;
CREATE TABLE 業表 AS SELECT e.value AS t FROM 引, json_each(全部の語('<table[^>]*data-sec="業務ごとの件数"[\s\S]*?</table>', h)) e;
INSERT INTO 外 SELECT '表: 概要に、業務ごとの件数と結果の表がない' FROM 有 WHERE 業 AND (SELECT count(*) FROM 業表) <> 1;
-- 業務ごとの表と種類ごとの表の 1 行
CREATE VIEW 組(列, 名, 行) AS SELECT 列, 名, '<tr><td>' || 見 || '</td><td class="num">' || count(事.i) || '</td>' || (SELECT group_concat('<td class="num">' || (SELECT count(*) FROM 事 x WHERE CASE g.列 WHEN '業' THEN x.業 ELSE x.種 END = g.名 AND x.果 = 果.r) || '</td>', '' ORDER BY k) FROM 果) || '</tr>'
  FROM (SELECT '業' AS 列, b AS 名, coalesce(nullif(b, ''), '業務なし') AS 見 FROM 塊) g LEFT JOIN 事 ON 事.業 = g.名 GROUP BY g.名;
INSERT INTO 外 SELECT '表: 業務ごとの表の「' || 塊.b || '」の行が、JSON から求めた件数と違う' FROM 塊 JOIN 組 ON 組.名 = 塊.b, 業表, 有 WHERE 有.業 AND (SELECT count(*) FROM 業表) = 1 AND NOT instr(業表.t, 組.行) ORDER BY 塊.k;
INSERT INTO 外 SELECT '選択: 業務を持たない JSON の HTML に、業務の選択か業務ごとの表がある' FROM 有, 切, 引 WHERE 有.シ AND NOT 有.業 AND (業選 <> '' OR regexp('data-sec="業務ごとの件数"', h));
INSERT INTO 外 SELECT '選択: シナリオの選択の先頭が「すべて」でない' FROM 有 WHERE シ AND NOT EXISTS (SELECT 1 FROM 択 WHERE k = 0 AND v = '' AND l = 'すべて');
INSERT INTO 外 SELECT '選択: シナリオの選択の項目が、テストケースが持つシナリオの ID(' || coalesce((SELECT group_concat(id, '、' ORDER BY o) FROM 出), '') || ')と違う' FROM 有
  WHERE シ AND coalesce((SELECT group_concat(v, ',' ORDER BY v) FROM 択 WHERE k > 0), '') <> coalesce((SELECT group_concat(id, ',' ORDER BY id) FROM 出), '');
INSERT INTO 外 SELECT '選択: 項目「' || l || '」が、ID「' || v || '」で始まらない' FROM 択, 有 WHERE 有.シ AND k > 0 AND substr(l, 1, length(v)) <> v ORDER BY k;
CREATE TABLE 帯文 AS SELECT 全部の語('元にしたシナリオ: ([^(<]*)\(シナリオ \d+ 件\)', 帯) ->> 0 AS f, 全部の語('元にしたシナリオ: [^(<]*\(シナリオ (\d+) 件\)', 帯) ->> 0 AS n FROM 切;
INSERT INTO 外 SELECT '帯: 上の帯に「元にしたシナリオ: ' || 名 || '(シナリオ <件数> 件)」がない' FROM 有, 帯文 WHERE シ AND f IS NOT 名;
CREATE VIEW 帯望(n) AS SELECT CASE WHEN json_valid(t) AND json_type(t, '$.シナリオ') = 'array' THEN json_array_length(t, '$.シナリオ') ELSE (SELECT count(*) FROM 出) END FROM 筋;
INSERT INTO 比 SELECT CAST(帯文.n AS INTEGER), 帯望.n, '帯: 上の帯のシナリオが ' || 帯文.n || ' 件で、' || 帯望.n || ' 件でない' FROM 有, 帯文, 帯望 WHERE シ AND f IS 名;
INSERT INTO 外 SELECT 'リンク: 上の帯に、ほかのファイルへのリンクがある(帯は字だけで出す)' FROM 有, 切 WHERE シ AND regexp('<a[ >]', 帯);
INSERT INTO 外 SELECT '選択: シナリオのファイルを持たない JSON の HTML に、シナリオの選択がある' FROM 有, 切, 引 WHERE NOT シ AND (選 <> '' OR 業選 <> '' OR regexp('data-sec="業務ごとの件数"|biz-group|c-biz', h));
INSERT INTO 外 SELECT '帯: シナリオのファイルを持たない JSON の HTML の帯に、シナリオの文かリンクがある' FROM 有, 切 WHERE NOT シ AND (instr(帯, '元にしたシナリオ: ') OR instr(帯, 'シナリオの HTML を開く'));

-- テストの種類。結合は、テストの種類.md の表にある種類が、テストケースが 0 件でも出る
CREATE TABLE 表の行 AS SELECT CAST(e.key AS INTEGER) AS k, e.value AS l FROM 引, json_each(分ける(分ける(分ける(全文(道(道(根, 'references'), 'テストの種類.md')), '(?:^|\n)## 結合(?=\n|$)') ->> 1, '(?:^|\n)## ') ->> 0, '\n')) e WHERE substr(e.value, 1, 1) = '|';
CREATE TABLE 類 AS SELECT n, min(o) AS o FROM (SELECT 刈る(分ける(l, '\|') ->> 1) AS n, k AS o FROM (SELECT *, row_number() OVER (ORDER BY k) AS r FROM 表の行), 有, 引 WHERE r > 2 AND 有.種 AND 工 = '結合'
  UNION ALL SELECT 種, 100000 + i FROM 事 WHERE 種 <> '') GROUP BY n;
CREATE TABLE 札 AS SELECT json_array_length(全部の語('<button type="button" class="tcard"', h)) AS 枚, json_array_length(全部の語('<button type="button" class="tbtn"', h)) AS 個 FROM 引;
INSERT INTO 外 SELECT 'カード: テストの種類のカードが ' || 枚 || ' 枚ある(カードは出さない)' FROM 札, 有 WHERE 種 AND 枚;
INSERT INTO 外 SELECT '切り替え: 種類の切り替えが ' || 個 || ' 個で、すべてと種類 ' || (SELECT count(*) FROM 類) || ' 個の合計 ' || ((SELECT count(*) FROM 類) + 1) || ' 個でない' FROM 札, 有 WHERE 種 AND 個 <> (SELECT count(*) FROM 類) + 1;
INSERT INTO 外 SELECT '表: 概要に、テストの種類ごとの件数と結果の表がない' FROM 切, 有 WHERE 種 AND 種表 = '';
INSERT INTO 外 SELECT '表: 種類ごとの表の「' || 類.n || '」の行が、JSON から求めた件数と違う' FROM 類, 切, 有 WHERE 有.種 AND 種表 <> '' AND NOT instr(種表, '<tr><td>' || replace(類.n, '&', '&amp;') || '</td><td class="num">' || (SELECT count(*) FROM 事 WHERE 種 = 類.n) || '</td>'
  || (SELECT group_concat('<td class="num">' || (SELECT count(*) FROM 事 WHERE 種 = 類.n AND 果 = 果.r) || '</td>', '' ORDER BY k) FROM 果) || '</tr>') ORDER BY o;
INSERT INTO 外 SELECT 'カード: テストの種類を持たない JSON の HTML に、種類のカードか切り替えか表がある' FROM 札, 切, 有, 引 WHERE NOT 有.種 AND (枚 OR 個 OR 種表 <> '' OR regexp('class="tcards', h));
INSERT INTO 外 SELECT '切り替え: サイドバーに、単体・結合・総合の切り替えがある' FROM 引 WHERE regexp('class="sw[ "]|data-s="', h);
INSERT INTO 比 SELECT json_array_length(全部の語('<details class="frow"', h)), n, '件数: 指摘が ' || json_array_length(全部の語('<details class="frow"', h)) || ' 件で、JSON の ' || n || ' 件でない' FROM 引, 節 WHERE k = '指摘';
INSERT INTO 外 SELECT '件数: 指摘-' || (e.value ->> '$.番号') || ' の表示がない' FROM 引, json_each(d, '$.節.テストベースへの指摘') e WHERE NOT instr(h, 'id="指摘-' || (e.value ->> '$.番号') || '"') ORDER BY CAST(e.key AS INTEGER);
INSERT INTO 比 SELECT s ->> ('$.sections.' || j.value), n, '件数: summary の ' || k || ' が JSON の ' || n || ' 件でない' FROM 埋, json_each('["網羅","トレーサビリティ","テスト技法の選定","仮に決めた点","足りない箇所","テストしない範囲","読んだ範囲-ファイル","読んだ範囲-候補","見出しの分け方","指摘"]') j JOIN 節 ON 節.k = j.value
  WHERE coalesce(json_type(s, '$.sections'), 'null') <> 'null' ORDER BY CAST(j.key AS INTEGER);

-- リンクの先と、バッククォート。who- と findings は、画面の JS が絞り込みに読み替える行き先
CREATE TABLE 印 AS SELECT e.value AS id FROM 引, json_each(全部の語('\sid="([^"]+)"', h)) e UNION SELECT id FROM 事;
INSERT INTO 外 SELECT 'リンク: #' || e.value || ' の先がない' FROM 引, json_each(全部の語('href="#([^"]*)"', h)) e WHERE e.value <> '' AND e.value NOT IN (SELECT id FROM 印 WHERE id IS NOT NULL) AND NOT regexp('^who-|^findings(-|$)', e.value) ORDER BY CAST(e.key AS INTEGER);
INSERT INTO 外 SELECT 'バッククォート: HTML の本文に、バッククォートの字が残っている' FROM 引 WHERE instr((SELECT group_concat(b.value, '' ORDER BY b.key) FROM json_each(分ける((SELECT group_concat(a.value, '' ORDER BY a.key) FROM json_each(分ける(h, '<script[\s\S]*?</script>')) a), '<style[\s\S]*?</style>')) b), '`');

-- ブラウザで測った事実の並び。文の字はそのまま外れとし、組は、絞り込みの行数、シナリオの選択、モーダルの中身、はみ出しを比べて外れの行にする
CREATE TABLE 測(n INTEGER PRIMARY KEY, 組 INTEGER, j TEXT);
INSERT INTO 測 SELECT CAST(e.key AS INTEGER), e.type = 'object', e.value FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '測り';
CREATE TABLE 測りの外れ(n INTEGER, 順 INTEGER, 文 TEXT);
INSERT INTO 測りの外れ SELECT n, 0, j FROM 測 WHERE NOT 組;
CREATE TABLE 測り画面 AS SELECT n, j, (j ->> '$.w') || 'px の ' || (j ->> '$."名"') || ' で、' AS 所 FROM 測 WHERE 組 AND j ->> '$."種"' = '画面';
INSERT INTO 測りの外れ
  SELECT n, 1, '高さ: ' || 所 || '画面の高さが ' || (j ->> '$.height') || 'px あり、' || (j ->> '$."上限"') || 'px を超える' FROM 測り画面 WHERE j ->> '$.height' > j ->> '$."上限"'
  UNION ALL SELECT n, 2, '幅: ' || 所 || 'ページの幅が ' || (j ->> '$.page') || 'px あり、画面の幅 ' || (j ->> '$.view') || 'px を超える' FROM 測り画面 WHERE j ->> '$.page' > j ->> '$.view'
  UNION ALL SELECT n, 3 + b.key, '幅: ' || 所 || b.value || ' がはみ出す' FROM 測り画面, json_each(j, '$.bad') b
  UNION ALL SELECT n, 100, '幅: ' || 所 || 'ほかに ' || (j ->> '$.more') || ' 個がはみ出す' FROM 測り画面 WHERE j ->> '$.more' > 0
  UNION ALL SELECT n, 101, '幅: ' || 所 || 'モーダルが横に ' || (j ->> '$.dialogOver') || 'px はみ出す' FROM 測り画面 WHERE j ->> '$.dialogOver' > 1;
INSERT INTO 測りの外れ SELECT n, 0, '絞り込み: ' || (j ->> '$.w') || 'px で' || (j ->> '$."操作"') || ' ' || (j ->> '$.n') || ' 行が出て、' || (j ->> '$."前"') || (j ->> '$.want') || ' 行でない' FROM 測 WHERE 組 AND j ->> '$."種"' = '絞り込み' AND j ->> '$.n' IS NOT j ->> '$.want';
-- 選択の項目の並びによらず比べるため、両方を同じ順に並べる
INSERT INTO 測りの外れ SELECT n, 0, '選択: ' || (j ->> '$.w') || 'px で業務「' || (j ->> '$."業務"') || '」を選ぶと、シナリオの選択が「' || ifnull((SELECT group_concat(ifnull(value, ''), '、' ORDER BY key) FROM json_each(j, '$.opts')), '') || '」で、その業務のシナリオだけでない' FROM 測
  WHERE 組 AND j ->> '$."種"' = '選択' AND (SELECT json_group_array(ifnull(value, '') ORDER BY ifnull(value, '')) FROM json_each(j, '$.opts')) <> (SELECT json_group_array(ifnull(value, '') ORDER BY ifnull(value, '')) FROM json_each(j, '$.want'));
CREATE TABLE 測り窓 AS SELECT n, j, j ->> '$.ID' AS id, (j ->> '$.w') || 'px ' AS 幅 FROM 測 WHERE 組 AND j ->> '$."種"' = 'モーダル';
CREATE TABLE 測り開 AS SELECT * FROM 測り窓 WHERE ifnull(j ->> '$.h.missing', 0) = 0;
INSERT INTO 測りの外れ
  SELECT n, 1, 'モーダル: ' || 幅 || 'で ' || id || ' を # から開けないか、頭に ID、確かめること、対象、結果の札、実施日、実施者、実施した環境のどれかがない' FROM 測り窓 WHERE j ->> '$.h.missing'
  UNION ALL SELECT n, 2, 'モーダル: ' || id || ' の頭が、ID、確かめること、対象、結果の札、実施日、実施者、実施した環境の順でない' FROM 測り開 WHERE NOT ifnull(j ->> '$.h.inOrder', 0)
  UNION ALL SELECT n, 3, 'モーダル: ' || id || ' を開くと ID が「' || (j ->> '$.h.id') || '」になる' FROM 測り開 WHERE j ->> '$.h.id' IS NOT id
  UNION ALL SELECT n, 4, 'モーダル: ' || id || ' の題が「' || (j ->> '$.h.title') || '」で、JSON の確かめることでない' FROM 測り開 WHERE j ->> '$.h.title' IS NOT j ->> '$."題"'
  UNION ALL SELECT n, 5, 'モーダル: ' || id || ' の結果の札が「' || (j ->> '$.h.resultText') || '」で、JSON の「' || (j ->> '$."結果"') || '」でない' FROM 測り開 WHERE j ->> '$.h.resultText' IS NOT j ->> '$."結果"'
  UNION ALL SELECT n, 6, 'モーダル: ' || id || ' の実施日、実施者、ブラウザが JSON と違う(実行前の行は空にする)' FROM 測り開 WHERE j ->> '$.h.date' IS NOT j ->> '$."実施日"' OR j ->> '$.h.who' IS NOT j ->> '$."実施者"' OR j ->> '$.h.env' IS NOT j ->> '$.env'
  UNION ALL SELECT n, 7, 'モーダル: ' || 幅 || 'の ' || id || ' で、2 段目の対象が、モーダルの横幅いっぱいの幅を持たない' FROM 測り開 WHERE NOT ifnull(j ->> '$.h.objectFull', 0)
  UNION ALL SELECT n, 8, 'モーダル: ' || 幅 || 'の ' || id || ' で、3 段目の結果、実施日、実施者、ブラウザのどれかが 1 行で出ない' FROM 測り開 WHERE EXISTS (SELECT 1 FROM json_each(j, '$.h.oneLine') WHERE NOT value)
  UNION ALL SELECT n, 9, 'モーダル: ' || id || ' の確かめることが見出しでない' FROM 測り開 WHERE j ->> '$.h.titleTag' IS NOT 'H2'
  UNION ALL SELECT n, 10, 'モーダル: ' || id || ' の頭の右に、前へ、次へ、閉じるの道具がない' FROM 測り開 WHERE NOT ifnull(j ->> '$.h.tools', 0)
  UNION ALL SELECT n, 11, 'バッククォート: ' || id || ' のモーダルの見える文に、バッククォートの字が出る' FROM 測り開 WHERE j ->> '$.h.backtick'
  UNION ALL SELECT n, 12, 'モーダル: 保留の ' || id || ' に、保留の箱がない' FROM 測り開 WHERE j ->> '$."結果"' = '保留' AND NOT j ->> '$.holdBox'
  UNION ALL SELECT n, 13, '件数: ' || id || ' の手順の表が ' || (j ->> '$.stepRows') || ' 行で、JSON の ' || (j ->> '$."手順数"') || ' 行でない' FROM 測り開 WHERE j ->> '$.stepRows' IS NOT j ->> '$."手順数"';
INSERT INTO 外 SELECT 文 FROM 測りの外れ ORDER BY n, 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', CASE WHEN EXISTS (SELECT 1 FROM 外) THEN (SELECT json_group_array(m ORDER BY rowid) FROM 外) ELSE (SELECT json_array('問題なし: ' || 画面 || '(テストケース ' || 全 || ' 件、幅 375px と 1280px)') FROM 引, 数) END
  UNION ALL SELECT '後で中止', json_object('理由', 'テスト仕様書の HTML が確かめに外れた(' || (SELECT count(*) FROM 外) || ' 件。標準出力に 1 行 1 件で出した)', '次', '標準出力の外れの行を確かめて、HTMLを作る.mjs か JSON を直してから、もう一度実行する', '終了', 1) WHERE EXISTS (SELECT 1 FROM 外);
