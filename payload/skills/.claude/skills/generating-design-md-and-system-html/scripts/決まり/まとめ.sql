-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ check-design-md-draft.sql
-- 目的: 一時フォルダの DESIGN.md の下書きを Google の検査のパッケージと決まりで検査した事実から、5 つの条件(lint の errors が 0、contrast-ratio の new が 0 件、既にある行の missing が 0 件、violations が 0 件、unreflected が 0 件)がすべて成り立つかを決める。決定の記録の値の決定は、既にある DESIGN.md の値より優先するので、決めたトークンの violations と、決めた値を指す既にある部品の分は数えない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-design-md-draft.sql --事実 tool-facts.mjs tools:="<ツールのフォルダ>" tmp:="<一時フォルダ>" project:="<プロジェクトのフォルダ>" [last:=1](検査の指摘を直したあとの検査し直しのとき)
-- 書くもの: <一時フォルダ>/検査の結果.json(標準出力と同じ中身)、lint-draft.json、lint-existing.json、lint-template.json、既にある行の期待.md。標準出力に JSON の 1 行(errors、warnings、errorFindings、contrast、decidedContrast、otherWarnings、missing、violations、unreflected、pass)
-- 終了コード: 0 は 5 つの条件がすべて成り立つ。5 は成り立たない条件がある(last なし)。1 は last で成り立たない条件があるか、決定の記録か画面の見た目の現状調査結果.json の形かつながりが外れた。2 は呼び出しの誤りか、検査できない(読むファイルがない、一時フォルダの JSON が形に合わない、既にある DESIGN.md か雛形を lint できない)。8 は前提ツールの @google/design.md がないか、壊れている
-- 先に: まとめ.sql/design-document.sql
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT ifnull(max(iif(名前 = 'tools', 値, NULL)), '') AS tools, ifnull(max(iif(名前 = 'tmp', 値, NULL)), '') AS tmp, ifnull(max(iif(名前 = 'project', 値, NULL)), '') AS project, max(名前 = 'last') AS last, max(iif(名前 = 'スキルのフォルダ', 値, NULL)) AS スキル FROM 値;
CREATE VIEW 事実(名, j) AS SELECT 名前, 中身 FROM ファイル WHERE 中身 <> 'null';
CREATE TABLE 一時(順 INTEGER, 名 TEXT, 道 TEXT, 外れ TEXT);
INSERT INTO 一時 SELECT column1, column2, 道(tmp, column2 || '.json'), 形の外れ(スキル || '/references/' || column2 || '.schema.json', 道(tmp, column2 || '.json')) FROM 引数, (VALUES (3, '組み立ての記録'), (9, '直した箇所')) WHERE tmp <> '' AND (column1 = 3 OR 在るか(道(tmp, column2 || '.json')));
CREATE VIEW 雛形 AS SELECT json_extract(j, '$.一覧の誤り') AS 誤り, json_extract(j, '$.道') AS 道, j -> '$.検査' AS 検査 FROM 事実 WHERE 名 = '雛形';
CREATE VIEW 下書きの道(p) AS SELECT 道(tmp, 'DESIGN.mdの下書き.md') FROM 引数;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', 理由, ifnull(直し方, 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/check-design-md-draft.sql" --事実 tool-facts.mjs tools:="<ツールのフォルダのパス>" tmp:="<一時フォルダのパス>" project:="<プロジェクトのフォルダ>" の形で、もう一度実行する。'), 終了 FROM (
    SELECT 1 AS 順, '知らない引数 ' || CASE WHEN 名前 = '余り' THEN 値 ELSE 名前 END || ' を渡した。' AS 理由, NULL AS 直し方, 2 AS 終了 FROM 値 WHERE 名前 NOT IN ('tools', 'tmp', 'project', 'last', 'スキルのフォルダ', '既存の形', '期待')
    UNION ALL SELECT 1, 'tools、tmp、project がそろっていない。', NULL, 2 FROM 引数 WHERE '' IN (tools, tmp, project)
    UNION ALL SELECT 2, iif(在るか(p), 道(project, 'DESIGN.mdの決定の記録.json'), p) || ' がない。', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す。', 2 FROM 引数, 下書きの道 WHERE NOT 在るか(p) OR NOT 在るか(道(project, 'DESIGN.mdの決定の記録.json'))
    UNION ALL SELECT 順, 名 || CASE WHEN 読み解く(全文(道)) IS NULL THEN '.json を読めない(' || t || ')。' WHEN json_extract(外れ, '$.code') = 1 THEN '.json が形のファイル ' || 名 || '.schema.json に合わない(' || t || ')。' ELSE '.json を形のファイル ' || 名 || '.schema.json で確かめられない(' || t || ')。' END,
      'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す。', 2
      FROM (SELECT *, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(外れ, '$.lines') WHERE key < 3) AS t FROM 一時) WHERE json_extract(外れ, '$.code') <> 0
    UNION ALL SELECT 4, json_extract(j, '$.reason'), json_extract(j, '$.next'), 1 FROM 事実 WHERE 名 = '入力の中止'
    UNION ALL SELECT 5, iif(l, 'DESIGN.md の下書きが、Google の検査のパッケージとスクリプトの検査を通らない(', 'DESIGN.md の下書きを Google の検査のパッケージで検査できない(') || json_extract(j, '$.誤り') || ')。', iif(具, '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。', p || ' を確かめてから、もう一度依頼する。'), iif(具, 8, 2 - l) FROM (SELECT *, ifnull(json_extract(j, '$.読めない'), 0) AS 具, last AND j -> '$.lint' IS NULL AND j -> '$.読めない' IS NULL AS l FROM 事実, 引数), 下書きの道 WHERE 名 = '下書き' AND json_extract(j, '$.誤り') IS NOT NULL
    -- 前の版の形と文章の形の DESIGN.md は、パッケージが読むトークンを持たないので、lint できないときは、比べる値がないものとする。
    UNION ALL SELECT 6, '既にある ' || 道(project, 'DESIGN.md') || ' を Google の検査のパッケージで検査できない(' || json_extract(j, '$.誤り') || ')。', 'その DESIGN.md の front matter を直すか、別の名前に変えてから、もう一度依頼する。', 2 FROM 事実, 引数 WHERE 名 = '既存' AND json_extract(j, '$.誤り') IS NOT NULL AND (j -> '$.lint' IS NOT NULL OR (SELECT 値 FROM 値 WHERE 名前 = '既存の形') = 'front matter のトークンの形')
    UNION ALL SELECT 7, '雛形の一覧 ../共通/assets/雛形の一覧.json を読めない(' || 誤り || ')。', 'スキルを入れ直してから、もう一度依頼する。', 2 FROM 雛形 WHERE 誤り IS NOT NULL
    UNION ALL SELECT 7, '雛形の一覧 ../共通/assets/雛形の一覧.json に、決定の記録の雛形の行がない。', 'スキルを入れ直すか、generating-design-decision-record を流して決定の記録を作り直してから、もう一度依頼する。', 2 FROM 雛形 WHERE 誤り IS NULL AND 道 IS NULL
    UNION ALL SELECT 8, '雛形 ' || 道 || ' を Google の検査のパッケージで検査できない(' || json_extract(検査, '$.誤り') || ')。', 'スキルを入れ直してから、もう一度依頼する。', 2 FROM 雛形 WHERE 検査 -> '$.lint' IS NULL AND json_extract(検査, '$.誤り') IS NOT NULL) ORDER BY 順;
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
  UNION ALL SELECT '後で中止', json_object('理由', 'DESIGN.md の下書きが、Google の検査のパッケージとスクリプトの検査を通らない(' || (SELECT group_concat(文, '、' ORDER BY 順, i) FROM 残り) || ')。', '次', p || ' を確かめてから、もう一度依頼する。', '終了', 1) FROM 結果, 引数, 下書きの道 WHERE last AND NOT pass
  UNION ALL SELECT '終了', iif(pass, 0, 5) FROM 結果;
-- ■ check-design-md-spec.sql
-- 目的: ツールのフォルダの @google/design.md の仕様(design.md spec の出力)の sha256 を、DESIGN.mdの形.md の章「元にした Google の仕様の版」の sha256 と比べ、npm の最新版の仕様をまだ確かめていないかを決める。npm もネットワークも使わない(最新版は、npm view の出力を引数で受ける)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-design-md-spec.sql --事実 tool-facts.mjs tools:="<仕様を出すパッケージを入れたフォルダ>" form:="<DESIGN.mdの形.md のパス>" latest:="<npm view が出した最新版>" [record:="<最新版の仕様を確かめた記録のファイル>"] [write-record:="<記録を書くファイル>"]
-- 書くもの: 標準出力に JSON の 1 行(latest、formVersion、formSha256、specVersion、sha256、match、recordedVersion、latestSpecDiffers、latestCheckNeeded)。write-record のときは、そのファイルに版と仕様の sha256(形と違うときも書き、次の実行が同じ最新版で確かめ直さないようにする)
-- 終了コード: 0 は仕様が形と同じで、最新版を確かめる要がない(write-record のときは記録を書いた)。1 は write-record のときにパッケージの版が最新版でないか記録を書けない。2 は呼び出しの誤りか、記録を読めない。8 は前提ツールの @google/design.md がないか、壊れているか、仕様が形と違う。5 は形と同じで、最新版の仕様をまだ確かめていない。6 は write-record のときに、最新版の仕様が形と違い、違いを記録に書いた
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引数 AS SELECT * FROM (SELECT (SELECT 値 FROM 値 WHERE 名前 = 'tools') AS tools, (SELECT 値 FROM 値 WHERE 名前 = 'form') AS form, 刈る((SELECT 値 FROM 値 WHERE 名前 = 'latest')) AS latest,
  (SELECT 値 FROM 値 WHERE 名前 = 'record') AS record, (SELECT 値 FROM 値 WHERE 名前 = 'write-record') AS 書く, (SELECT 値 || '/references/checked-spec.schema.json' FROM 値 WHERE 名前 = 'スキルのフォルダ') AS 形);
-- ほかの章の値を読まないように、章「元にした Google の仕様の版」の見出しから、次の章の前までを読む。
CREATE VIEW 章(t) AS SELECT json_extract(全部の語('(## 元にした Google の仕様の版[\s\S]*?)(?:\n## |$)', ifnull(全文(form), '')), '$[0]') FROM 引数;
CREATE TABLE 形の版 AS SELECT json_extract(全部の語('`@google/design\.md` の `([^`]+)`', ifnull(t, '')), '$[0]') AS 版, json_extract(全部の語('sha256: `([0-9a-f]{64})`', ifnull(t, '')), '$[0]') AS sha FROM 章;
-- 壊れた記録は、記録がないものとして、最新版の仕様を確かめ直させる。形を確かめるパッケージを読めないときだけ止まる。
CREATE TABLE 記録 AS SELECT 読み解く(全文(record)) AS j, CASE WHEN 読み解く(全文(record)) IS NOT NULL THEN 形の外れ(形, record) END AS 外れ FROM 引数;
CREATE TABLE 比べ AS SELECT latest, 版, sha, json_extract(中身, '$.版') AS パッケージの版, json_extract(中身, '$.sha256') AS 仕様, ifnull(json_extract(中身, '$.sha256') = sha, 0) AS 同じ,
    CASE WHEN json_extract(j, '$.sha256') = sha THEN json_extract(j, '$.version') END AS 確かめた版,
    ifnull(json_extract(j, '$.version') = latest AND json_extract(j, '$.sha256') <> sha, 0) AS 違うと知った, 書く
  FROM 引数, 形の版 LEFT JOIN 記録 ON json_extract(外れ, '$.code') = 0 LEFT JOIN ファイル ON 名前 = '仕様';
CREATE VIEW 結果 AS SELECT *, latest <> 版 AND latest IS NOT 確かめた版 AND NOT 違うと知った AND パッケージの版 IS NOT latest AS 確かめる, 書く IS NOT NULL AND パッケージの版 IS NOT latest AS 入らない FROM 比べ;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: ' || t, 'スキルのフォルダに references/DESIGN.mdの形.md と scripts/決まり/まとめ.sql/check-design-md-spec.sql があるかを確かめ、なければ、スキルを入れ直してから、もう一度実行する。', 2 FROM (
    SELECT 'tools、form、latest の 3 つが要る' AS t FROM 引数 WHERE ifnull(tools, '') = '' OR ifnull(form, '') = '' OR ifnull(latest, '') = ''
    UNION ALL SELECT '知らない引数: ' || CASE WHEN 名前 = '余り' THEN 値 ELSE 名前 END FROM 値 WHERE 名前 NOT IN ('tools', 'form', 'latest', 'record', 'write-record', 'スキルのフォルダ')
    UNION ALL SELECT 'DESIGN.md の形のファイルがない: ' || form FROM 引数 WHERE NOT 在るか(form)
    UNION ALL SELECT 'DESIGN.md の形のファイルに、章「元にした Google の仕様の版」の版と sha256 がない' FROM 形の版 WHERE 版 IS NULL OR sha IS NULL)
  UNION ALL SELECT 'パッケージ', 'design.md spec を実行できない: ' || json_extract(中身, '$.誤り'), iif(書く IS NULL, '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。', '一時フォルダに入れた @google/design.md の最新版を確かめてから、もう一度実行する。'), iif(書く IS NULL, 8, 2) FROM ファイル, 引数 WHERE 名前 = '仕様' AND json_extract(中身, '$.誤り') IS NOT NULL
  UNION ALL SELECT '記録', record || ' を形のファイル checked-spec.schema.json で確かめられない(' || json_extract(外れ, '$.lines[0]') || ')。', 'ツールのフォルダの checked-spec.json を読めるかを確かめてから、もう一度依頼する。', 2 FROM 記録, 引数 WHERE json_extract(外れ, '$.code') = 2
  UNION ALL SELECT '記録', 書く || ' を書けないか、書いた中身が形に合わない(書く先のフォルダがない)。', 'ツールのフォルダに書けるかを確かめてから、もう一度実行する。', 1 FROM 結果 WHERE 書く IS NOT NULL AND NOT 入らない AND NOT フォルダか(親(書く));
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(json_object('latest', latest, 'formVersion', 版, 'formSha256', sha, 'specVersion', パッケージの版, 'sha256', 仕様, 'match', json(iif(同じ, 'true', 'false')), 'recordedVersion', 確かめた版,
      'latestSpecDiffers', json(iif(違うと知った OR (書く IS NOT NULL AND NOT 入らない AND NOT 同じ), 'true', 'false')), 'latestCheckNeeded', json(iif(確かめる, 'true', 'false'))) || '') FROM 結果
  UNION ALL SELECT '書く', json_array(json_object('先', 書く, '形', '../references/checked-spec.schema.json', 'json', json_object('version', latest, 'sha256', 仕様))) FROM 結果 WHERE 書く IS NOT NULL AND NOT 入らない
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けないか、書いた中身が形に合わない({コード})。', '次', 'ツールのフォルダに書けるかを確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '後で中止', json_object('理由', '@google/design.md の最新版 ' || latest || ' を一時フォルダに入れられなかった(今ある版: ' || ifnull(パッケージの版, 'なし') || ')。', '次', 'npm がネットワークにつながることを確かめてから、もう一度実行する。', '終了', 1) FROM 結果 WHERE 入らない
  UNION ALL SELECT '後で中止', json_object('理由', 'ツールのフォルダの @google/design.md ' || ifnull(パッケージの版, 'なし') || ' の仕様の sha256 ' || ifnull(仕様, 'なし') || ' が、DESIGN.md の形の元にした仕様(@google/design.md ' || 版 || ')の sha256 ' || sha || ' と違う。',
      '次', '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。入れ直しても違うときは、スキルのフォルダの references/DESIGN.mdの形.md を、design.md spec が出す仕様に合わせて直し、章「元にした Google の仕様の版」の値を書き換える。', '終了', 8) FROM 結果 WHERE 書く IS NULL AND NOT 同じ
  UNION ALL SELECT '終了', CASE WHEN 書く IS NOT NULL THEN iif(同じ, 0, 6) ELSE iif(確かめる, 5, 0) END FROM 結果;
-- ■ check-existing-lines-kept.sql
-- 目的: 既にある DESIGN.md の行が、DESIGN.md の下書きに、同じ順で一字一句残っているかを、順を保つ最長の部分列で比べ、残っていない行(消えたか変わった行)を JSON の 1 行で出す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-existing-lines-kept.sql 既存:="<既にある DESIGN.md のパス>" 下書き:="<DESIGN.md の下書きのパス>"
-- 書くもの: 標準出力に JSON の 1 行(existingLines は既にある行の数、missing は残っていない行の、1 から数えた line と text)
-- 終了コード: 0 はすべて残っている。1 は消えたか変わった行がある。2 は呼び出しの誤りか、ファイルを読めない
-- JSON の入力 記録(決定の記録)と 組み立て(組み立ての記録)があるときは、組み立てが決めた通りに置き換えたか消した行(置き換えた規則と消した規則の塊、決めた値の行、版更新と決定の記録の出典の行)を除いた行を、既にある行とする
-- 先に: まとめ.sql/design-document.sql
CREATE TABLE 要る入力(名前 TEXT);
-- 値 既存の形 が「前の版の形」のときは、組み立てが今の形に移すので、行を比べない(引数を空にして、何も読まない)
CREATE VIEW 前の版 AS SELECT 1 FROM 値 WHERE 名前 = '既存の形' AND 値 = '前の版の形';
CREATE VIEW 引数 AS SELECT
  iif(EXISTS(SELECT 1 FROM 前の版), '', ifnull((SELECT 値 FROM 値 WHERE 名前 = '既存'), '')) AS a,
  iif(EXISTS(SELECT 1 FROM 前の版), '', ifnull((SELECT 値 FROM 値 WHERE 名前 = '下書き'), '')) AS b;
