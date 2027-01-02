-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ compare-drafts.sql
-- 書く中身のフォルダの下書きを、プロジェクトの今のファイルと比べ、書くファイルの一覧、上書きするファイルの一覧、中身が同じファイルの一覧を出す。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/compare-drafts.sql 下書き:=<書く中身のフォルダ> 先:=<プロジェクトのフォルダ>
-- 終了コード: 0 は上書きするファイルがない。1 はファイルを読めない。2 は引数の誤り。3 は書くものがない。4 は中身が違う既存のファイルがある。5 は下書きが 0 件
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '下書き'), '') AS d, ifnull((SELECT 値 FROM 値 WHERE 名前 = '先'), '') AS p, 解く('.') || '/' AS cwd;
-- 相対の指定は、相対のまま「.」と「..」を畳んで出す
CREATE VIEW 形(d, p) AS SELECT
  CASE WHEN substr(d, 1, 1) <> '/' AND substr(解く(d), 1, length(cwd)) = cwd THEN substr(解く(d), length(cwd) + 1) ELSE 解く(d) END,
  CASE WHEN substr(p, 1, 1) <> '/' AND substr(解く(p), 1, length(cwd)) = cwd THEN substr(解く(p), length(cwd) + 1) ELSE 解く(p) END FROM v;
CREATE TABLE 下書き一覧 AS SELECT j.value AS rel, 形.d || '/' || j.value AS a, 形.p || '/' || j.value AS b
  FROM v, 形, json_each(CASE WHEN v.p <> '' AND フォルダか(v.d) THEN 一覧(v.d, 1) ELSE '[]' END) j
  WHERE ファイルか(形.d || '/' || j.value) AND NOT リンクか(形.d || '/' || j.value);
CREATE TABLE 行 AS SELECT *, 在るか(b) AS 有, ifnull(ハッシュ(a) = ハッシュ(b), 0) AS 同じ FROM 下書き一覧;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 2 つない。', '書く中身のフォルダとプロジェクトのフォルダを渡す。', 2 FROM v WHERE d = '' OR p = ''
  UNION ALL SELECT d, '処理の途中で止まった(' || d || ' がフォルダでないか、ない)。', '一時フォルダとプロジェクトのフォルダを読めるかを確かめてから、もう一度実行する。', 1 FROM v WHERE d <> '' AND p <> '' AND NOT フォルダか(d)
  UNION ALL SELECT a, '処理の途中で止まった(' || a || ' か ' || b || ' を読めない)。', '一時フォルダとプロジェクトのフォルダを読めるかを確かめてから、もう一度実行する。', 1 FROM 行 WHERE 有 AND (ハッシュ(a) IS NULL OR ハッシュ(b) IS NULL)
  UNION ALL SELECT d, d || ' に下書きがない。', 'スキルをもう一度最初から実行する。', 5 FROM v WHERE d <> '' AND p <> '' AND フォルダか(d) AND NOT EXISTS(SELECT 1 FROM 行);
CREATE VIEW 出す物(名前, 中身)
  AS SELECT '表示', json_array(json_object(
    '書く一覧', json((SELECT json_group_array(json_object('書く先', b, '一時フォルダの中のパス', a, '既にあるか', json(CASE WHEN 有 THEN 'true' ELSE 'false' END))) FROM (SELECT * FROM 行 WHERE NOT 同じ ORDER BY rel))),
    '上書きするファイル', json((SELECT json_group_array(rel) FROM (SELECT rel FROM 行 WHERE 有 AND NOT 同じ ORDER BY rel))),
    '変更なし', json((SELECT json_group_array(rel) FROM (SELECT rel FROM 行 WHERE 同じ ORDER BY rel)))))
  UNION ALL SELECT '終了', CASE WHEN EXISTS(SELECT 1 FROM 行 WHERE 有 AND NOT 同じ) THEN '4' WHEN EXISTS(SELECT 1 FROM 行 WHERE NOT 同じ) THEN '0' ELSE '3' END;
