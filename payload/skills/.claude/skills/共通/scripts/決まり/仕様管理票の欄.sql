-- 仕様管理票の欄の中身と、要確認、対象外の列、一覧に出さない記載を決める。自由な文の列は substr(列, 1) で読み、NUL の手前で切る(SQL の 1 列を JavaScript で読むときと同じ字にするため)。台帳の部品.mjs が、仕様の表を持つ DB(spec.db か、空の表だけのメモリの DB)に temp の表「欄_入(種, a, b)」を作って事実を入れてから流す。種は、工程(a: source_file の工程、b: 状態)、重さ(a: 要件 1 件の 6 列の重さの JSON)、外(a: 対象外の列の名前)。作るのは temp の表と view だけで、DB のファイルは変えない
DROP VIEW IF EXISTS temp.問題; DROP VIEW IF EXISTS temp.要る入力;
DROP VIEW IF EXISTS temp.欄_要の重さ; DROP VIEW IF EXISTS temp.欄_要確認; DROP VIEW IF EXISTS temp.欄_対象外; DROP VIEW IF EXISTS temp.欄_空にする; DROP VIEW IF EXISTS temp.欄_行;
DROP TABLE IF EXISTS temp.欄_列; DROP TABLE IF EXISTS temp.欄_元; DROP TABLE IF EXISTS temp.欄_基; DROP TABLE IF EXISTS temp.欄_詳; DROP TABLE IF EXISTS temp.欄_テ; DROP TABLE IF EXISTS temp.欄_積;
CREATE TEMP VIEW 要る入力(名前) AS SELECT '' WHERE 0;
CREATE TEMP VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TEMP TABLE 欄_列(c INTEGER, 名 TEXT);
INSERT INTO 欄_列 VALUES (0, '基本設計'), (1, '詳細設計'), (2, 'コード'), (3, '単体テスト'), (4, '結合テスト'), (5, '総合テスト');

-- 表に ✕ を出す重さは 2(問い合わせ中)、3(承認のあとの変更)、4(抜け)
CREATE TEMP VIEW 欄_要の重さ(s) AS SELECT value FROM json_each('[0,1,2,3,4,5,6]') WHERE value BETWEEN 2 AND 4;
CREATE TEMP VIEW 欄_要確認(n) AS SELECT count(*) FROM 欄_入 r WHERE r.種 = '重さ' AND EXISTS (SELECT 1 FROM json_each(r.a) x WHERE x.value IN (SELECT s FROM 欄_要の重さ));
-- 読んだファイルが 1 本もない工程の列は、対象外
CREATE TEMP VIEW 欄_対象外(名) AS SELECT 名 FROM 欄_列 WHERE 名 NOT IN (SELECT a FROM 欄_入 WHERE 種 = '工程' AND b = '解析した' AND a IS NOT NULL) ORDER BY c;
-- 上流の工程が対象外の記載は、つなぐ先がないので、一覧に出さない
CREATE TEMP VIEW 欄_空にする(k) AS
  SELECT value FROM json_each('["詳細設計","結合テスト"]') WHERE EXISTS (SELECT 1 FROM 欄_入 WHERE 種 = '外' AND a = '基本設計')
  UNION ALL SELECT value FROM json_each('["コード","単体テスト"]') WHERE EXISTS (SELECT 1 FROM 欄_入 WHERE 種 = '外' AND a = '詳細設計');

-- 要件。「書かない」の承認は、入れた順の最初の 1 行を見る。承認の文の後ろの空白は、JavaScript の trimEnd と同じ字を除く
CREATE TEMP TABLE 欄_元 AS SELECT row_number() OVER (ORDER BY r.spec_no) AS i, r.spec_no AS no, r.status IS '有効' AS 有効, r.fp, substr(r.text, 1) AS text, substr(r.doc, 1) AS doc, r.line,
  n.rowid IS NOT NULL AS nd, n.rowid IS NOT NULL AND n.fp_at_approval IS r.fp AS nd合,
  rtrim('承認 ' || coalesce(substr(n.approved_at, 1), '') || ' ' || coalesce(substr(n.approved_by, 1), ''), char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279)) AS nd承認,
  (SELECT count(*) FROM req_basic_link l WHERE l.req = r.spec_no AND l.state = '有効') AS 基の数
  FROM requirement r LEFT JOIN no_downstream n ON n.rowid = (SELECT x.rowid FROM no_downstream x WHERE x.no = r.spec_no AND x.layer = '基本設計' ORDER BY x.rowid LIMIT 1);
