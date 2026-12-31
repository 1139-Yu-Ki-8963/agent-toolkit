-- 判定者の返り値のファイルを読み、値の決まりとの照らし合わせ(確かめる)、判定の結果の書き出し(書く)、書いた結果の確かめ(照らす)のどれかを行う
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/read-verdicts.sql すること:=確かめる|書く|照らす 作業:=<一時フォルダ> 根:=<リポジトリのフォルダ> [指示:=<判定の委任.md> 組:=<番号> 書き直し:=はい]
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
