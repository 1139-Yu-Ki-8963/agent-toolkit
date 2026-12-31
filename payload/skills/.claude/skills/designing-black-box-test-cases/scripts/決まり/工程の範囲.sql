-- テストケースの JSON が、工程の範囲と書き方の決まり(工程ごとの対象と技法と業務の流れ、トレーサビリティと見出しの分け方、前提条件と準備の書き方、作業用の番号と画面の上の位置の語句とパスワードの字を持たないこと)に合うかを確かめる。
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/工程の範囲.sql" 対象=<テストケースの JSON>(名前は テストケース-<工程>.json か テストケース-<工程>-<番号>.json)
-- 終了: 0 は問題なし。1 は違反あり(標準出力に 1 行 1 件)。2 は呼び出しの誤りか、JSON を読めないか、名前の形が違う
-- 決まりの中身は、references/テストケースの作り方.md の章「工程ごとの責務の境界」と、references/テストケースの JSON の形.md が決める。形そのもの(欄の抜け、空の値、決まった値の外)は shared/テストケース.sql が確かめるので、この決まりは、形が合った JSON の中身だけを見る。
-- write-test-cases-json.js は、対象と、値「工程」(名前か工程の語)と、値「探す」(テストベースを上のフォルダから探し始めるファイル。ないときは対象)を渡して、書く前に同じ決まりを確かめる。
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '対象のパス') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '対象の誤り') AS 誤り,
  (SELECT 中身 FROM ファイル WHERE 名前 = '対象') AS j, (SELECT 値 FROM 値 WHERE 名前 = '工程') AS 指定, EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') AS 余り;
CREATE TABLE 工 AS SELECT coalesce(指定, 名前(道)) AS 名, 指定, CASE WHEN coalesce(指定, '') IN ('単体', '結合', '総合') THEN 指定
    WHEN regexp('^テストケース-(単体|結合|総合)(?:-(\d+))?\.json$', coalesce(指定, 名前(道))) THEN 全部の語('^テストケース-(単体|結合|総合)', coalesce(指定, 名前(道))) ->> 0 END AS 工程 FROM 引;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, NULL, 2 FROM (
  SELECT 0 AS o, '引数' AS 場所, '使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/工程の範囲.sql" 対象=<テストケースの JSON のパス>' AS 理由 FROM 引 WHERE 余り OR (道 IS NULL AND 指定 IS NULL)
  UNION ALL SELECT 1, 名, '失敗: ' || 名 || ' の名前が、テストケース-<工程>.json ' || CASE WHEN 指定 IS NULL THEN 'か テストケース-<工程>-<番号>.json ' ELSE '' END || 'の形でない' FROM 工 WHERE 名 IS NOT NULL AND 工程 IS NULL
  UNION ALL SELECT 2, 道, '失敗: ' || 道 || ' を JSON として読めない(' || CASE WHEN 誤り GLOB 'E[A-Z]*:*' THEN substr(誤り, 1, instr(誤り, ':') - 1) ELSE 誤り END || ')' FROM 引 WHERE 誤り IS NOT NULL
  UNION ALL SELECT 3, 道, '失敗: ' || 道 || ' が JSON のオブジェクトでない' FROM 引 WHERE 誤り IS NULL AND j IS NOT NULL AND json_type(j) <> 'object'
) ORDER BY o;

CREATE TABLE 本 AS SELECT CASE WHEN json_type(j) = 'object' THEN j ELSE '{}' END AS j, 工.工程 AS 工程 FROM 引, 工 WHERE NOT EXISTS (SELECT 1 FROM 問題);
-- JSON のすべての値と、その場所の名前(a.b[0].c)
CREATE TABLE 木 AS SELECT id, parent, key, type, value FROM 本, json_tree(本.j);
CREATE INDEX 木の親 ON 木(parent);
CREATE INDEX 木の番号 ON 木(id);
CREATE TABLE 道筋 AS WITH RECURSIVE p(id, path, type, value) AS (
  SELECT id, '', type, value FROM 木 WHERE parent IS NULL
  UNION ALL SELECT t.id, CASE WHEN p.type = 'array' THEN p.path || '[' || t.key || ']' WHEN p.path = '' THEN t.key ELSE p.path || '.' || t.key END, t.type, t.value FROM p JOIN 木 t ON t.parent = p.id)
  SELECT id, path, type, value FROM p;