-- OS の改行の違いと末尾の空行で違いを出さないため、改行を 1 つの形にそろえ、末尾の改行を 1 つ除く。
CREATE TABLE 全部(側 INTEGER, t TEXT);
CREATE INDEX 塊の見出し ON 文書の行(どれ, 節, 塊, 見出し);
CREATE VIEW 記録(j) AS SELECT 中身 FROM ファイル WHERE 名前 = '記録';
INSERT INTO 文書 SELECT '既存', 全文(a) FROM 引数, 記録 WHERE NOT EXISTS(SELECT 1 FROM 前の版);
CREATE VIEW 期待(t) AS SELECT ifnull(group_concat(CASE WHEN 部 = '---' THEN '---' WHEN 見出し = 2 THEN '## ' || 題 ELSE l END, char(10) ORDER BY 行.i), '') || char(10) FROM 文書の行 行 LEFT JOIN 文書の節 USING (どれ, 節), 記録 WHERE NOT ifnull(CASE
    WHEN 部 = 'front' THEN EXISTS(SELECT 1 FROM json_each(j, '$.値') v WHERE instr(刈る(l), json_extract(分ける(json_extract(v.value, '$.トークンの名前'), '\.'), '$[#-1]') || ':') = 1 AND instr(l, json_extract(v.value, '$.値')) = 0)
    WHEN 塊 = 0 AND 題 = 'Sources' THEN json_extract(全部の語('^- (S\d+): ', l), '$[0]') IN (SELECT json_extract(s.value, '$."文書の id"') FROM json_each(j, '$.出典') s WHERE json_extract(s.value, '$.状態') IN ('版更新', '決定の記録'))
    WHEN 塊 > 0 THEN (SELECT 番号 FROM 文書の行 h WHERE h.どれ = 行.どれ AND h.節 = 行.節 AND h.塊 = 行.塊 AND h.見出し = 3) IN (SELECT x.value FROM ファイル, json_each(json_array(中身 -> '$.置き換えた規則', 中身 -> '$.消した規則')) g, json_each(g.value) x WHERE 名前 = '組み立て') END, 0) HAVING EXISTS(SELECT 1 FROM 記録);
INSERT INTO 全部 SELECT 0, ifnull((SELECT t FROM 期待), replace(全文(a), char(13, 10), char(10))) FROM 引数 WHERE a <> '' UNION ALL SELECT 1, replace(全文(b), char(13, 10), char(10)) FROM 引数 WHERE b <> '';
UPDATE 全部 SET t = substr(t, 1, length(t) - 1) WHERE substr(t, -1) = char(10);
CREATE TABLE 行(側 INTEGER, i INTEGER, l TEXT, PRIMARY KEY (側, i));
INSERT INTO 行 SELECT 側, j.key, j.value FROM 全部, json_each(分ける(t, '\n')) j WHERE t IS NOT NULL;
-- 行の字は、番号に置き換えて比べる。
CREATE TABLE 字(n INTEGER PRIMARY KEY, l TEXT UNIQUE);
INSERT OR IGNORE INTO 字(l) SELECT l FROM 行;
CREATE TABLE 前(i INTEGER PRIMARY KEY, n INTEGER);
INSERT INTO 前 SELECT 行.i, 字.n FROM 行 JOIN 字 USING (l) WHERE 側 = 0;
CREATE TABLE 後(k INTEGER PRIMARY KEY, n INTEGER);
INSERT INTO 後 SELECT 行.i, 字.n FROM 行 JOIN 字 USING (l) WHERE 側 = 1;
-- 部分列の長さは、後ろから数えると、下書きの 1 行ごとに 0 か 1 だけ増える。増えるかどうかを 1 ビットで持ち、60 行を 1 つの整数にまとめて計算する(増える所が 0)。
CREATE TABLE 決まった数 AS SELECT count(*) AS 前の数, (SELECT count(*) FROM 後) AS 後の数, ((SELECT count(*) FROM 後) + 59) / 60 AS 組の数, (1 << 60) - 1 AS 全ビット FROM 前;
CREATE TABLE 同じ所(n INTEGER, w INTEGER, m INTEGER, PRIMARY KEY (n, w)) WITHOUT ROWID;
INSERT INTO 同じ所 SELECT n, p / 60, sum(1 << (p % 60)) FROM (SELECT n, 後の数 - 1 - k AS p FROM 後, 決まった数) GROUP BY 1, 2;
-- 組の値は 19 桁の数にそろえ、つないだ 1 つの字で次の行へ渡す。
CREATE TABLE 増える所(i INTEGER PRIMARY KEY, r TEXT);
-- v は同じ組の前の値、m は同じ行の所。
INSERT INTO 増える所 WITH RECURSIVE d(i, w, 上がり, 元, r, v, m) AS (
  SELECT 前の数, 組の数, 0, '', replace(printf('%.*c', 組の数, 'x'), 'x', printf('%019d', 全ビット)), 0, 0 FROM 決まった数
  UNION ALL
  SELECT i, w + 1, (v + (v & m) + 上がり) >> 60, 元, r || printf('%019d', ((v + (v & m) + 上がり) & 全ビット) | (v & ~m)),
    CAST(substr(元, (w + 1) * 19 + 1, 19) AS INTEGER), ifnull((SELECT 同じ所.m FROM 前 JOIN 同じ所 USING (n) WHERE 前.i = d.i AND 同じ所.w = d.w + 1), 0)
  FROM d, 決まった数 WHERE w < 組の数
  UNION ALL
  SELECT i - 1, 0, 0, r, '', CAST(substr(r, 1, 19) AS INTEGER), ifnull((SELECT 同じ所.m FROM 前 JOIN 同じ所 USING (n) WHERE 前.i = d.i - 1 AND 同じ所.w = 0), 0)
  FROM d, 決まった数 WHERE w = 組の数 AND i > 0
) SELECT i, r FROM d, 決まった数 WHERE w = 組の数;
-- 前からたどる。同じ行なら両方を進め、下書きの行を飛ばしても部分列が短くならないときは下書きの行を飛ばし、ほかは残っていない行とする。
CREATE TABLE 抜け(i INTEGER);
INSERT INTO 抜け WITH RECURSIVE t(i, j, 進み) AS (
  SELECT 0, 0, 0
  UNION ALL
  SELECT t.i + (t.進み IN (1, 3)), t.j + (t.進み IN (1, 2)),
    (SELECT CASE WHEN a.n = b.n THEN 1 WHEN b.n IS NOT NULL AND (CAST(substr(u.r, (後の数 - 1 - b.k) / 60 * 19 + 1, 19) AS INTEGER) >> ((後の数 - 1 - b.k) % 60)) & 1 THEN 2 ELSE 3 END
     FROM 前 a JOIN 増える所 u ON u.i = a.i JOIN 決まった数 LEFT JOIN 後 b ON b.k = t.j + (t.進み IN (1, 2)) WHERE a.i = t.i + (t.進み IN (1, 3)))
  FROM t WHERE t.進み IS NOT NULL
) SELECT i FROM t WHERE 進み = 3;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: ' || t, '既にある DESIGN.md と DESIGN.md の下書きのパスがあり、読めるかを確かめてから、もう一度実行する。', 2 FROM (
    SELECT '既にある DESIGN.md のパスと DESIGN.md の下書きのパスの 2 つが要る' AS t FROM 引数 WHERE a = '' OR b = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
    UNION ALL SELECT 'ファイルを読めない: ' || CASE WHEN 全文(a) IS NULL THEN a ELSE b END FROM 引数 WHERE a <> '' AND b <> '' AND (全文(a) IS NULL OR 全文(b) IS NULL))
  WHERE NOT EXISTS(SELECT 1 FROM 前の版);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(json_object('existingLines', (SELECT count(*) FROM 前),
      'missing', json((SELECT json_group_array(json_object('line', 抜け.i + 1, 'text', 行.l) ORDER BY 抜け.i) FROM 抜け JOIN 行 ON 行.側 = 0 AND 行.i = 抜け.i))) || '')
  UNION ALL SELECT '期待', json_quote(t) FROM 期待 WHERE t IS NOT NULL AND NOT EXISTS(SELECT 1 FROM 前の版)
  UNION ALL SELECT '終了', CASE WHEN EXISTS(SELECT 1 FROM 抜け) THEN 1 ELSE 0 END;
