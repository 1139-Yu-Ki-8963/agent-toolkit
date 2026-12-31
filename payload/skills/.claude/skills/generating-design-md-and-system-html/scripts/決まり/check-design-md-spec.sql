-- 目的: ツールのフォルダの @google/design.md の仕様(design.md spec の出力)の sha256 を、DESIGN.mdの形.md の章「元にした Google の仕様の版」の sha256 と比べ、npm の最新版の仕様をまだ確かめていないかを決める。npm もネットワークも使わない(最新版は、npm view の出力を引数で受ける)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/check-design-md-spec.sql --事実 tool-facts.mjs tools:="<仕様を出す道具を入れたフォルダ>" form:="<DESIGN.mdの形.md のパス>" latest:="<npm view が出した最新版>" [record:="<最新版の仕様を確かめた記録のファイル>"] [write-record:="<記録を書くファイル>"]
-- 書くもの: 標準出力に JSON の 1 行(latest、formVersion、formSha256、specVersion、sha256、match、recordedVersion、latestSpecDiffers、latestCheckNeeded)。write-record のときは、そのファイルに版と仕様の sha256(形と違うときも書き、次の実行が同じ最新版で確かめ直さないようにする)
-- 終了コード: 0 は仕様が形と同じで、最新版を確かめる要がない(write-record のときは記録を書いた)。1 は write-record のときに道具の版が最新版でないか記録を書けない。2 は呼び出しの誤りか、記録を読めない。8 は前提ツールの Ajv 一式か @google/design.md がないか、壊れているか、仕様が形と違う。5 は形と同じで、最新版の仕様をまだ確かめていない。6 は write-record のときに、最新版の仕様が形と違い、違いを記録に書いた
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引数 AS SELECT * FROM (SELECT (SELECT 値 FROM 値 WHERE 名前 = 'tools') AS tools, (SELECT 値 FROM 値 WHERE 名前 = 'form') AS form, 刈る((SELECT 値 FROM 値 WHERE 名前 = 'latest')) AS latest,
  (SELECT 値 FROM 値 WHERE 名前 = 'record') AS record, (SELECT 値 FROM 値 WHERE 名前 = 'write-record') AS 書く, (SELECT 値 || '/references/checked-spec.schema.json' FROM 値 WHERE 名前 = 'スキルのフォルダ') AS 形);
-- ほかの章の値を読まないように、章「元にした Google の仕様の版」の見出しから、次の章の前までを読む。
CREATE VIEW 章(t) AS SELECT json_extract(全部の語('(## 元にした Google の仕様の版[\s\S]*?)(?:\n## |$)', ifnull(全文(form), '')), '$[0]') FROM 引数;
CREATE TABLE 形の版 AS SELECT json_extract(全部の語('`@google/design\.md` の `([^`]+)`', ifnull(t, '')), '$[0]') AS 版, json_extract(全部の語('sha256: `([0-9a-f]{64})`', ifnull(t, '')), '$[0]') AS sha FROM 章;
-- 壊れた記録は、記録がないものとして、最新版の仕様を確かめ直させる。形を確かめる道具を読めないときだけ止まる。
CREATE TABLE 記録 AS SELECT 読み解く(全文(record)) AS j, CASE WHEN 読み解く(全文(record)) IS NOT NULL THEN 形の外れ(形, record) END AS 外れ FROM 引数;
CREATE TABLE 比べ AS SELECT latest, 版, sha, json_extract(中身, '$.版') AS 道具の版, json_extract(中身, '$.sha256') AS 仕様, ifnull(json_extract(中身, '$.sha256') = sha, 0) AS 同じ,
    CASE WHEN json_extract(j, '$.sha256') = sha THEN json_extract(j, '$.version') END AS 確かめた版,
    ifnull(json_extract(j, '$.version') = latest AND json_extract(j, '$.sha256') <> sha, 0) AS 違うと知った, 書く
  FROM 引数, 形の版 LEFT JOIN 記録 ON json_extract(外れ, '$.code') = 0 LEFT JOIN ファイル ON 名前 = '仕様';
