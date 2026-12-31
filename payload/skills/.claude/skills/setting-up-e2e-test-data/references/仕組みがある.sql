-- setting-up-e2e-test-harness が作る仕組みのファイルが、アプリのリポジトリの e2e/ にあるかの合否。入力: リポジトリ:=<アプリのリポジトリのパス>
-- このスキルが読むか、なければ先へ進めないものだけを見る。準備情報は JSON として読めるかを見て、ほかはあるかだけを見る
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES ('リポジトリ', '引数の形が違う。', 'node ../共通/scripts/shared/確かめる.mjs references/仕組みがある.sql "リポジトリ:=<アプリのリポジトリのパス>" の形で実行する。');
CREATE VIEW 要る物(順, 名) AS VALUES (1, 'info/準備情報.json'), (2, 'e2e.config.ts'), (3, 'package.json'), (4, 'lib/users.mjs'), (5, 'lib/準備の確かめ.e2e.ts'), (6, 'node_modules');
CREATE VIEW 足りない AS
  SELECT 順, 'e2e/' || 名 AS 名 FROM 要る物, 値 WHERE 値.名前 = 'リポジトリ' AND NOT 在るか(つなぐ(値, 'e2e/' || 名))
  UNION ALL SELECT 0, 'e2e/info/準備情報.json(JSON として読めない)' FROM 値 WHERE 名前 = 'リポジトリ' AND 在るか(つなぐ(値, 'e2e/info/準備情報.json'))
    AND 読み解く(全文(つなぐ(値, 'e2e/info/準備情報.json'))) IS NULL;
-- 足りない物が node_modules だけのときは、仕組みはできているので、終了コード 127 で返し、step 2-8 が、入れてよいかを 1 回だけ聞く
CREATE VIEW 入れれば続く AS SELECT count(*) = 1 AND max(名) = 'e2e/node_modules' AS か FROM 足りない;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 名, 名 || ' がない', iif((SELECT か FROM 入れれば続く), 'step 2-8 で、入れてよいかを 1 回だけ聞く', 'setting-up-e2e-test-harness で、E2E テストを実行する仕組みを作ってから、もう一度依頼する'), iif((SELECT か FROM 入れれば続く), 127, 1) FROM 足りない ORDER BY 順;
CREATE VIEW 知らせ(文) AS
  SELECT '理由: ' || group_concat(名, '、' ORDER BY 順) || ' がない。' FROM 足りない HAVING count(*) > 0
  UNION ALL SELECT 'ユーザーが次にすること: setting-up-e2e-test-harness で、E2E テストを実行する仕組みを作ってから、もう一度依頼する。' WHERE EXISTS (SELECT 1 FROM 足りない) AND NOT (SELECT か FROM 入れれば続く);