CREATE INDEX temp.欄_元の番 ON 欄_元(i);
CREATE TEMP TABLE 欄_基 AS SELECT e.i, row_number() OVER (PARTITION BY e.i ORDER BY l.bd, l.rowid) AS b, l.bd, l.req_fp, l.bd_fp, l.approval_id, d.status, substr(d.doc, 1) AS doc, d.line, substr(d.text, 1) AS text, d.fp
  FROM 欄_元 e JOIN req_basic_link l ON l.req = e.no AND l.state = '有効' LEFT JOIN basic_design d ON d.spec_no = l.bd WHERE e.有効;
CREATE INDEX temp.欄_基の番 ON 欄_基(i, b);
CREATE TEMP TABLE 欄_詳 AS SELECT g.i, g.b, row_number() OVER (PARTITION BY g.i, g.b ORDER BY y.dd, y.rowid) AS d, g.bd, g.fp AS 上fp, g.text AS 上text,
  y.dd, y.bd_fp, y.dd_fp, y.approval_id, x.status, substr(x.doc, 1) AS doc, x.line, substr(x.text, 1) AS text, x.fp
  FROM 欄_基 g JOIN basic_detail_link y ON y.bd = g.bd AND y.state = '有効' LEFT JOIN detailed_design x ON x.spec_no = y.dd WHERE g.status IS '有効';
CREATE INDEX temp.欄_詳の番 ON 欄_詳(i, b);

-- 欄に積む行。並びは a(部分)、b(基本設計の順)、s、d(詳細設計の順)、t、n
CREATE TEMP TABLE 欄_積(i INTEGER, c INTEGER, a INTEGER, b INTEGER, s INTEGER, d INTEGER, t INTEGER, n INTEGER, x TEXT, y TEXT, z TEXT);
-- 今の文書にない要件
INSERT INTO 欄_積 SELECT i, c, 0, 0, 0, 0, 0, 0, no, CASE WHEN coalesce(doc, '') <> '' THEN doc || ' ' || coalesce(line, 'null') || ' 行' ELSE 'なし' END, 'この要件は、今の文書にない(文書から消えた仕様)' FROM 欄_元, 欄_列 WHERE NOT 有効;
-- 「下流を書かない」の承認
INSERT INTO 欄_積 SELECT i, c, 1, 0, 0, 0, 0, 0, no, nd承認, '書かないと承認済み' FROM 欄_元, 欄_列 WHERE 有効 AND nd合 AND 基の数 = 0 AND c < 5;
INSERT INTO 欄_積 SELECT i, 0, 1, 0, 0, 0, 0, 0, no, nd承認, '「書かない」と承認したあとに、要件の中身が変わった。承認は使わない' FROM 欄_元
  WHERE 有効 AND NOT (nd合 AND 基の数 = 0) AND nd AND NOT nd合;
