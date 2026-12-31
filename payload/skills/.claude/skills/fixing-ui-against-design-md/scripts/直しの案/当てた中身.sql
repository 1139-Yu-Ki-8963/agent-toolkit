-- 直しを当てる前と後の中身のうち、当てて書けた物。直しの組.sql、案.sql のあとに流す。入力: 当て、書き方(../共通/assets/画面のファイルの書き方.json)
CREATE TABLE 種類 AS SELECT k.key AS 種, lower(e.value) AS 拡 FROM ファイル, json_each(中身, '$."画面のファイルの拡張子"') k, json_each(k.value) e WHERE 名前 = '書き方';
CREATE TABLE 当て AS SELECT x.value ->> 'fi' AS fi, 読み解く(x.value ->> '出力') AS 出, x.value ->> '前' AS 前, x.value ->> '後' AS 後, ifnull(lower(全部の語('[^\/](\.[^.\/]*)$', 頁.path) ->> 0), '') AS 拡, file, 先
  FROM ファイル, json_each(中身) x JOIN 頁 ON 頁.fi = x.value ->> 'fi' WHERE 名前 = '当て';
CREATE TABLE 中 AS SELECT * FROM 当て WHERE 出 ->> 'written' = 1;
CREATE VIEW 見る種類(fi, タグ, 型) AS SELECT fi, 拡 IN (SELECT 拡 FROM 種類 WHERE 種 IN ('マークアップ', '部品', 'テンプレート')), 拡 IN (SELECT 拡 FROM 種類 WHERE 種 = 'テンプレート') FROM 中;
-- テンプレートの区切りの中の「<」を、タグとして数えない。区切りの記号と改行は残し、ほかの字を空白にする
CREATE TABLE 区切り AS SELECT d.key AS i, d.value ->> 0 AS a, d.value ->> 1 AS b FROM ファイル, json_each(中身, '$."テンプレートの区切り"') d WHERE 名前 = '書き方';
CREATE TABLE 元の字(s TEXT PRIMARY KEY);
CREATE VIEW 空にした(s, t) AS SELECT s, (SELECT group_concat(CASE WHEN p.key % 2 = 0 THEN p.value ELSE (SELECT a || (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(substr(p.value, length(a) + 1, length(p.value) - length(a) - length(b)), '[^\n]'))) || b FROM 区切り WHERE substr(p.value, 1, length(a)) = a AND substr(p.value, -length(b)) = b ORDER BY i LIMIT 1) END, '' ORDER BY p.key)
  FROM json_each(分ける(s, (SELECT '(' || group_concat(逃がす(a) || '[\s\S]*?' || 逃がす(b), '|' ORDER BY i) || ')' FROM 区切り))) p) FROM 元の字;
INSERT OR IGNORE INTO 元の字 SELECT 前 FROM 中 JOIN 見る種類 USING (fi) WHERE 型 UNION SELECT 後 FROM 中 JOIN 見る種類 USING (fi) WHERE 型;