-- ■ detect-project-kinds.sql
-- 対象プロジェクトの拡張子と package.json から、画面のファイルの種類(css、scss、html、jsx-tsx)の件数と、Tailwind の版と entry の CSS と、すでにインストールしてあるパッケージの版を決め、検出結果の JSON を書く
-- 除くフォルダ(node_modules、.git、dist、build、.next、out、coverage、.design-md-lint、.claude)の下とリンクは数えない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/detect-project-kinds.sql プロジェクト:=<プロジェクトのフォルダ> 出力:=<検出結果の JSON を書くパス>
-- 終了: 0 は決めた。1 はプロジェクトのフォルダがないか、DESIGN.md がないか、package.json かファイルを読めないか、結果の JSON が形に合わないか書けない。2 は引数の誤り
-- 読めないフォルダ: {"終了": 1, "理由": "処理の途中で止まった({コード}: {道})。", "次": "理由の行のファイルとフォルダを読めるかと、package.json が JSON の形かを確かめてから、もう一度実行する。"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数(渡し, 出) AS SELECT a.値, b.値 FROM 値 a, 値 b WHERE a.名前 = 'プロジェクト' AND b.名前 = '出力' AND b.値 <> '';
CREATE VIEW 根(r) AS SELECT 解く(渡し) FROM 引数 WHERE 渡し <> '' AND フォルダか(渡し);
CREATE VIEW ファイルの道(f) AS
  WITH RECURSIVE t(道, 深い) AS (
    SELECT r, 1 FROM 根
    UNION ALL SELECT つなぐ(t.道, j.value), フォルダか(つなぐ(t.道, j.value)) FROM t, json_each(一覧(t.道, 0)) j
      WHERE t.深い AND NOT リンクか(つなぐ(t.道, j.value))
        AND NOT (フォルダか(つなぐ(t.道, j.value)) AND j.value IN ('node_modules', '.git', 'dist', 'build', '.next', 'out', 'coverage', '.design-md-lint', '.claude')))
  SELECT 道 FROM t WHERE NOT 深い AND ファイルか(道);
CREATE VIEW 種(名前) AS SELECT CASE
    WHEN lower(名前(f)) GLOB '?*.css' THEN 'css' WHEN lower(名前(f)) GLOB '?*.scss' THEN 'scss'
    WHEN lower(名前(f)) GLOB '?*.html' OR lower(名前(f)) GLOB '?*.htm' THEN 'html'
    WHEN lower(名前(f)) GLOB '?*.jsx' OR lower(名前(f)) GLOB '?*.tsx' THEN 'jsx-tsx' END FROM ファイルの道;
CREATE VIEW 数え(名前, 件数) AS SELECT 名前, count(*) FROM 種 WHERE 名前 IS NOT NULL GROUP BY 名前;
CREATE VIEW 包(道, v) AS SELECT つなぐ(r, 'package.json'), 読み解く(全文(つなぐ(r, 'package.json'))) FROM 根 WHERE 在るか(つなぐ(r, 'package.json'));
CREATE VIEW 依存(組, i, k, v) AS
  SELECT 0, row_number() OVER (), j.key, j.value FROM 包, json_each(包.v, '$.dependencies') j
  UNION ALL SELECT 1, row_number() OVER (), j.key, j.value FROM 包, json_each(包.v, '$.devDependencies') j;
-- dependencies の順に並べ、同じ名前は devDependencies の版にする
CREATE VIEW 版一覧(k, v, 順) AS SELECT k, COALESCE((SELECT v FROM 依存 d WHERE d.組 = 1 AND d.k = a.k), v), 組 * 1000000 + i FROM 依存 a
  WHERE 組 = 0 OR NOT EXISTS (SELECT 1 FROM 依存 d WHERE d.組 = 0 AND d.k = a.k);
CREATE VIEW 版(版) AS SELECT iif(COALESCE((SELECT v FROM 版一覧 WHERE k = 'tailwindcss'), '') IN ('', 0), 'なし',
  COALESCE(全部の語('\d+', CAST((SELECT v FROM 版一覧 WHERE k = 'tailwindcss') AS TEXT)) ->> 0, ''));
CREATE VIEW 入口(f) AS SELECT MIN(f) FROM ファイルの道, 版 WHERE 版.版 = '4' AND f GLOB '*.css' AND regexp('@import\s+["'']tailwindcss["'']', 全文(f));
CREATE VIEW 対応外(理由) AS
  SELECT 'Tailwind v4 を使わない JSX と TSX は、違反を確かめた組がない' FROM 版 WHERE 版 <> '4' AND EXISTS (SELECT 1 FROM 数え WHERE 名前 = 'jsx-tsx')
  UNION ALL SELECT '@import "tailwindcss" を持つ CSS(entry の CSS)が見つからない' FROM 版, 入口 WHERE 版 = '4' AND 入口.f IS NULL AND EXISTS (SELECT 1 FROM 数え WHERE 名前 = 'jsx-tsx');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 2 つない。', '対象プロジェクトのフォルダと、検出結果の JSON を書くパスを渡す。', 2 WHERE NOT EXISTS (SELECT 1 FROM 引数)
  UNION ALL SELECT 渡し, 渡し || ' がフォルダでない。', '対象プロジェクトのフォルダのパスを確かめてから、もう一度実行する。', 1 FROM 引数 WHERE NOT EXISTS (SELECT 1 FROM 根)
  UNION ALL SELECT 道, '処理の途中で止まった(' || 道 || ' を JSON として読めない' || coalesce('。' || JSONの誤り(道), '') || ')。', '理由の行のファイルとフォルダを読めるかと、package.json が JSON の形かを確かめてから、もう一度実行する。', 1 FROM 包 WHERE v IS NULL OR v = 'null'
  -- entry の CSS より前の CSS を読めないときは、候補を飛ばさずに止める
  UNION ALL SELECT f, '処理の途中で止まった(' || f || ' を読めない)。', '理由の行のファイルとフォルダを読めるかと、package.json が JSON の形かを確かめてから、もう一度実行する。', 1
    FROM ファイルの道, 版 WHERE 版.版 = '4' AND f GLOB '*.css' AND 全文(f) IS NULL AND f < COALESCE((SELECT f FROM 入口), char(1114111))
  UNION ALL SELECT r, r || '/DESIGN.md がない。', 'DESIGN.md を、スキル generating-design-md-and-system-html で作ってから、もう一度実行する。', 1 FROM 根 WHERE NOT 在るか(つなぐ(r, 'DESIGN.md'))
  -- 書き先のフォルダがないときは、作らずに止める
  UNION ALL SELECT 出, '処理の途中で止まった(' || 出 || ' の書き先のフォルダがない)。', '理由の行のファイルとフォルダを読めるかと、package.json が JSON の形かを確かめてから、もう一度実行する。', 1 FROM 引数, 根
    WHERE length(出) > length(名前(出)) AND NOT フォルダか(substr(出, 1, length(出) - length(名前(出))));
CREATE VIEW 結果(v) AS SELECT json_object(
  'プロジェクト', r, 'DESIGN.md', json(iif(在るか(つなぐ(r, 'DESIGN.md')), 'true', 'false')),
  '種類', json((SELECT json_group_array(json_object('名前', 名前, '件数', 件数) ORDER BY 名前) FROM 数え)),
  'tailwind', json_object('版', (SELECT 版 FROM 版), 'entryのCSS', (SELECT substr(f, length(rtrim(根.r, '/')) + 2) FROM 入口)),
  '対応外', json((SELECT json_group_array(json_object('種類', 'jsx-tsx', '理由', 理由)) FROM 対応外)),
  'すでにあるパッケージ', json((SELECT json_group_object(k, v ORDER BY 順) FROM 版一覧))) FROM 根;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 出, 'json', json((SELECT v FROM 結果)), '形', '../references/検出結果.schema.json')) FROM 引数
  UNION ALL SELECT '形の外れ', json_object('理由', '書くファイル {先} の JSON(検出結果)が形のファイルに合わない({最初})。', '次', '外れの箇所を確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '処理の途中で止まった({先} を書けない)。', '次', '理由の行のファイルとフォルダを読めるかと、package.json が JSON の形かを確かめてから、もう一度実行する。', '終了', 1);
-- ■ extract-design-tokens.sql
-- DESIGN.md の front matter の値(colors、rounded、spacing、typography の fontSize)と、本文の規則の塊(番号、見出しの行、重さ、確かめる場所)を JSON にし、確かめる場所に「コード」を持つ規則を候補にする
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/extract-design-tokens.sql 設計:=<DESIGN.md のパス> 出力:=<値と規則の JSON を書くパス>
-- 終了: 0 は読めた。1 は front matter がないか、結果の JSON が形に合わない(例: 値が空のトークンがある)か、書けない。2 は引数の誤りか、読めないファイル
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数(f, 出) AS SELECT a.値, b.値 FROM 値 a, 値 b WHERE a.名前 = '設計' AND b.名前 = '出力' AND b.値 <> '';
-- 行は表にする。ビューにすると、行を 1 つ見るたびに DESIGN.md の全文を分け直し、数百行の DESIGN.md でメモリを使い切る
CREATE TABLE 行(i INTEGER PRIMARY KEY, s TEXT);
INSERT INTO 行 SELECT CAST(j.key AS INTEGER), j.value FROM 引数, json_each(分ける(全文(引数.f), '\n')) j WHERE 全文(引数.f) IS NOT NULL;
-- front matter は、先頭の --- から、字がちょうど --- の次の行まで
CREATE VIEW 終(e) AS SELECT MIN(i) FROM 行 WHERE i >= 1 AND s = '---' AND EXISTS (SELECT 1 FROM 行 WHERE i = 0 AND 刈る(s) = '---');
-- 「キー: 値」の行。字下げは、行の頭の空白の数。値の中にもコロンと # があるので、最初のコロンだけで分ける
CREATE VIEW 対(i, 字下げ, k0, v0) AS
  SELECT i, length(s) - length(刈る(s || 'x')) + 1, substr(t, 1, instr(t, ':') - 1), 刈る(substr(t, instr(t, ':') + 1))
  FROM (SELECT i, s, 刈る(s) AS t FROM 行, 終 WHERE i >= 1 AND i < e) WHERE instr(t, ':') > 1 AND substr(t, 1, 1) <> '#';
-- 引用符で囲んでも囲まなくても同じ値なので、両端の同じ引用符を除く
CREATE VIEW 外1(i, 字下げ, k, v, 子) AS SELECT i, 字下げ,
  iif(length(刈る(k0)) > 1 AND 刈る(k0) GLOB '"*"', substr(刈る(k0), 2, length(刈る(k0)) - 2), 刈る(k0)),
  iif(length(v0) > 1 AND v0 GLOB '"*"', substr(v0, 2, length(v0) - 2), v0), v0 = '' FROM 対;
CREATE VIEW 外(i, 字下げ, k, v, 子) AS SELECT i, 字下げ, iif(length(k) > 1 AND k GLOB '''*''', substr(k, 2, length(k) - 2), k), iif(length(v) > 1 AND v GLOB '''*''', substr(v, 2, length(v) - 2), v), 子 FROM 外1;
-- 親は、あとの行がどれもより深い字下げを保っている、いちばん近い値のない行(なければ 0 段目の -1)
CREATE VIEW 木(i, 親, k, v, 子) AS SELECT c.i, COALESCE((SELECT MAX(p.i) FROM 外 p WHERE p.子 AND p.i < c.i
    AND NOT EXISTS (SELECT 1 FROM 外 q WHERE q.i > p.i AND q.i <= c.i AND q.字下げ <= p.字下げ)), -1), c.k, c.v, c.子 FROM 外 c;
-- 同じ親の同じ名前は、あとの行が勝ち、並びは最初の行の位置にする
CREATE VIEW 欄(親, k, i, 順) AS SELECT 親, k, MAX(i), MIN(i) FROM 木 GROUP BY 親, k;
CREATE VIEW 中(名, p) AS SELECT 欄.k, 欄.i FROM 欄 JOIN 木 ON 木.i = 欄.i WHERE 欄.親 = -1 AND 木.子;
CREATE VIEW 組(名, v) AS SELECT n.value, (SELECT json_group_object(a.k, t.v ORDER BY a.順) FROM 中 JOIN 欄 a ON a.親 = 中.p JOIN 木 t ON t.i = a.i WHERE 中.名 = n.value AND NOT t.子)
  FROM json_each('["colors","rounded","spacing"]') n;
CREATE VIEW 字の大きさ(v) AS SELECT json_group_object(a.k, json(iif(f.子, '{}', json_quote(f.v))) ORDER BY a.順)
  FROM 中 JOIN 欄 a ON a.親 = 中.p JOIN 木 t ON t.i = a.i AND t.子 JOIN 欄 b ON b.親 = a.i AND b.k = 'fontSize' JOIN 木 f ON f.i = b.i
  WHERE 中.名 = 'typography' AND (f.子 OR f.v <> '');
-- 規則の塊の始まりと終わり。「頭の語-2 桁以上の番号: 規則の文」の見出しで始まり、次の見出しで終わる。消した規則は数えない
CREATE VIEW 境(i, 番号, s) AS SELECT i, iif(substr(s, instr(s, ': ') + 2) GLOB '(消した規則)*', NULL, 全部の語('^### ([A-Za-z]+-\d{2,}): (?=.+$)', s) ->> 0), s
  FROM 行, 終 WHERE i > e AND (regexp('^### [A-Za-z]+-\d{2,}: .+$', s) OR regexp('^##? ', s));
CREATE VIEW 塊(i, 番号, s, 次) AS SELECT i, 番号, s, COALESCE((SELECT MIN(i) FROM 境 n WHERE n.i > 境.i), 1e9) FROM 境;
CREATE VIEW 規(i, 番号, s, 重さ, 場所) AS SELECT i, 番号, s,
  COALESCE((SELECT 刈る(substr(r.s, length('- 重さ: ') + 1)) FROM 行 r WHERE r.i > 塊.i AND r.i < 塊.次 AND regexp('^- 重さ: .+$', r.s) ORDER BY r.i DESC LIMIT 1), 'なし'),
  COALESCE((SELECT 刈る(substr(r.s, length('- 確かめる場所: ') + 1)) FROM 行 r WHERE r.i > 塊.i AND r.i < 塊.次 AND regexp('^- 確かめる場所: .+$', r.s) ORDER BY r.i DESC LIMIT 1), 'なし')
  FROM 塊 WHERE 番号 IS NOT NULL;
CREATE VIEW 結果(v) AS SELECT json_object(
  'トークン', json_object('colors', json((SELECT v FROM 組 WHERE 名 = 'colors')), 'rounded', json((SELECT v FROM 組 WHERE 名 = 'rounded')), 'spacing', json((SELECT v FROM 組 WHERE 名 = 'spacing')), 'fontSize', json((SELECT v FROM 字の大きさ))),
  '規則', json((SELECT json_group_array(json_object('番号', 番号, '見出し', s, '行', i + 1, '重さ', 重さ, '確かめる場所', 場所, '候補', json(iif(instr(場所, 'コード'), 'true', 'false'))) ORDER BY i) FROM 規)));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 2 つない。', 'DESIGN.md のパスと、値と規則の JSON を書くパスを渡す。', 2 WHERE NOT EXISTS (SELECT 1 FROM 引数)
  UNION ALL SELECT f, f || ' を読めない。', 'DESIGN.md のパスと、読む権限があるかを確かめてから、もう一度実行する。', 2 FROM 引数 WHERE 全文(f) IS NULL
  UNION ALL SELECT f, f || ' が front matter(先頭の --- から次の --- まで)を持たない。', 'DESIGN.md を、スキル generating-design-md-and-system-html で作り直してから、もう一度実行する。', 1 FROM 引数 WHERE 全文(f) IS NOT NULL AND (SELECT e FROM 終) IS NULL;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 出, 'json', json((SELECT v FROM 結果)), '形', '../references/値.schema.json')) FROM 引数
  UNION ALL SELECT '形の外れ', json_object('理由', '書くファイル {先} の JSON(値)が形のファイルに合わない({最初})。', '次', '外れの箇所を確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '処理の途中で止まった({先} を書けない)。', '次', 'DESIGN.md を読めるかを確かめてから、もう一度実行する。', '終了', 1);
-- ■ generate-lint-config.sql
-- DESIGN.md の値と、lint の計画と、規則の仕分け結果から、プロジェクトの .design-md-lint/ に書く lint の設定と、hook が呼ぶ検査のスクリプトの下書きを作る
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/generate-lint-config.sql --形 値=../references/値.schema.json --形 計画=../references/lintの計画.schema.json --形 仕分け=../references/規則の仕分け結果.schema.json 値=<値と規則の JSON> 計画=<lint の計画の JSON> 仕分け=<規則の仕分け結果の JSON か -> 出力:=<書く中身のフォルダ>
-- 終了: 0 は書いた。1 は入力の JSON を読めないか、入力か書く JSON が形のファイルに合わないか、書けない。2 は引数の誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 値表(v) AS SELECT 中身 FROM ファイル WHERE 名前 = '値';
CREATE VIEW 計(v) AS SELECT 中身 FROM ファイル WHERE 名前 = '計画';
CREATE VIEW 出(d) AS SELECT 値 || '/.design-md-lint/' FROM 値 WHERE 名前 = '出力' AND 値 <> '';
CREATE VIEW 雛(d) AS SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ';
CREATE VIEW ある(k) AS SELECT n.value FROM 値表, json_each('["colors","rounded","spacing","fontSize"]') n WHERE EXISTS (SELECT 1 FROM json_each(値表.v, '$.トークン.' || n.value));
CREATE VIEW 使うパッケージ(名, 種類) AS SELECT j.value ->> '名前', j.value ->> '種類' FROM 計, json_each(計.v, '$.ツール') j ORDER BY CAST(j.key AS INTEGER);
CREATE VIEW 写す(はい) AS SELECT EXISTS (SELECT 1 FROM ファイル, json_each(ファイル.中身, '$.規則') j WHERE ファイル.名前 = '仕分け' AND j.value ->> '写し先' = 'inline-style' AND j.value ->> '答え' = 'はい');
-- 許す値は、トークンの値(正規表現の記号は字として扱う)、変数の参照、性質ごとの決まった語。同じ物は先の 1 つにして「|」でつなぐ
CREATE VIEW 語(k, 組, i, w) AS
  SELECT a.k, 0, row_number() OVER (), replace(逃がす(j.value), '/', '\/') FROM ある a, 値表, json_each(値表.v, '$.トークン.' || a.k) j
  UNION ALL SELECT k, 1, 0, 'var\(--[^)]*\)' FROM ある
  UNION ALL SELECT e.key, 2, CAST(x.key AS INTEGER), x.value
    FROM json_each('{"colors":["transparent","currentcolor","inherit","initial","unset"],"rounded":["0","50%","100%","inherit","initial","unset"],"spacing":["0","auto","inherit","initial","unset"],"fontSize":["inherit","initial","unset"]}') e, json_each(e.value) x;
CREATE VIEW 並び(k, a) AS SELECT k, group_concat(w, '|' ORDER BY 順) FROM (SELECT k, w, MIN(組 * 1000000 + i) AS 順 FROM 語 GROUP BY k, w) GROUP BY k;
CREATE VIEW 規則行(順, 性質, 式) AS
  SELECT 1, '/^(color|background-color|border(-(top|right|bottom|left))?-color|outline-color|fill|stroke|text-decoration-color|caret-color)$/', '/^(?:' || a || ')$/i' FROM 並び WHERE k = 'colors' AND k IN (SELECT k FROM ある)
  UNION ALL SELECT 2, '/^border(-(top|bottom)-(left|right))?-radius$/', '/^(?:' || a || ')(?:\s+(?:' || a || '))*$/i' FROM 並び WHERE k = 'rounded' AND k IN (SELECT k FROM ある)
  UNION ALL SELECT 3, '/^(padding|margin)(-(top|right|bottom|left|block|inline)(-(start|end))?)?$|^(row-|column-)?gap$/', '/^(?:' || a || ')(?:\s+(?:' || a || '))*$/i' FROM 並び WHERE k = 'spacing' AND k IN (SELECT k FROM ある)
  UNION ALL SELECT 4, 'font-size', '/^(?:' || a || ')$/i' FROM 並び WHERE k = 'fontSize' AND k IN (SELECT k FROM ある);
-- 任意値の禁止。角括弧の値だけを止め、@theme の名前のクラスは通す
CREATE VIEW 禁止(順, v) AS SELECT n.順, json_object('pattern', n.p, 'message', n.m) FROM (
  SELECT 1 AS 順, 'colors' AS k, '^[a-z-]+-\[(#|rgb|hsl|oklch|color:)' AS p, '色の任意値は使わず、DESIGN.md の colors の値(@theme の色)を使う' AS m
  UNION ALL SELECT 2, 'rounded', '^rounded(-[a-z]{1,2})?-\[', '角の丸みの任意値は使わず、DESIGN.md の rounded の値を使う'
  UNION ALL SELECT 3, 'spacing', '^-?(p|m)[trblxyse]?-\[|^gap(-[xy])?-\[|^space-[xy]-\[', '余白の任意値は使わず、DESIGN.md の spacing の値を使う'
  UNION ALL SELECT 4, 'fontSize', '^text-\[\d', '文字の大きさの任意値は使わず、DESIGN.md の typography の fontSize の値を使う') n WHERE n.k IN (SELECT k FROM ある);
-- 識別はツールの名前、番号は通し番号
CREATE VIEW 載せる(順, 識別, 拡張子, 規則) AS
  SELECT 1, 'stylelint', (SELECT json_group_array(e ORDER BY i, n) FROM (
      SELECT CAST(j.key AS INTEGER) AS i, 0 AS n, j.value AS e FROM (SELECT 種類 FROM 使うパッケージ WHERE 名 = 'stylelint' LIMIT 1) t, json_each(t.種類) j
      UNION ALL SELECT CAST(j.key AS INTEGER), 1, 'htm' FROM (SELECT 種類 FROM 使うパッケージ WHERE 名 = 'stylelint' LIMIT 1) t, json_each(t.種類) j WHERE j.value = 'html')),
    '["declaration-property-value-allowed-list"]' WHERE EXISTS (SELECT 1 FROM 使うパッケージ WHERE 名 = 'stylelint')
  UNION ALL SELECT 2, 'htmlhint', '["html","htm"]', '["inline-style-disabled"]' FROM 写す WHERE はい AND EXISTS (SELECT 1 FROM 使うパッケージ WHERE 名 = 'htmlhint')
  UNION ALL SELECT 3, 'eslint', '["jsx","tsx"]', '["better-tailwindcss/no-restricted-classes"]' WHERE EXISTS (SELECT 1 FROM 使うパッケージ WHERE 名 = 'eslint');
CREATE VIEW 書く物(順, v) AS
  SELECT 1, json_object('先', d || 'stylelint.config.mjs', '中身', 'export default ' || json_pretty(json_object('rules', json_object('declaration-property-value-allowed-list',
      json((SELECT json_group_object(性質, json_array(式) ORDER BY 順) FROM 規則行)))), '  ') || ';' || char(10))
    FROM 出 WHERE EXISTS (SELECT 1 FROM 使うパッケージ WHERE 名 = 'stylelint')
  UNION ALL SELECT 2, json_object('先', d || 'htmlhint.json', '中身', json_pretty('{"inline-style-disabled":true}', '  ') || char(10))
    FROM 出, 写す WHERE はい AND EXISTS (SELECT 1 FROM 使うパッケージ WHERE 名 = 'htmlhint')
  UNION ALL SELECT 3, json_object('先', 出.d || 'eslint.config.mjs', '中身', replace(replace(全文(雛.d || '/assets/eslint.config.template.mjs'),
      '''<entry の CSS>''', json_quote((SELECT v ->> '$.tailwind.entryのCSS' FROM 計))),
      '[''<止めるクラスの一覧>'']', json_pretty((SELECT json_group_array(json(v) ORDER BY 順) FROM 禁止), '  ')))
    FROM 出, 雛 WHERE EXISTS (SELECT 1 FROM 使うパッケージ WHERE 名 = 'eslint')
  UNION ALL SELECT 4, json_object('先', d || 'runner.json', '中身', json_pretty(json_object('ツール', json((SELECT json_group_array(json_object('識別', 識別, '番号', printf('T%03d', n), '拡張子', json(拡張子), '規則', json(規則)) ORDER BY n)
      FROM (SELECT *, row_number() OVER (ORDER BY 順) AS n FROM 載せる)))), '  ') || char(10), '形', '../references/runner.schema.json') FROM 出
  -- 検査のスクリプトは、スキルのないプロジェクトの中で runner.json を読むので、同じ形のファイルをそばに置く
  UNION ALL SELECT 5, json_object('先', 出.d || 'runner.schema.json', '元', 雛.d || '/references/runner.schema.json') FROM 出, 雛
  UNION ALL SELECT 6, json_object('先', 出.d || 'check-file.mjs', '元', 雛.d || '/assets/check-file.template.mjs') FROM 出, 雛;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 4 つない。', '値と規則の JSON、lint の計画の JSON、規則の仕分け結果の JSON(なければ -)、書く中身のフォルダを渡す。', 2
    WHERE NOT EXISTS (SELECT 1 FROM 出) OR NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '値のパス') OR NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '計画のパス')
  UNION ALL SELECT 値, 値 || ' を JSON として読めない。', 'スキルをもう一度最初から実行する。', 1 FROM 値 WHERE 名前 IN ('値の誤り', '計画の誤り', '仕分けの誤り');
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', (SELECT json_group_array(json(v) ORDER BY 順) FROM 書く物)
  UNION ALL SELECT '形の外れ', json_object('理由', '書くファイル {先} が形のファイル {形} に合わない({最初})。', '次', 'スキルをもう一度最初から実行する。', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '処理の途中で止まった({先} を書けない)。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する。', '終了', 1);