-- 基本設計の行。中身は、今の中身に、承認のあとの変更(下流と上流)を続ける
INSERT INTO 欄_積 SELECT g.i, 0, 2, g.b, 0, 0, 0, 0, g.bd,
  CASE WHEN g.status IS NOT '有効' THEN 'なし' WHEN coalesce(g.doc, '') <> '' THEN g.doc || ' ' || coalesce(g.line, 'null') || ' 行' ELSE 'なし' END,
  CASE WHEN g.status IS NOT '有効' THEN g.bd || ' は、今の文書にない' ELSE coalesce(g.text, 'null')
    || CASE WHEN g.bd_fp IS g.fp THEN '' ELSE '(承認のあとに変わった。承認したときの中身: '
      || coalesce((SELECT coalesce(substr(v.text, 1), 'null') FROM entry_version v WHERE v.spec_no = g.bd AND v.fp = g.bd_fp ORDER BY v.run_id DESC LIMIT 1), '残っていない')
      || CASE WHEN coalesce(g.approval_id, 0) <> 0 AND p.approval_id IS NOT NULL
         THEN rtrim('。承認 ' || coalesce(substr(p.approved_at, 1), '') || ' ' || coalesce(substr(p.approved_by, 1), ''), char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279)) ELSE '' END || ')' END
    || CASE WHEN coalesce(g.req_fp, '') = '' OR g.req_fp IS e.fp THEN '' ELSE '(上流 ' || e.no || ' が承認のあとに変わった。承認したときの中身: '
      || coalesce((SELECT coalesce(substr(v.text, 1), 'null') FROM entry_version v WHERE v.spec_no = e.no AND v.fp = g.req_fp ORDER BY v.run_id DESC LIMIT 1), '残っていない')
      || '。今の中身: ' || coalesce(e.text, 'null') || ')' END END
  FROM 欄_基 g JOIN 欄_元 e ON e.i = g.i LEFT JOIN approval p ON p.approval_id = g.approval_id;
-- 詳細設計がない基本設計
INSERT INTO 欄_積 SELECT g.i, l.c, 2, g.b, 2, 0, 0, 0, g.bd,
  CASE WHEN n.rowid IS NOT NULL AND n.fp_at_approval IS g.fp THEN rtrim('承認 ' || coalesce(substr(n.approved_at, 1), '') || ' ' || coalesce(substr(n.approved_by, 1), ''), char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279)) ELSE 'なし' END,
  CASE WHEN n.rowid IS NOT NULL AND n.fp_at_approval IS g.fp THEN '書かないと承認済み' ELSE g.bd || ' の下流の詳細設計がない' END
  FROM 欄_基 g JOIN 欄_列 l ON l.c IN (1, 2, 3) LEFT JOIN no_downstream n ON n.rowid = (SELECT x.rowid FROM no_downstream x WHERE x.no = g.bd AND x.layer = '詳細設計' ORDER BY x.rowid LIMIT 1)
  WHERE g.status IS '有効' AND NOT EXISTS (SELECT 1 FROM 欄_詳 q WHERE q.i = g.i AND q.b = g.b);
-- 詳細設計の行
INSERT INTO 欄_積 SELECT g.i, 1, 2, g.b, 3, g.d, 0, 0, g.dd,
  CASE WHEN g.status IS NOT '有効' THEN 'なし' WHEN coalesce(g.doc, '') <> '' THEN g.doc || ' ' || coalesce(g.line, 'null') || ' 行' ELSE 'なし' END,
  CASE WHEN g.status IS NOT '有効' THEN g.dd || ' は、今の文書にない' ELSE coalesce(g.text, 'null')
    || CASE WHEN g.dd_fp IS g.fp THEN '' ELSE '(承認のあとに変わった。承認したときの中身: '
      || coalesce((SELECT coalesce(substr(v.text, 1), 'null') FROM entry_version v WHERE v.spec_no = g.dd AND v.fp = g.dd_fp ORDER BY v.run_id DESC LIMIT 1), '残っていない')
      || CASE WHEN coalesce(g.approval_id, 0) <> 0 AND p.approval_id IS NOT NULL
         THEN rtrim('。承認 ' || coalesce(substr(p.approved_at, 1), '') || ' ' || coalesce(substr(p.approved_by, 1), ''), char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279)) ELSE '' END || ')' END
    || CASE WHEN coalesce(g.bd_fp, '') = '' OR g.bd_fp IS g.上fp THEN '' ELSE '(上流 ' || g.bd || ' が承認のあとに変わった。承認したときの中身: '
      || coalesce((SELECT coalesce(substr(v.text, 1), 'null') FROM entry_version v WHERE v.spec_no = g.bd AND v.fp = g.bd_fp ORDER BY v.run_id DESC LIMIT 1), '残っていない')
      || '。今の中身: ' || coalesce(g.上text, 'null') || ')' END END
  FROM 欄_詳 g LEFT JOIN approval p ON p.approval_id = g.approval_id;
