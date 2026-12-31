-- 先に: 画面の字の入力.sql
-- 先に: ../../../共通/scripts/決まり/画面を開く呼び出し.sql
-- 先に: 画面を開く.sql
-- テスト準備の一式を確かめる準備の検査 11 個(step 2-10)。入力は 準備の工程:=<工程>。--事実 e2e-facts.mjs --伏せる e2e-facts.mjs:shown を付け、<e2e のフォルダ> をカレントのフォルダにして実行する
-- 材料: e2e-facts.mjs が npm(telemetry、doctor、setup、prep:check)と git を動かし、secrets/ の値を照らして、結果だけを渡す。pins と report は、準備の検査/ の決まり(setting-up-e2e-test-data と同じ中身)を流した結果を受ける
-- 出すもの: 準備の検査ごとに、違反の行と「準備の検査 <名前>: 終了コード <値>」の行。そのあとに、知らせ、「呼び名の役割: 」「当たる利用者のいない呼び名の行: 」「保留にする理由: 」「利用者の呼び名.json の形の外れ: 」の行(step 3-1 が保留にした行を決める材料)
-- 終了コード: 0 はすべて合格。5 はすべて合格で、件数の値を DB のファイルと照らしていない(dbFile がファイルを指さない)。1 は不合格がある。2 は呼び出しの誤りか、読むファイルがない。1 と 2 では、中止の 2 行を標準エラーに出す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('準備の工程');
CREATE TABLE a AS SELECT 中身 AS j, 中身 ->> '$."工程"' AS s, 中身 ->> '$."元の道"' AS 元, 中身 ->> '$."計画の道"' AS 計, 中身 ->> '$."突き合わせの道"' AS 突, 中身 ->> '$."準備情報の道"' AS 情道, 中身 -> '$."準備情報"."値"' AS 情, 'テストケースの修正の提案' AS 案 FROM ファイル WHERE 名前 = '準';
CREATE TABLE 検査 AS SELECT key + 1 AS g, value AS 名 FROM json_each('["pins","telemetry","doctor","setup","計画と prep","突き合わせ","つながり","アカウント","秘密の値","試しのファイル","URL で開く"]');
-- 違反の行と、読めなくて止まった所。止まった所の段より後の違反は、出さない
CREATE TABLE 線(g INTEGER, 段 INTEGER, i INTEGER, k INTEGER, 文 TEXT);
CREATE TABLE 止(g INTEGER, 段 INTEGER, 文 TEXT);
CREATE TABLE 行 AS SELECT x.key AS i, x.value ->> '$.ID' AS 件, x.value ->> '$."前提条件"' AS 前, x.value ->> '$."つながる前の行"' AS 繋, x.value ->> '$."種"' AS 種, x.value AS o, (x.value ->> '$."前提条件"') REGEXP '^だれ: [^。]+。画面: [^。]+。データ: .+。$' AS 形 FROM a, json_each(j, '$."行"') x;
CREATE TABLE 計画 AS SELECT x.key AS i, x.value ->> '$.ID' AS 件, x.value AS o FROM a, json_each(j, '$."計画"."値"') x;
CREATE TABLE 突合 AS SELECT x.key AS i, x.value ->> '$.ID' AS 件, x.value ->> '$."種類"' AS 種類, x.value ->> '$."つながり"' AS 繋, x.value ->> '$."不具合の候補"' AS 不, x.value AS o FROM a, json_each(j, '$."突き合わせ"."値"[0]') x;
CREATE TABLE 提案 AS SELECT x.key AS i, x.value ->> '$.ID' AS 件, x.value ->> '$."根拠"' AS 根, x.value AS o FROM a, json_each(j, '$."突き合わせ"."値"[1]') x;
-- 読めない元のファイル
INSERT INTO 止 SELECT g, 0, 文 FROM (SELECT g, 文, min(o) FROM (
  SELECT value ->> '$[0]' AS g, value ->> '$[1]' AS o, j ->> ('$."' || (value ->> '$[2]') || '"' || (value ->> '$[3]')) AS 文
  FROM a, json_each('[[5,0,"計画",".\"誤り\""],[5,1,"元の誤り",""],[6,0,"突き合わせ",".\"誤り\""],[6,1,"元の誤り",""],[7,0,"元の誤り",""],[7,1,"突き合わせ",".\"誤り\""],[8,0,"準備情報",".\"誤り\""],[8,1,"元の誤り",""],[9,0,"秘密の誤り",""],[9,1,"秘密",".\"誤り\""],[11,0,"元の誤り",""],[11,1,"コードの誤り",""],[11,2,"準備情報",".\"誤り\""]]')) WHERE 文 IS NOT NULL GROUP BY g);