-- ■ make-report.sql
-- 導入の結果の報告の文を出す。使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/make-report.sql --形 値=../references/値.schema.json --形 計画=../references/lintの計画.schema.json --形 仕分け=../references/規則の仕分け結果.schema.json --形 登録=../references/登録結果.schema.json --形 確かめ=../references/確かめ結果.schema.json 値=<JSON> 計画=<JSON> 仕分け=<JSON か -> 登録=<JSON> 確かめ=<JSON>
-- 案内: {"読めない": "スキルをもう一度最初から実行する。", "形": "外れの箇所を確かめてから、もう一度実行する。"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW f AS SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '値') AS t, (SELECT 中身 FROM ファイル WHERE 名前 = '計画') AS p, (SELECT 中身 FROM ファイル WHERE 名前 = '仕分け') AS m,
  (SELECT 中身 FROM ファイル WHERE 名前 = '登録') AS r, (SELECT 中身 FROM ファイル WHERE 名前 = '確かめ') AS v;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数が 5 つない。', '値、lint の計画、規則の仕分け結果(なければ -)、登録結果、確かめ結果の JSON を渡す。', 2 FROM f WHERE t IS NULL OR p IS NULL OR r IS NULL OR v IS NULL;
CREATE VIEW 仕分けの行 AS SELECT CAST(j.key AS INTEGER) AS i, j.value ->> '規則の番号' AS 番号, j.value ->> '答え' AS 答え, j.value ->> '根拠' AS 根拠, j.value ->> '写し先' AS 写し先 FROM f, json_each(f.m, '$."規則"') j;
CREATE VIEW 規則 AS SELECT CAST(j.key AS INTEGER) AS i, j.value ->> '番号' AS 番号, j.value ->> '確かめる場所' AS 場所, ifnull(j.value ->> '候補', 0) AS 候補 FROM f, json_each(f.t, '$."規則"') j;
CREATE VIEW 写せない(組, i, 文) AS
  SELECT 0, r.i, '- ' || r.番号 || '(' || CASE WHEN m.番号 IS NULL THEN '規則の仕分け結果がない' ELSE '答え: ' || m.答え || '。' || m.根拠 END || ')' FROM 規則 r
    LEFT JOIN 仕分けの行 m ON m.i = (SELECT min(i) FROM 仕分けの行 WHERE 番号 = r.番号) WHERE r.候補 AND ifnull(m.答え, '') <> 'はい'
  UNION ALL SELECT 1, min(i), '- ' || group_concat(番号, '、' ORDER BY i) || '(確かめる場所が「' || 場所 || '」で、コードでは確かめられない)' FROM 規則 WHERE NOT 候補 GROUP BY 場所;
