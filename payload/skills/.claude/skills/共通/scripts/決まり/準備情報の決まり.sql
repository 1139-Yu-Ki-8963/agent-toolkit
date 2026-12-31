-- 目的: 準備情報.json の、形のファイル(references/準備情報.schema.json)では書けない決まりを確かめる。人が読む欄の手順書の番号、題名、DB に入るコマンドの形、公開パスの頭と画面のパス、起動済みの環境をテストに使う許し
-- 入力: ファイル「準備情報」(中身)。build-preparation-info.mjs の validate が流し、出す物「外れ」を返す。形のファイルに合わない欄の行も、ここで作る
-- 形の確かめを流せないとき(形のファイルを読めないなど)は、外れなしと読まず、出す物「流せない」に文を入れ、build-preparation-info.mjs の validate が投げる
-- 題名と欄の間の決まりは、欠けた欄の行と重ねて出さないように、それまでの外れがないときだけ確かめる
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('準備情報');
CREATE TABLE 外れ(文 TEXT);
CREATE TABLE 情 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '準備情報';
CREATE TABLE 木 AS SELECT t.id, t.parent, t.key, t.type, t.atom FROM 情, json_tree(j) t;
CREATE INDEX 木の親 ON 木(parent);
CREATE TABLE 形結果 AS SELECT 形の外れ(スキルのフォルダ() || '/references/準備情報.schema.json', NULL, j) AS r FROM 情;
CREATE TABLE 流せない AS SELECT (SELECT group_concat(value, char(10) ORDER BY key) FROM json_each(r, '$.lines')) AS 文 FROM 形結果 WHERE r ->> '$.code' <> 0 AND json_type(r, '$.errors') IS NULL;
INSERT INTO 外れ SELECT 文 FROM 流せない;
-- 形のファイルに合わない欄(形の制約が返す外れ)を、場所と理由の 1 行にする。場所は、数だけの要素を [数]、ほかの要素を .名前 と書く。どちらか 1 つの形(oneOf)の外れは、その下の外れを重ねて出さず、1 行にする
CREATE TABLE 形誤 AS SELECT e.key AS i, e.value ->> '$.keyword' AS 語, e.value ->> '$.instancePath' AS 所, e.value -> '$.params' AS p, e.value ->> '$.message' AS 文,
    '$' || ifnull((SELECT group_concat(iif(regexp('^\d+$', s.value), '[' || s.value || ']', '.' || replace(replace(s.value, '~1', '/'), '~0', '~')), '' ORDER BY s.key) FROM json_each(分ける(substr(e.value ->> '$.instancePath', 2), '/')) s WHERE e.value ->> '$.instancePath' <> ''), '') AS 道
  FROM 形結果, json_each(r, '$.errors') e;
CREATE TABLE 形値 AS WITH RECURSIVE 道筋(id, 道, type, atom) AS (SELECT id, '$', type, atom FROM 木 WHERE parent IS NULL UNION ALL SELECT k.id, 道 || iif(p.type = 'array', '[' || k.key || ']', '.' || k.key), k.type, k.atom FROM 道筋 p JOIN 木 k ON k.parent = p.id)
  SELECT 道, CASE WHEN type IN ('object', 'array', 'null') THEN type WHEN type IN ('true', 'false') THEN 'boolean' WHEN type = 'text' THEN 'string' ELSE 'number' END AS 型,
    CASE WHEN type IN ('object', 'array') THEN (SELECT t.value FROM 情, json_tree(j) t WHERE t.id = 道筋.id) WHEN type = 'text' THEN (SELECT j -> t.fullkey FROM 情, json_tree(j) t WHERE t.id = 道筋.id) WHEN type IN ('true', 'false', 'null') THEN type ELSE json_quote(atom) END AS 字 FROM 道筋 WHERE 道 IN (SELECT 道 FROM 形誤 WHERE 語 IN ('type', 'enum'));
