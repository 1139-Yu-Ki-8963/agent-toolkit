-- シナリオの JSON(シナリオ-<工程>.json)が、シナリオの決まり(すべてのシナリオが実在する出典を持つ、仮に決めた点がシナリオから指される、網羅の × の行が足りない箇所と指摘を持つ、出典が確定した置き場の中にある)に合うかを確かめる。工程が総合のときは、条件の表の形と、表の全部の行がシナリオの出典にあることも確かめる。
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/シナリオの決まり.sql" 対象=<シナリオの JSON> [根:=<業務の資料の相対パスを解くフォルダ>]
-- 終了: 0 は問題なし。1 は外れがあるか、JSON を読めない。2 は引数の誤り
-- 業務とドメインの取り方は、references/シナリオの割り出しの決まり.md の章「業務とドメインの取り方」と同じ。書き手(write-scenarios-json.js)と流れの表の検査(count-flows.mjs)は、出す物の 欄 と 条件の行 を読む
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '対象のパス') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '対象の誤り') AS 誤り,
  coalesce((SELECT 中身 FROM ファイル WHERE 名前 = '対象'), '{}') AS j, coalesce((SELECT 値 FROM 値 WHERE 名前 = '根'), '.') AS 根;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '理由: 引数が、node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/シナリオの決まり.sql" 対象=<シナリオの JSON のパス> [根:=<フォルダ>] の形でない' || char(10) || 'ユーザーが次にすること: 引数をこの形にそろえて、もう一度実行する', NULL, 2
    FROM 引 WHERE (道 IS NULL AND NOT EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '対象')) OR 根 = '' OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 道, '理由: ' || 道 || ' を JSON として読めない(' || CASE WHEN 誤り GLOB 'E[A-Z]*:*' THEN substr(誤り, 1, instr(誤り, ':') - 1) ELSE 誤り END || ')' || char(10) || 'ユーザーが次にすること: JSON のパスと中身の書き方を確かめてから、もう一度実行する', NULL, 1 FROM 引 WHERE 誤り IS NOT NULL;

CREATE VIEW 配(k, i, v) AS
  SELECT n.k, CAST(e.key AS INTEGER), CASE WHEN e.type IN ('object', 'array') THEN e.value ELSE json_quote(e.value) END
  FROM 引, (SELECT 'シナリオ' AS k UNION ALL SELECT '業務の資料' UNION ALL SELECT '業務の指定' UNION ALL SELECT '確定した置き場' UNION ALL SELECT '節.仮に決めた点' UNION ALL SELECT '節.足りない箇所' UNION ALL SELECT '節.網羅') n,
    json_each(CASE WHEN json_type(引.j, '$.' || n.k) = 'array' THEN 引.j -> ('$.' || n.k) ELSE '[]' END) e;
CREATE TABLE 場(i INTEGER, sc TEXT);
INSERT INTO 場 SELECT i, v FROM 配 WHERE k = 'シナリオ';
CREATE TABLE 全 AS SELECT i, v ->> '$' AS f FROM 配 WHERE k = '業務の資料';
CREATE TABLE 指 AS SELECT i, v ->> '$' AS d FROM 配 WHERE k = '業務の指定';
CREATE TABLE 置 AS SELECT i, v ->> '$.情報' AS 情報, v ->> '$.ファイル' AS f, v ->> '$.行の範囲' AS 範 FROM 配 WHERE k = '確定した置き場';
-- シナリオの出典(順 0)と、流れの段の出典(順 1)
CREATE TABLE 出 AS
  SELECT s.i, 0 AS 順, CAST(e.key AS INTEGER) AS j, e.value AS src FROM 場 s, json_each(CASE WHEN json_type(s.sc, '$.出典') = 'array' THEN s.sc -> '$.出典' ELSE '[]' END) e
  UNION ALL SELECT s.i, 1, CAST(e.key AS INTEGER), e.value -> '$.出典' FROM 場 s, json_each(CASE WHEN json_type(s.sc, '$.流れ') = 'array' THEN s.sc -> '$.流れ' ELSE '[]' END) e
    WHERE json_type(CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END, '$.出典') = 'object';
