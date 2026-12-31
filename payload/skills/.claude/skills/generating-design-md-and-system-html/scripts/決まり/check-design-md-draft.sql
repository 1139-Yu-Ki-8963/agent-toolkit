-- 目的: 一時フォルダの DESIGN.md の下書きを Google の検査の道具と決まりで検査した事実から、5 つの条件(lint の errors が 0、contrast-ratio の new が 0 件、既にある行の missing が 0 件、violations が 0 件、unreflected が 0 件)がすべて成り立つかを決める。決定の記録の値の決定は、既にある DESIGN.md の値より優先するので、決めたトークンの violations と、決めた値を指す既にある部品の分は数えない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/check-design-md-draft.sql --事実 tool-facts.mjs tools:="<ツールのフォルダ>" tmp:="<一時フォルダ>" project:="<プロジェクトのフォルダ>" [last:=1](検査の指摘を直したあとの検査し直しのとき)
-- 書くもの: <一時フォルダ>/検査の結果.json(標準出力と同じ中身)、lint-draft.json、lint-existing.json、lint-template.json、既にある行の期待.md。標準出力に JSON の 1 行(errors、warnings、errorFindings、contrast、decidedContrast、otherWarnings、missing、violations、unreflected、pass)
-- 終了コード: 0 は 5 つの条件がすべて成り立つ。5 は成り立たない条件がある(last なし)。1 は last で成り立たない条件があるか、決定の記録か画面の見た目の現状調査結果.json の形かつながりが外れた。2 は呼び出しの誤りか、検査できない(読むファイルがない、一時フォルダの JSON が形に合わない、既にある DESIGN.md か雛形を lint できない)。8 は前提ツールの Ajv 一式か @google/design.md がないか、壊れている
-- 先に: design-document.sql
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT ifnull(max(iif(名前 = 'tools', 値, NULL)), '') AS tools, ifnull(max(iif(名前 = 'tmp', 値, NULL)), '') AS tmp, ifnull(max(iif(名前 = 'project', 値, NULL)), '') AS project, max(名前 = 'last') AS last, max(iif(名前 = 'スキルのフォルダ', 値, NULL)) AS スキル FROM 値;
CREATE VIEW 事実(名, j) AS SELECT 名前, 中身 FROM ファイル WHERE 中身 <> 'null';
CREATE TABLE 一時(順 INTEGER, 名 TEXT, 道 TEXT, 外れ TEXT);
INSERT INTO 一時 SELECT column1, column2, 道(tmp, column2 || '.json'), 形の外れ(スキル || '/references/' || column2 || '.schema.json', 道(tmp, column2 || '.json')) FROM 引数, (VALUES (3, '組み立ての記録'), (9, '直した箇所')) WHERE tmp <> '' AND (column1 = 3 OR 在るか(道(tmp, column2 || '.json')));
CREATE VIEW 雛形 AS SELECT json_extract(j, '$.一覧の誤り') AS 誤り, json_extract(j, '$.道') AS 道, j -> '$.検査' AS 検査 FROM 事実 WHERE 名 = '雛形';
CREATE VIEW 下書きの道(p) AS SELECT 道(tmp, 'DESIGN.mdの下書き.md') FROM 引数;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', 理由, ifnull(直し方, 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/check-design-md-draft.sql" --事実 tool-facts.mjs tools:="<ツールのフォルダのパス>" tmp:="<一時フォルダのパス>" project:="<プロジェクトのフォルダ>" の形で、もう一度実行する。'), 終了 FROM (
    SELECT 1 AS 順, '知らない引数 ' || CASE WHEN 名前 = '余り' THEN 値 ELSE 名前 END || ' を渡した。' AS 理由, NULL AS 直し方, 2 AS 終了 FROM 値 WHERE 名前 NOT IN ('tools', 'tmp', 'project', 'last', 'スキルのフォルダ', '既存の形', '期待')
    UNION ALL SELECT 1, 'tools、tmp、project がそろっていない。', NULL, 2 FROM 引数 WHERE '' IN (tools, tmp, project)
    UNION ALL SELECT 2, iif(在るか(p), 道(project, 'DESIGN.mdの決定の記録.json'), p) || ' がない。', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す。', 2 FROM 引数, 下書きの道 WHERE NOT 在るか(p) OR NOT 在るか(道(project, 'DESIGN.mdの決定の記録.json'))
    UNION ALL SELECT 順, 名 || CASE WHEN 読み解く(全文(道)) IS NULL THEN '.json を読めない(' || t || ')。' WHEN json_extract(外れ, '$.code') = 1 THEN '.json が形のファイル ' || 名 || '.schema.json に合わない(' || t || ')。' ELSE '.json を形のファイル ' || 名 || '.schema.json で確かめられない(' || t || ')。' END,
      iif(regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(json_extract(外れ, '$.lines[0]'), '')), '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す。'), iif(regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(json_extract(外れ, '$.lines[0]'), '')), 8, 2)
      FROM (SELECT *, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(外れ, '$.lines') WHERE key < 3) AS t FROM 一時) WHERE json_extract(外れ, '$.code') <> 0
    UNION ALL SELECT 4, json_extract(j, '$.reason'), json_extract(j, '$.next'), 1 FROM 事実 WHERE 名 = '入力の中止'
    UNION ALL SELECT 5, iif(l, 'DESIGN.md の下書きが、Google の検査の道具とスクリプトの検査を通らない(', 'DESIGN.md の下書きを Google の検査の道具で検査できない(') || json_extract(j, '$.誤り') || ')。', iif(具, '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。', p || ' を確かめてから、もう一度依頼する。'), iif(具, 8, 2 - l) FROM (SELECT *, ifnull(json_extract(j, '$.道具'), 0) AS 具, last AND j -> '$.lint' IS NULL AND j -> '$.道具' IS NULL AS l FROM 事実, 引数), 下書きの道 WHERE 名 = '下書き' AND json_extract(j, '$.誤り') IS NOT NULL
    -- 前の版の形と文章の形の DESIGN.md は、道具が読むトークンを持たないので、lint できないときは、比べる値がないものとする。
    UNION ALL SELECT 6, '既にある ' || 道(project, 'DESIGN.md') || ' を Google の検査の道具で検査できない(' || json_extract(j, '$.誤り') || ')。', 'その DESIGN.md の front matter を直すか、別の名前に変えてから、もう一度依頼する。', 2 FROM 事実, 引数 WHERE 名 = '既存' AND json_extract(j, '$.誤り') IS NOT NULL AND (j -> '$.lint' IS NOT NULL OR (SELECT 値 FROM 値 WHERE 名前 = '既存の形') = 'front matter のトークンの形')
    UNION ALL SELECT 7, '雛形の一覧 ../共通/assets/雛形の一覧.json を読めない(' || 誤り || ')。', 'スキルを入れ直してから、もう一度依頼する。', 2 FROM 雛形 WHERE 誤り IS NOT NULL
    UNION ALL SELECT 7, '雛形の一覧 ../共通/assets/雛形の一覧.json に、決定の記録の雛形の行がない。', 'スキルを入れ直すか、generating-design-decision-record を流して決定の記録を作り直してから、もう一度依頼する。', 2 FROM 雛形 WHERE 誤り IS NULL AND 道 IS NULL
    UNION ALL SELECT 8, '雛形 ' || 道 || ' を Google の検査の道具で検査できない(' || json_extract(検査, '$.誤り') || ')。', 'スキルを入れ直してから、もう一度依頼する。', 2 FROM 雛形 WHERE 検査 -> '$.lint' IS NULL AND json_extract(検査, '$.誤り') IS NOT NULL) ORDER BY 順;