CREATE TABLE 字 AS SELECT row_number() OVER (ORDER BY id) AS o, path, value AS v FROM 道筋 WHERE type = 'text';
CREATE INDEX 字の場所 ON 字(path);

-- 配列の欄の行。オブジェクトでない行は空のオブジェクトとして読む
CREATE TABLE 行(名 TEXT, i INTEGER, r TEXT);
INSERT INTO 行 SELECT k.名, CAST(e.key AS INTEGER), CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END
  FROM (SELECT 'テストケース' AS 名, '$.テストケース' AS p UNION ALL SELECT '技法', '$.節.テスト技法の選定' UNION ALL SELECT '網羅', '$.節.網羅' UNION ALL SELECT 'トレース', '$.節.トレーサビリティ' UNION ALL SELECT '見出し', '$.節.見出しの分け方') k,
    本, json_each(CASE WHEN json_type(本.j, k.p) = 'array' THEN 本.j -> k.p ELSE '[]' END) e;
CREATE TABLE 事例 AS SELECT i, r, CASE WHEN json_type(r, '$.ID') = 'text' THEN r ->> '$.ID' ELSE '' END AS id, CASE WHEN json_type(r, '$.対象') = 'text' THEN r ->> '$.対象' ELSE '' END AS 対象 FROM 行 WHERE 名 = 'テストケース';
CREATE TABLE 違反(g INTEGER, a INTEGER, b INTEGER, s TEXT);

INSERT INTO 違反 SELECT 1, 0, 0, 工程 || ' の 工程: 欄「工程」が「' || coalesce(本.j ->> '$.工程', CASE json_type(j, '$.工程') WHEN 'null' THEN 'null' ELSE 'undefined' END) || '」で、名前の工程「' || 工程 || '」と違う' FROM 本 WHERE (j ->> '$.工程') IS NOT 工程 OR json_type(j, '$.工程') <> 'text';
INSERT INTO 違反 SELECT 2, i, 0, 工程 || ' の ' || id || ': 単体のテストケースの対象「' || 対象 || '」が「→」を持つ(移るところの受け渡しは結合で確かめる)' FROM 事例, 本 WHERE 工程 = '単体' AND instr(対象, '→');
INSERT INTO 違反 SELECT 2, i, 0, 工程 || ' の ' || id || ': 結合のテストケースの対象「' || 対象 || '」が、段(<種類>：<段の名前>)、流れ、終わりの状態、失敗の扱いのどの形でもない(1 つの機能の中のことは単体で確かめる)' FROM 事例, 本 WHERE 工程 = '結合' AND NOT regexp('^(画面|処理|外部|終わりの状態|失敗の扱い)：', 対象);

CREATE TABLE 技 AS SELECT i, CASE WHEN json_type(r, '$.テスト条件') = 'text' THEN r ->> '$.テスト条件' ELSE '' END AS 条件,
  (r ->> '$.技法.シナリオテスト.判定') IS '使った' AS シ, (r ->> '$.技法.境界値分析.判定') IS '使った' AS 境, (r ->> '$.技法.同値分割法.判定') IS '使った' AS 同 FROM 行 WHERE 名 = '技法';