-- ■ check-html.sql
-- step 6-3 で、書いたデザインシステムの HTML を確かめる。外を読む参照が srcdoc の中も含めて 0 件、トークンが章に、部品の作りと Components の規則が 1 回ずつあり、見本の画面が 1 枚目にあって、決めた値、部品の作り、「決めた」の表示、状態の属性が入力から決め直した中身と同じで、埋めた script に構文の誤りがないこと
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-html.sql --事実 build-html.mjs HTML:=<HTML のパス> プロジェクト:=<プロジェクトのフォルダ>(期待の材料と構文の誤りは、build-html.mjs の default の関数が、書くときと同じ関数で入力から作り、期待はこの決まりが組み立てる)
-- 終了コード: 0 は合格。1 は合わない点がある(スキルの誤り)。2 は引数の誤りか、読めない
CREATE TABLE 要る入力 AS SELECT value 名前, '引数が足りない。' 理由, 'HTML のパスとプロジェクトのフォルダを渡して、もう一度実行する。' 直し方 FROM json_each('["HTML","プロジェクト"]');
CREATE TABLE 元 AS SELECT 値 道, 全文(値) t FROM 値 WHERE 名前 = 'HTML';
-- 期待(種、v、i)を、build-html.mjs が渡す材料から組み立てる。材料がないときは 0 行
CREATE TABLE 材 AS SELECT e.key k, e.value j, e.type 型 FROM ファイル, json_each(中身) e WHERE 名前 = '材料';
CREATE TABLE 期 AS SELECT '' 種, '' v, 0 i WHERE 0;
INSERT INTO 期 SELECT 'トークン', json_object('章', c.column2, '名', c.column3 || '.' || n.value, '字', 'data-token="' || replace(replace(replace(replace(c.column3 || '.' || n.value, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;') || '"'), row_number() OVER (ORDER BY c.column1, n.key) - 1
  FROM (VALUES (1, 'ch-colors', 'colors'), (2, 'ch-typography', 'typography'), (3, 'ch-spacing', 'spacing'), (4, 'ch-spacing', 'rounded'), (5, 'ch-spacing', 'elevation'), (6, 'ch-spacing', 'motion')) c, 材, json_each(材.j, '$."' || c.column3 || '"') n WHERE 材.k = 'トークン' ORDER BY 3;
INSERT INTO 期 SELECT '1 回ずつ', json_object('名', 名, '字', 頭 || replace(replace(replace(replace(値, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;') || '"'), row_number() OVER (ORDER BY a, b, c) - 1 FROM (
  SELECT 1 a, p.key b, b.key c, '作り ' || (b.value ->> 'build') || '(' || (p.value ->> 'id') || '、' || (b.value ->> 'kind') || ')が、見本か、「保留」か、「使わない」の表示で ' 名, 'data-build-id="' 頭, (p.value ->> 'id') || '|' || (b.value ->> 'build') 値 FROM 材, json_each(材.j) p, json_each(p.value, '$.builds') b WHERE 材.k = '部品'
  UNION ALL SELECT 2, r.key, 0, '規則 ' || (r.value ->> 'id') || ' が部品の画面か部品に結び付かない規則に ', 'data-rule-id="', r.value ->> 'id' FROM 材, json_each(材.j) r WHERE 材.k = '規則' AND r.value ->> 'section' = 'Components') ORDER BY 3;
-- 値の変数は「;{}<>\」を除いた字。使うは、見本の画面の中立の見た目が使うトークンだけ
INSERT INTO 期 SELECT '値', json_object('名', d.value -> 'token', '値', d.value -> 'value',
    '変数', (d.value ->> '変数名') || ':' || replace(replace(replace(replace(replace(replace(d.value ->> '字', ';', ''), '{', ''), '}', ''), '<', ''), '>', ''), '\', ''),
    '使う', iif(d.value ->> 'token' IN (SELECT u.value FROM 材, json_each(材.j) u WHERE 材.k = '使うトークン'), 'var(' || (d.value ->> '変数名') || ',', NULL)), d.key
  FROM 材, json_each(材.j) d WHERE 材.k = '値' ORDER BY d.key;
CREATE TABLE 状態 AS SELECT s.key i, s.value s, s.value ->> 'tag' tag FROM 材, json_each(材.j) s WHERE 材.k = '状態';
INSERT INTO 期 SELECT '使いみち', json_object('役', r.value -> '役', '名', r.value -> '名', '状態', s.s -> '状態', '部品', s.s -> '部品', '作り', s.s -> '作り', 'クラス', s.s -> 'クラス', '見た目', s.s -> '見た目',
    '個数', (SELECT count(*) FROM 材 h, json_each(h.j) x WHERE h.k = 'ひな形' AND x.value = r.value ->> '役')), r.key
  FROM 材, json_each(材.j) r JOIN 状態 s ON s.tag = r.value ->> 'tag' WHERE 材.k = '使いみち' ORDER BY r.key;
-- 表示は、画面に出た見た目を持つタグは「決めた(画面で測った)」、ほかは状態が「決めた」のタグだけ
INSERT INTO 期 SELECT '印', iif(s ->> '測った文' IS NOT NULL, json_object('種', '決めた(画面で測った)', '文', s -> '測った文'), json_object('種', '決めた', '文', s -> '決めた文')), row_number() OVER (ORDER BY i) - 1
  FROM 状態 WHERE s ->> '測った文' IS NOT NULL OR s ->> '状態' = '決めた' ORDER BY i;
INSERT INTO 期 SELECT '見た目のCSS', j, 0 FROM 材 WHERE k = '見た目のCSS' AND j <> '';
INSERT INTO 期 SELECT '描けない部品', '見本の画面に描けない決めた部品: ' || ifnull((SELECT group_concat((p.value ->> 'tag') || ' ' || (p.value ->> 'group') || '(' || (p.value ->> 'id') || ')', '、' ORDER BY p.key) FROM json_each(材.j) p), 'なし'), 0 FROM 材 WHERE k = '描けない部品';
INSERT INTO 期 SELECT '構文の誤り', e.value, e.key FROM 材, json_each(材.j) e WHERE 材.k = '構文の誤り' ORDER BY e.key;
CREATE TABLE 埋め込み AS SELECT replace(replace(replace(replace(e.value, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&amp;', '&') t FROM 元, json_each(全部の語('\bsrcdoc="([^"]*)"', ifnull(t, ''))) e;
-- 読み込みが起きるのは、style の中身と、タグの属性(読み込みを起こさない data- と title と、別に見る srcdoc を除く)
CREATE TABLE 読む所 AS WITH 文書(t) AS (SELECT lower(t) FROM 元 WHERE t IS NOT NULL UNION ALL SELECT lower(t) FROM 埋め込み),
    札(t) AS (SELECT e.value FROM 文書, json_each(全部の語('<[a-z](?:"[^"]*"|''[^'']*''|[^>"''])*>', t)) e)
  SELECT e.value t FROM 文書, json_each(全部の語('<style\b[^>]*>([\s\S]*?)</style>', t)) e
  UNION ALL SELECT t FROM 札 WHERE t GLOB '<link*'
  UNION ALL SELECT e.value FROM 札, json_each(全部の語('(?<=[\s"''])([^\s=>"'']+\s*=\s*(?:"[^"]*"|''[^'']*''|[^\s>"'']+))', t)) e WHERE t NOT GLOB '<link*' AND NOT regexp('^(?:data-[\w-]+|title|srcdoc)="', e.value);
CREATE TABLE 外 AS SELECT r.column1 || '(' || そろえ(m.value) || ')' t FROM (VALUES ('link 要素', '(?=(<link\b[\s\S]{0,35}))'), ('data: でない src', '(?=(\bsrc(?:set)?\s*=(?!\s*["'']?data:)[\s\S]{0,35}))'), ('# で始まらない href', '(?=(\bhref\s*=(?!\s*["'']?#)[\s\S]{0,34}))'),
    ('data: でない url()', '(?=(url\((?!\s*["'']?(?:#|data:))[\s\S]{0,36}))'), ('@import', '(?=(@import\b[\s\S]{0,33}))')) r, 読む所, json_each(全部の語(r.column2, 読む所.t)) m;
CREATE TABLE 画面 AS SELECT replace(replace(replace(replace(m, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&amp;', '&') t FROM (SELECT 全部の語('<iframe class="screen"[^>]*data-sample-screen srcdoc="([^"]*)"', ifnull(t, '')) ->> 0 m FROM 元);
-- 見本の画面の部品の要素と、入力から決め直した部品の使いみち
CREATE TABLE 要素 AS SELECT e.key i, e.value a, 全部の語('\bdata-ds-role="([^"]+)"', e.value) ->> '$[#-1]' 役, 全部の語('data-ds-state="([^"]*)"', e.value) ->> 0 状, 全部の語('data-ds-part="([^"]*)"', e.value) ->> 0 部, 分ける(ifnull(全部の語('\bclass="([^"]*)"', e.value) ->> 0, ''), '\s+') 級
  FROM 画面, json_each(全部の語('<[a-z][\w-]*([^>]*\bdata-ds-role="[^"]+"[^>]*)>', ifnull(t, ''))) e;
CREATE TABLE 役 AS SELECT v ->> '役' 役, v ->> '名' 名, v ->> '状態' 状, v ->> '部品' 部, v ->> '作り' 作り, v -> 'クラス' 級, v ->> '見た目' 見, v ->> '個数' 数 FROM 期 WHERE 種 = '使いみち';
CREATE TABLE 印 AS SELECT k.value 種, replace(replace(replace(replace(e.value, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&amp;', '&') 文 FROM 画面, json_each('["決めた","決めた(画面で測った)"]') k, json_each(全部の語('<span class="ds-mark" data-ds-mark="' || 逃がす(k.value) || '">([^<]*)</span>', ifnull(t, ''))) e;
CREATE TABLE 点 AS
  SELECT 1 a, 0 b, '外を読む要素と属性が ' || count(*) || ' 件ある(' || group_concat(t, ' / ') FILTER (WHERE rowid <= 3) || ')' t FROM 外 HAVING count(*) > 0
  UNION ALL SELECT 2, i, 'トークン ' || (v ->> '名') || ' が章 ' || (v ->> '章') || ' にない' FROM 期, 元 WHERE 種 = 'トークン' AND ifnull(instr(全部の語('<section id="' || (v ->> '章') || '"[\s\S]*?</section>', t) ->> 0, v ->> '字'), 0) = 0
  UNION ALL SELECT 3, i, n.名 || n.回 || ' 回ある(1 回であるべき)' FROM (SELECT i, v ->> '名' 名, (length(t) - length(replace(t, v ->> '字', ''))) / length(v ->> '字') 回 FROM 期, 元 WHERE 種 = '1 回ずつ') n WHERE 回 <> 1
  UNION ALL SELECT 4, 0, '1 枚目の章が見本の画面(ch-screen)でない(' || ifnull(id, 'なし') || ')' FROM (SELECT 全部の語('<section id="([^"]+)"', t) ->> 0 id FROM 元) WHERE id IS NOT 'ch-screen'
  UNION ALL SELECT 5, 0, '見本の画面の iframe がない' FROM 画面 WHERE t IS NULL
  UNION ALL SELECT 6, 0, '画面に出た見た目の決定の見た目が、見本の画面の CSS に決定の値のまま書かれていない' FROM 期, 画面 WHERE 種 = '見た目のCSS' AND instr(t, v) = 0
  UNION ALL SELECT 7, i, '決めた値 ' || (v ->> '名') || '(' || (v ->> '値') || ')が見本の画面にない' FROM 期, 画面 WHERE 種 = '値' AND instr(t, v ->> '変数') = 0
  UNION ALL SELECT 8, i, '決めた値 ' || (v ->> '名') || ' を、見本の画面の CSS が使っていない' FROM 期, 画面 WHERE 種 = '値' AND instr(t, v ->> '使う') = 0
  UNION ALL SELECT 9, 役.rowid, '見本の画面に部品の使いみち ' || 役 || ' がない' FROM 役, 画面 WHERE t IS NOT NULL AND 役 NOT IN (SELECT 役 FROM 要素)
  UNION ALL SELECT 10, i, '部品の使いみち ' || e.役 || CASE
      WHEN 見 IS NOT NULL AND e.状 IS NOT '決めた(画面で測った)' THEN ' は画面に出た見た目の決定を持つのに、状態が「' || ifnull(e.状, 'なし') || '」である(「決めた(画面で測った)」であるべき)'
      WHEN 見 IS NOT NULL THEN iif(regexp('\sdata-ds-look="' || 逃がす(見) || '"', a), NULL, ' の要素に data-ds-look="' || 見 || '" がない')
      WHEN e.状 = '決めた(画面で測った)' THEN ' は画面に出た見た目の決定がないのに、状態が「決めた(画面で測った)」である'
      WHEN r.部 IS NULL THEN iif(e.状 IS '決めていない', NULL, ' は基本の作りを持つ部品がないのに、状態が「' || ifnull(e.状, 'なし') || '」である')
      WHEN e.部 IS NOT r.部 THEN ' が部品 ' || r.部 || ' の基本の作りで描かれていない'
      WHEN EXISTS(SELECT 1 FROM json_each(r.級) c WHERE c.value NOT IN (SELECT value FROM json_each(e.級))) THEN ' のクラスが基本の作り ' || 作り || ' と違う' END FROM 要素 e LEFT JOIN 役 r USING (役)
  UNION ALL SELECT DISTINCT 11, 0, '状態「' || ifnull(状, 'なし') || '」の部品に' || iif(状 GLOB '決めた*', '実線', '点線') || 'の囲みが出ていない' FROM 要素, 画面 WHERE ifnull(状 NOT IN (SELECT value FROM json_each(全部の語('data-ds-mark="([^"]*)"', t))), 1)
  UNION ALL SELECT 12, 役.rowid, '部品の使いみち ' || 役 || ' の要素が ' || (SELECT count(*) FROM 要素 WHERE 要素.役 = 役.役) || ' 個ある(ひな形では ' || 数 || ' 個)' FROM 役, 画面 WHERE t IS NOT NULL AND 数 > 0 AND 数 <> (SELECT count(*) FROM 要素 WHERE 要素.役 = 役.役)
  UNION ALL SELECT 13, i, '「' || k || '」のラベル「' || 文 || '」が見本の画面に ' || 数 || ' 個ある(1 個であるべき)' FROM (SELECT i, v ->> '種' k, v ->> '文' 文, (SELECT count(*) FROM 印 WHERE (印.種, 印.文) = (期.v ->> '種', 期.v ->> '文')) 数 FROM 期, 画面 WHERE 期.種 = '印' AND t IS NOT NULL) WHERE 数 <> 1
  UNION ALL SELECT 14, 印.rowid, '「' || 種 || '」のラベル「' || 文 || '」が、' || iif(種 = '決めた', '決めた部品の中身', '画面に出た見た目の決定') || 'と合わない' FROM 印 WHERE NOT EXISTS(SELECT 1 FROM 期 WHERE 期.種 = '印' AND (v ->> '種', v ->> '文') = (印.種, 印.文))
  UNION ALL SELECT 15, 0, '見本の画面の説明の段落(data-screen-not-drawn)が「' || v || '」でない(今の文: ' || ifnull(今, '段落なし') || ')' FROM (SELECT v, 全部の語('<p data-screen-not-drawn>([^<]*)</p>', 元.t) ->> 0 今 FROM 期, 元, 画面 WHERE 種 = '描けない部品' AND 画面.t IS NOT NULL) WHERE 今 IS NOT replace(replace(replace(replace(v, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;')
  UNION ALL SELECT 16, i, '部品の使いみち ' || 役 || iif(要る, ' の要素に ' || 属 || '="' || 名 || '" がない', ' の要素に、状態と合わない ' || 属 || ' がある') FROM (SELECT i, 役, r.名, k.column1 属, r.状 IS k.column2 要る, 全部の語('\s' || k.column1 || '="([^"]*)"', a) ->> 0 今 FROM 要素 e JOIN 役 r USING (役), (VALUES ('data-undecided', '決めていない'), ('data-external-style', '見た目は外の仕組みの CSS で決まる')) k) WHERE iif(要る, 今 IS NOT 名, 今 IS NOT NULL)
  UNION ALL SELECT 17, i, 'script ' || (v ->> '番') || ' に構文の誤りがある(' || (v ->> '文') || ')' FROM 期 WHERE 種 = '構文の誤り';
DELETE FROM 点 WHERE t IS NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 道, 'HTML ' || 道 || ' を読めない。', 'HTML のパスを確かめてから、もう一度実行する。', 2 FROM 元 WHERE t IS NULL
  UNION ALL SELECT 道, 'HTML の確かめに合わない点が ' || count(*) || ' 件ある(' || group_concat(点.t, ' / ' ORDER BY a, b) || ')。スキルの誤りである。', '標準エラーの点をスキルを直す人に伝え、スキルを直してから、もう一度実行する。', 1 FROM 点, 元 WHERE 元.t IS NOT NULL HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('確かめた: ' || 道) FROM 元
  UNION ALL SELECT '点', json_group_array(t ORDER BY a, b) FROM 点 UNION ALL SELECT '外', json_group_array(t) FROM 外;
-- ■ check-token-merge.sql
-- 目的: パッケージが解決した front matter のトークン(DESIGN.md の下書き、既にある DESIGN.md、ルールの文書)から、既にあるトークンと部品の値が変わっていないか、既にあるトークンと同じ値のトークンを新しい名前で追加していないか、ルールの文書の部品を同じ値で追加したか、ルールの文書のトークンの値が下書きのトークンか「- 採らなかった決まり:」の行に残っているかを確かめる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-token-merge.sql --事実 tool-facts.mjs tools:="<ツールのフォルダ>" draft:="<DESIGN.md の下書き>" [existing:="<既にある DESIGN.md>"] [rule:="<ルールの文書>" rule2:=…]
-- 書くもの: 標準出力に JSON の 1 行(violations は違反の kind と path。「既にあるトークンと同じ値の新しい名前」は、既にある名前の existing も持つ)
-- 終了コード: 0 は違反なし。1 は違反あり。2 は呼び出しの誤りか、ファイルを読めない。8 は前提ツールの @google/design.md がないか、壊れている
CREATE TABLE 要る入力(名前 TEXT);
-- 側は、0 が下書き、1 が既にある DESIGN.md、2 からがルールの文書。front matter を持たないルールの文書(HTML など)は、比べるトークンがないものとする。
CREATE TABLE 読んだ(側 INTEGER, j TEXT);
INSERT INTO 読んだ SELECT 名前 = '既存', 中身 FROM ファイル WHERE 名前 IN ('下書き', '既存') AND 中身 <> 'null' UNION ALL SELECT key + 2, value FROM ファイル, json_each(中身) WHERE 名前 = 'ルール';
-- 書き方が違っても同じ値を同じとし、16px と 1rem を違う値とする。typography は、5 つの項目の値の組とする。
CREATE TABLE 値の列(側 INTEGER, 組 INTEGER, 名 TEXT, i INTEGER, キー TEXT, v TEXT, 型 TEXT);
INSERT INTO 値の列 SELECT 側, g.key, json_extract(t.value, '$[0]'), t.key, NULL, t.value -> '$[1]', json_extract(t.value, '$[1].type')
  FROM 読んだ, json_each('["colors","typography","rounded","spacing"]') g, json_each(j, '$.状態.' || g.value) t;
INSERT INTO 値の列 SELECT 側, 4, json_extract(t.value, '$[0]'), t.key, p.key, p.value -> '$[1]', json_extract(p.value, '$[1].type')
  FROM 読んだ, json_each(j, '$.状態.components') t, json_each(t.value, '$[1]') p;
CREATE VIEW 値の形(側, 組, 名, i, キー, v) AS SELECT 側, 組, 名, i, キー, CASE 型 WHEN 'color' THEN 'color:' || lower(v ->> '$.hex') WHEN 'dimension' THEN 'dimension:' || (v ->> '$.value') || (v ->> '$.unit')
    WHEN 'typography' THEN (SELECT 'typography:' || group_concat(k.value || '=' || CASE v ->> ('$.' || k.value || '.type') WHEN 'dimension' THEN 'dimension:' || (v ->> ('$.' || k.value || '.value')) || (v ->> ('$.' || k.value || '.unit')) ELSE 'raw:' || ifnull(v ->> ('$.' || k.value), 'undefined') END, ',' ORDER BY k.key)
      FROM json_each('["fontFamily","fontSize","fontWeight","lineHeight","letterSpacing"]') k)
    ELSE 'raw:' || (v ->> '$') END FROM 値の列;
CREATE TABLE トークン(側 INTEGER, 組 INTEGER, 名 TEXT, i INTEGER, v TEXT);
INSERT INTO トークン SELECT 側, 組, 名, i, v FROM 値の形 WHERE 組 < 4;
-- 部品の値は、キーを追加したか消したことも見つけるため、キーと値の組の全部を 1 つの字にする。
INSERT INTO トークン SELECT 側, 4, json_extract(t.value, '$[0]'), t.key, (SELECT json_group_array(json_array(キー, v) ORDER BY キー) FROM 値の形 f WHERE f.側 = r.側 AND 組 = 4 AND 名 = json_extract(t.value, '$[0]')) FROM 読んだ r, json_each(j, '$.状態.components') t;
CREATE INDEX トークンの名 ON トークン(側, 組, 名);
CREATE INDEX トークンの値 ON トークン(側, 組, v);
CREATE VIEW 道の字(組, 頭) AS VALUES (0, 'colors.'), (1, 'typography.'), (2, 'rounded.'), (3, 'spacing.'), (4, 'components.');
CREATE VIEW 違反(順, a, b, c, kind, path, existing) AS
  SELECT 0, r.側, r.組, r.i, 'ルールの文書のトークンの値がない', 頭 || r.名, NULL FROM トークン r JOIN 道の字 USING (組) WHERE r.側 > 1 AND r.組 < 4 AND NOT EXISTS(SELECT 1 FROM トークン d WHERE d.側 = 0 AND d.組 = r.組 AND d.v = r.v)
      AND NOT EXISTS(SELECT 1 FROM json_each(分ける(全文((SELECT 値 FROM 値 WHERE 名前 = 'draft')), '\n')) l WHERE l.value GLOB '- 採らなかった決まり:*' AND instr(l.value, 頭 || r.名) > 0)
  UNION ALL SELECT 1, 0, 0, e.i, iif(d.v IS NULL, '既にある部品がない', '既にある部品の値が変わった'), 頭 || e.名, NULL FROM トークン e JOIN 道の字 USING (組) LEFT JOIN トークン d ON d.側 = 0 AND d.組 = 4 AND d.名 = e.名 WHERE e.側 = 1 AND e.組 = 4 AND d.v IS NOT e.v
  UNION ALL SELECT 2, r.側, 0, r.i, iif(d.v IS NULL, 'ルールの文書の部品を追加していない', '追加した部品の値がルールの文書と違う'), 頭 || r.名, NULL FROM トークン r JOIN 道の字 USING (組) LEFT JOIN トークン d ON d.側 = 0 AND d.組 = 4 AND d.名 = r.名
    WHERE r.側 > 1 AND r.組 = 4 AND d.v IS NOT r.v AND NOT EXISTS(SELECT 1 FROM トークン e WHERE e.側 = 1 AND e.組 = 4 AND e.名 = r.名)
  UNION ALL SELECT 3, d.組, d.i, 0, '既にあるトークンの値が変わった', 頭 || d.名, NULL FROM トークン d JOIN 道の字 USING (組) JOIN トークン e ON e.側 = 1 AND e.組 = d.組 AND e.名 = d.名 WHERE d.側 = 0 AND d.組 < 4 AND e.v <> d.v
  UNION ALL SELECT 3, d.組, d.i, 0, '既にあるトークンと同じ値の新しい名前', 頭 || d.名, 頭 || (SELECT e.名 FROM トークン e WHERE e.側 = 1 AND e.組 = d.組 AND e.v = d.v ORDER BY e.i DESC LIMIT 1) FROM トークン d JOIN 道の字 USING (組)
    WHERE d.側 = 0 AND d.組 < 4 AND NOT EXISTS(SELECT 1 FROM トークン e WHERE e.側 = 1 AND e.組 = d.組 AND e.名 = d.名) AND EXISTS(SELECT 1 FROM トークン e WHERE e.側 = 1 AND e.組 = d.組 AND e.v = d.v);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '呼び出しの誤り: ' || t, iif(具, '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。', '引数と、引数のファイルが読めるかを確かめてから、もう一度実行する。'), iif(具, 8, 2) FROM (
    SELECT '知らない引数: ' || CASE WHEN 名前 = '余り' THEN 値 ELSE 名前 END AS t, 0 AS 具 FROM 値 WHERE NOT regexp('^(tools|draft|existing|rule\d*|スキルのフォルダ)$', 名前)
    UNION ALL SELECT 'tools と draft の 2 つが要る', 0 WHERE NOT EXISTS(SELECT 1 FROM ファイル WHERE 名前 = '下書き')
    UNION ALL SELECT json_extract(j, '$.誤り'), ifnull(json_extract(j, '$.読めない'), 0) FROM 読んだ WHERE 側 < 2 AND json_extract(j, '$.誤り') IS NOT NULL);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(json_object('violations', json((SELECT json_group_array(json(iif(existing IS NULL, json_object('kind', kind, 'path', path), json_object('kind', kind, 'path', path, 'existing', existing))) ORDER BY 順, a, b, c) FROM 違反))) || '')
  UNION ALL SELECT '終了', EXISTS(SELECT 1 FROM 違反);
-- ■ check-written-files.sql
-- 目的: 書いた DESIGN.md を確かめる。ファイルを書くツールに掛かる hook は、スクリプトが書くファイルには動かないので、hook の検査 checkLinks(.md のリンク先のファイルがある)と checkBannedWords(.md が禁止語の辞書の語を持たない)と同じ中身を確かめる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-written-files.sql --事実 tool-facts.mjs 書いた:="<書いたファイルのパス>"。環境変数 TEXTLINT_JS(textlint.js のパス)と TEXTLINT_DIR(.textlintrc.json と、禁止語の辞書の ai-words-dict.json か banned-words.sql のフォルダ)を決めないときは、禁止語の確かめを飛ばし、理由を出す
-- 書くもの: なし(標準出力に「書いたファイルの確かめ:」と「禁止語の確かめ:」の 2 行)
-- 終了コード: 0 は合格(禁止語の確かめを飛ばしたときも 0)。1 は合わない。2 は呼び出しの誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数(f) AS SELECT ifnull((SELECT つなぐ('', 値) FROM 値 WHERE 名前 = '書いた' AND 値 <> ''), '');
-- Markdown のリンクの先のうち、「#」の後ろを除いて、空と URL と絶対パスを除いた物。%XX は字に戻す(区切りの字の %XX は、そのまま残す)。
CREATE TABLE 先(i INTEGER, 元 TEXT, 道 TEXT, 残り TEXT);
INSERT INTO 先 SELECT key, value, substr(value, 1, instr(value || '#', '#') - 1), substr(value, 1, instr(value || '#', '#') - 1)
  FROM 引数, json_each(全部の語('\[[^\]]*\]\(([^)\s]+)\)', 全文(f))) WHERE f GLOB '*.md' AND 在るか(f);
DELETE FROM 先 WHERE 道 = '' OR 道 GLOB '/*' OR regexp('^[A-Za-z]+:', 道);
UPDATE 先 SET 道 = (WITH RECURSIVE d(n, s) AS (SELECT 0, 残り UNION ALL SELECT n + 1, replace(s, w.value, CAST(unhex(replace(w.value, '%', '')) AS TEXT)) FROM d, json_each(全部の語('((?:%(?!2[346BbCcFf]|3[ABDFabdf]|40)[0-9A-Fa-f]{2})+)', 残り)) w WHERE w.key = d.n)
  SELECT s FROM d ORDER BY n DESC LIMIT 1) WHERE 道 LIKE '%\%%' ESCAPE '\';
CREATE VIEW 切れた(i, 元) AS SELECT i, 元 FROM 先, 引数 WHERE NOT 在るか(つなぐ(親(f), 道));
CREATE VIEW 飛ばす(理由) AS SELECT CASE
    WHEN js = '' THEN '環境変数 TEXTLINT_JS(textlint.js のパス)を決めていない'
    WHEN dir = '' THEN '環境変数 TEXTLINT_DIR(.textlintrc.json と、ai-words-dict.json か banned-words.sql を置くフォルダ)を決めていない'
    WHEN NOT 在るか(js) THEN 'textlint がない(' || js || ')'
    WHEN NOT 在るか(道(dir, '.textlintrc.json')) THEN '.textlintrc.json がない(' || 道(dir, '.textlintrc.json') || ')'
    WHEN NOT 在るか(道(dir, 'ai-words-dict.json')) AND NOT 在るか(道(dir, 'banned-words.sql')) THEN '禁止語の辞書がない(' || 道(dir, 'ai-words-dict.json') || ' か ' || 道(dir, 'banned-words.sql') || ')' END
  FROM (SELECT json_extract(中身, '$.js') AS js, json_extract(中身, '$.dir') AS dir FROM ファイル WHERE 名前 = 'textlintの場所');
CREATE VIEW 外れ(順, t) AS
  SELECT 0, '書く先のファイルがある」に合わない(ファイルがない)' FROM 引数 WHERE NOT 在るか(f)
  UNION ALL SELECT 1, 'checkLinks」に合わない(リンク先のファイルがない: ' || (SELECT group_concat(元, '、' ORDER BY i) FROM 切れた) || ')' WHERE EXISTS(SELECT 1 FROM 切れた)
  UNION ALL SELECT 2, 'checkBannedWords」に合わない(' || iif(json_extract(中身, '$.出力') = '', 'textlint が結果を出さずに終わった', (SELECT group_concat(value, ' / ' ORDER BY key) FROM json_each(分ける(json_extract(中身, '$.出力'), '\n')) WHERE key < 3)) || ')'
    FROM ファイル WHERE 名前 = '禁止語' AND json_extract(中身, '$.出力') IS NOT NULL AND json_extract(中身, '$.終了') IS NOT 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '書いたファイルのパスが渡されていない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/check-written-files.sql" --事実 tool-facts.mjs 書いた:="<書いたファイルのパス>" の形で、もう一度実行する。', 2 FROM 引数 WHERE f = ''
  UNION ALL SELECT 'ファイル', (SELECT group_concat(f || ' の検査「' || t, '。' ORDER BY 順) FROM 外れ) || '。', '指摘のファイルのパスと検査の名前を、スキルを直す人に伝え、スキルを直してから、もう一度実行する。', 1 FROM 引数 WHERE f <> '' AND EXISTS(SELECT 1 FROM 外れ);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('書いたファイルの確かめ: 合格(1 ファイル)', '禁止語の確かめ: ' || CASE
    WHEN f NOT GLOB '*.md' THEN '対象なし(.md のファイルがない)' WHEN 理由 IS NOT NULL THEN '飛ばした(' || 理由 || ')' ELSE '通った' END) FROM 引数, 飛ばす;
-- ■ classify-contrast-findings.sql
-- 目的: design.md lint --format json の結果のうち contrast-ratio の warning を、半透明の背景で重ねると 4.5:1 以上のもの(translucent)、既にある DESIGN.md と同じもの(existing)、ルールの文書と同じもの(rule-document)、ほかのもの(new)に分け、errors が 0 で new が 0 件かを JSON の 1 行で出す。npm もネットワークも使わない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/classify-contrast-findings.sql draft=<下書きの lint の JSON> backdrop:=<重ねる背景の色 #RRGGBB> [existing=<既にある DESIGN.md の lint の JSON>] [rule=<ルールの文書の lint の JSON> rule2=… ]
-- 書くもの: 標準出力に JSON の 1 行(errors は下書きの summary.errors、counts は分け方ごとの件数、items は warning ごとの path、message、category、compositeRatio(半透明の色を重ねて出し直した比。半透明の色がないときは null)、pass は合格か)
-- 終了コード: 0 は合格(errors が 0 で、new が 0 件)。1 は不合格。2 は呼び出しの誤りか、JSON を読めない
CREATE TABLE 要る入力(名前 TEXT);
-- 読んだ lint の JSON。順は、下書き、既にある DESIGN.md、ルールの文書の順。
CREATE VIEW 入力(順, 名) AS
  SELECT CASE WHEN 名前 = 'draftのパス' THEN 0 WHEN 名前 = 'existingのパス' THEN 1 ELSE 2 END, substr(名前, 1, length(名前) - 3)
  FROM 値 WHERE 名前 IN ('draftのパス', 'existingのパス') OR regexp('^rule\d*のパス$', 名前);
CREATE TABLE lint(順 INTEGER, 名 TEXT, j TEXT, 読めない TEXT);
INSERT INTO lint SELECT i.順, i.名, f.中身, CASE
    WHEN e.値 IS NOT NULL THEN e.値
    WHEN ifnull(json_type(f.中身, '$.findings'), '') <> 'array' OR ifnull(json_type(f.中身, '$.summary.errors'), '') NOT IN ('integer', 'real')
      THEN 'lint の JSON でない: ' || (SELECT 値 FROM 値 WHERE 名前 = i.名 || 'のパス') END
  FROM 入力 i LEFT JOIN ファイル f ON f.名前 = i.名 LEFT JOIN 値 e ON e.名前 = i.名 || 'の誤り';
-- 重ねる背景の色。半透明の色を重ねても見える色が 1 つに決まるように、不透明の色だけを受ける。
-- backdrop の代わりに DESIGN.md の下書きの道(下書き)を渡したときは、colors の surface の不透明の色、なければ白とする。
CREATE VIEW 背景(c) AS SELECT lower(値) FROM 値 WHERE 名前 = 'backdrop'
  UNION ALL SELECT lower(ifnull(json_extract(全部の語('\n[ \t]+surface:[ \t]*["'']?(#[0-9A-Fa-f]{6})["'']?[ \t]*(?=\n|$)', ifnull(json_extract(全部の語('\n(colors:\n(?:[ \t]+.*\n?)*)', substr(t, 4, instr(substr(t, 4), char(10) || '---'))), '$[0]'), '')), '$[0]'), '#FFFFFF')) FROM (SELECT iif(substr(全文(値), 1, 4) = '---' || char(10), 全文(値), '') AS t FROM 値 WHERE 名前 = '下書き');
CREATE TABLE 指摘(順 INTEGER, i INTEGER, path TEXT, message TEXT);
INSERT INTO 指摘 SELECT l.順, f.key, json_extract(f.value, '$.path'), json_extract(f.value, '$.message')
  FROM lint l, json_each(l.j, '$.findings') f WHERE l.読めない IS NULL AND json_extract(f.value, '$.rule') = 'contrast-ratio';
-- パッケージの message の textColor と backgroundColor の色。6 桁の色と、あれば 2 桁の透明度。
CREATE TABLE 色(i INTEGER, どれ TEXT, h TEXT);
INSERT INTO 色 SELECT i, k.column1, json_extract(全部の語(k.column2, lower(message)), '$[0]')
  FROM 指摘, (VALUES ('text', 'textcolor \((#[0-9a-f]+)\) on backgroundcolor \((?:#[0-9a-f]+)\)'), ('bg', 'textcolor \((?:#[0-9a-f]+)\) on backgroundcolor \((#[0-9a-f]+)\)')) k
  WHERE 順 = 0 AND message IS NOT NULL;
CREATE VIEW 値の色(i, どれ, r, g, b, a) AS
  SELECT i, どれ,
    (instr('0123456789abcdef', substr(h, 2, 1)) - 1) * 16 + instr('0123456789abcdef', substr(h, 3, 1)) - 1,
    (instr('0123456789abcdef', substr(h, 4, 1)) - 1) * 16 + instr('0123456789abcdef', substr(h, 5, 1)) - 1,
    (instr('0123456789abcdef', substr(h, 6, 1)) - 1) * 16 + instr('0123456789abcdef', substr(h, 7, 1)) - 1,
    CASE WHEN length(h) = 9 THEN ((instr('0123456789abcdef', substr(h, 8, 1)) - 1) * 16 + instr('0123456789abcdef', substr(h, 9, 1)) - 1) / 255.0 ELSE 1 END
  FROM (SELECT i, どれ, h FROM 色 UNION ALL SELECT -1, 'back', c FROM 背景)
  WHERE regexp('^#[0-9a-f]{6}([0-9a-f]{2})?$', h);
-- 半透明の背景を決まった背景に重ね、その上に文字の色を重ねる。
CREATE VIEW 下(i, r, g, b) AS SELECT x.i, x.r * x.a + k.r * (1 - x.a), x.g * x.a + k.g * (1 - x.a), x.b * x.a + k.b * (1 - x.a)
  FROM 値の色 x, 値の色 k WHERE x.どれ = 'bg' AND k.どれ = 'back';
-- WCAG の相対輝度と比
CREATE VIEW 面(i, side, r, g, b) AS
  SELECT i, 0, r, g, b FROM 下
  UNION ALL SELECT t.i, 1, t.r * t.a + u.r * (1 - t.a), t.g * t.a + u.g * (1 - t.a), t.b * t.a + u.b * (1 - t.a) FROM 値の色 t JOIN 下 u ON u.i = t.i WHERE t.どれ = 'text';
CREATE VIEW 輝度(i, side, l) AS SELECT i, side,
  0.2126 * CASE WHEN r / 255.0 <= 0.03928 THEN r / 255.0 / 12.92 ELSE pow((r / 255.0 + 0.055) / 1.055, 2.4) END
  + 0.7152 * CASE WHEN g / 255.0 <= 0.03928 THEN g / 255.0 / 12.92 ELSE pow((g / 255.0 + 0.055) / 1.055, 2.4) END
  + 0.0722 * CASE WHEN b / 255.0 <= 0.03928 THEN b / 255.0 / 12.92 ELSE pow((b / 255.0 + 0.055) / 1.055, 2.4) END
  FROM 面;
CREATE TABLE 比(i INTEGER PRIMARY KEY, v REAL);
INSERT INTO 比 SELECT t.i, floor((max(t.l, u.l) + 0.05) / (min(t.l, u.l) + 0.05) * 100 + 0.5) / 100.0
  FROM 輝度 t JOIN 輝度 u ON u.i = t.i AND u.side = 0 WHERE t.side = 1
    AND EXISTS(SELECT 1 FROM 値の色 x JOIN 値の色 y ON y.i = x.i WHERE x.i = t.i AND x.どれ = 'bg' AND y.どれ = 'text' AND (x.a < 1 OR y.a < 1));
-- パッケージが重ねずに出した誤った warning を先に分け、path と message が同じ警告を持つ出どころで分ける。
CREATE VIEW 分けた(i, path, message, category, ratio) AS
  SELECT f.i, f.path, f.message, CASE
      WHEN p.v >= 4.5 THEN 'translucent'
      WHEN EXISTS(SELECT 1 FROM 指摘 o WHERE o.順 = 1 AND o.path IS f.path AND o.message IS f.message) THEN 'existing'
      WHEN EXISTS(SELECT 1 FROM 指摘 o WHERE o.順 = 2 AND o.path IS f.path AND o.message IS f.message) THEN 'rule-document'
      ELSE 'new' END,
    CASE WHEN p.v = CAST(p.v AS INTEGER) THEN CAST(p.v AS INTEGER) ELSE p.v END
  FROM 指摘 f LEFT JOIN 比 p ON p.i = f.i WHERE f.順 = 0;
CREATE VIEW 数(errors, new) AS SELECT (SELECT json_extract(j, '$.summary.errors') FROM lint WHERE 順 = 0), (SELECT count(*) FROM 分けた WHERE category = 'new');
CREATE VIEW 呼び出し(t) AS
  SELECT '知らない引数: ' || 値 FROM 値 WHERE 名前 = '余り'
  UNION ALL SELECT 'draft と backdrop の 2 つが要る' WHERE NOT EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'draftのパス') OR ifnull((SELECT c FROM 背景), '') = ''
  UNION ALL SELECT 読めない FROM (SELECT 読めない FROM lint WHERE 読めない IS NOT NULL ORDER BY 順, 名)
  UNION ALL SELECT '重ねる背景の色が #RRGGBB でない: ' || 値 FROM 値 WHERE 名前 = 'backdrop' AND NOT EXISTS(SELECT 1 FROM 値の色 WHERE どれ = 'back' AND a >= 1);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: ' || t, 'lint の JSON のファイルが design.md lint --format json の出力かと、backdrop が #RRGGBB の色かを確かめてから、もう一度実行する。', 2 FROM 呼び出し;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(json_object(
      'errors', errors,
      'counts', json_object('translucent', (SELECT count(*) FROM 分けた WHERE category = 'translucent'), 'existing', (SELECT count(*) FROM 分けた WHERE category = 'existing'),
        'rule-document', (SELECT count(*) FROM 分けた WHERE category = 'rule-document'), 'new', new),
      'items', json((SELECT json_group_array(json_object('path', path, 'message', message, 'category', category, 'compositeRatio', ratio) ORDER BY i) FROM 分けた)),
      'pass', json(CASE WHEN errors = 0 AND new = 0 THEN 'true' ELSE 'false' END)) || '') FROM 数
  UNION ALL SELECT '終了', CASE WHEN errors = 0 AND new = 0 THEN 0 ELSE 1 END FROM 数;
-- ■ decide-input.sql
-- step 2-1: プロジェクトのフォルダ(依頼の文面にある、実在するフォルダの絶対パスのうち最初のもの。なければ作業フォルダから上へたどって .git のあるフォルダ。それもなければ作業フォルダ)と、結果のフォルダと、作った日時を決めて、JSON の 1 行で出す。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/decide-input.sql 作業:=<作業のフォルダ> 依頼:=<依頼の文面> [日時:=<YYYY-MM-DDTHH:MM。テストのときだけ>]
-- 終了コード: 0 は決めた。1 はプロジェクトのフォルダがフォルダでない。2 は呼び出しの誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW a AS SELECT
  (SELECT 値 FROM 値 WHERE 名前 = '作業') AS work,
  (SELECT 値 FROM 値 WHERE 名前 = '依頼') AS req,
  ifnull(nullif((SELECT 値 FROM 値 WHERE 名前 = '日時'), ''), '') AS given;
-- 依頼の文のパスは、空白か、日本語の括弧か、句読点で終わる。文の終わりの記号は、パスの一部として読まない
CREATE VIEW 依頼の道(n, p) AS SELECT key, rtrim(value, '.:;') FROM a, json_each(全部の語('/[^\s"''`「」()、。,]+', ifnull(req, '')));
-- git の作業の木は、リンクをたどった実体の道で、.git/HEAD か .git のファイルを持つ。.git の中にいるときは、作業の木にしない
CREATE VIEW 上(d, 段) AS WITH RECURSIVE t(d, 段) AS (
  SELECT 実体(解く(work)), 0 FROM a WHERE work IS NOT NULL AND フォルダか(解く(work)) AND NOT regexp('/\.git(/|$)', 実体(解く(work)))
  UNION ALL SELECT 親(d), 段 + 1 FROM t WHERE 親(d) <> d)
  SELECT d, 段 FROM t;
CREATE VIEW 決めた(abs) AS SELECT 解く(coalesce(
  (SELECT p FROM 依頼の道 WHERE p <> '' AND フォルダか(p) ORDER BY n LIMIT 1),
  (SELECT d FROM 上 WHERE 在るか(つなぐ(d, '.git/HEAD')) OR ファイルか(つなぐ(d, '.git')) ORDER BY 段 LIMIT 1),
  (SELECT work FROM a))) FROM a;
CREATE VIEW 出力(p, at) AS SELECT replace(abs, '\', '/'), datetime(coalesce(nullif(given, ''), datetime('now', 'localtime'))) FROM 決めた, a;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/まとめ.sql/decide-input.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/decide-input.sql" 作業:="<作業フォルダ>" 依頼:="<依頼の文面>" の形で、もう一度実行する。', 2 FROM a
    WHERE work IS NULL OR req IS NULL OR EXISTS(SELECT 1 FROM 値 WHERE 名前 NOT IN ('作業', '依頼', '日時', 'スキルのフォルダ'))
  UNION ALL SELECT '引数', 'プロジェクトのフォルダを決められない。', '決定の記録を持つプロジェクトのフォルダの絶対パスを依頼の文に書いて、もう一度依頼する。', 1 FROM 決めた, a
    WHERE work IS NOT NULL AND req IS NOT NULL AND NOT フォルダか(abs);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(json_object(
  'プロジェクトのフォルダ', p,
  '結果のフォルダ', p || '/design-system-results/' || strftime('%Y-%m-%d-%H%M', at),
  '作った日時', strftime('%Y-%m-%d %H:%M', at)) || '') FROM 出力;
-- ■ design-document.sql
-- 目的: DESIGN.md の文を、front matter、節(## )、規則の塊(### )の行と、front matter のトークンに分けた表にする。ほかの決まりが「-- 先に:」で読み、表「文書」に文を 1 行入れると、残りの表が埋まる
-- 使い方: INSERT INTO 文書 VALUES('<どれ>', <全文>)
-- 書くもの: 表 文書の行(部は front か body。節は 0 が最初の「## 」の前、塊は 0 が節の最初の「### 」の前。見出しは、2 が「## 」、3 が「### 」、ほかは 0)、表 文書の節、表 文書のトークン(名は colors.primary の形。囲みの引用符と後ろの注を除いた値)
-- 終了コード: なし
CREATE TABLE 文書(どれ TEXT PRIMARY KEY, 文 TEXT);
CREATE TABLE 生の行(どれ TEXT, i INTEGER, l TEXT, 部 TEXT, 囲み TEXT, PRIMARY KEY (どれ, i));
CREATE TABLE 文書の節(どれ TEXT, 節 INTEGER, i INTEGER, 題 TEXT, PRIMARY KEY (どれ, 節));
CREATE TABLE 文書の行(どれ TEXT, i INTEGER, l TEXT, 部 TEXT, 見出し INTEGER, 節 INTEGER, 塊 INTEGER, 番号 TEXT, PRIMARY KEY (どれ, i));
CREATE TABLE キー(どれ TEXT, i INTEGER, 深さ INTEGER, キー TEXT, 値 TEXT, 名 TEXT, 上 INTEGER, PRIMARY KEY (どれ, i));
CREATE INDEX キーの上 ON キー(どれ, 上);
CREATE VIEW 文書のトークン(どれ, i, 名, 値, 行) AS SELECT k.どれ, k.i, k.名, k.値, 刈る(l) FROM キー k JOIN 生の行 USING (どれ, i) WHERE k.値 <> '' AND regexp('^(colors|typography|rounded|spacing|components)\.', k.名);
CREATE TRIGGER 文書を分ける AFTER INSERT ON 文書 WHEN NEW.文 IS NOT NULL BEGIN
  -- 先頭の BOM と CRLF と、末尾の改行 1 つを除く。
  INSERT INTO 生の行 SELECT NEW.どれ, key, value, 'body', NULL FROM json_each(分ける(replace(CASE WHEN substr(NEW.文, 1, 1) = char(65279) THEN substr(NEW.文, 2) ELSE NEW.文 END, char(13, 10), char(10)), '\n'));
  DELETE FROM 生の行 WHERE どれ = NEW.どれ AND l = '' AND i = (SELECT max(i) FROM 生の行 WHERE どれ = NEW.どれ);
  UPDATE 生の行 SET 部 = CASE WHEN i = 0 OR i = e THEN '---' ELSE 'front' END FROM (SELECT min(i) AS e FROM 生の行 WHERE どれ = NEW.どれ AND i > 0 AND 刈る(l) = '---')
    WHERE どれ = NEW.どれ AND i <= e AND 刈る((SELECT l FROM 生の行 WHERE どれ = NEW.どれ AND i = 0)) = '---';
  -- コードブロックの中の見出しを数えないように、囲みの行の後ろの状態(開いた囲みの字。閉じたら空)を、囲みの行だけをたどって決める。
  UPDATE 生の行 SET 囲み = c FROM (WITH RECURSIVE f(n, i, c) AS (SELECT row_number() OVER (ORDER BY i), i, substr(ltrim(刈る(l)), 1, 1) FROM 生の行 WHERE どれ = NEW.どれ AND 部 = 'body' AND regexp('^\s*(```|~~~)', l)),
    s(n, i, c) AS (SELECT n, i, c FROM f WHERE n = 1 UNION ALL SELECT f.n, f.i, CASE WHEN s.c = '' THEN f.c WHEN s.c = f.c THEN '' ELSE s.c END FROM s JOIN f ON f.n = s.n + 1) SELECT i AS j, c FROM s) WHERE どれ = NEW.どれ AND i = j;
  INSERT INTO 文書の行 SELECT どれ, i, l, 部, 見出し, sum(見出し = 2) OVER (ORDER BY i), sum(見出し = 3) OVER (PARTITION BY 節 ORDER BY i), CASE WHEN 見出し = 3 THEN json_extract(全部の語('^###\s+(\S+?-\d{2,}): ', l), '$[0]') END
    FROM (SELECT *, sum(見出し = 2) OVER (ORDER BY i) AS 節 FROM (SELECT *, CASE WHEN 部 <> 'body' OR ifnull((SELECT b.囲み FROM 生の行 b WHERE b.どれ = a.どれ AND b.i = a.j), '') <> '' THEN 0
      WHEN regexp('^##\s+\S', l) THEN 2 WHEN regexp('^###\s', l) THEN 3 ELSE 0 END AS 見出し FROM (SELECT *, max(CASE WHEN 囲み IS NOT NULL THEN i END) OVER (ORDER BY i) AS j FROM 生の行 WHERE どれ = NEW.どれ) a));
  INSERT INTO 文書の節 SELECT どれ, 節, i, json_extract(全部の語('^##\s+(.+?)\s*$', l), '$[0]') FROM 文書の行 WHERE どれ = NEW.どれ AND 見出し = 2;
  INSERT INTO キー SELECT どれ, i, length(l) - length(ltrim(l, ' ')), json_extract(全部の語('^ *(?:"[^"]*"|''[^'']*''|[^\s:#-][^:]*):(?:\s+(.*))?$', l), '$[0]'), NULL, NULL, NULL
    FROM 生の行 WHERE どれ = NEW.どれ AND 部 = 'front' AND regexp('^ *("[^"]*"|''[^'']*''|[^\s:#-][^:]*):(\s+(.*))?$', l);
  UPDATE キー SET 値 = 刈る(CASE WHEN キー = l AND NOT regexp(':\s', l) THEN '' ELSE キー END), キー = 刈る(json_extract(全部の語('^ *("[^"]*"|''[^'']*''|[^\s:#-][^:]*):(?:\s|$)', l), '$[0]')) FROM 生の行 r WHERE r.どれ = キー.どれ AND r.i = キー.i AND キー.どれ = NEW.どれ;
  UPDATE キー SET キー = 刈る(CASE WHEN substr(キー, 1, 1) IN ('"', '''') THEN substr(キー, 2, length(キー) - 2) ELSE キー END), 値 = CASE WHEN regexp('^"[^"]*"', 値) THEN json_extract(全部の語('^"([^"]*)"', 値), '$[0]') WHEN regexp('^''[^'']*''', 値) THEN json_extract(全部の語('^''([^'']*)''', 値), '$[0]') ELSE json_extract(全部の語('^([\s\S]*?)(?:\s+#.*)?$', 値), '$[0]') END WHERE どれ = NEW.どれ;
  UPDATE キー SET 上 = (SELECT p.i FROM キー p WHERE p.どれ = キー.どれ AND p.i < キー.i AND p.深さ < キー.深さ ORDER BY p.i DESC LIMIT 1) WHERE どれ = NEW.どれ;
  UPDATE キー SET 名 = n FROM (WITH RECURSIVE t(i, n) AS (SELECT i, キー FROM キー WHERE どれ = NEW.どれ AND 上 IS NULL UNION ALL SELECT k.i, t.n || '.' || k.キー FROM t JOIN キー k ON k.どれ = NEW.どれ AND k.上 = t.i) SELECT i AS j, n FROM t) WHERE どれ = NEW.どれ AND i = j;
END;
-- ■ front matterの形の確かめ.sql
-- DESIGN.md の front matter が読めない理由を決める。build-html.mjs の readDesign が、読み取る前は「ある」、読み取ったあとは「型」(読んだ値の型の名前)を渡す。出す物「読めない」は、理由の文か null。中止の文は、共通の 決まり/まとめ.sql/DESIGN.mdの形の確かめ.sql が組む
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
SELECT '読めない', json_quote(CASE
  WHEN NOT 中身 ->> '$."ある"' THEN 'DESIGN.md が front matter を持たない'
  WHEN 中身 ->> '$."型"' <> 'object' THEN 'front matter がキーと値の対応でない' END)
FROM ファイル WHERE 名前 = '事実';
-- ■ show-result.sql
-- 成果物の表示を出す。spec は npm の新しい版の仕様の確かめの結果、result は DESIGN.md とデザインシステムの HTML の作成の結果。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/show-result.sql mode:=spec latest:=<版> form-version:=<版> differs:=<true|false>
--         node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/show-result.sql mode:=result status:=<書く|変更なし> design:=<DESIGN.md> html:=<HTML> excluded:=<件数> [banned-line:=<禁止語の確かめの行>]
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'mode'), '') AS mode,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'latest'), '') AS latest,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'form-version'), '') AS form,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'differs'), '') AS differs,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'status'), '') AS status,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'design'), '') AS design,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'html'), '') AS html,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'excluded'), '') AS excluded,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'banned-line'), '') AS banned;
CREATE VIEW 共通(cmd) AS SELECT 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/show-result.sql" ';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数 ' || 値 || ' を読めない。', 'assets/手順の進め方/結果の表示.md の形で、もう一度実行する。', 2 FROM 値 WHERE 名前 = '余り'
  UNION ALL SELECT '引数', 'spec の引数が足りない。', cmd || 'mode:=spec latest:=<最新版> form-version:=<形の版> differs:=<true|false> の形で、もう一度実行する。', 2 FROM v, 共通 WHERE mode = 'spec' AND (latest = '' OR form = '' OR differs NOT IN ('true', 'false'))
  UNION ALL SELECT '引数', '表示の 1 つ目の引数 mode が spec か result でない。', cmd || 'mode:=spec か mode:=result の形で、もう一度実行する。', 2 FROM v, 共通 WHERE mode NOT IN ('spec', 'result')
  UNION ALL SELECT '引数', 'status(書く か 変更なし)、design、html、excluded(件数)がそろっていない。', cmd || 'mode:=result status:=<書く|変更なし> design:="<DESIGN.md のパス>" html:="<HTML のパス>" excluded:=<件数> の形で、もう一度実行する。', 2 FROM v, 共通
    WHERE mode = 'result' AND (status NOT IN ('書く', '変更なし') OR design = '' OR html = '' OR NOT excluded REGEXP '^\d+$')
  UNION ALL SELECT design, design || ' を読めない。', 'DESIGN.md のパスを確かめてから、もう一度実行する。', 2 FROM v WHERE mode = 'result' AND 全文(design) IS NULL
  UNION ALL SELECT '引数', 'banned-line(決まり/まとめ.sql/check-written-files.sql の標準出力の「禁止語の確かめ:」で始まる行)がないか、決めた形でない。', '決まり/まとめ.sql/check-written-files.sql の標準出力の「禁止語の確かめ:」で始まる行を、1 字も変えずに banned-line:= に渡して、もう一度実行する。', 2 FROM v
    WHERE mode = 'result' AND status = '書く' AND NOT banned REGEXP '^禁止語の確かめ: (?:通った|飛ばした\(.+\)|対象なし\(.+\))$';
CREATE VIEW 規則(n) AS SELECT count(*) FROM v, json_each(分ける(全文(design), '\n')) AS l
  WHERE mode = 'result' AND l.value REGEXP '^### (Colors|Typography|Layout|Elevation|Shapes|Motion|Components|Accessibility)-\d{2,}: ' AND instr(l.value, '(消した規則)') = 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', CASE
    WHEN mode = 'spec' AND latest = form THEN '[]'
    WHEN mode = 'spec' AND differs = 'true' THEN json_array('npm の @google/design.md の新しい版 ' || latest || ' は、仕様が DESIGN.md の形を作った版 ' || form || ' と違います。' || form || ' のパッケージで検査して進めます。新しい版の仕様に合わせるには、スキルの更新が要ります。')
    WHEN mode = 'spec' THEN json_array('npm に @google/design.md の新しい版 ' || latest || ' がありますが、仕様は DESIGN.md の形を作った版 ' || form || ' と同じです。' || form || ' のまま進めます。')
    ELSE json_array(
      CASE WHEN status = '書く' THEN 'DESIGN.md を書きました。規則は ' || (SELECT n FROM 規則) || ' 件です。DESIGN.md: ' || design ELSE 'DESIGN.md は、決定の記録から変わる箇所がなく、書き換えませんでした。DESIGN.md: ' || design END,
      'デザインシステムの HTML: ' || html,
      'DESIGN.md に入れなかった決まり: ' || excluded || ' 件',
      CASE WHEN status = '書く' THEN banned ELSE '禁止語の確かめ: 対象なし(DESIGN.md を書き換えなかった)' END,
      '次は、checking-ui-against-design-md で、この DESIGN.md と画面を突き合わせできます。')
    END FROM v;
-- ■ write-outputs.sql
-- 一時フォルダの DESIGN.md の下書きを、プロジェクトの DESIGN.md と比べ(compare:=1)、承認のあとに書く(yes:=1)。同じ中身なら書かずに 3。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/write-outputs.sql from:=<一時フォルダ> design:=<DESIGN.md のパス> compare:=1(か yes:=1)
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'from'), '') AS dir,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'design'), '') AS design,
  EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'compare') AS compare,
  EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'yes') AS yes;
