-- e2e のフォルダ(実行した場所)が前の形の一式かを見分け、前の形のときは移す手順を出して終了 1(step 2-3)。ファイルの名前だけを見る
-- 入力は 定義=<../共通/assets/e2e-layout.json>
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT (SELECT count(*) FROM 値 WHERE 名前 = '余り') AS 余, (SELECT 中身 FROM ファイル WHERE 名前 = '定義') AS j, (SELECT 値 FROM 値 WHERE 名前 = '定義の誤り') AS 読;
CREATE TABLE 誤(順 INTEGER, m TEXT);
INSERT INTO 誤 SELECT 1, '決まり/前の形.sql に渡す引数は 定義= の 1 つだけ' FROM a WHERE 余 > 0;
INSERT INTO 誤 SELECT 2, '定義 ../共通/assets/e2e-layout.json を読めない: ' || coalesce(読, 'なし') FROM a WHERE j IS NULL;
INSERT INTO 誤 SELECT 3, '定義 ../共通/assets/e2e-layout.json が legacy と rootFiles を持たない' FROM a WHERE j IS NOT NULL AND (json_type(j, '$.legacy') IS NOT 'array' OR json_type(j, '$.rootFiles') IS NOT 'array');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '定義', '前の形の一式を見分けるスクリプトの呼び出しが誤っているか、定義を読めない(呼び出しの誤り: ' || m || ')。', 'スキルのフォルダに `../共通/assets/e2e-layout.json` があるかを確かめ、なければ、スキルを入れ直してから、もう一度依頼する。', 2 FROM 誤 ORDER BY 順;
CREATE TABLE 前 AS SELECT ファイルか('e2e.config.ts') AND NOT ファイルか('info/準備情報.json') AND (ファイルか('準備情報.json') OR ファイルか('tools/run-e2e.mjs')) AS ok;
CREATE TABLE r AS SELECT x.key AS at, x.value ->> '$.from' AS f, x.value ->> '$.to' AS t, x.value ->> '$.note' AS 注 FROM a, json_each(CASE WHEN json_type(a.j, '$.legacy') = 'array' THEN a.j -> '$.legacy' ELSE '[]' END) x;
-- ファイルの行。フォルダの部分、名前の形の頭と尾と、間の区切りに分ける。穴は 0 個、<工程> の 1 個、<工程>-<ID> の 2 個
CREATE TABLE 形 AS SELECT at, f, t,
    CASE WHEN f GLOB 'tests/*' THEN 'tests' WHEN f GLOB 'tools/*' THEN 'tools' WHEN f GLOB 'prep/*' THEN 'prep' WHEN f GLOB 'info/*' THEN 'info' WHEN f GLOB 'lib/*' THEN 'lib' ELSE '' END AS dir,
    (instr(f, '<工程>') > 0) + (instr(f, '<ID>') > 0) AS 穴 FROM r WHERE substr(f, -1) <> '/' AND f <> '<補助の設定ファイル>';
CREATE TABLE 候 AS SELECT 形.*, CASE WHEN dir = '' THEN n.value ELSE dir || '/' || n.value END AS p, n.value AS 名,
    CASE WHEN 穴 > 0 THEN substr(f, 1, instr(f, '<工程>') - 1) END AS 頭,
    CASE 穴 WHEN 1 THEN substr(f, instr(f, '<工程>') + 4) WHEN 2 THEN substr(f, instr(f, '<ID>') + 4) END AS 尾
  FROM 形, 前, json_each(一覧(CASE WHEN dir = '' THEN '.' ELSE dir END, 0)) n WHERE 前.ok AND NOT (dir = 'tests' AND substr(n.value, 1, 3) = '試し-');