CREATE TABLE 有 AS SELECT 工程 FROM 本 WHERE EXISTS (SELECT 1 FROM 事例);
INSERT INTO 違反 SELECT 3, i, 0, 工程 || ' の テスト技法の選定「' || 条件 || '」: シナリオテストを「使った」にしている(シナリオテストは結合と総合で使う)' FROM 技, 有 WHERE 工程 = '単体' AND シ;
INSERT INTO 違反 SELECT 3, i, n.k, 工程 || ' の テスト技法の選定「' || 条件 || '」: ' || n.t || 'を「使った」にしている(値の範囲と端は単体で確かめる)' FROM 技, 有, (SELECT 0 AS k, '境界値分析' AS t UNION ALL SELECT 1, '同値分割法') n WHERE 工程 = '結合' AND CASE n.k WHEN 0 THEN 境 ELSE 同 END;
INSERT INTO 違反 SELECT 4, 0, 0, 工程 || ' の テスト技法の選定: シナリオテストを「使った」のテスト条件がない(結合のテスト条件は、テストケースの単位ごとにシナリオテストで作る)' FROM 有 WHERE 工程 = '結合' AND NOT EXISTS (SELECT 1 FROM 技 WHERE シ);
INSERT INTO 違反 SELECT 5, 0, 0, 工程 || ' の 網羅: 種類「業務の流れ(主要業務)」の行が ' || 主 || ' 行で、業務の流れ ' || 本数 || ' 本より少ない' FROM (SELECT 工程,
    (SELECT count(*) FROM 行 WHERE 名 = '網羅' AND (r ->> '$.種類') IS '業務の流れ(主要業務)') AS 主,
    max(1, (SELECT count(DISTINCT 全部の語('\((業務：[^()]*)\)\s*$', CASE WHEN json_type(r, '$.確かめるべきもの') = 'text' THEN r ->> '$.確かめるべきもの' ELSE '' END) ->> 0) FROM 行 WHERE 名 = '網羅' AND (r ->> '$.種類') IS '移るところ')) AS 本数
  FROM 有 WHERE 工程 = '結合') WHERE 主 < 本数;
INSERT INTO 違反 SELECT 3, i, 0, 工程 || ' の テスト技法の選定「' || 条件 || '」: 境界値分析を「使った」にしている(値の範囲と端は単体で確かめる)' FROM 技, 有 WHERE 工程 = '総合' AND 境;
INSERT INTO 違反 SELECT 4, 0, 0, 工程 || ' の テスト技法の選定: シナリオテストを「使った」のテスト条件がない' FROM 有 WHERE 工程 = '総合' AND NOT EXISTS (SELECT 1 FROM 技 WHERE シ);
INSERT INTO 違反 SELECT 5, 0, 0, 工程 || ' の 網羅: 種類「業務の流れ(主要業務)」か「業務の流れ(例外業務)」の行がない' FROM 有 WHERE 工程 = '総合' AND NOT EXISTS (SELECT 1 FROM 行 WHERE 名 = '網羅' AND regexp('^業務の流れ\((主要|例外)業務\)$', r ->> '$.種類'));

-- 範囲の見出しの行の扱いと、網羅の × の行
CREATE TABLE 見 AS SELECT i, CASE WHEN json_type(r, '$.ファイル') = 'text' THEN r ->> '$.ファイル' ELSE '' END AS f, CASE WHEN json_type(r, '$.見出し') = 'text' THEN r ->> '$.見出し' ELSE '' END AS 名,
  CASE WHEN json_type(r, '$.分け方') = 'text' THEN r ->> '$.分け方' ELSE '' END AS 分 FROM 行 WHERE 名 = '見出し';
CREATE TABLE 跡 AS SELECT i, f, 扱, s, e, CASE WHEN s整 AND e整 THEN e - s + 1 END AS n, f || ':' || CASE WHEN s字 = e字 AND s型 = e型 THEN s字 ELSE s字 || '-' || e字 END AS 位置 FROM (
  SELECT i, CASE WHEN json_type(r, '$.ファイル') = 'text' THEN r ->> '$.ファイル' ELSE '' END AS f, r ->> '$.扱い' AS 扱, r ->> '$.開始行' AS s, r ->> '$.終了行' AS e,
    coalesce(json_type(r, '$.開始行'), '') IN ('integer', 'real') AND (r ->> '$.開始行') = CAST(r ->> '$.開始行' AS INTEGER) AS s整, coalesce(json_type(r, '$.終了行'), '') IN ('integer', 'real') AND (r ->> '$.終了行') = CAST(r ->> '$.終了行' AS INTEGER) AS e整,
    coalesce(r ->> '$.開始行', CASE json_type(r, '$.開始行') WHEN 'null' THEN 'null' ELSE 'undefined' END) AS s字, coalesce(r ->> '$.終了行', CASE json_type(r, '$.終了行') WHEN 'null' THEN 'null' ELSE 'undefined' END) AS e字,
    coalesce(json_type(r, '$.開始行'), 'undefined') AS s型, coalesce(json_type(r, '$.終了行'), 'undefined') AS e型 FROM 行 WHERE 名 = 'トレース');