CREATE TABLE 有出 AS SELECT DISTINCT i FROM 出 WHERE 順 = 0;
-- 欄を取る出典は、流れの最初の段の出典(ないときはシナリオの出典の最初)
CREATE TABLE 元 AS SELECT i, src ->> '$.ファイル' AS f, src ->> '$.行の範囲' AS 範 FROM (SELECT s.i, coalesce((SELECT src FROM 出 WHERE 出.i = s.i AND 順 = 1 AND j = 0), (SELECT src FROM 出 WHERE 出.i = s.i AND 順 = 0 AND j = 0)) AS src FROM 場 s) WHERE src IS NOT NULL;

-- 読む資料。道 は、根から解いた道
CREATE TABLE 資 AS SELECT f, CASE WHEN f GLOB '/*' THEN 道(f, '.') ELSE 道(根, f) END AS p FROM 引, (SELECT src ->> '$.ファイル' AS f FROM 出 UNION SELECT f FROM 全 UNION SELECT f FROM 置 UNION SELECT f FROM 元) WHERE f IS NOT NULL;
CREATE INDEX 資の名 ON 資(f);
CREATE TABLE 文 AS SELECT p, 全文(p) AS t FROM (SELECT DISTINCT p FROM 資);
CREATE TABLE 行 AS SELECT p, CAST(e.key AS INTEGER) + 1 AS n, e.value AS l FROM 文, json_each(分ける(t, '\r?\n')) e WHERE t IS NOT NULL;
CREATE UNIQUE INDEX 行の番号 ON 行(p, n);
-- コードブロックの中の「#」は見出しに数えない
CREATE TABLE 見出し AS WITH RECURSIVE r(p, n, 柵, 中) AS (
  SELECT p, 0, '', 0 FROM 文 WHERE t IS NOT NULL
  UNION ALL SELECT r.p, 行.n, CASE WHEN 全部の語('^(`{3,}|~{3,})', 行.l) ->> 0 IS NULL THEN r.柵 WHEN r.柵 = substr(行.l, 1, 1) THEN '' WHEN r.柵 = '' THEN substr(行.l, 1, 1) ELSE r.柵 END,
    r.柵 <> '' OR 全部の語('^(`{3,}|~{3,})', 行.l) ->> 0 IS NOT NULL FROM r JOIN 行 ON 行.p = r.p AND 行.n = r.n + 1)
  SELECT r.p, r.n, length(全部の語('^(#{1,6})\s', 行.l) ->> 0) AS 深, 全部の語('^#{1,6}\s+(.*?)\s*$', 行.l) ->> 0 AS 名
  FROM r JOIN 行 ON 行.p = r.p AND 行.n = r.n WHERE NOT r.中 AND regexp('^#{1,6}\s+', 行.l);
CREATE INDEX 見出しの場所 ON 見出し(p, n);
CREATE VIEW 名(p, n, 深, 名) AS SELECT p, n, 深, 刈る(CASE WHEN regexp('^\d+(?:\.\d+)*[.\s　]+', 名) THEN substr(名, length(全部の語('^\d+(?:\.\d+)*[.\s　]+', 名) ->> 0) + 1) ELSE 名 END) FROM 見出し;
CREATE VIEW 尾なし(p, n, 深, 名) AS SELECT p, n, 深, coalesce(nullif(CASE WHEN regexp('(?:の業務フロー|の業務の流れ|の業務|の状態の移り変わり|の状態遷移|のフロー|の流れ|のユースケース|のシーケンス)$', 名)
  THEN substr(名, 1, length(名) - length(全部の語('(?:の業務フロー|の業務の流れ|の業務|の状態の移り変わり|の状態遷移|のフロー|の流れ|のユースケース|のシーケンス)$', 名) ->> 0)) ELSE 名 END, ''), 名) FROM 名;
CREATE VIEW 最初の名(p, 名) AS SELECT p, 名 FROM 尾なし x WHERE n = (SELECT min(n) FROM 見出し h WHERE h.p = x.p);

-- ファイルの道の部分(空と . は除く)と、業務の資料の共通のフォルダの深さ、資料の種類
CREATE TABLE 部 AS SELECT f, row_number() OVER (PARTITION BY f ORDER BY CAST(e.key AS INTEGER)) - 1 AS k, e.value AS s FROM 資 d, json_each(分ける(d.f, '/')) e WHERE e.value NOT IN ('', '.');
CREATE INDEX 部の番号 ON 部(f, k);
CREATE VIEW 数(f, 数) AS SELECT f, max(k) + 1 FROM 部 GROUP BY f;
CREATE TABLE 共 AS WITH RECURSIVE c(k) AS (SELECT 0 UNION ALL SELECT k + 1 FROM c WHERE EXISTS (SELECT 1 FROM 全)
    AND NOT EXISTS (SELECT 1 FROM 全 a WHERE NOT EXISTS (SELECT 1 FROM 部 x, 部 y, 数 WHERE x.f = a.f AND x.k = c.k AND 数.f = a.f AND x.k < 数.数 - 1 AND y.f = (SELECT f FROM 全 ORDER BY i LIMIT 1) AND y.k = c.k AND y.s = x.s))) SELECT max(k) AS n FROM c;