-- コードの行。関数がないときは、承認の合否で分ける
INSERT INTO 欄_積 SELECT g.i, 2, 2, g.b, 3, g.d, 1, 0, g.dd,
  CASE WHEN n.rowid IS NOT NULL AND n.fp_at_approval IS g.fp THEN rtrim('承認 ' || coalesce(substr(n.approved_at, 1), '') || ' ' || coalesce(substr(n.approved_by, 1), ''), char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279)) ELSE 'なし' END,
  CASE WHEN n.rowid IS NOT NULL AND n.fp_at_approval IS g.fp THEN '書かないと承認済み' ELSE g.dd || ' の番号を持つ関数がない' END
  FROM 欄_詳 g LEFT JOIN no_downstream n ON n.rowid = (SELECT x.rowid FROM no_downstream x WHERE x.no = g.dd AND x.layer = 'コード' ORDER BY x.rowid LIMIT 1)
  WHERE g.status IS '有効' AND NOT EXISTS (SELECT 1 FROM detail_code_link k WHERE k.dd = g.dd AND k.state = '有効');
INSERT INTO 欄_積 SELECT g.i, 2, 2, g.b, 3, g.d, 1, row_number() OVER (PARTITION BY g.i, g.b, g.d ORDER BY k.sym_key, k.rowid), g.dd,
  CASE WHEN coalesce(substr(m.file, 1), '') <> '' THEN substr(m.file, 1) || ' ' || coalesce(m.line, 'null') || ' 行' ELSE 'なし' END,
  CASE WHEN coalesce(substr(m.name, 1), '') <> '' THEN '関数 ' || substr(m.name, 1) || CASE WHEN m.fp IS NOT k.sym_fp THEN '(承認のあとに変わった)' ELSE '' END ELSE '関数が今のコードにない' END
  FROM 欄_詳 g JOIN detail_code_link k ON k.dd = g.dd AND k.state = '有効' LEFT JOIN code_symbol m ON m.sym_key = k.sym_key WHERE g.status IS '有効';
-- 下流の基本設計がない要件
INSERT INTO 欄_積 SELECT i, c, 3, 0, 0, 0, 0, 0, no, 'なし', CASE c WHEN 0 THEN no || ' の下流の基本設計がない' ELSE '上流の基本設計がないため、たどれない' END
  FROM 欄_元, 欄_列 WHERE 有効 AND 基の数 = 0 AND NOT nd合 AND c < 5;

-- テストの欄(単体、結合、総合)。番号を持つテスト、承認したつながり、どちらもないときの順
CREATE TEMP TABLE 欄_テ(i INTEGER, c INTEGER, a INTEGER, b INTEGER, s INTEGER, d INTEGER, t INTEGER, no TEXT, level TEXT, fp TEXT);
INSERT INTO 欄_テ SELECT i, 3, 2, b, 3, d, 2, dd, '単体', fp FROM 欄_詳 WHERE status IS '有効';
INSERT INTO 欄_テ SELECT i, 4, 2, b, 1, 0, 0, bd, '結合', fp FROM 欄_基 WHERE status IS '有効';
INSERT INTO 欄_テ SELECT i, 5, 4, 0, 0, 0, 0, no, '総合', fp FROM 欄_元 WHERE 有効;
INSERT INTO 欄_積 SELECT q.i, q.c, q.a, q.b, q.s, q.d, q.t, row_number() OVER (PARTITION BY q.rowid ORDER BY m.file, m.line, m.rowid), q.no, coalesce(substr(m.file, 1), 'null') || ' ' || coalesce(m.line, 'null') || ' 行', substr(m.name, 1)
  FROM 欄_テ q JOIN test_case m ON m.ref_no = q.no AND m.level = q.level;