-- ── npm の実行(2 telemetry、3 doctor、4 setup、5 計画と prep)と、pins と report の決まりの結果 ──
CREATE TABLE 実行 AS SELECT value ->> '$[0]' AS g, j -> ('$."' || (value ->> '$[1]') || '"') AS v FROM a, json_each('[[2,"telemetry"],[3,"doctor"],[4,"setup"],[5,"prep"]]');
INSERT INTO 線 SELECT g, 2, 0, 0, 'サンドボックスが止めた印: ' || (v ->> '$."印"') FROM 実行 WHERE v ->> '$."印"' IS NOT NULL;
INSERT INTO 線 SELECT 2, 3, 0, 0, 'npm run e2e -- telemetry の出力が「Status: disabled」を持たない' FROM 実行 WHERE g = 2 AND (v ->> '$."終了"' IS NOT 0 OR NOT v ->> '$."止めた"');
INSERT INTO 線 SELECT g, 3, 0, 0, 'npm ' || (v ->> '$."命令"') || ' の終了コードが ' || ifnull(v ->> '$."終了"', 'null') FROM 実行 WHERE g > 2 AND json_type(v) = 'object' AND v ->> '$."終了"' IS NOT 0;
CREATE TABLE 止設定 AS SELECT '.config/e2e/telemetry.json' AS 道, 全文('.config/e2e/telemetry.json') AS 字;
INSERT INTO 止 SELECT 2, 4, CASE WHEN 字 IS NULL THEN '読めない: ' ELSE 'JSON の形でない: ' END || 道 FROM 止設定 WHERE 読み解く(字) IS NULL;
INSERT INTO 線 SELECT 2, 5, 0, 0, 道 || ' の enabled が false でない' FROM 止設定 WHERE json_type(読み解く(字), '$.enabled') IS NOT 'false';
CREATE TABLE 決 AS SELECT value ->> '$[0]' AS g, j -> ('$."' || (value ->> '$[1]') || '"') AS v FROM a, json_each('[[1,"pins"],[4,"setupの結果"],[5,"prepの結果"]]');
INSERT INTO 線 SELECT g, 4, 0, 0, (v ->> '$."道"') || ' がない' FROM 決 WHERE v ->> '$."ない"';
INSERT INTO 止 SELECT g, 4, v ->> '$."文"' FROM 決 WHERE v ->> '$."終了"' = 2 OR v ->> '$."文"' GLOB '*: JSON でない';
INSERT INTO 線 SELECT g, 4, x.key, 0, x.value FROM 決, json_each(分ける(v ->> '$."文"', '\n')) x WHERE v ->> '$."文"' IS NOT NULL AND x.value NOT GLOB '問題あり: *';
-- 選んだテストの結果。n は 4 が setup、5 が prep
CREATE TABLE 果 AS SELECT g AS n, x.key AS i, x.value ->> '$.kind' AS 類, ifnull(x.value ->> '$.status', 'undefined') AS st, x.value ->> '$.titlePath[0]' AS 群, x.value ->> '$.titlePath[#-1]' AS 題 FROM 決, json_each(CASE WHEN g > 1 THEN 読み解く(全文(v ->> '$."道"')) END, '$.run.results') x WHERE x.value ->> '$.selected';
-- ── 利用者と、群と状態を求めない行(当たる利用者のいない呼び名の行と、保留にした行) ──
CREATE TABLE 呼役 AS SELECT 行.i, 件, x.key AS k, x.value ->> '$[0]' AS 呼, x.value -> '$[1]' AS 役 FROM 行, a, json_each(o, '$."役"') x WHERE 形 AND NOT (x.value ->> '$[0]') REGEXP '仮-\d+' AND j ->> '$."秘密の誤り"' IS NULL;
CREATE TABLE 欠役 AS SELECT i, k, y.key AS n, 件, y.value ->> '$[0]' AS 役 FROM 呼役, json_each(呼役.役) y WHERE y.value ->> '$[1]' = 0;
CREATE TABLE 飛 AS SELECT 件 FROM 欠役 UNION SELECT value FROM a, json_each(j, '$."保留"');
-- ── 表の形(5 計画、6 突き合わせと提案、7 つながり)。基準の表は、元のテストケースの JSON ──
CREATE TABLE 表 AS SELECT 5 AS g, 1 AS 段, 計 AS 札, 1 AS 要, '[["作るデータ","."],["消し方","."],["読むデータ","."],["fixture","."]]' AS 条 FROM a
  UNION ALL SELECT 6, 1, 突, 1, '[["種類","^(一致|値を決めていない|できない|不一致)(、(値を決めていない|できない|不一致))*$"],["扱い","^期待結果のまま書く$"],["アプリの実際","."],["不具合の候補","^(はい|いいえ|割れたまま)$"],["根拠","."]]' FROM a
  UNION ALL SELECT 6, 2, 突 || ' の' || 案, 0, '[["ID","."],["元の文","."],["直す案","."],["根拠","."],["承認","^(しない)?$"]]' FROM a
  UNION ALL SELECT 7, 9, 突, 1, '[["つながり","^(合う|なし|合わない|割れたまま)$"]]' FROM a;