CREATE TABLE 種 AS SELECT f, CASE WHEN regexp('[Ss][Ee][Qq][Uu][Ee][Nn][Cc][Ee]|シーケンス', rel) THEN 'sequence' WHEN regexp('[Ff][Ll][Oo][Ww]|業務フロー|業務の流れ', rel) THEN 'flow' WHEN regexp('設計|[Dd][Ee][Ss][Ii][Gg][Nn]', rel) THEN 'design' ELSE 'other' END AS 種
  FROM (SELECT d.f, coalesce((SELECT group_concat(s, '/' ORDER BY k) FROM 部 x, 共 WHERE x.f = d.f AND x.k >= n), '') AS rel FROM 資 d);

-- 出典の見出しから上の見出し(近い順)
CREATE TABLE 鎖 AS SELECT m.i, h.p, h.n, h.深, h.名 FROM 元 m JOIN 資 d ON d.f = m.f
  JOIN (SELECT i, coalesce(nullif(CAST(範 AS INTEGER), 0), 1) AS 始 FROM 元) s ON s.i = m.i JOIN 名 h ON h.p = d.p AND h.n <= s.始
  WHERE h.n = (SELECT max(n) FROM 見出し x WHERE x.p = d.p AND x.n <= s.始) OR h.深 < (SELECT min(深) FROM 見出し x WHERE x.p = d.p AND x.n > h.n AND x.n <= s.始);
CREATE TABLE 生 AS SELECT 鎖.i, 見出し.名 AS 生名 FROM 鎖 JOIN 見出し ON 見出し.p = 鎖.p AND 見出し.n = 鎖.n;
CREATE TABLE 欄 AS SELECT m.i, m.f, CASE WHEN (SELECT count(*) FROM 指) = 1 THEN (SELECT d FROM 指) ELSE coalesce(
    (SELECT d FROM 指 WHERE instr(m.f, d) OR EXISTS (SELECT 1 FROM 生 WHERE 生.i = m.i AND instr(生名, d)) ORDER BY 指.i LIMIT 1),
    CASE (SELECT 種 FROM 種 WHERE 種.f = m.f)
      WHEN 'flow' THEN (SELECT 名 FROM 最初の名 JOIN 資 USING (p) WHERE 資.f = m.f)
      WHEN 'sequence' THEN CASE WHEN (SELECT count(*) FROM 全 a JOIN 種 t ON t.f = a.f WHERE a.f <> m.f AND 名前(a.f) = 名前(m.f) AND t.種 = 'flow') = 1
        THEN (SELECT x.名 FROM 全 a JOIN 種 t ON t.f = a.f JOIN 資 d ON d.f = a.f JOIN 最初の名 x ON x.p = d.p WHERE a.f <> m.f AND 名前(a.f) = 名前(m.f) AND t.種 = 'flow' LIMIT 1) END
      WHEN 'other' THEN coalesce((SELECT 全部の語('^(.+?)の?(?:業務フロー|業務の流れ|業務)$', 名) ->> 0 FROM 鎖 WHERE 鎖.i = m.i AND regexp('^(.+?)の?(?:業務フロー|業務の流れ|業務)$', 名) ORDER BY n DESC LIMIT 1),
        (SELECT t.名 FROM 尾なし t JOIN 資 d ON d.p = t.p WHERE d.f = m.f ORDER BY t.深 <> 1, t.n LIMIT 1))
    END) END AS 業務,
  coalesce((SELECT 全部の語('^(.+?)の?ドメイン$', 名) ->> 0 FROM 鎖 WHERE 鎖.i = m.i AND regexp('^(.+?)の?ドメイン$', 名) ORDER BY n DESC LIMIT 1),
    (SELECT s FROM 部 x, 数, 共 WHERE x.f = m.f AND 数.f = m.f AND x.k >= 共.n AND x.k < 数.数 - 1 AND NOT regexp('^[0-9０-９]', s) ORDER BY k LIMIT 1), '') AS ドメイン, 1 AS 取れた
  FROM 元 m;
