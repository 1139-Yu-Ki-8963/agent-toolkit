-- parts <準備情報.json>: 欄「プロジェクトが持つ部品」の 1 件ごとに、ファイルがあり、頭に雛形の名前と版の行とプロジェクトの行を持ち、版が欄 version と同じで、
-- lastCheck が決まった形であることと、lib/ と screens/ の下の、頭にプロジェクトの行を持つファイルが、すべて一覧にあることを確かめる
-- 先に: 前.sql
-- 後に: 後.sql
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