CREATE TABLE 表行 AS SELECT 5 AS g, 1 AS 段, * FROM 計画 UNION ALL SELECT value ->> '$[0]', value ->> '$[1]', i, 件, o FROM 突合, json_each('[[6,1],[7,9]]') UNION ALL SELECT 6, 2, i, 件, o FROM 提案;
INSERT INTO 線 SELECT g, 段, -3, 0, 札 || ' の表が 0 行' FROM 表 t WHERE 要 AND NOT EXISTS (SELECT 1 FROM 表行 r WHERE r.g = t.g AND r.段 = t.段);
INSERT INTO 線 SELECT g, 段, -2, 行.i, 札 || ': ' || 行.件 || ' の行が ' || (SELECT count(*) FROM 表行 r WHERE r.g = t.g AND r.段 = t.段 AND r.件 = 行.件) || ' 行ある(1 行のはず)' FROM 表 t, 行 WHERE 段 = 1 AND (SELECT count(*) FROM 表行 r WHERE r.g = t.g AND r.段 = t.段 AND r.件 = 行.件) <> 1;
INSERT INTO 線 SELECT g, 段, -1, min(r.i), 札 || ': ' || r.件 || ' が基準の表にない行' FROM 表 JOIN 表行 r USING (g, 段) WHERE 段 = 1 AND r.件 NOT IN (SELECT 件 FROM 行) GROUP BY g, r.件;
INSERT INTO 線 SELECT g, 段, c.key, r.i, 札 || ': ' || r.件 || ': 列「' || (c.value ->> '$[0]') || '」が /' || (c.value ->> '$[1]') || '/ に合わない' FROM 表 JOIN 表行 r USING (g, 段), json_each(条) c WHERE NOT (r.o ->> ('$."' || (c.value ->> '$[0]') || '"')) REGEXP (c.value ->> '$[1]');
-- ── 5 計画と prep: 群「[準備] <工程>-<ID>」の合格と、試しを全件実行したときの DB の件数 ──
INSERT INTO 線 SELECT 5, 5, p.i, ifnull(果.i, 0), p.件 || ': ' || ifnull(st, '「[準備] ' || s || '-' || p.件 || '」のテストがない') FROM 計画 p JOIN a LEFT JOIN 果 ON n = 5 AND 類 = 'test' AND 群 = '[準備] ' || s || '-' || p.件
  WHERE p.o ->> '$."作るデータ"' <> 'なし' AND p.件 NOT IN (SELECT 件 FROM 飛) AND st IS NOT 'passed';
-- 実行の結果のファイルと、それを作るスキルと step。5 は試し、8 は setup と prep を読む
INSERT INTO 止 SELECT g, 段, 文 FROM (SELECT x.value ->> '$[0]' AS g, 6 AS 段, (j ->> '$."結果の場"') || '/' || (x.value ->> '$[1]') || '/report.json がない(setting-up-e2e-test-data の step ' || (x.value ->> '$[2]') || ' で作る' || CASE WHEN NOT 在るか('secrets/generated.env') THEN '。secrets/generated.env もない(追加した利用者の乱数のパスワードは、setting-up-e2e-test-data で、使う人が generated.env を書くスクリプトのコマンドを実行して書く)' ELSE '' END || ')' AS 文, min(x.key)
  FROM a, json_each('[[5,"try","8-7 の npm run e2e -- run --tag try --output work/results/try"],[8,"setup","7-18 の npm run e2e -- run lib/auth.setup.e2e.ts --output work/results/setup(この準備の検査 4 も同じコマンドで作る)"],[8,"prep","7-19 の npm run prep:check(この準備の検査 5 も同じコマンドで作る)"]]') x WHERE NOT ファイルか((j ->> '$."結果の場"') || '/' || (x.value ->> '$[1]') || '/report.json') GROUP BY 1);