UPDATE 欄 SET 業務 = coalesce(全部の語('^([\s\S]+)\.[^.]+$', 名前(f)) ->> 0, 名前(f)), 取れた = 0 WHERE 業務 IS NULL;

CREATE TABLE 外れ(g INTEGER, a INTEGER, b INTEGER, c INTEGER, m TEXT);
CREATE VIEW 札(i, 札) AS SELECT i, 'シナリオ[' || i || '](' || coalesce(sc ->> '$.ID', 'undefined') || ')' FROM 場;
INSERT INTO 外れ SELECT 0, 0, 0, 0, 'シナリオ: 1 件もない' WHERE NOT EXISTS (SELECT 1 FROM 場);
INSERT INTO 外れ SELECT 1, s.i, 0, 0, 札 || '.名前: 名前が重複している: ' || coalesce(sc ->> '$.名前', 'undefined') FROM 場 s JOIN 札 USING (i) WHERE EXISTS (SELECT 1 FROM 場 o WHERE o.i < s.i AND (o.sc -> '$.名前') IS (s.sc -> '$.名前'));
INSERT INTO 外れ SELECT 1, i, 1, 0, 札 || '.出典: 出典がない' FROM 札 WHERE i NOT IN (SELECT i FROM 有出);
CREATE VIEW 出典(i, 順, j, sp, f, 見, 範, p, t, a, b, 形) AS SELECT 出.i, 順, j, 札 || CASE 順 WHEN 0 THEN '.出典[' || j || ']' ELSE '.流れ[' || j || '].出典' END, src ->> '$.ファイル', src ->> '$.見出し', src ->> '$.行の範囲', 資.p, 文.t,
    CAST(src ->> '$.行の範囲' AS INTEGER), CASE WHEN regexp('^\d+(-\d+)?$', src ->> '$.行の範囲') THEN CAST(CASE WHEN instr(src ->> '$.行の範囲', '-') THEN substr(src ->> '$.行の範囲', instr(src ->> '$.行の範囲', '-') + 1) ELSE src ->> '$.行の範囲' END AS INTEGER) END, regexp('^(\d+)(?:-(\d+))?$', src ->> '$.行の範囲')
  FROM 出 JOIN 札 USING (i) LEFT JOIN 資 ON 資.f = src ->> '$.ファイル' LEFT JOIN 文 ON 文.p = 資.p WHERE 出.i IN (SELECT i FROM 有出);
INSERT INTO 外れ SELECT 1, i, 2 + 順, j * 3, sp || '.ファイル: 業務の資料を読めない: ' || coalesce(f, 'undefined') FROM 出典 WHERE t IS NULL;
INSERT INTO 外れ SELECT 1, i, 2 + 順, j * 3 + 1, sp || '.見出し: ' || f || ' に、この名前の見出しがない: ' || coalesce(見, 'undefined') FROM 出典 x WHERE t IS NOT NULL AND 見 IS NOT '(見出しの前)'
  AND NOT EXISTS (SELECT 1 FROM 行 WHERE 行.p = x.p AND (全部の語('^#{1,6}\s+(.*?)\s*$', l) ->> 0) IS x.見);
INSERT INTO 外れ SELECT 1, i, 2 + 順, j * 3 + 2, sp || '.行の範囲: ' || CASE WHEN NOT 形 THEN '形が <開始行>-<終了行> か <行> でない: ' ELSE 'ファイルの行(1〜' || 行数 || ')の外か、終了行が開始行より小さい: ' END || coalesce(範, 'undefined')
  FROM (SELECT *, CASE WHEN t = '' THEN 0 ELSE length(t) - length(replace(t, char(10), '')) + (substr(t, -1) <> char(10)) END AS 行数 FROM 出典) WHERE t IS NOT NULL AND (NOT 形 OR a < 1 OR b < a OR b > 行数);
