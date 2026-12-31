-- step 8-1: 突き合わせた結果から、指摘の一覧(SARIF 2.1.0)を組み立てて、表「ファイル」の 一覧 に入れる。一覧の確かめ.sql より先に読み込む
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