INSERT INTO 止 SELECT 5, 7, j ->> '$."件数の誤り"' FROM a WHERE j ->> '$."件数の誤り"' IS NOT NULL AND json_array_length(j, '$."件数"') = 0;
INSERT INTO 線 SELECT 5, 7, x.key, 0, x.value FROM a, json_each(j, '$."件数"') x;
-- ── 6 突き合わせ: テストケースが値か画面の URL を決めていない行。種類「値を決めていない」と、根拠が決まった語で始まる提案を持つ。URL か利用者かデータを決めていない行は、試しのファイルを持たない ──
CREATE TABLE 初突 AS SELECT *, min(i) FROM 突合 GROUP BY 件;
CREATE TABLE 仮 AS SELECT 行.i, 行.件, 種 = 'undecided' AS 画, '、' || 種類 || '、' LIKE '%、値を決めていない、%' AS 類,
    (SELECT group_concat(c.value, '」「' ORDER BY c.key) FROM json_each('["準備","手順","期待結果","前提条件"]') c WHERE CASE c.key WHEN 3 THEN (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(前, '画面: [^。]+。'))) ELSE 行.o ->> ('$."' || c.value || '"') END REGEXP '仮-\d+') AS 欄
  FROM 行 JOIN 初突 USING (件);
INSERT INTO 線 SELECT 6, 3, i, 0, 突 || ': ' || 件 || ': 列「' || concat_ws('」「', 欄, CASE WHEN 画 THEN '前提条件の「画面:」' END) || '」に、テストケースが決めていない値か画面の URL があり、種類が「値を決めていない」を持たない' FROM 仮, a WHERE (欄 IS NOT NULL OR 画) AND NOT 類;
INSERT INTO 線 SELECT 6, 3, i, d.key + 1, 突 || ': ' || 件 || CASE d.key WHEN 0 THEN ': テストケースが値を決めていない行' ELSE ': 前提条件の「画面:」の URL をテストケースが決めていない行' END || 'で、表「' || 案 || '」に、根拠が「' || d.value || '」で始まるこの ID の行がない' FROM 仮, a, json_each('["テストケースが値を決めていない","テストケースが画面の URL を決めていない"]') d
  WHERE CASE d.key WHEN 0 THEN 欄 IS NOT NULL OR (類 AND NOT 画) ELSE 画 END AND NOT EXISTS (SELECT 1 FROM 提案 p WHERE p.件 = 仮.件 AND substr(根, 1, length(d.value)) = d.value);
INSERT INTO 線 SELECT 6, 4, i, t.key, 件 || ': ' || 訳 || 'に、試しのテストのファイル ' || (t.value ->> '$."道"') || ' がある(試しを書かず、修正の提案だけにする)' FROM (SELECT *, CASE WHEN 種 = 'undecided' THEN '前提条件の「画面:」の URL をテストケースが決めていない行'
    WHEN EXISTS (SELECT 1 FROM json_each(o, '$."誰"') WHERE value REGEXP '仮-\d+') OR 前 REGEXP 'データ: .*仮-\d+.*。\s*$' THEN '前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行(テストケースが利用者かデータを決めていない行)' END AS 訳 FROM 行), a, json_each(j, '$."試し"') t WHERE 訳 IS NOT NULL AND t.value ->> '$.ID' = 件;