CREATE VIEW w AS SELECT v.*, dir || '/DESIGN.mdの下書き.md' AS src, 全文(dir || '/DESIGN.mdの下書き.md') AS draft FROM v;
CREATE VIEW x AS SELECT w.*, 在るか(design) AS found, ifnull(全文(design) = draft, 0) AS same FROM w;
CREATE VIEW 使い方(s) AS SELECT 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/write-outputs.sql" from:="<一時フォルダのパス>" design:="<DESIGN.md のパス>" compare:=1 か yes:=1 の形で、もう一度実行する。';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '知らない引数 ' || CASE WHEN 名前 = '余り' THEN 値 ELSE 名前 END || ' を渡した。', (SELECT s FROM 使い方), 2 FROM 値 WHERE 名前 NOT IN ('from', 'design', 'compare', 'yes', 'スキルのフォルダ')
  UNION ALL SELECT '引数', 'from、design と、compare か yes のどちらか 1 つがそろっていない。', (SELECT s FROM 使い方), 2 FROM v WHERE dir = '' OR design = '' OR compare = yes
  UNION ALL SELECT src, src || ' を読めない。', 'もう一度依頼する。DESIGN.md の下書きは、スキルが作り直す。', 2 FROM w WHERE draft IS NULL
  UNION ALL SELECT design, design || ' を読めない。', 'DESIGN.md の権限を確かめてから、もう一度依頼する。', 1 FROM x WHERE found AND 全文(design) IS NULL
  UNION ALL SELECT design, design || ' を書けない(書く先のフォルダがない)。', 'DESIGN.md の権限を確かめてから、もう一度依頼する。', 2 FROM x WHERE yes AND NOT same AND NOT フォルダか(親(design));
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', CASE WHEN yes AND NOT same THEN json_array(json_object('先', design, '中身', draft)) ELSE '[]' END FROM x
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', 'DESIGN.md の権限を確かめてから、もう一度依頼する。')
  UNION ALL SELECT '表示', json_array(json_object('書き換えの有無', CASE WHEN same THEN '変更なし' ELSE '書く' END, '上書きする DESIGN.md', CASE WHEN found AND NOT same THEN design END) || '') FROM x
  UNION ALL SELECT '終了', CASE WHEN same THEN '3' ELSE '0' END FROM x;
