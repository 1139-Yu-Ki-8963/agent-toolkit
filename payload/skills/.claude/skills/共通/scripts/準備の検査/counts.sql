-- counts <counts.json> <report.json> <準備情報.json>: 試しを全件実行したときの DB の件数が、前とあとで同じ。startedAt が report.json の実行の中の時刻で、tables が DB のカタログから取った表の一覧で、
-- データ.counting.listQuery の文が counts.json と同じで lib/ のコードにあり、removed の表が データ.cleanupRows の表である。counts.json がないときも不合格にする
-- 事実: 準備の検査/事実.mjs
-- 先に: 前.sql
-- 後に: 後.sql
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