-- ── 7 つながり: つながる前の行が「なし」の行は「なし」、ほかは「合う」「合わない」「割れたまま」。「合わない」は提案を持ち、「割れたまま」は根拠が「判定が割れたまま」で始まる提案を持つ ──
INSERT INTO 線 SELECT 7, 1, i, 0, 件 || ': 突き合わせの行がない' FROM 行 WHERE 件 NOT IN (SELECT 件 FROM 突合);
CREATE TABLE 組 AS SELECT 行.i, 行.件, 行.繋 AS 前, 初突.繋, 不 FROM 行 JOIN 初突 USING (件);
INSERT INTO 線 SELECT 7, 1, i, 1, 件 || ': つながる前の行が「' || 前 || '」で、つながりが「' || 繋 || '」' FROM 組 WHERE CASE WHEN 前 = 'なし' THEN 繋 <> 'なし' ELSE 繋 NOT IN ('合う', '合わない', '割れたまま') END;
INSERT INTO 線 SELECT 7, 1, i, 2, 件 || ': つながりが「合わない」で、表「' || 案 || '」にこの ID の行がない' FROM 組, a WHERE 繋 = '合わない' AND 件 NOT IN (SELECT 件 FROM 提案);
INSERT INTO 線 SELECT 7, 1, i, 3 + c.key, 件 || ': ' || c.value || 'が「割れたまま」で、表「' || 案 || '」に、根拠が「判定が割れたまま」で始まるこの ID の行がない' FROM 組, a, json_each('["つながり","不具合の候補"]') c WHERE CASE c.key WHEN 0 THEN 繋 ELSE 不 END = '割れたまま' AND 件 NOT IN (SELECT 件 FROM 提案 WHERE substr(根, 1, 8) = '判定が割れたまま');
-- ── 8 アカウント: 準備情報の アカウント の形、e2e.config.ts と lib/ の読み方、要るデータの行、ログインと群の合格 ──
CREATE TABLE 整 AS SELECT i, 件, o, 形 AND NOT (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(前, '(?:画面|だれ): [^。]+。'))) REGEXP '([A-Za-z]+-[0-9]+|前の行)' AS 可 FROM 行;
INSERT INTO 線 SELECT 8, 1, 0, 0, 'テストケースの JSON に、前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行がない' WHERE NOT EXISTS (SELECT 1 FROM 整 WHERE 可);
INSERT INTO 止 SELECT 8, 2, j ->> '$."突き合わせ"."誤り"' FROM a WHERE j ->> '$."突き合わせ"."誤り"' IS NOT NULL;
INSERT INTO 線 SELECT 8, 3, i, 0, 件 || ': 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でなく、突き合わせの表「' || 案 || '」にこの ID の行がない' FROM 整, a WHERE NOT 可 AND 件 NOT IN (SELECT 件 FROM 提案);
CREATE TABLE 欄値 AS SELECT 欄, CASE WHEN v REGEXP '^`(.*)`$' THEN 刈る(substr(v, 2, length(v) - 2)) ELSE v END AS v FROM (SELECT k.value AS 欄, 刈る(ifnull(CASE json_type(情, '$.categories."アカウント".' || k.value) WHEN 'object' THEN 情 ->> ('$.categories."アカウント".' || k.value || '.value') ELSE 情 ->> ('$.categories."アカウント".' || k.value) END, '')) AS v FROM a, json_each('["usersFile","addMethod"]') k);
-- 前の版が書いた準備情報の字(「足せない: 」「e2e の seed で足す」)も受け付ける
UPDATE 欄値 SET v = CASE WHEN substr(v, 1, 6) = '足せない: ' THEN '追加できない: ' || substr(v, 7) WHEN substr(v, 1, 14) = 'e2e の seed で足す' THEN 'e2e の seed で追加する' || substr(v, 15) ELSE v END WHERE 欄 = 'addMethod';
INSERT INTO 線 SELECT 8, 4, 0, 0, '準備情報の アカウント.usersFile が「' || v || '」で、' || (j ->> '$."利用者のファイル"') || ' でない' FROM a, 欄値 WHERE 欄 = 'usersFile' AND v <> j ->> '$."利用者のファイル"';
INSERT INTO 線 SELECT 8, 4, 1, 0, '準備情報の アカウント.addMethod が、「' || (SELECT group_concat(value, '」「' ORDER BY key) FROM json_each(j, '$."追加の仕方"')) || '」のどれでも始まらない(テスト専用の利用者の追加の仕方を書き、ID と役割は書かない)' FROM a, 欄値 WHERE 欄 = 'addMethod' AND NOT EXISTS (SELECT 1 FROM json_each(j, '$."追加の仕方"') h WHERE substr(v, 1, length(h.value)) = h.value AND length(刈る(v)) > length(刈る(h.value)));
INSERT INTO 線 SELECT 8, 4, 2, k.key, '準備情報の アカウント.' || k.value || ' がある(前の形の欄。利用者の ID、役割、変数の名前は準備情報に書かず、secrets/ の 2 つのファイルに置く)' FROM a, json_each('["passwordFile","accounts","usages"]') k WHERE json_type(情, '$.categories."アカウント".' || k.value) IS NOT NULL;
CREATE TABLE 中作 AS SELECT substr(v, 1, length(h)) = h AS v, h FROM (SELECT v, j ->> '$."追加の仕方"[2]' AS h FROM 欄値, a WHERE 欄 = 'addMethod');
CREATE TABLE 字 AS SELECT j ->> '$."設定のコード"' AS 設, ifnull(j ->> '$."利用者のコード"', '') AS 利, ifnull(j ->> '$."認証のコード"', '') AS 認 FROM a;
INSERT INTO 線 SELECT 8, 4, 3, 0, 'e2e.config.ts がない(lib/users.mjs の credentialsFromSecrets を読むかを確かめられない)' FROM 字 WHERE 設 IS NULL;
INSERT INTO 線 SELECT 8, 4, 3, 1, 'e2e.config.ts が、import { credentialsFromSecrets } from ''./lib/users.mjs'' と credentials: credentialsFromSecrets() を持たない(準備のファイルの雛形のとおりに書く)' FROM 字 WHERE 設 IS NOT NULL AND NOT (設 REGEXP '\bimport\s*\{[^}]*\bcredentialsFromSecrets\b[^}]*\}\s*from\s*([''"])\./lib/users\.mjs\1' AND 設 REGEXP '\bcredentialsFromSecrets\s*\(\s*\)');
INSERT INTO 線 SELECT 8, 4, 3, 2, 'e2e.config.ts が、process.loadEnvFile を呼ぶ(パスワードは lib/users.mjs が secrets/ から読む)' FROM 字 WHERE 設 REGEXP '\bloadEnvFile\s*\(';
INSERT INTO 線 SELECT 8, 4, 4, 0, 'lib/users.mjs が、loginUsers を export しない(アカウント.addMethod が「' || h || '」のときは、テストの中で作る利用者をログインの setup から外す)' FROM 字, 中作 WHERE v AND NOT 利 REGEXP '\bexport\s+(?:const|let|var|(?:async\s+)?function\*?)\s+loginUsers\b|\bexport\s*\{[^}]*\bloginUsers\b[^}]*\}';
INSERT INTO 線 SELECT 8, 4, 5, 0, 'lib/auth.setup.e2e.ts が、./users.mjs の loginUsers を回さない(アカウント.addMethod が「' || h || '」のときは、テストの中で作る利用者の setup を作らない)' FROM 字, 中作 WHERE v AND (NOT 認 REGEXP '\bimport\s*\{[^}]*\bloginUsers\b[^}]*\}\s*from\s*([''"])\./users\.mjs\1' OR 認 REGEXP '\bof\s+users\b');
-- 要るデータの条件ごとの ID。ほかの工程の条件と同じ組の行(先に準備したほかの工程の行)は、比べない
CREATE TABLE 要 AS SELECT 名, min(o) AS o, json_group_array(DISTINCT 件 ORDER BY 件) AS 件ら FROM (SELECT x.value AS 名, i * 1000 + x.key AS o, 件 FROM 整, json_each(整.o, '$."文"') x WHERE 可) GROUP BY 名;
CREATE TABLE 全欄 AS SELECT x.key AS i, x.value ->> '$.name' AS 名, x.value ->> '$.status' AS st, json_type(x.value, '$.notCreated') IS NOT NULL AS 作らず, ifnull(刈る(x.value ->> '$.notCreated'), '') <> '' AND ifnull(x.value ->> '$.name', '') REGEXP '仮-\d+' AS 残す, x.value AS o, (SELECT json_group_array(DISTINCT value ORDER BY value) FROM json_each(x.value, '$.caseIds') WHERE json_type(x.value, '$.caseIds') = 'array') AS 件ら FROM a, json_each(情, '$.categories."データ".requiredData') x WHERE json_type(情, '$.categories."データ".requiredData') = 'array';
CREATE TABLE 欄 AS SELECT * FROM 全欄 f WHERE EXISTS (SELECT 1 FROM 要 WHERE 要.名 = f.名 AND 要.件ら = f.件ら) OR NOT EXISTS (SELECT 1 FROM a, json_each(j, '$."ほかの工程"') x WHERE x.value ->> '$."名"' = f.名 AND (SELECT json_group_array(DISTINCT value ORDER BY value) FROM json_each(x.value, '$.ID')) = f.件ら);
INSERT INTO 線 SELECT 8, 5, -1, 0, 情道 || ' に、配列 データ.requiredData がない' FROM a WHERE json_type(情, '$.categories."データ".requiredData') IS NOT 'array';
INSERT INTO 線 SELECT 8, 5, 要.o, 0, '要るデータの条件(データ.requiredData)「' || 要.名 || '」の' || CASE 数 WHEN 0 THEN '行がない(テストケースの JSON の ' || 期 || ' が使う)' WHEN 1 THEN '欄 caseIds が ' || ifnull(有, '空') || ' で、テストケースの JSON から作った ' || 期 || ' と違う' ELSE '行が ' || 数 || ' 行ある(1 行のはず)' END
  FROM (SELECT 要.*, (SELECT count(*) FROM 欄 WHERE 欄.名 = 要.名) AS 数, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(要.件ら)) AS 期, (SELECT group_concat(x.value, '、' ORDER BY x.key) FROM 欄, json_each(欄.件ら) x WHERE 欄.名 = 要.名) AS 有 FROM 要) 要 WHERE 数 <> 1 OR 有 IS NOT 期;
