-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ accounts.sql
-- accounts <テストケースの JSON か -> <準備情報.json>: 準備情報の アカウント の usersFile と addMethod と roles、e2e.config.ts と lib/users.mjs と lib/auth.setup.e2e.ts の利用者の読み方、secrets/ の 2 つのファイルの形の問題を確かめる
-- JSON を渡したときは、前提条件の「だれ:」の呼び名に当たる利用者のいない役割がない。addMethod が「追加できない: 」で始まるときと、呼び名の行がすべて保留にした行のときは、違反にせず注記に出す。出すのは、<名前>、役割、呼び名、数だけ
-- 事実: 準備の検査/事実.mjs
-- 先に: まとめ.sql/前.sql
-- 先に: ../決まり/まとめ.sql/秘密.sql
-- 先に: まとめ.sql/表の形.sql
-- 先に: まとめ.sql/accountsの材料.sql
-- 後に: まとめ.sql/後.sql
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
-- ■ accountsの材料.sql
-- まとめ.sql/accounts.sql の「先に」(まとめ.sql/表の形.sql のあと): 利用者を読むコードの注記を除いた字を、表「ファイル」の コード に、呼び名ごとの行の ID と保留にした行の ID を 呼び名 に入れる。合否は まとめ.sql/accounts.sql が決める
INSERT INTO ファイル SELECT 'コード', '(事実)', json_object('設定', JS空白(全文('e2e.config.ts')), '利用者', JS空白(全文('lib/users.mjs')), '認証', JS空白(全文('lib/auth.setup.e2e.ts')));
INSERT INTO 表の元(名前, 道, 見出し) SELECT '呼び名のケース', v, '-' FROM 引数 WHERE i = 0 AND ifnull(v, '') NOT IN ('', '-');
-- 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形で、「データ:」が別の行の ID か「前の行」を指さない行
CREATE TABLE 呼_行 AS SELECT k, id, pre FROM (SELECT x.k, x.行 ->> '$.ID' AS id, ifnull(x.行 ->> '$."前提条件"', '') AS pre FROM 表の行 x WHERE x.名前 = '呼び名のケース')
  WHERE regexp('^だれ: [^。]+。画面: [^。]+。データ: .+。$', pre) AND NOT regexp('([A-Za-z]+-[0-9]+|前の行)', (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(pre, '(?:画面|だれ): [^。]+。'))));
-- 「だれ:」の語を、括弧と鉤括弧の外の「、」で分ける
CREATE TABLE 呼_語 AS WITH RECURSIVE w(k, id, n, 残り, 深さ, 今, 出) AS (
    SELECT k, id, 0, (全部の語('だれ: ([^。]+)。', pre) ->> 0) || '、', 0, '', NULL FROM 呼_行
    UNION ALL SELECT k, id, n + 1, substr(残り, 2), 深さ + CASE WHEN instr('(（「', substr(残り, 1, 1)) THEN 1 WHEN instr(')）」', substr(残り, 1, 1)) AND 深さ > 0 THEN -1 ELSE 0 END,
      CASE WHEN substr(残り, 1, 1) = '、' AND 深さ = 0 THEN '' WHEN length(残り) = 1 THEN '' ELSE 今 || substr(残り, 1, 1) END,
      CASE WHEN substr(残り, 1, 1) = '、' AND 深さ = 0 THEN 今 WHEN length(残り) = 1 THEN 今 END FROM w WHERE 残り <> '')
  SELECT k * 1000000 + n AS o, id, 刈る(出) AS 名 FROM w WHERE 刈る(出) NOT IN ('', 'ログインしていない');
CREATE TABLE 呼_保留 AS SELECT 刈る(x.value ->> '$.ID') AS id FROM (SELECT 読み解く(全文('cases/' || (読み解く(全文(v)) ->> '$."工程"') || '/テストデータの計画.json')) AS j FROM 引数 WHERE i = 0 AND ifnull(v, '') NOT IN ('', '-')),
  json_each(iif(json_type(j, '$."保留にした行"') = 'array', j -> '$."保留にした行"', '[]')) x
  WHERE json_type(x.value, '$.ID') = 'text' AND json_type(x.value, '$."理由"') = 'text' AND 刈る(x.value ->> '$.ID') <> '' AND 刈る(x.value ->> '$."理由"') <> '';
INSERT INTO ファイル SELECT '呼び名', '(事実)', json_object(
    '行', json((SELECT json_group_array(json_array(名, json((SELECT json_group_array(id ORDER BY f) FROM (SELECT id, min(o) AS f FROM 呼_語 b WHERE b.名 = a.名 GROUP BY id)))) ORDER BY o) FROM (SELECT 名, min(o) AS o FROM 呼_語 GROUP BY 名) a)),
    '保留', json((SELECT json_group_array(id) FROM 呼_保留)))
  FROM 引数 WHERE i = 0 AND ifnull(v, '') NOT IN ('', '-') AND (SELECT 中身 -> '$."列"' FROM ファイル WHERE 名前 = '呼び名のケース') IS NOT NULL;
-- ■ counts.sql
-- counts <counts.json> <report.json> <準備情報.json>: 試しを全件実行したときの DB の件数が、前とあとで同じ。startedAt が report.json の実行の中の時刻で、tables が DB のカタログから取った表の一覧で、
-- データ.counting.listQuery の文が counts.json と同じで lib/ のコードにあり、removed の表が データ.cleanupRows の表である。counts.json がないときも不合格にする
-- 事実: 準備の検査/事実.mjs
-- 先に: まとめ.sql/前.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'counts' AS 名, '上の行が挙げた件数か info/準備情報.json の データ.counting と データ.cleanupRows を、work/logs/counts.json に合わせて直し、サービスを直して実行し直す' AS 直し方;
INSERT INTO 誤り SELECT 0, 'counts <counts.json> <report.json> <準備情報.json>。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 WHERE (SELECT count(*) FROM 引数 WHERE ifnull(v, '') <> '' AND i < 3) < 3;
CREATE TABLE 材 AS SELECT f, r, n, 読み解く(全文(f)) AS c, 読み解く(全文(r)) AS 果, 読み解く(全文(n)) AS 情, (SELECT 中身 FROM ファイル WHERE 名前 = '件数の事実') AS 実
  FROM (SELECT max(iif(i = 0, v, NULL)) AS f, max(iif(i = 1, v, NULL)) AS r, max(iif(i = 2, v, NULL)) AS n FROM 引数);
INSERT INTO 誤り SELECT 1 + k.key, '読めない: ' || k.value || '。直し方: そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「戻る phase」が指す)', 2 FROM 材, json_each(json_array(n, r)) k WHERE 全文(k.value) IS NULL AND (k.key = 0 OR 情 IS NOT NULL);
INSERT INTO 誤り SELECT 3, r || ': JSON でない。直し方: 試しを実行し直して、report.json を作り直す', 1 FROM 材 WHERE 全文(r) IS NOT NULL AND 果 IS NULL AND 情 IS NOT NULL;
CREATE TABLE 欄 AS SELECT 刈る(CASE json_type(情, '$.categories."データ".counting.listQuery.value') WHEN 'text' THEN 情 ->> '$.categories."データ".counting.listQuery.value' END) AS 問, 刈る(CASE json_type(情, '$.categories."データ".counting.dbFile.value') WHEN 'text' THEN 情 ->> '$.categories."データ".counting.dbFile.value' END) AS 写,
  CASE json_type(情, '$.categories."データ".cleanupRows') WHEN 'array' THEN 情 -> '$.categories."データ".cleanupRows' END AS 消 FROM 材 WHERE 情 IS NOT NULL;
INSERT INTO 外れ SELECT n || ': JSON でない' FROM 材 WHERE 情 IS NULL;
INSERT INTO 外れ SELECT n || ': ' || k.value || ' がない' FROM 材, 欄, json_each('["データ.counting.listQuery","データ.counting.dbFile","データ.cleanupRows"]') k WHERE ifnull(CASE k.key WHEN 0 THEN 問 WHEN 1 THEN 写 ELSE 消 END, '') = '' ORDER BY k.key;
INSERT INTO 外れ SELECT f || ': 読めないか、JSON でない' FROM 材, 欄 WHERE c IS NULL;
-- ここから下は、counts.json と準備情報を読めたときだけ(表「数」が 1 行を持つとき)
-- 事実.mjs は、DB がファイルでないとき(dbFile が「なし」)に、コマンドで取り直した表の一覧だけを渡す。時刻と、DB のファイルの表の一覧は、ここで読む
-- 真 は、3 つの JSON がどれも空の値(null、false、0、空の字)でないこと。空の値があるときは、時刻も表の一覧も読めなかったものとする
CREATE TABLE 数 AS SELECT *, CASE WHEN NOT 真 THEN NULL WHEN 写 = 'なし' THEN 実 -> '$."一覧"' WHEN 写 <> '' AND 在るか(写) THEN 表の一覧(写) END AS 一覧
  FROM (SELECT f, r, n, c, 果, 実, 問, 写, 消, 情, (SELECT min(ifnull(x.value, 'null') NOT IN ('null', 'false', '""') AND NOT (json_type(x.value) IN ('integer', 'real') AND x.value ->> '$' = 0)) FROM json_each(json_array(c, 果, 情)) x) AS 真 FROM 材, 欄 WHERE c IS NOT NULL);
-- 時刻のミリ秒(Date.parse と同じ読み方)。読めない字は NULL。o は 0 が counts.json の startedAt、1 が実行の始まり、2 が report.json を書いた時刻
CREATE TABLE 時 AS SELECT k.key AS o, 時刻の数(k.value) AS ms FROM 数, json_each(json_array(c ->> '$.startedAt', 果 ->> '$.run.startedAt')) k WHERE 真 AND k.type IN ('text', 'integer', 'real')
  UNION ALL SELECT 2, 更新時刻(r) FROM 数 WHERE 真;
CREATE TABLE 表 AS SELECT x.key AS i, x.value AS t FROM 数, json_each(CASE json_type(c, '$.tables') WHEN 'array' THEN c -> '$.tables' ELSE '[]' END) x;
CREATE TABLE 件 AS SELECT k.key AS o, k.value AS 側, x.key AS t, x.id AS i, x.type = 'integer' AND x.value >= 0 AS 可, c -> ('$.' || k.value) -> x.fullkey AS v FROM 数, json_each('["before","after"]') k, json_each(CASE json_type(c, '$.' || k.value) WHEN 'object' THEN c -> ('$.' || k.value) ELSE '{}' END) x;
CREATE TABLE 取 AS SELECT x.key AS i, x.value AS t FROM 数, json_each(一覧, '$.names') x;
CREATE TABLE 消した AS SELECT x.key AS i, ifnull(x.value ->> '$.name', '') AS t FROM 数, json_each(ifnull(消, '[]')) x;
CREATE VIEW 出所 AS SELECT iif(写 = 'なし', 'DB から取り直した表の一覧', 'DB のファイル') AS 名 FROM 数;
INSERT INTO 外れ SELECT f || ': startedAt「' || 表示(c -> '$.startedAt') || '」が、' || r || ' の実行(' || 表示(果 -> '$.run.startedAt') || ' から report.json を書いた時刻まで)の中の時刻でない' FROM 数 WHERE NOT ifnull((SELECT ms FROM 時 WHERE o = 0) BETWEEN (SELECT ms FROM 時 WHERE o = 1) AND (SELECT ms FROM 時 WHERE o = 2), 0);
INSERT INTO 外れ SELECT f || ': tables に表がない' FROM 数 WHERE NOT EXISTS (SELECT 1 FROM 表);
INSERT INTO 外れ SELECT 表.t || CASE WHEN 件.t IS NULL THEN ': 表の一覧にあり、' || k.value || ' にない' ELSE ': ' || k.value || ' の件数「' || 表示(v) || '」が 0 以上の整数でない' END
  FROM 表 JOIN json_each('["before","after"]') k LEFT JOIN 件 ON 件.o = k.key AND 件.t = 表.t WHERE 件.t IS NULL OR NOT 可 ORDER BY 表.i, k.key;
INSERT INTO 外れ SELECT 文 FROM (SELECT min(o * 1000000 + i) AS 順, t || CASE WHEN t NOT IN (SELECT t FROM 表) THEN ': before か after にあり、表の一覧にない' WHEN count(*) = 2 AND min(v) <> max(v) THEN ': 前 ' || 表示(max(iif(o = 0, v, NULL))) || '、後 ' || 表示(max(iif(o = 1, v, NULL))) END AS 文 FROM 件 GROUP BY t) WHERE 文 IS NOT NULL ORDER BY 順;
INSERT INTO 外れ SELECT f || ': listQuery「' || ifnull(c ->> '$.listQuery', '') || '」が、準備情報の データ.counting.listQuery と違う(サービスが listTables の問い合わせの文を書く)' FROM 数 WHERE 問 <> '' AND c ->> '$.listQuery' IS NOT 問;
INSERT INTO 外れ SELECT t || ': 準備情報の データ.counting.listQuery が、表の名前を書き並べている(DB のカタログに問い合わせる)' FROM 表, 数 WHERE instr(問, '''' || t || '''') OR instr(問, '"' || t || '"') ORDER BY i;
INSERT INTO 外れ SELECT '準備情報の データ.counting.listQuery が、lib/ のコードの中にない(listTables が、この文で問い合わせる)' FROM 数 WHERE 問 <> '' AND NOT EXISTS (SELECT 1 FROM json_each(一覧('lib', 1)) x
  WHERE regexp('\.(ts|mts|cts|tsx|js|mjs|cjs|jsx)$', x.value) AND NOT regexp('(^|[\\/])(node_modules|\.npm-cache|\.git|sessions)[\\/]', x.value) AND 大きさ('lib/' || x.value) < 10000000 AND instr(全文('lib/' || x.value), 問));
-- 表の一覧を、DB のファイル(データ.counting.dbFile)か、lib/data.ts の listColumns で取り直した一覧と比べる
INSERT INTO 外れ SELECT 写 || ': 準備情報の データ.counting.dbFile のファイルがない(サービスは、止めるときに表の写し work/logs/counts-db.sqlite を残す)' FROM 数 WHERE 写 NOT IN ('', 'なし') AND NOT 在るか(写);
INSERT INTO 外れ SELECT 写 || ': 表の一覧を読めない(' || (一覧 ->> '$.error') || ')' FROM 数 WHERE 写 NOT IN ('', 'なし') AND 在るか(写) AND 一覧 ->> '$.error' IS NOT NULL;
INSERT INTO 外れ SELECT t || ': ' || 名 || 'にあり、' || f || ' の tables にない' FROM 取, 出所, 数 WHERE t NOT IN (SELECT t FROM 表) ORDER BY i;
INSERT INTO 外れ SELECT t || ': ' || f || ' の tables にあり、' || 名 || 'にない' FROM 表, 出所, 数 WHERE json_type(一覧, '$.names') = 'array' AND t NOT IN (SELECT t FROM 取) ORDER BY i;
-- 実行のたびに立てて止める環境は、止めたあとの DB に入れないので、取り直せないことを違反にしない
CREATE VIEW 取れない AS SELECT 一覧 ->> '$.skip' AS 飛, 一覧 ->> '$.error' AS 誤, json_type(情, '$.categories."データ".db') IS NOT NULL AND 情 ->> '$.categories."環境".shape.shape.value' IS '実行のたびに立てて止める' AS 止める FROM 数 WHERE 写 = 'なし';
INSERT INTO 注記 SELECT '表の一覧を取り直さなかった: ' || ifnull(飛, 誤 || '(実行のたびに立てて止める環境は、実行のあとに DB がない)') FROM 取れない WHERE 飛 IS NOT NULL OR (誤 IS NOT NULL AND 止める);
INSERT INTO 外れ SELECT 誤 || '(データ.counting.dbFile が「なし」のときは、DB から表の一覧を取り直して tables と比べる)' FROM 取れない WHERE 誤 IS NOT NULL AND NOT 止める;
INSERT INTO 外れ SELECT t || ': 準備情報の データ.cleanupRows の表が、' || f || ' の tables にない' FROM 消した, 数 WHERE t NOT IN (SELECT t FROM 表) ORDER BY i;
INSERT INTO 外れ SELECT f || ': removed(removeLoginRows が表ごとに消した行の数)がない' FROM 数 WHERE 消 IS NOT NULL AND json_type(c, '$.removed') IS NOT 'object';
INSERT INTO 外れ SELECT x.key || CASE WHEN x.key NOT IN (SELECT t FROM 消した) THEN ': ' || f || ' の removed にあり、準備情報の データ.cleanupRows にない' ELSE ': removed の数「' || 表示(c -> '$.removed' -> x.fullkey) || '」が 0 以上の整数でない' END
  FROM 数, json_each(CASE json_type(c, '$.removed') WHEN 'object' THEN c -> '$.removed' ELSE '{}' END) x WHERE 消 IS NOT NULL AND (x.key NOT IN (SELECT t FROM 消した) OR NOT (x.type = 'integer' AND x.value >= 0)) ORDER BY x.id;
-- ■ crud.sql
-- crud <report.json>: 群「[準備] テスト用の DB の操作」が、題名の決まった 5 つのテストを持ち、群のテストがすべて合格している
-- 先に: まとめ.sql/前.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'crud' AS 名, '群「[準備] テスト用の DB の操作」の落ちたテストを、lib/data.ts とサービスから直して実行し直す' AS 直し方;
INSERT INTO 誤り SELECT 0, 'crud <report.json>。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 WHERE NOT EXISTS (SELECT 1 FROM 引数);
INSERT INTO 読む(道) SELECT v FROM 引数 WHERE i = 0;
CREATE TABLE 結果 AS SELECT x.key AS i, x.value ->> '$.status' AS status, x.value -> '$.titlePath' AS 題, x.value ->> '$.titlePath[#-1]' AS 末
  FROM 読む, json_each(CASE WHEN json_type(j, '$.run.results') = 'array' THEN j -> '$.run.results' ELSE '[]' END) x
  WHERE ifnull(x.value ->> '$.selected', 0) NOT IN (0, '') AND x.value ->> '$.kind' = 'test' AND x.value ->> '$.titlePath[0]' = '[準備] テスト用の DB の操作';
INSERT INTO 外れ SELECT '群「[準備] テスト用の DB の操作」に、テスト「' || t.value || '」がない'
  FROM json_each('["作成: 極端な値の行を追加して読める","読み取り: 行を読み、数え、表と列の一覧を調べられる","更新: 行の値を変えて読める","削除: 識別用の文字を持つ行だけを消し、件数が前と同じに戻る","誤り: 受け付けなかった行と DB の理由を返し、ほかの行を続ける"]') t
  WHERE NOT EXISTS (SELECT 1 FROM 結果 WHERE replace(末, '行を足して読める', '行を追加して読める') = t.value) ORDER BY t.key;
INSERT INTO 外れ SELECT (SELECT group_concat(value, ' > ') FROM (SELECT value FROM json_each(題) ORDER BY key)) || ': ' || status FROM 結果 WHERE status IS NOT 'passed' ORDER BY i;
-- ■ info.sql
-- info <準備情報.json>: 準備情報が references/準備情報.schema.json の形に合い、画面の部品.components の name が 5 つの種類を持ち、画面の言語が BCP 47 の語で、configSpec がその locale を持ち、
-- データ.db の checkColumn が「<表>: <文字の列>」の形で、marker が E2E- で始まり、どの文字列の値も「<…>」の雛形の字のままでない。形の外れがあるときは、形の外れだけを出す
-- 先に: まとめ.sql/前.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'info' AS 名, '上の行が挙げた info/準備情報.json の欄を、リファレンス「準備情報の雛形」の形に合わせて直す' AS 直し方;
INSERT INTO 誤り SELECT 0, 'info <準備情報.json>。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 WHERE ifnull((SELECT v FROM 引数 WHERE i = 0), '') = '';
INSERT INTO 読む(道) SELECT v FROM 引数 WHERE i = 0;
INSERT INTO 誤り SELECT 1, 道 || ': JSON でない。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 FROM 読む WHERE 字 IS NOT NULL AND j IS NULL;
-- 形の外れは、前の版が空の字で書いた値では止まらないように、埋めてから確かめる。読めないファイルと JSON でないファイルは確かめない
CREATE TABLE 埋 AS SELECT 決まりの結果(道(スキルのフォルダ(), '../共通/scripts/決まり/まとめ.sql/空の字を埋める.sql'),
    json_object('準備情報', json_object('中身', json(j)), '形', json_object('中身', json(全文(道(スキルのフォルダ(), 'references/準備情報.schema.json'))))), NULL) -> '$."出す物"."埋め方".data' AS 値 FROM 読む WHERE j IS NOT NULL;
CREATE TABLE 形 AS SELECT 決まりの結果(道(スキルのフォルダ(), 'scripts/決まり/まとめ.sql/準備情報の決まり.sql'), json_object('準備情報', json_object('中身', json(値))), NULL) -> '$."出す物"' AS r FROM 埋;
-- 形の確かめを流せないとき(形のファイルを読めないなど)は、その文で投げ、書き出す.mjs が終了コード 2 で止まる
CREATE TABLE 投げる(文 TEXT);
CREATE TRIGGER 投げ BEFORE INSERT ON 投げる BEGIN SELECT RAISE(ABORT, NEW.文); END;
INSERT INTO 投げる SELECT r ->> '$."流せない"' FROM 形 WHERE r ->> '$."流せない"' IS NOT NULL;
INSERT INTO 外れ SELECT 道 || ': ' || x.value FROM 読む, 形, json_each(r, '$."外れ"') x ORDER BY x.key;
CREATE TABLE 欄 AS SELECT j, j ->> '$.categories."画面".language.locale.value' AS 語, j ->> '$.categories."画面".language.configSpec.value' AS 設, j ->> '$.categories."データ".db.checkColumn.value' AS 列, j ->> '$.categories."データ".db.marker.value' AS 印 FROM 読む WHERE j IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 外れ);
INSERT INTO 外れ SELECT '画面の部品.components に、name が「' || k.value || '」を持つ行がない' FROM 欄, json_each('["マウスを重ねると出る操作","確認のダイアログ","遅れて出る表示","表示し終わったことの見分け方","一覧を絞り込む操作"]') k
  WHERE NOT EXISTS (SELECT 1 FROM json_each(j, '$.categories."画面の部品".components') x WHERE instr(x.value ->> '$.name', k.value)) ORDER BY k.key;