INSERT INTO 外れ SELECT 1, i, 9, 0, 札 || '.業務: 出典から取った業務の名前(' || 欄.業務 || ')と違う: ' || coalesce(sc -> '$.業務', 'undefined') FROM 欄 JOIN 場 USING (i) JOIN 札 USING (i) WHERE i IN (SELECT i FROM 有出) AND (sc ->> '$.業務') IS NOT 欄.業務;
INSERT INTO 外れ SELECT 1, i, 9, 1, 札 || '.ドメイン: 出典から取ったドメインの名前(' || json_quote(欄.ドメイン) || ')と違う: ' || coalesce(sc -> '$.ドメイン', 'undefined') FROM 欄 JOIN 場 USING (i) JOIN 札 USING (i) WHERE i IN (SELECT i FROM 有出) AND (sc ->> '$.ドメイン') IS NOT 欄.ドメイン;

-- 行の範囲の始まりと終わり
CREATE VIEW 置域(p, a, b) AS SELECT 資.p, CAST(範 AS INTEGER), CAST(CASE WHEN instr(範, '-') THEN substr(範, instr(範, '-') + 1) ELSE 範 END AS INTEGER) FROM 置 JOIN 資 USING (f);
INSERT INTO 外れ SELECT 2, x.i, 順, j, 'シナリオ(' || coalesce(sc ->> '$.ID', 'undefined') || ').' || CASE 順 WHEN 0 THEN '出典[' || j || ']' ELSE '流れ[' || j || '].出典' END || ': 確定した置き場の外の行を指す: ' || f || ' ' || 範
  FROM (SELECT i, 順, j, sp, f, 範, p, a, b FROM 出典 UNION ALL SELECT 出.i, 順, j, '', src ->> '$.ファイル', src ->> '$.行の範囲', 資.p, CAST(src ->> '$.行の範囲' AS INTEGER), CAST(CASE WHEN instr(src ->> '$.行の範囲', '-') THEN substr(src ->> '$.行の範囲', instr(src ->> '$.行の範囲', '-') + 1) ELSE src ->> '$.行の範囲' END AS INTEGER)
    FROM 出 LEFT JOIN 資 ON 資.f = src ->> '$.ファイル' WHERE 出.i NOT IN (SELECT i FROM 有出)) x JOIN 場 USING (i)
  WHERE EXISTS (SELECT 1 FROM 置) AND NOT EXISTS (SELECT 1 FROM 置域 o WHERE o.p = x.p AND o.a <= x.a AND x.b <= o.b);