-- 直した箇所は、決まった直し方で既にある値と変えたものなので、missing と violations に数えない。
CREATE VIEW 直し AS SELECT json_extract(f.value, '$.path') AS path, json_extract(f.value, '$.古い行') AS 古い行 FROM 一時, json_each(読み解く(全文(道))) f WHERE 名 = '直した箇所' AND json_extract(外れ, '$.code') = 0;
CREATE TABLE 決めた(名 TEXT PRIMARY KEY);
INSERT OR IGNORE INTO 決めた SELECT json_extract(v.value, '$.トークンの名前') FROM 引数, json_each(読み解く(全文(道(project, 'DESIGN.mdの決定の記録.json'))), '$.値') v;
INSERT INTO 文書 SELECT '既存', 全文(道(project, 'DESIGN.md')) FROM 引数;
-- 決めた値を指す既にある部品は、解決した値が変わる。
CREATE TABLE 指す部品 AS SELECT DISTINCT json_extract(分ける(名, '\.'), '$[1]') AS 名 FROM 文書のトークン t WHERE 名 GLOB 'components.*.*' AND EXISTS(SELECT 1 FROM json_each(全部の語('\{([^}]+)\}', 値)) r JOIN 決めた d ON d.名 = r.value);
CREATE TABLE 同じ値 AS SELECT value AS t FROM 一時, json_each(読み解く(全文(道)), '$.同じ値で名前が違うトークン') WHERE 名 = '組み立ての記録' AND json_extract(外れ, '$.code') = 0;
CREATE VIEW 指摘 AS SELECT key AS i, value AS j, json_extract(value, '$.severity') AS 重さ, json_extract(value, '$.rule') AS rule, json_extract(value, '$.path') AS path, json_extract(value, '$.message') AS message FROM 事実, json_each(事実.j, '$.lint.findings') WHERE 名 = '下書き';
CREATE VIEW 比 AS SELECT key AS i, json_extract(value, '$.path') AS path, json_extract(value, '$.message') AS message,
    -- 既にある DESIGN.md の行を変えずには直せない warning は、承認の材料に並べ、条件には数えない。
    regexp('^components\.[^.]+$', json_extract(value, '$.path')) AND substr(json_extract(value, '$.path'), 12) IN (SELECT 名 FROM 指す部品) AS 決めた値 FROM 事実, json_each(j, '$.items') WHERE 名 = '色の比' AND json_extract(value, '$.category') = 'new';