CREATE VIEW 件数 AS SELECT (SELECT count(*) FROM 規則 r WHERE NOT 候補 OR ifnull((SELECT 答え FROM 仕分けの行 WHERE 番号 = r.番号 ORDER BY i LIMIT 1), '') <> 'はい') AS 写せない, (SELECT count(*) FROM 仕分けの行 WHERE 答え = 'はい') AS 写した;
CREATE VIEW 行(a, i, s) AS
  SELECT 0, 0, 'DESIGN.md の値を lint に写し、PostToolUse hook に登録しました。' || char(10) || '写した規則: ' || 写した || ' 件' FROM 件数
  UNION ALL SELECT 1, i, '- ' || 番号 || ' → ' || 写し先 FROM 仕分けの行 WHERE 答え = 'はい'
  UNION ALL SELECT 2, 0, '写せなかった規則: ' || 写せない || ' 件' FROM 件数
  UNION ALL SELECT 3 + 組, i, 文 FROM 写せない
  UNION ALL SELECT 5, 0, 'トークンの値から写した対象: ' || ifnull((SELECT group_concat(j.key, '、') FROM json_each(t, '$."トークン"') j WHERE EXISTS(SELECT 1 FROM json_each(j.value))), 'なし') FROM f
  UNION ALL SELECT 6, 0, '使う lint: ' || ifnull((SELECT group_concat((value ->> '名前') || '(' || (SELECT group_concat(k.value, '、') FROM json_each(x.value, '$."種類"') k) || ')', '、') FROM json_each(p, '$."ツール"') x), 'なし') FROM f
  UNION ALL SELECT 7, 0, '対応外の種類: ' || ifnull((SELECT group_concat((value ->> '種類') || '(' || (value ->> '理由') || ')', '、') FROM json_each(p, '$."対応外"')), 'なし') FROM f
  UNION ALL SELECT 8, 0, '入れたパッケージ: ' || ifnull((SELECT group_concat((value ->> '名前') || '@' || (value ->> '版'), '、') FROM json_each(p, '$."入れるパッケージ"')), 'なし') FROM f
  UNION ALL SELECT 9, 0, 'すでにあったパッケージ(確かめた版と違う可能性がある): ' || ifnull((SELECT group_concat((value ->> '名前') || ' ' || (value ->> '版の指定') || '(確かめた版 ' || (value ->> '確かめた版') || ')', '、') FROM json_each(p, '$."すでにあるパッケージ"')), 'なし') FROM f
  UNION ALL SELECT 10, 0, '.claude/settings.json: ' || CASE WHEN r ->> '変更' THEN '登録を追加した' ELSE '同じ登録が既にあり、変更なし' END FROM f
  UNION ALL SELECT 11, 0, 'hook の確かめ: ' || json_array_length(v, '$."確かめた"') || ' 件中 ' || (SELECT count(*) FROM json_each(v, '$."確かめた"') WHERE value ->> '合否' = '合格') || ' 件が期待の終了コード' FROM f
  UNION ALL SELECT 12, 0, '構文の誤りで検査できないファイル: ' || json_array_length(v, '$."構文の誤りのファイル"') || '(' || (SELECT group_concat((value ->> 'ファイル') || ':' || (value ->> '行'), '、') FROM json_each(v, '$."構文の誤りのファイル"')) || ')' FROM f WHERE json_array_length(v, '$."構文の誤りのファイル"') > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array((SELECT group_concat(s, char(10) ORDER BY a, i) FROM 行));