-- 条件の表。列は、この 4 つをこの順に持つ
CREATE VIEW 欄の字(p, n, l, c) AS SELECT p, n, l, (SELECT json_group_array(刈る(e.value)) FROM json_each(分ける(substr(u, 1 + (substr(u, 1, 1) = '|'), length(u) - (substr(u, 1, 1) = '|') - (substr(u, -1) = '|' AND substr(u, -2, 1) <> '\' AND length(u) > 1)), '(?<!\\)\|')) e) FROM (SELECT p, n, l, 刈る(l) AS u FROM 行);
CREATE TABLE 表 AS SELECT o.i AS 置, o.f, x.p, x.n, x.c, (SELECT group_concat(value, '|') FROM json_each(x.c)) = '条件|取る値|その値で変わる業務の結果|根拠' AS 正
  FROM 置 o JOIN 資 d ON d.f = o.f JOIN 欄の字 x ON x.p = d.p AND x.n >= CAST(o.範 AS INTEGER) AND x.n <= CAST(CASE WHEN instr(o.範, '-') THEN substr(o.範, instr(o.範, '-') + 1) ELSE o.範 END AS INTEGER)
  JOIN 行 s ON s.p = x.p AND s.n = x.n + 1
  WHERE o.情報 = '業務の結果を変える条件' AND instr(x.l, '|') AND instr(s.l, '-') AND regexp('^[\s|:-]+$', s.l)
    AND ((SELECT count(*) FROM json_each(x.c) WHERE value IN ('条件', '取る値', 'その値で変わる業務の結果', '根拠')) >= 2
      OR (EXISTS (SELECT 1 FROM json_each(x.c) WHERE value GLOB '条件*') AND EXISTS (SELECT 1 FROM json_each(x.c) WHERE instr(value, '値'))));
INSERT INTO 外れ SELECT 3, i, 0, 0, '確定した置き場: ファイルを読めない: ' || o.f FROM 置 o JOIN 資 d ON d.f = o.f JOIN 文 ON 文.p = d.p WHERE 情報 = '業務の結果を変える条件' AND t IS NULL;
INSERT INTO 外れ SELECT 3, 置, n, 0, f || ' の ' || n || ' 行の条件の表: 列が「条件」「取る値」「その値で変わる業務の結果」「根拠」の 4 つでない: ' || (SELECT group_concat(value, '、') FROM json_each(c)) FROM 表 WHERE NOT 正;
CREATE TABLE 表行 AS WITH RECURSIVE r(置, f, p, 表, n) AS (
  SELECT 置, f, t.p, t.n, t.n + 2 FROM 表 t JOIN 行 ON 行.p = t.p AND 行.n = t.n + 2 WHERE 正 AND instr(行.l, '|')
  UNION ALL SELECT 置, f, r.p, 表, r.n + 1 FROM r JOIN 行 ON 行.p = r.p AND 行.n = r.n + 1 WHERE instr(行.l, '|'))
  SELECT r.*, json_array_length(c) AS 列, c ->> 0 AS 条件, c ->> 1 AS 値 FROM r JOIN 欄の字 x ON x.p = r.p AND x.n = r.n;
INSERT INTO 外れ SELECT 3, 置, 表, n, f || ' の ' || n || ' 行: ' || CASE WHEN 列 <> 4 THEN '条件の表の行の列の数が ' || 列 || ' である(4 にする)' WHEN 条件 = '' OR 値 = '' THEN '条件の表の行の「条件」か「取る値」が空である' ELSE '条件の表の 1 行に、値が 2 つ以上ある: ' || 値 || '(値 1 つにつき 1 行にする)' END
  FROM 表行 WHERE 列 <> 4 OR 条件 = '' OR 値 = '' OR regexp('[、,，\/／]|または|もしくは', (SELECT group_concat(e.value, '' ORDER BY e.key) FROM json_each(分ける((SELECT group_concat(g.value, '' ORDER BY g.key) FROM json_each(分ける(値, '(?<=[0-9０-９])[,，](?=[0-9０-９]{3}(?![0-9０-９]))')) g),
    '(?<![0-9０-９])(?:[0-9０-９]{4}[\/／][0-9０-９]{1,2}(?:[\/／][0-9０-９]{1,2})?|[0-9０-９]{1,2}[\/／][0-9０-９]{1,2})(?![0-9０-９])')) e));
INSERT INTO 外れ SELECT 3, 置, 表, 1000000 + min(n), f || ' の ' || 表 || ' 行の条件の表: 条件「' || 条件 || '」の行が 1 行しかない(1 つの条件に 2 行以上を書く)' FROM 表行 WHERE 列 = 4 GROUP BY 置, 表, 条件 HAVING count(*) < 2;
CREATE TABLE 条行 AS SELECT min(置 * 10000000 + 表 * 1 + n) AS o, f, p, n, 条件, 値 FROM 表行 WHERE 列 = 4 GROUP BY p, n;
CREATE VIEW 持(o, i) AS SELECT r.o, s.i FROM 条行 r JOIN (SELECT 出.i, 資.p, CAST(src ->> '$.行の範囲' AS INTEGER) AS a, CAST(CASE WHEN instr(src ->> '$.行の範囲', '-') THEN substr(src ->> '$.行の範囲', instr(src ->> '$.行の範囲', '-') + 1) ELSE src ->> '$.行の範囲' END AS INTEGER) AS b FROM 出 JOIN 資 ON 資.f = src ->> '$.ファイル' WHERE 順 = 0) s
  ON s.p = r.p AND r.n BETWEEN s.a AND s.b WHERE (SELECT count(*) FROM 条行 x WHERE x.p = r.p AND x.条件 = r.条件 AND x.n BETWEEN s.a AND s.b) = 1;
INSERT INTO 外れ SELECT 4, o, 0, 0, f || ' の ' || n || ' 行: 条件の表の行(条件「' || 条件 || '」の値「' || 値 || '」)を出典に持つシナリオが無い' FROM 条行 WHERE o NOT IN (SELECT o FROM 持);
-- 条件の表は、工程が総合で、確定した置き場があるときだけ確かめる
DELETE FROM 外れ WHERE g IN (3, 4) AND NOT (SELECT coalesce((j ->> '$.工程') = '総合', 0) FROM 引);

INSERT INTO 外れ SELECT 5, i, 0, 0, '節.仮に決めた点(仮-' || coalesce(v ->> '$.番号', 'undefined') || '): どのシナリオからも指されていない' FROM 配 WHERE k = '節.仮に決めた点'
  AND NOT EXISTS (SELECT 1 FROM 場 s JOIN 有出 USING (i), json_each(coalesce(s.sc -> '$.仮の番号', '[]')) e WHERE e.value IS (配.v ->> '$.番号'));
CREATE TABLE 足 AS SELECT v ->> '$.名前' AS 名前, v ->> '$.指摘' AS 指摘 FROM 配 WHERE k = '節.足りない箇所' ORDER BY i DESC;
INSERT INTO 外れ SELECT 6, min(i), 0, 0, '節.足りない箇所(業務の名前: ' || f || '): 見出しがなく業務の名前を取れないファイルなのに、足りない箇所の行がない' FROM 欄 WHERE NOT 取れた AND i IN (SELECT i FROM 有出) AND NOT EXISTS (SELECT 1 FROM 足 WHERE 名前 = '業務の名前: ' || f) GROUP BY f;
INSERT INTO 外れ SELECT 7, i, 0, 0, '節.網羅(' || (v ->> '$.確かめるべきもの') || '): ' || CASE WHEN NOT EXISTS (SELECT 1 FROM 足 WHERE 名前 = (v ->> '$.種類') || ': ' || (v ->> '$.確かめるべきもの')) THEN '× の行に当たる足りない箇所の行がない(名前は「<種類>: <確かめるべきもの>」)'
    ELSE '確かめていない理由が、足りない箇所の指摘(' || (SELECT 指摘 FROM 足 WHERE 名前 = (v ->> '$.種類') || ': ' || (v ->> '$.確かめるべきもの') LIMIT 1) || ')を持たない' END
  FROM 配 WHERE k = '節.網羅' AND (v ->> '$.網羅') IS '×' AND NOT EXISTS (SELECT 1 FROM 足 WHERE 名前 = (v ->> '$.種類') || ': ' || (v ->> '$.確かめるべきもの') AND instr(coalesce(v ->> '$.確かめていない理由', 'undefined'), 指摘));

-- 次にすること。条件の表の形と値の外れは、直す資料を指す
CREATE VIEW 並び(o, m, 資料) AS SELECT row_number() OVER (ORDER BY g, a, b, c), m, CASE WHEN NOT regexp('^.+? の \d+ 行(?:の条件の表)?: 条件の表の行\(条件', m) THEN 全部の語('^(.+?) の \d+ 行(?:の条件の表)?: ', m) ->> 0 END FROM 外れ;
CREATE VIEW 次(s) AS SELECT CASE WHEN count(資料) = 0 THEN '上の行の箇所を直してから、もう一度実行する' ELSE '資料 ' || (SELECT group_concat(資料, '、' ORDER BY o) FROM (SELECT 資料, min(o) AS o FROM 並び WHERE 資料 IS NOT NULL GROUP BY 資料)) || ' の条件の表を直してから、もう一度頼む'
  || CASE WHEN count(資料) < count(*) THEN '。ほかの行は、上の行の箇所を直してから、もう一度実行する' ELSE '' END END FROM 並び;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '外れ', (SELECT json_group_array(m ORDER BY o) FROM 並び)
  UNION ALL SELECT '次', json_quote((SELECT s FROM 次))
  UNION ALL SELECT '欄', (SELECT json_group_array(json_object('i', i, '業務', 業務, 'ドメイン', ドメイン, '取れた', json(CASE WHEN 取れた THEN 'true' ELSE 'false' END))) FROM 欄)
  UNION ALL SELECT '条件の行', (SELECT json_group_array(json_object('at', f || ' の ' || n || ' 行', 'name', 条件, 'value', 値, '持つ', json((SELECT json_group_array(i) FROM 持 WHERE 持.o = 条行.o))) ORDER BY o) FROM 条行)
  UNION ALL SELECT '表示', CASE WHEN EXISTS (SELECT 1 FROM 外れ) THEN json_array() ELSE (SELECT json_array('問題なし: ' || 道) FROM 引) END
  UNION ALL SELECT '後で中止', CASE WHEN EXISTS (SELECT 1 FROM 外れ) THEN json_object('理由', 'シナリオの決まりから外れた箇所が ' || (SELECT count(*) FROM 外れ) || ' 件ある' || char(10) || (SELECT group_concat(m, char(10) ORDER BY o) FROM 並び), '次', (SELECT s FROM 次), '終了', 1) END
    WHERE EXISTS (SELECT 1 FROM 外れ);