-- ■ デザインシステムを作るときの判定.sql
-- デザインシステムの HTML を作る途中の合否を決める。build-html.mjs が、入力「事実」に次のどれかの組を入れて流す
--   {"使いみち": [{役, 型}]}: 見本の画面のひな形の部品の使いみちと、固定の表で引いた値の型。固定の表にない役があれば問題(終了 2)
--   {"省いた型": 型}: front matter の omitted の型。出す物「省いたを読む」は、配列のときだけ true
--   {"色の使いみち": [[名, token]], "色の名前": [..], "決定のトークン": [..]}: 出す物「足りない色」は、DESIGN.md の colors にも決定の記録にもない [名, token]
--   {"作り": [{件数, 定義, 使わない, 取れた, 属性の数, 条件なしで取れた}]}: 出す物「保留の理由」は、作りの順の、保留の理由の文か null
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 事実 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '見本の画面のひな形', '見本の画面のひな形の部品の使いみち ' || (e.value ->> '役') || ' が、固定の表にない', '入力のファイルを確かめてから、もう一度実行する。', 2
  FROM 事実, json_each(j, '$."使いみち"') e WHERE e.value ->> '型' = 'undefined' ORDER BY e.key LIMIT 1;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '省いたを読む', json(iif(j ->> '$."省いた型"' = 'array', 'true', 'false')) FROM 事実
  UNION ALL SELECT '足りない色', (SELECT json_group_array(json(c.value) ORDER BY c.key) FROM json_each(j, '$."色の使いみち"') c
      WHERE c.value ->> 1 NOT IN (SELECT value FROM json_each(j, '$."色の名前"'))
        AND NOT EXISTS (SELECT 1 FROM json_each(j, '$."決定のトークン"') d WHERE d.value IN (c.value ->> 1, 'colors.' || (c.value ->> 1)))) FROM 事実
  UNION ALL SELECT '保留の理由', (SELECT json_group_array(CASE
        WHEN b.value ->> '件数' = 0 THEN '画面の見た目の現状調査結果.json にこの作りの部品がない'
        WHEN json_array_length(b.value, '$."定義"') > 0 AND NOT EXISTS (SELECT 1 FROM json_each(b.value, '$."定義"') x WHERE x.type <> 'false') THEN '外の CSS にしか定義のないクラスだけの作り'
        WHEN b.value ->> '使わない' OR b.value ->> '取れた' THEN NULL
        -- 属性の条件を外せば取り出せるときは、属性の条件が理由である
        WHEN b.value ->> '属性の数' > 0 AND b.value ->> '条件なしで取れた' THEN '作りの属性の条件に合う要素が引用にない'
        ELSE '引用から作りに当たる要素を取り出せない' END ORDER BY b.key) FROM json_each(j, '$."作り"') b) FROM 事実;
