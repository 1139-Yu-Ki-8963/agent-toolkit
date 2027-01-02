-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ CSSの変数を集める.sql
-- step 5-4: プロジェクトのフォルダの下の CSS と画面のファイルから、CSS の変数の定義(「--名前: 値」と setProperty('--名前', 値))を集め、名前ごとの、ファイル、行、値と、CSS の規則を追加する先(insert_target)を JSON に書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs ../references/まとめ.sql/CSSの変数を集める.sql 根:=<プロジェクトのフォルダ> 先:=<書く JSON のパス>
-- 先に: まとめ.sql/画面のファイルを探す.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引数 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '根') AS 根, (SELECT 値 FROM 値 WHERE 名前 = '先') AS 先;
CREATE TABLE 始め AS SELECT 解く(根) AS 道 FROM 引数 WHERE ifnull(根, '') <> '';
-- アプリの画面が読み込まない HTML や CSS の変数(モックだけにある --surface のような)を、定義ありとしないため、見本とテストのフォルダとファイルも飛ばす
CREATE TABLE 飛ばす AS SELECT 名 FROM 作った物 UNION SELECT value FROM 書き方, json_each(j, '$."見本とテストのフォルダ"');
CREATE TABLE 読む AS SELECT 道, substr(道, length((SELECT rtrim(道, '/') FROM 始め)) + 2) AS 相 FROM 歩いた WHERE NOT 秘密 AND 拡張子 IN (SELECT 名 FROM 拡張) AND NOT EXISTS (SELECT 1 FROM 書き方, json_each(j, '$."見本とテストのファイルの名前の形"') r WHERE regexp(r.value, 名));
-- 囲みを 2 つ持つ形で分けると、地の文、名前、値の 3 つの繰り返しになる。var(--名前) は、名前の後ろがコロンでないので当たらない
CREATE TABLE 形(番, 式);
INSERT INTO 形 VALUES (1, '(?<![\w\-])[''"]?(--[A-Za-z0-9_\-]+)[''"]?\s*:\s*([^;\}\n]*)'), (2, 'setProperty\(\s*[''"](--[A-Za-z0-9_\-]+)[''"]\s*,\s*([^\)\n]*)');
CREATE TABLE 行 AS SELECT 相, l.key + 1 AS 行, l.value AS 字 FROM 読む, json_each(分ける(全文(道), '\r?\n')) l WHERE instr(l.value, '--') > 0;
CREATE TABLE 分 AS SELECT 相, 行, 番, 分ける(字, 式) AS 分 FROM 行, 形;
CREATE TABLE 当 AS SELECT 相, 行, 番, p.key AS 位, p.value AS 名, 刈る(分 ->> ('$[' || (p.key + 1) || ']')) AS 生 FROM 分, json_each(分) p WHERE p.key % 3 = 1;
-- 引用符で始まる値は閉じる引用符まで、ほかは行の終わりのカンマを除いた字を、値にする
CREATE TABLE 定義 AS SELECT row_number() OVER (ORDER BY 相, 行, 番, 位) AS 順, 相, 行, 名, substr(coalesce(分ける(生, '^([''"])(.*?)\1') ->> '$[2]', 分ける(生, '[,\s]+$') ->> '$[0]'), 1, 80) AS 値 FROM 当;
CREATE TABLE 変数 AS SELECT 名, min(順) AS 順, json_group_array(json_object('file', 相, 'line', 行, 'value', 値) ORDER BY 順) AS 並び FROM 定義 GROUP BY 名;
-- CSS の規則を追加できるのは CSS のファイルだけなので、.css と .scss の定義だけを数える。定義の数の多い順、同じ数ならパスの名前の順(記号、数字、英字の大小を区別しない順)で先の物にする
CREATE TABLE 置く先 AS SELECT 相 FROM (SELECT 相, count(*) AS 数 FROM 定義 WHERE regexp('\.(css|scss)$', lower(相)) GROUP BY 相)
  ORDER BY 数 DESC, (SELECT group_concat(printf('%03d', iif(instr('_-,;:!?.''"()[]{}@*/\&#%`^+<=>|~$0123456789abcdefghijklmnopqrstuvwxyz', lower(c.value)) = 0, 200, instr('_-,;:!?.''"()[]{}@*/\&#%`^+<=>|~$0123456789abcdefghijklmnopqrstuvwxyz', lower(c.value)))) || iif(unicode(c.value) > 127, c.value, ''), '' ORDER BY c.key) FROM json_each(分ける(相, '')) c), 相 DESC LIMIT 1;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: 根 と 先 が要る。', 'assets/手順の進め方/流れ.md の step 5-4 の形で、もう一度実行する。', 2 FROM 引数 WHERE ifnull(根, '') = '' OR ifnull(先, '') = '' OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT '根', 'プロジェクトのフォルダがない: ' || 道 || '。', '確定した入力.json のプロジェクトのフォルダを確かめてから、もう一度依頼する。', 2 FROM 始め WHERE NOT フォルダか(道);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 先, 'json', json_object('root', (SELECT 道 FROM 始め), 'insert_target', ifnull((SELECT 相 FROM 置く先), ''), 'vars', json((SELECT json_group_object(名, json(並び) ORDER BY 順) FROM 変数))), '形', '../references/CSSの変数.schema.json')) FROM 引数
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} に書く中身が、形のファイル {形} に合わない({件数} 件。{最初})。', '次', 'スキルを最初から実行し直す。', '終了', 2)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない({コード})。', '次', '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。', '終了', 2)
  UNION ALL SELECT '表示', json_array('集めた: ' || (SELECT count(*) FROM 変数) || ' 個の CSS の変数(' || (SELECT count(DISTINCT 相) FROM 定義) || ' 本のファイル)。置く先の CSS のファイル: ' || ifnull((SELECT 相 FROM 置く先), 'なし'));
-- ■ 一覧の画面の止め.sql
-- list-report.mjs が一覧の中身を読むときの、止まる条件と文。入力「材料」は {種, …}。種ごとの欄は、読み取り {道, code(読み取りの誤りの code。JSON の形でないときは null), step}、勧める案の形 {型}、一覧の読み取り {道}、一覧の字の形 {道}(JSON として読めないときだけ渡る)、SARIF の形 {道, runs, results}、規則の一覧の形 {rules}、記録(直さないと決めた箇所の一覧を読めなかったときだけ渡る) {読めた, 誤り}、勧める案の有無 {番号, ある}(runs、results、rules は型)。型は「配列」か「ほか」
-- 画面の止め {文(1 行にした ListError の文)}。問題の 理由 は ListError の文(画面の止めでは、理由、直し方、終了コードの 3 つ)。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替えて渡し、戻す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('材料');
CREATE TABLE 材 AS SELECT 中身 AS j, 中身 ->> '$.種' AS 種, 中身 ->> '$.道' AS 道 FROM ファイル WHERE 名前 = '材料';
-- 直さないと決めた箇所の一覧が読めないか形に合わないときは、記録なしで続ける
CREATE VIEW 出す物(名前, 中身) AS SELECT '空で続ける', iif(EXISTS (SELECT 1 FROM 材 WHERE 種 = '記録' AND NOT (j ->> '$.読めた')), 'true', 'false');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 種, 道 || ' を読めない(' || ifnull(j ->> '$.code', 'JSON の形でない') || ')。' || (j ->> '$.step') || ' で書いたかを確かめる', '', 2 FROM 材 WHERE 種 = '読み取り'
  UNION ALL SELECT 種, '勧める案.json が配列でない', '', 2 FROM 材 WHERE 種 = '勧める案の形' AND j ->> '$.型' <> '配列'
  UNION ALL SELECT 種, 道 || ' を読めない。step 8-1 で書いたかを確かめる', '', 2 FROM 材 WHERE 種 = '一覧の読み取り'
  UNION ALL SELECT 種, 道 || ' が JSON の形でない', '', 2 FROM 材 WHERE 種 = '一覧の字の形'
  UNION ALL SELECT 種, 道 || ' が SARIF の形(runs[0].results の配列)でない', '', 2 FROM 材 WHERE 種 = 'SARIF の形' AND (j ->> '$.runs' <> '配列' OR j ->> '$.results' <> '配列')
  UNION ALL SELECT 種, 'DESIGN.mdの規則の一覧.json が rules の配列を持たない', '', 2 FROM 材 WHERE 種 = '規則の一覧の形' AND j ->> '$.rules' <> '配列'
  UNION ALL SELECT 種, '一覧の JSON に指摘 ' || (j ->> '$.番号') || ' の勧める案がない。step 8-3 の references/まとめ.sql/勧める案を足す.sql を実行する', '', 2 FROM 材 WHERE 種 = '勧める案の有無' AND NOT (j ->> '$.ある')
  UNION ALL SELECT 種, (j ->> '$.文') || '。', 'step 8-3 の references/まとめ.sql/勧める案を足す.sql を実行したかを確かめてから、もう一度実行する。', 2 FROM 材 WHERE 種 = '画面の止め';
-- ■ 一覧の確かめ.sql
-- 一覧の JSON(表「ファイル」の 一覧)の確かめ。外れを表「外」に入れる: 規則の番号が DESIGN.md に語としてあること(規則が消えた結果と、それだけが指す規則は除く)と、引用がその行にあること
-- プロジェクトのフォルダと DESIGN.md のパスは、値 根 と 値 設計、なければ 確定した入力.json(表「ファイル」の 入力)から取る。合否は、読み込む決まりが決める
-- 2 つ以上の step が使う理由: AI の結果の確かめ
CREATE TABLE 確路 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '根'), (SELECT 中身 ->> '$."プロジェクトのフォルダ"' FROM ファイル WHERE 名前 = '入力')) AS 根,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '設計'), (SELECT 中身 ->> '$."DESIGN.md のパス"' FROM ファイル WHERE 名前 = '入力')) AS 設計;
CREATE TABLE 確一 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '一覧';
CREATE TABLE 確指 AS SELECT j.key AS i, j.value AS r, j.value -> '$.properties' AS p FROM 確一, json_each(確一.v, '$.runs[0].results') j;
CREATE TABLE 使 AS SELECT ifnull(json_type(p, '$."規則が消えた"') = 'true', 0) AS 消, x.value AS id FROM 確指, json_each(json_insert(ifnull(p -> '$.related_rules', '[]'), '$[#]', r ->> '$.ruleId')) x;
CREATE TABLE 番 AS SELECT 0 AS 群, row_number() OVER (ORDER BY i) - 1 AS k, '/runs/0/results/' || (row_number() OVER (ORDER BY i) - 1) || '/ruleId' AS 場所, r ->> '$.ruleId' AS id FROM 確指 WHERE ifnull(json_type(p, '$."規則が消えた"'), '') <> 'true'
  UNION ALL SELECT 1, row_number() OVER (ORDER BY d.key) - 1, '/runs/0/tool/driver/rules/' || (row_number() OVER (ORDER BY d.key) - 1) || '/id', d.value ->> '$.id' FROM 確一, json_each(確一.v, '$.runs[0].tool.driver.rules') d
    WHERE NOT (d.value ->> '$.id' IN (SELECT id FROM 使 WHERE 消) AND d.value ->> '$.id' NOT IN (SELECT id FROM 使 WHERE NOT 消));
CREATE TABLE 引 AS SELECT i, r ->> '$.locations[0].physicalLocation.artifactLocation.uri' AS uri, r ->> '$.locations[0].physicalLocation.region.startLine' AS 始,
  CASE WHEN json_type(r, '$.locations[0].physicalLocation.region.endLine') = 'integer' THEN r ->> '$.locations[0].physicalLocation.region.endLine' ELSE r ->> '$.locations[0].physicalLocation.region.startLine' END AS 終,
  r ->> '$.locations[0].physicalLocation.region.snippet.text' AS 文 FROM 確指
  WHERE json_type(r, '$.locations[0].physicalLocation.region.startLine') = 'integer' AND ifnull(p ->> '$."前の回との比較"', '') <> 'なくなった' AND ifnull(p ->> '$.kind', '') <> 'insert' AND ifnull(json_type(p, '$."画面".file_guessed'), '') <> 'true';
CREATE TABLE 引路 AS SELECT 引.*, CASE WHEN substr(uri, 1, 1) = '/' THEN uri ELSE 基準内(根 || '/' || uri) END AS 路 FROM 引, 確路;
CREATE TABLE 外(群 INTEGER, k INTEGER, 行 TEXT);
INSERT INTO 外 SELECT 群, k, 場所 || ': 値 ' || id || ' が DESIGN.md に語としてない。直し方: 値を DESIGN.md にある番号に直す' FROM 番, 確路
  WHERE NOT 全文(設計) REGEXP ('(?<![A-Za-z0-9_\-])' || 逃がす(id) || '(?![A-Za-z0-9_\-])');
INSERT INTO 外 SELECT 2, i, '/runs/0/results/' || i || '/locations/0/physicalLocation/region/snippet/text: ' || CASE
    WHEN 全文(路) IS NULL THEN 'ファイル ' || uri || ' がない。直し方: ファイルのパスを直す'
    WHEN 始 > 行の数(路) THEN uri || ' は ' || CAST(行の数(路) AS INTEGER) || ' 行で、' || 始 || ' 行がない。直し方: 行の番号を直す'
    ELSE uri || ' の ' || 始 || ' 行から ' || 終 || ' 行に引用がない。直し方: 行の番号か引用を直す' END
  FROM 引路 WHERE 全文(路) IS NULL OR 始 > 行の数(路) OR instr(そろえ(行の範囲(路, 始, 終)), そろえ(文)) = 0;

-- ■ 一覧の確かめの合否.sql
-- 一覧の JSON の確かめの合否(形は呼ぶ側が ../共通/references/指摘の一覧.schema.json で確かめる)。テストが、書いた一覧を確かめるために読む
-- 先に: まとめ.sql/一覧の確かめ.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 理由, '', 1 FROM (
  SELECT -1 AS 群, 0 AS k, 'DESIGN.md ' || 設計 || ' を読めない。直し方: パスを確かめる' AS 理由 FROM 確路 WHERE 全文(設計) IS NULL
  UNION ALL SELECT 群, k, 行 FROM 外 WHERE (SELECT 全文(設計) FROM 確路) IS NOT NULL) ORDER BY 群, k;
-- ■ 一覧を書く.sql
-- step 8-1: 組み立てた一覧を確かめてから、指摘の一覧.json(調べ直しは調べ直しの結果.json)、直さないと決めた箇所の一覧.json(当たらなくなった記録があるとき)、一時フォルダの 一覧の指摘.json を書く。外れがあれば何も書かない。直さないと決めた箇所の一覧が壊れているときは、一覧だけを書いて終了コード 1。書けないときの終了コードは、指摘の一覧と記録が 1、一覧の指摘.json が 2
-- 呼び方は assets/手順の進め方/流れ.md の step 8-1
-- 先に: まとめ.sql/一覧を組み立てる.sql
-- 先に: まとめ.sql/一覧の確かめ.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 記 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '記録の路') AS 路, (SELECT 値 FROM 値 WHERE 名前 = '記録の誤り文') AS 誤り;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, '引数' AS 場所, '一時フォルダのファイルの引数が足りないか、余っている。' AS 理由, 'assets/手順の進め方/流れ.md の step 8-1 の形で、もう一度実行する。' AS 直し方, 2 AS 終了
    WHERE ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') = '' OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR EXISTS (SELECT 1 FROM 読 WHERE 路 IS NULL)
  UNION ALL SELECT 順, 路, 路 || iif(在るか(路), ' を JSON として読めない(' || 誤り, ' を読めない(' || substr(誤り, 1, instr(誤り || ':', ':') - 1)) || ')。', 書く元 || ' で ' || 名前(路) || ' を書き直してから、もう一度実行する。', 2 FROM 読 WHERE 誤り IS NOT NULL AND (NOT 任意 OR 在るか(路))
  UNION ALL SELECT 順, 路, 路 || ' が形のファイル ' || 形 || '.schema.json に合わない(' || replace(点, '中身 の ', '') || ')。', 書く元 || ' で ' || 名前(路) || ' を書き直してから、もう一度実行する。', 1 FROM 読 WHERE 点 IS NOT NULL
  UNION ALL SELECT 10, 路, (SELECT coalesce(group_concat(行, char(10) ORDER BY 群, k) || char(10), '') FROM 外 WHERE 全文((SELECT 設計 FROM 確路)) IS NOT NULL) || '理由: 書いた ' || 路 || ' が指摘の一覧の確かめに合わない(' || CASE WHEN 全文((SELECT 設計 FROM 確路)) IS NULL THEN 'DESIGN.md ' || (SELECT 設計 FROM 確路) || ' を読めない。直し方: パスを確かめる' ELSE (SELECT group_concat(行, ' / ') FROM (SELECT 行 FROM 外 ORDER BY 群, k LIMIT 3)) END || ')。' || char(10) || 'ユーザーが次にすること: このスクリプトか形のファイル(../共通/references/指摘の一覧.schema.json)の誤りなので、標準エラーの外れの行を添えて知らせる。', NULL, 1 FROM 出先 WHERE EXISTS (SELECT 1 FROM 外) OR 全文((SELECT 設計 FROM 確路)) IS NULL
) ORDER BY 順;

CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_group_array(json(w) ORDER BY o) FROM (
    SELECT 1 AS o, json_object('先', (SELECT 路 FROM 出先), 'json', json((SELECT v FROM 組上)), '形', '../references/指摘の一覧.schema.json') AS w
    UNION ALL SELECT 2, json_object('先', (SELECT 路 FROM 記), 'json', json((SELECT v FROM 材 WHERE 名 = '残す記録')), '形', '../references/直さないと決めた箇所の一覧.schema.json') WHERE EXISTS (SELECT 1 FROM 材 WHERE 名 = '残す記録') AND (SELECT 誤り FROM 記) IS NULL
    UNION ALL SELECT 3, json_object('先', (SELECT 値 FROM 値 WHERE 名前 = '一時') || '/一覧の指摘.json', 'json', json((SELECT v FROM 材 WHERE 名 = '表示用')), '形', '../references/一覧の指摘.schema.json') WHERE (SELECT 誤り FROM 記) IS NULL)
  -- 直さない記録が壊れているときは、一覧だけを書いてから中止する
  UNION ALL SELECT '後で中止', json_object('理由', 誤り || '。', '次', '直さないと決めた箇所の一覧.json を確かめてから、もう一度実行する。', '終了', 1) FROM 記 WHERE 誤り IS NOT NULL
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} が形のファイル {形} に合わない({件数} 件。{最初})。', '次', 'このスクリプトか読んだファイルの誤りなので、標準エラーの外れの行を添えて知らせる。', '終了', 1)
  -- 最初に書けなかった所で止める。終了コードと文は、指摘の一覧、直さない記録、一覧の指摘.json の順で違う
  UNION ALL SELECT '書けない', json_object(
    '理由', CASE WHEN r IS NOT NULL THEN r || '。' ELSE '{先} を書けない({コード})。' END,
    '次', CASE WHEN r IS NOT NULL THEN '直さないと決めた箇所の一覧.json を確かめてから、もう一度実行する。' WHEN t THEN '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。' ELSE 'フォルダの権限を確かめてから、もう一度依頼する。' END,
    '終了', iif(t, 2, 1), '止める', json('true'))
    FROM (SELECT r, r IS NULL AND NOT 一覧 AND EXISTS (SELECT 1 FROM 値 WHERE 名前 = '書けない表示') AS t
      FROM (SELECT 一覧, CASE WHEN NOT 一覧 AND EXISTS (SELECT 1 FROM 材 WHERE 名 = '残す記録') THEN (SELECT 値 FROM 値 WHERE 名前 = '書けない記録') END AS r
        FROM (SELECT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '書けない一覧') AS 一覧)))
  UNION ALL SELECT '表示', json_array('書いた: ' || (SELECT 路 FROM 出先) || '(' || (SELECT json_array_length(比, '$.results') FROM 基) || ' 件)') WHERE (SELECT 誤り FROM 記) IS NULL;
-- ■ 一覧を組み立てる.sql
-- step 8-1: 突き合わせた結果から、指摘の一覧(SARIF 2.1.0)を組み立てて、表「ファイル」の 一覧 に入れる。まとめ.sql/一覧の確かめ.sql より先に読み込む
-- 相対のパス、表示用の指摘の配列、直さないと決めた箇所の記録は、scripts/list-sarif.mjs の事実(--事実)から取る
CREATE TABLE 読元(順 INTEGER, 名 TEXT, 書く元 TEXT, 形 TEXT, 任意 INTEGER);
INSERT INTO 読元 VALUES (1, '入力', 'step 2-4 の resolve-inputs.mjs', '確定した入力', 0), (2, '突き合わせ', 'step 7-1 の compare-findings.mjs', '突き合わせた結果', 0),
  (3, '組', 'step 5-2', '画面のファイルと当てる節の組', 0), (4, '設計の規則', 'step 4-2 の read-design-md.mjs', 'DESIGN.mdの規則の一覧', 0),
  (5, '外した', 'step 6-7 の merge-findings.js', '外した指摘', 0), (6, '決まらない', 'step 6-7 の merge-findings.js', '決まらなかった箇所', 1),
  (7, '測った', 'step 6-1 の photograph-screens.mjs', '測った値', 1);
CREATE TABLE 読 AS SELECT n.*, (SELECT 値 FROM 値 WHERE 名前 = n.名 || 'のパス') AS 路, (SELECT 値 FROM 値 WHERE 名前 = n.名 || 'の誤り') AS 誤り,
  (SELECT group_concat(e.value, ' / ') FROM ファイル f, json_each(f.中身) e WHERE f.名前 = n.名 || 'の外れ') AS 点 FROM 読元 n;
CREATE TABLE 材(名 TEXT PRIMARY KEY, v TEXT);
INSERT OR IGNORE INTO 材 SELECT 名前, 中身 FROM ファイル WHERE 名前 IN ('入力', '突き合わせ', '組', '設計の規則', '外した', '決まらない', '測った', '相対', '残す記録', '表示用', '記録の外れ');
CREATE TABLE 基 AS SELECT i.v AS 入, c.v AS 比, d.v AS 設, i.v ->> '$."プロジェクトのフォルダ"' AS 根, ifnull(i.v ->> '$."調べ直しか"' = '調べ直し', 0) AS 直,
  (SELECT v FROM 材 WHERE 名 = '相対') AS 対 FROM (SELECT 1) LEFT JOIN 材 i ON i.名 = '入力' LEFT JOIN 材 c ON c.名 = '突き合わせ' LEFT JOIN 材 d ON d.名 = '設計の規則';
CREATE TABLE 対応 AS SELECT e.key AS 元, e.value AS 先 FROM 基, json_each(ifnull(基.対, '{}')) e;
CREATE TABLE 出先 AS SELECT CASE WHEN 直 THEN (入 ->> '$."書く先のフォルダ"') || '/調べ直しの結果.json' ELSE (入 ->> '$."結果のフォルダ"') || '/指摘の一覧.json' END AS 路 FROM 基;
-- 照合した画面のファイルと、結果があるファイル
CREATE TABLE 照 AS SELECT j.key AS k, (SELECT 先 FROM 対応 WHERE 元 = j.value ->> '$.file') AS f FROM 材, json_each(材.v) j WHERE 材.名 = '組';
CREATE TABLE 有 AS SELECT r.value ->> '$.locations[0].physicalLocation.artifactLocation.uri' AS uri FROM 基, json_each(基.比, '$.results') r;
-- 画面で確かめていない規則。語は、開いたあとに出る部品の語(大文字と小文字を区別しない)で、上から順に最初に当たる 1 つを書く
CREATE TABLE 語(k INTEGER PRIMARY KEY, w TEXT);
INSERT INTO 語(w) VALUES ('押したとき'), ('押したあと'), ('押すと'), ('押下'), ('ホバー'), ('hover'), ('指を乗せ'), ('マウスを乗せ'), ('フォーカス'), ('focus'), ('active'), ('選択中'), ('メニュー'), ('ドロップダウン'), ('ダイアログ'), ('モーダル'), ('ツールチップ'), ('tooltip'), ('トースト'), ('通知'), ('ポップオーバー'), ('開いた'), ('開くと'), ('展開'), ('読み込み中'), ('ローディング'), ('loading'), ('エラーの表示'), ('エラーメッセージ'), ('入力の誤り'), ('disabled'), ('無効の状態');
CREATE TABLE 規 AS SELECT j.key AS k, j.value ->> '$.id' AS id, j.value ->> '$.section' AS 節,
  lower(ifnull(j.value ->> '$.text', '') || char(10) || ifnull(j.value ->> '$.pass_example', '') || char(10) || ifnull(j.value ->> '$.fail_example', '')) AS 体
  FROM 基, json_each(基.設, '$.rules') j WHERE j.value ->> '$.where' IN ('画面', 'コードと画面');
CREATE TABLE 画面数 AS SELECT ifnull((SELECT json_array_length(入 -> '$."画面のパスの一覧"') FROM 基), 0) AS n;
CREATE TABLE 比無 AS SELECT EXISTS (SELECT 1 FROM 材, json_each(材.v) m, json_each(m.value, '$.contrast') e WHERE 材.名 = '測った' AND json_type(e.value, '$.ratio') = 'null') AS v;
CREATE TABLE 未 AS SELECT k, id, CASE
    WHEN (SELECT n FROM 画面数) = 0 THEN '画面のパスがない'
    WHEN (SELECT w FROM 語 WHERE instr(規.体, lower(w)) ORDER BY 語.k LIMIT 1) IS NOT NULL THEN '開いたあとに出る部品(語「' || (SELECT w FROM 語 WHERE instr(規.体, lower(w)) ORDER BY 語.k LIMIT 1) || '」)。読み込み直後の画面の写真と測った値には出ない'
    WHEN 節 = 'Motion' THEN '動き。写真は動きを写さない'
    WHEN (SELECT v FROM 比無) AND (instr(体, '色の比') OR instr(体, 'コントラスト') OR instr(体, 'contrast')) THEN '色の比が決まらない(測った値の contrast に ratio が null の文字がある)'
  END AS 理由 FROM 規;