CREATE TABLE 当 AS SELECT *, CASE WHEN 穴 > 0 AND substr(p, 1, length(頭)) = 頭 AND substr(p, -length(尾)) = 尾 AND length(p) > length(頭) + length(尾) THEN substr(p, length(頭) + 1, length(p) - length(頭) - length(尾)) END AS 中 FROM 候 WHERE ファイルか(p);
CREATE TABLE 合 AS SELECT at, p, t, 穴, f, NULL AS 工, NULL AS id FROM 当 WHERE 穴 = 0 AND p = f
  UNION ALL SELECT at, p, t, 穴, f, 中, NULL FROM 当 WHERE 穴 = 1 AND 中 IS NOT NULL
  UNION ALL SELECT at, p, t, 穴, f, substr(中, 1, instr(substr(中, 2), '-')), substr(中, instr(substr(中, 2), '-') + 2) FROM 当 WHERE 穴 = 2 AND instr(substr(中, 2), '-') > 0 AND length(中) > instr(substr(中, 2), '-') + 1;
CREATE TABLE 移(at INTEGER, a TEXT, b TEXT);
INSERT INTO 移 SELECT at, f, t FROM r, 前 WHERE 前.ok AND substr(f, -1) = '/' AND フォルダか(f);
-- 1 つのファイルは、穴の少ない形、同じなら長い形の 1 行だけに当てる
INSERT INTO 移 SELECT at, p, replace(replace(t, '<工程>', coalesce(工, '')), '<ID>', coalesce(id, '')) FROM (SELECT *, row_number() OVER (PARTITION BY p ORDER BY 穴, length(f) DESC, at) AS k FROM 合) WHERE k = 1;
INSERT INTO 移 SELECT r.at, n.value, replace(r.t, '<補助の設定ファイル>', n.value) FROM r, 前, a, json_each(一覧('.', 0)) n
  WHERE 前.ok AND r.f = '<補助の設定ファイル>' AND ファイルか(n.value) AND substr(n.value, 1, 1) <> '.' AND n.value NOT IN (SELECT a FROM 移) AND n.value NOT IN (SELECT value FROM json_each(a.j, '$.rootFiles'));
CREATE VIEW 手(o, a, t, 注) AS SELECT row_number() OVER (ORDER BY 移.at, 移.a), 移.a, '移す: ' || 移.a || ' → ' || 移.b, r.注 FROM 移 JOIN r ON r.at = 移.at;
CREATE VIEW 行(o, t) AS
  SELECT 0, '前の形の一式でない' FROM 前 WHERE NOT ok
  UNION ALL SELECT 0, '前の形の一式: ' || 実体('.') FROM 前 WHERE ok
  UNION ALL SELECT o * 2, t FROM 手
  UNION ALL SELECT o * 2 + 1, '  あわせて: ' || 注 FROM 手 WHERE coalesce(注, '') <> ''
  UNION ALL SELECT 1000000, '理由: ' || 実体('.') || ' が前の形の一式で、このスキルの置き場(info/、lib/、cases/<工程>/、secrets/、work/、reports/)と違う。' FROM 前 WHERE ok
  UNION ALL SELECT 1000001, 'ユーザーが次にすること: 次の移す手順のとおりに、ファイルとフォルダを新しい置き場に移し(このスキルは移さず、消さない)、リポジトリの外に前のパスワードのファイルがあるときは、その中身を `secrets/users.env` の利用者ごとの 3 行(`E2E_USER_<名前>_ID`、`_ROLE`、`_PASSWORD`)の形に書き直して置いてから、setting-up-e2e-test-harness から実行し直し、もう一度依頼する。移す手順: '
      || coalesce((SELECT group_concat(t || CASE WHEN coalesce(注, '') <> '' THEN '(あわせて: ' || 注 || ')' ELSE '' END, '、') FROM (SELECT * FROM 手 ORDER BY o)), 'なし') FROM 前 WHERE ok;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array(t) FROM (SELECT t FROM 行 ORDER BY o))
  UNION ALL SELECT '終了', CASE WHEN ok THEN '1' ELSE '0' END FROM 前;