INSERT INTO 欄_積 SELECT q.i, q.c, q.a, q.b, q.s, q.d, q.t, 1000000000 + row_number() OVER (PARTITION BY q.rowid ORDER BY k.test_key, k.rowid), q.no,
  CASE WHEN coalesce(substr(m.file, 1), '') <> '' THEN substr(m.file, 1) || ' ' || coalesce(m.line, 'null') || ' 行' ELSE 'なし' END,
  coalesce(substr(m.name, 1), 'テストが今の文書にない') || CASE WHEN coalesce(substr(m.name, 1), '') = '' OR m.fp IS NOT k.test_fp OR k.spec_fp IS NOT q.fp THEN '(承認のあとに変わった)' ELSE '(承認した)' END
  FROM 欄_テ q JOIN test_link k ON k.spec_no = q.no AND k.level = q.level AND k.state = '有効' LEFT JOIN test_case m ON m.test_key = k.test_key;
INSERT INTO 欄_積 SELECT q.i, q.c, q.a, q.b, q.s, q.d, q.t, 0, q.no,
  CASE WHEN n.rowid IS NOT NULL AND n.fp_at_approval IS q.fp THEN rtrim('承認 ' || coalesce(substr(n.approved_at, 1), '') || ' ' || coalesce(substr(n.approved_by, 1), ''), char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279)) ELSE 'なし' END,
  CASE WHEN n.rowid IS NOT NULL AND n.fp_at_approval IS q.fp THEN '書かないと承認済み' ELSE q.no || ' の番号を持つ' || q.level || 'テストがない' END
  FROM 欄_テ q LEFT JOIN no_downstream n ON n.rowid = (SELECT x.rowid FROM no_downstream x WHERE x.no = q.no AND x.layer = q.level || 'テスト' ORDER BY x.rowid LIMIT 1)
  WHERE NOT EXISTS (SELECT 1 FROM test_case m WHERE m.ref_no = q.no AND m.level = q.level)
    AND NOT EXISTS (SELECT 1 FROM test_link k WHERE k.spec_no = q.no AND k.level = q.level AND k.state = '有効');

-- 対象外の列は、ほかの中身を出さず、対象外の 1 行だけにする
DELETE FROM 欄_積 WHERE c IN (SELECT c FROM 欄_列 WHERE 名 IN (SELECT a FROM 欄_入 WHERE 種 = '外'));
INSERT INTO 欄_積 SELECT i, c, 5, 0, 0, 0, 0, 0, no, 'なし', 'この工程のファイルがないため、対象外' FROM 欄_元, 欄_列 WHERE 名 IN (SELECT a FROM 欄_入 WHERE 種 = '外');
-- 問い合わせ中。「同じ仕様か」は工程の抜けではないので、置く列が対象外のときは、対象外でない最初の列に出し、ほかの種類は出さない
INSERT INTO 欄_積 SELECT e.i, CASE WHEN l.名 IN (SELECT a FROM 欄_入 WHERE 種 = '外') THEN (SELECT min(c) FROM 欄_列 WHERE 名 NOT IN (SELECT a FROM 欄_入 WHERE 種 = '外')) ELSE l.c END,
  6, l.c, 0, 0, 0, p.pending_id, e.no, 'なし', '問い合わせ中(' || substr(p.kind, 1) || '): ' || coalesce(substr(p.question, 1), '')
  FROM pending p JOIN 欄_元 e ON e.no = p.req JOIN 欄_列 l ON l.名 = p.col
  WHERE e.有効 AND (l.名 NOT IN (SELECT a FROM 欄_入 WHERE 種 = '外')
    OR (p.kind = '同じ仕様か' AND EXISTS (SELECT 1 FROM 欄_列 x WHERE x.名 NOT IN (SELECT a FROM 欄_入 WHERE 種 = '外'))));

CREATE TEMP VIEW 欄_行(i, c, x, y, z) AS SELECT i, c, x, y, z FROM 欄_積 ORDER BY i, c, a, b, s, d, t, n;