INSERT INTO 外れ SELECT CASE WHEN NOT regexp('^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$', 語) THEN '画面.language.locale が「' || 語 || '」で、ja-JP のような BCP 47 の語でない' WHEN NOT instr(設, 'locale: ''' || 語 || '''') THEN '画面.language.configSpec が、locale: ''' || 語 || ''' を持たない' END AS 文 FROM 欄 WHERE 文 IS NOT NULL;
INSERT INTO 外れ SELECT 'データ.db.checkColumn が「' || 列 || '」で、「<表>: <文字の列>」の形でない' FROM 欄 WHERE NOT regexp('^[^:\s][^:]*:\s*\S', 列);
INSERT INTO 外れ SELECT 'データ.db.marker が「' || 印 || '」で、E2E- で始まらない' FROM 欄 WHERE substr(印, 1, 4) <> 'E2E-';
-- 雛形の字は、値の全体(囲む ` を外す)が「<…>」で、「</」を持たず、引用符の外の中身が日本語の字を持つもの
CREATE TABLE 木 AS SELECT t.id, t.parent, t.key, t.type, t.atom FROM 欄, json_tree(j) t;
CREATE INDEX 木の親 ON 木(parent);
INSERT INTO 外れ SELECT 道 || ': 中身が「<…>」のまま' FROM (
  WITH RECURSIVE 道筋(id, 道, type, atom) AS (SELECT id, '$', type, atom FROM 木 WHERE parent IS NULL UNION ALL SELECT k.id, 道 || iif(p.type = 'array', '[' || k.key || ']', '.' || k.key), k.type, k.atom FROM 道筋 p JOIN 木 k ON k.parent = p.id)
  SELECT id, 道, 刈る(iif(regexp('^`(.*)`$', 刈る(atom)), substr(刈る(atom), 2, length(刈る(atom)) - 2), atom)) AS s FROM 道筋 WHERE type = 'text' AND instr(atom, '<'))
  WHERE regexp('^<[\s\S]*>$', s) AND NOT instr(s, '</') AND regexp('[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]', (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(substr(s, 2, length(s) - 2), '"[^"]*"|''[^'']*''')))) ORDER BY id;
-- ■ link.sql
-- link <テストケースの JSON> <突き合わせ>: つながる前の行が「なし」の行はつながりが「なし」、ほかの行は「合う」「合わない」「割れたまま」。「合わない」の行は表「テストケースの修正の提案」に同じ ID の行を持ち、
-- 「割れたまま」(前の版の値)の行は、根拠が「判定が割れたまま」で始まる同じ ID の提案の行を持つ
-- 先に: まとめ.sql/前.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'link' AS 名, '上の行が挙げた ID の行の列「つながり」と、表「テストケースの修正の提案」の行を、リファレンス「テストデータの計画と突き合わせの形」に合わせて直す' AS 直し方;
INSERT INTO 誤り SELECT 0, 'link <テストケースの JSON> <突き合わせ>。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 WHERE (SELECT count(*) FROM 引数 WHERE ifnull(v, '') <> '' AND i < 2) < 2;
INSERT INTO 読む(道) SELECT v FROM 引数 WHERE i < 2 ORDER BY i;
INSERT INTO 誤り SELECT 1, CASE WHEN 字 IS NULL THEN '読めない: ' || 道 ELSE 道 || ' を JSON として読めない' END || '。直し方: そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「0 でないときに戻る phase」が決める)', 2 FROM 読む WHERE j IS NULL;
-- 配列の欄の、組の行だけ(n は 引数の番号 + 1)
CREATE VIEW 行 AS SELECT r.n, t.value AS 表, x.key AS k, x.value AS o FROM 読む r, json_each('["テストケース","行","テストケースの修正の提案"]') t, json_each(r.j, '$."' || t.value || '"') x WHERE x.type = 'object';
CREATE VIEW ケース AS SELECT k, CASE WHEN json_type(o, '$.ID') = 'text' THEN o ->> '$.ID' ELSE '' END AS id,
  CASE WHEN json_array_length(o, '$."先に行うテストケース"') > 0 THEN (SELECT group_concat(value, '、') FROM (SELECT value FROM json_each(o, '$."先に行うテストケース"') ORDER BY key)) ELSE 'なし' END AS 前 FROM 行 WHERE n = 1 AND 表 = 'テストケース';
CREATE VIEW 合わせ AS SELECT k, o ->> '$.ID' AS id, ifnull(o ->> '$."つながり"', '') AS つながり, ifnull(o ->> '$."不具合の候補"', '') AS 不具合 FROM 行 WHERE n = 2 AND 表 = '行';
CREATE VIEW 提案 AS SELECT o ->> '$.ID' AS id, ifnull(o ->> '$."根拠"', '') AS 根拠 FROM 行 WHERE n = 2 AND 表 = 'テストケースの修正の提案';
CREATE VIEW 組 AS SELECT c.k, c.id, c.前, a.k IS NOT NULL AS ある, a.つながり, a.不具合, EXISTS (SELECT 1 FROM 提案 p WHERE p.id = c.id) AS 提案あり,
  EXISTS (SELECT 1 FROM 提案 p WHERE p.id = c.id AND substr(p.根拠, 1, 8) = '判定が割れたまま') AS 割れ FROM ケース c LEFT JOIN 合わせ a ON a.id = c.id AND a.k = (SELECT min(k) FROM 合わせ x WHERE x.id = c.id);
INSERT INTO 外れ SELECT 文 FROM (
  SELECT k, 0 AS o, id || ': 突き合わせの行がない' AS 文 FROM 組 WHERE NOT ある
  UNION ALL SELECT k, 1, id || ': つながる前の行が「' || 前 || '」で、つながりが「' || つながり || '」' FROM 組 WHERE ある AND NOT CASE WHEN 前 = 'なし' THEN つながり = 'なし' ELSE つながり IN ('合う', '合わない', '割れたまま') END
  UNION ALL SELECT k, 2, id || ': つながりが「合わない」で、表「テストケースの修正の提案」にこの ID の行がない' FROM 組 WHERE ある AND つながり = '合わない' AND NOT 提案あり
  UNION ALL SELECT k, 3, id || ': つながりが「割れたまま」で、表「テストケースの修正の提案」に、根拠が「判定が割れたまま」で始まるこの ID の行がない' FROM 組 WHERE ある AND つながり = '割れたまま' AND NOT 割れ
  UNION ALL SELECT k, 4, id || ': 不具合の候補が「割れたまま」で、表「テストケースの修正の提案」に、根拠が「判定が割れたまま」で始まるこの ID の行がない' FROM 組 WHERE ある AND 不具合 = '割れたまま' AND NOT 割れ
) ORDER BY k, o;
-- ■ needs.sql
-- needs <テストケースの JSON> <準備情報.json> <突き合わせ>: テストケースの JSON の前提条件(形に合う行)から作った「データ:」の文ごとの ID が、
-- 準備情報の データ.requiredData(name が文と同じ 1 行の caseIds)と同じ。呼び名に当たる利用者は、accounts が見る。
-- 前提条件が形に合わない行は、突き合わせの表「テストケースの修正の提案」に同じ ID の行を持ち、形に合う行は 1 行以上ある。先に準備したほかの工程の行は比べない
-- 先に: まとめ.sql/前.sql
-- 先に: まとめ.sql/表の形.sql
-- 先に: まとめ.sql/前提条件の語.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'needs' AS 名, '上の行が挙げた info/準備情報.json の データ.requiredData の行を、元の JSON の前提条件に合わせて直す' AS 直し方;
INSERT INTO 誤り SELECT 0, 'needs <テストケースの JSON> <準備情報.json> <突き合わせ>。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 WHERE (SELECT count(*) FROM 引数 WHERE ifnull(v, '') <> '' AND i < 3) < 3;
INSERT INTO 読む(道) SELECT v FROM 引数 WHERE i = 1 AND ifnull(v, '') <> '';
INSERT INTO 誤り SELECT 1, 道 || ': JSON でない。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 FROM 読む WHERE 字 IS NOT NULL AND j IS NULL;
INSERT INTO 表の元(名前, 道, 見出し) SELECT iif(i = 0, 'ケース', '提案'), v, iif(i = 0, '-', 'テストケースの修正の提案') FROM 引数 WHERE i IN (0, 2) AND (SELECT count(*) FROM 引数 WHERE i IN (0, 2) AND ifnull(v, '') <> '') = 2 ORDER BY i;
INSERT INTO 誤り SELECT iif(名前 = 'ケース', 2, 3), ifnull((中身 ->> '$."誤り"') || '。直し方: そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「0 でないときに戻る phase」が決める)', パス || ' に、見出し「-」の下の表がない。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す'), 2
  FROM ファイル WHERE (中身 ->> '$."誤り"' IS NOT NULL OR (名前 = 'ケース' AND 中身 = '{}')) AND EXISTS (SELECT 1 FROM 読む WHERE j IS NOT NULL);
INSERT INTO 外れ SELECT '列「' || x.value || '」がない(見出し「(最初の表)」の表)' FROM ファイル, json_each('["ID","前提条件"]') x WHERE 名前 = 'ケース' AND 中身 -> '$."列"' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM json_each(中身, '$."列"') WHERE value = x.value) ORDER BY x.key;
INSERT INTO 表の元(名前, 道, 見出し) SELECT 名前, 道, '-' FROM 他の所 WHERE 実 <> (SELECT ifnull(実体(v), 解く(v)) FROM 引数 WHERE i = 0) ORDER BY 名前;
INSERT INTO 前提の行(工程, id, pre) SELECT 工程, id, pre FROM 前提の元 WHERE 工程 <> '' OR NOT EXISTS (SELECT 1 FROM 外れ) ORDER BY 工程 <> '', 名前, k;
CREATE TABLE 形 AS SELECT * FROM 前提の形;
INSERT INTO 外れ SELECT 'テストケースの JSON に、前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行がない' WHERE NOT EXISTS (SELECT 1 FROM 形 WHERE 工程 = '' AND 合);
INSERT INTO 外れ SELECT id || ': 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でなく、突き合わせの表「テストケースの修正の提案」にこの ID の行がない' FROM 形
  WHERE 工程 = '' AND NOT 合 AND NOT EXISTS (SELECT 1 FROM ファイル, json_each(中身, '$."行"') x WHERE 名前 = '提案' AND x.value ->> '$.ID' = 形.id) ORDER BY n;
CREATE TABLE 文 AS SELECT 工程, n, k, 語 AS 名, id FROM 前提の語 WHERE 種 = 'デ';
CREATE TABLE 要る AS SELECT 名, min(n * 100000 + k) AS o, (SELECT group_concat(json_quote(id), ',' ORDER BY id) FROM (SELECT DISTINCT id FROM 文 b WHERE b.工程 = '' AND b.名 = a.名)) AS 鍵,
  (SELECT group_concat(id, '、' ORDER BY id) FROM (SELECT DISTINCT id FROM 文 b WHERE b.工程 = '' AND b.名 = a.名)) AS 並び FROM 文 a WHERE 工程 = '' GROUP BY 名;
CREATE TABLE 他の鍵 AS SELECT 名, group_concat(json_quote(id), ',' ORDER BY id) AS 鍵 FROM (SELECT DISTINCT 工程, 名, id FROM 文 WHERE 工程 <> '') GROUP BY 工程, 名;
INSERT INTO 外れ SELECT '準備情報.json に、配列 データ.requiredData がない' FROM 読む WHERE ifnull(json_type(j, '$.categories."データ".requiredData'), '') <> 'array';
CREATE TABLE 準備 AS SELECT x.key AS i, iif(x.type = 'object', json_type(x.value, '$.name')) AS 型, iif(x.type = 'object', x.value ->> '$.name') AS 名,
    iif(x.type = 'object' AND json_type(x.value, '$.caseIds') = 'array', x.value -> '$.caseIds', '[]') AS ids
  FROM 読む, json_each(iif(json_type(j, '$.categories."データ".requiredData') = 'array', j -> '$.categories."データ".requiredData', '[]')) x;
CREATE TABLE 対象 AS SELECT * FROM (SELECT *, (SELECT group_concat(v, ',' ORDER BY v) FROM (SELECT DISTINCT iif(type = 'text', json_quote(value), value) AS v FROM json_each(ids))) AS 鍵 FROM 準備) p
  WHERE EXISTS (SELECT 1 FROM 要る w WHERE p.型 = 'text' AND w.名 = p.名 AND w.鍵 IS p.鍵) OR NOT EXISTS (SELECT 1 FROM 他の鍵 o WHERE p.型 = 'text' AND o.名 = p.名 AND o.鍵 IS p.鍵);
CREATE TABLE 合わせ AS SELECT w.o, w.名, w.鍵, w.並び, (SELECT count(*) FROM 対象 p WHERE p.型 = 'text' AND p.名 = w.名) AS 数,
    (SELECT group_concat(v, ',' ORDER BY v) FROM (SELECT DISTINCT iif(x.type = 'text', json_quote(x.value), x.value) AS v FROM 対象 p, json_each(p.ids) x WHERE p.型 = 'text' AND p.名 = w.名)) AS 今の鍵,
    (SELECT group_concat(value, '、' ORDER BY value) FROM (SELECT DISTINCT x.value FROM 対象 p, json_each(p.ids) x WHERE p.型 = 'text' AND p.名 = w.名)) AS 今
  FROM 要る w;
INSERT INTO 外れ SELECT '要るデータの条件(データ.requiredData)「' || 名 || '」' || CASE WHEN 数 = 0 THEN 'の行がない(テストケースの JSON の ' || 並び || ' が使う)'
    WHEN 数 > 1 THEN 'の行が ' || 数 || ' 行ある(1 行のはず)' ELSE 'の欄 caseIds が ' || ifnull(nullif(今, ''), '空') || ' で、テストケースの JSON から作った ' || 並び || ' と違う' END
  FROM 合わせ WHERE 数 <> 1 OR 今の鍵 IS NOT 鍵 ORDER BY o;
INSERT INTO 外れ SELECT '要るデータの条件(データ.requiredData)「' || CASE WHEN 型 IS NULL THEN 'undefined' WHEN 型 IN ('null', 'true', 'false') THEN 型 ELSE 名 END || '」は、テストケースの JSON の前提条件にない'
  FROM 対象 p WHERE NOT EXISTS (SELECT 1 FROM 要る w WHERE p.型 = 'text' AND w.名 = p.名) ORDER BY i;
-- ■ parts.sql
-- parts <準備情報.json>: 欄「プロジェクトが持つ部品」の 1 件ごとに、ファイルがあり、頭に雛形の名前と版の行とプロジェクトの行を持ち、版が欄 version と同じで、
-- lastCheck が決まった形であることと、lib/ と screens/ の下の、頭にプロジェクトの行を持つファイルが、すべて一覧にあることを確かめる
-- 先に: まとめ.sql/前.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'parts' AS 名, '上の行が挙げたファイルの頭の行と、info/準備情報.json の欄「プロジェクトが持つ部品」を合わせて直す' AS 直し方;
INSERT INTO 誤り SELECT 0, 'parts <準備情報.json>。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 WHERE NOT EXISTS (SELECT 1 FROM 引数);
INSERT INTO 読む(道) SELECT v FROM 引数 WHERE i = 0;
CREATE TABLE 一覧の行 AS SELECT x.key AS i, x.value ->> '$.file' AS file, x.value ->> '$.version' AS version, x.value ->> '$.lastCheck' AS 最後
  FROM 読む, json_each(CASE WHEN json_type(j, '$."プロジェクトが持つ部品"') = 'array' THEN j -> '$."プロジェクトが持つ部品"' ELSE '[]' END) x;
INSERT INTO 外れ SELECT 道 || ': 欄「プロジェクトが持つ部品」がない' FROM 読む WHERE json_type(j, '$."プロジェクトが持つ部品"') IS NOT 'array';
CREATE VIEW 対象 AS SELECT DISTINCT file FROM 一覧の行 UNION
  SELECT r.value || '/' || f.value FROM json_each('["lib","screens"]') r, json_each(一覧(r.value, 1)) f
  WHERE ファイルか(r.value || '/' || f.value) AND NOT regexp('(^|/)(node_modules|\.npm-cache|\.git|sessions)/', r.value || '/' || f.value) AND EXISTS (SELECT 1 FROM 読む WHERE json_type(j, '$."プロジェクトが持つ部品"') = 'array');