-- 画面ごとに開けた利用者(画面の並びは最初に出た順、利用者は最後の行)
CREATE TABLE 利 AS SELECT url, min(k) AS 初, (SELECT m2.value -> '$."利用者"' FROM 材 x, json_each(x.v) m2 WHERE x.名 = '測った' AND m2.value ->> '$.url' = t.url ORDER BY m2.key DESC LIMIT 1) AS 利用者
  FROM (SELECT m.key AS k, m.value ->> '$.url' AS url FROM 材, json_each(材.v) m WHERE 材.名 = '測った') t GROUP BY url;
CREATE TABLE 性(順 INTEGER, 名 TEXT, v TEXT);
INSERT INTO 性 SELECT 1, '回', CASE WHEN 直 THEN 入 -> '$."調べ直しの回"' ELSE '1' END FROM 基;
INSERT INTO 性 SELECT 2, 'プロジェクトのフォルダ', 入 -> '$."プロジェクトのフォルダ"' FROM 基;
INSERT INTO 性 SELECT 3, 'DESIGN.md のパス', json_quote((SELECT 先 FROM 対応 WHERE 元 = 入 ->> '$."DESIGN.md のパス"')) FROM 基;
INSERT INTO 性 SELECT 4, 'DESIGN.md の版', 入 -> '$."DESIGN.md の版"' FROM 基;
INSERT INTO 性 SELECT 5, '範囲', 入 -> '$."調べる範囲"' FROM 基;
INSERT INTO 性 SELECT 6, '入口のファイルか', json(CASE WHEN ifnull(入 ->> '$."入口のファイルか"' = '入口のファイル', 0) THEN 'true' ELSE 'false' END) FROM 基;
INSERT INTO 性 SELECT 7, '画面', ifnull(nullif(入 -> '$."画面のパスの一覧"', 'null'), '[]') FROM 基;
INSERT INTO 性 SELECT 8, '画面の利用者', (SELECT json_group_array(json_object('画面', url, '利用者', json(利用者)) ORDER BY 初) FROM 利) WHERE EXISTS (SELECT 1 FROM 利);
INSERT INTO 性 SELECT 9, '照合した画面のファイル', (SELECT json_group_array(f ORDER BY k) FROM 照);
INSERT INTO 性 SELECT 10, '直した画面のファイル', (SELECT json_group_array((SELECT 先 FROM 対応 WHERE 元 = j.value) ORDER BY j.key) FROM json_each(ifnull(入 -> '$."直した画面のファイルの一覧"', '[]')) j) FROM 基 WHERE 直;
INSERT INTO 性 SELECT 11, '前の回の一覧', 入 -> '$."前の回の一覧の json"' FROM 基 WHERE 直;
INSERT INTO 性 SELECT 12, '前の回の DESIGN.md の版', 入 -> '$."前の回の DESIGN.md の版"' FROM 基 WHERE 直 AND ifnull(入 ->> '$."前の回の DESIGN.md の版"', '') <> '';
INSERT INTO 性 SELECT 13, '合格', (SELECT json_group_array(f ORDER BY k) FROM 照 WHERE f NOT IN (SELECT uri FROM 有 WHERE ifnull(uri, '') <> ''));
INSERT INTO 性 SELECT 14, '画面で確かめていない規則', (SELECT json_group_array(json_object('規則の番号', id, '理由', 理由) ORDER BY k) FROM 未 WHERE 理由 IS NOT NULL);
INSERT INTO 性 SELECT 15, '直し方の案を出せなかった箇所', (SELECT json_group_array(json((SELECT json_group_object(n, json(v) ORDER BY o) FROM (
      SELECT 1 AS o, 'ruleId' AS n, d.value -> '$.rule_id' AS v
      UNION ALL SELECT 2, 'file', d.value -> '$.file' WHERE ifnull(d.value ->> '$.file', '') <> ''
      UNION ALL SELECT 3, 'line', d.value -> '$.line' WHERE json_type(d.value, '$.line') IN ('integer', 'real') AND d.value ->> '$.line' >= 1 AND d.value ->> '$.line' = CAST(d.value ->> '$.line' AS INTEGER)
      UNION ALL SELECT 4, 'problem', d.value -> '$.problem'
      UNION ALL SELECT 5, 'undefined_vars', ifnull(nullif(d.value -> '$.undefined_vars', 'null'), '[]')) WHERE v IS NOT NULL)) ORDER BY d.key)
  FROM 材, json_each(材.v) d WHERE 材.名 = '外した');
INSERT INTO 性 SELECT 16, '決まらなかった箇所', (SELECT json_group_array(json_object('ruleId', json(u.value -> '$.rule_id'), 'file', json(u.value -> '$.file'), 'line', json(u.value -> '$.line'), 'reason', json(u.value -> '$.reason')) ORDER BY u.key) FROM 材, json_each(材.v) u WHERE 材.名 = '決まらない')
  WHERE EXISTS (SELECT 1 FROM 材, json_each(材.v) u WHERE 材.名 = '決まらない');
INSERT INTO 性 SELECT 17, 'DESIGN.md の形に合わない点', ifnull(nullif(設 -> '$.mismatches', 'null'), '[]') FROM 基;
INSERT INTO 性 SELECT 18, '当たらなくなった直さない記録', 比 -> '$."当たらなくなった直さない記録"' FROM 基;
CREATE TABLE 組上 AS SELECT json_object('$schema', 'https://json.schemastore.org/sarif-2.1.0.json', 'version', '2.1.0', 'runs', json_array(json_object(
    'tool', json_object('driver', json_object('name', 'checking-ui-against-design-md', 'rules', json(比 -> '$.rules'))),
    'originalUriBaseIds', json_object('%SRCROOT%', json_object('uri', (SELECT 値 FROM 値 WHERE 名前 = '根URI'))),
    'results', json(比 -> '$.results'),
    'properties', json((SELECT json_group_object(名, json(v) ORDER BY 順) FROM 性 WHERE v IS NOT NULL))))) AS v
  FROM 基 WHERE 対 IS NOT NULL;
INSERT INTO ファイル(名前, 中身) SELECT '一覧', v FROM 組上;
-- ■ 上限の決まりの判定.sql
-- 目的: scripts/merge-findings.js が流す決まり。指摘の規則が、入力の上限(桁数、文字数)の決まりかを決める
-- 引数: 文=<指摘ごとの「規則の引用、改行、規則の番号と文」の配列の JSON>
-- 出す物: 結果(文の順の真偽)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('文');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- 規則の番号はプロジェクトごとに違い、番号では上限の決まりを見分けられないため、規則の文の語で見分ける。maxlength と minlength は、大文字と小文字を分けない
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', (SELECT json_group_array(json(iif(
    regexp('[Mm][Aa][Xx][Ll][Ee][Nn][Gg][Tt][Hh]|[Mm][Ii][Nn][Ll][Ee][Nn][Gg][Tt][Hh]|入力桁数|(入力|文字)[^。]{0,10}(桁数|文字数|上限)', e.value), 'true', 'false')) ORDER BY e.key)
  FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '文');
-- ■ 下調べの呼び出しの確かめ.sql
-- 目的: search-violation-examples.js が流す決まり。呼び出しの引数がそろっているかと、画面のファイルを読めるかで、下調べを止める理由と次にすることを決める
-- 引数: 呼び出し=<design、out、数(画面のファイルの引数の数)、読めない(最初の読めない画面のファイルの {道, 理由}。なければ NULL)の JSON>
-- 終了コード: 2 は、呼び出しの誤りか、画面のファイルを読めない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('呼び出し');
CREATE TABLE 入 AS SELECT 中身 ->> '$."design"' AS design, 中身 ->> '$."out"' AS 出力, 中身 ->> '$."数"' AS 数, 中身 ->> '$."読めない"."道"' AS 道, 中身 ->> '$."読めない"."理由"' AS 理由 FROM ファイル WHERE 名前 = '呼び出し';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, 終了 FROM (
    SELECT 1 AS 順, '' AS 場所, '呼び出しの誤り: --design、--out と、画面のファイルが 1 つ以上要る' AS 理由, 'node "<SKILL.md があるフォルダ>/scripts/search-violation-examples.js" --design "<DESIGN.md のパス>" --out "<書く JSON のパス>" "<画面のファイルのパス>"... の形で、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 入 WHERE ifnull(design, '') = '' OR ifnull(出力, '') = '' OR 数 = 0
    -- 呼び出しの誤りがあるときは、画面のファイルより先に呼び出しの誤りで止める
    UNION ALL SELECT 2, 道, '画面のファイル ' || 道 || ' を読めない(' || 理由 || ')', '画面のファイルのパスと権限を確かめ、画面のファイルと当てる節の組.json を直してから、もう一度実行する。', 2 FROM 入 WHERE 道 IS NOT NULL
  ) ORDER BY 順 LIMIT 1;
-- ■ 下調べの対象.sql
-- 目的: search-violation-examples.js が流す決まり。ボタンの位置の規則、コードを探す規則、位置を決める CSS の指定を選ぶ
-- 引数: 対象=<{文: [規則の文]} か {探す: [[確かめる場所, 検索の形の数]]} か {指定: [[CSS のプロパティ, 値]]} の JSON>
-- 終了コード: 0 だけ(止まる条件はない)
-- 2 つ以上の step が使う理由: 引数の違い
-- 出す物: 位置の規則、探す規則、位置の指定のそれぞれに、選んだ要素の、渡した配列の中の位置(0 から)
-- 大文字と小文字を区別しない語は、regexp に区別しない指定がないので、[Aa] の形で書く
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('対象');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 入 AS SELECT 中身 FROM ファイル WHERE 名前 = '対象';
-- ボタンの位置の決まりは、DESIGN.md を作るたびに置く節が変わるので、節でなく規則の文で決める。ボタンの大きさや数の決まりを除くため、位置の語も見る
CREATE VIEW 位置の規則(位置) AS
  SELECT e.key FROM 入, json_each(入.中身, '$."文"') AS e
  WHERE regexp('ボタン|\b[Bb][Uu][Tt][Tt][Oo][Nn]', e.value)
    AND regexp('中央|左|右|端|上部|下部|配置|置く|揃え|そろえ|並べ|\b(?:[Cc][Ee][Nn][Tt][Ee][Rr]|[Ll][Ee][Ff][Tt]|[Rr][Ii][Gg][Hh][Tt]|[Aa][Ll][Ii][Gg][Nn])', e.value);
-- 画面だけで確かめる規則をコードで探さないため、確かめる場所に「コード」を含む規則のうち、検索の形を持つものを選ぶ
CREATE VIEW 探す規則(位置) AS
  SELECT e.key FROM 入, json_each(入.中身, '$."探す"') AS e
  WHERE regexp('コード', e.value ->> 0) AND (e.value ->> 1) > 0;
CREATE VIEW 位置の指定(位置) AS
  SELECT 位置 FROM (SELECT e.key AS 位置, lower(e.value ->> 0) AS プロパティ, e.value ->> 1 AS 値の字 FROM 入, json_each(入.中身, '$."指定"') AS e)
  WHERE CASE
    -- margin の数の値は間隔の指定で、位置をそろえる指定でないため、auto のときだけ数える
    WHEN プロパティ GLOB 'margin*' THEN regexp('\b[Aa][Uu][Tt][Oo]\b', 値の字)
    -- inherit などの値は、向きを自分で決めないため、寄せる向きの値だけを数える
    WHEN プロパティ = 'text-align' THEN regexp('\b(?:[Ll][Ee][Ff][Tt]|[Rr][Ii][Gg][Hh][Tt]|[Cc][Ee][Nn][Tt][Ee][Rr]|[Ss][Tt][Aa][Rr][Tt]|[Ee][Nn][Dd])\b', 値の字)
    -- none や inherit などの値は、位置を決めない指定なので除く
    ELSE NOT regexp('\b(?:[Nn][Oo][Nn][Ee]|[Ii][Nn][Hh][Ee][Rr][Ii][Tt]|[Ii][Nn][Ii][Tt][Ii][Aa][Ll]|[Uu][Nn][Ss][Ee][Tt])\b', 値の字)
  END;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '位置の規則', (SELECT json_group_array(位置) FROM 位置の規則)
  UNION ALL SELECT '探す規則', (SELECT json_group_array(位置) FROM 探す規則)
  UNION ALL SELECT '位置の指定', (SELECT json_group_array(位置) FROM 位置の指定);
-- ■ 依頼の止め.sql
-- make-fix-request.mjs の止まる条件、理由と次にすることの文、選べる指摘。入力「材料」は {種, …}。種ごとの欄は、一覧の形 {道, code, 行}、選べる指摘 {指摘: [{display, not_found_again}], 表示: [選べる表示の名前]}、記録の読み取り {道, 誤り}、選び直し {道}、答え {道, 文, 終える答え}、選べる指摘の数 {道, 件}、答えの読み {道, 古い, ok, unknown, bad}
-- 問題の 終了 は make-fix-request.mjs の終了コードで、終了 1 の 理由 は「理由: 」、直し方 は「ユーザーが次にすること: 」のあとの文、終了 5 と 6 の 理由 は標準出力の 1 行。出す物「位置」は、選べる指摘の、指摘の中の位置。出す物「選び直し」は、選び直してもらうときの次にすることの文。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替えて渡し、戻す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('材料');
CREATE TABLE 材 AS SELECT 中身 AS j, 中身 ->> '$.種' AS 種, 中身 ->> '$.道' AS 道 FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 欠け(文) AS SELECT '一覧にない番号: ' || group_concat(e.value, '、' ORDER BY e.key) FROM 材, json_each(材.j, '$.unknown') e HAVING count(*) > 0;
CREATE VIEW 不明(文) AS SELECT '読み取れない返事: ' || group_concat(e.value, '、' ORDER BY e.key) FROM 材, json_each(材.j, '$.bad') e HAVING count(*) > 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 種, 道 || ' が指摘の一覧の形に合わない(' || ifnull((SELECT group_concat(e.value, ' / ' ORDER BY e.key) FROM json_each(材.j, '$.行') e WHERE e.key < 3), '') || ')。', '突き合わせ直して一覧を作り直してから、もう一度実行する。', 1
    FROM 材 WHERE 種 = '一覧の形' AND j ->> '$.code' IS NOT 0
  UNION ALL SELECT 種, (j ->> '$.誤り') || '。', 道 || ' を別のフォルダに移してから、もう一度「直して」と頼む。', 1 FROM 材 WHERE 種 = '記録の読み取り'
  -- 前後の空白(JavaScript の \s の字)と句点の違いで、読めない答えにしないため
  UNION ALL SELECT 種, '直しを頼まずに終えます。一覧の HTML: ' || 道, '', 6 FROM 材 WHERE 種 = '答え'
    AND trim(j ->> '$.文', char(9, 10, 11, 12, 13, 32, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197, 8198, 8199, 8200, 8201, 8202, 8232, 8233, 8239, 8287, 12288, 65279, 12290)) = j ->> '$.終える答え'
  UNION ALL SELECT 種, '選べる指摘が 0 件なので、直しを頼みません。一覧の HTML: ' || 道, '', 6 FROM 材 WHERE 種 = '選べる指摘の数' AND j ->> '$.件' = 0
  UNION ALL SELECT 種, (j ->> '$.古い') || '。今の一覧の HTML ' || 道 || ' で選び直してください。', '', 5 FROM 材 WHERE 種 = '答えの読み' AND j ->> '$.古い' <> ''
  UNION ALL SELECT 種, ifnull((SELECT 文 FROM 欠け), '') || iif(EXISTS (SELECT 1 FROM 欠け) AND EXISTS (SELECT 1 FROM 不明), '。', '') || ifnull((SELECT 文 FROM 不明), ''), '', 5
    FROM 材 WHERE 種 = '答えの読み' AND j ->> '$.古い' = '' AND NOT (j ->> '$.ok');
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '位置', (SELECT json_group_array(e.key ORDER BY e.key) FROM 材, json_each(材.j, '$.指摘') e
    WHERE e.value ->> '$.display' IN (SELECT value FROM json_each(材.j, '$.表示')) AND NOT ifnull(e.value ->> '$.not_found_again', 0))
  UNION ALL SELECT '選び直し', json_quote(道 || ' の「直す指摘を選ぶ」で選び直し、「チャットに貼る文をコピー」でできた文を、チャットに貼る。') FROM 材 WHERE 種 = '選び直し';
-- ■ 写真の合否.sql
-- 目的: scripts/photograph-screens.mjs が流す決まり。写真を撮れる前提と、撮ったあとの合否と、JSON が形のファイルに合うかの合否を決め、理由の文を作る
-- 引数: 事=<{問い, …} の JSON>。問いごとの欄は次のとおり
--   前提: 画面(依頼の画面のパスの配列)、e2e(e2e/ の道)、流す(lib/run-e2e.mjs があるか)、設定(e2e.config.ts があるか)、集め(権限の材料を集めた結果の {status, stderr}。集める前は欄がない)
--   書くか: 状態(直しの案の 1 ファイルの status)
--   書き換え: ある(書くファイルがあるか)
--   前の写真、直したあと: 開けなかった(写真の一覧.json の欄「開けなかった画面」)
--   照合: 開けなかった(画面ごとの文の配列)
--   前で開けない: 試した数(試した利用者の数)、group(画面の権限のグループ。決まらないときは null)、理由の並び(利用者ごとの「<名前>: <理由>」)
--   照合で開けない: パス(画面のパス)、理由の並び(利用者と幅ごとの理由。試した利用者がないときは空)
--   前提の次: 数(/ で始まる画面のパスの数)。前提がそろわないときに、ユーザーが次にすることの文を返す
--   直したあとで開けない: 理由(開けなかった理由)
--   準備情報の読み: 誤り(準備情報.json を JSON として読めないときの誤りの文)
--   形: 名(確かめた JSON のファイルの名前)、形の名、任意(形のファイルがないときに確かめないか)、形がある(形のファイルがあるか)、code と lines(確かめる.mjs の runShape の結果)
-- 出す物: 値。問いが「書くか」なら真偽、「準備情報の読み」なら {status, stderr}、ほかは理由の文。問題がないときは null
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('事');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事 AS SELECT 中身 AS j, 中身 ->> '$.問い' AS 問い FROM ファイル WHERE 名前 = '事';
CREATE VIEW 画面(順, パス, 斜線で始まる) AS SELECT e.key, e.value, substr(e.value, 1, 1) = '/' FROM 事, json_each(事.j, '$.画面') AS e;
CREATE VIEW 開けない(順, パス, 理由) AS SELECT e.key, e.value ->> '$.画面のパス', e.value ->> '$.理由' FROM 事, json_each(事.j, '$.開けなかった') AS e;
CREATE VIEW 直したあとの開けない AS SELECT * FROM 開けない WHERE substr(理由, 1, 6) = '直したあとに';
CREATE VIEW 出す物(名前, 中身) AS SELECT '値', CASE 問い
    WHEN '前提' THEN json_quote(CASE
      WHEN NOT EXISTS (SELECT 1 FROM 画面) THEN '画面のパスが、依頼の文にない'
      WHEN EXISTS (SELECT 1 FROM 画面 WHERE NOT 斜線で始まる) THEN '画面のパス ' || (SELECT group_concat(パス, '、' ORDER BY 順) FROM 画面 WHERE NOT 斜線で始まる) || ' が、/ で始まらない(URL でなく、/app/orders/search の形のパスで書く)'
      WHEN NOT (j ->> '$.流す' AND j ->> '$.設定') THEN (j ->> '$.e2e') || ' に lib/run-e2e.mjs か e2e.config.ts がない(e2e/ の仕組みがない)'
      -- 集めの結果の status が数の 0 でないときは、標準エラーの最初の「理由: 」の行を理由に入れる
      WHEN json_type(j, '$.集め') IS NOT NULL AND NOT (coalesce(json_type(j, '$.集め.status') = 'integer', 0) AND coalesce(j ->> '$.集め.status' = 0, 0))
        THEN '権限の材料を集められない(' || coalesce((SELECT value FROM json_each(分ける(j ->> '$.集め.stderr', char(10))) WHERE substr(value, 1, 4) = '理由: ' ORDER BY key LIMIT 1), '理由不明') || ')' END)
    WHEN '書くか' THEN iif(coalesce(json_type(j, '$.状態') = 'text' AND j ->> '$.状態' = '書く', 0), 'true', 'false')
    WHEN '書き換え' THEN json_quote(CASE WHEN NOT (j ->> '$.ある') THEN '書き換えたファイルがない' END)
    WHEN '前の写真' THEN json_quote((SELECT '開けない画面がある(' || group_concat(パス || ': ' || 理由, '。' ORDER BY 順) || ')' FROM 開けない HAVING count(*) > 0))
    WHEN '前で開けない' THEN json_quote('どの利用者でも開けなかった(' || CASE
      WHEN NOT (j ->> '$.試した数') THEN iif(j ->> '$.group' IS NULL, 'ログインできる利用者が e2e/ にいない', '権限のグループ「' || (j ->> '$.group') || '」の利用者が e2e/ にいない')
      ELSE (SELECT group_concat(value, '。' ORDER BY key) FROM json_each(j, '$.理由の並び')) END || ')')
    WHEN '直したあとで開けない' THEN json_quote('直したあとに開けなかった(' || (j ->> '$.理由') || ')')
    WHEN '照合で開けない' THEN json_quote((j ->> '$.パス') || ': どの利用者でも開けなかった(' || coalesce((SELECT group_concat(value, '。' ORDER BY key) FROM json_each(j, '$.理由の並び')), 'ログインできる利用者が e2e/ にいない') || ')')
    -- 誤りの文は 1 行目だけを理由に入れる
    WHEN '準備情報の読み' THEN json_object('status', 2, 'stderr', '理由: 権限の材料の集めが止まった(' || substr(j ->> '$.誤り', 1, instr((j ->> '$.誤り') || char(10), char(10)) - 1) || ')。' || char(10) || 'ユーザーが次にすること: e2e/info/準備情報.json と e2e/lib/users.mjs を確かめてから、もう一度依頼する。' || char(10))
    WHEN '前提の次' THEN json_quote(iif(j ->> '$.数' = 0, '画面のパスを書いて、もう一度依頼する', 'setting-up-e2e-test-harness で E2E テストを実行する仕組みを作る'))
    WHEN '直したあと' THEN json_quote((SELECT '直したあとに開けなくなった画面がある(' || group_concat(パス, '、' ORDER BY 順) || ')' FROM 直したあとの開けない HAVING count(*) > 0))
    WHEN '照合' THEN json_quote((SELECT '画面を開けない(' || group_concat(value, ' / ' ORDER BY key) || ')' FROM json_each(j, '$.開けなかった') HAVING count(*) > 0))
    -- 理由に入れる外れの行は、先頭の 3 件まで
    WHEN '形' THEN json_quote(CASE WHEN (j ->> '$.任意' AND NOT (j ->> '$.形がある')) OR j ->> '$.code' = 0 THEN NULL
      ELSE (j ->> '$.名') || ' が形のファイル ' || (j ->> '$.形の名') || '.schema.json に合わない(' || coalesce((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(j, '$.lines') WHERE key < 3), '') || ')' END)
  END FROM 事;
-- ■ 勧める案を足す.sql
-- 先に: まとめ.sql/一覧の確かめ.sql
-- step 8-3: 決めてもらう指摘(直し方の案が 2 つ以上あり、選べる表示の指摘)ごとに、勧める案の番号と理由を、一覧の JSON の結果の properties に書き足す
-- 呼び方は SKILL.md の step 8-3(assets/手順の進め方/流れ.md)。足すのは 2 つの欄だけなので、一覧の形、規則の番号、引用は、書く前の中身で確かめる(外れたときは何も書かない)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 一 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '一時') AS 一時;
CREATE TABLE 読 AS SELECT n.順, n.名, n.書く元, n.形, (SELECT 値 FROM 値 WHERE 名前 = n.名 || 'のパス') AS 路, (SELECT 値 FROM 値 WHERE 名前 = n.名 || 'の誤り') AS 誤り,
  (SELECT group_concat(e.value, ' / ') FROM ファイル f, json_each(f.中身) e WHERE f.名前 = n.名 || 'の外れ') AS 点
  FROM (SELECT 1 AS 順, '入力' AS 名, 'step 2-4 の resolve-inputs.mjs' AS 書く元, '確定した入力' AS 形 UNION ALL SELECT 2, '規則', 'step 4-2 の read-design-md.mjs', 'DESIGN.mdの規則の一覧' UNION ALL SELECT 3, '案', 'step 8-2', '勧める案' UNION ALL SELECT 4, '一覧', 'step 8-1', '指摘の一覧') n;
CREATE TABLE 入 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '入力';
CREATE TABLE 一覧 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '一覧';
CREATE TABLE 路 AS SELECT v ->> '$."プロジェクトのフォルダ"' AS 根, v ->> '$."DESIGN.md のパス"' AS 設計,
  基準内((v ->> CASE WHEN v ->> '$."調べ直しか"' = '調べ直し' THEN '$."書く先のフォルダ"' ELSE '$."結果のフォルダ"' END) || '/' || CASE WHEN v ->> '$."調べ直しか"' = '調べ直し' THEN '調べ直しの結果.json' ELSE '指摘の一覧.json' END) AS 先,
  (SELECT 値 FROM 値 WHERE 名前 = '一覧のパス') AS 渡 FROM 入;