-- ■ 下書きの反映の確かめ.sql
-- 決定の記録の値、トークン、規則、消す規則、出典が、DESIGN.md の下書きに反映されているかを確かめる。build-design-md.mjs の unreflected が、ファイル「記録」と「下書き」に読み取った中身を渡し、出す物の「反映されない」に文の配列を返す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 列(元, 名, i, v) AS SELECT 名前, n.key, e.key, e.value FROM ファイル, json_each(中身) n, json_each(CASE WHEN n.type IN ('array', 'object') THEN n.value ELSE '[]' END) e;
CREATE TABLE 事(元 TEXT, 名 TEXT, i, v);
INSERT INTO 事 SELECT * FROM 列;
CREATE TABLE 今の値 AS SELECT v ->> '$[0]' AS 名, v ->> '$[1]' AS 値, v ->> '$[2]' AS そろえ FROM 事 WHERE 名 = 'tokens' AND 元 = '下書き';
CREATE INDEX 今の値の名 ON 今の値(名);
CREATE TABLE 決め AS SELECT i, v ->> 'id' AS id, v ->> 'token' AS t, coalesce(v ->> 'value', 'undefined') AS 値, v ->> 'そろえ' AS そろえ FROM 事 WHERE 名 = 'values' AND v ->> 'token' NOT GLOB 'elevation.*';
CREATE TABLE 塊 AS SELECT v ->> '$.id' AS id, v ->> '$.heading' AS 見出し, v -> '$.lines' AS 行 FROM 事 WHERE 名 = 'blocks';
CREATE INDEX 塊の番号 ON 塊(id);
CREATE TABLE 塊の行 AS SELECT 塊.id AS id, e.value AS 行 FROM 塊, json_each(塊.行) e;
CREATE INDEX 塊の行の番号 ON 塊の行(id, 行);
CREATE TABLE 言った(s TEXT);
INSERT INTO 言った SELECT 中身 ->> '$.said' FROM ファイル WHERE 名前 = '下書き';
CREATE TABLE 外(o INTEGER, i INTEGER, j INTEGER, m TEXT);
INSERT INTO 外 SELECT 1, i, 0, id || ': front matter の ' || t || ' が ' || 値 || ' でない(今の値: ' || coalesce((SELECT 値 FROM 今の値 WHERE 名 = 決め.t), 'なし') || ')'
  FROM 決め WHERE coalesce((SELECT そろえ FROM 今の値 WHERE 名 = 決め.t), '') IS NOT そろえ;
-- 部品のトークンは、部品の名前ごとに 1 回だけ確かめる
INSERT INTO 外 SELECT 2, i, 0, 'ルールの文書のトークン ' || 名 || '(' || 値 || ')が、下書きの front matter にも、組み立ての記録の名前の違いにも、ない'
  FROM (SELECT i, 名, 値, そろえ, CASE WHEN 名 GLOB 'components.?*.*' AND substr(名, 12, 1) <> '.' THEN substr(名, 12, instr(substr(名, 12), '.') - 1) END AS 部品
          FROM (SELECT i, v ->> 'name' AS 名, coalesce(v ->> 'value', 'undefined') AS 値, v ->> 'そろえ' AS そろえ FROM 事 WHERE 名 = 'tokens' AND 元 = '記録')) x, 言った
  WHERE 名 NOT IN (SELECT t FROM 決め)
    AND NOT EXISTS (SELECT 1 FROM 今の値 n WHERE n.名 = x.名 AND n.そろえ = x.そろえ)
    AND NOT instr(s, 名) AND NOT (部品 IS NOT NULL AND (instr(s, 'components.' || 部品) OR EXISTS (SELECT 1 FROM 今の値 n WHERE n.名 = x.名)));
CREATE TABLE 則 AS SELECT i, v ->> 'id' AS id, v ->> '対象が空' AS 空, v -> 'want' AS want FROM 事 WHERE 名 = 'rules';
INSERT INTO 外 SELECT 3, i, 0, '規則 ' || id || ' の塊が下書きにない' FROM 則 WHERE id NOT IN (SELECT id FROM 塊);
INSERT INTO 外 SELECT 3, i, 1, '規則 ' || 則.id || ' の見出しが決定の記録と違う' FROM 則 JOIN 塊 USING (id) WHERE 塊.見出し IS NOT (則.want ->> '$[0][0]');
INSERT INTO 外 SELECT 3, i, 2, '規則 ' || id || ' の決まりの対象が空なのに、下書きが「- 決まりの対象:」の行を持つ'
  FROM 則 WHERE 空 AND EXISTS (SELECT 1 FROM 塊の行 r WHERE r.id = 則.id AND r.行 GLOB '- 決まりの対象:*');
-- トークンと番号の由来の行は、組み立てが DESIGN.md に書かない行なので、比べない
INSERT INTO 外 SELECT 3, 則.i, 3 + w.key, '規則 ' || 則.id || ' の行「' || (w.value ->> '$[1]') || '」が下書きにない'
  FROM 則, json_each(則.want) w WHERE w.key > 0 AND 則.id IN (SELECT id FROM 塊) AND NOT regexp('^- (トークン|番号の由来): ', w.value ->> '$[0]')
    AND NOT EXISTS (SELECT 1 FROM 塊の行 r WHERE r.id = 則.id AND r.行 = w.value ->> '$[0]');
-- 消す規則は、番号を使い回さないように、見出しだけを「(消した規則)」で残す
INSERT INTO 外 SELECT 4, i, 0, '消す規則 ' || v || ' の見出しが「(消した規則)」でない' FROM 事 JOIN 塊 ON 塊.id = 事.v WHERE 名 = 'removed' AND NOT regexp('\(消した規則\)\s*$', 塊.見出し);
CREATE TABLE 出典 AS SELECT i, v ->> 'id' AS id, v ->> 'state' AS 状態, coalesce(v ->> 'version', 'undefined') AS 版,
  (SELECT r.v FROM 事 r WHERE r.名 = 'rows' AND instr(r.v, '- ' || (s.v ->> 'id') || ': ') = 1 ORDER BY r.i LIMIT 1) AS 行 FROM 事 s WHERE 名 = 'sources';
INSERT INTO 外 SELECT 5, i, 0, '出典 ' || id || ' の行が ## Sources にない' FROM 出典 WHERE 状態 IS NOT '作り直さない' AND 行 IS NULL;
INSERT INTO 外 SELECT 5, i, 0, '出典 ' || id || ' の version が ' || 版2 || ' でない'
  FROM (SELECT i, id, 行, CASE 状態 WHEN '決定の記録' THEN (SELECT 中身 ->> '$.recordSha' FROM ファイル WHERE 名前 = '記録') ELSE 版 END AS 版2 FROM 出典 WHERE 状態 IS NOT '作り直さない') WHERE 行 IS NOT NULL AND NOT instr(行, 'version: ' || 版2 || ')');
INSERT INTO 外 SELECT 6, i, 0, 'front matter に ' || v || ' がない' FROM 事 WHERE 名 = 'ない';
CREATE VIEW 出す物(名前, 中身) AS SELECT '反映されない', (SELECT json_group_array(m ORDER BY o, i, j) FROM 外);
-- ■ 下書きの形の見分け.sql
-- 既にある DESIGN.md が、前の版の形、front matter のトークンの形、文章の形のどれかを決める。build-design-md.mjs の formOf が、ファイル「事実」に行を読んだ結果(真偽)を渡す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
SELECT '形', json_quote(CASE
  WHEN 中身 ->> '$."前の版の節か規則"' THEN '前の版の形'
  WHEN NOT 中身 ->> '$."frontがある"' THEN '文章の形'
  -- 前の版の形の front matter は、sources か radii か配列の spacing を持つか、typography に書体か大きさを直接持つ
  WHEN 中身 ->> '$."前の版のキー"' OR 中身 ->> '$."配列のspacing"' OR (中身 ->> '$."typography"' AND 中身 ->> '$."書体か大きさ"') THEN '前の版の形'
  WHEN 中身 ->> '$."キーの行"' THEN 'front matter のトークンの形'
  ELSE '文章の形' END)
FROM ファイル WHERE 名前 = '事実';
-- ■ 下書きの組み立ての確かめ.sql
-- DESIGN.md の下書きの組み立てを止めるかを決める。build-design-md.mjs の build が、ファイル「事実」に、その位置でわかる事実だけを渡し、問題の 1 件目で止まる。渡さない事実の行は、問題にしない。字は、NUL と片方だけのサロゲートを私用領域の字に替えた物を受け取る
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE TABLE 事 AS SELECT
  中身 ->> '$."形の字"' AS 形, 中身 ->> '$."形は字"' AS 形は字, 中身 ->> '$."今の形"' AS 今の形,
  中身 ->> '$."記録のsha"' AS 記録のsha, 中身 ->> '$."今のsha"' AS 今のsha,
  中身 ->> '$."雛形を使う"' AS 雛形を使う, 中身 ->> '$."雛形を読めた"' AS 雛形を読めた,
  中身 ->> '$."規則"' AS 規則, 中身 ->> '$."由来"' AS 由来,
  中身 ->> '$."雛形の行がある"' AS 雛形の行がある, 中身 ->> '$."雛形の場所"' AS 雛形の場所, 中身 ->> '$."雛形の版"' AS 雛形の版,
  中身 ->> '$."作り直し"' AS 作り直し,
  中身 ->> '$."一覧"' AS 一覧, 中身 ->> '$."一覧の終了"' AS 一覧の終了, 中身 -> '$."一覧の外れ"' AS 一覧の外れ
FROM ファイル WHERE 名前 = '事実';
-- 順は、2 つ以上に当たる入力で、先の確かめの文で止まるための順
-- 雛形の一覧が形に合わないときの文。場所は、呼ぶ側が投げる Error の文で、理由は、それを包んだ止まる文
CREATE VIEW 一覧の文 AS SELECT 一覧 || ' が、形のファイルと合わない(' || ifnull((SELECT group_concat(value, '。' ORDER BY key) FROM json_each(一覧の外れ) WHERE key < 5), '') || ')。' AS 文 FROM 事 WHERE 一覧の終了 <> 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, 文 AS 場所, '雛形の一覧 ../共通/assets/雛形の一覧.json を読めない(' || 文 || ')。' AS 理由, 'スキルを入れ直してから、もう一度依頼する。' AS 直し方, 2 AS 終了 FROM 一覧の文
  UNION ALL SELECT 1, 'DESIGN.md' AS 場所, 'DESIGN.md の形が、決定の記録を書いたときの「' || 形 || '」から「' || 今の形 || '」に変わっている。' AS 理由, 作り直し AS 直し方, 1 AS 終了
    FROM 事 WHERE 今の形 IS NOT NULL AND (NOT 形は字 OR 形 IS NOT 今の形)
  -- 記録の sha256 が字でないときは、NULL を受け取り、違うとする
  UNION ALL SELECT 2, 'DESIGN.md', '決定の記録を書いたあとに、DESIGN.md が変わっている(読んだ DESIGN.md の sha256 が今の DESIGN.md と違う)。', 作り直し, 1
    FROM 事 WHERE 今のsha IS NOT NULL AND 記録のsha IS NOT 'なし' AND 記録のsha IS NOT 今のsha
  UNION ALL SELECT 3, '雛形', '決定の記録が雛形を使うとしているのに、雛形をスキルの references/ から読めない。', 'スキルを入れ直してから、もう一度依頼する。', 2
    FROM 事 WHERE 雛形を使う AND NOT 雛形を読めた
  -- 規則は、番号が既にある規則と重なるものだけを受け取る
  UNION ALL SELECT 4, '規則', '規則 ' || 規則 || ' の番号が、既にある DESIGN.md の規則と重なっている(番号の由来が「新規」)。', 作り直し, 1
    FROM 事 WHERE 由来 GLOB '新規*'
  UNION ALL SELECT 5, '雛形', '雛形の一覧 ../共通/assets/雛形の一覧.json に、決定の記録の雛形(場所 ' || 雛形の場所 || '、version ' || 雛形の版 || ')の行がない。', 'スキルを入れ直すか、generating-design-decision-record を流して決定の記録を作り直してから、もう一度依頼する。', 2
    FROM 事 WHERE NOT 雛形の行がある
) ORDER BY 順;
-- ■ 入力の確かめ.sql
-- 決定の記録と画面の見た目の現状調査結果が、あるか、古い形でないか、項目の並び、番号が中身から作る番号と同じか、番号が指す先にあるか、引用がそのファイルのその行にあるかを確かめ、止める理由の文を決める。形は、この決まりの前に、共通の確かめが形のファイルで確かめる
-- 使い方: find-inputs.mjs の judgeInputs が、値として段(shape は形と引用の番号、links はつながり、all は両方)、プロジェクト、形の道、区切り(OS のパスの区切り。渡さないときは /)、決め直す・調べ直す・測り直す(次にすることの文)を渡して 3 回動かす
--   1 回目: 調査(最も新しい結果のフォルダとファイル)と古い形(古い形のときの理由と次にすること)。挙がらないときだけ先へ進む
--   2 回目: 決定の記録(前の版の欄を読み替えた中身)、画面の見た目の現状調査結果、引用の番号の外れ、引用の外れ。共通の確かめが、先に形を確かめる
--   3 回目: 挙がった(2 回目の問題の行)。出す物「そろえた」(形の外れの行の場所と直し方を整えた行)と「止める」を返す
-- 番号の作り方は content-id.mjs の頭の注釈「番号の決まり」、指す先は ../共通/references/DESIGN.mdの決定の記録.つながり.json と同じにする
--   read-decisions.mjs の parseDecisions は、段 本文 と、本文({読めた, 型})を渡し、出す物「本文」(値と部品を空にする理由の配列。{文} は読めなかった誤りの文の入る所)を使う
CREATE TABLE 要る入力 AS SELECT value 名前 FROM json_each('["段","プロジェクト","形の道","決め直す","調べ直す","測り直す"]');
CREATE VIEW 渡 AS SELECT max(値) FILTER (WHERE 名前 = '段') 段, max(値) FILTER (WHERE 名前 = 'プロジェクト') p, max(値) FILTER (WHERE 名前 = '形の道') 形, max(値) FILTER (WHERE 名前 = '決め直す') 決め, max(値) FILTER (WHERE 名前 = '調べ直す') 調べ,
    replace(道(max(値) FILTER (WHERE 名前 = 'プロジェクト'), 'DESIGN.mdの決定の記録.json'), ifnull(max(値) FILTER (WHERE 名前 = '区切り'), '/'), '/') 記録 FROM 値;
