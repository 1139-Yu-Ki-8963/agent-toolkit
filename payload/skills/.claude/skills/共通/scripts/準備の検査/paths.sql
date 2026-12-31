-- paths <report.json> <準備情報.json>: 準備情報の 画面.screens の url と、「なし」でない ログイン.urls の 2 つの URL(値の入る区切り :名前 を持たないもの)の 1 つずつに、群「[準備] 画面のパス」の合格したテスト「<パス> を開ける」がある
-- 先に: 前.sql
-- 後に: 後.sql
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