CREATE TABLE 指 AS SELECT j.key AS i, j.value AS r, j.value -> '$.properties' AS p FROM 一覧, json_each(一覧.v, '$.runs[0].results') j;
-- 決めてもらう指摘で、選べる表示(残っている、新しく出た)のもの
CREATE TABLE 決 AS SELECT i, p -> '$.number' AS 番号 FROM 指 WHERE json_type(p, '$.decision_needed') = 'true' AND ifnull(p ->> '$."直さない記録との照合"', '') NOT IN ('別の決まりの指摘', '直さないと決めた')
  AND (ifnull(p ->> '$."前の回との比較"', '') IN ('新しく出た', '変わらない', '変わった')
    OR (ifnull(json_type(p, '$."範囲の外"'), '') <> 'true' AND ifnull(json_type(p, '$."規則が消えた"'), '') <> 'true' AND ifnull(json_type(p, '$."直した記録にある"'), '') <> 'true'));
CREATE TABLE 案 AS SELECT 決.i, 決.番号, (SELECT a.value FROM ファイル f, json_each(f.中身) a WHERE f.名前 = '案' AND a.value -> '$.number' = 決.番号 ORDER BY a.key LIMIT 1) AS v FROM 決;

-- 勧める案の理由。勧める案とほかの案の値が違う最初の観点(a)(b)(c)を書き、比のある案の比を添える
CREATE TABLE 肢 AS SELECT 案.i, o.key AS k, o.value ->> '$.option' AS n, ifnull(json_type(o.value, '$.uses_known_values') = 'true', 0) AS a, ifnull(json_type(o.value, '$.changes_design_md') <> 'true', 1) AS b,
  o.value -> '$.ratio' AS 比, ifnull(json_type(o.value, '$.ratio_ok'), 'なし') AS 可, (o.value ->> '$.option' = 案.v ->> '$.recommended') AS 勧 FROM 案, json_each(案.v, '$.options') o;
CREATE TABLE 勧 AS SELECT * FROM 肢 WHERE 勧 AND (i, k) IN (SELECT i, min(k) FROM 肢 WHERE 勧 GROUP BY i);
CREATE TABLE 理 AS SELECT 案.i, ifnull(CASE WHEN r.i IS NULL THEN NULL
    WHEN EXISTS (SELECT 1 FROM 肢 x WHERE x.i = 案.i AND x.a <> r.a) THEN '(a) 定義のある値だけを使う案は 案 ' || ifnull((SELECT group_concat(n, '、' ORDER BY k) FROM 肢 x WHERE x.i = 案.i AND x.a), '') || '、使わない案は 案 ' || ifnull((SELECT group_concat(n, '、' ORDER BY k) FROM 肢 x WHERE x.i = 案.i AND NOT x.a), '')
    WHEN EXISTS (SELECT 1 FROM 肢 x WHERE x.i = 案.i AND x.b <> r.b) THEN '(b) DESIGN.md を書き換えない案は 案 ' || ifnull((SELECT group_concat(n, '、' ORDER BY k) FROM 肢 x WHERE x.i = 案.i AND x.b), '') || '、書き換える案は 案 ' || ifnull((SELECT group_concat(n, '、' ORDER BY k) FROM 肢 x WHERE x.i = 案.i AND NOT x.b), '')
    WHEN EXISTS (SELECT 1 FROM 肢 x WHERE x.i = 案.i AND x.可 <> r.可) THEN '(c) 色の比が ' || concat_ws('、',
      '4.5:1 以上の案は 案 ' || (SELECT group_concat(n, '、' ORDER BY k) FROM 肢 x WHERE x.i = 案.i AND x.可 = 'true'),
      '4.5:1 より低い案は 案 ' || (SELECT group_concat(n, '、' ORDER BY k) FROM 肢 x WHERE x.i = 案.i AND x.可 = 'false'),
      '比を出せない案は 案 ' || (SELECT group_concat(n, '、' ORDER BY k) FROM 肢 x WHERE x.i = 案.i AND x.可 IN ('null', 'なし'))) END,
    '(a)、(b)、(c) で案の差がないので、案の番号の小さい案が先になった')
  || ifnull('。(c) の比: ' || (SELECT group_concat('案 ' || n || ' は ' || 比 || ':1', '、' ORDER BY k) FROM 肢 x WHERE x.i = 案.i AND x.比 IS NOT NULL AND x.比 <> 'null'), '') AS 理由
  FROM 案 LEFT JOIN 勧 r ON r.i = 案.i;
CREATE TABLE 足す AS SELECT row_number() OVER (ORDER BY 案.i) AS n, 案.i, 案.v -> '$.recommended' AS 勧める, 理.理由 FROM 案 JOIN 理 ON 理.i = 案.i;
CREATE TABLE 新 AS WITH RECURSIVE r(n, v) AS (
    SELECT 0, v FROM 一覧
    UNION ALL SELECT s.n, json_set(r.v, '$.runs[0].results[' || s.i || '].properties."勧める案"', json(s.勧める), '$.runs[0].results[' || s.i || '].properties."勧める理由"', s.理由) FROM r JOIN 足す s ON s.n = r.n + 1)
  SELECT v FROM r ORDER BY n DESC LIMIT 1;

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, '引数' AS 場所, '一時フォルダのパスか一覧の JSON のパスが渡されていない。' AS 理由, 'SKILL.md の step 8-3 の形で、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 一
    WHERE ifnull(一時, '') = '' OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR (SELECT count(*) FROM 読 WHERE 路 IS NULL) > 0
  UNION ALL SELECT 順, 路, 路 || ' を読めない(' || 誤り || ')。', 書く元 || ' で ' || 名前(路) || ' を書き直してから、もう一度実行する。', 2 FROM 読 WHERE 誤り IS NOT NULL
  UNION ALL SELECT 順, 路, 路 || ' が形のファイル ' || 形 || '.schema.json に合わない(' || replace(点, '中身 の ', '') || ')。', 書く元 || ' で ' || 名前(路) || ' を書き直してから、もう一度実行する。', 1 FROM 読 WHERE 点 IS NOT NULL
  UNION ALL SELECT 5, 渡, 渡 || ' は、この回の一覧の JSON(' || 先 || ')でない。', 'step 8-1 が書いた一覧の JSON のパスを 一覧= に渡して、もう一度実行する。', 2 FROM 路 WHERE 基準内(渡) IS NOT 先
  UNION ALL SELECT 6, '勧める案', '勧める案.json に指摘 ' || 番号 || ' の recommended がない。', 'step 8-2 を実行し直してから、もう一度実行する。', 2 FROM 案 WHERE v IS NULL
  UNION ALL SELECT 7, 設計, 'DESIGN.md ' || 設計 || ' を読めない。', 'パスを確かめてから、もう一度実行する。', 1 FROM 路 WHERE 全文(設計) IS NULL
  UNION ALL SELECT 8, 先, '勧める案を足した ' || 先 || ' が一覧の JSON の確かめに合わない(' || (SELECT group_concat(行, ' / ') FROM (SELECT 行 FROM 外 ORDER BY 群, k LIMIT 3)) || ')。',
    'このスクリプトか形のファイル(../共通/references/指摘の一覧.schema.json)の誤りなので、その理由の行を添えて知らせる。', 1 FROM 路 WHERE EXISTS (SELECT 1 FROM 外)
) ORDER BY 順;

CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', (SELECT 先 FROM 路), 'json', json((SELECT v FROM 新))))
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '結果のフォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_array(json_object('指摘の数', (SELECT count(*) FROM 指), '決めてもらうことの数', (SELECT count(*) FROM 足す)) || '');
-- ■ 同じ直し.sql
-- まとめた指摘に、同じ箇所の同じ直しが 2 件ないかを確かめる。入力「指摘」は [{number, 画面, 案, 場所, file, line, end, occurrence, 引用, 前, 行}]。案は案の鍵を並べ替えた集まり、場所は画面の指摘の場所の鍵、引用と前は空白をそろえた引用と直す前の文、行は直す前の文がある行(決まらないときは null)。merge-findings.js の duplicates が渡して流す。問題は 1 組に 1 行で、理由は「<番号> と <番号>」
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('指摘');
CREATE TABLE 指摘 AS SELECT e.key AS 番, ifnull(e.value ->> '$.number', e.key + 1) AS number, e.value ->> '$.画面' AS 画面, e.value ->> '$.案' AS 案, e.value ->> '$.場所' AS 場所, e.value ->> '$.file' AS file, e.value ->> '$.line' AS line, e.value ->> '$.end' AS 終,
  e.value ->> '$.occurrence' AS 出現, e.value ->> '$.引用' AS 引用, e.value ->> '$.前' AS 前, e.value ->> '$.行' AS 行 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '指摘';
CREATE INDEX 案の索引 ON 指摘(案);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, a.number || ' と ' || b.number, NULL, 2 FROM 指摘 a JOIN 指摘 b ON b.案 = a.案 AND b.番 > a.番 AND b.画面 = a.画面
  WHERE iif(a.画面, a.場所 = b.場所, a.file = b.file AND a.line <= b.終 AND b.line <= a.終
    -- 同じ文を別の行で直す 2 件は、1 件にまとめると片方の行が直らずに残るので、別の直しとする。引用と出現の番号が同じ 2 件は、line の書き違いなので、同じ箇所とする
    AND NOT ifnull(a.行 <> b.行 AND a.前 = b.前 AND NOT (a.引用 = b.引用 AND a.出現 IS b.出現), 0)) ORDER BY a.番, b.番;
-- ■ 定義のない変数.sql
-- 案が使う CSS の変数のうち、変数の一覧にも案の中の定義にもない名前を、案ごとに出す。入力「案」は案の文の配列、「定義」は CSS の変数の一覧の名前の配列。merge-findings.js の undefinedVars が渡して流し、名前のある案を外す。結果は案の順の配列で、1 件はその案の定義のない名前(使う順、重なりなし)の配列
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('案'), ('定義');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 案 AS SELECT e.key AS i, e.value AS 文 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '案';
CREATE TABLE 定義 AS SELECT e.value AS 名 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '定義';
-- 案が変数を加えて使う直しを、定義のない変数としないため、案の中で「--名前:」と定義している名前を集める
CREATE TABLE 自分 AS SELECT a.i, n.value AS 名 FROM 案 a, json_each(全部の語('(?<![\w-])(--[A-Za-z0-9_-]+)\s*:', a.文)) n;
-- 案が使う CSS の変数の名前だけを取り出すため、var( のあとの名前を読む
CREATE TABLE 使う AS SELECT a.i, n.value AS 名, min(n.key) AS k FROM 案 a, json_each(全部の語('var\(\s*(--[A-Za-z0-9_-]+)', a.文)) n GROUP BY a.i, n.value;
CREATE TABLE ない AS SELECT i, 名, k FROM 使う u WHERE 名 NOT IN (SELECT 名 FROM 定義) AND NOT EXISTS (SELECT 1 FROM 自分 o WHERE o.i = u.i AND o.名 = u.名);
CREATE INDEX ないの索引 ON ない(i);
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', (SELECT json_group_array(json((SELECT json_group_array(名 ORDER BY k) FROM ない n WHERE n.i = a.i)) ORDER BY a.i) FROM 案 a);
-- ■ 引数の組み合わせ.sql
-- resolve-inputs.mjs の引数の組み合わせ、--temp のフォルダを空にしてよいか、結果のフォルダ、前の回の指摘の一覧、DESIGN.md の有無を確かめる。入力「引数」は、読み取った引数。入力「一時」は {dir: 絶対パス, 残す: [消してはいけない絶対パス]}。入力「道」は {種: 結果のフォルダ|前の回の指摘の一覧|DESIGN.md, 調べる: 有無を見る絶対パス(なければ null), 道: 文に出すパス, 作る先: DESIGN.md を作る先}。どれか 1 つだけを渡す。先頭の 1 件が止まる理由になる
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT 中身 AS j, 中身 ->> '$.end' AS 終わり, 中身 ->> '$.afterFix' AS 直後, json_array_length(中身, '$.fixed') AS 直した数 FROM ファイル WHERE 名前 = '引数';
-- 依頼の文から決める値を、引数でも受けると、どちらに従うかが決まらないので、一緒に使わせない
CREATE VIEW 一緒 AS SELECT group_concat(名, '、' ORDER BY 順) AS 名 FROM (
  SELECT 1 AS 順, '--end' AS 名, 終わり IS NOT NULL AS 使う, j FROM 引数 UNION ALL SELECT 2, '--fixed', 直した数 > 0, j FROM 引数 UNION ALL SELECT 3, '--fixed-none', j ->> '$.fixedNone', j FROM 引数
  UNION ALL SELECT 4, '--recheck', j ->> '$.recheck', j FROM 引数 UNION ALL SELECT 5, '--entry', j ->> '$.entry', j FROM 引数 UNION ALL SELECT 6, '--after-fix', 直後, j FROM 引数) WHERE 使う AND j ->> '$.requestFile' IS NOT NULL;
-- 名前の頭は、step 2-2 が mktemp で作る一時フォルダの名前の頭。ほかのフォルダを空にしないために、名前で見分ける
CREATE VIEW 一時 AS SELECT 中身 ->> '$.dir' AS dir, 中身 -> '$.残す' AS 残す, 'checking-ui-against-design-md-' AS 頭 FROM ファイル WHERE 名前 = '一時';
CREATE VIEW 中 AS SELECT dir, k.value AS 物 FROM 一時, json_each(残す) k WHERE k.value = dir OR substr(k.value, 1, length(dir) + 1) = dir || '/' ORDER BY k.key LIMIT 1;
CREATE VIEW 有無 AS SELECT 中身 ->> '$.種' AS 種, 在るか(中身 ->> '$.調べる') AS 在る, 中身 ->> '$.道' AS 道, 中身 ->> '$.作る先' AS 作る先 FROM ファイル WHERE 名前 = '道';
CREATE VIEW 外れ(順, 理由, 直し方) AS
  SELECT 0, '依頼の文のファイル ' || (中身 ->> '$.道') || ' が空', 中身 ->> '$.直し方' FROM ファイル WHERE 名前 = '依頼の文' AND 空か(中身 ->> '$.文')
  UNION ALL
  SELECT 1, '--request-file は、' || 名 || ' と一緒には使えない', 名 || ' を外すか、--request-file を外して、もう一度実行する。' FROM 一緒 WHERE 名 IS NOT NULL
  UNION ALL SELECT 2, '--end の値 ' || 終わり || ' が「報告まで」か「修正まで」でない', '--end に「報告まで」か「修正まで」を渡して、もう一度実行する。' FROM 引数 WHERE 終わり NOT IN ('報告まで', '修正まで')
  UNION ALL SELECT 3, '--after-fix は、--fixed を付けたときだけ使える', '--fixed に直したファイルを付けるか、--after-fix を外して、もう一度実行する。' FROM 引数 WHERE 直後 AND 直した数 = 0
  UNION ALL SELECT 4, '--after-fix は、--end と一緒には使えない', '--after-fix か --end のどちらかを外して、もう一度実行する。' FROM 引数 WHERE 直後 AND 終わり IS NOT NULL
  UNION ALL SELECT 5, '--temp のフォルダ ' || dir || ' の名前が ' || 頭 || ' で始まらない', NULL FROM 一時 WHERE substr(名前(dir), 1, length(頭)) <> 頭
  -- リンクは、名前が合っていても、指す先が一時フォルダと限らないので、受けない
  UNION ALL SELECT 6, '--temp のフォルダ ' || dir || ' がない', NULL FROM 一時 WHERE リンクか(dir) OR NOT フォルダか(dir)
  UNION ALL SELECT 7, '--temp のフォルダ ' || dir || ' の中に、突き合わせに使う ' || 物 || ' がある', NULL FROM 中
  UNION ALL SELECT 8, '結果のフォルダ ' || 道 || ' が既にある', '別の結果のフォルダを書くか、1 分おいてから、もう一度依頼する。' FROM 有無 WHERE 種 = '結果のフォルダ' AND 在る
  UNION ALL SELECT 9, '前の回の指摘の一覧がない(' || 道 || ')', '前の回の結果のフォルダを書いて、もう一度依頼する。' FROM 有無 WHERE 種 = '前の回の指摘の一覧' AND NOT 在る
  UNION ALL SELECT 10, 'DESIGN.md ' || 道 || ' がない', 'generating-design-decision-record で、画面の見た目の現状調査結果とルールの文書から決定の記録を決め、そのあとに generating-design-md-and-system-html で ' || 作る先 || ' を作ってから、もう一度依頼する。' FROM 有無 WHERE 種 = 'DESIGN.md' AND NOT 在る;
-- 順 8 からは、呼び出しの誤りでなく中止なので、終了コードは 1
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, 理由, ifnull(直し方, 'step 2-2 で作った一時フォルダのパスを --temp に渡して、もう一度実行する。'), iif(順 < 8, 2, 1) FROM 外れ ORDER BY 順;
-- ■ 当たらなくなった記録.sql
-- 直さないと決めた記録のうち、今の回で当たらず、場所がなくなった物を決める。入力「記録」は [{指, 本, 引, 見}](指は指摘の識別コード、本はファイルの全文で読めないときは null、引は引用、見は今回突き合わせたファイルなら真)、入力「候補」は今の回の識別コードに当たらなかった識別コードの配列。指、本、引は、NUL と片方だけのサロゲートを変えずに比べるため、UTF-16 の 1 単位ごとに「,」と 16 進 4 桁にした字(本と引は、空白をそろえたあと)。出す物は、当たらなくなった記録の位置の配列。list-sarif.mjs の goneRecords が渡して流す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('記録'), ('候補');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '位置', json_group_array(r.key ORDER BY r.key) FROM ファイル f, json_each(f.中身) r
  WHERE f.名前 = '記録'
    AND r.value ->> '$.指' IN (SELECT c.value FROM ファイル g, json_each(g.中身) c WHERE g.名前 = '候補')
    AND (r.value ->> '$.本' IS NULL OR (r.value ->> '$.見' AND instr(r.value ->> '$.本', r.value ->> '$.引') = 0));
-- ■ 形に合わないときの文.sql
-- 直さないと決めた箇所の一覧.json と 直す指摘の選択.json を、読む前と書いたあとに断るかと、その文を決める。入力「物」は {種, 道, 本, 空を許す, 結果, 行}(種は文に出す名前、本はファイルの全文でないときは null、結果と行は 確かめる.mjs の形の確かめの終了コードと外れの行)。空を許す が真のときは、ファイルがないか空なら断らず、出す物「空」を真にする。list-sarif.mjs が渡して流す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('物');
CREATE VIEW 物 AS SELECT 中身 ->> '$.種' AS 種, 中身 ->> '$.道' AS 道, 中身 ->> '$.結果' AS 結果, 中身 -> '$.行' AS 行,
  中身 ->> '$.空を許す' AND (中身 ->> '$.本' IS NULL OR 空か(中身 ->> '$.本')) AS 空 FROM ファイル WHERE 名前 = '物';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 道, 道 || ' が' || 種 || 'の形に合わない(' || ifnull((SELECT group_concat(value, ' / ' ORDER BY key) FROM json_each(物.行)), '') || ')', '', 1 FROM 物 WHERE NOT 空 AND 結果 <> 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '空', iif(空, 'true', 'false') FROM 物;
-- ■ 形の外れの文.sql
-- 形の外れを、直し方が分かる件に絞り、日本語の文にする。入力「外れ」は 形の制約が返す外れの配列 [{種, 場, 形, 限, i, j, 文}](種は keyword、場は instancePath、形は schemaPath、限と i と j は params の値、文は 確かめる.mjs の describeError の文)。anyOf の外れは、選べる形の数だけ外れを並べるので、選べる形の型の外れを除き、同じ場所かその下にほかの外れが残るときは、anyOf の外れも除く。json-files.mjs の shapeProblems が渡して流す
-- 任意の入力「読んだ」は、json-files.mjs の readShaped が読んだあとに渡す事実 {道, ファイル名, 形, 書く元, 誤り(JSON として読めないときの 1 行目), 外れの数, 外れの並び(理由に並べる 1 行)}。問題は、JSON として読めない(終了 2)か、形に合わない(終了 1)。直し方は、ユーザーが次にすること
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('外れ');
CREATE VIEW 読んだ AS SELECT 中身 ->> '$."道"' AS 道, 中身 ->> '$."形"' AS 形, 中身 ->> '$."誤り"' AS 誤り, 中身 ->> '$."外れの数"' AS 数, 中身 ->> '$."外れの並び"' AS 並び,
  (中身 ->> '$."書く元"') || ' で ' || (中身 ->> '$."ファイル名"') || ' を書き直してから、もう一度実行する。' AS 次 FROM ファイル WHERE 名前 = '読んだ';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 道, 道 || ' を JSON として読めない(' || 誤り || ')', 次, 2 FROM 読んだ WHERE 誤り IS NOT NULL
  UNION ALL SELECT 道, 道 || ' が形のファイル ' || 形 || '.schema.json に合わない(' || 並び || ')', 次, 1 FROM 読んだ WHERE 数 > 0;
CREATE TABLE 外 AS SELECT e.key AS k, e.value ->> '$.種' AS 種, e.value ->> '$.場' AS 場, e.value ->> '$.形' AS 形, e.value ->> '$.限' AS 限, e.value ->> '$.i' AS i, e.value ->> '$.j' AS j, e.value ->> '$.文' AS 文 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '外れ';
CREATE TABLE 残 AS SELECT * FROM 外 AS e WHERE NOT (e.種 = 'type' AND EXISTS (SELECT 1 FROM 外 AS u WHERE u.種 = 'anyOf' AND substr(e.形, 1, length(u.形) + 1) = u.形 || '/' AND e.場 = u.場));
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '文', json_group_array(CASE 種
      WHEN 'minimum' THEN 所 || ': 値が ' || 限 || ' より小さい。直し方: ' || 限 || ' 以上の数にする'
      WHEN 'maximum' THEN 所 || ': 値が ' || 限 || ' より大きい。直し方: ' || 限 || ' 以下の数にする'
      WHEN 'maxItems' THEN 所 || ': 配列の要素が ' || 限 || ' 件より多い。直し方: 要素を減らす'
      WHEN 'uniqueItems' THEN 所 || ': 配列の ' || (j + 1) || ' 件目と ' || (i + 1) || ' 件目が同じ値で重なる。直し方: 片方を消す'
      WHEN 'minProperties' THEN 所 || ': 欄が ' || 限 || ' 個より少ない。直し方: 形のファイルが決めた数の欄を持たせる'
      WHEN 'maxProperties' THEN 所 || ': 欄が ' || 限 || ' 個より多い。直し方: どれか 1 つだけを持つ欄の、片方を消す'
      WHEN 'anyOf' THEN 所 || ': 値が、形のファイルが決めたどの形にも合わない。直し方: どれか 1 つの形に合わせる'
      ELSE 文 END ORDER BY k)
  FROM (SELECT *, iif(場 = '', '/', 場) AS 所 FROM 残 AS u
    WHERE NOT (u.種 = 'anyOf' AND EXISTS (SELECT 1 FROM 残 AS x WHERE x.種 <> 'anyOf' AND substr(x.形, 1, length(u.形) + 1) = u.形 || '/' AND substr(x.場, 1, length(u.場)) = u.場)));
-- ■ 承認を選ぶ.sql
-- 直す指摘の選択.json の承認のうち、今の一覧に使える承認と、使える承認がないときの理由の 1 行を決める。入力「記録」は 直す指摘の選択.json の中身 {承認: […]}、入力「今」は {版: 今の一覧の版, 名前: 今の一覧の名前, 道: 記録のパス}。list-sarif.mjs の pickApproval と unusedReason が渡して流す
-- 出す物「承認」は、スクリプトが書き(欄「選んだもの」を持ち)、すべての件が指摘の識別コードと規則を持ち、一覧の版と名前が今の一覧と合う承認のうち、最後の 1 件(ないときは null)。出す物「理由」は、承認が 0 件のときは null
-- 入力「外れ」(任意)は、選んだ承認か、書く前の承認を まとめ.sql/指摘の識別の確かめ.sql で確かめた行 [{理由, 終了}]。出す物「分け」は {使う: 選んだ承認を使う, 止め: 外れがあるときの止める文, 理由: 承認を使わないときに出す 1 行}。終了 1 の外れがある承認は、別の指摘を指すので使わない。make-fix-request.mjs が list-sarif.mjs の judgeApproval で流す
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('記録'), ('今');
CREATE TABLE 今 AS SELECT 中身 ->> '$.版' AS 版, 中身 ->> '$.名前' AS 名前, 中身 ->> '$.道' AS 道 FROM ファイル WHERE 名前 = '今';
-- 指摘の識別コードと規則を持たない件がある承認は、前の形とする
CREATE TABLE 承認 AS SELECT e.key AS 順, e.value AS j, json_type(e.value, '$.選んだもの') IS NOT NULL AS 書いた,
  NOT EXISTS (SELECT 1 FROM json_each(e.value) a, json_each(a.value) x WHERE a.key IN ('fix', 'skip') AND (json_type(x.value, '$.fingerprint') IS NULL OR json_type(x.value, '$.ruleId') IS NULL)) AS 識別,
  ifnull(e.value ->> '$.一覧の版' = 今.版 AND e.value ->> '$.一覧' = 今.名前, 0) AS 同じ FROM ファイル f, json_each(f.中身, '$.承認') e, 今 WHERE f.名前 = '記録';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE TABLE 外れ AS SELECT e.key AS 順, e.value ->> '$.理由' AS 理由, e.value ->> '$.終了' AS 終了 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '外れ';
-- 今の一覧への承認のうち、最も新しいものの理由を出す
CREATE VIEW 使わない理由(文) AS SELECT iif(NOT EXISTS (SELECT 1 FROM 承認), NULL, '前の承認は使わない: ' || 道 || ' の承認は、' || CASE (SELECT 書いた FROM 承認 WHERE 同じ ORDER BY 順 DESC LIMIT 1)
    WHEN 0 THEN '前の HTML が保存した形で、欄「選んだもの」がない' WHEN 1 THEN '前の形で、直す指摘と直さない指摘の、識別コードと規則の番号を持たない' ELSE '一覧の名前か一覧の版が、今の一覧 ' || 名前 || '(版 ' || substr(版, 1, 12) || ')と合わない' END || '。') FROM 今;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '分け', json_object('使う', json(iif(EXISTS (SELECT 1 FROM 承認 WHERE 書いた AND 識別 AND 同じ) AND NOT EXISTS (SELECT 1 FROM 外れ WHERE 終了 = 1), 'true', 'false')),
    '止め', iif(EXISTS (SELECT 1 FROM 外れ), '承認 ' || 道 || ' が一覧の確かめに合わない(' || (SELECT group_concat(理由, ' / ' ORDER BY 順) FROM 外れ WHERE 順 < 3) || ')。', NULL),
    '理由', iif(EXISTS (SELECT 1 FROM 外れ WHERE 終了 = 1), '前の承認は使わない: ' || 道 || ' の承認は、番号と、指摘の識別コードか規則が、今の一覧 ' || 名前 || ' の同じ指摘を指さない。',
      (SELECT 文 FROM 使わない理由))) FROM 今
  UNION ALL SELECT '承認', ifnull((SELECT j FROM 承認 WHERE 書いた AND 識別 AND 同じ ORDER BY 順 DESC LIMIT 1), 'null')
  UNION ALL SELECT '理由', iif(文 IS NULL, 'null', json_quote(文)) FROM 使わない理由;
-- ■ 指摘の識別の確かめ.sql
-- 承認と直した行の 1 件ずつが、一覧の指摘を指すかを確かめる。入力「件」は {配列の名前: [{number, fingerprint, ruleId, plan?, value?}]}、入力「一覧」は [{number, fingerprint, ruleId, need?, options?}](need は欄「値が要る」、options は案の数)。list-sarif.mjs の linkProblems が渡して流す
-- 理由は、直し方と場所を含む 1 行。終了 1 は一覧の同じ 1 件を指さない件、終了 2 は、指す先は合うが、案の番号か値の指定が合わない件(配列 fix だけ)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('件'), ('一覧');
CREATE TABLE 先 AS SELECT e.key AS 順, e.value ->> '$.number' AS number, e.value ->> '$.fingerprint' AS fingerprint, e.value ->> '$.ruleId' AS ruleId, e.value ->> '$.need' AS need, ifnull(e.value ->> '$.options', 0) AS options FROM ファイル, json_each(中身) e WHERE 名前 = '一覧';
-- 直した行(配列 fixed_numbers)の、番号だけの前の形の件は、指摘の識別コードと規則を持たないので確かめずに通す。外れの文の位置 i は、残った件を 0 から数える
CREATE TABLE 件 AS SELECT a.id AS 組, a.key AS 配列, iif(a.key = 'fixed_numbers', row_number() OVER (PARTITION BY a.id ORDER BY e.key) - 1, e.key) AS i, e.value AS j, e.value ->> '$.number' AS number, e.value ->> '$.fingerprint' AS fingerprint, e.value ->> '$.ruleId' AS ruleId FROM ファイル f, json_each(f.中身) a, json_each(a.value) e WHERE f.名前 = '件' AND (a.key <> 'fixed_numbers' OR e.type = 'object');
CREATE TABLE 同じ指摘 AS SELECT 組, i, group_concat(先.number, '、' ORDER BY 先.順) AS 番号, max(先.number = 件.number) AS 合う FROM 件 LEFT JOIN 先 USING (fingerprint, ruleId) GROUP BY 組, i;
-- 欄ごとの値が先にあるかは、NUL より前の字で調べて、その字を出す(SQL の字は NUL の後ろを理由の文につなげないので、切らないと文が途中で終わる)。指す指摘が同じかは、上の表で全部の字を比べる
CREATE VIEW 欄の値 AS SELECT 組, 配列, i, 1 AS 順, 'number' AS 名, number AS 値 FROM 件
  UNION ALL SELECT 組, 配列, i, 2, 'fingerprint', fingerprint FROM 件
  UNION ALL SELECT 組, 配列, i, 3, 'ruleId', ruleId FROM 件;
CREATE VIEW 欄 AS SELECT 組, 配列, i, 順, 名, 値, CASE 名 WHEN 'number' THEN 値 IN (SELECT number FROM 先) WHEN 'fingerprint' THEN 値 IN (SELECT fingerprint FROM 先) ELSE 値 IN (SELECT ruleId FROM 先) END AS ある
  FROM (SELECT 組, 配列, i, 順, 名, iif(instr(値, char(0)) > 0, substr(値, 1, instr(値, char(0)) - 1), 値) AS 値 FROM 欄の値);
-- 同じ番号の指摘が 2 件以上あるときは、後ろの 1 件を見る
CREATE VIEW 直す AS SELECT 件.組, 件.i, 件.number, json_type(j, '$.value') IS NOT NULL AS 値あり, j ->> '$.plan' AS plan, 先.need, 先.options FROM 件 JOIN 先 ON 先.順 = (SELECT max(順) FROM 先 WHERE number = 件.number) WHERE 配列 = 'fix';
CREATE VIEW 外れ(段, 組, 順, i, 文, 終了) AS
  SELECT 1, 組, 順, i, '/' || 配列 || '/' || i || '/' || 名 || ': ' || iif(値 IS NULL, '欄がないか、文字列でも数でもない。直し方: 欄を追加するか値を直す', '値 ' || 値 || ' が 指摘の識別.json の /指摘/*/' || 名 || ' にない。直し方: 値を先の値に直す'), 1 FROM 欄 WHERE ある IS NOT 1
  -- 同じ指紋と規則の指摘が 2 件以上あるときも、その中に番号が同じ指摘がなければ、別の指摘を指さないように、外れとする
  UNION ALL SELECT 2, 組, 0, i, '/' || 配列 || '/' || i || ': 番号 ' || number || ' の識別コードと規則が、一覧の指摘 ' || number || ' と合わない(識別コードと規則が同じ指摘: ' || ifnull(番号, 'なし') || ')。直し方: 番号を選び直す', 1 FROM 件 JOIN 同じ指摘 USING (組, i) WHERE 合う IS NOT 1
  UNION ALL SELECT 3, 0, i, 1, iif(need = '手', '/fix/' || i || ': 指摘 ' || number || ' は、値の決まらない箇所を手で直す指摘なので、直す指摘にできない。直し方: fix から除く',
      '/fix/' || i || '/value: 指摘 ' || number || iif(need = '値', ' は値が要るのに value がない。直し方: 値を指定する', ' は値が要らないのに value がある。直し方: value を除く')), 2
    FROM 直す WHERE need = '手' OR (need = '値' AND NOT 値あり) OR (need IS NULL AND 値あり)
  UNION ALL SELECT 3, 0, i, 2, '/fix/' || i || '/plan: 案の番号 ' || plan || ' が、指摘 ' || number || ' の案の数 ' || options || ' を超える。直し方: 案の番号を直す', 2 FROM 直す WHERE plan > options;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, 文, NULL, 終了 FROM 外れ ORDER BY 段, 組, 順, i;
-- ■ 指摘の関係.sql
-- 指摘 1 件の、欄どうしの関係を確かめる(欄の有無、型、空、決まった値は、形のファイルが確かめる)。ほかの決まりが「-- 先に:」で読むか、merge-findings.js が入力「指摘」(指摘の配列)を渡して流す
-- 2 つ以上の step が使う理由: AI の結果の確かめ
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 指摘(組 INTEGER, 番 INTEGER, j TEXT, 挙げた INTEGER);
INSERT INTO 指摘 SELECT 0, e.key + 1, e.value, 0 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '指摘';
CREATE VIEW 欄 AS SELECT 組, 番, j, j ->> '$.kind' AS kind, j ->> '$.file' AS file, j ->> '$.line' AS line, ifnull(j ->> '$.quote', '') AS quote, ifnull(j ->> '$.fix_before', '') AS 前, json_type(j, '$.fix_after') = 'array' AS 並び,
    iif(json_type(j, '$.fix_after') = 'array', j -> '$.fix_after', json_array(j ->> '$.fix_after')) AS 案, json_type(j, '$.url') IS NOT NULL AS 画面, j ->> '$.selector' AS selector FROM 指摘;
CREATE VIEW 関係 AS SELECT *, json_array_length(案) AS 数, replace(quote, char(13) || char(10), char(10)) AS 引, 刈る(replace(前, char(13) || char(10), char(10))) AS 刈前,
    EXISTS (SELECT 1 FROM json_each(案) WHERE 刈る(value) = '') AS 空案, kind = 'replace' AND 刈る(前) <> '' AS 空でよい FROM 欄;
-- 番号の小さい外れを、その指摘の理由にする
CREATE VIEW 関係の外れ AS SELECT 組, 番, 順, 理由 FROM (
  SELECT 組, 番, 1 AS 順, 'kind が insert の指摘の file が空' AS 理由 FROM 関係 WHERE kind = 'insert' AND 刈る(file) = ''
  UNION ALL SELECT 組, 番, 2, 'kind が insert の指摘の fix_before が空の文字列でない' FROM 関係 WHERE kind = 'insert' AND 前 <> ''
  UNION ALL SELECT 組, 番, 3, 'kind が insert の指摘の insert_after が文字列でない' FROM 関係 WHERE kind = 'insert' AND json_type(j, '$.insert_after') IS NOT 'text'
  UNION ALL SELECT 組, 番, 4, 'kind が insert の指摘の fix_after が空' FROM 関係 WHERE kind = 'insert' AND 空案
  -- 直すスキルは 1 件で 1 か所を直すので、引用の中の 2 つの行に直す前の文がある指摘は、1 か所ずつに分けて返させる
  UNION ALL SELECT 組, 番, 5, 'quote の中に fix_before が 2 行以上にある。1 か所につき 1 件に分ける' FROM (SELECT *, replace(引, 刈前, char(1)) AS 印 FROM 関係 WHERE kind = 'replace' AND 刈前 <> '')
    WHERE regexp('\x01[\s\S]*\n[\s\S]*\x01', 印) OR (instr(刈前, char(10)) > 0 AND regexp('\x01[\s\S]*\x01', 印))
  UNION ALL SELECT 組, 番, 6, 'decision_needed が true なのに fix_after が 2 つ以上の文字列の配列でない(空の文字列は、前の文を消すだけの replace の直しだけ)' FROM 関係 WHERE j ->> '$.decision_needed' AND (NOT 並び OR (空案 AND NOT 空でよい))
  UNION ALL SELECT 組, 番, 7, 'decision_needed が false なのに fix_after が文字列でない(空の文字列は、前の文を消すだけの replace の直しだけ)' FROM 関係 WHERE NOT j ->> '$.decision_needed' AND (並び OR (空案 AND NOT 空でよい))
  UNION ALL SELECT 組, 番, 8, 'after_look が、fix_after と同じ数の空でない文の並び(案が 1 つのときは空でない 1 文)でない' FROM 関係 WHERE json_type(j, '$.after_look') IS NOT NULL AND ((json_type(j, '$.after_look') = 'array') <> 並び OR iif(json_type(j, '$.after_look') = 'array', json_array_length(j, '$.after_look'), 1) <> 数)
  UNION ALL SELECT 組, 番, 9, 'other_changes が、案の数と同じ数の変更の配列を持つ配列でない' FROM 関係 WHERE json_type(j, '$.other_changes') IS NOT NULL AND json_array_length(j, '$.other_changes') <> 数
  UNION ALL SELECT 組, 番, 10, 'photo_area を持つ指摘が url を持たない' FROM 関係 WHERE json_type(j, '$.photo_area') IS NOT NULL AND NOT 画面
  UNION ALL SELECT 組, 番, 11, '画面の指摘の ' || (SELECT group_concat(k.value, '、' ORDER BY k.key) FROM json_each('["selector","width","photo","file_guessed"]') k WHERE json_type(j, '$.' || k.value) IS NULL) || ' がない' FROM 関係 WHERE 画面
  UNION ALL SELECT 組, 番, 12, '写真の指摘でない画面の指摘の selector が空' FROM 関係 WHERE 画面 AND json_type(j, '$.photo_area') IS NULL AND selector = ''
) WHERE 理由 IS NOT NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 'まとめた指摘', 番 || ' 件目の ' || 理由, NULL, 2 FROM 関係の外れ WHERE 組 = 0 ORDER BY 番, 順;
-- ■ 指摘をまとめる止まる文.sql
-- 目的: scripts/merge-findings.js が流す決まり。指摘をまとめるのを止める条件と文を決める
-- 引数: 事=<{問い, …} の JSON>。問いごとの欄は次のとおり
--   返り値を読めない: file(返り値のファイルの道)、符号(読む誤りの code。ないときは欄がない)、文(読む誤りの message)
--   返り値の形: file、外れの数(形のファイルに合わない点の数)、並び(その点を 1 行に並べた文)
--   崩れ: 理由(references/まとめ.sql/指摘の関係.sql が出した理由。ないときは欄がない)
--   同じ直し: 組(references/まとめ.sql/同じ直し.sql が出した「<番号> と <番号>」の配列)
-- 出す物: 問題の行(止まるときだけ 1 行)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('事');
CREATE TABLE 事 AS SELECT 中身 AS j, 中身 ->> '$.問い' AS 問い FROM ファイル WHERE 名前 = '事';
CREATE VIEW 書き直し(文) AS SELECT 'そのファイルを書いたレビュアーを起動し直し、step 6-4 の確かめに合格してから、もう一度実行する。';
CREATE VIEW 知らせ先(文) AS SELECT 'scripts/merge-findings.js の誤りなので、理由の行と、レビュアーの返り値のファイルを添えて、スキルを直す人に知らせる。';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', '返り値のファイル ' || (j ->> '$.file') || ' を JSON として読めない(' || ifnull(j ->> '$.符号', substr(j ->> '$.文', 1, instr((j ->> '$.文') || char(10), char(10)) - 1)) || ')', 書き直し.文, 2
    FROM 事, 書き直し WHERE 問い = '返り値を読めない'
  UNION ALL SELECT '', '返り値のファイル ' || (j ->> '$.file') || ' が決めた形と違う(' || (j ->> '$.並び') || ')', 書き直し.文, 2
    FROM 事, 書き直し WHERE 問い = '返り値の形' AND j ->> '$.外れの数' > 0
  UNION ALL SELECT '', 'まとめた ' || (j ->> '$.理由'), 知らせ先.文, 2 FROM 事, 知らせ先 WHERE 問い = '崩れ' AND j ->> '$.理由' IS NOT NULL
  UNION ALL SELECT '', '同じ直しの指摘が 2 件ある(番号 ' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(j, '$.組')) || ')', 知らせ先.文, 2 FROM 事, 知らせ先 WHERE 問い = '同じ直し' AND json_array_length(j, '$.組') > 0;
