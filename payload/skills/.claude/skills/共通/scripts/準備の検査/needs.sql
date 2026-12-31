-- needs <テストケースの JSON> <準備情報.json> <突き合わせ>: テストケースの JSON の前提条件(形に合う行)から作った「データ:」の文ごとの ID が、
-- 準備情報の データ.requiredData(name が文と同じ 1 行の caseIds)と同じ。呼び名に当たる利用者は、accounts が見る。
-- 前提条件が形に合わない行は、突き合わせの表「テストケースの修正の提案」に同じ ID の行を持ち、形に合う行は 1 行以上ある。先に準備したほかの工程の行は比べない
-- 先に: 前.sql
-- 先に: 表の形.sql
-- 先に: 前提条件の語.sql
-- 後に: 後.sql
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