-- 読む前: 決定の記録と、最も新しい画面の見た目の現状調査結果.json があり、古い形でない
CREATE TABLE 前 AS SELECT 理由, 次 FROM (
  SELECT 1 o, '決定の記録 ' || 記録 || ' がない。' 理由, 決め 次 FROM 渡 WHERE EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '調査') AND NOT 在るか(道(p, 'DESIGN.mdの決定の記録.json'))
  UNION ALL SELECT 2, CASE WHEN 中身 ->> '最新' IS NULL THEN '画面の見た目の現状調査結果のフォルダ ' || (中身 ->> 'フォルダ') || ' の下にフォルダがない。' ELSE '最も新しい画面の見た目の現状調査結果のフォルダ ' || (中身 ->> '最新') || ' に 画面の見た目の現状調査結果.json がない。' END, 調べ FROM ファイル, 渡 WHERE 名前 = '調査' AND 中身 ->> 'ファイル' IS NULL
  UNION ALL SELECT 3, 中身 ->> 'reason', 中身 ->> 'next' FROM ファイル WHERE 名前 = '古い形' AND json_type(中身) = 'object'
  ORDER BY o LIMIT 1);
CREATE TABLE 決定 AS SELECT k.value 種, e.key i, '/' || k.value || '/' || e.key 道, e.value v FROM ファイル, json_each('["値","部品","画面に出た部品の見た目"]') k, json_each(中身, '$.' || k.value) e WHERE 名前 = '決定の記録';
CREATE TABLE 作り AS SELECT i, b.key k, 道 || '/作り/' || b.key || '/部品の内容の番号' 道, b.value v FROM 決定, json_each(v, '$.作り') b WHERE 種 = '部品';
CREATE TABLE 先 AS SELECT '/値/*/内容の番号' 欄, NULL 使, e.value ->> '内容の番号' 番 FROM ファイル, json_each(中身, '$.値') c, json_each(c.value) e WHERE 名前 = '画面の見た目の現状調査結果'
  UNION ALL SELECT '/' || k.value || '/*/内容の番号', NULL, e.value ->> '内容の番号' FROM ファイル, json_each('["部品のまとまり","部品"]') k, json_each(中身, '$.' || k.value) e WHERE 名前 = '画面の見た目の現状調査結果'
  UNION ALL SELECT '/画面の測定/画面に出た部品/*/見た目の種類/*/内容の番号', u.value ->> '使いみち', e.value ->> '内容の番号' FROM ファイル, json_each(中身, '$.画面の測定.画面に出た部品') u, json_each(u.value, '$.見た目の種類') e WHERE 名前 = '画面の見た目の現状調査結果';
CREATE TABLE 指す番号 AS SELECT 道 || '/値の内容の番号' 道, '/値/*/内容の番号' 欄, NULL 使, v ->> '値の内容の番号' 番 FROM 決定 WHERE 種 = '値'
  UNION ALL SELECT 道 || '/まとまりの内容の番号', '/部品のまとまり/*/内容の番号', NULL, v ->> 'まとまりの内容の番号' FROM 決定 WHERE 種 = '部品'
  UNION ALL SELECT 道, '/部品/*/内容の番号', NULL, v ->> '部品の内容の番号' FROM 作り
  UNION ALL SELECT 道 || '/見た目の番号', '/画面の測定/画面に出た部品/*/見た目の種類/*/内容の番号', v ->> '使いみち', v ->> '見た目の番号' FROM 決定 WHERE 種 = '画面に出た部品の見た目';
CREATE TABLE 作る番号 AS SELECT 道, v ->> '部品の内容の番号' 今, '作りのタグと種類の属性とクラス' 材料, 'p-' || substr(sha256(刈る(NFC(v ->> 'タグ')) || char(10) || 刈る(NFC(ifnull(v ->> '種類の属性', ''))) || char(10) || ifnull((SELECT group_concat(c, ' ' ORDER BY c) FROM (SELECT DISTINCT 刈る(NFC(value)) c FROM json_each(v, '$.クラス'))), '')), 1, 16) 番 FROM 作り
  UNION ALL SELECT 道 || '/見た目の番号', v ->> '見た目の番号', '使いみちとタグと種類の属性とクラスと見た目', 'm-' || substr(sha256((SELECT json_group_array(json(x) ORDER BY 順) FROM (
      SELECT 0 順, json_quote(v ->> '使いみち') x UNION ALL SELECT 1, json_quote(lower(v ->> 'タグ')) UNION ALL SELECT 2, json_quote(v ->> '種類の属性') UNION ALL SELECT 3, ifnull(v -> 'クラス', '[]')
      UNION ALL SELECT 4 + f.key, json_quote(ifnull(v ->> ('$.見た目.' || f.value), '')) FROM json_each('["背景の色","文字の色","書体","文字の大きさ","文字の太さ","行の高さ","内側の余白","外側の余白","枠線","角の丸み"]') f))), 1, 16) FROM 決定 WHERE 種 = '画面に出た部品の見た目';
CREATE TABLE 根拠 AS SELECT 道 || '/根拠/' 道, v ->> '$.根拠.ファイル' f, v ->> '$.根拠.行' n, v ->> '$.根拠.引用' q, つなぐ(p, v ->> '$.根拠.ファイル') 先 FROM 決定, 渡 WHERE 種 <> '画面に出た部品の見た目' AND v ->> '$.根拠.引用' IS NOT NULL;
CREATE VIEW 並び AS SELECT (SELECT group_concat(key, '、' ORDER BY id) FROM json_each(中身)) 今, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(全文(形), '$.required')) 形 FROM ファイル, 渡 WHERE 名前 = '決定の記録';
CREATE TABLE 外れ AS SELECT 'links' 段, '決定の記録 /' 場所, '項目の並びが形のファイルの required の順(' || 形 || '。画面で測った見た目を使うときだけ、最後に 画面に出た部品の見た目)と違う。直し方: 項目を並べ直す' 理由, '決め直す' 次 FROM 並び WHERE 今 NOT IN (形, 形 || '、画面に出た部品の見た目')
  UNION ALL SELECT 'links', '決定の記録 ' || 道, '値 ' || 今 || ' が、' || 材料 || 'から作る番号 ' || 番 || ' と違う。直し方: 決定の記録を決め直す', '決め直す' FROM 作る番号 WHERE 今 IS NOT 番
  UNION ALL SELECT 'links', '決定の記録 ' || 道 || CASE WHEN 全文(先) IS NULL THEN 'ファイル' WHEN n > 行の数(先) THEN '行' ELSE '引用' END, CASE WHEN 全文(先) IS NULL THEN 'ファイル ' || f || ' がない' WHEN n > 行の数(先) THEN f || ' は ' || 字(行の数(先)) || ' 行で、' || n || ' 行がない' ELSE f || ' の ' || n || ' 行に引用がない' END || '。直し方: 決定の記録を決め直す', '決め直す'
    FROM 根拠 WHERE instr(ifnull(そろえ(行の文(先, n)), ''), そろえ(q)) = 0 OR 全文(先) IS NULL OR n > 行の数(先)
  UNION ALL SELECT iif(名前 = '引用の外れ', 'links', 'shape'), '画面の見た目の現状調査結果' || iif(e.value LIKE '/%: %', ' ' || substr(e.value, 1, instr(e.value, ': ') - 1), ''), iif(e.value LIKE '/%: %', substr(e.value, instr(e.value, ': ') + 2), e.value), '調べ直す' FROM ファイル, json_each(中身) e WHERE 名前 IN ('引用の番号の外れ', '引用の外れ') AND json_type(中身) = 'array' -- 配列でない中身は、調べが例外で止まったときの {誤り}。外れに数えない
  UNION ALL SELECT 'links', '決定の記録 ' || 道, '値 ' || 番 || ' が 画面の見た目の現状調査結果.json の ' || ifnull('使いみち ' || 使 || ' の見た目の種類', 欄 || ' ') || 'にない。直し方: 画面の見た目の現状調査を流し直し、決定の記録を決め直す', iif(EXISTS(SELECT 1 FROM 指す番号 b WHERE b.使 IS NOT NULL AND NOT EXISTS(SELECT 1 FROM 先 WHERE (先.欄, 先.番) = (b.欄, b.番) AND 先.使 IS b.使)), '測り直す', '調べ直す')
    FROM 指す番号 a WHERE NOT EXISTS(SELECT 1 FROM 先 WHERE (先.欄, 先.番) = (a.欄, a.番) AND 先.使 IS a.使);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 1 FROM (
  SELECT 0 o, 0 順, '入力' 場所, 理由, 次 直し方 FROM 前
  UNION ALL SELECT 1 + (次 <> '決め直す'), 外れ.rowid, 場所, 理由, (SELECT 値 FROM 値 WHERE 名前 = 次) FROM 外れ, 渡 WHERE 渡.段 IN ('all', 外れ.段)) ORDER BY o, 順;
-- 場所が「<名前> の /<欄>」の行(形の外れ)は、場所を「<名前> /<欄>」に、理由に直し方を続けた文にし、次にすることを、決定の記録なら決め直す、ほかは調べ直すにする
CREATE TABLE 整えた AS SELECT 順, iif(k, substr(場所, 1, k - 1) || ' /' || substr(場所, k + 4), 場所) 場所, iif(k, 理由 || '。直し方: ' || 直し方, 理由) 理由, iif(k, iif(substr(場所, 1, 5) = '決定の記録', 決め, 調べ), 直し方) 直し方
  FROM (SELECT e.key 順, e.value ->> '場所' 場所, e.value ->> '理由' 理由, e.value ->> '直し方' 直し方, instr(e.value ->> '場所', ' の /') k FROM ファイル, json_each(中身) e WHERE 名前 = '挙がった'), 渡;
-- 止める理由: 決定の記録を決め直す外れがあれば、その外れだけを、なければ先頭の外れと同じ次にすることの外れを、3 件まで並べる。場所が「入力」の行は、そのまま出す
CREATE VIEW 選 AS SELECT * FROM 整えた, 渡 ORDER BY 直し方 IS NOT 決め, 順 LIMIT 1;
CREATE VIEW 出す物(名前, 中身) AS SELECT 'そろえた', json_group_array(json_object('場所', 場所, '理由', 理由, '直し方', 直し方) ORDER BY 順) FROM 整えた
  UNION ALL SELECT '止める', ifnull((SELECT iif(場所 = '入力', json_object('reason', 理由, 'next', 直し方), json_object('reason', iif(直し方 = 決め, '決定の記録 ' || 記録 || ' が、決めた形と合わない(', '決定の記録か画面の見た目の現状調査結果.json が、' || iif(段 = 'shape', '形', 'つながりか形') || 'と合わない(')
      || (SELECT group_concat(場所 || ': ' || 理由, '。' ORDER BY 順) FROM (SELECT * FROM 整えた b WHERE b.直し方 = 選.直し方 ORDER BY 順 LIMIT 3)) || ')。', 'next', 直し方)) FROM 選), 'null')
  UNION ALL SELECT '本文', json_group_array(iif(中身 ->> '読めた', '決定の記録が、JSON の組(オブジェクト)でない', 'JSON として読めない({文})')) FROM ファイル WHERE 名前 = '本文' AND NOT (中身 ->> '読めた' AND 中身 ->> '型' IS 'object');
-- ■ 同じ記録の下書きの見分け.sql
-- 既にある DESIGN.md が、この決定の記録から作った物かを決める(出典に、場所が決定の記録の出典の場所で、version が決定の記録の sha256 の行がある)。build-design-md.mjs の build が渡す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
SELECT '作成済み', iif(EXISTS (SELECT 1 FROM json_each(中身, '$."出典"') e
  WHERE e.value ->> '$.location' = 中身 ->> '$."場所"' AND e.value ->> '$.version' = 中身 ->> '$."sha"'), 'true', 'false')
FROM ファイル WHERE 名前 = '事実';
-- ■ 残りにする色の比の見分け.sql
-- 目的: 検査の指摘 1 件ごとに、直すか、残りにするか、何もしないかと、残りの文を決める。最後に、残りの全部の文と終了コード(残りがあれば 5)を決める。fix-draft.mjs の fix が渡す
-- 追加でない(既にある)部品の色の比の指摘は、決めた値を指す部品の分を承認の材料に並べるので、残りにしない
-- 入力: 材料(中身の欄「種」は error、contrast、violation、終わり。ほかの欄は、種ごとの事実)
-- 出す物: 判定。終わり以外は {扱い, 残り(残りの文)}、終わりは {残り(文の配列), 終了}
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('材料');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 元(d, 種) AS SELECT 中身, 中身 ->> '$."種"' FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 扱い(扱い, 残り) AS
  SELECT iif(json_type(d, '$."規則"') IS 'text' AND d ->> '$."規則"' = 'broken-ref' AND d ->> '$."参照あり"' AND d ->> '$."部品あり"' AND NOT d ->> '$."既存"' AND d ->> '$."消す行あり"', '直す', '残り'),
    (d ->> '$."規則の字"') || ' ' || (d ->> '$."場所の字"') || ' ' || (d ->> '$."文"') FROM 元 WHERE 種 = 'error'
  UNION ALL SELECT CASE WHEN NOT d ->> '$."部品あり"' THEN '残り'
      WHEN d ->> '$."既存"' THEN iif(EXISTS (SELECT 1 FROM json_each(d, '$."決めた"') e WHERE e.type = 'text' AND e.value = d ->> '$."場所の字"'), '何もしない', '残り')
      WHEN NOT d ->> '$."背景あり"' OR NOT d ->> '$."文字あり"' THEN '残り' ELSE '直す' END,
    'contrast-ratio ' || (d ->> '$."場所の字"') || iif(d ->> '$."部品あり"', ' ' || (d ->> '$."文"'), '') FROM 元 WHERE 種 = 'contrast'
  UNION ALL SELECT CASE WHEN json_type(d, '$."種類"') IS 'text' AND d ->> '$."種類"' = '既にあるトークンの値が変わった' AND d ->> '$."旧あり"' AND NOT d ->> '$."決めた"' THEN '戻す'
      WHEN json_type(d, '$."種類"') IS 'text' AND d ->> '$."種類"' = '既にあるトークンと同じ値の新しい名前' AND d ->> '$."同じ値の名前あり"' THEN 'まとめる' ELSE '残り' END,
    (d ->> '$."種類の字"') || ' ' || (d ->> '$."場所の字"') FROM 元 WHERE 種 = 'violation';
CREATE VIEW 全部(順, k, 文) AS
  SELECT 0, e.key, e.value FROM 元, json_each(d, '$."残り"') e WHERE 種 = '終わり'
  UNION ALL SELECT 1, e.key, 'missing ' || (e.value ->> '$."行"') || ' ' || (e.value ->> '$."文"') FROM 元, json_each(d, '$."missing"') e WHERE 種 = '終わり'
  UNION ALL SELECT 2, e.key, 'unreflected ' || e.value FROM 元, json_each(d, '$."unreflected"') e WHERE 種 = '終わり';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '判定', json_object('扱い', 扱い, '残り', 残り) FROM 扱い
  UNION ALL SELECT '判定', json_object('残り', json((SELECT json_group_array(文 ORDER BY 順, k) FROM 全部)), '終了', iif(EXISTS (SELECT 1 FROM 全部), 5, 0)) FROM 元 WHERE 種 = '終わり';