INSERT INTO 線 SELECT 8, 5, 1e12 + i, 0, '要るデータの条件(データ.requiredData)「' || ifnull(名, 'undefined') || '」は、テストケースの JSON の前提条件にない' FROM 欄 WHERE NOT EXISTS (SELECT 1 FROM 要 WHERE 要.名 = 欄.名);
INSERT INTO 止 SELECT 8, 7, '読めないか、JSON の形でない: ' || (v ->> '$."道"') FROM 決 WHERE g > 1 AND NOT ifnull(v ->> '$."ない"', 0) AND 読み解く(全文(v ->> '$."道"')) IS NULL LIMIT 1;
INSERT INTO 止 SELECT 8, 8, j ->> '$."秘密の誤り"' FROM a WHERE j ->> '$."秘密の誤り"' IS NOT NULL;
INSERT INTO 線 SELECT 8, 9, u.key, 0, '利用者 ' || (u.value ->> '$."名"') || '(呼び名「' || (u.value ->> '$."役"') || '」): 合格した「' || (u.value ->> '$."名"') || ' でログインする」のテストが work/results/setup/report.json にない' FROM a, 中作, json_each(j, '$."利用者"') u WHERE NOT (中作.v AND u.value ->> '$."追加"') AND NOT EXISTS (SELECT 1 FROM 果 WHERE 題 = (u.value ->> '$."名"') || ' でログインする' AND st = 'passed');
CREATE TABLE 要件 AS SELECT 欄.*, 'データ.requiredData ' AS 頭, ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(o, '$.caseIds') WHERE json_type(o, '$.caseIds') = 'array'), '') AS 並, 残す OR (件ら <> '[]' AND NOT EXISTS (SELECT 1 FROM json_each(件ら) WHERE value NOT IN (SELECT 件 FROM 飛))) AS 済 FROM 欄;
INSERT INTO 線 SELECT 8, 10, i, -2, 頭 || 並 || ': 欄 notCreated を持ち、条件「' || 名 || '」が仮-番号を持たない' FROM 要件 WHERE 作らず AND NOT 残す;
INSERT INTO 線 SELECT 8, 10, i, -1, 頭 || 並 || ': 状態が「' || ifnull(st, 'undefined') || '」' FROM 要件 WHERE NOT 済 AND st IS NOT 'できている';
-- 群のテストは、すべて合格し、データができている証の題名のどちらかを持つ
INSERT INTO 線 SELECT 8, 10, i, x.key, 頭 || x.value || ': 状態が「できている」で、群「[準備] ' || s || '-' || x.value || '」に、すべて合格し「手順の最初の画面に対象のデータが出る」か「読む手段で対象のデータを読める」を持つテストがない' FROM 要件, a, json_each(要件.o, '$.caseIds') x
  WHERE NOT 済 AND st = 'できている' AND x.value NOT IN (SELECT 件 FROM 飛) AND NOT ifnull((SELECT min(r.st = 'passed') AND max(題 IN ('手順の最初の画面に対象のデータが出る', '読む手段で対象のデータを読める')) FROM 果 r WHERE 群 = '[準備] ' || s || '-' || x.value), 0);
