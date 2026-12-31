-- 確定した入力、spec.db を開けたか、spec.db の中身が書いたあとに変わったかの合否。仕様台帳の検査.mjs が、確かめる入力だけを渡して流す
-- 入力: 引数({pos, named, 読める(3 つのフォルダを読めるか)}。形が違うときは null)、台帳({道, ある, 誤り(開けなかった理由)})、封({道, 書いた, 今(spec.db の中身の指紋)})
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT 中身 AS a, ifnull(json_array_length(中身, '$.pos') = 1 AND 中身 ->> '$.named."--docs"' <> '' AND 中身 ->> '$.named."--code"' <> '' AND 中身 ->> '$.named."--tests"' <> '', 0) AS 良 FROM ファイル WHERE 名前 = '引数';
CREATE TABLE 台 AS SELECT 中身 ->> '$."道"' AS p, 中身 ->> '$."ある"' AS ある, 中身 ->> '$."誤り"' AS 誤, json(全部の語('版\(schema_version (.+?)\)が、スキルの版\(.+?\)と違う', ifnull(中身 ->> '$."誤り"', ''))) ->> '$[0]' AS 版, 中身 ->> '$."スキルの版"' AS 正 FROM ファイル WHERE 名前 = '台帳';
CREATE TABLE 封 AS SELECT 中身 ->> '$."道"' AS p, 中身 ->> '$."書いた"' AS 書, 中身 ->> '$."今"' AS 今 FROM ファイル WHERE 名前 = '封';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '入力を確かめるスクリプトの引数が、"<仕様管理のフォルダ>" と --docs、--code、--tests の組でない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳の検査.mjs" check-inputs "<仕様管理のフォルダ>" --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>" の形で、もう一度実行する', 2 FROM a WHERE NOT 良
  UNION ALL SELECT * FROM (SELECT 名, 名 || 'のフォルダ ' || (a ->> ('$.named."' || 欄 || '"')) || ' を読めない', 名 || 'のフォルダのパスを確かめてから、もう一度実行する', 1 FROM a, (SELECT column1 AS n, column2 AS 名, column3 AS 欄 FROM (VALUES (0, '設計の文書', '--docs'), (1, 'コード', '--code'), (2, 'テスト', '--tests'))) WHERE 良 AND NOT a ->> ('$."読める"[' || n || ']') ORDER BY n)
  UNION ALL SELECT p, iif(版 IS NULL, p || ' を読めない' || ifnull('(' || 誤 || ')', ''), 'spec.db の版 ' || 版 || ' がスキルの版 ' || 正 || ' と違う'), iif(版 IS NULL, 'generating-specification-ledger で spec.db を作ってから、もう一度実行する', 'spec.db の版に合うスキルの版を入れてから、もう一度実行する'), 1 FROM 台 WHERE NOT ある OR 誤 IS NOT NULL
  UNION ALL SELECT p, p || iif(書 IS NULL, ' の今の回が、欄「書いた中身の指紋」を持たない(前の版のスキルが書いた回か、ほかの作業が欄を消した回)', ' の中身が、今の回を書いたあとに変わった'), iif(書 IS NULL, 'もう一度スキルを実行し、step 3-1(今の文書、コード、テストの読み直し)からやり直す', 'ほかの作業が spec.db を変えていないかを確かめ、残したい変更があれば写しをとってから、もう一度実行する'), 1 FROM 封 WHERE 書 IS NOT 今;
