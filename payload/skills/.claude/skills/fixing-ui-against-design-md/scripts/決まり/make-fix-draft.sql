-- 選んだ指摘から、直しの案の JSON と直しの組の json の下書きを作る(step 3-2)。使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/make-fix-draft.sql 一時:=<一時フォルダのパス> 指摘:=<指摘の一覧のフォルダ> プロジェクト:=<プロジェクトのフォルダ>
-- 値が 1 つに決まる欄を写し、画面のファイルを決められない指摘と、変更のファイルを読めない指摘を unresolved に分ける。下書きの status は「書く」で、実行者が change を直す
-- 次の 2 行の JSON は、書き出す.mjs が、読めるかと形を確かめて、表「ファイル」に入れる(引数の誤りがあるときは読まない)
-- 受け渡し: {"名前": "選んだ", "フォルダ": "一時", "ファイル": "選んだ指摘.json", "形": "選んだ指摘", "次": "step 3-1 から、もう一度返事をする。"}
-- 受け渡し: {"名前": "中身", "フォルダ": "一時", "ファイル": "選んだ指摘の中身.json", "形": "選んだ指摘の中身", "次": "step 3-1 から、もう一度返事をする。"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数の誤り AS SELECT 1 WHERE EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  OR ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') = '' OR ifnull((SELECT 値 FROM 値 WHERE 名前 = '指摘'), '') = '' OR ifnull((SELECT 値 FROM 値 WHERE 名前 = 'プロジェクト'), '') = '';
CREATE VIEW v AS SELECT 道((SELECT 値 FROM 値 WHERE 名前 = '一時'), '.') AS tmp, (SELECT 値 FROM 値 WHERE 名前 = '指摘') AS folder, (SELECT 値 FROM 値 WHERE 名前 = 'プロジェクト') AS project,
  (SELECT 中身 FROM ファイル WHERE 名前 = '選んだ') AS sel, (SELECT 中身 FROM ファイル WHERE 名前 = '中身') AS items;
-- 同じ番号の指摘が 2 件あるときは、後の物を使う
CREATE VIEW 指摘の行(n, x) AS SELECT j.value ->> 'number', j.value FROM v, json_each(v.items) j WHERE j.key = (SELECT max(k.key) FROM json_each(v.items) k WHERE k.value ->> 'number' IS j.value ->> 'number');
CREATE VIEW 直す(i, n, x, full, changes) AS SELECT CAST(j.key AS INTEGER), j.value, p.x, つなぐ(v.project, p.x ->> 'file'), ifnull(v.sel -> ('$.changes."' || j.value || '"'), '[]')
  FROM v, json_each(v.sel, '$.fix') j LEFT JOIN 指摘の行 p ON p.n = j.value;
CREATE VIEW 欠け(o, i, n) AS SELECT 0, i, n FROM 直す WHERE x IS NULL
  UNION ALL SELECT 1, CAST(j.key AS INTEGER), j.value ->> 'number' FROM v, json_each(v.sel, '$.skip') j WHERE NOT EXISTS(SELECT 1 FROM 指摘の行 p WHERE p.n = j.value ->> 'number');
CREATE VIEW 分け(i, n, x, full, changes, 理由) AS SELECT i, n, x, full, changes, CASE
    WHEN ifnull(x ->> 'url', '') <> '' AND 空か(x ->> 'file') THEN 'file が空'
    WHEN ifnull(x ->> 'url', '') <> '' AND x ->> 'kind' IS NOT 'insert' AND (空か(x ->> 'quote') OR 空か(x ->> 'fix_before')) THEN 'quote か fix_before が空'
    WHEN 全文(full) IS NULL THEN CASE WHEN x ->> 'file_guessed' THEN '推し量ったファイルを読めない' ELSE '止める' END
    -- 1 件でも書けない変更があるときに、片方のファイルだけを書き換えないため、指摘ごと外す
    WHEN EXISTS(SELECT 1 FROM json_each(changes) c WHERE 全文(つなぐ((SELECT project FROM v), c.value ->> 'file')) IS NULL) THEN '直す前の文も直した後の文もファイルにない'
  END FROM 直す WHERE x IS NOT NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, 終了 FROM (
    SELECT -2 AS o, '引数' AS 場所, '決まり/make-fix-draft.sql の引数が、一時フォルダのパス、指摘の一覧のフォルダ、プロジェクトのフォルダの 3 つでない。' AS 理由,
      'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/make-fix-draft.sql" 一時:="<一時フォルダのパス>" 指摘:="<指摘の一覧のフォルダ>" プロジェクト:="<プロジェクトのフォルダ>" の形で、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 引数の誤り
    UNION ALL SELECT -1, '選んだ指摘' AS 場所, '直す指摘も直さない指摘もない。' AS 理由, '指摘の一覧にある番号か「全部直して」を書いて、もう一度返事をする。' AS 直し方, 1 AS 終了 FROM v WHERE json_array_length(sel, '$.fix') = 0 AND json_array_length(sel, '$.skip') = 0
    UNION ALL SELECT o * 1000000 + i, '選んだ指摘の中身', '選んだ指摘の中身.json に、番号 ' || n || ' の指摘がない。', 'step 3-1 から、もう一度返事をする。', 2 FROM 欠け
    UNION ALL SELECT i, '直すファイル', full || ' を読めない(指摘 ' || n || ')。', 'プロジェクトのフォルダを確かめ、checking-ui-against-design-md で調べ直してから、もう一度返事をする。', 1 FROM 分け WHERE 理由 = '止める'
  ) ORDER BY o;
-- 画面の指摘は URL と写真の中の場所で、コードの指摘はファイル:行で、人が見る場所を指す
CREATE VIEW 外した(i, n, j) AS SELECT i, x ->> 'number', CASE WHEN ifnull(x ->> 'url', '') <> '' AND 理由 <> '直す前の文も直した後の文もファイルにない'
    THEN json_object('number', x -> 'number', 'url', x -> 'url', 'width', json(ifnull(nullif(x -> 'width', 'null'), '[]')), 'where', coalesce(nullif(x ->> 'photo_area', ''), nullif(x ->> 'selector', ''), x ->> 'url'), 'guessed_file', ifnull(nullif(x ->> 'file', ''), 'なし'), 'reason', 理由)
    ELSE json_object('number', x -> 'number', 'url', '', 'width', json('[]'), 'where', (x ->> 'file') || ':' || (x ->> 'line'), 'guessed_file', 'なし', 'reason', 理由) END
  FROM 分け WHERE 理由 IS NOT NULL;
-- 1 件目の直し(s = 0)と、2 件目からの変更(s = 1〜)
CREATE VIEW 足す(o, p, file, guessed, n, edit, line, change) AS
  SELECT i * 1000, full, x ->> 'file', json_type(x, '$.file_guessed') IS 'true', n,
    json_patch('{}', CASE WHEN x ->> 'kind' IS 'insert'
      THEN json_object('numbers', json_array(n), 'kind', 'insert', 'insert_after', json(x -> 'insert_after'), 'after', json(後.a))
      ELSE json_object('numbers', json_array(n), 'kind', 'replace', 'quote', json(x -> 'quote'), 'occurrence', json(x -> 'occurrence'), 'before', json(x -> 'fix_before'), 'after', json(後.a)) END),
    x -> 'line', x -> 'fix_reason'
  FROM 分け JOIN (SELECT i AS k, CASE WHEN json_type(x, '$.fix_after') = 'array' THEN x -> ('$.fix_after[' || (ifnull((SELECT sel ->> ('$.plans."' || n || '"') FROM v), 1) - 1) || ']') ELSE x -> 'fix_after' END AS a FROM 分け) 後 ON 後.k = 分け.i WHERE 理由 IS NULL
  UNION ALL SELECT i * 1000 + 1 + c.key, つなぐ((SELECT project FROM v), c.value ->> 'file'), c.value ->> 'file', 0, n,
    json_patch('{}', json_object('numbers', json_array(n), 'kind', 'replace', 'quote', json(c.value -> 'before'), 'occurrence', json(c.value -> 'occurrence'), 'before', json(c.value -> 'before'), 'after', json(c.value -> 'after'))),
    '0', x -> 'fix_reason'
  FROM 分け, json_each(分け.changes) c WHERE 理由 IS NULL;
CREATE VIEW ファイル順(k, p, file, guessed, editsPath) AS SELECT row_number() OVER (ORDER BY o), p, file, (SELECT max(guessed) FROM 足す b WHERE b.p = a.p), (SELECT tmp FROM v) || '/直しの組-' || row_number() OVER (ORDER BY o) || '.json'
  FROM 足す a WHERE o = (SELECT min(o) FROM 足す b WHERE b.p = a.p);
CREATE VIEW 組(k, j) AS SELECT f.k, json_group_array(json(a.edit) ORDER BY a.o) FROM ファイル順 f JOIN 足す a ON a.p = f.p GROUP BY f.k;
-- 同じファイルに同じ指摘の直しが 2 件あるときも、番号は 1 回だけ入れる
CREATE VIEW 直し(k, o, n, j) AS SELECT f.k, a.o, a.n, json_patch('{}', json_object('number', a.n, 'line', json(a.line), 'change', json(a.change))) FROM ファイル順 f JOIN 足す a ON a.p = f.p WHERE a.o = (SELECT min(o) FROM 足す b WHERE b.p = a.p AND b.n = a.n);
CREATE VIEW 案のファイル(k, j, 表示) AS SELECT k,
    json_object('path', p, 'file', file, 'guessed', json(CASE WHEN guessed THEN 'true' ELSE 'false' END), 'status', '書く', 'edits', editsPath, 'fixes', json((SELECT json_group_array(json(j) ORDER BY o) FROM 直し d WHERE d.k = f.k))),
    json_object('path', p, 'edits', editsPath, 'numbers', json((SELECT json_group_array(n ORDER BY o) FROM 直し d WHERE d.k = f.k)))
  FROM ファイル順 f;
CREATE VIEW 見送りの行(a, b, j) AS SELECT a, b, json_patch('{}', json_object('number', n, 'rule', rule, 'reason', reason)) FROM (
  SELECT CAST(s.key AS INTEGER) AS a, 0 AS b, s.value ->> 'number' AS n, p.x ->> 'rule_id' AS rule, CASE WHEN 空か(s.value ->> 'reason') THEN 'ユーザーの返事に理由がない' ELSE s.value ->> 'reason' END AS reason
    FROM v, json_each(v.sel, '$.skip') s JOIN 指摘の行 p ON p.n = s.value ->> 'number'
  UNION ALL SELECT CAST(s.key AS INTEGER), 1 + r.key, s.value ->> 'number', r.value ->> 'rule_id', CASE WHEN 空か(s.value ->> 'reason') THEN 'ユーザーの返事に理由がない' ELSE s.value ->> 'reason' END
    FROM v, json_each(v.sel, '$.skip') s JOIN 指摘の行 p ON p.n = s.value ->> 'number', json_each(p.x, '$.related_rules') r);
CREATE VIEW 案(j) AS SELECT json_object('folder', 解く(folder), 'project', 解く(project),
    'files', json((SELECT json_group_array(json(j) ORDER BY k) FROM 案のファイル)),
    'unresolved', json((SELECT json_group_array(json(j) ORDER BY i) FROM 外した)),
    'looks', json(ifnull(nullif(sel -> 'looks', 'null'), '{}')),
    'skip', json((SELECT json_group_array(value ->> 'number' ORDER BY key) FROM json_each(sel, '$.skip'))),
    'no_recommended', json(ifnull(nullif(sel -> 'no_recommended', 'null'), '[]')),
    'skip_rows', json((SELECT json_group_array(json(j) ORDER BY a, b) FROM 見送りの行))) FROM v;
CREATE VIEW 書く行(k, j) AS
  SELECT g.k, json_object('先', f.editsPath, 'json', json(g.j), '形', '../references/直しの組.schema.json') FROM 組 g JOIN ファイル順 f ON f.k = g.k
  UNION ALL SELECT 1000000, json_object('先', tmp || '/直しの案.json', 'json', json((SELECT j FROM 案)), '形', '../references/直しの案.schema.json') FROM v;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', (SELECT json_group_array(json(j) ORDER BY k) FROM 書く行)
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} の中身が、形のファイル {形} に合わない({件数} 件。{最初})。', '次', 'もう一度返事をする。', '終了', 2)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', (SELECT tmp FROM v) || ' に書けるかと、ファイルの権限を確かめてから、もう一度返事をする。', '終了', 2)
  UNION ALL SELECT '表示', json_array('' || json_object('直しの案', tmp || '/直しの案.json',
      '直すファイル', json((SELECT json_group_array(json(表示) ORDER BY k) FROM 案のファイル)),
      '画面のファイルを決められない指摘', json((SELECT json_group_array(n ORDER BY i) FROM 外した)))) FROM v;