INSERT INTO 外れ SELECT 道 || ': ' || CASE 語 WHEN 'required' THEN '欄 ' || (p ->> '$.missingProperty') || ' がない' WHEN 'additionalProperties' THEN '決まっていない欄 ' || (p ->> '$.additionalProperty')
    WHEN 'type' THEN '型が ' || (SELECT group_concat(value, ',') FROM json_each(p, '$.type')) || ' でない(' || ifnull((SELECT 型 FROM 形値 v WHERE v.道 = 形誤.道), 'undefined') || ')'
    WHEN 'enum' THEN ifnull((SELECT 字 FROM 形値 v WHERE v.道 = 形誤.道), 'undefined') || ' は ' || (SELECT group_concat(ifnull(value, ''), '、' ORDER BY key) FROM json_each(p, '$.allowedValues')) || ' のどれでもない'
    WHEN 'pattern' THEN '形 ' || (p ->> '$.pattern') || ' に合わない' WHEN 'minimum' THEN (p ->> '$.limit') || ' より小さい' WHEN 'minItems' THEN '要素が ' || (p ->> '$.limit') || ' 個より少ない'
    WHEN 'minLength' THEN '値がない(空の字)。直し方: アプリのリポジトリを調べて値を書く' WHEN 'oneOf' THEN 'source か verified のどちらか 1 つだけを持つ形に合わない' ELSE 文 END
  FROM 形誤 WHERE 語 = 'oneOf' OR NOT EXISTS (SELECT 1 FROM 形誤 o WHERE o.語 = 'oneOf' AND (形誤.所 = o.所 OR substr(形誤.所, 1, length(o.所) + 1) = o.所 || '/')) ORDER BY i;
INSERT INTO 外れ SELECT 道 || ': 人が読む欄に手順書の番号「' || (全部の語('step \d+-\d+', atom) ->> '$[0]') || '」がある(番号を消し、何で確かめるかを書く)' FROM (
  WITH RECURSIVE 道筋(id, 道, type, atom) AS (SELECT id, '$', type, atom FROM 木 WHERE parent IS NULL UNION ALL SELECT k.id, 道 || iif(p.type = 'array', '[' || k.key || ']', '.' || k.key), k.type, k.atom FROM 道筋 p JOIN 木 k ON k.parent = p.id)
  SELECT * FROM 道筋 WHERE type = 'text' AND regexp('step \d+-\d+', atom)) ORDER BY id;
INSERT INTO 外れ SELECT '$.meta.title: 「' || (j ->> '$.meta.title') || '」が「' || (j ->> '$.meta.app') || ' E2E テスト準備情報」でない' FROM 情 WHERE NOT EXISTS (SELECT 1 FROM 外れ) AND j ->> '$.meta.title' <> (j ->> '$.meta.app') || ' E2E テスト準備情報';
-- 欄の間の決まり
CREATE TABLE 欄 AS SELECT j, j ->> '$.categories."データ".db.kind.value' AS 種, 読み解く(j ->> '$.categories."データ".db.command.value') AS 命令 FROM 情 WHERE NOT EXISTS (SELECT 1 FROM 外れ);
INSERT INTO 外れ SELECT '$.categories.データ.db.command.value: DB の種類が ' || 種 || ' なのに、DB に入るコマンドが JSON の配列として読めない。直し方: コマンドと引数を、二重引用符の JSON の配列(例: ["docker", "exec", "-i", "<コンテナの名前>", "psql"])で書き、準備情報.json の中では二重引用符を \" と書く(単引用符の配列 [''docker'', …] は JSON として読めない)'
  FROM 欄 WHERE 種 IN ('postgres', 'mysql', 'sqlserver') AND (json_type(命令) IS NOT 'array' OR json_array_length(命令) = 0 OR EXISTS (SELECT 1 FROM json_each(iif(json_type(命令) = 'array', 命令, '[]')) WHERE type <> 'text' OR value = ''));