-- ■ 画面のファイルの確かめ.sql
-- 画面の見た目の現状調査結果の調べた範囲と今の画面のファイルが合うか、決定の記録の食い違いがないか、css の読み込みの先がプロジェクトの中にあるかを確かめ、画面のファイルを選ぶ。find-inputs.mjs の findInputs が、値「決め直す」「調べ直す」と、ファイル「事実」を渡して動かす。事実の欄は、呼ぶたびに要るものだけを渡す
--   記録の道、記録の外れ(決定の記録の食い違いの文の配列)
--   書き方(../共通/assets/画面のファイルの書き方.json の中身)。出す物「外すフォルダ」は、これから決める
--   記録([パス, 今の sha256(ファイルがないときは null), 記録した sha256] の配列)、調べた候補 と 今の候補([パス, 判定に使う拡張子] の、パスの字の順の配列)
--   css(種類が stylesheet でリポジトリの中の読み込みの {ファイル, 行, 先, 見つけた先} の配列)
CREATE TABLE 要る入力 AS SELECT value 名前 FROM json_each('["決め直す","調べ直す","事実"]');
CREATE VIEW 事(j) AS SELECT 中身 FROM ファイル WHERE 名前 = '事実';
-- 外すフォルダ: 依存と作った物のフォルダ、結果のフォルダ、見本とテストのフォルダ
CREATE TABLE 外すフォルダ AS SELECT e.value 名 FROM 事, json_each(j, '$.書き方.依存と作った物のフォルダ') e
  UNION SELECT e.value FROM 事, json_each(j, '$.書き方.見本とテストのフォルダ') e
  UNION SELECT value FROM 事, json_each('["design-inventory-results","design-system-results","design-md-results","design-decision-results","ui-check-results"]') WHERE json_type(j, '$.書き方') IS NOT NULL;
CREATE VIEW 出す物(名前, 中身) AS SELECT '外すフォルダ', json_group_array(名) FROM 外すフォルダ;
CREATE TABLE 拡張子 AS SELECT lower(e.value) 拡 FROM 事, json_each(j, '$.書き方.画面のファイルの拡張子') k, json_each(k.value) e;
-- 名前の形は、大文字と小文字を分けないものは、名前を英字だけ小文字にして当てる(形は小文字で書く)
CREATE TABLE 形 AS SELECT '設定' 種, e.value 形 FROM 事, json_each(j, '$.書き方.値を決める設定のファイルの名前の形') e
  UNION ALL SELECT '見本', e.value FROM 事, json_each(j, '$.書き方.見本とテストのファイルの名前の形') e;
CREATE TABLE 候補 AS SELECT n.value 名, e.key i, e.value ->> 0 v, 分ける(e.value ->> 0, '/') 段, e.value ->> 1 拡 FROM 事, json_each('["調べた候補","今の候補"]') n, json_each(j, '$.' || n.value) e;
-- 画面のファイル: 外すフォルダの下でなく、秘密の情報のファイルの名前(開かないように、名前だけで見分ける)でなく、値を決める設定のファイル(名前の形に合うものと、名前に token か theme を持つ JSON)でなく、拡張子が画面のファイルのもので、見本とテストの名前の形でない
CREATE TABLE 画面 AS SELECT c.名, c.i, c.v FROM (SELECT *, 段 ->> '$[#-1]' f FROM 候補) c
  WHERE NOT EXISTS (SELECT 1 FROM json_each(c.段) d WHERE d.key < json_array_length(c.段) - 1 AND d.value IN (SELECT 名 FROM 外すフォルダ))
    AND NOT regexp('^\.env|\.([pP][eE][mM]|[kK][eE][yY]|[pP]12|[pP][fF][xX])$|^id_(rsa|ed25519|ecdsa|dsa)|^[cC][rR][eE][dD][eE][nN][tT][iI][aA][lL][sS]', f)
    AND NOT EXISTS (SELECT 1 FROM 形 WHERE 種 = '設定' AND regexp(形, f))
    AND NOT (拡 = '.json' AND regexp('token|theme', lower(f)))
    AND 拡 IN (SELECT 拡 FROM 拡張子)
    AND NOT EXISTS (SELECT 1 FROM 形 WHERE 種 = '見本' AND regexp(形, lower(f)));
CREATE VIEW 列(名, i, v) AS SELECT iif(名 = '今の候補', '今', '調べた'), i, v FROM 画面;
CREATE TABLE 記録 AS SELECT e.key i, e.value v FROM 事, json_each(j, '$.記録') e;
CREATE TABLE 読み込み AS SELECT e.key i, e.value v FROM 事, json_each(j, '$.css') e;
CREATE TABLE 追加 AS SELECT i, v FROM 列 WHERE 名 = '今' AND v NOT IN (SELECT v FROM 列 WHERE 名 = '調べた');
CREATE TABLE 消えた AS SELECT i, v FROM 列 WHERE 名 = '調べた' AND v NOT IN (SELECT v FROM 列 WHERE 名 = '今');
CREATE TABLE 変わった AS SELECT i, v ->> '$[0]' AS f FROM 記録 WHERE v ->> '$[1]' IS NULL OR v ->> '$[1]' IS NOT (v ->> '$[2]');
CREATE VIEW 次(n) AS SELECT 値 FROM 値 WHERE 名前 = '調べ直す';
CREATE TABLE 外れ(o INTEGER, 理由 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT 0, '決定の記録 ' || (j ->> '記録の道') || ' が、決めた形と合わない(' || (SELECT group_concat(value, '。' ORDER BY key) FROM json_each(j, '$.記録の外れ') WHERE key < 3) || ')。', (SELECT 値 FROM 値 WHERE 名前 = '決め直す')
  FROM 事 WHERE json_array_length(j, '$.記録の外れ') > 0;
INSERT INTO 外れ SELECT 1, '画面のファイルが、画面の見た目の現状調査結果の調べた範囲と違う(追加されたファイル: ' || coalesce((SELECT group_concat(v, '、' ORDER BY i) FROM 追加), 'なし') || '。消えたファイル: ' || coalesce((SELECT group_concat(v, '、' ORDER BY i) FROM 消えた), 'なし') || ')。', n
  FROM 次 WHERE EXISTS (SELECT 1 FROM 追加) OR EXISTS (SELECT 1 FROM 消えた);
INSERT INTO 外れ SELECT 2, '画面の見た目の現状調査結果.json の sha256 が今の画面のファイルと違う(' || (SELECT group_concat(f, '、' ORDER BY i) FROM (SELECT * FROM 変わった ORDER BY i LIMIT 5)) || CASE WHEN count(*) > 5 THEN 'ほか ' || (count(*) - 5) || ' 件' ELSE '' END || ')。', (SELECT n FROM 次)
  FROM 変わった HAVING count(*) > 0;
INSERT INTO 外れ SELECT 3, 'css ' || (v ->> '先') || '(' || (v ->> 'ファイル') || ':' || (v ->> '行') || ')がプロジェクトの中に見つからない。', '画面の見た目の現状調査結果.json の外部の読み込みの ' || (v ->> '先') || ' と、そのファイルがプロジェクトの中にあるかを確かめる。'
  FROM 読み込み WHERE coalesce(v ->> '見つけた先', '') = '' ORDER BY i LIMIT 1;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '入力', 理由, 直し方, 1 FROM 外れ ORDER BY o;
-- ■ 組み立ての食い違い.sql
-- 目的: build-design-md.mjs の build が、決定の記録の項目どうしの食い違いを決める。型を崩した記録でも build を直に呼んだときの合否と文が変わらないように、記録の字ではなく、decision-record.mjs の buildProblems が型をそろえた材料(ファイル「材料」)を読む。同じ値かは「鍵」の字で比べる。字は、NUL と片方だけのサロゲートを私用領域の字に替えた物を受け取る
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('材料');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 材 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
CREATE TABLE 出典 AS SELECT value ->> '鍵' AS 鍵, value ->> '状態' AS 状態 FROM 材, json_each(j, '$.出典');
CREATE TABLE 規則 AS SELECT key AS i, value ->> 'id' AS 塊, value ->> '見出し' AS 見出し, value ->> '見出しの字' AS 見出しの字, value ->> '頭' AS 頭,
    value ->> '出典鍵' AS 出典鍵, value ->> '出典' AS 出典, value -> '採らなかった' AS 外した, value -> '最大' AS 最大, value -> '既にある' AS 既, value ->> '由来' AS 由来, value ->> '由来の字' AS 由来の字 FROM 材, json_each(j, '$.規則');
CREATE TABLE 決定 AS SELECT key AS i, value ->> '鍵' AS 鍵, value ->> '字' AS 字 FROM 材, json_each(j, '$.決定');
CREATE TABLE 使いみち AS SELECT key AS i, value ->> '鍵' AS 鍵, value ->> '字' AS 字 FROM 材, json_each(j, '$.使いみち');
CREATE VIEW 食い違い(段, a, b, c, l) AS
  SELECT 0, 0, 0, 0, 'JSON として読めない(' || (j ->> '$."読み"."誤り"') || ')' FROM 材 WHERE j ->> '$."読み"."誤り"' IS NOT NULL
  UNION ALL SELECT 0, 0, 0, 0, '決定の記録が、JSON の組(オブジェクト)でない' FROM 材 WHERE j ->> '$."読み"."誤り"' IS NULL AND NOT j ->> '$."読み"."組"'
  UNION ALL SELECT 1, i, 0, 0, '規則 ' || 塊 || ' の見出し「' || 見出し || '」が、頭の語と番号から作る見出しと違う' FROM 規則 WHERE 見出しの字 IS NOT 塊
  -- 番号は、識別を持つ項目(「識別がある」が真)だけを確かめる。「番号を比べる」は、通し番号を持つ項目だけが真
  UNION ALL SELECT 2, key, 0, 0, (value ->> '所') || CASE WHEN value ->> '識別' IS NOT value ->> '正しい識別' THEN 'の識別が、中身から作った識別 ' || (value ->> '正しい識別') ELSE 'の番号が、並びの順の番号 ' || (value ->> '正しい番号') END || ' と違う'
    FROM 材, json_each(j, '$.番号') WHERE value ->> '識別がある' AND (value ->> '識別' IS NOT value ->> '正しい識別' OR (value ->> '番号を比べる' AND value ->> '番号' IS NOT value ->> '正しい番号'))
  UNION ALL SELECT 3, 0, 0, 0, '状態が「決定の記録」の出典が、ちょうど 1 件でない' WHERE (SELECT count(*) FROM 出典 WHERE 状態 = '決定の記録') <> 1
  UNION ALL SELECT 4, 0, 0, 0, '出典の番号が重なっている' WHERE (SELECT count(*) <> count(DISTINCT 鍵) FROM 出典)
  UNION ALL SELECT 5, i, 0, 0, '規則の見出し ' || 塊 || ' が重なっている' FROM 規則 r WHERE EXISTS (SELECT 1 FROM 規則 q WHERE q.塊 = r.塊 AND q.i < r.i)
  UNION ALL SELECT 5, i, 1, 0, '規則 ' || 塊 || ' の出典 ' || 出典 || ' が、項目「出典」にない' FROM 規則 WHERE 出典鍵 NOT IN (SELECT 鍵 FROM 出典)
  UNION ALL SELECT 5, i, 2, x.key, '規則 ' || 塊 || ' の採らなかった決まりの出典 ' || (x.value ->> '出典') || ' が、項目「出典」にない' FROM 規則, json_each(外した) x WHERE x.value ->> '出典鍵' NOT IN (SELECT 鍵 FROM 出典)
  -- 最大と番号は、数どうしか字どうしの組。比べられない値は null で、外れにしない
  UNION ALL SELECT 5, i, 3, 0, '規則 ' || 塊 || ' の番号が、項目「規則の番号の最大」の ' || 頭 || ' の最大 ' || (最大 ->> '$."字"') || ' より大きい' FROM 規則 WHERE 最大 ->> '$."左"' < 最大 ->> '$."右"'
  UNION ALL SELECT 5, i, 4, 0, '規則 ' || 塊 || ' の番号が、既にある DESIGN.md の最大 ' || (既 ->> '$."字"') || ' 以下なのに、由来が「既にある規則」でない' FROM 規則 WHERE 既 ->> '$."左"' >= 既 ->> '$."右"' AND NOT 由来の字 REGEXP '^(?:既にある規則|部品の決定|画面の見た目の決定)'
  UNION ALL SELECT 6, key, 0, 0, 'ルールの文書のトークン ' || (value ->> '名') || ' の出典 ' || (value ->> '出典') || ' が、項目「出典」にない' FROM 材, json_each(j, '$.トークン') WHERE value ->> '出典鍵' NOT IN (SELECT 鍵 FROM 出典)
  UNION ALL SELECT 7, key, 0, 0, 'Overview の文の出典 ' || (value ->> '出典') || ' が、項目「出典」にない' FROM 材, json_each(j, '$.Overview') WHERE value ->> '出典鍵' NOT IN (SELECT 鍵 FROM 出典)
  UNION ALL SELECT 8, key, 0, 0, '入れなかった決まりの出典 ' || (value ->> '出典') || ' が、項目「出典」にない' FROM 材, json_each(j, '$."入れなかった"') WHERE value ->> '出典鍵' NOT IN (SELECT 鍵 FROM 出典)
  UNION ALL SELECT 9, key, 0, 0, '雛形の出典 ' || (value ->> '出典') || ' が、項目「出典」にない' FROM 材, json_each(j, '$.雛形') WHERE value ->> '出典鍵' NOT IN (SELECT 鍵 FROM 出典)
  UNION ALL SELECT 10, i, 0, 0, '決定の番号 ' || 字 || ' が重なっている' FROM (SELECT *, row_number() OVER (PARTITION BY 鍵 ORDER BY i) AS 何 FROM 決定) WHERE 何 = 2
  UNION ALL SELECT 11, key, 0, 0, '部品の決定 ' || (value ->> '決定') || ' の作りの名前「' || (value ->> '名') || '」が、タグと種類の属性とクラスから作る名前「' || (value ->> '正しい名') || '」と違う' FROM 材, json_each(j, '$.作り') WHERE value ->> '名の字' IS NOT value ->> '正しい名'
  -- 使う作りがある部品の決定と、画面に出た見た目の決定は、対応する規則を 1 件ずつ持つ
  UNION ALL SELECT 12, i, 0, 0, '部品の決定 ' || 字 || ' に対応する規則が、' || n || ' 件ある(1 件にする)' FROM (
      SELECT key AS i, value ->> '字' AS 字, (SELECT count(*) FROM 規則 WHERE 頭 = 'Components' AND 由来 = '部品の決定 ' || (d.value ->> '字')) AS n FROM 材, json_each(j, '$."部品"') d
        WHERE EXISTS (SELECT 1 FROM json_each(d.value, '$."作り"') b WHERE b.value ->> '区分' IS NOT '使わない' AND NOT b.value ->> '移った')) WHERE n <> 1
  UNION ALL SELECT 13, i, 0, 0, '画面に出た見た目の決定の使いみち「' || 字 || '」が重なっている' FROM (SELECT *, row_number() OVER (PARTITION BY 鍵 ORDER BY i) AS 何 FROM 使いみち) WHERE 何 = 2
  UNION ALL SELECT 14, i, 0, 0, '画面に出た見た目の決定 ' || 字 || ' に対応する規則が、' || n || ' 件ある(1 件にする)' FROM (
      SELECT key AS i, value AS 字, (SELECT count(*) FROM 規則 WHERE 頭 = 'Components' AND 由来 = '画面の見た目の決定 ' || d.value) AS n FROM 材, json_each(j, '$."見た目"') d) WHERE n <> 1
  -- ルールの文書の文は、どれか 1 か所にだけある。行がない文と、由来が部品の決定か画面の見た目の決定の規則の文は、比べない
  UNION ALL SELECT 15, i, 0, 0, '文「' || 文 || '」(' || 場 || ':' || 行 || ')が、' || 先 || 'と' || 所 || 'の 2 か所にある(1 か所にする)' FROM (
      SELECT key AS i, value ->> '文' AS 文, value ->> '場' AS 場, value ->> '行' AS 行, value ->> '所' AS 所, row_number() OVER w AS 何, first_value(value ->> '所') OVER w AS 先
      FROM 材, json_each(j, '$."文"') WHERE value ->> '行' IS NOT NULL AND NOT ifnull(value ->> '由来', '') REGEXP '^(?:部品の決定|画面の見た目の決定)' WINDOW w AS (PARTITION BY value ->> '鍵' ORDER BY key)) WHERE 何 > 1;
-- 字にできない値は、比べる文と、使う作りがある部品の決定の番号のときだけ、呼ぶ側が誤りにする
CREATE VIEW 出す物(名前, 中身) AS SELECT '食い違い', (SELECT json_group_array(l ORDER BY 段, a, b, c) FROM 食い違い)
  UNION ALL SELECT '読めない', (SELECT json_group_array(l) FROM 食い違い WHERE 段 = 0)
  UNION ALL SELECT '字にできない', json_quote((SELECT m FROM (
      SELECT value ->> '字にできない' AS m FROM 材, json_each(j, '$."文"') WHERE value ->> '行' IS NULL AND value ->> '字にできない' IS NOT NULL AND NOT ifnull(value ->> '由来', '') REGEXP '^(?:部品の決定|画面の見た目の決定)'
      UNION ALL SELECT d.value ->> '$."字"."字にできない"' FROM 材, json_each(j, '$."部品"') d WHERE json_type(d.value, '$."字"') = 'object'
        AND EXISTS (SELECT 1 FROM json_each(d.value, '$."作り"') b WHERE b.value ->> '区分' IS NOT '使わない' AND NOT b.value ->> '移った')) LIMIT 1));