CREATE INDEX 跡のファイル ON 跡(f, i);
CREATE TABLE 見出し順 AS SELECT *, row_number() OVER (PARTITION BY f ORDER BY i) AS k FROM 見 WHERE 名 <> '(見出しの前)';
CREATE INDEX 見出し順の場所 ON 見出し順(f, k);
CREATE TABLE ファイル順 AS SELECT f, min(o) AS o FROM (SELECT f, i AS o FROM 見 UNION ALL SELECT f, 1000000000 + i FROM 跡 WHERE n IS NOT NULL AND 扱 IS '見出し') GROUP BY f;
CREATE TABLE ファイル数 AS SELECT f, o, coalesce((SELECT sum(n) FROM 跡 t WHERE t.f = a.f AND t.扱 IS '見出し'), 0) AS 見出し行, (SELECT count(*) FROM 見出し順 h WHERE h.f = a.f) AS 件 FROM ファイル順 a;
CREATE TABLE 欠 AS SELECT f, min(i) AS o FROM 跡 WHERE n IS NOT NULL AND f NOT IN (SELECT f FROM 見) GROUP BY f;
INSERT INTO 違反 SELECT 6, o, 0, 工程 || ' の 見出しの分け方: ' || f || ' の行が節「トレーサビリティ」にあるのに、節「見出しの分け方」にこのファイルの行が 1 行もない' FROM 欠, 本;
INSERT INTO 違反 SELECT 7, o, 0, 工程 || ' の 見出しの分け方: ' || f || ' の見出しの行が ' || 件 || ' 行で、節「トレーサビリティ」の扱い「見出し」の行 ' || 見出し行 || ' 行と数が合わない' FROM ファイル数, 本 WHERE f NOT IN (SELECT f FROM 欠) AND 見出し行 <> 件;
-- 見出しでない行が入る見出し。同じファイルの、前にある扱い「見出し」の行の数で決まる
CREATE TABLE 属 AS SELECT t.i, t.f, t.扱, t.位置, CASE WHEN v.seen = 0 THEN (SELECT max(i) FROM 見 p WHERE p.f = t.f AND p.名 = '(見出しの前)') ELSE (SELECT h.i FROM 見出し順 h WHERE h.f = t.f AND h.k = v.seen) END AS h
  FROM 跡 t JOIN ファイル数 a ON a.f = t.f AND a.見出し行 = a.件 JOIN (SELECT i, coalesce(sum(CASE WHEN 扱 IS '見出し' THEN n END) OVER (PARTITION BY f ORDER BY i), 0) AS seen FROM 跡) v ON v.i = t.i
  WHERE t.n IS NOT NULL AND t.扱 IS NOT '見出し';
INSERT INTO 違反 SELECT 8, x.i, 0, 工程 || ' の トレーサビリティ「' || x.位置 || '」: 範囲の見出し「' || h.名 || '」の行の扱いが「参照の見出しの決まり(候補の外)」である(この扱いは参照の見出しの行だけに使い、範囲の見出しの行は「候補の外」とする)'
  FROM 属 x JOIN 見 h ON h.i = x.h, 本 WHERE h.分 = '範囲' AND x.扱 = '参照の見出しの決まり(候補の外)';
CREATE TABLE 外 AS SELECT x.h, x.i, x.位置 FROM 属 x JOIN 見 h ON h.i = x.h WHERE h.分 = '範囲' AND x.扱 = '候補の外';
CREATE INDEX 外の見出し ON 外(h);
-- 網羅の × の行と、理由の括弧の中の位置
CREATE TABLE 単位行 AS SELECT i, r ->> '$.確かめるべきもの' AS 名, CASE WHEN json_type(r, '$.確かめていない理由') = 'text' THEN r ->> '$.確かめていない理由' ELSE '' END AS 理由 FROM 行 WHERE 名 = '網羅' AND (r ->> '$.種類') IS '工程の単位' AND (r ->> '$.網羅') IS '×';
CREATE TABLE 括弧 AS SELECT i, 名, CASE WHEN instr(t, ')') THEN 全部の語('^([\s\S]*)\)[^)]*$', t) ->> 0 ELSE t END AS t FROM (SELECT i, 名, CASE WHEN instr(理由, '(') THEN substr(理由, instr(理由, '(') + 1) ELSE 理由 END AS t FROM 単位行);
CREATE TABLE 挙げ AS SELECT 括弧.i, 刈る(x.value) AS 位置 FROM 括弧, json_each(分ける(括弧.t, '、')) x;
CREATE TABLE 見る見出し AS SELECT h.i, h.名, h.f, d.o, CASE WHEN h.名 = '(見出しの前)' THEN 0 ELSE (SELECT k FROM 見出し順 s WHERE s.i = h.i) END AS k FROM 見 h JOIN ファイル数 d ON d.f = h.f
  WHERE EXISTS (SELECT 1 FROM 外 WHERE 外.h = h.i);