CREATE TABLE 頭 AS SELECT x.value ->> '$.value' AS h FROM 欄, json_each(j, '$.categories."画面".facts') x WHERE x.value ->> '$.name' = '公開パスの頭';
INSERT INTO 外れ SELECT '$.categories.画面.facts: 行「公開パスの頭」が ' || (SELECT count(*) FROM 頭) || ' 行ある(1 行のはず)。直し方: アプリの設定かリポジトリから調べた公開パスの頭(例: /app)か「なし」を、根拠のファイルと行とともに 1 行で書く' FROM 欄 WHERE (SELECT count(*) FROM 頭) <> 1;
-- 公開パスの頭は、/ で始まり / で終わらない、空白とクエリを持たないパス
CREATE VIEW 使う頭 AS SELECT h, regexp('^\/[^\s?#]*[^\/\s?#]$', h) AS 可 FROM 頭 WHERE h <> 'なし' AND (SELECT count(*) FROM 頭) = 1;
INSERT INTO 外れ SELECT '$.categories.画面.facts: 行「公開パスの頭」の値「' || h || '」が、/ で始まり / で終わらないパス(例: /app)か「なし」でない。直し方: 頭の最後の / を外すか、頭がないときは「なし」と書く' FROM 使う頭 WHERE NOT 可;
INSERT INTO 外れ SELECT 場 || ': 「' || u || '」が、公開パスの頭 ' || h || ' で始まらない。直し方: 公開パスの頭 ' || h || ' を道筋の定義の字の前に付けた、ブラウザで実際に開ける形で書く' FROM 使う頭, (
  SELECT x.key AS o, '$.categories.画面.screens[' || x.key || '].url' AS 場, x.value ->> '$.url' AS u FROM 欄, json_each(j, '$.categories."画面".screens') x
  UNION ALL SELECT 1e9 + k.key, '$.categories.ログイン.urls.' || k.value || '.value', nullif(j ->> ('$.categories."ログイン".urls.' || k.value || '.value'), 'なし') FROM 欄, json_each('["loginUrl","homeUrl"]') k)
  WHERE 可 AND u IS NOT NULL AND URLの道(u) <> h AND substr(URLの道(u), 1, length(h) + 1) NOT IN (h || '/', h || '?', h || '#') ORDER BY o;
-- 許しは、依頼の文の引用、決まりのファイルの行の引用、会話の引用、ユーザーの答えの 4 つの形
INSERT INTO 外れ SELECT '$.categories.環境.facts: 起動済みのテスト専用の環境を使う形なのに、行「起動済みの環境をテストに使う許し」が、「依頼の文: 「<引用>」」「<ファイル>:<行>: 「<引用>」」「会話: 「<引用>」」「ユーザーの答え: 使う」のどれも持たない。直し方: 依頼の文か決まりのファイルが起動済みの環境をテストに使うことを許す文を引用して書き、どちらにもないときは「実行のたびに立てて止める」にするか、ユーザーに聞いて決める'
  FROM 欄 WHERE j ->> '$.categories."環境".shape.shape.value' = '起動済みのテスト専用の環境を使う'
  AND NOT ifnull(regexp('^(依頼の文: 「.+」|\S+:\d+: 「.+」|会話: 「.+」|ユーザーの答え: 使う)$', (SELECT x.value ->> '$.value' FROM json_each(j, '$.categories."環境".facts') x WHERE x.value ->> '$.name' = '起動済みの環境をテストに使う許し' ORDER BY x.key LIMIT 1)), 0);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '準備情報', 文, '上の行が挙げた欄を直す', 1 FROM 外れ;
CREATE VIEW 出す物(名前, 中身) AS SELECT '外れ', (SELECT json_group_array(文 ORDER BY rowid) FROM 外れ)
  UNION ALL SELECT '流せない', json_quote((SELECT 文 FROM 流せない));