-- ファイルの頭の 5 行
CREATE TABLE 頭 AS SELECT t.file, l.key AS k, l.value AS 行 FROM 対象 t, json_each(分ける(全文(t.file), '\n')) l WHERE 在るか(t.file) AND l.key < 5;
CREATE INDEX 頭の索引 ON 頭(file);
CREATE VIEW 雛形の行 AS SELECT file, (SELECT 行 FROM 頭 h WHERE h.file = t.file AND regexp('^// 雛形: .* [0-9]+\.[0-9]+\.[0-9]+$', 行) ORDER BY k LIMIT 1) AS 行 FROM (SELECT DISTINCT file FROM 頭) t;
INSERT INTO 外れ SELECT 文 FROM (
  SELECT x.i, 0 AS o, x.file || ': 一覧にあるのに、ファイルがない' AS 文 FROM 一覧の行 x WHERE NOT ifnull(在るか(x.file), 0)
  UNION ALL SELECT x.i, 1, x.file || ': 頭に行「// プロジェクトが持つ。スキルは上書きしない」がない' FROM 一覧の行 x WHERE 在るか(x.file) AND NOT EXISTS (SELECT 1 FROM 頭 h WHERE h.file = x.file AND 行 = '// プロジェクトが持つ。スキルは上書きしない')
  UNION ALL SELECT x.i, 2, x.file || ': 頭に行「// 雛形: <雛形の名前> <版>」がない' FROM 一覧の行 x LEFT JOIN 雛形の行 m ON m.file = x.file WHERE 在るか(x.file) AND m.行 IS NULL AND x.version IS NOT 'なし'
  UNION ALL SELECT x.i, 2, x.file || ': 頭の版 ' || 版 || ' が、一覧の版 ' || ifnull(x.version, 'undefined') || ' と違う'
    FROM 一覧の行 x, (SELECT file, substr(行, length(rtrim(行, '0123456789.')) + 1) AS 版 FROM 雛形の行 WHERE 行 IS NOT NULL) m WHERE m.file = x.file AND 版 IS NOT x.version
  UNION ALL SELECT x.i, 3, x.file || ': 最後に確かめた結果「' || ifnull(x.最後, 'undefined') || '」が、合格、未確認、「不合格: <理由>」のどれでもない' FROM 一覧の行 x WHERE 在るか(x.file) AND NOT regexp('^(合格|未確認|不合格: .+)$', ifnull(x.最後, ''))
) ORDER BY i, o;
INSERT INTO 外れ SELECT file || ': プロジェクトが持つファイルなのに、欄「プロジェクトが持つ部品」にない' FROM (
  SELECT DISTINCT file FROM 頭 WHERE 行 = '// プロジェクトが持つ。スキルは上書きしない' AND regexp('^(lib|screens)/', file)
    AND file NOT IN (SELECT file FROM 一覧の行 WHERE file IS NOT NULL) AND ファイルか(file) ORDER BY regexp('^screens/', file), file);
INSERT INTO 誤り SELECT 1, 道 || ': JSON でない。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 FROM 読む WHERE 字 IS NOT NULL AND j IS NULL;
-- ■ passwords.sql
-- passwords <準備情報.json>: secrets/users.env と secrets/generated.env の E2E_USER_<名前>_PASSWORD の値が、利用者の名前と _ROLE の値、lib/ と cases/ の下の *.e2e.ts のテストの題名、準備情報のすべての文字の値の
-- どれにも、部分の字として含まれない(テストの題名のほかでは、同じ利用者の ID と _ROLE の字の中の一致を数えない)。当たった字は、パスワードを含むので出さず、変数の名前と場所だけを出す
-- 先に: まとめ.sql/前.sql
-- 先に: ../決まり/まとめ.sql/秘密.sql
-- 先に: まとめ.sql/passwordsの当たり.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'passwords' AS 名, '上の行が挙げた場所の題名か準備情報の値を変えるか、使う人にパスワードを変えてもらう' AS 直し方;
CREATE TABLE 材 AS SELECT nullif((SELECT v FROM 引数 WHERE i = 0), '') AS p, (SELECT coalesce(符号, NULL) FROM 秘_誤り) AS 符号;
INSERT INTO 誤り SELECT o, 文 || '。直し方: ' || CASE o WHEN 1 THEN 'そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「戻る phase」が指す)' ELSE '記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す' END, 2 FROM (
  SELECT 0 AS o, 'passwords <準備情報.json>' AS 文 FROM 材 WHERE p IS NULL
  UNION ALL SELECT 1, '読めない: ' || p FROM 材 WHERE p IS NOT NULL AND 全文(p) IS NULL
  UNION ALL SELECT 2, p || ': JSON でない' FROM 材 WHERE 全文(p) IS NOT NULL AND 読み解く(全文(p)) IS NULL
  UNION ALL SELECT 3, 'secrets/ のファイルを読めない(' || iif(符号 = '', '.env の形でない', 符号) || ')' FROM 材 WHERE 読み解く(全文(p)) IS NOT NULL AND 符号 IS NOT NULL);
INSERT INTO 外れ SELECT 'パスワードの変数 ' || 変数 || ' の値が、' || 場所 || ' に含まれる(当たった字は出さない。そのパスワードか、名前か役割か題名を変える)'
  FROM (SELECT min(順) AS i, 変数, 場所 FROM パスワードの当たり, 材 WHERE 読み解く(全文(p)) IS NOT NULL GROUP BY 2, 3) ORDER BY i;
-- ■ passwordsの当たり.sql
-- まとめ.sql/passwords.sql の「先に」(決まり/まとめ.sql/秘密.sql のあと): パスワードの値を含む場所を、表 パスワードの当たり(順, 変数, 場所)にする。値と当たった字は、この表に入れない。合否は まとめ.sql/passwords.sql が決める
-- 場所は、利用者の名前と _ROLE、lib/ と cases/ の下の *.e2e.ts のテストの題名、準備情報のすべての文字の値の順
CREATE TABLE 秘_準備 AS SELECT 読み解く(全文((SELECT nullif(値 ->> 0, '') FROM 値 WHERE 名前 = '引数'))) AS j;
CREATE TABLE 秘_場所(順 INTEGER PRIMARY KEY, 場所 TEXT, 字 TEXT, 題名 INTEGER);
INSERT INTO 秘_場所(場所, 字, 題名) SELECT 場所, 字, 0 FROM (SELECT i, 0 AS k, file || ' の ' || 名 || ' の利用者の名前' AS 場所, name AS 字 FROM 秘_人
  UNION ALL SELECT i, 1, file || ' の ' || 名 || ' の _ROLE', role FROM 秘_人 WHERE role <> '') ORDER BY i, k;
INSERT INTO 秘_場所(場所, 字, 題名) SELECT 道 || ':' || (t.value ->> 0) || ' のテストの題名', t.value ->> 1, 1
  FROM (SELECT d.key AS d, d.value || '/' || f.value AS 道 FROM json_each('["lib","cases"]') d, json_each(一覧(d.value, 1)) f), json_each(題名(道)) t
  WHERE 道 REGEXP '\.e2e\.ts$' AND ファイルか(道) AND 大きさ(道) < 10000000 AND NOT 親(道) REGEXP '(^|[\\/])(node_modules|\.npm-cache|\.git|sessions)$' ORDER BY d, replace(道, '/', char(1)), t.key;
INSERT INTO 秘_場所(場所, 字, 題名) WITH RECURSIVE w(順, 道, 型, v) AS (
    SELECT '', '$', json_type(j), iif(json_type(j) IN ('object', 'array'), j, j ->> '$') FROM 秘_準備 WHERE j IS NOT NULL
    UNION ALL SELECT w.順 || printf('%08d', e.id), w.道 || iif(w.型 = 'array', '[' || e.key || ']', '.' || e.key), e.type, e.value FROM w, json_each(iif(w.型 IN ('object', 'array'), w.v, '[]')) e)
  SELECT '準備情報の文字 ' || 道, v, 0 FROM w WHERE 型 = 'text' AND v <> '' ORDER BY 順;
CREATE TABLE パスワードの当たり AS SELECT h.i * 1000000 + s.順 AS 順, 'E2E_USER_' || h.名 || '_PASSWORD' AS 変数, s.場所 AS 場所 FROM 秘_人 h, 秘_場所 s WHERE h.password <> ''
  AND instr(iif(s.題名, s.字, replace(replace(s.字, iif(h.id <> h.password AND instr(h.id, h.password), h.id, ''), ''), iif(h.role <> h.password AND instr(h.role, h.password), h.role, ''), '')), h.password);
-- ■ paths.sql
-- paths <report.json> <準備情報.json>: 準備情報の 画面.screens の url と、「なし」でない ログイン.urls の 2 つの URL(値の入る区切り :名前 を持たないもの)の 1 つずつに、群「[準備] 画面のパス」の合格したテスト「<パス> を開ける」がある
-- 先に: まとめ.sql/前.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'paths' AS 名, '上の行が挙げたパスを、アプリの設定で公開パスの頭を確かめて、info/準備情報.json の 画面.facts の行「公開パスの頭」と、画面.screens の url か ログイン.urls の 2 つの URL を、頭を含めた実際に開ける形に直し、npm run prep:check -- lib/' || CASE WHEN EXISTS (SELECT 1 FROM 引数 WHERE v = '仕組み') THEN '' ELSE ' cases/<工程>/' END || ' を実行し直す' AS 直し方;
INSERT INTO 誤り SELECT 0, 'paths <report.json> <準備情報.json>。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 WHERE (SELECT count(*) FROM 引数 WHERE ifnull(v, '') <> '' AND i < 2) < 2;
INSERT INTO 読む(道) SELECT v FROM 引数 WHERE i = 1;
INSERT INTO 誤り SELECT 1, 道 || ': JSON でない。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 FROM 読む WHERE 字 IS NOT NULL AND j IS NULL;
INSERT INTO 読む(道) SELECT v FROM 引数 WHERE i = 0;
CREATE VIEW 欲しい AS SELECT u, min(o) AS o FROM (
  SELECT x.key AS o, x.value ->> '$.url' AS u FROM 読む, json_each(j, '$.categories."画面".screens') x WHERE 道 = (SELECT v FROM 引数 WHERE i = 1)
  UNION ALL SELECT 1000000 + k.key, j ->> ('$.categories."ログイン".urls.' || k.value || '.value') FROM 読む, json_each('["loginUrl","homeUrl"]') k WHERE 道 = (SELECT v FROM 引数 WHERE i = 1)
) WHERE typeof(u) = 'text' AND u <> 'なし' AND NOT regexp('/:[^/]', u) GROUP BY u;
CREATE VIEW 結果 AS SELECT x.key AS k, x.value ->> '$.status' AS status, x.value ->> '$.titlePath[#-1]' AS 末 FROM 読む, json_each(j, '$.run.results') x
  WHERE 道 = (SELECT v FROM 引数 WHERE i = 0) AND ifnull(x.value ->> '$.selected', 0) NOT IN (0, '') AND x.value ->> '$.kind' = 'test' AND x.value ->> '$.titlePath[0]' = '[準備] 画面のパス';
INSERT INTO 外れ SELECT CASE WHEN t.status IS NULL THEN w.u || ': 群「[準備] 画面のパス」に、テスト「' || w.u || ' を開ける」がない' ELSE w.u || ': テスト「' || w.u || ' を開ける」が ' || t.status || '(アプリがこのパスで開けない)' END
  FROM 欲しい w LEFT JOIN (SELECT 末, status, min(k) FROM 結果 GROUP BY 末) t ON t.末 = w.u || ' を開ける' WHERE t.status IS NOT 'passed' ORDER BY w.o;
-- ■ pins.sql
-- pins: 版が固定の形で、lockfile と同じで、.npmrc が 2 つの設定を持つ。node_modules が、環境に既に入っている node_modules へのリンクのときは、
-- package-lock.json がなくてもよく、リンク先の node_modules/<名前>/package.json の版が、package.json の版と同じかを見る(package-lock.json があるときは、それとも比べる)
-- 先に: まとめ.sql/前.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'pins' AS 名, 'package.json と package-lock.json と .npmrc の版を、^ と ~ のない同じ版にそろえて入れ直す' AS 直し方;
INSERT INTO 読む(道) VALUES ('package.json');
CREATE VIEW リンク AS SELECT リンクか('node_modules') AS v;
INSERT INTO 読む(道) SELECT 'package-lock.json' FROM リンク WHERE NOT v OR 在るか('package-lock.json');
CREATE TABLE 依存(n TEXT PRIMARY KEY, v TEXT);
INSERT INTO 依存 SELECT x.key, x.value FROM 読む, json_each(CASE WHEN json_type(j, '$.dependencies') = 'object' THEN j -> '$.dependencies' ELSE '{}' END) x WHERE 道 = 'package.json';
INSERT INTO 依存 SELECT x.key, x.value FROM 読む, json_each(CASE WHEN json_type(j, '$.devDependencies') = 'object' THEN j -> '$.devDependencies' ELSE '{}' END) x WHERE 道 = 'package.json' ON CONFLICT(n) DO UPDATE SET v = excluded.v;
INSERT INTO 外れ SELECT 'package.json に e2e がない' WHERE NOT EXISTS (SELECT 1 FROM 依存 WHERE n = 'e2e' AND ifnull(v, '') <> '');
CREATE VIEW 版 AS SELECT d.rowid AS i, d.n, d.v,
  EXISTS (SELECT 1 FROM 読む WHERE 道 = 'package-lock.json') AS 固定, (SELECT j ->> ('$.packages."node_modules/' || d.n || '".version') FROM 読む WHERE 道 = 'package-lock.json') AS 固定の版,
  (SELECT v FROM リンク) AS 繋ぎ, 読み解く(全文('node_modules/' || d.n || '/package.json')) ->> '$.version' AS 繋ぎの版 FROM 依存 d;
INSERT INTO 外れ SELECT 文 FROM (
  SELECT i, 0 AS o, 'package.json: ' || n || ' の版「' || v || '」が、^ や ~ のない版の形でない' AS 文 FROM 版 WHERE NOT regexp('^\d+\.\d+\.\d+$', v)
  UNION ALL SELECT i, 1, 'package-lock.json: ' || n || ' の版が ' || ifnull(固定の版, 'undefined') FROM 版 WHERE 固定 AND 固定の版 IS NOT v
  UNION ALL SELECT i, 2, 'node_modules(環境の node_modules へのリンク): ' || n || ' の版が ' || ifnull(繋ぎの版, 'undefined') FROM 版 WHERE 繋ぎ AND 繋ぎの版 IS NOT v
) ORDER BY i, o;
INSERT INTO 読む(道) VALUES ('.npmrc');
INSERT INTO 外れ SELECT '.npmrc に ' || k.value || ' がない' FROM json_each('["save-exact=true","engine-strict=true"]') k
  WHERE NOT EXISTS (SELECT 1 FROM 読む, json_each(分ける(字, '\n')) l WHERE 道 = '.npmrc' AND 刈る(l.value) = k.value) ORDER BY k.key;
-- ■ prep.sql
-- prep <テストデータの計画> <工程> <report.json> [<テストケースの JSON>]: 作るデータが「なし」でない行ごとに、群「[準備] <工程>-<ID>」のテストが合格
-- テストケースの JSON を渡したときは、呼び名に当たる利用者のいない行と、保留にした行の群を求めない
-- 先に: まとめ.sql/前.sql
-- 先に: まとめ.sql/表の形.sql
-- 先に: まとめ.sql/前提条件の語.sql
-- 先に: ../決まり/まとめ.sql/秘密.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'prep' AS 名, '上の行が挙げた ID の群を、cases/<工程>/準備の確かめ.e2e.ts に追加するか直し、npm run prep:check -- lib/ cases/<工程>/ を実行し直す' AS 直し方;
CREATE VIEW 形 AS SELECT '。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す' AS 末;
INSERT INTO 誤り SELECT 0, 'prep <テストデータの計画> <工程> <report.json> [<テストケースの JSON>]' || 末, 2 FROM 形 WHERE (SELECT count(*) FROM 引数 WHERE i < 3 AND ifnull(v, '') <> '') < 3;
INSERT INTO 誤り SELECT 1, 'secrets/ のファイルかテストケースの JSON を読めない(' || ifnull(nullif(符号, ''), '.env の形でない') || ')' || 末, 2 FROM 秘_場, 秘_誤り, 形 WHERE 元 IS NOT NULL AND 符号 IS NOT NULL;
INSERT INTO 読む(n, 道) SELECT i, v FROM 引数 WHERE i IN (0, 2) ORDER BY i;
INSERT INTO 誤り SELECT 2, iif(字 IS NULL, '読めない: ' || 道, 道 || ' を JSON として読めない') || '。直し方: そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「0 でないときに戻る phase」が決める)', 2 FROM 読む WHERE n = 0 AND j IS NULL;
-- 前提条件から、利用者のいない呼び名を使う行の ID と、テストデータの計画の「保留にした行」の ID を、群を求めない行として集める(計画を読めないときは、保留にした行はない)
INSERT INTO 表の元(名前, 道, 見出し) SELECT 'ケース', 元, '-' FROM 秘_場 WHERE 元 IS NOT NULL;
INSERT INTO 前提の行(工程, id, pre) SELECT 工程, id, pre FROM 前提の元 ORDER BY k;
CREATE TABLE 求めない AS SELECT id FROM 前提の行 WHERE n IN (SELECT n FROM 前提の語 WHERE 工程 = '' AND 種 = 'だ' AND 語 IN (SELECT 名 FROM 秘_欠の表))
  UNION SELECT 刈る(h.value ->> '$.ID') FROM (SELECT 読み解く(全文('cases/' || (j ->> '$."工程"') || '/テストデータの計画.json')) AS 計 FROM 表の元 WHERE 名前 = 'ケース' AND 種 IS NOT NULL AND json_type(j, '$."工程"') = 'text') p,
    json_each(iif(json_type(計, '$."保留にした行"') = 'array', 計 -> '$."保留にした行"', '[]')) h WHERE h.type = 'object' AND json_type(h.value, '$.ID') = 'text' AND 刈る(h.value ->> '$.ID') <> '' AND json_type(h.value, '$."理由"') = 'text' AND 刈る(h.value ->> '$."理由"') <> '';
-- 最初の表の種類(テストケース、計画、突き合わせ)。計画だけが、列「作るデータ」を持つ
CREATE TABLE 表 AS SELECT 道, j, CASE WHEN json_type(j, '$."テストケース"') = 'array' THEN 0
    WHEN json_type(j, '$."作らない理由"') IS NOT NULL OR json_type(j, '$."決めた経緯"') IS NOT NULL OR EXISTS (SELECT 1 FROM json_each(j, '$."行"') x WHERE x.type = 'object' AND json_type(x.value, '$."作るデータ"') IS NOT NULL) THEN 1
    WHEN json_type(j, '$."行"') = 'array' OR json_type(j, '$."テストケースの修正の提案"') IS NOT NULL THEN 0 END AS 計画 FROM 読む WHERE n = 0 AND j IS NOT NULL;