CREATE TABLE 残り(順 INTEGER, i INTEGER, j TEXT, 文 TEXT);
INSERT INTO 残り SELECT 0, i, json_patch('{}', json_object('rule', rule, 'path', path, 'message', message)), ifnull(rule, 'undefined') || ' ' || ifnull(path, 'undefined') || ' ' || message FROM 指摘 WHERE 重さ = 'error'
  UNION ALL SELECT 1, i, path, 'contrast-ratio ' || path || ' ' || message FROM 比 WHERE NOT 決めた値
  UNION ALL SELECT 2, key, value, 'missing ' || json_extract(value, '$.line') || ' ' || json_extract(value, '$.text') FROM 事実, json_each(j) 事実_行 WHERE 名 = '残る行'
    AND NOT EXISTS(SELECT 1 FROM 直し, json_each(古い行) o WHERE replace(o.value, '"', '') = replace(刈る(json_extract(事実_行.value, '$.text')), '"', ''))
  UNION ALL SELECT 3, key, value, json_extract(value, '$.kind') || ' ' || json_extract(value, '$.path') FROM 事実, json_each(j) WHERE 名 = '違反'
  UNION ALL SELECT 4, key, value, 'unreflected ' || value FROM 事実, json_each(j, '$.値') WHERE 名 = '反映されない';
DELETE FROM 残り WHERE 順 = 3 AND (json_extract(j, '$.path') IN (SELECT 名 FROM 決めた) OR json_extract(j, '$.existing') IN (SELECT 名 FROM 決めた) OR EXISTS(SELECT 1 FROM 同じ値 WHERE substr(t, 1, length(json_extract(j, '$.path')) + 1) = json_extract(j, '$.path') || ' ')
  OR (json_extract(j, '$.kind') = '既にある部品の値が変わった' AND json_extract(分ける(json_extract(j, '$.path'), '\.'), '$[1]') IN (SELECT 名 FROM 指す部品))
  OR EXISTS(SELECT 1 FROM 直し WHERE json_extract(j, '$.path') = 直し.path OR substr(json_extract(j, '$.path'), 1, length(直し.path) + 1) = 直し.path || '.'));
CREATE VIEW 結果(j, pass) AS SELECT json_object('errors', json_extract(d.j, '$.lint.summary.errors'), 'warnings', json_extract(d.j, '$.lint.summary.warnings'),
    'errorFindings', json((SELECT json_group_array(json(j) ORDER BY i) FROM 残り WHERE 順 = 0)), 'contrast', json(c.j), 'decidedContrast', json((SELECT json_group_array(path ORDER BY i) FROM 比 WHERE 決めた値)),
    'otherWarnings', json((SELECT json_group_array(json_patch('{}', json_object('rule', rule, 'path', path)) ORDER BY i) FROM 指摘 WHERE 重さ = 'warning' AND rule IS NOT 'contrast-ratio')),
    'missing', json((SELECT json_group_array(json(j) ORDER BY i) FROM 残り WHERE 順 = 2)), 'violations', json((SELECT json_group_array(json(j) ORDER BY i) FROM 残り WHERE 順 = 3)), 'unreflected', json((SELECT json_group_array(j ORDER BY i) FROM 残り WHERE 順 = 4)),
    'pass', json(iif(p, 'true', 'false'))), p FROM 事実 d JOIN 事実 c ON c.名 = '色の比', (SELECT json_extract(j, '$.lint.summary.errors') = 0 AND NOT EXISTS(SELECT 1 FROM 残り WHERE 順 > 0) AS p FROM 事実 WHERE 名 = '下書き') WHERE d.名 = '下書き';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_group_array(json(w)) FROM (
    SELECT json_object('先', 道(tmp, column2), 'json', json(j -> column3)) AS w FROM 引数, (VALUES ('下書き', 'lint-draft.json', '$.lint'), ('既存', 'lint-existing.json', '$.lint'), ('雛形', 'lint-template.json', '$.検査.lint')) JOIN 事実 ON 名 = column1 WHERE j -> column3 IS NOT NULL
    UNION ALL SELECT json_object('先', 道(tmp, '既にある行の期待.md'), '中身', 値) FROM 引数, 値 WHERE 名前 = '期待'
    UNION ALL SELECT json_object('先', 道(tmp, '検査の結果.json'), 'json', json(j), '形', '../references/検査の結果.schema.json') FROM 引数, 結果)
  UNION ALL SELECT '形の外れ', json_object('理由', '検査の結果.json が形のファイル 検査の結果.schema.json に合わない({最初})。', '次', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す。', '終了', 2)
  UNION ALL SELECT '表示', json_array(j || '') FROM 結果
  UNION ALL SELECT '後で中止', json_object('理由', 'DESIGN.md の下書きが、Google の検査の道具とスクリプトの検査を通らない(' || (SELECT group_concat(文, '、' ORDER BY 順, i) FROM 残り) || ')。', '次', p || ' を確かめてから、もう一度依頼する。', '終了', 1) FROM 結果, 引数, 下書きの道 WHERE last AND NOT pass
  UNION ALL SELECT '終了', iif(pass, 0, 5) FROM 結果;