CREATE VIEW 結果 AS SELECT *, latest <> 版 AND latest IS NOT 確かめた版 AND NOT 違うと知った AND 道具の版 IS NOT latest AS 確かめる, 書く IS NOT NULL AND 道具の版 IS NOT latest AS 入らない FROM 比べ;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: ' || t, 'スキルのフォルダに references/DESIGN.mdの形.md と scripts/決まり/check-design-md-spec.sql があるかを確かめ、なければ、スキルを入れ直してから、もう一度実行する。', 2 FROM (
    SELECT 'tools、form、latest の 3 つが要る' AS t FROM 引数 WHERE ifnull(tools, '') = '' OR ifnull(form, '') = '' OR ifnull(latest, '') = ''
    UNION ALL SELECT '知らない引数: ' || CASE WHEN 名前 = '余り' THEN 値 ELSE 名前 END FROM 値 WHERE 名前 NOT IN ('tools', 'form', 'latest', 'record', 'write-record', 'スキルのフォルダ')
    UNION ALL SELECT 'DESIGN.md の形のファイルがない: ' || form FROM 引数 WHERE NOT 在るか(form)
    UNION ALL SELECT 'DESIGN.md の形のファイルに、章「元にした Google の仕様の版」の版と sha256 がない' FROM 形の版 WHERE 版 IS NULL OR sha IS NULL)
  UNION ALL SELECT '道具', 'design.md spec を実行できない: ' || json_extract(中身, '$.誤り'), iif(書く IS NULL, '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。', '一時フォルダに入れた @google/design.md の最新版を確かめてから、もう一度実行する。'), iif(書く IS NULL, 8, 2) FROM ファイル, 引数 WHERE 名前 = '仕様' AND json_extract(中身, '$.誤り') IS NOT NULL
  UNION ALL SELECT '記録', record || ' を形のファイル checked-spec.schema.json で確かめられない(' || json_extract(外れ, '$.lines[0]') || ')。', iif(regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(json_extract(外れ, '$.lines[0]'), '')), '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。', 'ツールのフォルダの checked-spec.json を読めるかを確かめてから、もう一度依頼する。'), iif(regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(json_extract(外れ, '$.lines[0]'), '')), 8, 2) FROM 記録, 引数 WHERE json_extract(外れ, '$.code') = 2
  UNION ALL SELECT '記録', 書く || ' を書けないか、書いた中身が形に合わない(書く先のフォルダがない)。', 'ツールのフォルダに書けるかを確かめてから、もう一度実行する。', 1 FROM 結果 WHERE 書く IS NOT NULL AND NOT 入らない AND NOT フォルダか(親(書く));
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(json_object('latest', latest, 'formVersion', 版, 'formSha256', sha, 'specVersion', 道具の版, 'sha256', 仕様, 'match', json(iif(同じ, 'true', 'false')), 'recordedVersion', 確かめた版,
      'latestSpecDiffers', json(iif(違うと知った OR (書く IS NOT NULL AND NOT 入らない AND NOT 同じ), 'true', 'false')), 'latestCheckNeeded', json(iif(確かめる, 'true', 'false'))) || '') FROM 結果
  UNION ALL SELECT '書く', json_array(json_object('先', 書く, '形', '../references/checked-spec.schema.json', 'json', json_object('version', latest, 'sha256', 仕様))) FROM 結果 WHERE 書く IS NOT NULL AND NOT 入らない
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けないか、書いた中身が形に合わない({コード})。', '次', 'ツールのフォルダに書けるかを確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '後で中止', json_object('理由', '@google/design.md の最新版 ' || latest || ' を一時フォルダに入れられなかった(入っている版: ' || ifnull(道具の版, 'なし') || ')。', '次', 'npm がネットワークにつながることを確かめてから、もう一度実行する。', '終了', 1) FROM 結果 WHERE 入らない
  UNION ALL SELECT '後で中止', json_object('理由', 'ツールのフォルダの @google/design.md ' || ifnull(道具の版, 'なし') || ' の仕様の sha256 ' || ifnull(仕様, 'なし') || ' が、DESIGN.md の形の元にした仕様(@google/design.md ' || 版 || ')の sha256 ' || sha || ' と違う。',
      '次', '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。入れ直しても違うときは、スキルのフォルダの references/DESIGN.mdの形.md を、design.md spec が出す仕様に合わせて直し、章「元にした Google の仕様の版」の値を書き換える。', '終了', 8) FROM 結果 WHERE 書く IS NULL AND NOT 同じ
  UNION ALL SELECT '終了', CASE WHEN 書く IS NOT NULL THEN iif(同じ, 0, 6) ELSE iif(確かめる, 5, 0) END FROM 結果;