-- ■ plan-lint.sql
-- 決まり/まとめ.sql/detect-project-kinds.sql の結果と、下の lint の対応表から、入れる lint のツールとパッケージと版を決め、対応表にない種類を対応外に出す。規則の仕分け結果があるときは、写す規則がない htmlhint を入れない。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/plan-lint.sql --形 検出=../references/検出結果.schema.json --形 仕分け=../references/規則の仕分け結果.schema.json 検出=<JSON> 仕分け=<JSON か -> out:=<書くパス>
-- 終了コード: 0 は決めた。1 は入力を読めないか形に合わない。2 は引数の誤りか書けない。5 は lint を入れられる種類の画面のファイルが 0 件
CREATE TABLE 要る入力(名前 TEXT);
-- lint の対応表。実際に違反を出した組だけを持つ(確かめた版は、一時フォルダに入れた実物の package.json の版)。
-- html-validate、Tailwind v3、Tailwind を使わない JSX と TSX は、違反を確かめていないので持たない
CREATE TABLE パッケージ表(順 INTEGER, 名前 TEXT, 種類 TEXT, 要る写し先 TEXT, 規則 TEXT);
INSERT INTO パッケージ表 VALUES
  (1, 'stylelint', '["css","scss","html"]', NULL, '["declaration-property-value-allowed-list"]'),
  (2, 'htmlhint', '["html"]', 'inline-style', '["inline-style-disabled"]'),
  (3, 'eslint', '["jsx-tsx"]', NULL, '["better-tailwindcss/no-restricted-classes"]');
-- 種類が NULL の行は、そのツールを使うときに必ず入れる
CREATE TABLE 版表(使うパッケージ TEXT, 種類 TEXT, パッケージ TEXT, 版 TEXT);
INSERT INTO 版表 VALUES
  ('stylelint', NULL, 'stylelint', '18.2.0'), ('stylelint', 'scss', 'postcss-scss', '4.0.9'), ('stylelint', 'html', 'postcss-html', '2.0.1'),
  ('htmlhint', NULL, 'htmlhint', '1.9.2'),
  ('eslint', NULL, 'eslint', '10.17.0'), ('eslint', NULL, 'eslint-plugin-better-tailwindcss', '4.12.0'), ('eslint', NULL, 'typescript-eslint', '8.76.0');
CREATE VIEW d AS SELECT 中身 AS d FROM ファイル WHERE 名前 = '検出';
CREATE VIEW 種(順, 名) AS SELECT j.key, j.value ->> '名前' FROM d, json_each(d.d, '$.種類') j
  WHERE j.value ->> '名前' NOT IN (SELECT x.value ->> '種類' FROM d AS e, json_each(e.d, '$.対応外') x);
CREATE VIEW 使う(順, 名前, 種類, 規則) AS
  SELECT t.順, t.名前, (SELECT json_group_array(value) FROM (SELECT value FROM json_each(t.種類) WHERE value IN (SELECT 名 FROM 種) ORDER BY key)), t.規則
  FROM パッケージ表 t WHERE EXISTS(SELECT 1 FROM json_each(t.種類) WHERE value IN (SELECT 名 FROM 種))
    AND NOT (t.要る写し先 IS NOT NULL AND EXISTS(SELECT 1 FROM ファイル WHERE 名前 = '仕分け')
      AND NOT EXISTS(SELECT 1 FROM ファイル f, json_each(f.中身, '$.規則') r WHERE f.名前 = '仕分け' AND r.value ->> '写し先' = t.要る写し先 AND r.value ->> '答え' = 'はい'));
