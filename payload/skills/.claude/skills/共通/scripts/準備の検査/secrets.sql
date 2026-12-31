-- secrets [<テストケースの JSON>]: secrets/users.env と secrets/generated.env の E2E_USER_<名前>_ID と _PASSWORD の 6 文字以上の値が、info/、lib/、cases/、reports/、e2e.config.ts、work/.e2e/try-files/ にない。
-- ファイルと種類の数だけを出す。テストケースの JSON を渡したときは、そのファイルだけを探す先から外す。同じ <名前> が 2 つのファイルの両方にあるときと、git のリポジトリの中で secrets/ が git の除外にないときも違反にする
-- 事実: 準備の検査/secretsの事実.mjs
-- 先に: 前.sql
-- 先に: ../決まり/秘密.sql
-- 先に: ../決まり/秘密の当たり.sql
-- 後に: 後.sql
CREATE VIEW 確かめ AS SELECT 'secrets' AS 名, '上の行が挙げたファイルから秘密の値を消し、git の除外に、git のルートからのパスで e2e/secrets/ を追加する' AS 直し方;
CREATE TABLE 秘 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '秘密';
INSERT INTO 誤り SELECT 0, 'secrets/ のファイルを読めない(' || 符号 || ')。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 FROM 秘_誤り WHERE 符号 IS NOT NULL;
CREATE TABLE 人 AS SELECT i, file AS f, 名 FROM 秘_人;
INSERT INTO 外れ SELECT 名 || ': secrets/users.env と secrets/generated.env の両方にある(1 か所だけに置く)' FROM 人 WHERE f = 'generated.env' AND 名 IN (SELECT 名 FROM 人 WHERE f = 'users.env') ORDER BY i;
INSERT INTO 外れ SELECT 'secrets/ が git の除外にない(git の除外に、git のルートからのパスで e2e/secrets/ を追加する)' FROM 秘 WHERE j ->> '$.git."中"' AND NOT (j ->> '$.git."フォルダの除外"' AND j ->> '$.git."ファイルの除外"');
INSERT INTO 外れ SELECT 道 || ': 秘密の値が ' || 種類 || ' 種類ある' FROM 秘_当たり WHERE 種類 > 0 ORDER BY 順;