INSERT INTO 誤り SELECT 3, 道 || ' に、見出し「-」の下の表がない' || 末, 2 FROM 表, 形 WHERE 計画 IS NULL;
INSERT INTO 外れ SELECT '列「作るデータ」がない(見出し「(最初の表)」の表)' FROM 表 WHERE 計画 = 0;
CREATE TABLE 行 AS SELECT x.key AS k, iif(json_type(x.value, '$.ID') = 'text', x.value ->> '$.ID', '') AS id, '[準備] ' || (SELECT v FROM 引数 WHERE i = 1) || '-' || iif(json_type(x.value, '$.ID') = 'text', x.value ->> '$.ID', '') AS 群 FROM 表, json_each(j, '$."行"') x
  WHERE 計画 = 1 AND x.type = 'object' AND x.value ->> '$."作るデータ"' IS NOT 'なし';
CREATE TABLE 試 AS SELECT x.key AS k, x.value ->> '$.titlePath[0]' AS 群, ifnull(x.value ->> '$.status', 'undefined') AS 果 FROM 読む, json_each(j, '$.run.results') x WHERE n = 2 AND x.value ->> '$.selected' AND x.value ->> '$.kind' = 'test';
INSERT INTO 外れ SELECT id || ': ' || iif(t.k IS NULL, '「' || r.群 || '」のテストがない', 果) FROM 行 r LEFT JOIN 試 t USING (群) WHERE 果 IS NOT 'passed' AND id NOT IN (SELECT id FROM 求めない) ORDER BY r.k, t.k;
-- ■ proposals.sql
-- proposals <突き合わせ> <前の突き合わせの写し> <テストケースの JSON>: 表「テストケースの修正の提案」の承認が、空(未承認)か、前の写しの同じ ID、元の文、直す案の行と同じ「する」か「しない」である
-- 前の写しで承認を持つ行は、今の表に同じ組と同じ承認で残る。元の文か直す案が変わったときは「承認が外れた提案」として知らせる。前の写しは、突き合わせがまだないときも prepare-e2e-folder が作るので、ないときは違反
-- 元の JSON で片づいた提案: 元の文が、元の JSON の同じ ID の行にないか、画面の URL が決まった提案。前の行なら消えてよく、知らせるだけ。今の表に承認を持ったまま残れば違反(承認が「する」の行が残ると、テストを実行する step が中止し続けるため)
-- 先に: まとめ.sql/前.sql
-- 先に: まとめ.sql/表の形.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'proposals' AS 名, '上の行が挙げた ID の行の承認、元の文、直す案を、前の写しの同じ行に合わせて戻す' AS 直し方;
CREATE VIEW 道 AS SELECT i, v, json_array('今', '前', 'ケース') ->> i AS 名前, json_array('テストケースの修正の提案', '', '-') ->> i AS 見出し, json_array(1, 3, 2) ->> i AS 順 FROM 引数 WHERE i < 3;
INSERT INTO 表の元(名前, 道, 見出し) SELECT 名前, v, iif(i = 2, '-', 'テストケースの修正の提案') FROM 道 WHERE (SELECT count(*) FROM 引数 WHERE ifnull(v, '') <> '' AND i < 3) = 3 AND (i <> 1 OR 在るか(v)) ORDER BY i;
INSERT INTO ファイル SELECT 名前, v, '{"写しがない":true}' FROM 道 WHERE i = 1 AND ifnull(v, '') <> '' AND NOT 在るか(v);
INSERT INTO 誤り SELECT 0, 'proposals <突き合わせ> <前の突き合わせの写し> <テストケースの JSON>。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 WHERE (SELECT count(*) FROM 引数 WHERE ifnull(v, '') <> '' AND i < 3) < 3;
INSERT INTO 誤り SELECT 順, ifnull((中身 ->> '$."誤り"') || '。直し方: そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「0 でないときに戻る phase」が決める)',
  v || ' に、見出し「' || 見出し || '」の下の表がない。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す'), 2 FROM 道 JOIN ファイル USING (名前) WHERE 中身 -> '$."列"' IS NULL AND (名前 <> '前' OR 中身 -> '$."誤り"' IS NOT NULL);
-- 提案の行ごとの、元の JSON の同じ ID の行の字と、画面の URL が決まったか。画面の名前は URL を決めても変わらず、元の文が行に残り続けるので、名前でなく URL で見分ける
CREATE TABLE 元の行 AS SELECT r.k, r.id, r.字, s.種, s.前提, s.手順, s.準備 FROM 元の字 r JOIN 始まり s USING (名前, k) WHERE r.名前 = 'ケース' ORDER BY r.k;
CREATE TABLE 提案の行 AS SELECT p.名前, p.k, p.o, m.字 AS 元の行, 種, 前提, 手順, 準備, o ->> '$."元の文"' AS 文, o ->> '$."根拠"' AS 根拠 FROM (SELECT f.名前, x.key AS k, x.value AS o FROM ファイル f, json_each(中身, '$."行"') x WHERE f.名前 IN ('今', '前')) p
  LEFT JOIN 元の行 m ON m.k = (SELECT min(k) FROM 元の行 q WHERE q.id = p.o ->> '$.ID');
CREATE VIEW 決まった画面 AS SELECT 名前, k, CASE WHEN 元の行 IS NULL OR 文 = '' OR instr(根拠, 'テストケースが画面の URL を決めていない') <> 1 THEN 0
    WHEN 種 = 'external' THEN NOT EXISTS (SELECT 1 FROM (SELECT value FROM json_each(全部の語('「([^」]*)」', 手順)) UNION ALL SELECT value FROM json_each(全部の語('URL: ([^。]*)。', 準備))) WHERE regexp('仮-\d+|<決める値', value))
    WHEN 種 = 'url' AND regexp('^テストケースが画面の URL を決めていない[(（]外部[::]', 根拠) THEN NOT regexp('仮-\d+|<決める値', ifnull(全部の語('画面: ([^。]+)。', 前提) ->> 0, ''))
    WHEN instr(元の行, '画面: ' || 文 || '(') = 0 THEN 0
    ELSE (SELECT regexp('^(https?:\/\/|\/)', 刈る(中)) AND NOT regexp('仮-\d+|<決める値', 中) FROM (SELECT 分ける(substr(元の行, instr(元の行, '画面: ' || 文 || '(') + length('画面: ' || 文 || '(')), '\)') ->> 0 AS 中)) END AS 決 FROM 提案の行;
-- 元の文の「<パスワードの字>」は、字のまま書いたパスワードを写さずに置き換えた字なので、空でない字の並びに当てる
CREATE TABLE 行 AS SELECT 名前, k, o ->> '$.ID' AS id, json_array(o ->> '$.ID', o ->> '$."元の文"', o ->> '$."直す案"') AS 組, o ->> '$."承認"' AS 承認,
  元の行 IS NULL OR 決 OR NOT regexp(replace(逃がす(o ->> '$."元の文"'), '<パスワードの字>', '.+?'), 元の行) AS 片づいた
  FROM 提案の行 JOIN 決まった画面 USING (名前, k);
CREATE VIEW 今 AS SELECT * FROM 行 WHERE 名前 = '今';
CREATE VIEW 前 AS SELECT * FROM 行 WHERE 名前 = '前';
INSERT INTO 外れ SELECT id || ': 承認が「' || 承認 || '」で、元の文が ' || (SELECT v FROM 道 WHERE 名前 = 'ケース') || ' の同じ ID の行にないか、画面の URL が決まった(元の JSON で片づいた提案は、今の突き合わせから消す)' FROM 今 WHERE 承認 <> '' AND 片づいた ORDER BY k;
INSERT INTO 外れ SELECT v || CASE WHEN 中身 ->> '$."写しがない"' THEN ': 前の突き合わせの写しがない(作業のフォルダを書く step の e2eを動かす.mjs prepare-e2e-folder が、突き合わせの写しか、見出しと列の行だけの写しを作る)'
  ELSE ': 見出し「テストケースの修正の提案」の下に、列 ID、元の文、直す案、承認の表がない' END FROM 道 JOIN ファイル USING (名前) WHERE 名前 = '前' AND 中身 -> '$."列"' IS NULL;
-- 前の写しと比べる
CREATE TABLE 比べ AS SELECT 中身 -> '$."列"' IS NOT NULL AS 可 FROM ファイル WHERE 名前 = '前';
INSERT INTO 外れ SELECT id || ': 承認が「' || 承認 || '」で、' || CASE WHEN 承認 NOT IN ('する', 'しない') THEN '「する」か「しない」か未承認でない' WHEN 前の IS NULL THEN '前の突き合わせに ID、元の文、直す案が同じ行がない(このスキルが追加する行の承認は 未承認 にする)' ELSE '前の突き合わせの同じ行の承認「' || 前の || '」と違う' END
  FROM (SELECT *, (SELECT 承認 FROM 前 p WHERE p.組 = 今.組 ORDER BY p.k LIMIT 1) AS 前の FROM 今) WHERE (SELECT 可 FROM 比べ) AND 承認 <> '' AND (承認 NOT IN ('する', 'しない') OR 前の IS NOT 承認) ORDER BY k;
CREATE TABLE 消えた AS SELECT *, 今の IS NULL AND 片づいた AS 済, 今の IS NULL AND EXISTS (SELECT 1 FROM 今 t WHERE t.id = q.id) AS 変 FROM (SELECT *, (SELECT 承認 FROM 今 t WHERE t.組 = 前.組 ORDER BY t.k LIMIT 1) AS 今の FROM 前) q WHERE 承認 <> '' AND 今の IS NOT 承認 ORDER BY k;
INSERT INTO 注記 SELECT CASE WHEN 済 THEN '元の JSON で片づいた提案: ' ELSE '承認が外れた提案: ' END || id || '(前の承認「' || 承認 || '」。' || CASE WHEN 済 THEN '元の文が元の JSON の同じ ID の行にないか、画面の URL が決まった' ELSE '元の文か直す案が変わった' END || ')' FROM 消えた WHERE 済 OR 変 ORDER BY k;
INSERT INTO 外れ SELECT id || ': 前の突き合わせの承認「' || 承認 || '」の行が、' || iif(今の IS NULL, '消されて', '承認を 未承認 か別の値にして') || '、今の突き合わせに残っていない' FROM 消えた WHERE NOT (済 OR 変) ORDER BY k;
-- ■ report.sql
-- report <report.json>...: 選んだテストのすべてが合格し、時々落ちたテストも、止まったテストもない
-- 先に: まとめ.sql/前.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'report' AS 名, 'e2e の実行の結果(report.json)の落ちたテストを、落ちた理由から直し、同じコマンドで実行し直す' AS 直し方;
INSERT INTO 誤り SELECT 0, 'report <report.json>...。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 WHERE NOT EXISTS (SELECT 1 FROM 引数);
INSERT INTO 読む(道) SELECT v FROM 引数 ORDER BY i;
CREATE VIEW 回 AS SELECT n, 道, j -> '$.run' AS r FROM 読む;
INSERT INTO 外れ SELECT 文 FROM (
  SELECT n, 0 AS o, 0 AS k, 道 || ': run.status が ' || ifnull(r ->> '$.status', 'undefined') AS 文 FROM 回 WHERE r ->> '$.status' IS NOT 'passed'
  UNION ALL SELECT n, 1, x.key, 道 || ': summary.' || x.value || ' が ' || ifnull(r ->> ('$.summary.' || x.value), 'undefined') FROM 回, json_each('["failed","interrupted","flaky","skipped"]') x WHERE r ->> ('$.summary.' || x.value) IS NOT 0
  UNION ALL SELECT n, 2, 0, 道 || ': summary.passed が ' || ifnull(r ->> '$.summary.passed', 'undefined') || '、selected が ' || ifnull(r ->> '$.summary.selected', 'undefined') FROM 回 WHERE r ->> '$.summary.selected' IS 0 OR r ->> '$.summary.passed' IS NOT r ->> '$.summary.selected'
  UNION ALL SELECT n, 3, 0, 道 || ': run.errors が ' || json_array_length(r, '$.errors') || ' 件' FROM 回 WHERE json_array_length(r, '$.errors') > 0
) ORDER BY n, o, k;
-- ■ secrets.sql
-- secrets [<テストケースの JSON>]: secrets/users.env と secrets/generated.env の E2E_USER_<名前>_ID と _PASSWORD の 6 文字以上の値が、info/、lib/、cases/、reports/、e2e.config.ts、work/.e2e/try-files/ にない。
-- ファイルと種類の数だけを出す。テストケースの JSON を渡したときは、そのファイルだけを探す先から外す。同じ <名前> が 2 つのファイルの両方にあるときと、git のリポジトリの中で secrets/ が git の除外にないときも違反にする
-- 事実: 準備の検査/secretsの事実.mjs
-- 先に: まとめ.sql/前.sql
-- 先に: ../決まり/まとめ.sql/秘密.sql
-- 先に: ../決まり/まとめ.sql/秘密の当たり.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'secrets' AS 名, '上の行が挙げたファイルから秘密の値を消し、git の除外に、git のルートからのパスで e2e/secrets/ を追加する' AS 直し方;
CREATE TABLE 秘 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '秘密';
INSERT INTO 誤り SELECT 0, 'secrets/ のファイルを読めない(' || 符号 || ')。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 FROM 秘_誤り WHERE 符号 IS NOT NULL;
CREATE TABLE 人 AS SELECT i, file AS f, 名 FROM 秘_人;
INSERT INTO 外れ SELECT 名 || ': secrets/users.env と secrets/generated.env の両方にある(1 か所だけに置く)' FROM 人 WHERE f = 'generated.env' AND 名 IN (SELECT 名 FROM 人 WHERE f = 'users.env') ORDER BY i;
INSERT INTO 外れ SELECT 'secrets/ が git の除外にない(git の除外に、git のルートからのパスで e2e/secrets/ を追加する)' FROM 秘 WHERE j ->> '$.git."中"' AND NOT (j ->> '$.git."フォルダの除外"' AND j ->> '$.git."ファイルの除外"');
INSERT INTO 外れ SELECT 道 || ': 秘密の値が ' || 種類 || ' 種類ある' FROM 秘_当たり WHERE 種類 > 0 ORDER BY 順;
-- ■ table.sql
-- table <JSON> <見出し> [--allow-empty] [--keys <列> <基準の JSON> <基準の見出し> <基準の列>] [<列>=<正規表現> ...]
-- 表は、テストケース、テストデータの計画、突き合わせの JSON の配列の欄。見出し「-」は最初の表。テストケースの表の列は、JSON の欄のままの列(ID など)だけを見る
-- 先に: まとめ.sql/前.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'table' AS 名, '上の行が挙げた表のファイルの行と列を、リファレンス「テストデータの計画と突き合わせの形」の雛形に合わせて直す' AS 直し方;
CREATE VIEW 鍵 AS SELECT i FROM 引数 WHERE v = '--keys' AND i >= 2;
CREATE VIEW 条件 AS SELECT i, v, instr(v, '=') AS 切れ FROM 引数 a WHERE i >= 2 AND v NOT IN ('--allow-empty', '--keys') AND NOT EXISTS (SELECT 1 FROM 鍵 k WHERE a.i BETWEEN k.i AND k.i + 4);
INSERT INTO 誤り SELECT 0, 'table <JSON> <見出し> ...。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 WHERE (SELECT count(*) FROM 引数 WHERE i < 2 AND ifnull(v, '') <> '') < 2;
-- 使う表(n は読む順)
CREATE TABLE 求め AS SELECT 0 AS n, (SELECT v FROM 引数 WHERE i = 0) AS 道, (SELECT v FROM 引数 WHERE i = 1) AS 見出し
  UNION ALL SELECT k.i, (SELECT v FROM 引数 WHERE i = k.i + 2), (SELECT v FROM 引数 WHERE i = k.i + 3) FROM 鍵 k;
INSERT INTO 読む(道) SELECT 道 FROM 求め WHERE 道 IS NOT NULL ORDER BY n;
INSERT INTO 誤り SELECT 1, CASE WHEN 字 IS NULL THEN '読めない: ' || 道 ELSE 道 || ' を JSON として読めない' END || '。直し方: そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「0 でないときに戻る phase」が決める)', 2 FROM 読む WHERE j IS NULL;
CREATE TABLE 表 AS SELECT q.n, q.道, q.見出し, r.j,
    CASE WHEN json_type(r.j, '$."テストケース"') = 'array' THEN CASE WHEN q.見出し = '-' THEN 'テストケース' END
    WHEN json_type(r.j, '$."作らない理由"') IS NOT NULL OR json_type(r.j, '$."決めた経緯"') IS NOT NULL OR EXISTS (SELECT 1 FROM json_each(r.j, '$."行"') x WHERE x.type = 'object' AND json_type(x.value, '$."作るデータ"') IS NOT NULL) THEN CASE WHEN q.見出し = '-' THEN '計画' END
    WHEN q.見出し = 'テストケースの修正の提案' AND json_type(r.j, '$."テストケースの修正の提案"') = 'array' THEN '提案'
    WHEN q.見出し = '-' AND (json_type(r.j, '$."行"') = 'array' OR json_type(r.j, '$."テストケースの修正の提案"') IS NOT NULL) THEN '突き合わせ' END AS 種
  FROM 求め q JOIN 読む r ON r.道 = q.道 GROUP BY q.n;
INSERT INTO 誤り SELECT 2, 道 || ' に、見出し「' || 見出し || '」の下の表がない。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 FROM 表 WHERE 種 IS NULL;
INSERT INTO 誤り SELECT 3, '条件の形が違う: ' || v || '。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 FROM 条件 WHERE 切れ < 2;
CREATE VIEW 列 AS SELECT t.n, c.value AS 列, c.key AS c FROM 表 t, json_each(CASE t.種 WHEN '計画' THEN '["ID","作るデータ","作るとき","消すとき","消し方","読むデータ","fixture"]'
  WHEN '突き合わせ' THEN '["ID","種類","扱い","アプリの実際","不具合の候補","つながり","根拠"]' WHEN '提案' THEN '["ID","元の文","直す案","根拠","承認"]'
  ELSE '["ID","対象","テスト観点","確かめること","テスト技法","前提条件","つながる前の行","準備","手順","期待結果","結果"]' END) c;
CREATE TABLE 行 AS SELECT t.n, x.key AS k, x.value AS o, t.種 FROM 表 t, json_each(t.j, '$."' || CASE t.種 WHEN 'テストケース' THEN 'テストケース' WHEN '提案' THEN 'テストケースの修正の提案' ELSE '行' END || '"') x WHERE x.type = 'object';
CREATE VIEW 値の AS SELECT r.n, r.k, l.列, CASE WHEN json_type(r.o, '$."' || l.列 || '"') IS NOT 'text' OR (r.種 = '提案' AND l.列 = '承認' AND r.o ->> '$."承認"' = '未承認') THEN '' ELSE r.o ->> ('$."' || l.列 || '"') END AS v FROM 行 r JOIN 列 l ON l.n = r.n;
CREATE TABLE 違反(i INTEGER, o INTEGER, k INTEGER, 文 TEXT);
-- 列がない(--keys の列、基準の列、条件の列)
CREATE VIEW 使う列 AS SELECT k.i, 0 AS n, (SELECT v FROM 引数 WHERE i = k.i + 1) AS 列, 1 AS o FROM 鍵 k UNION ALL SELECT k.i, k.i, (SELECT v FROM 引数 WHERE i = k.i + 4), 0 FROM 鍵 k
  UNION ALL SELECT i, 0, substr(v, 1, 切れ - 1), 0 FROM 条件;
