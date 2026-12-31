-- リポジトリのフォルダの一覧か、資料の置き場の資料の一覧を、全文を読まずに 1 回で読める大きさのファイルに書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/list-headings.sql 方式:=folders repo:=<リポジトリのフォルダ> 出力先:=<一時フォルダ>
--         node ../共通/scripts/shared/書き出す.mjs 決まり/list-headings.sql 方式:=files repo:=<リポジトリのフォルダ> form:=<形のファイル> feature:=<機能の名前> 出力先:=<一時フォルダ>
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
