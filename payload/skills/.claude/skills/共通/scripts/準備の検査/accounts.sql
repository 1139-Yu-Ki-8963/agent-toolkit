-- accounts <テストケースの JSON か -> <準備情報.json>: 準備情報の アカウント の usersFile と addMethod と roles、e2e.config.ts と lib/users.mjs と lib/auth.setup.e2e.ts の利用者の読み方、secrets/ の 2 つのファイルの形の問題を確かめる
-- JSON を渡したときは、前提条件の「だれ:」の呼び名に当たる利用者のいない役割がない。addMethod が「追加できない: 」で始まるときと、呼び名の行がすべて保留にした行のときは、違反にせず注記に出す。出すのは、<名前>、役割、呼び名、数だけ
-- 事実: 準備の検査/事実.mjs
-- 先に: 前.sql
-- 先に: ../決まり/秘密.sql
-- 先に: 表の形.sql
-- 先に: accountsの材料.sql
-- 後に: 後.sql
CREATE VIEW 確かめ AS SELECT 'accounts' AS 名, '上の行が挙げた e2e.config.ts、lib/users.mjs、secrets/ のファイルを、リファレンス「準備のファイルの書き方」の章「lib/users.mjs の雛形」に合わせて直す' AS 直し方;
INSERT INTO 誤り SELECT 0, 'accounts <テストケースの JSON か -> <準備情報.json>。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 WHERE (SELECT count(*) FROM 引数 WHERE ifnull(v, '') <> '' AND i < 2) < 2;
INSERT INTO 読む(道) SELECT v FROM 引数 WHERE i = 1;
INSERT INTO 誤り SELECT 1, 道 || ': JSON でない。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 FROM 読む WHERE 字 IS NOT NULL AND j IS NULL;
CREATE TABLE 果 AS SELECT j AS f FROM 秘_結果;
INSERT INTO 誤り SELECT 2, 'secrets/ のファイルかテストケースの JSON を読めない(' || ifnull(nullif(符号, ''), '.env の形でない') || ')。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 FROM 秘_誤り WHERE 符号 IS NOT NULL AND EXISTS (SELECT 1 FROM 読む WHERE 字 IS NOT NULL);
CREATE TABLE 欄値 AS SELECT 欄, 刈る(iif(regexp('^`(.*)`$', v), substr(v, 2, length(v) - 2), v)) AS v FROM (SELECT k.value AS 欄, 刈る(ifnull(j ->> ('$.categories."アカウント".' || k.value || '.value'), '')) AS v FROM 読む, json_each('["usersFile","addMethod"]') k);
-- 前の版が書いた準備情報の字(「足せない: 」「e2e の seed で足す」)も受け付ける
UPDATE 欄値 SET v = CASE WHEN substr(v, 1, 6) = '足せない: ' THEN '追加できない: ' || substr(v, 7) WHEN substr(v, 1, 14) = 'e2e の seed で足す' THEN 'e2e の seed で追加する' || substr(v, 15) ELSE v END WHERE 欄 = 'addMethod';
CREATE VIEW 仕方 AS SELECT v, substr(v, 1, 8) = 'テストの中で作る' AS 中, substr(v, 1, 8) = '追加できない: ' AS 不可 FROM 欄値 WHERE 欄 = 'addMethod';
CREATE TABLE 字 AS SELECT 中身 ->> '$."設定"' AS 設, 中身 ->> '$."利用者"' AS 利, ifnull(中身 ->> '$."認証"', '') AS 認 FROM ファイル WHERE 名前 = 'コード';
INSERT INTO 外れ SELECT '準備情報の アカウント.usersFile が「' || v || '」で、e2e/secrets/users.env でない' FROM 欄値 WHERE 欄 = 'usersFile' AND v <> 'e2e/secrets/users.env';
INSERT INTO 外れ SELECT '準備情報の アカウント.addMethod が「' || (SELECT group_concat(value, '」「' ORDER BY key) FROM json_each(h)) || '」のどれでも始まらない(「追加できない: 」のあとには理由を書く)' FROM 仕方, (SELECT '["e2e の seed で追加する","サービスが起動のときに","テストの中で作る","追加できない: "]' AS h) WHERE NOT EXISTS (SELECT 1 FROM json_each(h) WHERE substr(v, 1, length(value)) = value);
INSERT INTO 外れ SELECT 'e2e.config.ts がない(credentialsFromSecrets で利用者を読むかを確かめられない)' FROM 字 WHERE 設 IS NULL;
INSERT INTO 外れ SELECT 'e2e.config.ts が、./lib/users.mjs から credentialsFromSecrets を import しない' FROM 字 WHERE NOT regexp('\bimport\s*\{[^}]*\bcredentialsFromSecrets\b[^}]*\}\s*from\s*([''"])\./lib/users\.mjs\1', 設) AND 設 IS NOT NULL;
INSERT INTO 外れ SELECT 'e2e.config.ts が、credentials: credentialsFromSecrets() を持たない' FROM 字 WHERE NOT regexp('\bcredentials\s*:\s*credentialsFromSecrets\s*\(\s*\)', 設) AND 設 IS NOT NULL;
INSERT INTO 外れ SELECT 'e2e.config.ts が、process.loadEnvFile を持つ(secrets/ のファイルは lib/users.mjs だけが読む)' FROM 字 WHERE regexp('\bloadEnvFile\s*\(', 設);
-- lib/users.mjs が書き出す部品
CREATE VIEW 部品 AS SELECT k.key AS i, k.value AS n, regexp('\bexport\s+(?:const|let|var|(?:async\s+)?function\*?)\s+' || k.value || '\b|\bexport\s*\{[^}]*\b' || k.value || '\b[^}]*\}', 利) AS ある FROM 字, json_each('["users","userFor","credentialsFromSecrets","addUser","removeUsers","loginUsers"]') k WHERE 利 IS NOT NULL;
INSERT INTO 外れ SELECT 'lib/users.mjs がない' FROM 字 WHERE 利 IS NULL;
INSERT INTO 外れ SELECT 'lib/users.mjs が、' || n || ' を export しない' FROM 部品 WHERE i < 5 AND NOT ある ORDER BY i;
INSERT INTO 外れ SELECT 'lib/users.mjs が、loginUsers を export しない(アカウント.addMethod が「テストの中で作る」のときは、テストの中で作る利用者をログインの setup から外す)' FROM 部品, 仕方 WHERE 中 AND i = 5 AND NOT ある;
INSERT INTO 外れ SELECT 'lib/auth.setup.e2e.ts が、./users.mjs の loginUsers を回さない(アカウント.addMethod が「テストの中で作る」のときは、テストの中で作る利用者の setup を作らない)' FROM 字, 仕方 WHERE 中 AND (NOT regexp('\bimport\s*\{[^}]*\bloginUsers\b[^}]*\}\s*from\s*([''"])\./users\.mjs\1', 認) OR regexp('\bof\s+users\b', 認));
INSERT INTO 外れ SELECT 'secrets/' || x.value FROM 果, json_each(f, '$.problems') x ORDER BY x.key;
-- 役割の一覧が、users.env の役割と 1 行ずつ揃う(画面を受け取るスキルが、画面を開く役割を選ぶ手がかりにする)
CREATE TABLE 役の行 AS SELECT x.key AS i, x.value ->> '$.name' AS n FROM 読む, json_each(CASE json_type(j, '$.categories."アカウント".roles') WHEN 'array' THEN j -> '$.categories."アカウント".roles' ELSE '[]' END) x;
INSERT INTO 外れ SELECT '準備情報の アカウント.roles に、secrets/users.env の役割「' || x.value || '」の行が ' || (SELECT count(*) FROM 役の行 WHERE n = x.value) || ' 行ある(1 行のはず)' FROM 果, json_each(f, '$.roles') x WHERE (SELECT count(*) FROM 役の行 WHERE n = x.value) <> 1 ORDER BY x.key;
INSERT INTO 外れ SELECT '準備情報の アカウント.roles の行「' || ifnull(n, 'undefined') || '」が、secrets/users.env のどの利用者の _ROLE とも同じ字でない' FROM 役の行 WHERE NOT EXISTS (SELECT 1 FROM 果, json_each(f, '$.roles') x WHERE x.value = n) GROUP BY n ORDER BY min(i);
INSERT INTO 外れ SELECT 'lib/users.mjs の users に、3 行がそろわない既存の利用者 ' || 名 || ' がいる(ID、ROLE、PASSWORD の 3 行がそろわない利用者は、lib/users.mjs の readUsers が除く)' FROM 秘_全員 WHERE n = 0 AND NOT そろう AND name IN (SELECT x.value FROM ファイル, json_each(中身) x WHERE 名前 = '利用者の名前') ORDER BY 名;
INSERT INTO 外れ SELECT 'secrets/users.env と secrets/generated.env に、利用者が 1 人もいない(users.env が' || (f ->> '$.usersFile') || '、generated.env が' || (f ->> '$.generatedFile') || ')' FROM 果 WHERE json_array_length(f, '$.users') + json_array_length(f, '$.generated') = 0;
-- 呼び名に当たる利用者のいない役割
INSERT INTO 注記 SELECT '利用者のいない呼び名: ' || x.key || '(括弧の全角と半角だけが違う _ROLE の利用者が ' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(x.value)) || ' にいる。利用者は追加しない)' FROM 果, json_each(f, '$.widthByRole') x ORDER BY x.id;
CREATE VIEW 保留の役 AS SELECT r.value AS 役 FROM ファイル p, json_each(p.中身, '$."行"') w, 果, json_each(f, '$.missingByName') m, json_each(m.value) r
  WHERE p.名前 = '呼び名' AND m.key = w.value ->> '$[0]' AND json_array_length(w.value, '$[1]') > 0 AND NOT EXISTS (SELECT 1 FROM json_each(w.value, '$[1]') d WHERE d.value NOT IN (SELECT value FROM json_each(p.中身, '$."保留"')));
CREATE TABLE いない AS SELECT x.key AS i, x.value AS 役, x.value IN (SELECT 役 FROM 保留の役) AS 保, 不可 FROM 果, 仕方, json_each(f, '$.missingRoles') x;
INSERT INTO 注記 SELECT '利用者のいない呼び名: ' || 役 || iif(保, '(この呼び名の行は、テストデータの計画の欄「保留にした行」にある)', '(アカウント.addMethod が「追加できない」)') FROM いない WHERE 保 OR 不可 ORDER BY i;
INSERT INTO 外れ SELECT '呼び名「' || 役 || '」: _ROLE がこの呼び名の利用者が、secrets/users.env にも secrets/generated.env にもいない(テスト専用の利用者を追加する)' FROM いない WHERE NOT 保 AND NOT 不可 ORDER BY i;