CREATE VIEW 外(組, 順, 値) AS
  SELECT 1, x.key, x.value FROM d, json_each(d.d, '$.対応外') x
  UNION ALL SELECT 2, 順, json_object('種類', 名, '理由', '対応表にない種類') FROM 種 WHERE 名 NOT IN (SELECT k.value FROM 使う, json_each(使う.種類) k);
CREATE VIEW 対応外(j) AS SELECT json_group_array(json(値)) FROM (SELECT 値 FROM 外 ORDER BY 組, 順);
CREATE VIEW 箱(名, 版) AS SELECT DISTINCT p.パッケージ, p.版 FROM 版表 p JOIN 使う u ON u.名前 = p.使うパッケージ WHERE p.種類 IS NULL OR p.種類 IN (SELECT value FROM json_each(u.種類));
CREATE VIEW 有(名, 指定) AS SELECT x.key, x.value FROM d, json_each(d.d, '$.すでにあるパッケージ') x;
CREATE VIEW 結果 AS SELECT json_object(
  'ツール', json((SELECT json_group_array(json_object('名前', 名前, '種類', json(種類), '規則', json(規則))) FROM (SELECT * FROM 使う ORDER BY 順))),
  '入れるパッケージ', json((SELECT json_group_array(json_object('名前', 名, '版', 版)) FROM (SELECT * FROM 箱 WHERE 名 NOT IN (SELECT 名 FROM 有) ORDER BY 名))),
  '入れるパッケージの引数', ifnull((SELECT group_concat(名 || '@' || 版, ' ') FROM (SELECT * FROM 箱 WHERE 名 NOT IN (SELECT 名 FROM 有) ORDER BY 名)), 'なし'),
  'すでにあるパッケージ', json((SELECT json_group_array(json_object('名前', 名, '版の指定', 指定, '確かめた版', 版)) FROM (SELECT 箱.名, 有.指定, 箱.版 FROM 箱 JOIN 有 USING (名) ORDER BY 箱.名))),
  '対応外', json((SELECT j FROM 対応外)),
  'tailwind', json((SELECT d -> '$.tailwind' FROM d))) AS j;
CREATE VIEW 引数 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = 'out'), '') AS out;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 3 つない。', '検出結果の JSON、規則の仕分け結果の JSON(なければ -)、lint の計画の JSON を書くパスを渡す。', 2 FROM 引数 WHERE out = '' OR NOT EXISTS(SELECT 1 FROM d)
  UNION ALL SELECT '対応', 'lint を入れられる種類の画面のファイルがない(' || ifnull((SELECT group_concat((value ->> '種類') || ': ' || (value ->> '理由'), '、') FROM 対応外, json_each(対応外.j)), '画面のファイル(css、scss、html、jsx、tsx)が 0 件') || ')。',
    '対応表にある種類(css、scss、html、Tailwind v4 の jsx と tsx)の画面のファイルがあるプロジェクトで、もう一度実行する。', 5
  FROM 引数 WHERE out <> '' AND EXISTS(SELECT 1 FROM d) AND NOT EXISTS(SELECT 1 FROM 使う);
CREATE VIEW 出す物(名前, 中身)
  AS SELECT '書く', json_array(json_object('先', out, 'json', json(j))) FROM 引数, 結果
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '理由の行のファイルを読めるかを確かめてから、もう一度実行する。', '終了', 1) FROM 引数;
-- ■ register-hook.sql
-- プロジェクトの .claude/settings.json の hooks.PostToolUse に、.design-md-lint/check-file.mjs を呼ぶ登録を追加した下書きを作る。同じ登録が既にあるときは、今の中身のままの下書きを作る。ほかの設定と、ほかの hook は、そのまま残す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/register-hook.sql current=<settings.json(なくてもよい)> out:=<書く中身のフォルダ> result:=<登録結果の JSON を書くパス>
-- 終了コード: 0 は書いた。1 は settings.json が読めないか、hooks の形が想定と違うか、書けない。2 は引数の誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'currentのパス') AS file, (SELECT 値 FROM 値 WHERE 名前 = 'out') AS out,
  (SELECT 値 FROM 値 WHERE 名前 = 'result') AS result, (SELECT 値 FROM 値 WHERE 名前 = 'currentの誤り') AS none;
CREATE VIEW 呼び誤り(x) AS SELECT 1 FROM a WHERE file IS NULL OR out IS NULL OR ifnull(result, '') = '';
CREATE VIEW 今(j) AS SELECT CASE WHEN 在るか(file) THEN (SELECT 中身 FROM ファイル WHERE 名前 = 'current') ELSE '{}' END FROM a;
-- hooks と PostToolUse は、ないか偽の値(null、false、0、空の字)のときに作る
CREATE VIEW h(t, v) AS SELECT json_type(j, '$.hooks'), json_extract(j, '$.hooks') FROM 今;
CREATE VIEW p(t) AS SELECT json_type(j, '$.hooks.PostToolUse') FROM 今;
CREATE VIEW 群(i, v, t) AS SELECT g.key, g.value, g.type FROM 今, json_each(今.j, '$.hooks.PostToolUse') g WHERE (SELECT t FROM p) = 'array';
CREATE VIEW 中の群(i, k, t, type, command) AS SELECT 群.i, k.key, k.type, CASE WHEN k.type = 'object' THEN json_extract(k.value, '$.type') END, CASE WHEN k.type = 'object' THEN json_extract(k.value, '$.command') END
  FROM 群, json_each(群.v, '$.hooks') k WHERE 群.t = 'object' AND json_type(群.v, '$.hooks') = 'array' AND json_extract(群.v, '$.matcher') = 'Write|Edit';
CREATE VIEW 同じ(i, k) AS SELECT i, k FROM 中の群 WHERE type = 'command' AND command = 'node "$CLAUDE_PROJECT_DIR/.design-md-lint/check-file.mjs"';
CREATE VIEW 形の違い(why) AS
  SELECT '最上位がオブジェクトでない' FROM 今 WHERE j IS NOT NULL AND json_type(j) NOT IN ('object', 'array')
  UNION ALL SELECT 'hooks がオブジェクトでない' FROM h WHERE (t = 'text' AND v <> '') OR t = 'true' OR (t IN ('integer', 'real') AND v <> 0)
  UNION ALL SELECT 'hooks.PostToolUse が配列でない' FROM p WHERE t NOT IN ('array', 'null')
  UNION ALL SELECT 'hooks.PostToolUse に null がある' FROM 群 WHERE t = 'null' AND i < ifnull((SELECT min(i) FROM 同じ), i + 1)
  UNION ALL SELECT 'hooks に null がある' FROM 中の群 WHERE t = 'null' AND i * 100000 + k < ifnull((SELECT min(i * 100000 + k) FROM 同じ), i * 100000 + k + 1);