INSERT INTO 違反 SELECT u.i, u.o, 0, '列「' || u.列 || '」がない(見出し「' || CASE WHEN t.見出し = '-' THEN '(最初の表)' ELSE t.見出し END || '」の表)' FROM 使う列 u JOIN 表 t ON t.n = u.n
  WHERE NOT EXISTS (SELECT 1 FROM 列 l WHERE l.n = u.n AND l.列 = u.列);
CREATE VIEW 基準 AS SELECT k.i, v.k, v.v FROM 鍵 k JOIN 値の v ON v.n = k.i AND v.列 = (SELECT v FROM 引数 WHERE i = k.i + 4);
CREATE VIEW 今 AS SELECT k.i, v.k, v.v FROM 鍵 k JOIN 値の v ON v.n = 0 AND v.列 = (SELECT v FROM 引数 WHERE i = k.i + 1);
INSERT INTO 違反 SELECT b.i, 2, b.k, b.v || ': 行が ' || (SELECT count(*) FROM 今 g WHERE g.i = b.i AND g.v = b.v) || ' 行ある(1 行のはず)' FROM 基準 b WHERE (SELECT count(*) FROM 今 g WHERE g.i = b.i AND g.v = b.v) <> 1;
INSERT INTO 違反 SELECT g.i, 3, min(g.k), g.v || ': 基準の表にない行' FROM 今 g WHERE NOT EXISTS (SELECT 1 FROM 基準 b WHERE b.i = g.i AND b.v = g.v) GROUP BY g.i, g.v;
INSERT INTO 違反 SELECT c.i, 2, v.k, (SELECT x.v FROM 値の x WHERE x.n = 0 AND x.k = v.k AND x.列 = 'ID') || ': 列「' || v.列 || '」が /' || substr(c.v, c.切れ + 1) || '/ に合わない'
  FROM 条件 c JOIN 値の v ON v.n = 0 AND v.列 = substr(c.v, 1, c.切れ - 1) WHERE c.切れ >= 2 AND NOT regexp(substr(c.v, c.切れ + 1), v.v);
INSERT INTO 外れ SELECT 文 FROM 違反 ORDER BY i, o, k;
INSERT INTO 外れ SELECT '見出し「' || 見出し || '」の表が 0 行' FROM 表 WHERE n = 0 AND NOT EXISTS (SELECT 1 FROM 行 WHERE n = 0) AND NOT EXISTS (SELECT 1 FROM 引数 WHERE v = '--allow-empty' AND i >= 2);
-- ■ teardown.sql
-- teardown <準備情報.json>: lib/users.mjs が addUser と removeUsers を書き出し、lib/services/ のコードが、終わりの件数(after)を書いたあとで removeUsers を呼ぶ。
-- 2 つの関数は、lib/data.ts の DB の操作と同じ接続を引数で受け、サービスは、その接続を渡して呼ぶ(addUser(<役割>, db)、removeUsers(db))。
-- 環境.shape.shape が「実行のたびに立てて止める」のときは、テスト用の DB を消す。sqlite は、DB のファイル(データ.db.command)が残っていず、表の写し(データ.counting.dbFile)を持つ。ほかの DB は、ボリュームごと消すコマンドを持つ
-- 先に: まとめ.sql/前.sql
-- 先に: まとめ.sql/teardownのコード.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'teardown' AS 名, 'lib/users.mjs の addUser と removeUsers の引数と、lib/services/ の呼び出しの順を、リファレンス「準備のファイルの書き方」に合わせて直す' AS 直し方;
CREATE TABLE 材 AS SELECT p, 読み解く(全文(p)) AS 情, (SELECT 中身 FROM ファイル WHERE 名前 = 'コード') AS j FROM (SELECT nullif((SELECT v FROM 引数 WHERE i = 0), '') AS p);
INSERT INTO 誤り SELECT o, 文 || '。直し方: ' || CASE o WHEN 1 THEN 'そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「戻る phase」が指す)' ELSE '記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す' END, 2 FROM (
  SELECT 0 AS o, 'teardown <準備情報.json>' AS 文 FROM 材 WHERE p IS NULL
  UNION ALL SELECT 1, '読めない: ' || p FROM 材 WHERE p IS NOT NULL AND 全文(p) IS NULL
  UNION ALL SELECT 2, p || ': JSON でない' FROM 材 WHERE 全文(p) IS NOT NULL AND 情 IS NULL);
INSERT INTO 外れ SELECT 'lib/users.mjs: ' || CASE WHEN NOT 出す THEN '追加した利用者を' || iif(名 = 'addUser', '追加する', '消す') || '関数 ' || 名 || ' を export しない' ELSE 名 || ' が、DB の接続を受ける引数を持たない(lib/data.ts の DB の操作と同じ接続を受ける)' END
  FROM (SELECT x.key AS i, x.value AS 名, s, s REGEXP '\bexport\s+(?:const|let|var|(?:async\s+)?function\*?)\s+' || x.value || '\b|\bexport\s*\{[^}]*\b' || x.value || '\b[^}]*\}' AS 出す FROM (SELECT j ->> '$."利用者"' AS s FROM 材), json_each('["addUser","removeUsers"]') x)
  WHERE NOT 出す OR NOT s REGEXP '\bfunction\s+' || 名 || '\s*\(\s*[A-Za-z_$]|\b' || 名 || '\s*=\s*(?:async\s*)?\(\s*[A-Za-z_$]' ORDER BY i;
CREATE TABLE 台 AS SELECT x.key AS i, x.value ->> '$."道"' AS 道, x.value ->> '$."字"' AS s, (x.value ->> '$."字"') REGEXP 'removeUsers\s*\(' AS 呼ぶ FROM 材, json_each(j, '$."サービス"') x;
INSERT INTO 外れ SELECT 'lib/services/: removeUsers を呼ぶサービスがない(止まるときに、追加した利用者を消す)' WHERE NOT EXISTS (SELECT 1 FROM 台 WHERE 呼ぶ);
INSERT INTO 外れ SELECT 道 || ': ' || x.value || ' を、DB の接続を渡さずに呼んでいる(' || iif(x.value = 'addUser', 'addUser(<役割>, db)', 'removeUsers(db)') || ' の形で呼ぶ)' FROM 台, json_each(全部の語('\b(addUser|removeUsers)\s*\(\s*\)', s)) x ORDER BY i, x.key;
-- 最後の「removeUsers(」のあとに after がある
INSERT INTO 外れ SELECT 道 || ': removeUsers を、終わりの件数(after)を書く前に呼んでいる(件数の確かめの前と後がずれる)' FROM 台 WHERE 呼ぶ AND s REGEXP 'after(?![\s\S]*removeUsers\()' ORDER BY i;
CREATE TABLE 庫 AS SELECT p, 情 ->> '$.categories."データ".db.kind.value' AS 種, 刈る(ifnull(情 ->> '$.categories."データ".db.command.value', '')) AS 本, 刈る(ifnull(情 ->> '$.categories."データ".counting.dbFile.value', '')) AS 写
  FROM 材 WHERE 情 ->> '$.categories."環境".shape.shape.value' = '実行のたびに立てて止める';
INSERT INTO 外れ SELECT 本 || ': テスト用の DB のファイルが、止めたあとに残っている(サービスは、表の写しを作ってから消す)' FROM 庫 WHERE 種 = 'sqlite' AND 本 <> '' AND 在るか(本);
INSERT INTO 外れ SELECT p || ': データ.counting.dbFile が、表の写し(例: work/logs/counts-db.sqlite)を指していない' FROM 庫 WHERE 種 = 'sqlite' AND 写 IN ('', 'なし', 本);
INSERT INTO 外れ SELECT 'lib/services/: 止めるときに、テスト用の DB をボリュームごと消すコマンド(down -v か --volumes か volume rm か supabase stop … --no-backup)がない' FROM 庫 WHERE 種 IS NOT 'sqlite'
  AND NOT ifnull((SELECT group_concat(s, char(10) ORDER BY i) FROM 台), '') REGEXP '\bdown\b[\s\S]{0,80}?([''"\s]-v\b|--volumes)|volume[''"]?\s*,\s*[''"]rm\b|volume rm\b|\bsupabase\b[\s\S]{0,40}?\bstop\b[\s\S]{0,80}?--no-backup\b';
-- ■ teardownのコード.sql
-- まとめ.sql/teardown.sql の「先に」: lib/users.mjs と lib/services/ のコードから注記を除いた字を、表「ファイル」の コード に入れる。引数の形の誤りと合否は まとめ.sql/teardown.sql が決める
INSERT INTO ファイル SELECT 'コード', '(事実)', json_object(
  '利用者', ifnull(JS空白(全文('lib/users.mjs')), ''),
  'サービス', json((SELECT json_group_array(json_object('道', 道, '字', JS空白(全文(道))) ORDER BY replace(道, '/', char(1)))
    FROM (SELECT 'lib/services/' || value AS 道 FROM json_each(一覧('lib/services', 1)))
    WHERE ファイルか(道) AND 大きさ(道) < 10000000 AND 道 REGEXP '\.(ts|mts|cts|tsx|js|mjs|cjs|jsx)$' AND NOT 親(道) REGEXP '(^|[\\/])(node_modules|\.npm-cache|\.git|sessions)$')));
-- ■ telemetry.sql
-- telemetry: 保存した利用データの送信の設定が止めた状態で、e2e の telemetry の出力が Status: disabled を持つ
-- 事実: 準備の検査/telemetryの事実.mjs
-- 先に: まとめ.sql/前.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'telemetry' AS 名, 'lib/run-e2e.mjs と .config/e2e/telemetry.json を、利用データの送信を止める形に直す' AS 直し方;
INSERT INTO 読む(道) VALUES ('.config/e2e/telemetry.json');
INSERT INTO 外れ SELECT '.config/e2e/telemetry.json の enabled が false でない' FROM 読む WHERE json_type(j, '$.enabled') IS NOT 'false';
INSERT INTO 外れ SELECT 'e2e の telemetry の出力が「Status: disabled」を持たない' FROM ファイル WHERE 名前 = '実行' AND NOT (中身 ->> '$."終了"' IS 0 AND instr(中身 ->> '$."出力"', 'Status: disabled') > 0);
-- ■ tryfiles.sql
-- tryfiles [<工程>]: cases/<工程>/ に、名前が「試し-」で始まるファイルがない。<工程> を渡すと、ほかの工程の残りにそう書く
-- 先に: まとめ.sql/前.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'tryfiles' AS 名, 'cases/<工程>/ の「試し-」で始まるファイルを work/.e2e/try-files/ に 試し-<工程>-<ID>.e2e.ts の名前で移し、import のパスの頭を ../../../lib/ にする' AS 直し方;
INSERT INTO 外れ SELECT 'cases/' || d.value || '/' || f.value || ': 試しのファイルが残っている' || CASE WHEN ifnull((SELECT v FROM 引数 WHERE i = 0), '') <> '' AND d.value <> (SELECT v FROM 引数 WHERE i = 0) THEN '(ほかの工程の残り。その工程の準備で移すか、e2e のフォルダの外に移す)' ELSE '' END
  FROM json_each(一覧('cases', 0)) d, json_each(CASE WHEN フォルダか('cases/' || d.value) THEN 一覧('cases/' || d.value, 0) ELSE '[]' END) f
  WHERE substr(f.value, 1, 3) = '試し-' ORDER BY d.value, f.value;
-- ■ undecided.sql
-- undecided <テストケースの JSON> <突き合わせ>: テストケースが値か画面の URL を決めていない行は、種類に「値を決めていない」を持ち、根拠の合う提案の行を持つ。
-- 画面の URL、利用者、データのどれかを決めていない行は、試しのテストのファイルを持たない(試しは、この行の始まりに届かないため)
-- 値を決めていない行: 準備、手順、期待結果、前提条件の「画面:」のほかに仮-番号を持つ行。画面の URL を決めていない行: 始まりが undecided の行(仮-番号の画面、括弧のない画面、URL を持たない「なし(外部: …)」)
-- 先に: まとめ.sql/前.sql
-- 先に: まとめ.sql/表の形.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'undecided' AS 名, '上の行が挙げた ID の種類と提案の行を直し、試しのファイルがあれば消す' AS 直し方;
CREATE VIEW 道 AS SELECT i, v, json_array('ケース', '合わせ') ->> i AS 名前 FROM 引数 WHERE i < 2;
INSERT INTO 表の元(名前, 道, 見出し) SELECT x.value ->> 0, v, x.value ->> 2 FROM json_each('[["ケース",0,"-"],["合わせ",1,"-"],["提案",1,"テストケースの修正の提案"]]') x JOIN 引数 ON i = x.value ->> 1 WHERE (SELECT count(*) FROM 引数 WHERE ifnull(v, '') <> '' AND i < 2) = 2 ORDER BY x.key;
INSERT INTO 誤り SELECT 0, 'undecided <テストケースの JSON> <突き合わせ>。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 WHERE (SELECT count(*) FROM 引数 WHERE ifnull(v, '') <> '' AND i < 2) < 2;
INSERT INTO 誤り SELECT 1 + i, ifnull((中身 ->> '$."誤り"') || '。直し方: そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「0 でないときに戻る phase」が決める)',
  v || ' に、見出し「-」の下の表がない。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す'), 2 FROM 道 JOIN ファイル USING (名前) WHERE 中身 -> '$."列"' IS NULL;
INSERT INTO 外れ SELECT '列「' || 列 || '」がない(見出し「(最初の表)」の表)' FROM (SELECT x.key AS k, x.value ->> 0 AS 表, x.value ->> 1 AS 列 FROM json_each('[["ケース","ID"],["ケース","前提条件"],["ケース","準備"],["ケース","手順"],["ケース","期待結果"],["合わせ","種類"],["合わせ","ID"]]') x)
  JOIN ファイル ON 名前 = 表 WHERE 中身 -> '$."列"' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM json_each(中身, '$."列"') WHERE value = 列) ORDER BY k LIMIT 1;
CREATE VIEW 行 AS SELECT 名前, x.key AS k, x.value AS o, x.value ->> '$.ID' AS id FROM ファイル, json_each(中身, '$."行"') x WHERE 名前 IN ('ケース', '合わせ', '提案');
CREATE TABLE 組 AS SELECT c.k, c.id, c.o, c.o ->> '$."前提条件"' AS 前提, (SELECT 種 FROM 始まり s WHERE s.k = c.k) = 'undecided' AS 画面なし,
  (SELECT o ->> '$."種類"' FROM 行 m WHERE m.名前 = '合わせ' AND m.id = c.id ORDER BY m.k LIMIT 1) AS 種類 FROM 行 c WHERE c.名前 = 'ケース' AND NOT EXISTS (SELECT 1 FROM 外れ);
-- 仮-番号を持つ欄。前提条件は、「画面: 〜。」を除いて見る
CREATE TABLE 欄 AS SELECT k, x.key AS n, x.value AS 列 FROM 組, json_each('["準備","手順","期待結果"]') x WHERE regexp('仮-\d+', o ->> ('$."' || x.value || '"'))
  UNION ALL SELECT k, 3, '前提条件' FROM 組 WHERE regexp('仮-\d+', replace(前提, ifnull(全部の語('画面: [^。]+。', 前提) ->> 0, ''), ''))
  UNION ALL SELECT k, 4, '前提条件の「画面:」' FROM 組 WHERE 画面なし;
CREATE VIEW 見 AS SELECT *, instr('、' || 種類 || '、', '、値を決めていない、') > 0 AS 種類あり, EXISTS (SELECT 1 FROM 欄 r WHERE r.k = 組.k AND n < 4) AS 値なし FROM 組;
CREATE VIEW 根拠 AS SELECT id, o ->> '$."根拠"' AS v FROM 行 WHERE 名前 = '提案';
INSERT INTO 外れ SELECT 文 FROM (
  SELECT k, 0 AS n, id || ': 列「' || (SELECT group_concat(列, '」「' ORDER BY n) FROM 欄 r WHERE r.k = 見.k) || '」に、テストケースが決めていない値か画面の URL があり、種類が「値を決めていない」を持たない' AS 文 FROM 見 WHERE 種類 IS NOT NULL AND NOT 種類あり AND (値なし OR 画面なし)
  UNION ALL SELECT k, 1, id || ': テストケースが値を決めていない行で、表「テストケースの修正の提案」に、根拠が「テストケースが値を決めていない」で始まるこの ID の行がない' FROM 見
    WHERE 種類 IS NOT NULL AND (値なし OR (種類あり AND NOT 画面なし)) AND NOT EXISTS (SELECT 1 FROM 根拠 p WHERE p.id = 見.id AND instr(v, 'テストケースが値を決めていない') = 1)
  UNION ALL SELECT k, 2, id || ': 前提条件の「画面:」の URL をテストケースが決めていない行で、表「テストケースの修正の提案」に、根拠が「テストケースが画面の URL を決めていない」で始まるこの ID の行がない' FROM 見
    WHERE 種類 IS NOT NULL AND 画面なし AND NOT EXISTS (SELECT 1 FROM 根拠 p WHERE p.id = 見.id AND instr(v, 'テストケースが画面の URL を決めていない') = 1)
) ORDER BY k, n;
-- 試しのファイル。持ち主がこの工程のものだけを見る。work/.e2e/try-files/ の持ち主は、名前「試し-<工程>-<ID>」か、旧い名前のときは、中のテスト名「試し <工程>-<ID>」が 1 つの工程だけを指すときの工程
CREATE VIEW 工程の AS SELECT j ->> '$."工程"' AS 工程 FROM 表の元 WHERE 名前 = 'ケース';
CREATE VIEW 試しの名 AS SELECT o * 100000 + x.key AS n, o, d || '/' || x.value AS 道, 全部の語('^試し-(.+)\.e2e\.[a-z]+$', x.value) ->> 0 AS 残 FROM (SELECT 0 AS o, 'cases/' || 工程 AS d FROM 工程の UNION ALL SELECT 1, 'work/.e2e/try-files') q, json_each(一覧(d, 0)) x WHERE regexp('^試し-[^/]+\.e2e\.[a-z]+$', x.value) AND ファイルか(d || '/' || x.value);
CREATE VIEW 試し AS SELECT n, 道, iif(o = 1 AND 名の工程 IS NOT NULL, substr(残, 4), 残) AS id FROM (SELECT *, 全部の語('^(単体|結合|総合)-.+$', 残) ->> 0 AS 名の工程 FROM 試しの名) q
  WHERE o = 0 OR ifnull(名の工程, (SELECT iif(count(*) = 1, max(s.value), NULL) FROM json_each('["単体","結合","総合"]') s WHERE EXISTS (SELECT 1 FROM json_each(全部の語('[''"`]試し ' || s.value || '-([^\s''"`()]+)', ifnull(全文(道), ''))) m WHERE m.value = 残))) = (SELECT 工程 FROM 工程の);