-- ■ 指摘を外す判定.sql
-- 目的: scripts/merge-findings.js が流す決まり。レビュアーの指摘のうち、まとめから外す指摘を決める
-- 引数: 材料=<{規則: [今の DESIGN.md の規則の番号], 範囲の規則: [部品の規則の番号], 対象: [{規則, file, line, end}], 指摘: [{規則, file, line, end, 画面}]} の JSON>。規則の番号と file は、JSON の字にして渡す(一致だけを比べる)
-- 出す物: 結果(指摘の順に「残す」「ない規則」「対象の外」)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('材料');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 材料 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
CREATE TABLE 規則 AS SELECT value AS 番号 FROM 材料, json_each(材料.j, '$.規則');
CREATE TABLE 範囲の規則 AS SELECT value AS 番号 FROM 材料, json_each(材料.j, '$.範囲の規則');
CREATE TABLE 対象 AS SELECT e.value ->> '$.規則' AS 番号, e.value ->> '$.file' AS file, e.value ->> '$.line' AS line, e.value ->> '$.end' AS 終 FROM 材料, json_each(材料.j, '$.対象') e;
CREATE TABLE 指摘 AS SELECT e.key AS 順, e.value ->> '$.規則' AS 番号, e.value ->> '$.file' AS file, e.value ->> '$.line' AS line, e.value ->> '$.end' AS 終, e.value ->> '$.画面' AS 画面 FROM 材料, json_each(材料.j, '$.指摘') e;
CREATE INDEX 対象の索引 ON 対象(番号, file);
-- 部品の規則の指摘は、規則の対象の要素の行の範囲と重なる指摘だけを残す。画面の指摘は、対象を見ない
CREATE VIEW 判定 AS SELECT 順, CASE
    WHEN NOT EXISTS (SELECT 1 FROM 規則 r WHERE r.番号 = f.番号) THEN 'ない規則'
    WHEN NOT f.画面 AND EXISTS (SELECT 1 FROM 範囲の規則 r WHERE r.番号 = f.番号)
      AND NOT EXISTS (SELECT 1 FROM 対象 x WHERE x.番号 = f.番号 AND x.file = f.file AND f.line <= x.終 AND x.line <= f.終) THEN '対象の外'
    ELSE '残す' END AS 値 FROM 指摘 f;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', (SELECT json_group_array(値 ORDER BY 順) FROM 判定);
-- ■ 指示文を作る.sql
-- step 6-2: 突き合わせの束ごとにレビュアー 2 人分の指示文を、references/照合の委任.md の空欄を埋めて作る。使い方は SKILL.md の step 6-2
-- 途中の値は、同じ計算をくり返さないように表にする(入力を入れたあとに、この決まりが流れる)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 値v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '一時') AS 一時, (SELECT 値 FROM 値 WHERE 名前 = '手引') AS 手引;
CREATE TABLE 手 AS SELECT 全文(手引) AS t, 手引 FROM 値v;
CREATE TABLE 行 AS SELECT j.key AS n, j.value AS l FROM 手, json_each(分ける(t, '\r?\n')) j WHERE t IS NOT NULL;
CREATE TABLE 章名 AS SELECT '委任の指示文' AS 章 UNION ALL SELECT 'サブエージェントが返す書式';
CREATE TABLE 章位置 AS SELECT 章, (SELECT min(n) FROM 行 WHERE 刈る(l) = '## ' || 章) AS 始 FROM 章名;
CREATE TABLE 章文 AS SELECT 章, 始, (SELECT rtrim(group_concat(l, char(10) ORDER BY n), ' ' || char(9, 10, 13)) FROM 行 WHERE n >= 始 AND n < ifnull((SELECT min(n) FROM 行 WHERE n > 始 AND regexp('^##\s', l)), 1000000)) AS 文 FROM 章位置;
CREATE TABLE 章行 AS SELECT j.key AS n, j.value AS l FROM 章文 c, json_each(分ける(c.文, '\n')) j WHERE c.章 = '委任の指示文' AND c.始 IS NOT NULL;
CREATE TABLE 開き AS SELECT min(n) AS n FROM 章行 WHERE regexp('^```', 刈る(l));
CREATE TABLE 閉じ AS SELECT min(c.n) AS n FROM 章行 c, 開き o WHERE c.n > o.n AND 刈る(c.l) = '```';
CREATE TABLE 型 AS SELECT CASE WHEN o.n IS NOT NULL AND z.n IS NOT NULL THEN ifnull((SELECT group_concat(l, char(10) ORDER BY n) FROM 章行 WHERE n > o.n AND n < z.n), '') END AS 文 FROM 開き o, 閉じ z;
CREATE TABLE 空欄 AS SELECT j.key AS i, j.value AS 名 FROM 章文 c, json_each(全部の語('`(<[^`]+>)`', ifnull(json_extract(全部の語('空欄は、([^。]*)', c.文), '$[0]'), ''))) j WHERE c.章 = '委任の指示文' AND c.始 IS NOT NULL;
CREATE TABLE 足りない AS SELECT 順, 物 FROM (
  SELECT 1 AS 順, '章「' || 章 || '」' AS 物 FROM 章位置 WHERE 章 = '委任の指示文' AND 始 IS NULL
  UNION ALL SELECT 2, '章「' || 章 || '」' FROM 章位置 WHERE 章 <> '委任の指示文' AND 始 IS NULL
  UNION ALL SELECT 3, '章「委任の指示文」のコードブロック' FROM 型 WHERE 文 IS NULL AND (SELECT 始 FROM 章位置 WHERE 章 = '委任の指示文') IS NOT NULL
  UNION ALL SELECT 4, '章「委任の指示文」の空欄の名前を並べた文' WHERE (SELECT 始 FROM 章位置 WHERE 章 = '委任の指示文') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 空欄));

CREATE TABLE 束 AS SELECT b.key AS i, b.value AS v, b.value ->> 'number' AS num FROM ファイル f, json_each(f.中身) b WHERE f.名前 = '束';
CREATE TABLE 規則 AS SELECT r.key AS k, r.value ->> 'id' AS id, r.value ->> 'section' AS 節, r.value ->> 'section_title' AS 題, ifnull(nullif(r.value ->> 'scope', ''), 'なし') AS 対象 FROM ファイル f, json_each(f.中身, '$.rules') r WHERE f.名前 = '規則';
CREATE TABLE 節題 AS SELECT 節, 題, max(k) AS k FROM 規則 GROUP BY 節;
CREATE TABLE 番号節 AS SELECT r.id, (SELECT 題 FROM 節題 t WHERE t.節 = r.節) AS 題 FROM 規則 r;
CREATE TABLE 入 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '入力';
CREATE TABLE 進 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '進め方';
CREATE TABLE 測 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '測った値';

-- 束と欄(code_rules と screen_rules)ごとの番号の並び
CREATE TABLE 番 AS SELECT b.i, 0 AS 欄, x.key AS k, x.value AS id FROM 束 b, json_each(b.v, '$.code_rules') x
  UNION ALL SELECT b.i, 1, x.key, x.value FROM 束 b, json_each(b.v, '$.screen_rules') x WHERE json_type(b.v, '$.screen_rules') = 'array';
CREATE TABLE 節ごと AS SELECT i, 欄, 題, min(k) AS 始, group_concat(id, '、' ORDER BY k) AS ids FROM (SELECT n.i, n.欄, n.k, n.id, (SELECT 題 FROM 番号節 s WHERE s.id = n.id) AS 題 FROM 番 n) GROUP BY i, 欄, 題;
CREATE TABLE 節の一覧 AS SELECT b.i, l.欄, CASE WHEN EXISTS (SELECT 1 FROM 番 n WHERE n.i = b.i AND n.欄 = l.欄 AND (SELECT 題 FROM 番号節 s WHERE s.id = n.id) IS NULL) THEN NULL
  ELSE ifnull((SELECT group_concat(題 || ': ' || ids, char(10) ORDER BY 始) FROM 節ごと g WHERE g.i = b.i AND g.欄 = l.欄), 'なし') END AS 文 FROM 束 b, (SELECT 0 AS 欄 UNION ALL SELECT 1) l;
CREATE TABLE 対象一覧 AS SELECT b.i, ifnull((SELECT group_concat(id || ': ' || ifnull((SELECT 対象 FROM 規則 r WHERE r.id = u.id ORDER BY k DESC LIMIT 1), 'なし'), char(10) ORDER BY o) FROM (SELECT id, min(欄 * 100000 + k) AS o FROM 番 n WHERE n.i = b.i GROUP BY id) u), 'なし') AS 文 FROM 束 b;
CREATE TABLE ファイル一覧 AS SELECT b.i, ifnull((SELECT group_concat((x.value ->> 'file') || '(当てる節: ' || ifnull((SELECT group_concat(ifnull((SELECT 題 FROM 節題 t WHERE t.節 = s.value), s.value), '、' ORDER BY s.key) FROM json_each(x.value, '$.sections') s), '') || ')', char(10) ORDER BY x.key) FROM json_each(b.v, '$.files') x), 'なし') AS 文 FROM 束 b;
CREATE TABLE 当たり AS SELECT b.i, h.key AS k, h.value ->> 'file' AS f, h.value ->> 'line' AS l, h.value ->> 'text' AS t, h.value ->> 'rule_id' AS id FROM 束 b, json_each(b.v, '$.hits') h;
CREATE TABLE 当たり行 AS SELECT i, f, l, min(k) AS 始 FROM 当たり GROUP BY i, f, l;
CREATE TABLE 当たり一覧 AS SELECT b.i, ifnull((SELECT group_concat((SELECT group_concat(id, '、' ORDER BY o) FROM (SELECT id, min(k) AS o FROM 当たり h WHERE h.i = g.i AND h.f = g.f AND h.l = g.l GROUP BY id)) || ': ' || f || ' の ' || l || ' 行目: ' || (SELECT t FROM 当たり h WHERE h.i = g.i AND h.k = g.始), char(10) ORDER BY 始) FROM 当たり行 g WHERE g.i = b.i), 'なし') AS 文 FROM 束 b;
CREATE TABLE 要素行 AS SELECT b.i, s.key AS a, ifnull(t.key, -1) AS c, (s.value ->> 'rule_id') || '(' || (s.value ->> 'description') || '): ' || CASE WHEN t.key IS NULL THEN '対象の要素なし' ELSE (t.value ->> 'file') || ' の ' || (t.value ->> 'line') || ' から ' || (t.value ->> 'line_end') || ' 行目の <' || (t.value ->> 'tag')
    || ifnull((SELECT ' class="' || group_concat(value, ' ' ORDER BY key) || '"' FROM json_each(t.value, '$.classes') HAVING count(*) > 0), '') || '>' END AS 文
  FROM 束 b, json_each(b.v, '$.scoped') s LEFT JOIN json_each(s.value, '$.targets') t;
