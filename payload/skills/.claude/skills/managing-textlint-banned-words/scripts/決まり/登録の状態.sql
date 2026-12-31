-- 今の辞書と設定と settings.json と、一時フォルダの JSON を読み、止まる理由と、登録の状態と、変更を反映した中身を表にする。ほかの決まりが「-- 先に:」で読む
-- 入力: 一時:=<一時フォルダのパス> ツール:=<ツールのフォルダのパス>。設定のフォルダと settings.json の相対の道は、実行した場所(作業フォルダ)からの道
-- 終了コード: 1 は JSON が形に合わない。2 は引数の不足。8 は前提ツールがない。5 は、ファイルがないか、読めない。9 は、settings.json の hooks が決まった形でない
CREATE TABLE 要る入力(名前 TEXT);
-- Windows の区切りも / にして、settings.json の command と比べる字を OS によらず同じにする
CREATE TABLE 場 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp, 解く(ifnull((SELECT 値 FROM 値 WHERE 名前 = 'ツール'), '')) AS tools,
  つなぐ((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ'), 'assets') AS assets, substr(道('a', 'b'), 2, 1) AS 区切り;
CREATE TABLE 読 AS SELECT 順, 名, p AS 道, 在るか(p) AS 在る, 読み解く(全文(p)) AS j FROM (
  SELECT column1 AS 順, column2 AS 名, 道(tmp, column2 || '.json') AS p FROM 場, (VALUES (10, '変更の内容'), (30, '語の項目'), (40, '試験の結果'), (50, '見送った項目')));
CREATE TABLE 変更 AS SELECT j, 解く(j ->> '設定のフォルダ') AS 設定 FROM 読 WHERE 名 = '変更の内容';
-- 設定のフォルダの隣に .claude を置くプロジェクトの形に合わせて、既定の道を決める
CREATE TABLE 今 AS SELECT i, 名, 案名, replace(p, 区切り, '/') AS 道, 在るか(p) AS 在る, 読み解く(全文(p)) AS j, 道(道(tmp, '案'), 案名) AS 案道, 読み解く(全文(道(道(tmp, '案'), 案名))) AS 案 FROM 場, (
  SELECT 0 AS i, '禁止語の辞書' AS 名, 'ai-words-dict.json' AS 案名, つなぐ(設定, 'ai-words-dict.json') AS p FROM 変更 WHERE 設定 IS NOT NULL
  UNION ALL SELECT 1, 'textlint の設定', '.textlintrc.json', つなぐ(設定, '.textlintrc.json') FROM 変更 WHERE 設定 IS NOT NULL
  UNION ALL SELECT 2, 'hooks の登録', 'settings.json', CASE WHEN j ->> 'settings.json のパス' = 'ユーザーのチャット入力にない' THEN つなぐ(つなぐ(親(設定), '.claude'), 'settings.json') ELSE 解く(j ->> 'settings.json のパス') END FROM 変更 WHERE 設定 IS NOT NULL);
CREATE TABLE 形 AS SELECT 名, 形の外れ(つなぐ(つなぐ(親(assets), 'references'), 名 || '.schema.json'), 道) AS r FROM 読, 場 WHERE j <> 'null';
-- 名ごとの、読めない理由と形の外れ。どの名で止まるかは、読む側が決める
CREATE TABLE 止まる AS
  SELECT 順, 名, 道 || ' を読めないか、JSON として解析できない' AS 理由, 'ファイルのパスと、権限と、JSON の形を確かめてから、もう一度実行する' AS 次, 5 AS 終了 FROM (SELECT 順, 名, 道, 在る, j FROM 読 UNION ALL SELECT 20 + i, 名, 道, 在る, j FROM 今) WHERE 在る AND j IS NULL
  UNION ALL SELECT 順, 名, CASE r ->> 'code' WHEN 1 THEN 道 || ' が形のファイル ' || 名 || '.schema.json に合わない(' || (SELECT group_concat(value, ' / ') FROM json_each(r, '$.lines')) || ')' ELSE iif(regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(r ->> '$.lines[0]', '')), 'Ajv 一式を読めない(', 道 || ' を形のファイルで確かめられない(') || (r ->> '$.lines[0]') || ')' END,
    CASE r ->> 'code' WHEN 1 THEN '外れの行の直し方のとおりに JSON を直してから、もう一度実行する' ELSE iif(regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(r ->> '$.lines[0]', '')), '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。', 'スキルを入れ直してから、もう一度実行する') END, CASE WHEN r ->> 'code' = 1 THEN 1 WHEN regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(r ->> '$.lines[0]', '')) THEN 8 ELSE 5 END FROM 形 JOIN 読 USING (名) WHERE r ->> 'code' > 0
  UNION ALL SELECT 11, '変更の内容', 道 || ' がない', 'スキルを最初から実行し直す', 5 FROM 読 WHERE 名 = '変更の内容' AND ifnull(j, 'null') = 'null' AND (j IS NOT NULL OR NOT 在る)
  UNION ALL SELECT 23, 名, 道 || ' が、項目の配列 entries を持つ JSON でない', '辞書のファイルを、entries の配列を持つ形に直してから、もう一度実行する', 5 FROM 今 WHERE i = 0 AND j <> 'null'
    AND (ifnull(json_type(j, '$.entries'), '') <> 'array' OR EXISTS(SELECT 1 FROM json_each(CASE json_type(j, '$.entries') WHEN 'array' THEN j -> '$.entries' ELSE '[]' END) WHERE type NOT IN ('object', 'array')));