CREATE VIEW 足した(j) AS SELECT json_set(j1, '$.hooks.PostToolUse', json_insert(CASE WHEN json_type(j1, '$.hooks.PostToolUse') = 'array' THEN j1 -> '$.hooks.PostToolUse' ELSE json('[]') END, '$[#]',
    json_object('matcher', 'Write|Edit', 'hooks', json_array(json_object('type', 'command', 'command', 'node "$CLAUDE_PROJECT_DIR/.design-md-lint/check-file.mjs"')))))
  FROM (SELECT CASE WHEN json_type(j) = 'object' AND ifnull((SELECT t FROM h), 'null') IN ('null', 'false', 'integer', 'real', 'text') THEN json_set(j, '$.hooks', json('{}')) ELSE j END AS j1 FROM 今);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 3 つない。', 'settings.json のパス、書く中身のフォルダ、登録結果の JSON を書くパスを渡す。', 2 FROM 呼び誤り
  UNION ALL SELECT file, file || ' を JSON として読めない(' || none || ')。', 'settings.json を JSON の形に直してから、もう一度実行する。', 1 FROM a WHERE ファイルか(file) AND none IS NOT NULL AND NOT EXISTS(SELECT 1 FROM 呼び誤り)
  UNION ALL SELECT file, '処理の途中で止まった(' || file || ' がファイルでない)。', 'settings.json を読めるかと、一時フォルダに書けるかを確かめてから、もう一度実行する。', 1 FROM a WHERE 在るか(file) AND NOT ファイルか(file) AND NOT EXISTS(SELECT 1 FROM 呼び誤り)
  UNION ALL SELECT file, file || ' の形が想定と違う(' || why || ')。', 'settings.json の hooks.PostToolUse を配列に直してから、もう一度実行する。', 1 FROM a, (SELECT why FROM 形の違い LIMIT 1) WHERE none IS NULL OR NOT 在るか(file);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(
      CASE WHEN EXISTS(SELECT 1 FROM 同じ) THEN json_object('先', 下書き, '元', file) ELSE json_object('先', 下書き, 'json', json((SELECT j FROM 足した))) END,
      json_object('先', result, 'json', json_object('変更', json(CASE WHEN EXISTS(SELECT 1 FROM 同じ) THEN 'false' ELSE 'true' END), 'パス', file), '形', '../references/登録結果.schema.json'))
    FROM (SELECT file, result, rtrim(out, '/') || '/.claude/settings.json' AS 下書き FROM a)
  UNION ALL SELECT '書けない', json_object('理由', '処理の途中で止まった({先} を書けない)。', '次', 'settings.json を読めるかと、一時フォルダに書けるかを確かめてから、もう一度実行する。', '終了', 1);
-- ■ verify-hook.sql
-- step 6-1 で、書いた hook の検査に渡す違反の見本と合格の見本を決め、違反が終了コード 2、合格が 0 だったかと、構文の誤りのある CSS を決める。見本を書いて検査を動かすのは、事実のプログラム(見本でhookを動かす.mjs)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/verify-hook.sql --形 "runner=../references/runner.schema.json" --形 "値=../references/値.schema.json" --事実 見本でhookを動かす.mjs プロジェクト:=<フォルダ> runner=<フォルダ>/.design-md-lint/runner.json 値=<値と規則の JSON> 出力:=<確かめ結果の JSON を書くパス>
-- 終了コード: 0 は、見本のすべてが期待の終了コードだった。1 は、期待と違うか、見本が 0 件か、JSON が形に合わないか、書けない。2 は引数の誤りか、runner.json がない
CREATE TABLE 要る入力 AS SELECT value 名前, '引数が足りない。' 理由, 'プロジェクトのフォルダ、runner.json、値と規則の JSON、確かめ結果の JSON を書くパスを渡す。' 直し方 FROM json_each('["プロジェクト","runner","値","出力"]');
CREATE TABLE 使うパッケージ AS SELECT t.value ->> '識別' 名, x.value 種 FROM ファイル, json_each(中身, '$.ツール') t, json_each(t.value, '$.拡張子') x WHERE 名前 = 'runner';
-- 違反の値は、トークンにない値を 13 から順に探す
CREATE TABLE 色か寸法 AS SELECT k.column1 順, k.column2 性質, k.column3 級, k.column4 頭, k.column5 尾, t.value 値
  FROM (VALUES (1, 'color', 'bg', '#0a0b', '', 'colors'), (2, 'border-radius', 'rounded', '', 'px', 'rounded'), (3, 'padding', 'p', '', 'px', 'spacing'), (4, 'font-size', 'text', '', 'px', 'fontSize')) k, ファイル, json_each(中身, '$.トークン.' || k.column6) t WHERE 名前 = '値';
CREATE TABLE 違反 AS WITH RECURSIVE n(n) AS (SELECT 13 UNION ALL SELECT n + 1 FROM n WHERE n < 13 + (SELECT count(*) FROM 色か寸法))
  SELECT 性質, 級, 頭 || n || 尾 値 FROM 色か寸法 a, n WHERE lower(頭 || n || 尾) NOT IN (SELECT lower(b.値) FROM 色か寸法 b WHERE b.順 = a.順) ORDER BY 順, n LIMIT 1;
CREATE TABLE 見本 AS WITH 組(順, 種, 頭, 尾) AS (VALUES (1, 'css', '', ''), (2, 'scss', '', ''),
    (3, 'html', '<!doctype html>' || char(10) || '<html lang="en"><head><title>t</title><style>', '</style></head><body>'))
  SELECT 順, iif(悪, 'bad.', 'clean.') || 種 名, 頭 || '.x { ' || 性質 || ': ' || iif(悪, 値, 'var(--x)') || '; }' || char(10) || 尾 || iif(種 = 'html', iif(悪, '', '<p>x</p>') || '</body></html>' || char(10), '') 文, 悪 * 2 期待
    FROM 組, 違反, (SELECT 1 悪 UNION ALL SELECT 0) WHERE EXISTS(SELECT 1 FROM 使うパッケージ WHERE 使うパッケージ.名 = 'stylelint' AND 使うパッケージ.種 = 組.種)
  UNION ALL SELECT 4, iif(悪, 'inline-bad.html', 'inline-clean.html'), '<!doctype html>' || char(10) || '<html lang="en"><head><title>t</title></head><body><div' || iif(悪, ' style="margin: 0"', '') || '>x</div></body></html>' || char(10), 悪 * 2
    FROM 違反, (SELECT 1 悪 UNION ALL SELECT 0) WHERE EXISTS(SELECT 1 FROM 使うパッケージ WHERE 名 = 'htmlhint')
  UNION ALL SELECT 5, iif(悪, 'bad.tsx', 'clean.tsx'), 'export const A = () => <div className="' || iif(悪, 級 || '-[' || 値 || ']', 'flex') || '">x</div>;' || char(10), 悪 * 2
    FROM 違反, (SELECT 1 悪 UNION ALL SELECT 0) WHERE EXISTS(SELECT 1 FROM 使うパッケージ WHERE 名 = 'eslint')
  ORDER BY 1, 4 DESC;
CREATE TABLE 結果 AS SELECT 見本.rowid r, 名, 期待, j.value ->> '終了' 終了, 期待 IS j.value ->> '終了' 合, j.value ->> '文' 文 FROM 見本, ファイル, json_each(中身) j WHERE 名前 = '見本の結果' AND j.value ->> '名' = 名;
-- 検査のスクリプトが構文の誤りのときだけ出す行で見分け、行の番号を読めないときは 1 行目とする
CREATE TABLE 構文 AS SELECT j.key r, json_object('ファイル', j.value ->> '名', '行', ifnull((SELECT CAST(全部の語('^- .+:(\d+):\d+ ', l.value) ->> 0 AS INTEGER) FROM json_each(分ける(j.value ->> '文', '\n')) l WHERE regexp('^- .+:\d+:\d+ ', l.value) ORDER BY l.key LIMIT 1), 1)) 件
  FROM ファイル, json_each(中身) j WHERE 名前 = 'CSSの結果' AND regexp('構文の誤りが \d+ 件ある', j.value ->> '文');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '値', '確かめられる見本が 0 件(DESIGN.md が colors、rounded、spacing、fontSize のどの値も持たない)。', 'DESIGN.md の front matter に値を追加してから、もう一度実行する。', 1 WHERE NOT EXISTS(SELECT 1 FROM 違反);