INSERT INTO 違反 SELECT 9, h.o, h.k, 工程 || ' の 網羅: 範囲の見出し「' || h.名 || '」が扱い「候補の外」の行(' || (SELECT group_concat(位置, '、' ORDER BY i) FROM 外 WHERE 外.h = h.i) || ')を持つのに、「工程の単位: ' || h.名 || '」の × の行がない'
  FROM 見る見出し h, 本 WHERE NOT EXISTS (SELECT 1 FROM 単位行 u WHERE u.名 = '工程の単位: ' || h.名);
INSERT INTO 違反 SELECT 9, h.o, h.k, 工程 || ' の 網羅「工程の単位: ' || h.名 || '」: 確かめていない理由の括弧が、扱い「候補の外」の行(' || (SELECT group_concat(位置, '、' ORDER BY i) FROM 外 WHERE 外.h = h.i) || ')のすべてを持たない'
  FROM 見る見出し h, 本 WHERE EXISTS (SELECT 1 FROM 単位行 u WHERE u.名 = '工程の単位: ' || h.名)
    AND NOT EXISTS (SELECT 1 FROM 単位行 u WHERE u.名 = '工程の単位: ' || h.名 AND NOT EXISTS (SELECT 1 FROM 外 WHERE 外.h = h.i AND NOT EXISTS (SELECT 1 FROM 挙げ a WHERE a.i = u.i AND a.位置 = 外.位置)));

-- 前提条件は、前のテストケースを指さない
INSERT INTO 違反 SELECT 10, c.i, p.k * 10 + n.k, 工程 || ' の ' || c.id || ': 欄「前提条件」の' || p.p || 'の' || n.n || 'が、テストケースの ID か「前の行」の語を持つ(前提条件は、前のテストケースを指さずに、そのテストケースだけで分かる状態で書く)'
  FROM 事例 c, 本, (SELECT 0 AS k, '実施する利用者' AS p UNION ALL SELECT 1, '開始する画面' UNION ALL SELECT 2, '事前のデータ') p, (SELECT 0 AS k, '役割' AS n UNION ALL SELECT 1, '名前' UNION ALL SELECT 2, 'URL' UNION ALL SELECT 3, '内容') n,
    (SELECT c2.i AS i2 FROM 事例 c2) d
  WHERE d.i2 = c.i AND json_type(c.r, '$.前提条件.' || p.p || '.' || n.n) = 'text' AND (c.r ->> ('$.前提条件.' || p.p || '.' || n.n)) <> ''
    AND (instr(c.r ->> ('$.前提条件.' || p.p || '.' || n.n), '前の行') OR EXISTS (SELECT 1 FROM 事例 x WHERE x.id <> '' AND instr(c.r ->> ('$.前提条件.' || p.p || '.' || n.n), x.id)));

-- 「TC-<番号>〜TC-<番号>」の範囲は、テストケースにない ID をまたがない
CREATE TABLE 範囲 AS SELECT span, min(o) AS o, substr(span, 4, instr(span, '〜') - 4) AS a, substr(span, instr(span, '〜') + 4) AS b FROM (
  SELECT 字.o * 10000 + CAST(m.key AS INTEGER) AS o, m.value AS span FROM 字, json_each(全部の語('TC-\d+〜TC-\d+', 字.v)) m) GROUP BY span;
