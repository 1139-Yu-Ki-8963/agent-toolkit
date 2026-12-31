-- 目的: step 3-2 で、プロジェクトの直下の DESIGN.md を読み、形(なし、前の版の形、front matter のトークンの形、文章の形)、name と description、ファイルの sha256、出典の一覧、規則の見出し、頭の語ごとの最も大きい規則の番号を、<一時>/既にある DESIGN.md.json に書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/read-existing-design.sql プロジェクト:="<プロジェクトのフォルダ>" 一時:="<一時フォルダのパス>"
-- 書くもの: <一時>/既にある DESIGN.md.json(形は references/既にあるDESIGN.md.schema.json)。標準出力に JSON の 1 行(形、出典の件数、規則の件数)
-- 終了コード: 0 は書いた。2 は呼び出しの誤りか、DESIGN.md を読めないか、書けない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'プロジェクト'), '') AS project,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp;
CREATE TABLE 本文(t TEXT, sha TEXT, file TEXT);
INSERT INTO 本文 SELECT 全文(f), ハッシュ(f), f FROM (SELECT rtrim(project, '/') || '/DESIGN.md' AS f FROM 引数 WHERE project <> '');
-- 行。改行が CRLF でも LF でも同じ行に分ける。front の行は、先頭の BOM を除いて数える。
CREATE TABLE 行(i INTEGER PRIMARY KEY, l TEXT, b TEXT);
INSERT INTO 行 SELECT j.key, j.value, CASE WHEN j.key = 0 AND substr(j.value, 1, 1) = char(65279) THEN substr(j.value, 2) ELSE j.value END
  FROM 本文, json_each(分ける(t, '\r?\n')) j WHERE t IS NOT NULL;
-- front matter の中の行。1 行目が --- で、閉じる --- があるときだけ。
CREATE TABLE front(i INTEGER PRIMARY KEY, l TEXT);
INSERT INTO front SELECT i, b FROM 行
  WHERE i > 0 AND (SELECT 刈る(b) FROM 行 WHERE i = 0) = '---' AND i < (SELECT min(i) FROM 行 WHERE i > 0 AND 刈る(b) = '---');
CREATE VIEW front有 AS SELECT (SELECT 刈る(b) FROM 行 WHERE i = 0) = '---' AND EXISTS(SELECT 1 FROM 行 WHERE i > 0 AND 刈る(b) = '---') AS ある FROM 本文;
-- 前の版の形の見分け。全文の中の行の頭と終わりは、改行の字の前後とする。
CREATE VIEW 古い節 AS SELECT
  regexp('(?<![^\n\r\u2028\u2029])##\s+(?:色|文字組み|余白とレイアウト|動き|部品|アクセシビリティ)\s*(?![^\n\r\u2028\u2029])', t)
  OR regexp('(?<![^\n\r\u2028\u2029])###\s+(?:色|文字組み|余白とレイアウト|動き|部品|アクセシビリティ)-\d{2,}: ', t) AS v FROM 本文;
CREATE VIEW 古いfront AS SELECT
  EXISTS(SELECT 1 FROM front WHERE regexp('^(?:sources|radii):', l) OR regexp('^spacing:\s*\[', l))
  OR EXISTS(SELECT 1 FROM front a JOIN front b ON b.i = a.i + 1 WHERE regexp('^spacing:\s*$', a.l) AND regexp('^\s*-\s', b.l))
  OR (EXISTS(SELECT 1 FROM front WHERE regexp('^typography:', l)) AND EXISTS(SELECT 1 FROM front WHERE regexp('^\s+(?:font-family:\s*\S|sizes:)', l))) AS v;
CREATE TABLE 形(v TEXT);
INSERT INTO 形 SELECT CASE
  WHEN (SELECT file IS NULL OR NOT 在るか(file) FROM 本文) IS NOT 0 THEN 'なし'
  WHEN (SELECT ある FROM front有) THEN CASE
    WHEN (SELECT v FROM 古いfront) OR (SELECT v FROM 古い節) THEN '前の版の形'
    WHEN EXISTS(SELECT 1 FROM front WHERE regexp('^[^\s#-][^:]*:', l)) THEN 'front matter のトークンの形'
    ELSE '文章の形' END
  WHEN (SELECT v FROM 古い節) THEN '前の版の形'
  ELSE '文章の形' END;
-- name と description。front matter の行の頭の欄の名前で取り出し、値を囲む同じ引用符の組を除く。空は null。
CREATE VIEW 欄(k, v) AS
  SELECT k.column1, 刈る(substr((SELECT l FROM front WHERE regexp('^' || k.column1 || ':\s*(.*)$', l) ORDER BY i LIMIT 1), length(k.column1) + 2))
  FROM (VALUES ('name'), ('description')) k;