CREATE VIEW 出す物(名前, 中身) AS SELECT '見本', json_group_array(json_object('名', 名, '文', 文) ORDER BY rowid) FROM 見本
  UNION ALL SELECT 'CSSも', iif(EXISTS(SELECT 1 FROM 使うパッケージ WHERE 名 = 'stylelint'), 'true', 'false')
  UNION ALL SELECT '書く', json_array(json_object('先', 値, '形', '../references/確かめ結果.schema.json', 'json', json_patch(json_object('確かめた', json((SELECT json_group_array(json_object('ファイル', '.design-md-lint/samples/' || 名, '期待', 期待, '結果', 終了, '合否', iif(合, '合格', '不合格')) ORDER BY r) FROM 結果)), '飛ばした', json('[]')),
    (SELECT iif(count(*), json_object('構文の誤りのファイル', json_group_array(json(件) ORDER BY r)), '{}') FROM 構文)))) FROM 値 WHERE 名前 = '出力'
  UNION ALL SELECT '形の外れ', '{"終了":1}' UNION ALL SELECT '書けない', '{"終了":1}'
  UNION ALL SELECT '後で中止', json_object('理由', 'hook の確かめが期待と違う(' || group_concat(名 || ': 期待の終了コード ' || 期待 || '、結果 ' || ifnull(終了, 'null') || '。' || (分ける(刈る(文), '\n') ->> 0), ' / ' ORDER BY r) || ')。', '次', 'プロジェクトの node_modules に lint のパッケージがあるかと、すでにあったパッケージの版が確かめた版と大きく違わないかを確かめてから、もう一度実行する。', '終了', 1) FROM 結果 WHERE NOT 合 HAVING count(*) > 0
  UNION ALL SELECT '後で中止', json_object('理由', '確かめられる見本が 0 件。', '次', '画面のファイルの種類が lint の対応表にあるかを確かめてから、もう一度実行する。', '終了', 1) WHERE NOT EXISTS(SELECT 1 FROM 見本);
-- ■ 下書きと同じ.sql
-- 目的: プロジェクトに書いたファイルが、書く中身のフォルダの下書きと 1 字も違わないかを確かめる
-- 使い方: node ../共通/scripts/shared/確かめる.mjs 決まり/まとめ.sql/下書きと同じ.sql 下書き:=<書く中身のフォルダ> 先:=<プロジェクトのフォルダ>
-- 終了: 0 は全部同じ。1 は、ないか中身が違うファイルがあるか、読めない。2 は引数の誤り。5 は下書きが 0 件
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES('下書き', '引数が 2 つない。', '書く中身のフォルダとプロジェクトのフォルダを渡す。'), ('先', '引数が 2 つない。', '書く中身のフォルダとプロジェクトのフォルダを渡す。');
CREATE TABLE 対 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '下書き') d, (SELECT 値 FROM 値 WHERE 名前 = '先') p;
CREATE TABLE 下書き AS SELECT j.value rel, rtrim(d, '/') || '/' || j.value a, rtrim(p, '/') || '/' || j.value b
  FROM 対, json_each(CASE WHEN フォルダか(d) THEN 一覧(d, 1) ELSE '[]' END) j
  WHERE p <> '' AND ファイルか(rtrim(d, '/') || '/' || j.value) AND NOT リンクか(rtrim(d, '/') || '/' || j.value);
CREATE TABLE 違う AS SELECT rel, b FROM 下書き WHERE ハッシュ(b) IS NULL OR ハッシュ(a) IS NULL OR ハッシュ(a) <> ハッシュ(b);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 2 つない', '書く中身のフォルダとプロジェクトのフォルダを渡す', 2 FROM 対 WHERE p = ''
  UNION ALL SELECT d, '処理の途中で止まった(' || d || ' がフォルダでないか、ない)', '一時フォルダとプロジェクトのフォルダを読めるかを確かめてから、もう一度実行する', 1 FROM 対 WHERE p <> '' AND NOT フォルダか(d)
  UNION ALL SELECT d, d || ' に下書きがない', 'スキルをもう一度最初から実行する', 5 FROM 対 WHERE p <> '' AND フォルダか(d) AND NOT EXISTS(SELECT 1 FROM 下書き)
  UNION ALL SELECT p, '書いたファイルが下書きと違う(' || (SELECT group_concat(b, '、') FROM (SELECT b FROM 違う ORDER BY rel)) || ')',
    '挙がったファイルに書けるかと、ファイルを書いた直後に中身を変える hook がないかを確かめてから、もう一度実行する', 1 FROM 対 WHERE EXISTS(SELECT 1 FROM 違う);
-- ■ 仕分け結果と値.sql
-- 規則の仕分け結果が、値と規則の候補の規則と合うかの決まり。入力: 結果=<規則の仕分け結果>、値=<値と規則>
-- 食い違いは 1。食い違いがなく「決まらない」の答えがあるときは 5(JSON を直しても答えが出ないので、スキルを中止させる)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('結果'), ('値');
CREATE TABLE 候補 AS SELECT j.key i, j.value ->> '番号' n FROM ファイル, json_each(中身, '$.規則') j WHERE 名前 = '値' AND j.value ->> '候補';
CREATE TABLE 行 AS SELECT j.key i, j.value ->> '規則の番号' n, j.value ->> '答え' a, j.value ->> '写し先' d FROM ファイル, json_each(中身, '$.規則') j WHERE 名前 = '結果';
CREATE TABLE 外れ(a INTEGER, b INTEGER, c INTEGER, 理由 TEXT);
INSERT INTO 外れ SELECT 1, i, 0, '規則 ' || n || ' の行がない。候補の規則は 1 件ずつ答える' FROM 候補 WHERE n NOT IN (SELECT n FROM 行);
CREATE TABLE 回 AS SELECT n, min(i) i, count(*) k FROM 行 GROUP BY n;
INSERT INTO 外れ SELECT 2, i, 0, '規則 ' || n || ' は候補でない(確かめる場所に「コード」を持たない)。行を消す' FROM 回 WHERE n NOT IN (SELECT n FROM 候補);
INSERT INTO 外れ SELECT 2, i, 1, '規則 ' || n || ' の行が ' || k || ' 件ある。1 件にする' FROM 回 WHERE k > 1;
INSERT INTO 外れ SELECT 3, i, 0, '規則 ' || n || ': 答えが「はい」なのに写し先が「なし」。写し先を選ぶ' FROM 行 WHERE a = 'はい' AND d = 'なし';
INSERT INTO 外れ SELECT 3, i, 1, '規則 ' || n || ': 答えが「' || a || '」なのに写し先が「' || d || '」。写し先を「なし」にする' FROM 行 WHERE a IS NOT 'はい' AND d IS NOT 'なし';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT '' 場所, 理由, '' 直し方, 1 終了, a, b, c FROM 外れ
  UNION ALL SELECT '', '規則 ' || group_concat(n, '、') || ' が、lint の規則のどれかで違反を出せるか決まらない', 'DESIGN.md のその規則の文を、値と合否が 1 つに決まる文に直してから、もう一度実行する', 5, 9, 0, 0
    FROM (SELECT n FROM 行 WHERE a = '決まらない' ORDER BY i) WHERE NOT EXISTS(SELECT 1 FROM 外れ) HAVING count(*) > 0
) ORDER BY a, b, c;
-- ■ 書いた見本の形.sql
-- 目的: make-sample.mjs が書いた見本の 値.json と .design-md-lint/runner.json が、references/ の形のファイルに合うかを決める
-- 入力: 値の フォルダ(見本のフォルダ)、スキル(SKILL.md があるフォルダ)
-- 終了コード: 1 は、形に合わないか、形を確かめられない。値.json、runner.json の順に見て、外れは先頭の 3 件を出す
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT 'フォルダ' AS 名前 UNION ALL SELECT 'スキル');
CREATE TABLE 見 AS SELECT 順, 先, 形の外れ(道((SELECT 値 FROM 値 WHERE 名前 = 'スキル'), 'references/' || 形 || '.schema.json'), 道((SELECT 値 FROM 値 WHERE 名前 = 'フォルダ'), 先)) AS r
  FROM (SELECT 0 AS 順, '値' AS 形, '値.json' AS 先 UNION ALL SELECT 1, 'runner', '.design-md-lint/runner.json');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 先, '書いた ' || 先 || ' が形のファイルに合わない(' || (SELECT group_concat(value, ' / ' ORDER BY key) FROM json_each(r, '$.lines') WHERE key < 3) || ')', '外れの箇所を確かめてから、もう一度実行する', 1
  FROM 見 WHERE json_array_length(r, '$.lines') > 0 ORDER BY 順;