CREATE TABLE 欠番 AS WITH RECURSIVE k(o, a, b, n) AS (SELECT o, a, b, CAST(a AS INTEGER) FROM 範囲 WHERE CAST(a AS INTEGER) <= CAST(b AS INTEGER)
  UNION ALL SELECT o, a, b, n + 1 FROM k WHERE n + 1 <= min(CAST(b AS INTEGER), CAST(a AS INTEGER) + 9999))
  SELECT o, n, 'TC-' || CASE WHEN length(CAST(n AS TEXT)) < length(a) THEN substr(replace(hex(zeroblob(length(a))), '00', '0') || n, -length(a)) ELSE n END AS id FROM k;
INSERT INTO 違反 SELECT 11, r.o, 0, 工程 || ' の 範囲「' || r.span || '」: テストケースにない ' || (SELECT group_concat(id, '、' ORDER BY n) FROM (SELECT id, n FROM 欠番 g WHERE g.o = r.o AND g.id NOT IN (SELECT id FROM 事例) ORDER BY n LIMIT 5)) || ' をまたぐ(欠番をまたぐ範囲は、欠番の前と後に分けて書く)'
  FROM 範囲 r, 本 WHERE EXISTS (SELECT 1 FROM 欠番 g WHERE g.o = r.o AND g.id NOT IN (SELECT id FROM 事例));

-- 作業用の矛-番号を持たない(トレーサビリティの「原文」は、テストベースの文の写しなので見ない)
INSERT INTO 違反 SELECT 12, min(字.o * 10000 + CAST(m.key AS INTEGER)), 0, 工程 || ' の ' || 字.path || ': 作業用の番号「' || m.value || '」が残っている(矛盾の番号は、指摘-番号に書き換える)'
  FROM 字, 本, json_each(全部の語('矛-\d+', 字.v)) m WHERE NOT regexp('(^|\.)原文$', 字.path) GROUP BY 字.path, m.value;

-- テストケースの欄ごとの決まり
CREATE TABLE 欄 AS SELECT 字.o, 字.path, 字.v, c.id, CASE WHEN substr(rest, 1, 4) = '前提条件' THEN '前提条件' WHEN substr(rest, 1, 2) = '準備' THEN '準備'
    WHEN regexp('^手順\[\d+\]\.手順$', rest) THEN '手順' WHEN regexp('^手順\[\d+\]\.期待結果$', rest) THEN '期待結果' ELSE rest END AS col
  FROM (SELECT o, path, v, CAST(substr(path, 8, instr(path, '].') - 8) AS INTEGER) AS i, substr(path, instr(path, '].') + 2) AS rest FROM 字 WHERE regexp('^テストケース\[\d+\]\.', path)) 字 JOIN 事例 c ON c.i = 字.i;
CREATE INDEX 欄の順 ON 欄(path);
CREATE TABLE 見る欄 AS SELECT o, id, col, v, CASE WHEN col = '期待結果' THEN (SELECT group_concat(x.value, '' ORDER BY x.key) FROM json_each(分ける(v, '外した項目: [^()]*\(設計書の矛盾。指摘-\d+\)')) x) ELSE v END AS 除いた FROM 欄 WHERE col IN ('前提条件', '準備', '手順', '期待結果');
INSERT INTO 違反 SELECT 13, a.o, 1000 + min(CAST(m.key AS INTEGER)), 工程 || ' の ' || a.id || ': 欄「' || col || '」が' || CASE WHEN col = '期待結果' THEN '、外した項目の文のほかに' ELSE '' END || '指摘-番号「' || m.value || '」を持つ(矛盾の項目の部品と値は、役割の呼び名と仮-番号で指し、指摘-番号は欄「期待結果」の外した項目の文だけに書く)'
  FROM 見る欄 a, 本, json_each(全部の語('指摘-\d+', a.除いた)) m GROUP BY a.o, m.value;
INSERT INTO 違反 SELECT 13, a.o, 100000 + min(CAST(m.key AS INTEGER)), 工程 || ' の ' || a.id || ': 欄「' || col || '」が、部品を画面の上の位置「' || m.value || '」で指す(部品は、役割の呼び名と仮-番号で指す)'
  FROM 見る欄 a, 本, json_each(全部の語('(?:[0-9０-９]+|[一二三四五六七八九十]+)\s*(?:つ目|番目)の[^\s。、()]{0,20}?(?:欄|ボタン|項目|リンク|選択肢|チェックボックス)', a.除いた)) m WHERE col <> '前提条件' GROUP BY a.o, m.value;