CREATE VIEW 欄の値(k, v) AS SELECT k, nullif(CASE WHEN regexp('^(["''])(.*)\1$', v) THEN substr(v, 2, length(v) - 2) ELSE v END, '') FROM 欄;
-- 出典 1: 前の版の形の front matter の sources。字下げのない行で終わる。
CREATE TABLE 出典の行(i INTEGER PRIMARY KEY, l TEXT);
INSERT INTO 出典の行 SELECT f.i, f.l FROM front f, (SELECT min(i) AS at FROM front WHERE regexp('^sources:', l)) s
  WHERE (SELECT v FROM 形) = '前の版の形' AND (SELECT ある FROM front有) AND f.i > s.at
    AND NOT EXISTS(SELECT 1 FROM front x WHERE x.i > s.at AND x.i <= f.i AND regexp('^\S', x.l));
CREATE TABLE 出典の欄(i INTEGER, k TEXT, v TEXT, 始め INTEGER);
INSERT INTO 出典の欄 SELECT i, k, CASE WHEN regexp('^(["''])(.*)\1$', v) THEN substr(v, 2, length(v) - 2) ELSE v END,
    k = 'id' AND regexp('^\s*-\s', l)
  FROM (SELECT i, l, json_extract(全部の語('^\s*(?:-\s+)?(id|title|location|version):', l), '$[0]') AS k,
    刈る(json_extract(全部の語('^\s*(?:-\s+)?(?:id|title|location|version):\s*(.*)$', l), '$[0]')) AS v FROM 出典の行)
  WHERE k IS NOT NULL AND v IS NOT NULL;
CREATE VIEW 出典の組 AS SELECT i, k, v, sum(始め) OVER (ORDER BY i) AS g FROM 出典の欄;
CREATE TABLE 出典(順 INTEGER, id TEXT, title TEXT, location TEXT, version TEXT);
INSERT INTO 出典 SELECT g,
    ifnull((SELECT v FROM 出典の組 x WHERE x.g = o.g AND k = 'id' ORDER BY i DESC LIMIT 1), ''),
    ifnull((SELECT v FROM 出典の組 x WHERE x.g = o.g AND k = 'title' ORDER BY i DESC LIMIT 1), ''),
    ifnull((SELECT v FROM 出典の組 x WHERE x.g = o.g AND k = 'location' ORDER BY i DESC LIMIT 1), ''),
    ifnull((SELECT v FROM 出典の組 x WHERE x.g = o.g AND k = 'version' ORDER BY i DESC LIMIT 1), '')
  FROM (SELECT DISTINCT g FROM 出典の組 WHERE g > 0) o;
-- 出典 2: 本文の章 Sources の行。次の章の見出しで終わる。
INSERT INTO 出典 SELECT 1000000 + n.i,
    json_extract(全部の語('^- (S\d+): (?:.*)\(場所: (?:.*)、version: (?:.*)\)\s*$', n.l), '$[0]'),
    json_extract(全部の語('^- S\d+: (.*)\(場所: (?:.*)、version: (?:.*)\)\s*$', n.l), '$[0]'),
    json_extract(全部の語('^- S\d+: (?:.*)\(場所: (.*)、version: (?:.*)\)\s*$', n.l), '$[0]'),
    json_extract(全部の語('^- S\d+: (?:.*)\(場所: (?:.*)、version: (.*)\)\s*$', n.l), '$[0]')
  FROM 行 n, (SELECT min(i) AS at FROM 行 WHERE regexp('^##\s+Sources\s*$', l)) s
  WHERE n.i > s.at AND regexp('^- S\d+: (?:.*)\(場所: (?:.*)、version: (?:.*)\)\s*$', n.l)
    AND NOT EXISTS(SELECT 1 FROM 行 x WHERE x.i > s.at AND x.i <= n.i AND regexp('^##\s', x.l));