-- ── 9 秘密の値: 値も当たった字も持たず、ファイルの名前と種類の数と、利用者の <名前> と、当たった場所だけを受ける ──
INSERT INTO 線 SELECT 9, 1, x.key, 0, x.value FROM a, json_each(j, '$."秘密"."値"."形の外れ"') x;
INSERT INTO 線 SELECT 9, 2, x.key, 0, (x.value ->> '$."ファイル"') || ': 秘密の値が ' || (x.value ->> '$."種類"') || ' 種類ある' FROM a, json_each(j, '$."秘密"."値"."当たり"') x;
INSERT INTO 線 SELECT 9, 3, k, 0, 道 || ' が、git の除外にない(setting-up-e2e-test-harness が、git の除外のファイルに、git のルートからのパスで e2e/secrets/ を追加する)' FROM (SELECT -1 AS k, 'secrets/' AS 道 FROM a WHERE j ->> '$."秘密"."値"."リポジトリ"' AND NOT j ->> '$."秘密"."値"."フォルダの除外"' AND json_array_length(j, '$."秘密"."値"."ここ"') > 0 UNION ALL SELECT x.key, x.value ->> '$."道"' FROM a, json_each(j, '$."秘密"."値"."ここ"') x WHERE j ->> '$."秘密"."値"."リポジトリ"' AND NOT x.value ->> '$."除外"');
INSERT INTO 線 SELECT 9, 4, x.key, 0, '利用者 ' || (x.value ->> '$."利用者"') || ' のパスワードの値が、' || (x.value ->> '$."場所"') || ' に含まれる(当たった字は出さない。その名前か呼び名か題名を変える)' FROM a, json_each(j, '$."秘密"."値"."含む"') x;
-- ── 10 試しのファイル、11 URL で開く ──
CREATE TABLE 置場 AS SELECT j ->> '$."場"' AS 場 FROM a;
INSERT INTO 止 SELECT 10, 0, '読めない: ' || 場 || '(ENOENT)' FROM 置場 WHERE NOT フォルダか(場);
INSERT INTO 線 SELECT 10, 1, x.key, 0, 場 || '/' || x.value || ': 試しのファイルが残っている' FROM 置場, json_each(CASE WHEN フォルダか(場) THEN 一覧(場, 0) ELSE '[]' END) x WHERE substr(x.value, 1, 3) = '試し-';
INSERT INTO 線 SELECT 11, 1, 順, 0, 文 FROM 開違;
-- ── まとめ。止まった準備の検査は 2、違反のある準備の検査は 1 ──
CREATE TABLE 停 AS SELECT g, min(段) AS 段, 文 FROM 止 GROUP BY g;
CREATE TABLE 出 AS SELECT 線.* FROM 線 LEFT JOIN 停 USING (g) WHERE 停.段 IS NULL OR 線.段 < 停.段;
CREATE TABLE 号 AS SELECT g, 名, CASE WHEN g IN (SELECT g FROM 停) THEN 2 WHEN g IN (SELECT g FROM 出) THEN 1 ELSE 0 END AS c FROM 検査;
INSERT INTO 出 SELECT g, 1e6, 0, 0, 文 FROM 停 UNION ALL SELECT g, 1e7, 0, 0, '準備の検査 ' || 名 || ': 終了コード ' || c FROM 号;
CREATE TABLE 計 AS SELECT max(c) AS c, (SELECT group_concat(名, '、' ORDER BY g) FROM 号 WHERE c > 0) AS 名ら, (SELECT '準備の検査 ' || 名 || ': ' || 文 FROM 停 JOIN 検査 USING (g) ORDER BY g LIMIT 1) AS 訳 FROM 号;
INSERT INTO 出 SELECT 0, 0, 0, 0, '呼び出しの誤りか読むファイルがない: ' || 訳 FROM 計 WHERE c = 2;
INSERT INTO 出 SELECT 12, 0, x.key, 0, x.value FROM a, json_each(j, '$."知らせ"') x;
INSERT INTO 出 SELECT 12, 1, min(i), k, '呼び名の役割: ' || 呼 || ': ' || ifnull((SELECT group_concat(value ->> '$[0]', '、' ORDER BY key) FROM json_each(役)), '') FROM 呼役 WHERE json_array_length(役) >= 2 OR 役 ->> '$[0][0]' IS NOT 呼 GROUP BY 呼;
INSERT INTO 出 SELECT 12, 2 + d.value, i, k * 100 + n, CASE d.value WHEN 0 THEN '当たる利用者のいない呼び名の行: ' || 件 || ': ' || 役 ELSE '保留にする理由: ' || 件 || ': 呼び名の対応が無い。info/利用者の呼び名.json の欄「対応」に足す行: { "呼び名": ' || json_quote(役) || ', "役割": "<利用者のファイルの役割の名前>" }' END FROM 欠役, json_each('[0,1]') d;
INSERT INTO 出 SELECT 12, 4, x.key, 0, '利用者の呼び名.json の形の外れ: ' || x.value FROM a, json_each(j, '$."呼び名の誤り"') x;
-- 工程がないときは、準備の検査を 1 つも出さずに、呼び出しの誤りだけを出す
CREATE TABLE 工程なし AS SELECT '呼び出しの誤り: 決まり/準備の検査.sql 準備の工程:=<工程>' AS 文 FROM a WHERE s IS NULL;
DELETE FROM 出 WHERE EXISTS (SELECT 1 FROM 工程なし);
INSERT INTO 出 SELECT 0, 0, 0, 0, 文 FROM 工程なし;
CREATE TABLE 中止 AS SELECT '準備の検査を実行できない(' || 文 || ')。' AS 理由, 2 AS c FROM 工程なし
  UNION ALL SELECT '準備の検査 ' || 名ら || ' の終了コードが 0 でない' || CASE c WHEN 2 THEN '(呼び出しの誤りか読むファイルがない: ' || 訳 || ')' ELSE '' END || '。', c FROM 計 WHERE c > 0 LIMIT 1;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_group_array(文 ORDER BY g, 段, i, k) FROM 出
  UNION ALL SELECT '終了', CASE WHEN ファイルか(刈る(情 ->> '$.categories."データ".counting.dbFile.value')) THEN '0' ELSE '5' END FROM a
  UNION ALL SELECT '後で中止', json_object('理由', 理由, '次', 'setting-up-e2e-test-data で、理由が挙げた step からテスト準備をしてから、もう一度依頼する。', '終了', c) FROM 中止;