-- 解析できない JSON は、読めなくなった位置を理由に添える
UPDATE 止まる SET 理由 = 理由 || coalesce('(' || JSONの誤り(substr(理由, 1, instr(理由, ' を読めないか、') - 1)) || ')', '') WHERE 理由 GLOB '* を読めないか、JSON として解析できない';
-- どの決まりも、この順で先に止まる
CREATE VIEW 共通の止まり(順, 理由, 次, 終了) AS
  SELECT 0, '引数が 2 つでない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/登録の状態.sql" 一時:="<一時フォルダのパス>" ツール:="<ツールのフォルダのパス>" の形で実行する', 2 FROM 場 WHERE tmp = '' OR ifnull((SELECT 値 FROM 値 WHERE 名前 = 'ツール'), '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 順, 理由, 次, 終了 FROM 止まる WHERE 順 < 30;
-- 道具を動かす.mjs が返した、道具が動かない理由
CREATE VIEW 道具の止まり(順, 理由, 次, 終了) AS SELECT 60, 中身 ->> 0, 中身 ->> 1, ifnull(中身 ->> 2, 5) FROM ファイル WHERE 名前 = '動かない';

UPDATE 読 SET j = NULL WHERE j = 'null';
UPDATE 今 SET j = NULL WHERE j = 'null';
CREATE TABLE 項 AS SELECT e.key + 1 AS n, e.value AS v, e.value ->> 'word' AS 語 FROM 今, json_each(j, '$.entries') e WHERE i = 0 AND NOT EXISTS(SELECT 1 FROM 止まる WHERE 順 = 23);
CREATE TABLE 頼 AS SELECT e.key + 1 AS n, e.value AS v, e.value ->> '語' AS 語 FROM 変更, json_each(j, '$.追加と変更') e;
CREATE TABLE 削 AS SELECT e.key AS i, e.value AS 語 FROM 変更, json_each(j, '$.削除') e;
CREATE TABLE 見送り AS SELECT e.key AS i, e.value AS v FROM 読, json_each(j, '$.見送った項目') e WHERE 名 = '見送った項目';

-- 登録に使う 3 つの道。スキルのフォルダは、ツールのフォルダの 1 つ上にある
CREATE TABLE 登録 AS SELECT replace(親(tools), 区切り, '/') || '/scripts/textlint-hook.js' AS スクリプト, replace(設定, 区切り, '/') || '/.textlintrc.json' AS 設定, replace(tools, 区切り, '/') || '/node_modules/textlint/bin/textlint.js' AS 本体 FROM 場, 変更;
CREATE TABLE 元 AS SELECT ifnull((SELECT j FROM 今 WHERE i = 2), '{}') AS j;
CREATE TABLE フック AS SELECT p.key AS i, p.value AS v, h.key AS k, ifnull(h.value ->> 'command', '') AS c, h.value AS hv FROM 元, json_each(CASE json_type(j, '$.hooks.PostToolUse') WHEN 'array' THEN j -> '$.hooks.PostToolUse' ELSE '[]' END) p
  LEFT JOIN json_each(CASE WHEN p.type = 'object' AND json_type(p.value, '$.hooks') = 'array' THEN p.value -> '$.hooks' ELSE '[]' END) h;
CREATE TABLE 状態 AS SELECT CASE WHEN EXISTS(SELECT 1 FROM フック, 登録 WHERE instr(c, スクリプト) AND instr(c, 設定) AND instr(c, 本体)) THEN 'あり' WHEN EXISTS(SELECT 1 FROM フック, 登録 WHERE instr(c, 設定)) THEN '古い形' ELSE 'なし' END AS hooks;