INSERT INTO 外れ SELECT c.id || ': ' || 理由 || 'に、試しのテストのファイル ' || t.道 || ' がある(試しを書かず、修正の提案だけにする)' FROM (
  SELECT k, id, CASE WHEN 画面なし THEN '前提条件の「画面:」の URL をテストケースが決めていない行'
    WHEN regexp('仮-\d+', ifnull(全部の語('だれ: ([^。]+)。', 前提) ->> 0, '')) OR regexp('データ: .*仮-\d+.*。\s*$', 前提) THEN '前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行(テストケースが利用者かデータを決めていない行)' END AS 理由 FROM 組) c
  JOIN 試し t ON t.id = c.id WHERE 理由 IS NOT NULL ORDER BY c.k, t.n;
-- ■ urls.sql
-- urls <テストケースの JSON か -> <準備情報.json> [仕組み]: テストのファイルは、その行の始まりの画面の URL と、総合の手順の途中で開いてよい URL(その手順の注記の下だけ)と、
-- clearState か credentials.user のあとのログインの画面だけを開く。lib/auth.setup.e2e.ts は、ログインの画面とログインのあとの最初の画面だけを開く。ほかの部品は、どの URL も開かない。
-- 読む部品は、相対のパス(根の中の、テストのファイルでない物)と、node: と e2e と @e2e-dev/web だけ。違反は、ファイルの 1 行に 1 つだけ出す。「仕組み」は、同じ違反の行を 1 回だけ出す
-- 先に: まとめ.sql/前.sql
-- 先に: まとめ.sql/表の形.sql
-- 先に: まとめ.sql/urlsのコード.sql
-- 先に: ../決まり/まとめ.sql/画面を開く呼び出し.sql
-- 先に: まとめ.sql/urlsの材料.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'urls' AS 名, CASE WHEN EXISTS (SELECT 1 FROM 引数 WHERE v = '仕組み') THEN '上の行が挙げたファイルの URL を開く呼び出しを、cases/<工程>/ と試しのファイルは前提条件の「画面:」の URL だけを開き、lib/ は auth.setup だけが準備情報の ログイン.urls の URL を開く形に直す' ELSE '上の行が挙げたファイルの URL を開く呼び出しを、前提条件の「画面:」の URL 1 つだけの形に直す' END AS 直し方;
CREATE TABLE 開 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '開く';
INSERT INTO 誤り SELECT 0, j ->> '$."誤り"', 2 FROM 開 WHERE j ->> '$."誤り"' IS NOT NULL;
CREATE TABLE 群 AS SELECT x.key AS g, x.value ->> '$."訳"' AS 訳, x.value AS o FROM 開, json_each(開.j, '$."群"') x;
CREATE TABLE 開行 AS SELECT g, x.value ->> '$.ID' AS 件, x.value AS o FROM 群, json_each(群.o, '$."行"') x;
CREATE TABLE 開ファ AS SELECT g, x.key AS f, x.value ->> '$."道"' AS 道, x.value AS o, (x.value ->> '$."道"') = (開.j ->> '$."認証"') AS 認 FROM 開, 群, json_each(群.o, '$."ファイル"') x;
CREATE TABLE 呼 AS SELECT g, f, 道, 認, c.key AS n, c.value ->> '$."行"' AS 行, c.value ->> '$.url' AS u, c.value ->> '$."字"' AS 字, c.value ->> '$.ID' AS 件, c.value ->> '$."手順"' AS 手, c.value ->> '$."入り直す"' AS 直
  FROM 開ファ, json_each(o, '$."開く"') c;
-- 開いてよい URL。並びは、違反の行に出す順
CREATE TABLE 許(g INTEGER, 件 TEXT, 手 INTEGER, 順 INTEGER, u TEXT);
INSERT INTO 許 SELECT g, 件, NULL, x.key, x.value FROM 開行, json_each(o, '$."始"') x;
INSERT INTO 許 SELECT g, 件, x.value ->> '$.no', 1000 + x.key, x.value ->> '$.url' FROM 開行, json_each(o, '$."途"') x;
INSERT INTO 許 SELECT g, '(認証)', NULL, n, u FROM 群, (SELECT 0 AS n, j ->> '$."入口".login' AS u FROM 開 UNION ALL SELECT 1, j ->> '$."入口".home' FROM 開) WHERE u <> '';
-- URL の比べ方。origin を外し、クエリをキーの順に並べる。型の :<名前> は、/ ? # & = を含まない 1 字以上に当てる。開く URL が origin を持つときは、型の origin と同じでなければ当たらない
CREATE TABLE URL(u TEXT PRIMARY KEY);
CREATE VIEW URLの形 AS
  WITH a AS (SELECT u, 刈る(u) AS t, coalesce(全部の語('^[A-Za-z][A-Za-z0-9+.-]*://[^/?#]*', 刈る(u)) ->> 0, '') AS o FROM URL),
    b AS (SELECT u, lower(o) AS 源, CASE WHEN length(t) = length(o) THEN '/' ELSE substr(t, length(o) + 1) END AS r FROM a),
    c AS (SELECT u, 源, CASE WHEN instr(r, '#') THEN substr(r, 1, instr(r, '#') - 1) ELSE r END AS p, CASE WHEN instr(r, '#') THEN substr(r, instr(r, '#')) ELSE '' END AS h FROM b),
    d AS (SELECT u, 源, h, CASE WHEN instr(p, '?') THEN substr(p, 1, instr(p, '?') - 1) ELSE p END AS p, CASE WHEN instr(p, '?') THEN substr(p, instr(p, '?') + 1) ELSE '' END AS q FROM c),
    e AS (SELECT u, 源, p || coalesce((SELECT '?' || group_concat(value, '&' ORDER BY 分ける(value, '=') ->> 0, key) FROM json_each(分ける(q, '&')) WHERE value <> ''), '') || h AS 正 FROM d)
  SELECT u, 源, 正, '^' || (SELECT group_concat(CASE WHEN key % 2 THEN '[^/?#&=]+' ELSE 逃がす(value) END, '' ORDER BY key) FROM json_each(分ける(正, '(:[A-Za-z_][A-Za-z0-9_]*)'))) || '$' AS 型 FROM e;
INSERT OR IGNORE INTO URL SELECT u FROM 許 UNION SELECT u FROM 呼 WHERE u IS NOT NULL UNION SELECT j ->> '$."入口".login' FROM 開 WHERE j ->> '$."入口".login' IS NOT NULL;
CREATE TABLE 正 AS SELECT * FROM URLの形;
CREATE TABLE 呼許 AS SELECT 呼.g, 呼.f, 呼.n, 許.順, 許.u FROM 呼 JOIN 許 ON 許.g = 呼.g AND 許.件 = CASE WHEN 認 THEN '(認証)' ELSE 呼.件 END AND (許.手 IS NULL OR 許.手 = 呼.手);
CREATE TABLE 悪い呼び AS SELECT g, f, n, 行, 道 || ':' || 行 || ': ' || 字 || '(' || CASE WHEN 認 THEN 'auth.setup が開いてよい URL: ' WHEN 件 IS NOT NULL THEN 件 || ' が開いてよい URL: ' ELSE 'テストケースの ID を持たない部品は URL を開かない' END
    || CASE WHEN 認 OR 件 IS NOT NULL THEN coalesce((SELECT group_concat(k.u, '、' ORDER BY 順) FROM 呼許 k WHERE k.g = 呼.g AND k.f = 呼.f AND k.n = 呼.n), 'なし') ELSE '' END || ')' AS 文
  FROM 呼 WHERE NOT coalesce((SELECT max((a.源 = '' OR a.源 = b.源) AND a.正 REGEXP b.型) FROM 正 a, (SELECT k.u FROM 呼許 k WHERE k.g = 呼.g AND k.f = 呼.f AND k.n = 呼.n UNION SELECT j ->> '$."入口".login' FROM 開 WHERE 直 AND 件 IS NOT NULL) k JOIN 正 b ON b.u = k.u WHERE a.u = 呼.u), 0);
CREATE TABLE 悪い部品 AS SELECT g, f, x.key AS n, 道 || ':' || (x.value ->> '$."行"') || ': ' || CASE
    WHEN x.value ->> '$."部品"' IS NULL THEN (x.value ->> '$."字"') || CASE WHEN x.value ->> '$."字"' GLOB 'createRequire*' THEN '(createRequire で部品を読まない)' ELSE '(読む部品のパスが文字列のリテラルでない)' END
    ELSE 'import ' || (x.value ->> '$."部品"') || CASE WHEN 先 IS NULL THEN '(パッケージは node: と e2e と @e2e-dev/web だけを読み、ほかは ' || 根 || ' の中の相対のパスで読む)'
      WHEN instr(先, '/') = 0 AND 先 NOT GLOB '..*' THEN '(e2e のフォルダの直下は、e2e.config.ts の型だけを import type で読む)' WHEN NOT 中 THEN '(' || 根 || ' の外の部品を読まない)' ELSE '(テストのファイルを部品として読まない)' END END AS 文
  FROM (SELECT g, f, 道, x.*, x.value ->> '$."先"' AS 先, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(j, '$."根"')) AS 根,
      EXISTS (SELECT 1 FROM json_each(j, '$."根"') r WHERE (x.value ->> '$."先"') = r.value OR substr(x.value ->> '$."先"', 1, length(r.value) + 1) = r.value || '/') AS 中 FROM 開ファ, 開, json_each(o, '$."読む"') x) x
  WHERE NOT x.value ->> '$."許す"' AND NOT (先 IS NOT NULL AND 中 AND NOT 先 REGEXP '\.e2e(\.[a-z]+)?$');
-- 群ごとの違反の行。段は、準備情報の欄の抜け、ファイルごとの(工程の決まらない試し、呼び出し、読む部品)の順
CREATE TABLE 違(g INTEGER, f INTEGER, 段 INTEGER, n INTEGER, 文 TEXT);
INSERT INTO 違 SELECT g, -1, 0, k.key, '準備情報.json に、ログイン.urls.' || k.value || ' の値がない' FROM 開, 群, json_each('["loginUrl","homeUrl"]') k WHERE json_type(j, '$."入口".' || CASE k.key WHEN 0 THEN 'login' ELSE 'home' END) IS NULL;
INSERT INTO 違 SELECT g, f, 0, 0, 道 || ': ' || (j ->> '$."決まらない"') FROM 開ファ, 開 WHERE o ->> '$."工程が決まらない"';
INSERT INTO 違 SELECT g, f, 1, n, 文 FROM 悪い呼び a WHERE NOT EXISTS (SELECT 1 FROM 悪い呼び b WHERE b.g = a.g AND b.f = a.f AND b.行 = a.行 AND b.n < a.n);
INSERT INTO 違 SELECT g, f, 2, n, 文 FROM 悪い部品;
-- 場所のファイルが指す JSON を読めない訳は、その群に違反があるときだけ、先に出す
INSERT INTO 違 SELECT g, -2, 0, 0, 訳 FROM 群 WHERE 訳 IS NOT NULL AND g IN (SELECT g FROM 違);
CREATE TABLE 並(順 INTEGER PRIMARY KEY, 文 TEXT);
INSERT INTO 並(文) SELECT 文 FROM 違 ORDER BY g, f, 段, n;
INSERT INTO 外れ SELECT 文 FROM 並 WHERE NOT (SELECT coalesce(j ->> '$."重ねない"', 0) FROM 開) OR 順 IN (SELECT min(順) FROM 並 GROUP BY 文) ORDER BY 順;
-- ■ urlsのコード.sql
-- まとめ.sql/urls.sql の「先に」(決まり/まとめ.sql/画面を開く呼び出し.sql の前): lib/、cases/、work/.e2e/try-files/ のコードのファイルを、表 コード に入れる。順は、根の順とフォルダをたどる順
CREATE TABLE 材_引 AS SELECT nullif(a ->> '$[0]', '') AS 元, nullif(a ->> '$[1]', '') AS 情道, ifnull(a ->> '$[2]', '') AS 他 FROM (SELECT 値 AS a FROM 値 WHERE 名前 = '引数');
CREATE TABLE コード(f INTEGER PRIMARY KEY, 道 TEXT, 本文 TEXT);
INSERT INTO コード(道, 本文) SELECT 道, 全文(道) FROM (SELECT r.key AS r, r.value || '/' || f.value AS 道 FROM json_each('["lib","cases","work/.e2e/try-files"]') r, json_each(一覧(r.value, 1)) f)
  WHERE ファイルか(道) AND 大きさ(道) < 10000000 AND 道 REGEXP '\.(ts|mts|cts|tsx|js|mjs|cjs|jsx)$' ORDER BY r, replace(道, '/', char(1));
-- ■ urlsの材料.sql
-- まとめ.sql/urls.sql の「先に」(まとめ.sql/表の形.sql と 決まり/まとめ.sql/画面を開く呼び出し.sql のあと): 工程ごとに、ファイルの画面を開く呼び出しと読む部品、テストケースの行の始まりの URL を、表「ファイル」の 開く に入れる。合否は まとめ.sql/urls.sql が決める
CREATE TABLE 材_情 AS SELECT 読み解く(全文(情道)) AS j FROM 材_引;
CREATE TABLE 材_元 AS SELECT 元, 読み解く(全文(元)) AS j, 元 IS '-' AND 他 = '仕組み' AS 全体 FROM 材_引;
-- 引数の工程のテストケースの JSON
INSERT INTO 表の元(名前, 道, 見出し) SELECT '元', 元, '-' FROM 材_引 WHERE 元 <> '-';
CREATE TABLE 材_誤り AS SELECT 順, 文 || '。直し方: ' || CASE WHEN 順 IN (1, 4) THEN 'そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「戻る phase」が指す)' ELSE '記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す' END AS 文 FROM (
  SELECT 0 AS 順, 'urls <テストケースの JSON か -> <準備情報.json> [仕組み]' AS 文 FROM 材_引 WHERE 元 IS NULL OR 情道 IS NULL
  UNION ALL SELECT 1, '読めない: ' || 情道 FROM 材_引 WHERE 全文(情道) IS NULL
  UNION ALL SELECT 2, 情道 || ': JSON でない' FROM 材_引, 材_情 WHERE j IS NULL
  UNION ALL SELECT 4, '読めない: ' || 道 FROM コード WHERE 本文 IS NULL
  UNION ALL SELECT 5, CASE WHEN 全文(元) IS NULL THEN '読めない: ' || 元 ELSE 元 || ' を JSON として読めない(' || JSONの誤り(元) || ')' END FROM 材_元 WHERE 元 <> '-' AND j IS NULL
  UNION ALL SELECT 6, 'テストケースの JSON の欄「工程」が空か、文字列でない: ' || 元 FROM 材_元 WHERE 元 <> '-' AND j IS NOT NULL AND (json_type(j, '$."工程"') IS NOT 'text' OR j ->> '$."工程"' = '')
  UNION ALL SELECT 7, 元 || ' に、見出し「-」の下の表がない' FROM 材_元 WHERE 元 <> '-' AND (SELECT 種 FROM 表の元 WHERE 名前 = '元') IS NULL)
  ORDER BY 順 LIMIT 1;
-- 群。cases/ の下の工程のうち、仕組みの全体では場所のファイルを持つもの、工程を指すときは場所のファイルが指す JSON を読めるほかの工程。最後に、引数の工程か -
CREATE TABLE 材_置 AS SELECT d.value AS 工程, 'cases/' || d.value || '/テストケースの場所.json' AS 場所 FROM json_each(一覧('cases', 0)) d, 材_元
  WHERE (全体 OR (材_元.元 <> '-' AND d.value IS NOT 材_元.j ->> '$."工程"')) AND 在るか('cases/' || d.value || '/テストケースの場所.json');
CREATE TABLE 材_先 AS SELECT 工程, 場所, 刈る(iif(json_type(j, '$."テストケースの JSON"') = 'text', j ->> '$."テストケースの JSON"')) AS 道 FROM (SELECT *, 読み解く(ltrim(全文(場所), char(65279))) AS j FROM 材_置);
INSERT INTO 表の元(名前, 道, 見出し) SELECT '工程:' || 工程, 道, '-' FROM 材_先 WHERE 道 <> '';
CREATE TABLE 材_群(g INTEGER PRIMARY KEY, 工程 TEXT, 表 TEXT, 訳 TEXT, 末 INTEGER);
INSERT INTO 材_群(工程, 表, 訳, 末) SELECT 工程, '工程:' || 工程,
    CASE WHEN e.j IS NULL OR ifnull(json_type(e.j, '$."テストケース"'), 'array') NOT IN ('array', 'null') THEN 場所 || ': テストケースの JSON を読めない(' || coalesce(JSONの誤り(p.道), JSONの誤り(場所), 'ファイルが読めないか、欄「テストケースの JSON」がないか、欄「テストケース」が配列でない') || ')' END, 0
  FROM 材_先 p LEFT JOIN 表の元 e ON e.名前 = '工程:' || p.工程, 材_元 WHERE 全体 OR e.種 IS NOT NULL ORDER BY 工程;
INSERT INTO 材_群(工程, 表, 訳, 末) SELECT iif(元 = '-', '-', j ->> '$."工程"'), iif(元 = '-', NULL, '元'), NULL, 1 FROM 材_元;
-- 行。全体のほかの工程の表は、欄「テストケース」を持つ JSON だけ。手順の区切りは空白にする
CREATE TABLE 材_行 AS SELECT g, 工程, k, ifnull(行 ->> '$.ID', '') AS id, ifnull(行 ->> '$."前提条件"', '') AS 前提, replace(ifnull(行 ->> '$."手順"', ''), '<br>', ' ') AS 手順, ifnull(行 ->> '$."準備"', '') AS 準備
  FROM 材_群 JOIN 表の行 r ON r.名前 = 材_群.表, 材_元 WHERE NOT 全体 OR r.種 = 'ケース';
CREATE TABLE 材_頭 AS SELECT ifnull((SELECT iif(json_type(f.value, '$.value') = 'text', 刈る(f.value ->> '$.value'), NULL) FROM 材_情, json_each(iif(json_type(j, '$.categories."画面".facts') = 'array', j -> '$.categories."画面".facts', '[]')) f
  WHERE f.type = 'object' AND f.value ->> '$.name' = '公開パスの頭' ORDER BY f.key LIMIT 1), 'なし') AS 頭;
CREATE TABLE 材_画面 AS SELECT 名, url, min(k) FROM (SELECT x.key AS k, 刈る(iif(json_type(x.value, '$.name') = 'text', x.value ->> '$.name', '')) AS 名, 刈る(iif(json_type(x.value, '$.url') = 'text', x.value ->> '$.url', '')) AS url
  FROM 材_情, json_each(iif(json_type(j, '$.categories."画面".caseScreens') = 'array', j -> '$.categories."画面".caseScreens', '[]')) x WHERE x.type = 'object') WHERE 名 <> '' AND url REGEXP '^(https?:\/\/|\/)' GROUP BY 名;