INSERT INTO 違反 SELECT 13, o, 10000000, 工程 || ' の ' || id || ': 欄「' || col || '」が、伏せた字「<パスワードの字>」を持つ(正しいログインの情報は、字を書かず、「<アカウントの種類> のパスワード」のようにアカウントの参照で書く)' FROM 見る欄, 本 WHERE instr(v, '<パスワードの字>');

-- テストベースが書いたパスワードの字。違反の行には値を書かず、テストベースの行の番号だけを書く
-- 値は 伏せる値 から読み、同じ値かを分ける番号だけを表に残す。テストベースは、今のフォルダ、対象のフォルダ、その上のフォルダの順に探す
CREATE TABLE 探す所 AS WITH RECURSIVE d(k, p) AS (SELECT 1, 親(解く(coalesce((SELECT 値 FROM 値 WHERE 名前 = '探す'), 道))) FROM 引 WHERE 道 IS NOT NULL UNION ALL SELECT k + 1, 親(p) FROM d WHERE 親(p) <> p) SELECT k, p FROM d;
CREATE TABLE 基 AS SELECT i, b, p FROM (SELECT i, b, p, min(k) FROM (
    SELECT e.key AS i, e.value AS b, 0 AS k, 解く(e.value) AS p FROM 本, json_each(本.j, '$.テストベース') e WHERE json_type(本.j, '$.テストベース') = 'array' AND e.type = 'text' AND e.value <> ''
    UNION ALL SELECT e.key, e.value, d.k, 道(d.p, e.value) FROM 本, json_each(本.j, '$.テストベース') e, 探す所 d WHERE json_type(本.j, '$.テストベース') = 'array' AND e.type = 'text' AND e.value <> '' AND e.value NOT GLOB '/*')
  WHERE ファイルか(p) AND 全文(p) IS NOT NULL GROUP BY i);
CREATE TABLE 当 AS WITH 伏(i, b, n, k, 値) AS MATERIALIZED (SELECT 基.i, b, l.value ->> 0, v.key, v.value FROM 基, json_each(伏せる値(p)) l, json_each(l.value, '$[1]') v
    WHERE json_array_length(全部の語('[\s\S]', v.value)) >= 4 AND NOT instr(v.value, '<パスワードの字>'))
  SELECT row_number() OVER (ORDER BY 伏.i, 伏.n, 伏.k, 字.o) AS o, 伏.b, 伏.n, 字.path AS 道, dense_rank() OVER (ORDER BY 伏.値) AS 番号 FROM 伏 JOIN 字 ON instr(字.v, 伏.値);
INSERT INTO 違反 SELECT 14, min(当.o), 0, 工程 || ' の ' || coalesce(欄.id, 当.道) || ': ' || CASE WHEN 欄.id IS NULL THEN '' ELSE '欄「' || 欄.col || '」が、' END || 'テストベース ' || b || ' の ' || n || ' 行のパスワードの字を持つ(正しいログインの情報は、字を書かず、「<アカウントの種類> のパスワード」のようにアカウントの参照で書く)'
  FROM 当 LEFT JOIN 欄 ON 欄.path = 当.道, 本 GROUP BY coalesce(欄.id, 当.道), coalesce('欄「' || 欄.col || '」が、', ''), 番号;

CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', CASE WHEN EXISTS (SELECT 1 FROM 違反) THEN (SELECT json_group_array('違反: ' || s ORDER BY g, a, b) FROM 違反)
    ELSE (SELECT json_array('問題なし: ' || 道 || '(' || 本.工程 || '、テストケース ' || (SELECT count(*) FROM 事例) || ' 件、パスワードの字を比べたテストベース ' || (SELECT count(*) FROM 基) || ' 件(欄「テストベース」の '
        || (SELECT count(*) FROM json_each(CASE WHEN json_type(本.j, '$.テストベース') = 'array' THEN 本.j -> '$.テストベース' ELSE '[]' END) e WHERE e.type = 'text' AND e.value <> '') || ' 件のうち))') FROM 引, 本) END
  UNION ALL SELECT '終了', EXISTS (SELECT 1 FROM 違反);