CREATE TABLE 要素一覧 AS SELECT b.i, ifnull((SELECT group_concat(文, char(10) ORDER BY a, c) FROM 要素行 y WHERE y.i = b.i), 'なし') AS 文 FROM 束 b;
CREATE TABLE 直さない AS SELECT ifnull((SELECT group_concat(CASE WHEN ifnull(e.value ->> 'ファイル', '') <> '' THEN (e.value ->> 'ファイル') || ifnull(':' || (e.value ->> '行'), '') || ' ' ELSE '' END || '引用: ' || (e.value ->> '引用') || ' 規則: ' || (e.value ->> '規則') || ' 理由: ' || (e.value ->> '理由'), char(10) ORDER BY e.key) FROM 入, json_each(入.v, '$."直さないと決めた箇所の一覧"') e), 'なし') AS 文;
CREATE TABLE 写真 AS SELECT ifnull((SELECT group_concat(p, char(10) ORDER BY o) FROM (SELECT m.value ->> 'photo' AS p, min(m.key) AS o FROM 測, json_each(測.v) m GROUP BY p)), 'なし') AS 文;

CREATE TABLE 組 AS SELECT b.i, b.num, c.k, b.i * 2 + c.k AS 順 FROM 束 b, (SELECT 1 AS k UNION ALL SELECT 2) c;
CREATE TABLE 値表 AS SELECT g.順, g.i, g.num, g.k, v.key AS 名, v.value AS 値 FROM 組 g, json_each(json_object(
    '<DESIGN.md のパス>', (SELECT v ->> '$."DESIGN.md のパス"' FROM 入),
    '<節の名前と規則の番号の一覧>', (SELECT 文 FROM 節の一覧 s WHERE s.i = g.i AND s.欄 = 0),
    '<画面のファイルのパスの一覧>', (SELECT 文 FROM ファイル一覧 s WHERE s.i = g.i),
    '<下調べで当たった箇所>', (SELECT 文 FROM 当たり一覧 s WHERE s.i = g.i),
    '<規則ごとの決まりの対象>', (SELECT 文 FROM 対象一覧 s WHERE s.i = g.i),
    '<部品の規則の対象の要素>', (SELECT 文 FROM 要素一覧 s WHERE s.i = g.i),
    '<直さないと決めた箇所の一覧>', (SELECT 文 FROM 直さない),
    '<画面で確かめる規則の番号の一覧か「なし」>', (SELECT CASE WHEN b.v ->> 'screen_rules' = 'なし' THEN 'なし' ELSE (SELECT 文 FROM 節の一覧 s WHERE s.i = g.i AND s.欄 = 1) END FROM 束 b WHERE b.i = g.i),
    '<測った値のパスか「なし」>', CASE WHEN g.num = 1 AND EXISTS (SELECT 1 FROM 測) THEN (SELECT つなぐ(一時, '測った値.json') FROM 値v) ELSE 'なし' END,
    '<写真のパスの一覧か「なし」>', CASE WHEN g.num = 1 AND EXISTS (SELECT 1 FROM 測) THEN (SELECT 文 FROM 写真) ELSE 'なし' END,
    '<CSS の変数の一覧のパス>', (SELECT つなぐ(一時, 'CSSの変数.json') FROM 値v),
    '<置く先の CSS のファイルか「なし」>', (SELECT CASE WHEN json_type(v, '$."置く先の CSS のファイル"') = 'text' THEN v ->> '$."置く先の CSS のファイル"' END FROM 進),
    '<作業用のフォルダのパス>', (SELECT つなぐ(一時, '作業/' || g.num || '-' || g.k) FROM 値v),
    '<返り値を書くファイルのパス>', (SELECT つなぐ(一時, '照合/' || g.num || '-' || g.k || '.json') FROM 値v))) v;
CREATE TABLE 埋まらない AS WITH h AS MATERIALIZED (SELECT 順, 名, 値 FROM 値表), u AS MATERIALIZED (SELECT i, 名 FROM 空欄), t AS MATERIALIZED (SELECT ifnull(文, '') AS 文 FROM 型), g AS MATERIALIZED (SELECT 順, num, k FROM 組)
  SELECT g.順, g.num, g.k,
  (SELECT group_concat(名, '、' ORDER BY i) FROM u WHERE ifnull((SELECT 値 FROM h WHERE h.順 = g.順 AND h.名 = u.名), '') = '') AS 値なし,
  (SELECT group_concat(名, '、' ORDER BY i) FROM u, t WHERE instr(t.文, u.名) = 0) AS 型なし FROM g;
CREATE TABLE 埋め AS WITH RECURSIVE h AS MATERIALIZED (SELECT 順, 名, 値 FROM 値表), u AS MATERIALIZED (SELECT i, 名 FROM 空欄), t AS MATERIALIZED (SELECT 文 FROM 型), r(順, i, 文) AS (
    SELECT g.順, 0, t.文 FROM 組 g, t
    UNION ALL SELECT r.順, r.i + 1, replace(r.文, u.名, ifnull((SELECT 値 FROM h WHERE h.順 = r.順 AND h.名 = u.名), '')) FROM r JOIN u ON u.i = r.i)
  SELECT 順, 文 FROM r WHERE i = (SELECT count(*) FROM u);
CREATE TABLE 残り AS WITH m AS MATERIALIZED (SELECT 順, 文 FROM 埋め), u AS MATERIALIZED (SELECT i, 名 FROM 空欄)
  SELECT g.順, g.num, g.k, group_concat(u.名, '、' ORDER BY u.i) AS 名 FROM 組 g JOIN m ON m.順 = g.順 JOIN u ON instr(m.文, u.名) > 0 GROUP BY g.順, g.num, g.k;

CREATE TABLE 外れ AS SELECT 順, (SELECT 値 FROM 値 WHERE 名前 = 名 || 'のパス') AS 路, (SELECT 値 FROM 値 WHERE 名前 = 名 || 'の誤り') AS 誤り,
  (SELECT group_concat(e.value, ' / ') FROM ファイル f, json_each(f.中身) e WHERE f.名前 = 名 || 'の外れ') AS 点, 書く元, 任意
  FROM (SELECT 1 AS 順, '束' AS 名, 'step 5-5 の make-bundles.mjs' AS 書く元, 0 AS 任意 UNION ALL SELECT 2, '規則', 'step 4-2 の read-design-md.mjs', 0 UNION ALL SELECT 3, '入力', 'step 2-4 の resolve-inputs.mjs', 0
    UNION ALL SELECT 4, '進め方', 'step 5-3 から始める next.mjs', 1 UNION ALL SELECT 6, '測った値', 'step 6-1 の photograph-screens.mjs', 1);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT -3 AS 順, '引数' AS 場所, 'まとめ.sql/指示文を作る.sql に、一時フォルダと照合の委任.md のパスが渡されていない' AS 理由, 'SKILL.md の step 6-2 の形で、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 値v WHERE ifnull(一時, '') = '' OR ifnull(手引, '') = '' OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT -2, 手引, 手引 || ' を読めない', 'そのファイルを書く step を行ったかと、スキルのフォルダにそのファイルがあるかを確かめてから、もう一度実行する。', 2 FROM 手 WHERE 手引 IS NOT NULL AND t IS NULL
  UNION ALL SELECT -1, 手引, 手引 || ' に、' || (SELECT group_concat(物, '、' ORDER BY 順) FROM 足りない) || 'がない', 'スキルのフォルダの references/照合の委任.md を、スキルを入れ直して元の中身に戻してから、もう一度実行する。', 1 FROM 手 WHERE t IS NOT NULL AND EXISTS (SELECT 1 FROM 足りない)
  UNION ALL SELECT 順, 路, 路 || ' を読めない(' || 誤り || ')', 書く元 || ' で書き直してから、もう一度実行する。', 2 FROM 外れ WHERE 誤り IS NOT NULL AND (任意 = 0 OR 在るか(路))
  UNION ALL SELECT 順, 路, 路 || ' が形のファイルに合わない(' || 点 || ')', 書く元 || ' で書き直してから、もう一度実行する。', 1 FROM 外れ WHERE 誤り IS NULL AND 点 IS NOT NULL
  UNION ALL SELECT 5, '測った値', '画面のパスがあるのに ' || つなぐ(一時, '測った値.json') || ' がない(画面の写真を撮れていない)', 'step 6-1 の photograph-screens.mjs を成功させてから、もう一度実行する。', 1
    FROM 値v, 入 WHERE json_array_length(入.v, '$."画面のパスの一覧"') > 0 AND NOT 在るか(つなぐ(一時, '測った値.json'))
  UNION ALL SELECT 100 + 順, '空欄', '突き合わせの委任の指示文の空欄が埋まらない(' || concat_ws(' / ', '束 ' || num || ' の空欄 ' || 値なし || ' の値が決まらない', '空欄 ' || 型なし || ' がコードブロックにない') || ')',
    '手順の進め方の値.json の「置く先の CSS のファイル」(step 5-4)、確定した入力.json(step 2-4)、照合の束の一覧.json(step 5-5)を書いた step を、もう一度行ってから、実行し直す。', 1 FROM 埋まらない WHERE (値なし IS NOT NULL OR 型なし IS NOT NULL) AND (SELECT 文 FROM 型) IS NOT NULL
  UNION ALL SELECT 200 + 順, '空欄', '突き合わせの委任の指示文の空欄が埋まらない(束 ' || num || ' のレビュアー ' || k || ' の指示文に ' || 名 || ' が残る)', 'references/照合の委任.md と、空欄に書き込む値を確かめてから、もう一度実行する。', 1 FROM 残り WHERE 名 IS NOT NULL
) ORDER BY 順;

CREATE TABLE 先 AS SELECT g.順, つなぐ(一時, '指示文/' || g.num || '-' || g.k || '.md') AS 路, つなぐ(一時, '作業/' || g.num || '-' || g.k) AS 作業 FROM 組 g, 値v;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT 'フォルダ', (SELECT json_group_array(作業) FROM (SELECT 作業 FROM 先 ORDER BY 順))
  UNION ALL SELECT '書く', (SELECT json_group_array(json(o)) FROM (SELECT json_object('先', 路, '中身', m.文 || char(10, 10) || (SELECT 文 FROM 章文 WHERE 章 = 'サブエージェントが返す書式') || char(10)) AS o FROM 先 s JOIN 埋め m ON m.順 = s.順 ORDER BY s.順))
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない', '次', '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_array(json_object('指示文の数', (SELECT count(*) FROM 先), '指示文のファイル', json((SELECT json_group_array(路) FROM (SELECT 路 FROM 先 ORDER BY 順)))) || '');
-- ■ 書いたファイル.sql
-- step 8-5: 最終の置き場に書いた一覧のファイル(json と html)があることを確かめる。入力: 入力=<一時フォルダ>/確定した入力.json
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('入力');
CREATE VIEW 書く先 AS SELECT
  CASE WHEN 中身->>'調べ直しか' = '調べ直し' THEN 中身->>'書く先のフォルダ' ELSE 中身->>'結果のフォルダ' END AS フォルダ,
  CASE WHEN 中身->>'調べ直しか' = '調べ直し' THEN '調べ直しの結果' ELSE '指摘の一覧' END AS 元
  FROM ファイル WHERE 名前 = '入力';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT パス, '検査「書く先のファイルがある」に合わない(ファイルがない)',
    '指摘のファイルのパスと検査の名前を、スキルを直す人に伝え、スキルを直してから、もう一度実行する。', 1
  FROM (SELECT つなぐ(フォルダ, 元 || '.json') AS パス FROM 書く先 UNION ALL SELECT つなぐ(フォルダ, 元 || '.html') FROM 書く先)
  WHERE NOT 在るか(パス);
-- ■ 束に入れる組の確かめ.sql
-- make-bundles.mjs が、束を作る前に、画面のファイルと当てる節の組を束に入れられるかを確かめる。入力「組」は 画面のファイルと当てる節の組.json の中身 [{file, sections}]、入力「範囲」は確定した入力の調べる範囲。先頭の 1 件が止まる理由になる
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('組'), ('範囲');
CREATE TABLE 組 AS SELECT e.key AS 順, e.value ->> '$.file' AS file, json_type(e.value, '$.sections') AS 種, e.value ->> '$.sections' AS 節 FROM ファイル, json_each(中身) e WHERE 名前 = '組';
CREATE VIEW 外れ(順, 理由, 直し方) AS
  -- 当てる節が決まらないファイルは、形に合うが、束に入れられない
  SELECT 1, '当てる節が決まらない画面のファイルがある(' || group_concat(file, '、' ORDER BY 順) || ')', 'step 5-2 で当てる節を決めて組を書き直し、まとめ.sql/節の組の確かめ.sql に合格してから、もう一度実行する。' FROM 組
    WHERE 種 IS NULL OR 種 IN ('null', 'false') OR (種 = 'text' AND 節 = '') OR (種 IN ('integer', 'real') AND 節 = 0) HAVING count(*) > 0
  UNION ALL SELECT 2, '範囲の中に、画面のファイルがありません。範囲: ' || (SELECT 中身 ->> '$' FROM ファイル WHERE 名前 = '範囲'), '画面のファイルがある範囲を書いて、もう一度依頼する。' WHERE NOT EXISTS (SELECT 1 FROM 組);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, 理由, 直し方, 1 FROM 外れ ORDER BY 順;
-- ■ 案のない指摘の判定.sql
-- 指摘の組ごとに、案が 1 つも残らないので外すかを決める。merge-findings.js が judgeSync で読む
-- 入力: 組 = [[指摘ごとの案の数]]
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('組');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', json_group_array(外す ORDER BY 順) FROM (
  SELECT g.key AS 順, NOT EXISTS (SELECT 1 FROM json_each(g.value) n WHERE n.value > 0) AS 外す FROM ファイル f, json_each(f.中身) g WHERE f.名前 = '組');
-- ■ 案を並べる.sql
-- 先に: まとめ.sql/読む物の確かめ.sql
-- step 8-2: 決めてもらう指摘の直し方の案を次の順に並べ、最も前の案を勧める案(recommended)にして、勧める案.json に書く
--   (a) 定義のある CSS の変数か、DESIGN.md のトークンの色の値だけを使い、(b) DESIGN.md を書き換えない(案の文に語「DESIGN.md」がない)案を先にする
--   (c) 背景か文字の色を変える案は、変えたあとの色の組の比を、測った値、トークンの値、CSS の変数の値で計算し(半透明の色は下の色に重ねる)、4.5:1 以上、比を出せない、4.5:1 より低い、の順にする。ここまで同じなら、案の番号の小さい案を先にする
-- 呼び方は 決まり/順に動かす.json の step 8-2。測った= のファイルは、ないときは測った値なしとする
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 読む物 AS SELECT 1 AS 順, '指摘' AS 名, 'step 8-1' AS 書く元, '一覧の指摘' AS 形, 2 AS 形の終了, 0 AS 任意
  UNION ALL SELECT 2, '変数', 'step 5-4', 'CSSの変数', 2, 0 UNION ALL SELECT 3, '測った', 'step 6-1', '測った値', 2, 1;
CREATE TABLE 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '設計') AS 設計, (SELECT 値 FROM 値 WHERE 名前 = '先') AS 先;

-- 決めてもらう指摘と、その案(案 0 は直す前の文)
CREATE TABLE 指 AS SELECT j.key AS i, j.value ->> '$.number' AS 番号, ifnull(j.value ->> '$.url', '') AS url, ifnull(j.value ->> '$.selector', '') AS 指定, j.value ->> '$.fix_before' AS 前, j.value -> '$.fix_after' AS 後
  FROM ファイル f, json_each(f.中身) j WHERE f.名前 = '指摘' AND json_type(j.value, '$.decision_needed') = 'true' AND json_type(j.value, '$.fix_after') = 'array';
CREATE TABLE 文 AS SELECT i, o.key + 1 AS 案, o.value AS 元 FROM 指, json_each(指.後) o UNION ALL SELECT i, 0, ifnull(前, '') FROM 指;

-- CSS の変数を値に置き換える。分ける は囲みに当たった字も返すので、4 つおきに 地の文、全体、名前、代わりの値 が並ぶ。値の中の変数は、互いを指す変数でも終わるように、5 段までたどる
CREATE TABLE 変 AS SELECT v.key AS 名, v.value ->> '$[0].value' AS 値 FROM ファイル f, json_each(f.中身, '$.vars') v WHERE f.名前 = '変数' AND json_array_length(v.value) > 0;
CREATE UNIQUE INDEX 変の名 ON 変(名);
CREATE TABLE 要 AS WITH RECURSIVE r(名) AS (SELECT n.value FROM 文, json_each(全部の語('var\(\s*(--[A-Za-z0-9_-]+)', 文.元)) n UNION SELECT n.value FROM r JOIN 変 ON 変.名 = r.名, json_each(全部の語('var\(\s*(--[A-Za-z0-9_-]+)', 変.値)) n) SELECT 名 FROM r;
CREATE TABLE 節 AS SELECT 群, 名, 案, p.key / 4 AS k, max(p.value) FILTER (WHERE p.key % 4 = 0) AS 地, max(p.value) FILTER (WHERE p.key % 4 = 1) AS 全, max(p.value) FILTER (WHERE p.key % 4 = 2) AS 指名, max(p.value) FILTER (WHERE p.key % 4 = 3) AS 代
  FROM (SELECT '変' AS 群, 名, 0 AS 案, 値 AS 字 FROM 変 WHERE instr(値, 'var(') > 0 AND 名 IN (SELECT 名 FROM 要) UNION ALL SELECT '文', i, 案, 元 FROM 文), json_each(分ける(字, '(var\(\s*(--[A-Za-z0-9_\-]+)\s*(?:,\s*([^()]*))?\))')) p GROUP BY 群, 名, 案, p.key / 4;
CREATE TABLE 段 AS WITH RECURSIVE r(n, 値) AS (SELECT 0, '{}' UNION ALL SELECT n + 1, (SELECT json_group_object(名, 字) FROM (
    SELECT 名, group_concat(地 || ifnull(coalesce(r.値 ->> ('$."' || 指名 || '"'), (SELECT 値 FROM 変 WHERE 変.名 = 指名), 代, 全), ''), '' ORDER BY k) AS 字 FROM 節 WHERE 群 = '変' GROUP BY 名)) FROM r WHERE n < 5)
  SELECT 値 FROM r WHERE n = 5;
CREATE TABLE 解 AS SELECT 名 AS i, 案, group_concat(地 || ifnull(coalesce((SELECT 値 FROM 段) ->> ('$."' || 指名 || '"'), (SELECT 値 FROM 変 WHERE 変.名 = 指名), 代, 全), ''), '' ORDER BY k) AS 字 FROM 節 WHERE 群 = '文' GROUP BY 名, 案;

-- 宣言「名前: 値」。値は、括弧(2 段の入れ子まで)の中のカンマを含めて読み、前後の引用符を除く。文字の色と背景の色の、それぞれ最初の宣言だけを使う
CREATE TABLE 宣 AS SELECT i, 案, 群, 値 FROM (SELECT i, 案, k, 値, 群, row_number() OVER (PARTITION BY i, 案, 群 ORDER BY k) AS n FROM (
  SELECT i, 案, p.key / 3 AS k, max(p.value) FILTER (WHERE p.key % 3 = 2) AS 値, CASE max(p.value) FILTER (WHERE p.key % 3 = 1) WHEN 'color' THEN '字' WHEN 'background' THEN '地' WHEN 'background-color' THEN '地' WHEN 'backgroundColor' THEN '地' END AS 群
  FROM 解, json_each(分ける(字, '(?<![\w\-])([A-Za-z][A-Za-z\-]*)\s*:\s*[''"`]?((?:[^;,''"`{}\n:()]|\((?:[^()]|\([^()]*\))*\))+?)[''"`]?\s*(?=[;,}\n]|$)')) p GROUP BY i, 案, p.key / 3) WHERE 群 IS NOT NULL) WHERE n = 1;

-- 測った値の文字と、ページの背景
CREATE TABLE 測 AS SELECT row_number() OVER (ORDER BY m.key, c.key) AS n, c.value ->> '$.selector' AS 指定, c.value ->> '$.kind' AS 種, c.value ->> '$.color' AS 字の色, c.value ->> '$.background' AS 地の色
  FROM ファイル f, json_each(f.中身) m, json_each(m.value, '$.contrast') c WHERE f.名前 = '測った' AND ifnull(c.value ->> '$.color', '') <> '' AND ifnull(c.value ->> '$.background', '') <> '';
CREATE TABLE 面 AS SELECT ifnull((SELECT json_array_length(中身) FROM ファイル WHERE 名前 = '測った'), 0) > 0 AS ある, (SELECT m.value ->> '$.page_background' FROM ファイル f, json_each(f.中身) m WHERE f.名前 = '測った' AND ifnull(m.value ->> '$.page_background', '') <> '' ORDER BY m.key LIMIT 1) AS 字;

-- DESIGN.md の front matter の行と、その行より前で最後の、字下げのない行
CREATE TABLE 行 AS SELECT key AS n, value AS 字, regexp('^\S', value) AS 外 FROM 引, json_each(分ける(全文(設計), '\r?\n')) WHERE 全文(設計) IS NOT NULL;
CREATE TABLE 頭 AS SELECT n, 字, (SELECT x.字 FROM 行 x WHERE x.n < 行.n AND x.n > 0 AND x.外 ORDER BY x.n DESC LIMIT 1) AS 上 FROM 行
  WHERE n > 0 AND NOT 外 AND n < ifnull((SELECT min(n) FROM 行 WHERE n > 0 AND 字 = '---'), 1e9) AND (SELECT 字 FROM 行 WHERE n = 0) = '---';

-- 色の字(#rrggbb、rgb()、rgba()、transparent)を、使う所ごとに集めて読む。読めない字は色としない
CREATE TABLE 色の所 AS SELECT 所, i, 案, c.key AS k, c.value AS 字 FROM (
    SELECT '宣' || 群 AS 所, i, 案, 値 AS 文 FROM 宣
    UNION ALL SELECT '直', i, 案, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(元, 'var\([^)]*\)'))) FROM 文 WHERE 案 > 0
    UNION ALL SELECT '測地', n, 0, 地の色 FROM 測 UNION ALL SELECT '面', 0, 0, 字 FROM 面 WHERE 字 IS NOT NULL
  ), json_each(全部の語('#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\btransparent\b', 文)) c
  UNION ALL SELECT '測字', n, 0, 0, 字の色 FROM 測
  UNION ALL SELECT '印', 0, 0, n, 分ける(字, '^\s+[\w\-]+:\s*["'']?([^"''#\s][^"'']*|#[0-9a-fA-F]{3,8})["'']?\s*$') ->> '$[1]' FROM 頭 WHERE 上 GLOB 'colors:*' AND regexp('^colors:\s*$', 上);