DELETE FROM 出典 WHERE NOT regexp('^S\d+$', id);
CREATE TABLE 頭(順 INTEGER, p TEXT);
INSERT INTO 頭 VALUES (1, 'Colors'), (2, 'Typography'), (3, 'Layout'), (4, 'Elevation'), (5, 'Shapes'), (6, 'Motion'), (7, 'Components'), (8, 'Accessibility');
-- 規則の見出し「### Colors-01: 文」。前の版の形の頭の語は、今の形に直す。
CREATE TABLE 見出し(i INTEGER PRIMARY KEY, h TEXT, number INTEGER, text TEXT);
INSERT INTO 見出し SELECT i,
    json_extract(全部の語('^###\s+(\S+?)-(?:\d{2,}): (?:.*?)\s*$', l), '$[0]'),
    CAST(json_extract(全部の語('^###\s+(?:\S+?)-(\d{2,}): (?:.*?)\s*$', l), '$[0]') AS INTEGER),
    json_extract(全部の語('^###\s+(?:\S+?)-(?:\d{2,}): (.*?)\s*$', l), '$[0]')
  FROM 行 WHERE regexp('^###\s+(\S+?)-(\d{2,}): (.*?)\s*$', l);
UPDATE 見出し SET h = CASE h WHEN '色' THEN 'Colors' WHEN '文字組み' THEN 'Typography' WHEN '余白とレイアウト' THEN 'Layout' WHEN '動き' THEN 'Motion' WHEN '部品' THEN 'Components' WHEN 'アクセシビリティ' THEN 'Accessibility' ELSE h END
  WHERE (SELECT v FROM 形) = '前の版の形';
DELETE FROM 見出し WHERE h NOT IN (SELECT p FROM 頭);
-- 出典の行は、次の見出しより前の最初の 1 行。
CREATE TABLE 規則(i INTEGER PRIMARY KEY, prefix TEXT, number INTEGER, text TEXT, source TEXT, quote TEXT);
INSERT INTO 規則 SELECT m.i, m.h, m.number, m.text,
    ifnull(json_extract(全部の語('^- 出典: (S\d+) (?:[^「]*? )?「(?:.*)」\s*$', ifnull(s.l, '')), '$[0]'), ''),
    ifnull(json_extract(全部の語('^- 出典: S\d+ (?:[^「]*? )?「(.*)」\s*$', ifnull(s.l, '')), '$[0]'), '')
  FROM 見出し m LEFT JOIN 行 s ON s.i = (SELECT min(n.i) FROM 行 n WHERE n.i > m.i AND regexp('^- 出典: (S\d+) (?:[^「]*? )?「(.*)」\s*$', n.l)
    AND n.i < ifnull((SELECT min(x.i) FROM 行 x WHERE x.i > m.i AND regexp('^#{1,6}\s', x.l)), 9223372036854775807));
CREATE VIEW 結果 AS SELECT json_object(
  '形', (SELECT v FROM 形),
  'name', (SELECT v FROM 欄の値 WHERE k = 'name'),
  'description', (SELECT v FROM 欄の値 WHERE k = 'description'),
  'sha256', CASE (SELECT v FROM 形) WHEN 'なし' THEN 'なし' ELSE (SELECT sha FROM 本文) END,
  '出典', json((SELECT json_group_array(json_object('id', id, 'title', title, 'location', location, 'version', version) ORDER BY 順) FROM 出典)),
  '規則', json((SELECT json_group_array(json_object('prefix', prefix, 'number', number, 'text', text, 'source', source, 'quote', quote,
      'removed', json(CASE text WHEN '(消した規則)' THEN 'true' ELSE 'false' END),
      'decision', CASE WHEN prefix = 'Components' THEN ifnull(json_extract(全部の語('^(D\d+): ', quote), '$[0]'), '') ELSE '' END) ORDER BY i) FROM 規則)),
  '最大', json((SELECT json_group_object(p, ifnull((SELECT max(0, max(number)) FROM 規則 WHERE prefix = p), 0) ORDER BY 順) FROM 頭))
) AS j;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/read-existing-design.sql の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/read-existing-design.sql" プロジェクト:="<プロジェクトのフォルダ>" 一時:="<一時フォルダのパス>" の形で、もう一度実行する。', 2 FROM 引数
  WHERE project = '' OR tmp = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT file, file || ' を読めない。', 'そのファイルの権限を確かめてから、もう一度依頼する。', 2 FROM 本文 WHERE 在るか(file) AND t IS NULL
  UNION ALL SELECT tmp, tmp || '/既にある DESIGN.md.json を書けない(フォルダがない)。', '一時フォルダに書けるかを確かめてから、もう一度実行する。', 2 FROM 引数 WHERE tmp <> '' AND NOT フォルダか(tmp);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', rtrim(tmp, '/') || '/既にある DESIGN.md.json', 'json', json(j), '形', '../references/既にあるDESIGN.md.schema.json')) FROM 引数, 結果
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} を書けない(形のファイルと合わない: {最初})。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_array(json_object('形', json_extract(j, '$.形'), '出典', json_array_length(j, '$.出典'), '規則', json_array_length(j, '$.規則')) || '') FROM 結果;
