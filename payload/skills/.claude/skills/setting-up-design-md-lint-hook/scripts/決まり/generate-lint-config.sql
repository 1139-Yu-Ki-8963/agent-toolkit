-- DESIGN.md の値と、lint の計画と、規則の仕分け結果から、プロジェクトの .design-md-lint/ に書く lint の設定と、hook が呼ぶ検査のスクリプトの下書きを作る
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/generate-lint-config.sql --形 値=../references/値.schema.json --形 計画=../references/lintの計画.schema.json --形 仕分け=../references/規則の仕分け結果.schema.json 値=<値と規則の JSON> 計画=<lint の計画の JSON> 仕分け=<規則の仕分け結果の JSON か -> 出力:=<書く中身のフォルダ>
-- 終了: 0 は書いた。1 は入力の JSON を読めないか、入力か書く JSON が形のファイルに合わないか、書けない。2 は引数の誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 値表(v) AS SELECT 中身 FROM ファイル WHERE 名前 = '値';
CREATE VIEW 計(v) AS SELECT 中身 FROM ファイル WHERE 名前 = '計画';
CREATE VIEW 出(d) AS SELECT 値 || '/.design-md-lint/' FROM 値 WHERE 名前 = '出力' AND 値 <> '';
CREATE VIEW 雛(d) AS SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ';
CREATE VIEW ある(k) AS SELECT n.value FROM 値表, json_each('["colors","rounded","spacing","fontSize"]') n WHERE EXISTS (SELECT 1 FROM json_each(値表.v, '$.トークン.' || n.value));
CREATE VIEW 道具(名, 種類) AS SELECT j.value ->> '名前', j.value ->> '種類' FROM 計, json_each(計.v, '$.ツール') j ORDER BY CAST(j.key AS INTEGER);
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
      SELECT CAST(j.key AS INTEGER) AS i, 0 AS n, j.value AS e FROM (SELECT 種類 FROM 道具 WHERE 名 = 'stylelint' LIMIT 1) t, json_each(t.種類) j
      UNION ALL SELECT CAST(j.key AS INTEGER), 1, 'htm' FROM (SELECT 種類 FROM 道具 WHERE 名 = 'stylelint' LIMIT 1) t, json_each(t.種類) j WHERE j.value = 'html')),
    '["declaration-property-value-allowed-list"]' WHERE EXISTS (SELECT 1 FROM 道具 WHERE 名 = 'stylelint')
  UNION ALL SELECT 2, 'htmlhint', '["html","htm"]', '["inline-style-disabled"]' FROM 写す WHERE はい AND EXISTS (SELECT 1 FROM 道具 WHERE 名 = 'htmlhint')
  UNION ALL SELECT 3, 'eslint', '["jsx","tsx"]', '["better-tailwindcss/no-restricted-classes"]' WHERE EXISTS (SELECT 1 FROM 道具 WHERE 名 = 'eslint');
CREATE VIEW 書く物(順, v) AS
  SELECT 1, json_object('先', d || 'stylelint.config.mjs', '中身', 'export default ' || json_pretty(json_object('rules', json_object('declaration-property-value-allowed-list',
      json((SELECT json_group_object(性質, json_array(式) ORDER BY 順) FROM 規則行)))), '  ') || ';' || char(10))
    FROM 出 WHERE EXISTS (SELECT 1 FROM 道具 WHERE 名 = 'stylelint')
  UNION ALL SELECT 2, json_object('先', d || 'htmlhint.json', '中身', json_pretty('{"inline-style-disabled":true}', '  ') || char(10))
    FROM 出, 写す WHERE はい AND EXISTS (SELECT 1 FROM 道具 WHERE 名 = 'htmlhint')
  UNION ALL SELECT 3, json_object('先', 出.d || 'eslint.config.mjs', '中身', replace(replace(全文(雛.d || '/assets/eslint.config.template.mjs'),
      '''<entry の CSS>''', json_quote((SELECT v ->> '$.tailwind.entryのCSS' FROM 計))),
      '[''<止めるクラスの一覧>'']', json_pretty((SELECT json_group_array(json(v) ORDER BY 順) FROM 禁止), '  ')))
    FROM 出, 雛 WHERE EXISTS (SELECT 1 FROM 道具 WHERE 名 = 'eslint')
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