CREATE TABLE 色 AS SELECT 字, CASE WHEN 小 = 'transparent' THEN '[0,0,0,0]'
    WHEN regexp('^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$', 小) THEN (SELECT json_array(((instr('0123456789abcdef', substr(h, 1, 1)) - 1) * 16 + instr('0123456789abcdef', substr(h, 2, 1)) - 1), ((instr('0123456789abcdef', substr(h, 3, 1)) - 1) * 16 + instr('0123456789abcdef', substr(h, 4, 1)) - 1), ((instr('0123456789abcdef', substr(h, 5, 1)) - 1) * 16 + instr('0123456789abcdef', substr(h, 6, 1)) - 1), CASE length(h) WHEN 8 THEN ((instr('0123456789abcdef', substr(h, 7, 1)) - 1) * 16 + instr('0123456789abcdef', substr(h, 8, 1)) - 1) / 255.0 ELSE 1 END) FROM (SELECT CASE WHEN length(小) < 6 THEN (SELECT group_concat(value || value, '' ORDER BY key) FROM json_each(分ける(substr(小, 2), ''))) ELSE substr(小, 2) END AS h))
    ELSE (SELECT json_array(数(p ->> '$[1]'), 数(p ->> '$[2]'), 数(p ->> '$[3]'), CASE WHEN p ->> '$[4]' IS NULL THEN 1 WHEN p ->> '$[4]' LIKE '%\%' ESCAPE '\' THEN 数(rtrim(p ->> '$[4]', '%')) / 100 ELSE 数(p ->> '$[4]') END)
      FROM (SELECT 分ける(小, '^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)$') AS p) WHERE json_array_length(p) > 1) END AS c
  FROM (SELECT DISTINCT 字, lower(刈る(字)) AS 小 FROM 色の所 WHERE 字 IS NOT NULL);
CREATE TABLE 色々 AS SELECT o.所, o.i, o.案, o.k, c ->> '$[0]' AS r, c ->> '$[1]' AS g, c ->> '$[2]' AS b, c ->> '$[3]' AS a FROM 色の所 o JOIN 色 ON 色.字 = o.字 WHERE c IS NOT NULL;
CREATE INDEX 色々の所 ON 色々(所, i, 案, k);
-- 8 桁の 16 進と rgba() の丸めの差を違う色としないため、透明度は差が 0.01 より小さければ同じとする
CREATE TABLE 同じ AS SELECT x.所, x.i, x.案, x.k, y.所 AS 所2, min(y.i) AS n FROM 色々 x JOIN (SELECT 所, r, g, b, a, min(i) AS i FROM 色々 WHERE 所 IN ('測字', '測地', '印') GROUP BY 所, r, g, b, a) y ON y.r = x.r AND y.g = x.g AND y.b = x.b AND abs(y.a - x.a) < 0.01
  WHERE x.所 = '直' OR (x.案 = 0 AND x.所 IN ('宣字', '宣地')) GROUP BY x.所, x.i, x.案, x.k, y.所;
CREATE INDEX 同じの所 ON 同じ(所, i, 案, k);

-- 案ごとに、比べる相手の測った文字。画面の指摘は同じ場所の文字(案内の文字の案は、案内の文字を先に見る)、ほかは、直す前の文字の色か背景の色が同じ、最初の文字
CREATE TABLE 同所 AS SELECT 指.i, 測.n, 種 IS 'placeholder' AS 案内 FROM 指, json_each(分ける(指.指定, ',')) s JOIN 測 ON 測.指定 = 刈る(s.value) WHERE 指.url <> '' AND 指.指定 <> '';
CREATE TABLE 相 AS SELECT 文.i, 文.案, coalesce((SELECT min(n) FROM 同所 d WHERE d.i = 文.i AND 案内 AND instr(文.元, '::placeholder') > 0), (SELECT min(n) FROM 同所 d WHERE d.i = 文.i),
    (SELECT min(n) FROM 同じ s WHERE s.所 IN ('宣字', '宣地') AND s.i = 文.i AND s.案 = 0 AND s.所2 = replace(s.所, '宣', '測') AND s.k = (SELECT min(k) FROM 色々 c WHERE c.所 = s.所 AND c.i = s.i AND c.案 = 0))) AS n
  FROM 文 WHERE 文.案 > 0;
CREATE TABLE 白 AS SELECT ifnull(r * a + 255 * (1 - a), 255) AS r, ifnull(g * a + 255 * (1 - a), 255) AS g, ifnull(b * a + 255 * (1 - a), 255) AS b FROM (SELECT 1) LEFT JOIN (SELECT * FROM 色々 WHERE 所 = '面' ORDER BY k LIMIT 1);
-- 文字の色(前)と、背景の色(後。グラデーションのときは 2 つ以上)。半透明の背景は、ページの背景に重ねる
CREATE TABLE 前後 AS SELECT 相.i, 相.案, f.r AS fr, f.g AS fg, f.b AS fb, f.a AS fa, d.r * d.a + 白.r * (1 - d.a) AS r, d.g * d.a + 白.g * (1 - d.a) AS g, d.b * d.a + 白.b * (1 - d.a) AS b
  FROM 相 JOIN 白 LEFT JOIN 宣 字 ON 字.i = 相.i AND 字.案 = 相.案 AND 字.群 = '字' LEFT JOIN 宣 地 ON 地.i = 相.i AND 地.案 = 相.案 AND 地.群 = '地'
  JOIN 色々 f ON f.所 = CASE WHEN 字.i IS NULL THEN '測字' ELSE '宣字' END AND f.i = CASE WHEN 字.i IS NULL THEN 相.n ELSE 相.i END AND f.案 = CASE WHEN 字.i IS NULL THEN 0 ELSE 相.案 END
    AND f.k = (SELECT min(k) FROM 色々 x WHERE x.所 = f.所 AND x.i = f.i AND x.案 = f.案)
  JOIN (SELECT * FROM 色々 UNION ALL SELECT '測なし', 0, 0, k, r, g, b, a FROM 色々 WHERE 所 = '面' UNION ALL SELECT '測なし', 0, 0, 0, 255, 255, 255, 1 WHERE NOT EXISTS (SELECT 1 FROM 色々 WHERE 所 = '面')) d
    ON d.所 = CASE WHEN 地.i IS NOT NULL THEN '宣地' WHEN 相.n IS NOT NULL THEN '測地' WHEN (SELECT ある FROM 面) THEN '測なし' END AND d.i = CASE WHEN 地.i IS NOT NULL THEN 相.i ELSE ifnull(相.n, 0) END AND d.案 = CASE WHEN 地.i IS NOT NULL THEN 相.案 ELSE 0 END
  WHERE 字.i IS NOT NULL OR 地.i IS NOT NULL;
-- WCAG 2.2 の relative luminance と contrast ratio の式。背景が 2 色以上のときは、最も低い比にする
CREATE TABLE 比 AS SELECT i, 案, floor(min((max(前, 後) + 0.05) / (min(前, 後) + 0.05)) * 100 + 0.5) / 100 AS 比 FROM (
  SELECT i, 案, 0.2126 * (CASE WHEN fr / 255.0 <= 0.04045 THEN fr / 255.0 / 12.92 ELSE pow((fr / 255.0 + 0.055) / 1.055, 2.4) END) + 0.7152 * (CASE WHEN fg / 255.0 <= 0.04045 THEN fg / 255.0 / 12.92 ELSE pow((fg / 255.0 + 0.055) / 1.055, 2.4) END) + 0.0722 * (CASE WHEN fb / 255.0 <= 0.04045 THEN fb / 255.0 / 12.92 ELSE pow((fb / 255.0 + 0.055) / 1.055, 2.4) END) AS 前, 0.2126 * (CASE WHEN r / 255.0 <= 0.04045 THEN r / 255.0 / 12.92 ELSE pow((r / 255.0 + 0.055) / 1.055, 2.4) END) + 0.7152 * (CASE WHEN g / 255.0 <= 0.04045 THEN g / 255.0 / 12.92 ELSE pow((g / 255.0 + 0.055) / 1.055, 2.4) END) + 0.0722 * (CASE WHEN b / 255.0 <= 0.04045 THEN b / 255.0 / 12.92 ELSE pow((b / 255.0 + 0.055) / 1.055, 2.4) END) AS 後
    FROM (SELECT i, 案, fr * fa + r * (1 - fa) AS fr, fg * fa + g * (1 - fa) AS fg, fb * fa + b * (1 - fa) AS fb, r, g, b FROM 前後)) GROUP BY i, 案;

CREATE TABLE 評 AS SELECT 文.i, 文.案, NOT regexp('var\(\s*--', 解.字) AND NOT EXISTS (SELECT 1 FROM 色々 c WHERE c.所 = '直' AND c.i = 文.i AND c.案 = 文.案 AND c.a <> 0 AND NOT EXISTS (SELECT 1 FROM 同じ s WHERE s.所 = '直' AND s.i = c.i AND s.案 = c.案 AND s.k = c.k AND s.所2 = '印')) AS 既知,
    instr(元, 'DESIGN.md') > 0 AS 決まり, 比.比 FROM 文 JOIN 解 ON 解.i = 文.i AND 解.案 = 文.案 LEFT JOIN 比 ON 比.i = 文.i AND 比.案 = 文.案 WHERE 文.案 > 0;
CREATE TABLE 結 AS SELECT 指.i, json_object('number', 番号, 'recommended', (SELECT 案 FROM 評 WHERE 評.i = 指.i ORDER BY 既知 AND NOT 決まり DESC, CASE WHEN 比 IS NULL THEN 1 WHEN 比 >= 4.5 THEN 0 ELSE 2 END, 案 LIMIT 1),
    'options', json((SELECT json_group_array(json_object('option', 案, 'uses_known_values', json(iif(既知, 'true', 'false')), 'changes_design_md', json(iif(決まり, 'true', 'false')), 'ratio', CASE WHEN 比 = CAST(比 AS INTEGER) THEN CAST(比 AS INTEGER) ELSE 比 END, 'ratio_ok', json(CASE WHEN 比 IS NULL THEN 'null' WHEN 比 >= 4.5 THEN 'true' ELSE 'false' END)) ORDER BY 案) FROM 評 WHERE 評.i = 指.i))) AS j FROM 指;

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, '引数' AS 場所, '指摘=、変数=、設計:=、先:= のどれかが渡されていない。' AS 理由, 'step 8-2 を、手順の進め方のスクリプト(順に動かす.mjs next)で、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 引
    WHERE ifnull(設計, '') = '' OR ifnull(先, '') = '' OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR (SELECT count(*) FROM 値 WHERE 名前 IN ('指摘のパス', '変数のパス')) < 2
  UNION ALL SELECT * FROM 読めない物
  UNION ALL SELECT 9, 設計, 'DESIGN.md ' || 設計 || ' を読めない。', 'DESIGN.md のパスと権限を確かめてから、もう一度実行する。', 2 FROM 引 WHERE 全文(設計) IS NULL
) ORDER BY 順;

CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', (SELECT 先 FROM 引), 'json', json((SELECT json_group_array(json(j) ORDER BY i) FROM 結)), '形', '../references/勧める案.schema.json'))
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_array('並べた: ' || (SELECT count(*) FROM 結) || ' 件の決めてもらう指摘');
-- ■ 次に行うこと.sql
-- step 8-7: 終わり方と突き合わせた結果の件数から、次に行うことを決める。使い方は ../共通/scripts/shared/順に動かす.mjs の step 8-7
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 読む(順 INTEGER, 名 TEXT, 書く元 TEXT);
INSERT INTO 読む VALUES (1, '入力', 'step 2-4 の resolve-inputs.mjs'), (2, '結果', 'step 7-1 の compare-findings.mjs');
CREATE VIEW 外れ AS SELECT 順, (SELECT 値 FROM 値 WHERE 名前 = 名 || 'のパス') AS 路, (SELECT 値 FROM 値 WHERE 名前 = 名 || 'の誤り') AS 誤り,
  (SELECT group_concat(e.value, ' / ') FROM ファイル f, json_each(f.中身) e WHERE f.名前 = 名 || 'の外れ') AS 点, 書く元 FROM 読む;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, '引数' AS 場所, 'まとめ.sql/次に行うこと.sql に、確定した入力.json と突き合わせた結果.json が渡されていない' AS 理由, '../共通/scripts/shared/順に動かす.mjs の step 8-7 の形で、もう一度実行する。' AS 直し方, 2 AS 終了 WHERE (SELECT count(*) FROM 値 WHERE 名前 IN ('入力のパス', '結果のパス')) <> 2
  UNION ALL SELECT 順, 路, 路 || ' を JSON として読めない(' || 誤り || ')', 書く元 || ' で書き直してから、もう一度実行する。', 2 FROM 外れ WHERE 誤り IS NOT NULL
  UNION ALL SELECT 順, 路, 路 || ' が形のファイルに合わない(' || 点 || ')', 書く元 || ' で書き直してから、もう一度実行する。', 1 FROM 外れ WHERE 誤り IS NULL AND 点 IS NOT NULL
) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(json_object(
    '次に行うこと', CASE WHEN i.中身 ->> '終わり方' = '修正まで' AND r.中身 ->> '$.件数.remaining_count' >= 1 THEN '指摘を直す'
      WHEN i.中身 ->> '終わり方' = '直した行の直しまで' AND json_array_length(r.中身, '$.件数.new_on_fixed_lines') >= 1 THEN '直した行を直す' ELSE '終える' END,
    '直した行の番号', json(r.中身 -> '$.件数.new_on_fixed_lines')) || '')
  FROM ファイル i, ファイル r WHERE i.名前 = '入力' AND r.名前 = '結果';
-- ■ 渡す番号の確かめ.sql
-- make-fix-request.mjs に番号を渡したとき(step 9-6)に、渡せる番号かを確かめる。入力「渡す」は {番号: [小さい順の番号], 表示: 渡せる指摘の表示の名前}、入力「一覧」は直す対象の一覧の表示用の指摘 [{number, display, needs_value}]
-- 終了 1 は、表示が違う指摘の番号がある。終了 6 は、残りが値を人が決める指摘だけ(理由は、ユーザーに出す 1 行)。出す物「残り」は、値の要らない番号
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('渡す'), ('一覧');
CREATE TABLE 先 AS SELECT e.key AS 順, e.value ->> '$.number' AS number, e.value ->> '$.display' AS display, e.value ->> '$.needs_value' AS need FROM ファイル, json_each(中身) e WHERE 名前 = '一覧';
-- 同じ番号の指摘が 2 件以上あるときは、後ろの 1 件の「値が要る」を見る
CREATE TABLE 番 AS SELECT e.key AS 順, e.value AS number, f.中身 ->> '$.表示' AS 表示, (SELECT need FROM 先 WHERE 先.number = e.value ORDER BY 先.順 DESC LIMIT 1) AS need FROM ファイル f, json_each(f.中身, '$.番号') e WHERE f.名前 = '渡す';
CREATE VIEW 外れ(理由, 終了) AS
  SELECT '番号 ' || group_concat(number, '、' ORDER BY 順) || ' は、最新の調べ直しの結果で、表示が「' || 表示 || '」の指摘でない。', 1 FROM 番 WHERE NOT EXISTS (SELECT 1 FROM 先 WHERE 先.number = 番.number AND 先.display = 番.表示) HAVING count(*) > 0
  UNION ALL SELECT '残りは値を人が決める指摘だけなので、直しを頼みません。' || ifnull('指摘 ' || group_concat(number, '、' ORDER BY 順) FILTER (WHERE need = '値') || ' は、値を決めて「' || min(number) FILTER (WHERE need = '値') || ' は (値) で直して」の形で頼んでください。', '値の決まらない箇所は手で直してください。'), 6
    FROM 番 HAVING count(*) > 0 AND count(*) FILTER (WHERE need IS NULL) = 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, 理由, NULL, 終了 FROM 外れ ORDER BY 終了;
CREATE VIEW 出す物(名前, 中身) AS SELECT '残り', json_group_array(number ORDER BY 順) FROM 番 WHERE need IS NULL;
-- ■ 画面のファイルの範囲.sql
-- 目的: list-ui-files.js が流す決まり。プロジェクトのフォルダと調べる範囲があるかと、列挙した画面のファイルが 1 件以上あるかを決め、止まる理由、次にすること、終了コードを返す
-- 引数: 根:=<プロジェクトのフォルダの道> [的:=<調べる範囲の道>](列挙の前)か、根:=<道> 件数:=<列挙した画面のファイルの数> 範囲:=<理由に出す範囲の名前>(列挙のあと)
-- 終了コード: 2 は、プロジェクトのフォルダか調べる範囲がない。1 は、画面のファイルが 0 件
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('根');
CREATE TABLE 入 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '根') AS 根, (SELECT 値 FROM 値 WHERE 名前 = '的') AS 的, (SELECT 値 FROM 値 WHERE 名前 = '件数') AS 件数, (SELECT 値 FROM 値 WHERE 名前 = '範囲') AS 範囲;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 根, 'プロジェクトのフォルダがない: ' || 根, 'プロジェクトのフォルダのパスを確かめてから、もう一度依頼する。', 2 FROM 入 WHERE 件数 IS NULL AND NOT フォルダか(根)
  UNION ALL SELECT 的, '調べる範囲がない: ' || 的, '調べる範囲を、プロジェクトのフォルダの下にあるパスで書いて、もう一度依頼する。', 2 FROM 入 WHERE 件数 IS NULL AND フォルダか(根) AND 的 IS NOT NULL AND NOT 在るか(的)
  -- 画面のファイルが 0 件では突き合わせるものがないので、範囲を書いて止まる(手順の進め方 next.mjs が、理由と次にすることの 2 行を中止の表示に写す)
  UNION ALL SELECT 範囲, '範囲の中に、画面のファイルがありません。範囲: ' || 範囲, '画面のファイルがある範囲を書いて、もう一度依頼する。', 1 FROM 入 WHERE 件数 = '0';
