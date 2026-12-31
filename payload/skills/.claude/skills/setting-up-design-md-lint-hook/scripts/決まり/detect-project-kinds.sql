-- 対象プロジェクトの拡張子と package.json から、画面のファイルの種類(css、scss、html、jsx-tsx)の件数と、Tailwind の版と entry の CSS と、すでに入っているパッケージの版を決め、検出結果の JSON を書く
-- 除くフォルダ(node_modules、.git、dist、build、.next、out、coverage、.design-md-lint、.claude)の下とリンクは数えない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/detect-project-kinds.sql プロジェクト:=<プロジェクトのフォルダ> 出力:=<検出結果の JSON を書くパス>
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
