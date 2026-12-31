-- table <JSON> <見出し> [--allow-empty] [--keys <列> <基準の JSON> <基準の見出し> <基準の列>] [<列>=<正規表現> ...]
-- 表は、テストケース、テストデータの計画、突き合わせの JSON の配列の欄。見出し「-」は最初の表。テストケースの表の列は、JSON の欄のままの列(ID など)だけを見る
-- 先に: 前.sql
-- 後に: 後.sql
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