-- ■ 画面のファイルを探す.sql
-- ほかの決まりが「-- 先に:」で読む部品。フォルダの下の画面のファイルを探す(共通の設定の JSON の ../共通/assets/画面のファイルの書き方.json の拡張子と名前の形を使う)
-- 使う決まりは、このあとに表「始め」(道)と表「飛ばす」(名)を作り、ビュー「歩いた」(道, 名, 拡張子, 秘密)を読む。呼ぶ側が読んだ名前の配列(ファイル の「名」)を扱う決まりは、ビュー「選んだ」(番)と「名の行」(番, 名, 秘密)を読む
CREATE TABLE 書き方 AS SELECT 全文((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/assets/画面のファイルの書き方.json') AS j;
CREATE TABLE 拡張 AS SELECT DISTINCT lower(e.value) AS 名 FROM 書き方, json_each(j, '$."画面のファイルの拡張子"') k, json_each(k.value) e;
-- 依存と作った物のフォルダと、このスキルと前のスキルが結果を書くフォルダ。名前の一覧で飛ばし、名前の形(前方一致など)では飛ばさない
CREATE TABLE 作った物 AS SELECT value AS 名 FROM 書き方, json_each(j, '$."依存と作った物のフォルダ"') UNION SELECT value FROM json_each('["ui-check-results","design-inventory-results","design-decision-results","design-system-results"]');
-- リンクはたどらない
CREATE VIEW 歩き AS WITH RECURSIVE w(道, 名, 夾) AS (SELECT 道, '', 1 FROM 始め UNION ALL SELECT rtrim(w.道, '/') || '/' || e.value, e.value, フォルダか(rtrim(w.道, '/') || '/' || e.value) FROM w, json_each(一覧(w.道, 0)) e WHERE w.夾 AND w.名 NOT IN (SELECT 名 FROM 飛ばす) AND NOT リンクか(rtrim(w.道, '/') || '/' || e.value)) SELECT * FROM w;
-- 秘密の情報のファイル(.env で始まる物、鍵、認証の情報)は、読まない。名前の形はここだけに持つ。小 が 1 の式は、大文字を小文字にした名前に当てる
CREATE TABLE 秘密の形(式 TEXT, 小 INTEGER);
INSERT INTO 秘密の形 VALUES ('^\.env|^id_(rsa|ed25519|ecdsa|dsa)', 0), ('\.(pem|key|p12|pfx)$|^credentials', 1);
CREATE VIEW 歩いた AS SELECT 道, 名, ifnull(lower(分ける(名, '^.+(\.[^.]*)$') ->> '$[1]'), '') AS 拡張子, EXISTS (SELECT 1 FROM 秘密の形 WHERE regexp(式, iif(小, lower(名), 名))) AS 秘密 FROM 歩き WHERE NOT 夾 AND ファイルか(道);
-- 名の行と名の形は、ファイルが多いときに同じ計算を繰り返さないため、表にする
CREATE TABLE 名の行 AS SELECT e.key AS 番, e.value AS 名, EXISTS (SELECT 1 FROM 秘密の形 WHERE regexp(式, iif(小, lower(e.value), e.value))) AS 秘密 FROM ファイル, json_each(ファイル.中身) e WHERE ファイル.名前 = '名';
-- list-ui-files.js の画面のファイル。秘密の名前を外し、値を決める設定のファイルの名前の形か、拡張子で選ぶ。.json は、名前に token か theme を持つ物だけ
-- 拡張子は、改行を持つ名前でも取り、大文字は小文字にする(K の形のケルビンの字 U+212A も k にする)
CREATE TABLE 名の形 AS SELECT r.value AS 式 FROM 書き方, json_each(j, '$."値を決める設定のファイルの名前の形"') r;
CREATE VIEW 選んだ AS SELECT 番 FROM (SELECT 番, 名, ifnull(分ける(lower(replace(名, char(8490), 'k')), '^[\s\S]+(\.[^.]*)$') ->> '$[1]', '') AS 拡張子 FROM 名の行 WHERE NOT 秘密)
  WHERE (EXISTS (SELECT 1 FROM 名の形 WHERE regexp(式, 名))
    OR iif(拡張子 = '.json', regexp('token|theme', lower(名)), 拡張子 IN (SELECT 名 FROM 拡張)));
-- ■ 画面のファイルを選ぶ.sql
-- 目的: list-ui-files.js が流す決まり。読んだファイルの名前の配列から、画面のファイルの番号と秘密の情報のファイルの番号を返し、列挙で飛ばすフォルダの名前の一覧を返す(選び方、秘密の名前の形、飛ばすフォルダは まとめ.sql/画面のファイルを探す.sql に持つ)
-- 引数: スキルのフォルダ:=<このスキルのフォルダの道> と、入力「名」(ファイルの名前の配列)
-- 先に: まとめ.sql/画面のファイルを探す.sql
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('スキルのフォルダ'), ('名');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '番', (SELECT json_group_array(番) FROM 選んだ)
  UNION ALL SELECT '秘密', (SELECT json_group_array(番) FROM 名の行 WHERE 秘密)
  UNION ALL SELECT '飛ばす', (SELECT json_group_array(名) FROM 作った物);
-- ■ 画面の権限の確かめ.sql
-- step 5-7: 画面の権限の確かめ。入力: 権限=画面の権限.json、材料=権限の材料.json、入力=確定した入力.json
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('権限'), ('材料'), ('入力');
CREATE TABLE 依頼 AS SELECT s.key AS k, s.value AS 画面 FROM ファイル f, json_each(f.中身, '$.画面のパスの一覧') s WHERE f.名前 = '入力';
CREATE TABLE 出た AS SELECT s.value ->> '画面のパス' AS 画面 FROM ファイル f, json_each(f.中身, '$.判定した画面') s WHERE f.名前 = '権限'
  UNION ALL SELECT s.value ->> '画面のパス' FROM ファイル f, json_each(f.中身, '$.決まらない画面') s WHERE f.名前 = '権限';
CREATE TABLE 組 AS SELECT g.key AS k, g.value ->> '名前' AS 名前 FROM ファイル f, json_each(f.中身, '$.権限のグループ') g WHERE f.名前 = '材料';
CREATE TABLE 候補 AS SELECT c.value ->> '画面のパス' AS 画面, x.value ->> 'ファイル' AS ファイル, x.value ->> '行' AS 行 FROM ファイル f, json_each(f.中身, '$.画面ごとの候補の行') c, json_each(c.value, '$.候補') x WHERE f.名前 = '材料';
CREATE TABLE 判 AS SELECT s.key AS i, s.value ->> '画面のパス' AS 画面, s.value ->> '権限のグループ' AS 組名, s.value ->> 'ファイル' AS ファイル, s.value ->> '行' AS 行, s.value ->> '引用' AS 引用
  FROM ファイル f, json_each(f.中身, '$.判定した画面') s WHERE f.名前 = '権限';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 1 FROM (
  SELECT 1 AS a, k AS b, 1 AS c, '画面 ' || 画面 AS 場所, 'が、判定した画面にも決まらない画面にもない' AS 理由, '判定した画面か決まらない画面に 1 件書く' AS 直し方 FROM 依頼 WHERE 画面 NOT IN (SELECT 画面 FROM 出た)
  UNION ALL SELECT 1, k, 2, '画面 ' || 画面, 'が ' || (SELECT count(*) FROM 出た d WHERE d.画面 = r.画面) || ' 回ある', '1 件にする' FROM 依頼 r WHERE (SELECT count(*) FROM 出た d WHERE d.画面 = r.画面) > 1
  UNION ALL SELECT DISTINCT 2, 0, 0, '依頼にない画面 ' || 画面, 'がある', '消す' FROM 出た WHERE 画面 NOT IN (SELECT 画面 FROM 依頼)
  UNION ALL SELECT 3, i, 1, '/判定した画面/' || i || '/権限のグループ「' || 組名 || '」', 'が、準備情報の権限のグループ(' || ifnull((SELECT group_concat(名前, '、' ORDER BY k) FROM 組), 'なし') || ')にない', '準備情報の権限のグループの名前にする。決まらないときは、決まらない画面に移す' FROM 判 WHERE 組名 NOT IN (SELECT 名前 FROM 組)
  UNION ALL SELECT 3, i, 2, '/判定した画面/' || i || '/引用', 'が複数行である', '1 行だけを引用する' FROM 判 WHERE instr(引用, char(10)) > 0
  UNION ALL SELECT 3, i, 3, '/判定した画面/' || i || '/引用', 'が、画面のパス ' || 画面 || ' を持たない', 'その画面のパスを持つ行を引用する。ない画面は、決まらない画面に移す' FROM 判 WHERE instr(引用, 画面) = 0
  UNION ALL SELECT 3, i, 4, '/判定した画面/' || i || ' の根拠(' || ファイル || ':' || 行 || ')', 'が、権限の材料.json の候補の行にない', '候補の行から選ぶ' FROM 判 b
    WHERE EXISTS (SELECT 1 FROM 候補 c WHERE c.画面 = b.画面) AND NOT EXISTS (SELECT 1 FROM 候補 c WHERE c.画面 = b.画面 AND c.ファイル = b.ファイル AND c.行 = b.行)
) ORDER BY a, b, c;
-- ■ 確定した入力の合否.sql
-- 目的: scripts/resolve-inputs.mjs が流す決まり。前の回の一覧の形と、確定した入力の形の外れで止まる条件と文を決める
-- 引数: 事=<{問い, …} の JSON>。問いごとの欄は次のとおり
--   前の回の一覧: 型(runs[0].properties の値の型。typeof の字)、空(その値がないか、偽の値か)、画面の型、照合した画面のファイルの型(欄の値の型。配列は array)
--   確定した入力: 外れの数(形のファイルに合わない点の数)、並び(その点を 1 行に並べた文)
-- 2 つ以上の step が使う理由: 引数の違い
-- 出す物: 問題の行(止まるときだけ 1 行)。出す物の 使う は、前の回の一覧の 2 つの欄を使うか(配列でない欄は、止めずに空の配列にする)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('事');
CREATE TABLE 事 AS SELECT 中身 AS j, 中身 ->> '$.問い' AS 問い FROM ファイル WHERE 名前 = '事';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', '前の回の一覧の JSON が SARIF の形(runs[0].properties)でない', 'step 8-1 で書いた指摘の一覧.json か 調べ直しの結果.json かを確かめてから、もう一度依頼する。', 1
    FROM 事 WHERE 問い = '前の回の一覧' AND (j ->> '$.空' OR j ->> '$.型' <> 'object')
  UNION ALL SELECT '', '確定した入力が、形のファイル 確定した入力.schema.json に合わない(' || (j ->> '$.並び') || ')', '依頼の文の空の値と、前の回の一覧の JSON の中身を確かめてから、もう一度依頼する。', 1
    FROM 事 WHERE 問い = '確定した入力' AND j ->> '$.外れの数' > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '使う', json_object('画面', json(iif(j ->> '$.画面の型' = 'array', 'true', 'false')), '照合した画面のファイル', json(iif(j ->> '$.照合した画面のファイルの型' = 'array', 'true', 'false'))) FROM 事;
-- ■ 突き合わせの分類.sql
-- compare-findings.mjs の、直さない記録との照合と、なくなった指摘の理由。止めない。入力「材料」は {今: [{規則, 記録の規則}], 消えた: [{規則, 記録の規則, 規則の並び, 番号, 画面, url, ファイル}], 規則の一覧, 突き合わせたURL, 突き合わせたファイル, 直した番号}。記録の規則は指摘の識別コードが同じ記録の規則の一覧(ないときは null)、ファイルは場所がないときに null。出す物の「今」は照合の並び、「消えた」は {照合, 規則が消えた, 範囲の外, 直した記録にある} の並びで、入力と同じ順。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替えて渡す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('材料');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 指摘 AS SELECT a.key AS 組, e.key AS 順, e.value AS j FROM ファイル f, json_each(f.中身) a, json_each(a.value) e WHERE f.名前 = '材料' AND a.key IN ('今', '消えた');
CREATE TABLE 一覧 AS SELECT a.key AS 名, e.value AS 値 FROM ファイル f, json_each(f.中身) a, json_each(a.value) e WHERE f.名前 = '材料' AND a.key NOT IN ('今', '消えた');
CREATE VIEW 照合(組, 順, 値) AS
  SELECT 組, 順, CASE WHEN j ->> '$."記録の規則"' IS NULL THEN 'なし'
    WHEN EXISTS (SELECT 1 FROM json_each(j, '$."記録の規則"') r WHERE r.value IS j ->> '$."規則"') THEN '直さないと決めた' ELSE '別の決まりの指摘' END FROM 指摘;
-- 範囲の外は、画面の指摘は突き合わせた URL、ほかは突き合わせたファイルにないもの。場所のない指摘は範囲の中
CREATE VIEW 印(順, 規則が消えた, 範囲の外, 直した記録にある) AS
  SELECT 順,
    NOT EXISTS (SELECT 1 FROM json_each(j, '$."規則の並び"') r JOIN 一覧 ON 一覧.名 = '規則の一覧' AND 一覧.値 IS r.value),
    CASE WHEN j ->> '$."画面"' THEN NOT EXISTS (SELECT 1 FROM 一覧 WHERE 名 = '突き合わせたURL' AND 値 IS j ->> '$."url"')
      WHEN j ->> '$."ファイル"' IS NOT NULL THEN NOT EXISTS (SELECT 1 FROM 一覧 WHERE 名 = '突き合わせたファイル' AND 値 IS j ->> '$."ファイル"') ELSE 0 END,
    EXISTS (SELECT 1 FROM 一覧 WHERE 名 = '直した番号' AND 値 IS j ->> '$."番号"')
  FROM 指摘 WHERE 組 = '消えた';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '今', (SELECT json_group_array(値 ORDER BY 順) FROM 照合 WHERE 組 = '今')
  UNION ALL SELECT '消えた', (SELECT json_group_array(json_object('照合', 照合.値, '規則が消えた', 規則が消えた, '範囲の外', 範囲の外, '直した記録にある', 直した記録にある) ORDER BY 印.順) FROM 印 JOIN 照合 ON 照合.組 = '消えた' AND 照合.順 = 印.順);
-- ■ 突き合わせの止め.sql
-- compare-findings.mjs の止まる条件と、理由と次にすることの文。入力「材料」は {種, …}。種ごとの欄は、引数 {一時, 余り(2 つ目からの引数の数)}、直した行の読み取り {道, 誤り}、直した行の形 {道, 外れ}、直した行のつながり {道, 前, 外れ}、前の回の形 {道, code, 行}、記録 {誤り}、指摘の識別コード {誤り}、前の回の番号 {回: [{道, 読めた, 誤り, 最大}]}。前の回の番号は止めず、出す物「数える」に、番号を数える回の位置を返す(読めない一覧は数えない)。問題の 理由 は「理由: 」、直し方 は「ユーザーが次にすること: 」のあとの文で、終了 は終了コード。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替えて渡し、戻す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('材料');
CREATE TABLE 材 AS SELECT 中身 ->> '$.種' AS 種, 中身 ->> '$.道' AS 道, 中身 ->> '$.前' AS 前, 中身 ->> '$.誤り' AS 誤り, 中身 ->> '$.一時' AS 一時, 中身 ->> '$.余り' AS 余り, 中身 ->> '$.code' AS code FROM ファイル WHERE 名前 = '材料';
-- 外れは先の 5 件、前の回の形の行は先の 3 件を並べる
CREATE TABLE 外れ AS SELECT e.key AS 順, e.value AS 文 FROM ファイル f, json_each(f.中身, '$.外れ') e WHERE f.名前 = '材料';
CREATE TABLE 行 AS SELECT e.key AS 順, e.value AS 文 FROM ファイル f, json_each(f.中身, '$.行') e WHERE f.名前 = '材料';
CREATE VIEW 並び(文, 数) AS SELECT (SELECT group_concat(文, ' / ' ORDER BY 順) FROM 外れ WHERE 順 < 5) || iif(count(*) > 5, ' / ほか ' || (count(*) - 5) || ' 件', ''), count(*) FROM 外れ;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 種, '一時フォルダのパスを 1 つだけ渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/compare-findings.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。', 2 FROM 材 WHERE 種 = '引数' AND (一時 = '' OR 余り > 0)
  UNION ALL SELECT 種, 道 || ' が直した行の形に合わない(' || iif(種 = '直した行の形', 並び.文, 'JSON として読めない: ' || substr(誤り, 1, instr(誤り || char(10), char(10)) - 1)) || ')', 'fixing-ui-against-design-md が書いた直した行.json か確かめ、壊れていれば消してから、もう一度実行する。', 1
    FROM 材, 並び WHERE 種 = '直した行の読み取り' OR (種 = '直した行の形' AND 並び.数 > 0)
  UNION ALL SELECT 種, 道 || ' の直した指摘が、前の回の一覧 ' || 前 || ' の指摘とつながらない(' || 並び.文 || ')', '直したあとに一覧を作り直していれば、直した行.json を別のフォルダに移してから、もう一度実行する。', 1
    FROM 材, 並び WHERE 種 = '直した行のつながり' AND 並び.数 > 0
  UNION ALL SELECT 種, '前の回の一覧 ' || 道 || ' が指摘の一覧の形に合わない(' || ifnull((SELECT group_concat(文, ' / ' ORDER BY 順) FROM 行 WHERE 順 < 3), '') || ')。', '前の回の一覧のファイルを確かめ、このスキルの前の版が書いた一覧なら、最初の突き合わせからやり直す。', iif(code = 2, 2, 1)
    FROM 材 WHERE 種 = '前の回の形' AND code <> 0
  UNION ALL SELECT 種, 誤り || '。', '直さないと決めた箇所の一覧.json が前の版の形(配列)なら、消してから、もう一度実行する。', 1 FROM 材 WHERE 種 = '記録'
  UNION ALL SELECT 種, '指摘の識別コードの突き合わせが止まった(' || 誤り || ')。', '前の回の一覧と直さないと決めた箇所の一覧を確かめてから、もう一度実行する。', 1 FROM 材 WHERE 種 = '指紋';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '数える', (SELECT json_group_array(e.key) FROM ファイル f, json_each(f.中身, '$.回') e WHERE f.名前 = '材料' AND e.value ->> '$.読めた') FROM 材 WHERE 種 = '前の回の番号';
-- ■ 節の組の確かめ.sql
-- step 5-2: 画面のファイルと当てる節の組の確かめ。節の名前を頭の語にそろえてから確かめるので、組の形はここで確かめる。入力: 組=画面のファイルと当てる節の組.json、入力=確定した入力.json
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('組'), ('入力');
CREATE TABLE 頭(語 TEXT);
INSERT INTO 頭 VALUES ('Colors'), ('Typography'), ('Layout'), ('Elevation'), ('Shapes'), ('Motion'), ('Components'), ('Accessibility');
CREATE TABLE 件 AS SELECT x.key AS k, x.type AS 型, iif(x.type = 'object', x.value, '{}') AS v FROM ファイル f, json_each(f.中身) x WHERE f.名前 = '組' AND json_type(f.中身) = 'array';
-- 語の中の頭の語が 1 つで、それが最初の語のときだけ、頭の語にそろえる
CREATE TABLE 節 AS SELECT 件.k, s.key AS j, s.type AS 型, s.value AS 元, iif(s.type = 'text', 分ける(刈る(ltrim(lower(s.value), '#')), '[\s&]+'), '[]') AS 語 FROM 件, json_each(件.v, '$.sections') s WHERE json_type(件.v, '$.sections') = 'array';
CREATE TABLE 後 AS SELECT k, j, 型, 元, ifnull((SELECT h.語 FROM 頭 h WHERE lower(h.語) = 節.語 ->> 0 AND (SELECT count(*) FROM 頭 g WHERE lower(g.語) IN (SELECT value FROM json_each(節.語))) = 1), 元) AS 名 FROM 節;
CREATE TABLE 路 AS SELECT k, v ->> 'file' AS file FROM 件 WHERE json_type(v, '$.file') = 'text' AND NOT 空か(v ->> 'file');
CREATE VIEW 形の外れ(k, 順, 場所, 理由) AS
  SELECT -1, 0, '/', '値の型が array でない' FROM ファイル WHERE 名前 = '組' AND json_type(中身) <> 'array'
  UNION ALL SELECT k, 0, '/' || k, '値の型が object でない' FROM 件 WHERE 型 <> 'object'
  UNION ALL SELECT k, 1, '/' || k || '/file', '必須の欄がない' FROM 件 WHERE 型 = 'object' AND json_type(v, '$.file') IS NULL
  UNION ALL SELECT k, 2, '/' || k || '/file', '空でない文字列でない' FROM 件 WHERE json_type(v, '$.file') IS NOT NULL AND (json_type(v, '$.file') <> 'text' OR 空か(v ->> 'file'))
  UNION ALL SELECT k, 3, '/' || k || '/' || e.key, '決まっていない欄がある' FROM 件, json_each(件.v) e WHERE e.key NOT IN ('file', 'sections', 'undecided')
  UNION ALL SELECT k, 4, '/' || k, '欄が file と、sections か undecided の 2 個でない' FROM 件 WHERE 型 = 'object' AND (SELECT count(*) FROM json_each(件.v)) <> 2
  UNION ALL SELECT k, 5, '/' || k || '/sections', '1 件以上の配列でない' FROM 件 WHERE json_type(v, '$.sections') IS NOT NULL AND (json_type(v, '$.sections') <> 'array' OR json_array_length(v, '$.sections') = 0)
  UNION ALL SELECT k, 6, '/' || k || '/sections/' || j, '決まった値(' || (SELECT group_concat(語, '、') FROM 頭) || ')でない' FROM 後 WHERE 型 <> 'text' OR 名 NOT IN (SELECT 語 FROM 頭)
  UNION ALL SELECT DISTINCT k, 7, '/' || k || '/sections', '同じ値が 2 つある' FROM 後 GROUP BY k, 名 HAVING count(*) > 1
  UNION ALL SELECT k, 8, '/' || k || '/undecided', '空でない文字列でない' FROM 件 WHERE json_type(v, '$.undecided') IS NOT NULL AND (json_type(v, '$.undecided') <> 'text' OR 空か(v ->> 'undecided'));
CREATE VIEW 中身の外れ(k, 順, 場所, 理由) AS
  SELECT k, 1, (k + 1) || ' 件目の file「' || file || '」', 'が絶対パスでない' FROM 路 WHERE substr(file, 1, 1) <> '/'
  UNION ALL SELECT k, 1, (k + 1) || ' 件目の file「' || file || '」', 'のファイルがない' FROM 路 WHERE substr(file, 1, 1) = '/' AND NOT ファイルか(file)
  UNION ALL SELECT k, 2, (k + 1) || ' 件目の file「' || file || '」', 'が、' || ((SELECT min(k) FROM 路 p WHERE 解く(p.file) = 解く(路.file)) + 1) || ' 件目と重なる' FROM 路 WHERE EXISTS (SELECT 1 FROM 路 p WHERE p.k < 路.k AND 解く(p.file) = 解く(路.file));
CREATE VIEW 外れ AS SELECT * FROM 形の外れ UNION ALL SELECT * FROM 中身の外れ WHERE NOT EXISTS (SELECT 1 FROM 形の外れ);
CREATE VIEW 決まらない AS SELECT k, v ->> 'file' AS file, v ->> 'undecided' AS 理由 FROM 件 WHERE json_type(v, '$.undecided') IS NOT NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT k AS a, 順 AS b, 場所, 理由, 'step 5-2 で、画面のファイルと当てる節の組.json を [{"file": "<画面のファイルの絶対パス>", "sections": ["<節の頭の語>", …]}] の形で書き直してから、もう一度実行する' AS 直し方, 1 AS 終了 FROM 外れ
  UNION ALL SELECT k, 0, '画面のファイル ' || file, 'に当てる DESIGN.md の節が決まらない(' || 理由 || ')。', '調べる範囲を、当てる節が決まる画面のファイルに絞って、もう一度依頼する。', 5 FROM 決まらない WHERE NOT EXISTS (SELECT 1 FROM 外れ)
  UNION ALL SELECT 0, 0, '範囲の中に、', '画面のファイルがありません。範囲: ' || (SELECT 中身 ->> '調べる範囲' FROM ファイル WHERE 名前 = '入力'), '画面のファイルがある範囲を書いて、もう一度依頼する。', 5
    FROM ファイル WHERE 名前 = '組' AND json_type(中身) = 'array' AND json_array_length(中身) = 0
) ORDER BY a, b;
-- 外れも決まらないファイルもないときだけ、そろえた組を書き直す
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '画面のファイルの数', (SELECT count(*) FROM 件) WHERE NOT EXISTS (SELECT 1 FROM 問題)
  UNION ALL SELECT '組', (SELECT json_group_array(json(iif(json_type(v, '$.sections') = 'array', json_set(v, '$.sections', json((SELECT json_group_array(名) FROM (SELECT 名 FROM 後 WHERE 後.k = 件.k ORDER BY j)))), v))) FROM (SELECT * FROM 件 ORDER BY k) AS 件)
    WHERE NOT EXISTS (SELECT 1 FROM 問題) AND EXISTS (SELECT 1 FROM 後 WHERE 名 <> 元);
-- ■ 結果のフォルダを作る.sql
-- 書く先のフォルダと、結果のフォルダの .gitignore を作る。前の版がツールのフォルダに置いた npm のキャッシュは消す。使い方: SKILL.md の step
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '書く先') AS 書く先, (SELECT 値 FROM 値 WHERE 名前 = '結果') AS 結果, (SELECT 値 FROM 値 WHERE 名前 = 'スキル') AS スキル;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '書く先のフォルダと結果のフォルダを 1 つずつ渡していない。', 'SKILL.md の step の形で、もう一度実行する。', 2 FROM v WHERE ifnull(書く先, '') = '' OR ifnull(結果, '') = '' OR ifnull(スキル, '') = '' OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE VIEW 出す物(名前, 中身) AS
  SELECT 'ツールのフォルダを消す', json_array(rtrim(スキル, '/') || '/.tools/.npm-cache') FROM v
  UNION ALL SELECT 'フォルダ', json_array(書く先) FROM v
  UNION ALL SELECT '書く', CASE WHEN 在るか(rtrim(結果, '/') || '/.gitignore') THEN '[]' ELSE json_array(json_object('先', rtrim(結果, '/') || '/.gitignore', '中身', '*' || char(10))) END FROM v
  UNION ALL SELECT '書けない', json_object('理由', '書く先のフォルダ ' || 書く先 || ' か、.gitignore を作れない({先})。', '次', 'フォルダの権限を確かめてから、もう一度依頼する。', '終了', 1) FROM v
  UNION ALL SELECT '表示', json_array('作った: ' || 書く先) FROM v;
-- ■ 表示の決まり.sql
-- 指摘の表示の名前を決める 1 つの CASE。まとめ.sql/表示の決め方.sql と まとめ.sql/調べ終わりの文.sql が「-- 先に:」で流し、表「表示の事実」に指摘の事実を入れて、ビュー「表示の名前」を読む
-- 照合 は直さない記録との照合、回 は前の回との比較(ないときは空の字)。ほかは、その値が true なら 1
CREATE TABLE 表示の事実(i INTEGER, 照合 TEXT, 回 TEXT, 書換 INTEGER, 外 INTEGER, 消 INTEGER, 直 INTEGER);
CREATE VIEW 表示の名前(i, 表示) AS SELECT i, CASE
    WHEN 照合 = '別の決まりの指摘' THEN '直さないと決めた箇所への、別の決まりの指摘'
    WHEN 照合 = '直さないと決めた' THEN '直さないと決めた'
    WHEN 回 = '新しく出た' THEN iif(書換, '新しく出た(直しで書き換えた行)', '新しく出た(書き換えていない行)')
    WHEN 回 IN ('変わらない', '変わった') THEN '残っている'
    WHEN 外 THEN '範囲の外'
    WHEN 消 THEN '規則が消えた'
    WHEN 直 THEN '直った'
    ELSE '残っている' END
  FROM 表示の事実;
-- ■ 表示の決め方.sql
-- 指摘 1 件の表示の名前と添える文と、画面の選択に出せる(直すか直さないかを選べる)表示の名前を決める。list-sarif.mjs の displayOf と SELECTABLE_LABELS が judgeSync で動かす
-- 入力: 指摘 {照合: 直さない記録との照合, 回: 前の回との比較(どちらも字でないときは空の字), 書換: 直しで書き換えた行, 外: 範囲の外, 消: 規則が消えた, 直: 直した記録にある(どれも true かどうか)}。選べる表示の名前だけが要るときは {}
-- 先に: まとめ.sql/表示の決まり.sql
CREATE TABLE 要る入力 AS SELECT '指摘' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事実 AS SELECT ifnull(中身 ->> '$."照合"', '') AS 照合, ifnull(中身 ->> '$."回"', '') AS 回, 中身 ->> '$."書換"' AS 書換,
  中身 ->> '$."外"' AS 外, 中身 ->> '$."消"' AS 消, 中身 ->> '$."直"' AS 直 FROM ファイル WHERE 名前 = '指摘';
INSERT INTO 表示の事実 SELECT 0, 照合, 回, 書換, 外, 消, 直 FROM 事実;
CREATE VIEW 添える文(note) AS SELECT
  CASE
    WHEN 照合 IN ('別の決まりの指摘', '直さないと決めた') THEN ''
    WHEN 回 = '変わった' THEN '規則か重さが変わった'
    WHEN 回 IN ('新しく出た', '変わらない') OR 外 OR 消 OR 直 THEN ''
    ELSE '直していないが、今回の突き合わせでは見つからなかった' END
  FROM 事実;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_object('label', 表示, 'note', note) FROM 表示の名前, 添える文
  UNION ALL SELECT '選べる', json_array('残っている', '新しく出た(直しで書き換えた行)', '新しく出た(書き換えていない行)');
-- ■ 読む物の確かめ.sql
-- ほかの決まりが「-- 先に:」で読む部品。書き出す.mjs の --確かめ で渡した JSON を、読めるか、形に合うかで確かめる
-- 使う決まりは、表「読む物」(順, 名, 書く元, 形, 形の終了, 任意)を作り、ビュー「読めない物」の行を「問題」に入れる。任意が 1 の物は、ファイルがないときに飛ばす
CREATE VIEW 読めない物(順, 場所, 理由, 直し方, 終了) AS
  SELECT 順, 路, CASE WHEN 誤り IS NOT NULL THEN 路 || ' を読めない(' || 誤り || ')。' ELSE 路 || ' が形のファイル ' || 形 || '.schema.json に合わない(' || 点 || ')。' END,
    書く元 || ' で ' || 名前(路) || ' を書き直してから、もう一度実行する。', CASE WHEN 誤り IS NOT NULL THEN 2 ELSE 形の終了 END
  FROM (SELECT 順, 書く元, 形, 形の終了, 任意, (SELECT 値 FROM 値 WHERE 名前 = 名 || 'のパス') AS 路, (SELECT 値 FROM 値 WHERE 名前 = 名 || 'の誤り') AS 誤り,
    (SELECT group_concat(CASE WHEN e.key < 5 THEN replace(e.value, '中身 の ', '') ELSE 'ほか ' || (json_array_length(f.中身) - 5) || ' 件' END, ' / ' ORDER BY e.key) FROM ファイル f, json_each(f.中身) e WHERE f.名前 = 名 || 'の外れ' AND e.key < 6) AS 点 FROM 読む物)
  WHERE (誤り IS NOT NULL AND NOT (任意 AND NOT 在るか(路))) OR (誤り IS NULL AND 点 IS NOT NULL);
-- ■ 調べ終わりの文.sql
-- step 8-6: 調べ終わりの文(指摘が 1 件以上、0 件、調べ直し)を作って出す。表示の行の決まりは assets/手順の進め方/調べ終わりの文の表示.md
-- 呼び方: node ../共通/scripts/shared/書き出す.mjs ../references/まとめ.sql/調べ終わりの文.sql 一時:=<一時フォルダのパス>
-- 先に: まとめ.sql/表示の決まり.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 一 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '一時') AS 一時;
CREATE TABLE 入 AS SELECT 読み解く(全文(一時 || '/確定した入力.json')) AS v FROM 一;
CREATE TABLE 回 AS SELECT ifnull(v ->> '$."調べ直しか"' = '調べ直し', 0) AS 再, v ->> CASE WHEN v ->> '$."調べ直しか"' = '調べ直し' THEN '$."書く先のフォルダ"' ELSE '$."結果のフォルダ"' END AS 所 FROM 入;
CREATE TABLE 路 AS SELECT 再, 所,
  CASE WHEN substr(所, 1, 1) = '/' THEN 基準内(所 || '/' || CASE WHEN 再 THEN '調べ直しの結果.json' ELSE '指摘の一覧.json' END) ELSE 所 || '/' || CASE WHEN 再 THEN '調べ直しの結果.json' ELSE '指摘の一覧.json' END END AS 一覧,
  CASE WHEN substr(所, 1, 1) = '/' THEN 基準内(所 || '/' || CASE WHEN 再 THEN '調べ直しの結果.html' ELSE '指摘の一覧.html' END) ELSE 所 || '/' || CASE WHEN 再 THEN '調べ直しの結果.html' ELSE '指摘の一覧.html' END END AS html
  FROM 回;
CREATE TABLE 一覧 AS SELECT 読み解く(全文(一覧)) AS v FROM 路;
CREATE TABLE 権限 AS SELECT 一時 || '/画面の権限.json' AS 路, 在るか(一時 || '/画面の権限.json') AS 有, 読み解く(全文(一時 || '/画面の権限.json')) AS v FROM 一;

-- 表示の名前は、まとめ.sql/表示の決め方.sql と同じ まとめ.sql/表示の決まり.sql が決める
INSERT INTO 表示の事実 SELECT j.key, ifnull(j.value ->> '$.properties."直さない記録との照合"', ''), ifnull(j.value ->> '$.properties."前の回との比較"', ''),
    ifnull(json_type(j.value, '$.properties."直しで書き換えた行"') = 'true', 0), ifnull(json_type(j.value, '$.properties."範囲の外"') = 'true', 0),
    ifnull(json_type(j.value, '$.properties."規則が消えた"') = 'true', 0), ifnull(json_type(j.value, '$.properties."直した記録にある"') = 'true', 0)
  FROM 一覧, json_each(一覧.v, '$.runs[0].results') j;
CREATE TABLE 指 AS
  WITH r AS (SELECT j.key AS i, j.value AS r, j.value -> '$.properties' AS p FROM 一覧, json_each(一覧.v, '$.runs[0].results') j)
  SELECT i, p ->> '$.number' AS 番号, p ->> '$."重さ"' AS 重さ, r ->> '$.message.text' AS 問題文,
    ifnull(r ->> '$.locations[0].physicalLocation.artifactLocation.uri', '') AS ファイル,
    CASE WHEN json_type(r, '$.locations[0].physicalLocation.region.startLine') = 'integer' THEN r ->> '$.locations[0].physicalLocation.region.startLine' ELSE 0 END AS 行,
    ifnull(p ->> '$."画面".url', '') AS url,
    (SELECT 表示 FROM 表示の名前 n WHERE n.i = r.i) AS 表示,
    ifnull(json_type(p, '$.decision_needed') = 'true', 0) AS 決,
    CASE WHEN json_type(p, '$.fix_after') = 'array' THEN p -> '$.fix_after' ELSE json_array(p ->> '$.fix_after') END AS 案,
    p ->> '$."勧める案"' AS 勧, 刈る(ifnull(p ->> '$."勧める理由"', '')) AS 理由
  FROM r;
CREATE TABLE 場 AS SELECT i, CASE WHEN ファイル <> '' THEN ファイル || ':' || 行 ELSE url END AS 場所 FROM 指;
CREATE TABLE 選べる AS SELECT * FROM 指 WHERE 表示 IN ('残っている', '新しく出た(直しで書き換えた行)', '新しく出た(書き換えていない行)');