-- 行の始まりの URL(番号 NULL)と、総合の手順の中で開いてよい URL(番号は手順の番号)
CREATE TABLE 材_素(g INTEGER, k INTEGER, 番 INTEGER, 順 INTEGER, u TEXT);
CREATE TABLE 材_面 AS SELECT g, k, 手順, 準備, 刈る(ifnull(全部の語('画面: ([^。]+)。', 前提) ->> 0, '')) AS 面 FROM 材_行;
INSERT INTO 材_素 SELECT g, k, NULL, 0, u FROM (SELECT g, k, 刈る(分ける(ifnull(全部の語('[(（]([^)）]*)[)）]$', 面) ->> 0, ''), '、') ->> 0) AS u FROM 材_面 WHERE 面 <> '' AND NOT 面 GLOB 'なし*') WHERE u REGEXP '^(https?:\/\/|\/)';
INSERT INTO 材_素 SELECT g, k, NULL, min(順), u FROM (
  SELECT g, k, x.key AS 順, 刈る(x.value) AS u FROM 材_面, json_each(全部の語('「([^」]*)」', 手順)) x WHERE 面 REGEXP '^なし[(（]外部:'
  UNION ALL SELECT g, k, 1000000 + x.key, x.value FROM 材_面, json_each(全部の語('URL: ([^。\s]+)。', 準備)) x WHERE 面 REGEXP '^なし[(（]外部:')
  WHERE u REGEXP '^(https?:\/\/|\/)' GROUP BY g, k, u;
CREATE TABLE 材_手順 AS SELECT g, k, CAST(x.value AS INTEGER) AS 番, 刈る(substr(x.value, instr(x.value, '. ') + 2)) AS 文, max(x.key) FROM 材_行, json_each(全部の語('(?:^|\s)(\d+\. [\s\S]*?)(?=\s\d+\. |$)', 手順)) x WHERE 工程 = '総合' GROUP BY g, k, 番;
INSERT INTO 材_素 SELECT g, k, 番, x.key, v.url FROM 材_手順, json_each(全部の語('「([^」]*)」', 文)) x JOIN 材_画面 v ON v.名 = 刈る(x.value) WHERE 番 > 0
  AND NOT EXISTS (SELECT 1 FROM json_each(全部の語('「([^」]*)」', 文)) y WHERE y.key < x.key AND 刈る(y.value) = 刈る(x.value));
-- 公開パスの頭を付ける
CREATE TABLE 材_URL AS SELECT g, k, 番, 順, CASE WHEN 頭 REGEXP '^\/[^\s?#]*[^/\s?#]$' AND u GLOB '/*' AND NOT u GLOB '//*' AND u <> 頭 AND instr(u, 頭 || '/') <> 1 AND instr(u, 頭 || '?') <> 1 AND instr(u, 頭 || '#') <> 1 THEN 頭 || u ELSE u END AS u FROM 材_素, 材_頭;
-- ファイルの持ち主。試しのファイルは、名前の「<工程>-<ID>」か、中のテスト名「試し <工程>-<ID>」が 1 つの工程に決まるとき
CREATE TABLE 材_ファ AS SELECT f, 道, 親(道) AS 親, substr(道, length(親(道)) + 2) AS 名, 全部の語('^試し-(.+)\.e2e\.[a-z]+$', substr(道, length(親(道)) + 2)) ->> 0 AS 余, 本文 FROM コード;
CREATE TABLE 材_試 AS SELECT f, iif(余 REGEXP '^(単体|結合|総合)-.', substr(余, 1, 2), NULL) AS 工程, iif(余 REGEXP '^(単体|結合|総合)-.', substr(余, 4), 余) AS id, 余, 本文 FROM 材_ファ WHERE 親 = 'work/.e2e/try-files' AND 余 IS NOT NULL;
UPDATE 材_試 SET 工程 = (SELECT iif(count(DISTINCT substr(x.value, 1, 2)) = 1, max(substr(x.value, 1, 2)), NULL) FROM json_each(全部の語('[''"`]試し ((?:単体|結合|総合)-[^\s''"`()]+)', 本文)) x WHERE substr(x.value, 4) = 余) WHERE 工程 IS NULL;
CREATE TABLE 材_属 AS SELECT a.f, coalesce((SELECT g FROM 材_群 WHERE NOT 末 AND (instr(a.道, 'cases/' || 工程 || '/') = 1 OR 工程 = t.工程) ORDER BY g LIMIT 1), (SELECT g FROM 材_群 WHERE 末)) AS g FROM 材_ファ a LEFT JOIN 材_試 t USING (f);
-- ファイルごとの、テストケースの ID
CREATE TABLE 材_自 AS SELECT z.f, z.g, q.工程, 'cases/' || q.工程 AS 置, coalesce(
    (SELECT id FROM 材_行 h WHERE h.g = z.g AND a.親 = 'cases/' || q.工程 AND a.名 REGEXP '^(?:' || 逃がす(q.工程) || '|試し)-' || 逃がす(h.id) || '\.e2e\.[a-z]+$' ORDER BY length(id) DESC LIMIT 1),
    (SELECT t.id FROM 材_試 t WHERE t.f = z.f AND t.工程 = q.工程 AND EXISTS (SELECT 1 FROM 材_行 h WHERE h.g = z.g AND h.id = t.id))) AS 自
  FROM 材_属 z JOIN 材_ファ a USING (f) JOIN 材_群 q USING (g);
