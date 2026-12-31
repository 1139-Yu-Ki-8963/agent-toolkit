-- 決まり/detect-project-kinds.sql の結果と、下の lint の対応表から、入れる lint のツールとパッケージと版を決め、対応表にない種類を対応外に出す。規則の仕分け結果があるときは、写す規則がない htmlhint を入れない。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/plan-lint.sql --形 検出=../references/検出結果.schema.json --形 仕分け=../references/規則の仕分け結果.schema.json 検出=<JSON> 仕分け=<JSON か -> out:=<書くパス>
-- 終了コード: 0 は決めた。1 は入力を読めないか形に合わない。2 は引数の誤りか書けない。5 は lint を入れられる種類の画面のファイルが 0 件
CREATE TABLE 要る入力(名前 TEXT);
-- lint の対応表。実際に違反を出した組だけを持つ(確かめた版は、一時フォルダに入れた実物の package.json の版)。
-- html-validate、Tailwind v3、Tailwind を使わない JSX と TSX は、違反を確かめていないので持たない
CREATE TABLE 道具表(順 INTEGER, 名前 TEXT, 種類 TEXT, 要る写し先 TEXT, 規則 TEXT);
INSERT INTO 道具表 VALUES
  (1, 'stylelint', '["css","scss","html"]', NULL, '["declaration-property-value-allowed-list"]'),
  (2, 'htmlhint', '["html"]', 'inline-style', '["inline-style-disabled"]'),
  (3, 'eslint', '["jsx-tsx"]', NULL, '["better-tailwindcss/no-restricted-classes"]');
-- 種類が NULL の行は、そのツールを使うときに必ず入れる
CREATE TABLE 版表(道具 TEXT, 種類 TEXT, パッケージ TEXT, 版 TEXT);
INSERT INTO 版表 VALUES
  ('stylelint', NULL, 'stylelint', '18.2.0'), ('stylelint', 'scss', 'postcss-scss', '4.0.9'), ('stylelint', 'html', 'postcss-html', '2.0.1'),
  ('htmlhint', NULL, 'htmlhint', '1.9.2'),
  ('eslint', NULL, 'eslint', '10.17.0'), ('eslint', NULL, 'eslint-plugin-better-tailwindcss', '4.12.0'), ('eslint', NULL, 'typescript-eslint', '8.76.0');
CREATE VIEW d AS SELECT 中身 AS d FROM ファイル WHERE 名前 = '検出';
CREATE VIEW 種(順, 名) AS SELECT j.key, j.value ->> '名前' FROM d, json_each(d.d, '$.種類') j
  WHERE j.value ->> '名前' NOT IN (SELECT x.value ->> '種類' FROM d AS e, json_each(e.d, '$.対応外') x);
CREATE VIEW 使う(順, 名前, 種類, 規則) AS
  SELECT t.順, t.名前, (SELECT json_group_array(value) FROM (SELECT value FROM json_each(t.種類) WHERE value IN (SELECT 名 FROM 種) ORDER BY key)), t.規則
  FROM 道具表 t WHERE EXISTS(SELECT 1 FROM json_each(t.種類) WHERE value IN (SELECT 名 FROM 種))
    AND NOT (t.要る写し先 IS NOT NULL AND EXISTS(SELECT 1 FROM ファイル WHERE 名前 = '仕分け')
      AND NOT EXISTS(SELECT 1 FROM ファイル f, json_each(f.中身, '$.規則') r WHERE f.名前 = '仕分け' AND r.value ->> '写し先' = t.要る写し先 AND r.value ->> '答え' = 'はい'));
CREATE VIEW 外(組, 順, 値) AS
  SELECT 1, x.key, x.value FROM d, json_each(d.d, '$.対応外') x
  UNION ALL SELECT 2, 順, json_object('種類', 名, '理由', '対応表にない種類') FROM 種 WHERE 名 NOT IN (SELECT k.value FROM 使う, json_each(使う.種類) k);
CREATE VIEW 対応外(j) AS SELECT json_group_array(json(値)) FROM (SELECT 値 FROM 外 ORDER BY 組, 順);
CREATE VIEW 箱(名, 版) AS SELECT DISTINCT p.パッケージ, p.版 FROM 版表 p JOIN 使う u ON u.名前 = p.道具 WHERE p.種類 IS NULL OR p.種類 IN (SELECT value FROM json_each(u.種類));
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