-- 案の文: 改行と前後の空白を 1 つの空白にし、値の中のバッククォートの並びより 1 つ長い並びで囲む
CREATE TABLE 案文 AS SELECT i, k, ifnull((SELECT max(length(value)) FROM json_each(全部の語('(`+)', s))), 0) AS n, s FROM
  (SELECT 指.i AS i, o.key AS k, 刈る((SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(o.value, '\s*\r?\n\s*')))) AS s FROM 指, json_each(指.案) o);
CREATE TABLE 案行 AS SELECT i, group_concat('案 ' || (k + 1) || ': ' || CASE WHEN n = 0 THEN '`' || s || '`' ELSE replace(hex(zeroblob(n + 1)), '00', '`') || ' ' || s || ' ' || replace(hex(zeroblob(n + 1)), '00', '`') END || '。', '' ORDER BY k) AS 文 FROM 案文 GROUP BY i;

CREATE TABLE 性 AS SELECT v ->> '$.runs[0].properties' AS p, ifnull(json_array_length(v, '$.runs[0].properties."直し方の案を出せなかった箇所"'), 0) AS 出せない,
  ifnull(json_array_length(v, '$.runs[0].properties."DESIGN.md の形に合わない点"'), 0) AS 形, ifnull(json_array_length(v, '$.runs[0].properties."画面で確かめていない規則"'), 0) AS 未 FROM 一覧;
CREATE TABLE 不明行 AS SELECT '利用者を決められず、ログインできる利用者を順に開いた画面: ' || group_concat(ifnull(s.value ->> '$."画面のパス"', ''), '、' ORDER BY s.key) AS 文 FROM 権限, json_each(権限.v, '$."決まらない画面"') s WHERE 権限.有 HAVING count(*) > 0;

CREATE TABLE 行(順 INTEGER, 小 INTEGER, 文 TEXT);
-- 調べ直し
INSERT INTO 行 SELECT 1, 0, '調べ直しました。結果の HTML: ' || html FROM 路 WHERE 再;
INSERT INTO 行 SELECT 2, 0, '直った: ' || ifnull((SELECT group_concat(番号, '、' ORDER BY i) FROM 指 WHERE 表示 = '直った'), 'なし') FROM 路 WHERE 再;
INSERT INTO 行 SELECT 3, 0, '直ったに入れなかった: 範囲の外 ' || ifnull((SELECT group_concat(番号, '、' ORDER BY i) FROM 指 WHERE 表示 = '範囲の外'), 'なし')
  || '、直さないと決めた ' || ifnull((SELECT group_concat(番号, '、' ORDER BY i) FROM 指 WHERE 表示 = '直さないと決めた'), 'なし')
  || '、規則が消えた ' || ifnull((SELECT group_concat(番号, '、' ORDER BY i) FROM 指 WHERE 表示 = '規則が消えた'), 'なし') FROM 路 WHERE 再;
INSERT INTO 行 SELECT 4, 0, '直さないと決めた箇所への、別の決まりの指摘: ' || ifnull((SELECT group_concat(番号, '、' ORDER BY i) FROM 指 WHERE 表示 = '直さないと決めた箇所への、別の決まりの指摘'), 'なし') FROM 路 WHERE 再;
INSERT INTO 行 SELECT g.順, 指.i, g.名 || ': ' || 指.番号 || '. ' || 場.場所 || ' ' || 指.問題文
  FROM 路, (SELECT 5 AS 順, '新しく出た(直しで書き換えた行)' AS 名 UNION ALL SELECT 6, '新しく出た(書き換えていない行)') g JOIN 指 ON 指.表示 = g.名 JOIN 場 ON 場.i = 指.i WHERE 路.再;
INSERT INTO 行 SELECT g.順, 0, g.名 || ': なし' FROM 路, (SELECT 5 AS 順, '新しく出た(直しで書き換えた行)' AS 名 UNION ALL SELECT 6, '新しく出た(書き換えていない行)') g WHERE 路.再 AND NOT EXISTS (SELECT 1 FROM 指 WHERE 表示 = g.名);
INSERT INTO 行 SELECT 7, 0, '残り: ' || (SELECT count(*) FROM 選べる) || ' 件' FROM 路 WHERE 再;
INSERT INTO 行 SELECT 8, 0, 文 FROM 不明行, 路 WHERE 再;
INSERT INTO 行 SELECT 9, 0, '続けて直すときは、調べ直しの結果の HTML の「直す指摘を選ぶ」で直す指摘にチェックを入れ、「チャットに貼る文をコピー」でできた文をチャットに貼るか、番号を書いてください。' FROM 路 WHERE 再;
-- 最初の突き合わせで 0 件
CREATE TABLE 回の形 AS SELECT CASE WHEN 再 THEN '再' WHEN EXISTS (SELECT 1 FROM 選べる) THEN '有' ELSE '無' END AS 形 FROM 路;
INSERT INTO 行 SELECT 1, 0, '調べ終わりました。範囲の中に、DESIGN.md の規則に合わない箇所はありませんでした。一覧のファイル: ' || html FROM 路, 回の形 WHERE 回の形.形 = '無';
INSERT INTO 行 SELECT 2, 0, '直し方の案を出せなかった箇所: ' || 出せない || ' 件' FROM 性, 回の形 WHERE 回の形.形 = '無';
INSERT INTO 行 SELECT 3, 0, 'DESIGN.md の形に合わない点: ' || 性.形 || ' 件' FROM 性, 回の形 WHERE 回の形.形 = '無';
INSERT INTO 行 SELECT 4, 0, 文 FROM 不明行, 回の形 WHERE 回の形.形 = '無';
-- 最初の突き合わせで 1 件以上
INSERT INTO 行 SELECT 1, 0, '調べ終わりました。指摘は ' || (SELECT count(*) FROM 選べる) || ' 件です。一覧のファイル: ' || html FROM 路, 回の形 WHERE 回の形.形 = '有';
INSERT INTO 行 SELECT w.順, -1, w.名 || '(' || (SELECT count(*) FROM 選べる WHERE 重さ = w.名) || ' 件)' FROM (SELECT 2 AS 順, '直す' AS 名 UNION ALL SELECT 3, 'できれば直す') w, 回の形 WHERE 回の形.形 = '有';
INSERT INTO 行 SELECT w.順, s.i, s.番号 || '. ' || 場.場所 || ' ' || s.問題文 FROM (SELECT 2 AS 順, '直す' AS 名 UNION ALL SELECT 3, 'できれば直す') w JOIN 選べる s ON s.重さ = w.名 JOIN 場 ON 場.i = s.i, 回の形 WHERE 回の形.形 = '有';
INSERT INTO 行 SELECT 4, -1, '決めてもらうこと' FROM 回の形 WHERE 回の形.形 = '有';
INSERT INTO 行 SELECT 4, s.i, s.番号 || '. ' || ifnull(a.文, '') || 'おすすめ: 案 ' || ifnull(s.勧, 'なし') || '(' || s.理由 || ')' FROM 回の形, 選べる s LEFT JOIN 案行 a ON a.i = s.i WHERE 回の形.形 = '有' AND s.決;
INSERT INTO 行 SELECT 5, 0, '画面で確かめていない規則: ' || 未 || ' 件' FROM 性, 回の形 WHERE 回の形.形 = '有';
INSERT INTO 行 SELECT 6, 0, '直し方の案を出せなかった箇所: ' || 出せない || ' 件' FROM 性, 回の形 WHERE 回の形.形 = '有';
INSERT INTO 行 SELECT 7, 0, 'DESIGN.md の形に合わない点: ' || 性.形 || ' 件' FROM 性, 回の形 WHERE 回の形.形 = '有';
INSERT INTO 行 SELECT 8, 0, 文 FROM 不明行, 回の形 WHERE 回の形.形 = '有';
INSERT INTO 行 SELECT 9, 0, '直すときは、指摘の一覧の HTML の「直す指摘を選ぶ」で直す指摘にチェックを入れ、「チャットに貼る文をコピー」でできた文をチャットに貼るか、「全部直して」「1、3 を直して。9 は案 2」「4 は直さない(理由)」のように書いてください。' FROM 回の形 WHERE 形 = '有';

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '一時フォルダのパスを 1 つだけ渡していない。' AS 理由, 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/references/まとめ.sql/調べ終わりの文.sql" 一時:="<一時フォルダのパス>" の形で、もう一度実行する。' AS 直し方, 2 AS 終了
    FROM 一 WHERE ifnull(一時, '') = '' OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, 一時, 一時 || '/確定した入力.json を読めない。', 'step 2-4 で確定した入力を書いた一時フォルダのパスを渡して、もう一度実行する。', 2 FROM 一, 入 WHERE 入.v IS NULL
  UNION ALL SELECT 2, 一時, '確定した入力.json の中身が JSON のオブジェクトでない。', '一覧の JSON と確定した入力.json の中身を確かめてから、もう一度実行する。', 2 FROM 一, 入 WHERE json_type(入.v) <> 'object'
  UNION ALL SELECT 3, 一覧, 一覧 || ' を読めない。', 'step 8-1 から 8-5 で一覧のファイルを書いたかを確かめてから、もう一度依頼する。', 1 FROM 路, 一覧 WHERE 一覧.v IS NULL
  UNION ALL SELECT 4, 所, 所 || ' の一覧の JSON が SARIF の形(runs[0].results と runs[0].properties)でない。', 'step 8-1 で一覧の JSON を書いたかを確かめてから、もう一度依頼する。', 1
    FROM 路, 一覧 WHERE 一覧.v IS NOT NULL AND (ifnull(json_type(一覧.v, '$.runs[0].results'), '') <> 'array' OR ifnull(json_type(一覧.v, '$.runs[0].properties'), '') <> 'object')
  UNION ALL SELECT 5, 路, 路 || ' を読めない。', 'step 8-1 から 8-5 で一覧のファイルを書いたかを確かめてから、もう一度依頼する。', 1 FROM 権限 WHERE 有 AND v IS NULL
) ORDER BY 順;

CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array((SELECT group_concat(文, char(10) ORDER BY 順, 小) FROM 行));
-- ■ 返り値の確かめ.sql
-- step 6-4、6-6: レビュアーの返り値の JSON を、形のファイル、欄どうしの関係、挙げた行への答え、ファイルの中身、CSS の変数の一覧と比べる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs ../references/まとめ.sql/返り値の確かめ.sql --確かめ 変数=<形>:<決まり> --確かめ 束=<形>:<決まり> [根:=<プロジェクトのフォルダ>] [変数=<CSSの変数.json>] [束=<照合の束の一覧.json>] と、次のどれか 1 つ
--   場所:=<返り値のフォルダ>(直下の .json の全部) / 返り値:=<パスの配列の JSON> / 値=<手順の進め方の値.json>(「形の崩れたレビュアー」のファイル。起動し直したあとの確かめ)
-- 外れは、標準エラーの「<パス>: <外れ>。直し方: <直し方>」の行。終了コード: 0 は合う。1 は形の崩れたファイルがある(起動し直し のときは、中止の 2 行も出す)。2 は呼び出しの誤りか、CSS の変数の一覧か束の一覧を読めない。5 は、定義のない CSS の変数を書く案だけがある
-- 先に: まとめ.sql/読む物の確かめ.sql
-- 先に: まとめ.sql/指摘の関係.sql
DROP VIEW 問題;
CREATE TABLE 読む物 AS SELECT 1 AS 順, '変数' AS 名, 'step 5-4' AS 書く元, 'CSSの変数' AS 形, 2 AS 形の終了, 0 AS 任意 UNION ALL SELECT 2, '束', 'step 5-5', '照合の束の一覧', 2, 0;
CREATE TABLE 値の列 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '根') AS 根, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS 棚, EXISTS (SELECT 1 FROM 値 WHERE 名前 = '起動し直し') OR EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '値') AS 二度目;
CREATE TABLE 返 AS SELECT row_number() OVER (ORDER BY 種, 順) AS 組, 道, 読み解く(全文(道)) AS j FROM (
  SELECT 1 AS 種, e.key AS 順, e.value AS 道 FROM 値 v, json_each(v.値) e WHERE v.名前 = '返り値'
  UNION ALL SELECT 2, row_number() OVER (ORDER BY e.value), 道(v.値, e.value) FROM 値 v, json_each(一覧(v.値, 0)) e WHERE v.名前 = '場所' AND e.value GLOB '*.json'
  UNION ALL SELECT 3, e.key, e.value ->> '$."ファイル"' FROM ファイル f, json_each(f.中身, '$."形の崩れたレビュアー"') e WHERE f.名前 = '値');
CREATE TABLE 形見 AS SELECT 組, 形の外れ(棚 || '/references/レビュアーの返り値.schema.json', 道) AS 果 FROM 返, 値の列 WHERE j IS NOT NULL AND json_type(j) <> 'array';
-- 選べる形(anyOf)の外れは、選べる形の数だけ行が並ぶので、同じ場所の型の行と、ほかの行が残るときの anyOf の行を除く
CREATE TABLE 形行 AS SELECT 組, e.key AS 順, e.value AS 字, substr(e.value, 1, instr(e.value, ': ') - 1) AS 場, instr(e.value, ': must match a schema in anyOf') > 0 AS 選 FROM 形見, json_each(果, '$.lines') e WHERE 果 ->> '$.code' <> 0;
DELETE FROM 形行 WHERE NOT 選 AND instr(字, ': 値の型が ') = length(場) + 1 AND EXISTS (SELECT 1 FROM 形行 b WHERE b.組 = 形行.組 AND b.選 AND b.場 = 形行.場);
DELETE FROM 形行 WHERE 選 AND EXISTS (SELECT 1 FROM 形行 b WHERE b.組 = 形行.組 AND NOT b.選 AND (b.場 = 形行.場 OR substr(b.場, 1, length(形行.場) + 1) = 形行.場 || '/'));
CREATE TABLE 合 AS SELECT 組, 道, j, 分ける(名前(道), '^(\d+)-\d+\.json$') ->> '$[1]' AS 束番 FROM 返 WHERE 組 IN (SELECT 組 FROM 形見 WHERE 果 ->> '$.code' = 0);
CREATE TABLE 判 AS SELECT 組, e.key + 1 AS 番, e.value AS j, json_array(e.value ->> '$.rule_id', e.value ->> '$.file', CAST(e.value ->> '$.line' AS INTEGER)) AS 鍵 FROM 合, json_each(j, '$."判定"') e;
INSERT INTO 指摘 SELECT 組, row_number() OVER (PARTITION BY 組 ORDER BY 種, 番), j, 1 FROM (
  SELECT 組, 1 AS 種, 番, j -> '$.finding' AS j FROM 判 WHERE j ->> '$.verdict' = '当たる' AND json_type(j, '$.finding') = 'object'
  UNION ALL SELECT 組, 2, e.key, e.value FROM 合, json_each(j, '$."指摘"') e);
-- 束の番号は、返り値の中身になく、ファイルの名前「<束の番号>-<レビュアーの番号>.json」が持つ
CREATE TABLE 挙 AS SELECT 組, h.key AS 順, h.value ->> '$.rule_id' AS 規則, h.value ->> '$.file' AS file, h.value ->> '$.line' AS line, json_array(h.value ->> '$.rule_id', h.value ->> '$.file', CAST(h.value ->> '$.line' AS INTEGER)) AS 鍵
  FROM 合, ファイル f, json_each(f.中身) b, json_each(b.value, '$.hits') h WHERE f.名前 = '束' AND 束番 IS NOT NULL AND b.value ->> '$.number' = CAST(束番 AS INTEGER);
CREATE TABLE 束あり AS SELECT 組, (SELECT count(DISTINCT 鍵) FROM 挙 a WHERE a.組 = 合.組) AS 数 FROM 合 WHERE EXISTS (SELECT 1 FROM ファイル f, json_each(f.中身) b WHERE f.名前 = '束' AND 束番 IS NOT NULL AND b.value ->> '$.number' = CAST(束番 AS INTEGER));
CREATE TABLE 欠 AS SELECT 組, row_number() OVER (PARTITION BY 組 ORDER BY min(順)) AS 番, 規則 || ' ' || file || ':' || line AS 字 FROM 挙 WHERE NOT EXISTS (SELECT 1 FROM 判 WHERE 判.組 = 挙.組 AND 判.鍵 = 挙.鍵) GROUP BY 組, 鍵;
CREATE TABLE 所 AS SELECT 組, 番, j, kind, file, line, quote, つなぐ((SELECT 根 FROM 値の列), file) AS 全道 FROM 関係 WHERE 組 > 0;
-- 引用がファイルにあるかを、空白の連なりを 1 つの空白にそろえて比べる
CREATE TABLE 引き AS SELECT 組, 番, file, line, 行の数(全道) AS 行数, 分ける(行の範囲(全道, line, line - 1 + json_array_length(分ける(quote, '\r?\n'))), '[ \t\r\n]+') AS 前後, 分ける(quote, '[ \t\r\n]+') AS 引 FROM 所
  WHERE (SELECT 根 FROM 値の列) IS NOT NULL AND kind <> 'insert' AND file <> '' AND 刈る(quote) <> '' AND line >= 1 AND ifnull(j ->> '$.file_guessed', 0) <> 1 AND ファイルか(全道);
CREATE TABLE 変 AS SELECT 組, 番, g.key AS 群, c.key AS 位, c.value ->> '$.file' AS file, つなぐ((SELECT 根 FROM 値の列), c.value ->> '$.file') AS 全道, replace(c.value ->> '$.before', char(13) || char(10), char(10)) AS 前, ifnull(c.value ->> '$.occurrence', 1) AS 目 FROM 所, json_each(j, '$.other_changes') g, json_each(g.value) c;
CREATE TABLE 使う変数 AS SELECT 組, 番, o.key + 1 AS 案, group_concat(DISTINCT u.value) AS 名 FROM 関係, json_each(案) o, json_each(全部の語('var\(\s*(--[A-Za-z0-9_-]+)', o.value)) u
  WHERE 組 > 0 AND EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '変数') AND u.value NOT IN (SELECT v.key FROM ファイル f, json_each(f.中身, '$.vars') v WHERE f.名前 = '変数') AND u.value NOT IN (SELECT value FROM json_each(全部の語('(?<![\w-])(--[A-Za-z0-9_-]+)\s*:', o.value))) GROUP BY 組, 番, o.key;
-- 種 1 は形の崩れ、種 2 は定義のない変数。返り値 1 本に、先に見つかる 1 つだけを出す
CREATE TABLE 外れ AS SELECT 組, 種, 文 FROM (SELECT *, row_number() OVER (PARTITION BY 組 ORDER BY 段, 番, 順, 細) AS n FROM (
  SELECT 組, 1 AS 種, 0 AS 段, 0 AS 番, 0 AS 順, 0 AS 細, iif(在るか(道), 'JSON として読めない', 'ファイルがない') AS 文 FROM 返 WHERE j IS NULL
  UNION ALL SELECT 組, 1, 1, 0, 0, 0, group_concat(iif(目 < 6, 字, 'ほか ' || (全 - 5) || ' 件'), ' / ' ORDER BY 目) FROM (SELECT 組, 字, row_number() OVER (PARTITION BY 組 ORDER BY 順) AS 目, count(*) OVER (PARTITION BY 組) AS 全 FROM 形行) WHERE 目 < 7 GROUP BY 組
  UNION ALL SELECT 組, 1, 2, 0, 0, 0, '返り値が指摘だけの配列で、配列「判定」と配列「指摘」を持つオブジェクトでない' FROM 返 WHERE json_type(j) = 'array'
  UNION ALL SELECT 組, 1, 3, 番, 0, 0, '判定 ' || 番 || ' 件目の ' || iif(j ->> '$.verdict' = '当たる', 'verdict が「当たる」なのに finding(今の指摘の欄)がない', 'verdict が「当たる」でないのに finding がある(指摘の欄を返すのは「当たる」のときだけ)') FROM 判 WHERE (j ->> '$.verdict' = '当たる') <> (json_type(j, '$.finding') IS NOT NULL)
  UNION ALL SELECT 組, 1, 4, 0, 0, 0, '挙げた行 ' || 数 || ' 件のうち ' || (SELECT count(*) FROM 欠 WHERE 欠.組 = 束あり.組) || ' 件に答えがない(' || (SELECT group_concat(字, '、' ORDER BY 番) FROM 欠 WHERE 欠.組 = 束あり.組 AND 番 <= 3) || iif((SELECT count(*) FROM 欠 WHERE 欠.組 = 束あり.組) > 3, ' ほか', '') || ')。挙げた行の 1 件ずつに「当たる」「当たらない」「決まらない」の判定を返す' FROM 束あり WHERE 組 IN (SELECT 組 FROM 欠)
  UNION ALL SELECT 組, 1, 5, 番, 0, 0, '挙げた行にない ' || (鍵 ->> '$[0]') || ' ' || (鍵 ->> '$[1]') || ':' || (鍵 ->> '$[2]') || ' に答えている。挙げた行の規則の番号、ファイル、行をそのまま写す' FROM 判 WHERE 組 IN (SELECT 組 FROM 束あり) AND NOT EXISTS (SELECT 1 FROM 挙 WHERE 挙.組 = 判.組 AND 挙.鍵 = 判.鍵)
  UNION ALL SELECT 組, 1, 6, 番, 順, 0, 番 || ' 件目の ' || 理由 FROM 関係の外れ WHERE 組 > 0
  UNION ALL SELECT 組, 1, 6, 番, 20, 0, 番 || ' 件目の after_look(直したあとの見た目)がない' FROM 所 WHERE json_type(j, '$.after_look') IS NULL
  UNION ALL SELECT 組, 1, 6, 番, 21, 0, 番 || ' 件目の kind が insert の指摘の file ' || file || ' がない' FROM 所 WHERE kind = 'insert' AND NOT ファイルか(全道)
  UNION ALL SELECT 組, 1, 6, 番, 22, 0, 番 || ' 件目の insert_after の行が ' || file || ' に ' || 回 || ' 回ある(1 回であること)' FROM (SELECT *, (SELECT count(*) FROM json_each(分ける(全文(全道), '\r?\n')) l WHERE l.value = j ->> '$.insert_after') AS 回 FROM 所 WHERE kind = 'insert' AND ファイルか(全道) AND j ->> '$.insert_after' <> '') WHERE 回 <> 1
  UNION ALL SELECT 組, 1, 6, 番, 23, 群 * 10000 + 位, 番 || ' 件目の other_changes の変更の file ' || file || ' がない' FROM 変 WHERE NOT ファイルか(全道)
  UNION ALL SELECT 組, 1, 6, 番, 23, 群 * 10000 + 位, 番 || ' 件目の other_changes の変更の before が ' || file || ' に ' || 目 || ' 回目まである必要があるのに ' || 回 || ' 回しかない。before をファイルの文字の並びのとおりに直す'
    FROM (SELECT 変.*, (length(字) - length(replace(字, 前, ''))) / length(前) AS 回 FROM (SELECT *, replace(全文(全道), char(13) || char(10), char(10)) AS 字 FROM 変 WHERE ファイルか(全道)) 変) WHERE 回 < 目
  UNION ALL SELECT 組, 1, 6, 番, 24, 0, 番 || ' 件目の ' || iif(line > 行数, 'line ' || line || ' が ' || file || ' の行の数 ' || 行数 || ' を超える。引用の行の番号を直す', 'quote が ' || file || ' の ' || line || ' 行目からの行にない。line を quote がある行の番号に直す') FROM 引き
    WHERE line > 行数 OR instr((SELECT 刈る(group_concat(value, ' ' ORDER BY key)) FROM json_each(前後)), (SELECT 刈る(group_concat(value, ' ' ORDER BY key)) FROM json_each(引))) = 0
  UNION ALL SELECT 組, 2, 7, 番, 案, 0, 番 || ' 件目の fix_after の案 ' || 案 || ' が、定義のない CSS の変数 ' || replace(名, ',', '、') || ' を書く' FROM 使う変数
)) WHERE n = 1;
CREATE TABLE 行 AS SELECT 組, 種, 道 || ': ' || 文 || CASE WHEN 種 = 2 THEN '。直し方: 案の CSS の変数を、CSS の変数の一覧にある名前に直す' WHEN 組 IN (SELECT 組 FROM 形見 WHERE 果 ->> '$.code' <> 0) THEN '' WHEN json_type(j) = 'array' THEN '。直し方: 返り値のファイルを {"判定": [<判定の配列>], "指摘": [<指摘の配列>]} の形で書き直す(挙げた行がないときは、判定を空の配列にする)' ELSE '。直し方: 返り値のファイルのその件の欄を、理由に合わせて直して書き直す' END AS 字 FROM 外れ JOIN 返 USING (組);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, '引数' AS 場所, '呼び出しの誤り: 返り値のファイルのパスが 1 つ以上要る。' AS 理由, 'assets/手順の進め方/流れ.md の step 6-4 の形で、もう一度実行する。' AS 直し方, 2 AS 終了 WHERE NOT EXISTS (SELECT 1 FROM 返) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 順, 場所, 理由, 直し方, 終了 FROM 読めない物
  UNION ALL SELECT 10, '返り値', (SELECT group_concat(字, char(10) ORDER BY 組) FROM 行) || iif(二度目, char(10) || '理由: レビュアーの返り値が、起動し直しても決めた形と違う(' || (SELECT group_concat(字, ' / ' ORDER BY 組) FROM 行) || ')。' || char(10) || 'ユーザーが次にすること: 突き合わせの委任の指示文を確かめてから、もう一度依頼する。', ''), NULL, 1 FROM 値の列 WHERE EXISTS (SELECT 1 FROM 行 WHERE 種 = 1)
  UNION ALL SELECT 11, '返り値', group_concat(字, char(10) ORDER BY 組), NULL, 5 FROM 行 HAVING count(*) > 0
) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('形が合う: ' || (SELECT count(*) FROM 返) || ' 件');