-- 群「describe('[準備] <工程>-<ID>', …)」の括弧の範囲
CREATE TABLE 材_始 AS SELECT f, k, id, '(\bdescribe\s*\(\s*(?:''' || v || '''|"' || v || '"|`' || v || '`))' AS re FROM (
  SELECT z.f, h.k, h.id, '\[準備\] ' || 逃がす(z.工程) || '-' || 逃がす(h.id) AS v FROM 材_自 z JOIN 材_ファ a USING (f) JOIN 材_行 h ON h.g = z.g
  WHERE z.自 IS NULL AND a.親 = z.置 AND a.名 REGEXP '^準備の確かめ\.e2e\.[a-z]+$');
CREATE TABLE 材_区 AS SELECT f, id, p + instr(m, '(') - 1 AS 開 FROM (
  SELECT b.f, b.id, x.key AS n, x.value AS m, sum(length(x.value)) OVER (PARTITION BY b.f, b.k ORDER BY x.key) - length(x.value) AS p FROM 材_始 b JOIN 原 USING (f), json_each(分ける(原.s, b.re)) x) WHERE n % 2 = 1;
CREATE TABLE 材_範 AS SELECT f, id, 開, coalesce((SELECT min(c.p) + 1 FROM 深 o, 深 c WHERE o.f = 材_区.f AND o.p = 開 AND c.f = o.f AND c.p > o.p AND c.d = o.d - 1), (SELECT length(b) FROM 原 WHERE 原.f = 材_区.f)) AS 終 FROM 材_区;
CREATE TABLE 材_呼 AS SELECT c.f, c.位, c.行, c.url, c.字, coalesce(z.自, (SELECT id FROM 材_範 r WHERE r.f = c.f AND r.開 <= c.位 AND c.位 < r.終 ORDER BY r.開 LIMIT 1)) AS id FROM 開呼 c JOIN 材_自 z USING (f);
CREATE TABLE 材_呼ら AS SELECT c.f, json_group_array(json_object('行', c.行, 'url', c.url, '字', c.字, 'ID', c.id,
    '手順', CASE WHEN c.id <> '' THEN CAST(ifnull(全部の語('(?<![^\n])[ \t]*\/\/\s*(\d+)\.\s', substr(a.本文, 1, c.位)) ->> '$[#-1]', 0) AS INTEGER) ELSE 0 END,
    '入り直す', substr(原.b, 1, c.位) REGEXP '\b(clearState|credentials\s*\.\s*user)\s*\(') ORDER BY c.位) AS j FROM 材_呼 c JOIN 材_ファ a USING (f) JOIN 原 USING (f) GROUP BY c.f;
CREATE TABLE 材_読ら AS SELECT r.f, json_group_array(json_object('行', r.行, '部品', r.部品, '字', r.字, '許す', ifnull(r.部品 REGEXP '^(node:|e2e(\/|$)|@e2e-dev\/web(\/|$))', 0), '先', iif(r.部品 GLOB '.*', 道(a.親, r.部品), NULL)) ORDER BY r.位) AS j
  FROM 読部 r JOIN 材_ファ a USING (f) GROUP BY r.f;
CREATE TABLE 材_出 AS SELECT z.g, a.f, json_object('道', a.道, '工程が決まらない', a.親 = 'work/.e2e/try-files' AND a.余 IS NOT NULL AND (SELECT 工程 FROM 材_試 t WHERE t.f = a.f) IS NULL,
    '開く', json(ifnull(c.j, '[]')), '読む', json(ifnull(r.j, '[]'))) AS j FROM 材_属 z JOIN 材_ファ a USING (f) LEFT JOIN 材_呼ら c USING (f) LEFT JOIN 材_読ら r USING (f);
CREATE TABLE 材_行出 AS SELECT g, k, json_object('ID', id,
    '始', json((SELECT json_group_array(u ORDER BY 順) FROM 材_URL x WHERE x.g = h.g AND x.k = h.k AND 番 IS NULL)),
    '途', json((SELECT json_group_array(json_object('no', 番, 'url', u) ORDER BY 番, 順) FROM 材_URL x WHERE x.g = h.g AND x.k = h.k AND 番 IS NOT NULL))) AS j FROM 材_行 h;
-- 入口の URL。欄が字でないときは欄を置かず、「なし」は null
CREATE TABLE 材_入口 AS SELECT '{}' AS j;
UPDATE 材_入口 SET j = json_set(j, '$.login', (SELECT nullif(刈る(c.j ->> '$.categories."ログイン".urls.loginUrl.value'), 'なし') FROM 材_情 c)) WHERE (SELECT json_type(c.j, '$.categories."ログイン".urls.loginUrl.value') FROM 材_情 c) = 'text';
UPDATE 材_入口 SET j = json_set(j, '$.home', (SELECT nullif(刈る(c.j ->> '$.categories."ログイン".urls.homeUrl.value'), 'なし') FROM 材_情 c)) WHERE (SELECT json_type(c.j, '$.categories."ログイン".urls.homeUrl.value') FROM 材_情 c) = 'text';
INSERT INTO ファイル SELECT '開く', '(事実)', coalesce((SELECT json_object('誤り', 文) FROM 材_誤り), json_object(
  '入口', json((SELECT j FROM 材_入口)), '根', json_array('lib', 'cases', 'work/.e2e/try-files'), '認証', 'lib/auth.setup.e2e.ts',
  '決まらない', '試しのファイルの工程が決まらない(名前を 試し-<工程>-<ID>.e2e.ts に変えるか、e2e のフォルダの外に移す。同じ名前のファイルがあるときは、e2e のフォルダの外に移す)',
  '重ねない', (SELECT 全体 FROM 材_元),
  '群', json((SELECT json_group_array(json_object('工程', 工程, '訳', 訳,
      '行', json((SELECT json_group_array(json(j) ORDER BY k) FROM 材_行出 h WHERE h.g = q.g)),
      'ファイル', json((SELECT json_group_array(json(j) ORDER BY f) FROM 材_出 o WHERE o.g = q.g))) ORDER BY g) FROM 材_群 q))));
-- ■ verified.sql
-- verified <準備情報.json> <工程か -> <setup の report.json> <prep の report.json> [<テストケースの JSON>]: 利用者ごとに、題名「<利用者の名前> でログインする」のテストが合格し、データ.requiredData のすべての行が「できている」で、行ごとに根拠のテストが合格している
-- 根拠は、欄 caseIds の ID ごとの群「[準備] <工程>-<ID>」で、すべて合格し、題名「手順の最初の画面に対象のデータが出る」か「読む手段で対象のデータを読める」のテストを持つもの。工程が - のときは、利用者のログインだけを確かめる
-- テストケースの JSON を渡したときは、呼び名に当たる利用者のいない行と保留にした行の群と、先に準備したほかの工程だけが持つ行を求めない
-- 先に: まとめ.sql/前.sql
-- 先に: まとめ.sql/表の形.sql
-- 先に: まとめ.sql/前提条件の語.sql
-- 先に: ../決まり/まとめ.sql/秘密.sql
-- 後に: まとめ.sql/後.sql
CREATE VIEW 確かめ AS SELECT 'verified' AS 名, '上の行が挙げた利用者かデータの確かめのテストを直して合格させ、info/準備情報.json の状態を直す' AS 直し方;
CREATE VIEW 形 AS SELECT '。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す' AS 末;
INSERT INTO 誤り SELECT 0, 'verified <準備情報.json> <工程か -> <setup の report.json> <prep の report.json> [<テストケースの JSON>]' || 末, 2 FROM 形 WHERE (SELECT count(*) FROM 引数 WHERE i < 4 AND ifnull(v, '') <> '') < 4;
INSERT INTO 読む(n, 道) SELECT i, v FROM 引数 WHERE i IN (0, 2, 3) ORDER BY i;
INSERT INTO 誤り SELECT 1, 道 || ': JSON でない' || 末, 2 FROM 読む, 形 WHERE n = 0 AND 字 IS NOT NULL AND j IS NULL;
-- 前提条件から、利用者のいない呼び名を使う行の ID と、テストデータの計画の「保留にした行」の ID を、群を求めない行として集める(計画を読めないときは、保留にした行はない)
INSERT INTO 表の元(名前, 道, 見出し) SELECT 'ケース', 元, '-' FROM 秘_場 WHERE 元 IS NOT NULL;
INSERT INTO 表の元(名前, 道, 見出し) SELECT 名前, 道, '-' FROM 他の所, 秘_場 WHERE 実 <> ifnull(実体(元), 解く(元)) AND EXISTS (SELECT 1 FROM ファイル WHERE 名前 = 'ケース' AND 中身 -> '$."列"' IS NOT NULL) ORDER BY 名前;
INSERT INTO 前提の行(工程, id, pre) SELECT 工程, id, pre FROM 前提の元 ORDER BY 名前, k;
-- 要るデータの組(文と ID)。工程 '' はこのテストケース
CREATE TABLE 要る組 AS SELECT 工程, json_array(語, json_group_array(id ORDER BY id)) AS 組 FROM (SELECT DISTINCT 工程, 語, id FROM 前提の語 WHERE 種 = 'デ') GROUP BY 工程, 語;
CREATE TABLE 求めない AS SELECT id FROM 前提の行 WHERE n IN (SELECT n FROM 前提の語 WHERE 工程 = '' AND 種 = 'だ' AND 語 IN (SELECT 名 FROM 秘_欠の表))
  UNION SELECT 刈る(h.value ->> '$.ID') FROM (SELECT 読み解く(全文('cases/' || (j ->> '$."工程"') || '/テストデータの計画.json')) AS 計 FROM 表の元 WHERE 名前 = 'ケース' AND 種 IS NOT NULL AND json_type(j, '$."工程"') = 'text') p,
    json_each(iif(json_type(計, '$."保留にした行"') = 'array', 計 -> '$."保留にした行"', '[]')) h WHERE h.type = 'object' AND json_type(h.value, '$.ID') = 'text' AND 刈る(h.value ->> '$.ID') <> '' AND json_type(h.value, '$."理由"') = 'text' AND 刈る(h.value ->> '$."理由"') <> '';
INSERT INTO 誤り SELECT 2, 'secrets/ のファイル' || iif(元 IS NULL, '', 'かテストケースの JSON ') || 'を読めない(' || ifnull(nullif(符号, ''), '.env の形でない') || ')' || 末, 2 FROM 秘_場, 秘_誤り, 形 WHERE 符号 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 読む WHERE j IS NULL);
CREATE TABLE 試 AS SELECT x.value ->> '$.titlePath[0]' AS 群, x.value ->> '$.titlePath[#-1]' AS 題, ifnull(x.value ->> '$.status', '') = 'passed' AS 合 FROM 読む, json_each(j, '$.run.results') x WHERE n > 0 AND x.value ->> '$.selected';
CREATE INDEX 試の群 ON 試(群);
CREATE TABLE 人 AS SELECT i AS k, name AS 名, 名 AS 鍵, file AS 所 FROM 秘_人;
INSERT INTO 外れ SELECT 'secrets/users.env と secrets/generated.env に、利用者が 1 人もいない' WHERE NOT EXISTS (SELECT 1 FROM 人);
-- 追加の仕方が「テストの中で作る」のときは、generated.env の利用者がログインの setup を持たない
INSERT INTO 外れ SELECT 所 || ' の ' || 鍵 || ': 合格した「' || 名 || ' でログインする」のテストが report にない' FROM 人, 読む WHERE n = 0 AND NOT (所 = 'generated.env' AND substr((SELECT 刈る(iif(regexp('^`(.*)`$', v), substr(v, 2, length(v) - 2), v)) FROM (SELECT 刈る(ifnull(j ->> '$.categories."アカウント".addMethod.value', '')) AS v)), 1, 8) = 'テストの中で作る')
  AND NOT EXISTS (SELECT 1 FROM 試 WHERE 合 AND 題 = 名 || ' でログインする') ORDER BY k;
CREATE TABLE 工 AS SELECT v AS 工程, (SELECT j -> '$.categories."データ".requiredData' FROM 読む WHERE n = 0) AS 要, ifnull((SELECT v FROM 引数 WHERE i = 4), '') <> '' AS 元 FROM 引数 WHERE i = 1 AND v <> '-';
INSERT INTO 外れ SELECT '準備情報.json に、配列 データ.requiredData がない' FROM 工 WHERE json_type(要) IS NOT 'array';
CREATE TABLE 要 AS SELECT x.key AS k, x.value ->> '$.name' AS 名, x.value ->> '$.status' AS 状, json_type(x.value, '$.notCreated') IS NOT NULL AS 作らず,
    ifnull(regexp('仮-\d+', x.value ->> '$.name'), 0) AND json_type(x.value, '$.notCreated') IS 'text' AND NOT 空か(x.value ->> '$.notCreated') AS 残す, iif(json_type(x.value, '$.caseIds') = 'array', x.value -> '$.caseIds', '[]') AS 群ら,
    json_array(x.value ->> '$.name', json((SELECT json_group_array(value ORDER BY value) FROM (SELECT DISTINCT value FROM json_each(iif(json_type(x.value, '$.caseIds') = 'array', x.value -> '$.caseIds', '[]')))))) AS 組
  FROM 工, json_each(iif(json_type(工.要) = 'array', 工.要, '[]')) x;
DELETE FROM 要 WHERE (SELECT 元 FROM 工) AND 組 IN (SELECT 組 FROM 要る組 WHERE 工程 <> '') AND 組 NOT IN (SELECT 組 FROM 要る組 WHERE 工程 = '');
CREATE TABLE 求 AS SELECT k, i.key AS i, i.value AS id, '[準備] ' || 工程 || '-' || i.value AS 群 FROM 工, 要, json_each(群ら) i WHERE i.value NOT IN (SELECT id FROM 求めない);
CREATE VIEW 並 AS SELECT *, (SELECT ifnull(group_concat(value, '、' ORDER BY key), '') FROM json_each(群ら)) AS 名ら, NOT 残す AND (群ら = '[]' OR k IN (SELECT k FROM 求)) AS 見る FROM 要;
INSERT INTO 外れ SELECT 文 FROM (
  SELECT k, 0 AS o, 0 AS i, 'データ.requiredData ' || 名ら || ': 欄 notCreated を持ち、条件「' || ifnull(名, 'undefined') || '」が仮-番号を持たない' AS 文 FROM 並 WHERE 作らず AND NOT 残す
  UNION ALL SELECT k, 1, 0, 'データ.requiredData ' || 名ら || ': 状態が「' || ifnull(状, 'undefined') || '」' FROM 並 WHERE 見る AND 状 IS NOT 'できている'
  UNION ALL SELECT q.k, 2, q.i, 'データ.requiredData ' || id || ': 状態が「できている」で、群「' || 群 || '」に、すべて合格し「手順の最初の画面に対象のデータが出る」か「読む手段で対象のデータを読める」を持つテストがない' FROM 並 p JOIN 求 q ON q.k = p.k WHERE 見る AND 状 = 'できている'
    AND NOT ifnull((SELECT min(合) AND max(題 IN ('手順の最初の画面に対象のデータが出る', '読む手段で対象のデータを読める')) FROM 試 t WHERE t.群 = q.群), 0)
) ORDER BY k, o, i;
-- ■ 前.sql
-- 準備の検査の確かめの決まりの、共通の表とビュー。各決まりは、表「外れ」(違反の行)と表「読む」(読むファイル)を埋める
-- 引数(決まり/e2eを動かす.json の行 check が e2e のフォルダで流す): node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 準備の検査/<確かめの名前>.sql 引数:=<確かめごとの引数の JSON の配列>
-- 終了コード: 0 は合格。1 は不合格。2 は呼び出しの誤りか、読むファイルがない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT key AS i, value AS v FROM json_each((SELECT 値 FROM 値 WHERE 名前 = '引数'));
CREATE TABLE 外れ(文 TEXT);
-- 違反にせずに知らせる行。合格のときも不合格のときも標準出力に出す
CREATE TABLE 注記(文 TEXT);
-- 読むファイル(n は読む順)。読めないものがあれば、呼び出しの誤りで止める
CREATE TABLE 読む(n INTEGER PRIMARY KEY, 道 TEXT, 字 TEXT, j TEXT);
CREATE TRIGGER 読んだ AFTER INSERT ON 読む BEGIN UPDATE 読む SET 字 = 全文(NEW.道), j = 読み解く(全文(NEW.道)) WHERE n = NEW.n; END;
-- 呼び出しの誤り(1 件でもあれば、違反の行を出さない)
CREATE TABLE 誤り(o INTEGER, 文 TEXT, 終了 INTEGER);
CREATE VIEW 止 AS
  SELECT -1 AS o, 0 AS n, '呼び出しの誤り: ' || 文 AS 文, 終了 FROM (SELECT * FROM 誤り ORDER BY o LIMIT 1)
  UNION ALL SELECT 0, n, CASE WHEN 字 IS NULL THEN '呼び出しの誤り: 読めない: ' || 道 || '。直し方: そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「戻る phase」が指す)'
    ELSE 道 || ': JSON でない' END, CASE WHEN 字 IS NULL THEN 2 ELSE 1 END FROM 読む WHERE 字 IS NULL OR (j IS NULL AND 道 GLOB '*.json');
-- ■ 前提条件の語.sql
-- テストケースの前提条件「だれ: 〜。画面: 〜。データ: 〜。」を、呼び名と「データ:」の文に分ける。分け方は e2e-code-scan.mjs の needsFrom と同じ
-- 使い方: 決まりの行「-- 先に: 」で まとめ.sql/表の形.sql のあとに読む。表「表の元」に 'ケース' と、ビュー「他の所」の行を入れ、ビュー「前提の元」の行を表「前提の行」に入れると、ビュー「前提の語」が読める
-- 引数: なし。終了コード: なし(合否は、読む側の決まりが決める)
-- ほかの工程のテストケースの JSON の道。場所のファイルを読めない工程は、行を見分けられないので飛ばす。実 は、同じファイルかを比べる道
CREATE VIEW 他の所 AS SELECT 名前, 道, ifnull(実体(道), 解く(道)) AS 実 FROM (SELECT printf('他:%06d:', n) || d AS 名前, 刈る(p ->> '$."テストケースの JSON"') AS 道 FROM (SELECT x.key AS n, x.value AS d, 読み解く(全文('cases/' || x.value || '/テストケースの場所.json')) AS p FROM json_each(一覧('cases', 0)) x)
  WHERE json_type(p, '$."テストケースの JSON"') = 'text');
-- 工程 '' はこのテストケース
CREATE VIEW 前提の元 AS SELECT iif(名前 = 'ケース', '', substr(名前, 10)) AS 工程, 名前, x.key AS k, x.value ->> '$.ID' AS id, x.value ->> '$."前提条件"' AS pre FROM ファイル, json_each(中身, '$."行"') x
  WHERE (名前 = 'ケース' OR 名前 GLOB '他:*') AND EXISTS (SELECT 1 FROM json_each(中身, '$."列"') WHERE value = '前提条件');
CREATE TABLE 前提の行(n INTEGER PRIMARY KEY, 工程 TEXT, id TEXT, pre TEXT);
-- 形に合う行は「だれ: 〜。画面: 〜。データ: 〜。」で、「データ:」が別の行の ID か「前の行」を指さない
CREATE VIEW 前提の形 AS SELECT n, 工程, id, pre, regexp('^だれ: [^。]+。画面: [^。]+。データ: .+。$', pre)
  AND NOT regexp('([A-Za-z]+-[0-9]+|前の行)', (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(pre, '(?:画面|だれ): [^。]+。')))) AS 合 FROM 前提の行;
-- 種 'デ' は「データ:」のあとの字を「。」で、種 'だ' は「だれ:」の語を「、」で分けた語。括弧と鉤括弧の中では分けない
CREATE VIEW 前提の語 AS WITH RECURSIVE w(n, 種, 区, k, 残り, 深さ, 今, 出) AS (
    SELECT n, 'デ', '。', 0, substr(pre, instr(pre, 'データ: ') + 5), 0, '', NULL FROM 前提の形 WHERE 合
    UNION ALL SELECT n, 'だ', '、', 0, 全部の語('だれ: ([^。]+)。', pre) ->> 0, 0, '', NULL FROM 前提の形 WHERE 合
    UNION ALL SELECT n, 種, 区, k + 1, substr(残り, 2), 深さ + CASE WHEN instr('(（「', substr(残り, 1, 1)) THEN 1 WHEN instr(')）」', substr(残り, 1, 1)) AND 深さ > 0 THEN -1 ELSE 0 END,
      iif(substr(残り, 1, 1) = 区 AND 深さ = 0, '', 今 || substr(残り, 1, 1)), iif(substr(残り, 1, 1) = 区 AND 深さ = 0, 今, NULL) FROM w WHERE 残り <> '')
  SELECT r.工程, w.n, 種, k, 刈る(ifnull(出, 今)) AS 語, r.id FROM w JOIN 前提の行 r USING (n) WHERE (出 IS NOT NULL OR 残り = '') AND 刈る(ifnull(出, 今)) NOT IN ('', iif(種 = 'デ', 'なし', 'ログインしていない'));
-- ■ 後.sql
-- 目的: 止まる理由か、違反の行と最後の「問題あり」の行を「問題」にし、違反がなければ「問題なし」を出す
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', 文, NULL, 終了 FROM (SELECT * FROM 止 ORDER BY o, n LIMIT 1)
  UNION ALL SELECT '', (SELECT group_concat(文, char(10)) FROM (SELECT 文 FROM 外れ ORDER BY rowid)) || char(10) || '問題あり: ' || 名 || ' ' || (SELECT count(*) FROM 外れ) || ' 件。直し方: ' || 直し方, NULL, 1
    FROM 確かめ WHERE EXISTS (SELECT 1 FROM 外れ) AND NOT EXISTS (SELECT 1 FROM 止);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', (SELECT json_group_array(文 ORDER BY o, i) FROM (SELECT 0 AS o, rowid AS i, 文 FROM 注記 UNION ALL SELECT 1, 0, '問題なし: ' || 名 FROM 確かめ))
  UNION ALL SELECT '外れ', (SELECT json_group_array(文 ORDER BY rowid) FROM 外れ) UNION ALL SELECT '注記', (SELECT json_group_array(文 ORDER BY rowid) FROM 注記 WHERE NOT EXISTS (SELECT 1 FROM 止));
-- ■ 表の形.sql
-- テストケース、テストデータの計画、突き合わせの JSON を、準備の検査の決まりが見る「表の形」(列の名前と、行ごとの字)に直す。字の形は test-cases-json.mjs の jsonTables と同じ
-- 使い方: 決まりの行「-- 先に: 」で まとめ.sql/前.sql のあとに読み、表「表の元」に 名前、道、見出し(最初の表は '-')を入れると、表「ファイル」の同じ名前に {列, 行} か、読めないときの {誤り} か、表がないときの {} が入る
-- 引数: なし。終了コード: なし(合否は、読む側の決まりが決める)
CREATE TABLE 表の元(名前 TEXT PRIMARY KEY, 道 TEXT, 見出し TEXT, 字 TEXT, j TEXT, 種 TEXT);
CREATE TABLE 表の件(名前 TEXT, k INTEGER, o TEXT, 種 TEXT, PRIMARY KEY (名前, k));
CREATE VIEW 表の列 AS SELECT 'ケース' AS 種, '["ID","対象","テスト観点","確かめること","テスト技法","前提条件","つながる前の行","準備","手順","期待結果","結果"]' AS 列
  UNION ALL SELECT '計画', '["ID","作るデータ","作るとき","消すとき","消し方","読むデータ","fixture"]' UNION ALL SELECT '合わせ', '["ID","種類","扱い","アプリの実際","不具合の候補","つながり","根拠"]' UNION ALL SELECT '提案', '["ID","元の文","直す案","根拠","承認"]';
-- 前提条件の 1 文の部品。文末の「。」を 1 つ外す。仮の番号は、文がまだ「仮-<番号>」を持たないときだけ括弧で添える
CREATE VIEW 表の前提 AS SELECT 名前, k, 欄, iif(substr(t, -1) = '。', substr(t, 1, length(t) - 1), t) AS 字, 仮 FROM (SELECT 名前, k, f.key AS 欄, 刈る(iif(json_type(o, 根 || (f.value ->> 0)) = 'text', o ->> (根 || (f.value ->> 0)), '')) AS t,
    iif(json_type(o, 根 || (f.value ->> 1)) = 'array', (SELECT ifnull(group_concat('仮-' || n.value, '、' ORDER BY n.key), '') FROM json_each(o, 根 || (f.value ->> 1)) n WHERE n.type = 'integer'), '') AS 仮
  FROM (SELECT *, '$."前提条件".' AS 根 FROM 表の件 WHERE 種 = 'ケース'), json_each('{"役":["実施する利用者.役割","実施する利用者.仮の番号"],"画":["開始する画面.名前","開始する画面.仮の番号"],"デ":["事前のデータ.内容","事前のデータ.仮の番号"]}') f);
CREATE VIEW 表の手順 AS SELECT 名前, k, row_number() OVER (PARTITION BY 名前, k ORDER BY s.key) AS i, iif(json_type(s.value, '$."手順"') = 'text', s.value ->> '$."手順"', '') AS 手, iif(json_type(s.value, '$."期待結果"') = 'text', s.value ->> '$."期待結果"', '') AS 期
  FROM 表の件, json_each(iif(json_type(o, '$."手順"') = 'array', o -> '$."手順"', '[]')) s WHERE 種 = 'ケース' AND s.type = 'object';
CREATE VIEW 表の行 AS SELECT 名前, k, o, 種, (SELECT json_group_object(c.value, CASE WHEN 種 <> 'ケース' OR c.value NOT IN ('テスト技法', '前提条件', 'つながる前の行', '手順', '期待結果', '結果') THEN iif(json_type(o, '$."' || c.value || '"') = 'text' AND NOT (種 = '提案' AND c.value = '承認' AND o ->> '$."承認"' = '未承認'), o ->> ('$."' || c.value || '"'), '')
      WHEN c.value = 'テスト技法' THEN (SELECT ifnull(group_concat(ifnull(value, ''), '、' ORDER BY key), '') FROM json_each(iif(json_type(o, '$."テスト技法"') = 'array', o -> '$."テスト技法"', '[]')))
      WHEN c.value = 'つながる前の行' THEN (SELECT ifnull(group_concat(ifnull(value, ''), '、' ORDER BY key), 'なし') FROM json_each(iif(json_type(o, '$."先に行うテストケース"') = 'array', o -> '$."先に行うテストケース"', '[]')))
      WHEN c.value = '手順' THEN (SELECT ifnull(group_concat(i || '. ' || 手, '<br>' ORDER BY i), '') FROM 表の手順 s WHERE s.名前 = 件.名前 AND s.k = 件.k)
      WHEN c.value = '期待結果' THEN (SELECT ifnull(group_concat(i || '. ' || 期, '<br>' ORDER BY i), '') FROM 表の手順 s WHERE s.名前 = 件.名前 AND s.k = 件.k AND 期 <> '')
      WHEN c.value = '結果' THEN iif(json_type(o, '$."結果"."結果"') = 'text', o ->> '$."結果"."結果"', '')
      ELSE (SELECT 'だれ: ' || max(iif(欄 = '役', 添, NULL)) || '。画面: ' || max(iif(欄 = '画', 面, NULL)) || '。データ: ' || max(iif(欄 = 'デ', 添, NULL)) || '。' FROM (SELECT 欄, 字 || iif(仮 <> '' AND NOT regexp('仮-\d+', 字), '(' || 仮 || ')', '') AS 添,
          字 || iif(NOT regexp('^なし', 字) AND url || 仮 <> '', '(' || url || iif(url <> '' AND 仮 <> '', '、', '') || 仮 || ')', '') AS 面
        FROM (SELECT p.*, 刈る(iif(json_type(o, '$."前提条件"."開始する画面".URL') = 'text', o ->> '$."前提条件"."開始する画面".URL', '')) AS url FROM 表の前提 p WHERE p.名前 = 件.名前 AND p.k = 件.k))) END ORDER BY c.key) FROM json_each(列) c) AS 行
  FROM 表の件 件 JOIN 表の列 USING (種);
CREATE TRIGGER 表を作る AFTER INSERT ON 表の元 BEGIN
  UPDATE 表の元 SET 字 = 全文(NEW.道), j = 読み解く(全文(NEW.道)) WHERE 名前 = NEW.名前;
  -- JSON の種類。欄「テストケース」を持つ物、計画(作らない理由か決めた経緯を持つか、行が 作るデータ を持つ)、ほかの 行 か提案を持つ物は突き合わせ
  UPDATE 表の元 SET 種 = CASE WHEN json_type(j, '$."テストケース"') = 'array' THEN 'ケース'
      WHEN json_type(j, '$."作らない理由"') IS NOT NULL OR json_type(j, '$."決めた経緯"') IS NOT NULL OR EXISTS (SELECT 1 FROM json_each(iif(json_type(j, '$."行"') = 'array', j -> '$."行"', '[]')) x WHERE x.type = 'object' AND json_type(x.value, '$."作るデータ"') IS NOT NULL) THEN '計画'
      WHEN json_type(j, '$."行"') = 'array' OR json_type(j, '$."テストケースの修正の提案"') IS NOT NULL THEN '合わせ' END WHERE 名前 = NEW.名前 AND j IS NOT NULL;
  UPDATE 表の元 SET 種 = iif(種 = '合わせ' AND json_type(j, '$."テストケースの修正の提案"') = 'array', '提案', NULL) WHERE 名前 = NEW.名前 AND 見出し <> '-';
  INSERT INTO 表の件 SELECT 名前, x.key, x.value, 種 FROM 表の元, json_each(j -> CASE 種 WHEN 'ケース' THEN '$."テストケース"' WHEN '提案' THEN '$."テストケースの修正の提案"' ELSE '$."行"' END) x WHERE 名前 = NEW.名前 AND 種 IS NOT NULL AND typeof(x.key) = 'integer' AND x.type = 'object';
  INSERT INTO ファイル(名前, パス, 中身) SELECT 名前, 道, CASE WHEN 字 IS NULL THEN json_object('誤り', '読めない: ' || 道) WHEN j IS NULL THEN json_object('誤り', 道 || ' を JSON として読めない') WHEN 種 IS NULL THEN '{}'
    ELSE json_object('列', json((SELECT 列 FROM 表の列 c WHERE c.種 = 表の元.種)), '行', json((SELECT json_group_array(json(行) ORDER BY k) FROM 表の行 r WHERE r.名前 = 表の元.名前))) END FROM 表の元 WHERE 名前 = NEW.名前;
END;
-- 前提条件の「画面:」と手順と準備から決める、行の始まりの種類(url、external、api、undecided)。automating-e2e-test-execution の 決まり/まとめ.sql/始まりのURL.sql と同じ決め方
CREATE VIEW 始まり AS SELECT 名前, k, 前提, 手順, 準備, CASE WHEN 面 = '' OR (面 GLOB 'なし*' AND NOT regexp('^なし[(（]外部:', 面)) THEN 'api'
    WHEN 面 GLOB 'なし*' THEN iif(EXISTS (SELECT 1 FROM json_each(全部の語('「([^」]*)」', 手順)) WHERE regexp('^(https?:\/\/|\/)', 刈る(value))) OR EXISTS (SELECT 1 FROM json_each(全部の語('URL: ([^。\s]+)。', 準備)) WHERE regexp('^(https?:\/\/|\/)', value)), 'external', 'undecided')
    WHEN regexp('^(https?:\/\/|\/)', 刈る(分ける(ifnull(全部の語('[(（]([^)）]*)[)）]$', 面) ->> 0, ''), '、') ->> 0)) THEN 'url' ELSE 'undecided' END AS 種
  FROM (SELECT f.名前, x.key AS k, x.value ->> '$."前提条件"' AS 前提, ifnull(x.value ->> '$."手順"', '') AS 手順, ifnull(x.value ->> '$."準備"', '') AS 準備, 刈る(ifnull(全部の語('画面: ([^。]+)。', ifnull(x.value ->> '$."前提条件"', '')) ->> 0, '')) AS 面 FROM ファイル f, json_each(f.中身, '$."行"') x WHERE f.名前 = 'ケース');
-- 元の文を探す対象の字。表の形の字と、JSON の欄の字を「 | 」でつなぐ
CREATE VIEW 元の字 AS SELECT 名前, k, 行 ->> '$.ID' AS id, (SELECT group_concat(value, ' | ' ORDER BY key) FROM json_each((SELECT json_group_array(value) FROM json_each(行)))) || ifnull((SELECT group_concat(' | ' || 字, '' ORDER BY n) FROM (
    SELECT f.key AS n, o ->> f.value AS 字 FROM json_each('["$.\"前提条件\".\"実施する利用者\".\"役割\"","$.\"前提条件\".\"開始する画面\".\"名前\"","$.\"前提条件\".\"開始する画面\".URL","$.\"前提条件\".\"事前のデータ\".\"内容\"","$.\"準備\""]') f WHERE json_type(o, f.value) = 'text'
    UNION ALL SELECT 10 * i, 手 FROM 表の手順 s WHERE s.名前 = 行の.名前 AND s.k = 行の.k UNION ALL SELECT 10 * i + 1, 期 FROM 表の手順 s WHERE s.名前 = 行の.名前 AND s.k = 行の.k) WHERE 種 = 'ケース' AND 字 <> ''), '') AS 字 FROM 表の行 行の;
