-- 聞いた組ごとの使う人の答えの文を、組の順に 1 つにまとめ、前の回の決定と合わせて、決めた値の一覧を一時フォルダに書く(step 6-1)。
-- 答えの文に番号の行がない仮は、今は決めない仮にする。同じ仮は、あとの組の答えを使う。決め直す仮(材料に前の決定がある仮)は、前と違う値の答えがあるときだけ今回の答えにして前の値を添える
-- 入力は 一時:=<一時フォルダ> 決めた人:=<名前> [日:=YYYY-MM-DD] 仮ごとの材料の一覧=<一時>/仮ごとの材料の一覧.json 使える決定の一覧=<一時>/使える決定の一覧.json 聞いた組の一覧=<一時>/聞いた組の一覧.json(材料と組の一覧は、ファイルがなくてよい)
-- 終了は 0、1(読めない、形の外れ、書けない)、2(引数)、5(答えの文の誤り)
-- 先に: 仮の共通.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '一時' AND 値 <> '') AS 一時, (SELECT 値 FROM 値 WHERE 名前 = '決めた人') AS 人, (SELECT 値 FROM 値 WHERE 名前 = '日') AS 日;
CREATE VIEW 材 AS SELECT e.value ->> '$."仮の番号"' AS n, e.value ->> '$."前の決定"."決めた値"' AS 前, json_type(e.value, '$."前の決定"') IS NOT NULL AS 前あり
  FROM ファイル f, json_each(f.中身, '$."材料"') e WHERE f.名前 = '仮ごとの材料の一覧';
CREATE VIEW 持ち越し AS SELECT e.key AS 順, e.value AS c, e.value ->> '$."仮の番号"' AS n FROM ファイル f, json_each(f.中身, '$."使える決定"') e WHERE f.名前 = '使える決定の一覧';
CREATE VIEW 組 AS SELECT e.key AS 組順, e.value ->> '$."組の番号"' AS 番, e.value AS g FROM ファイル f, json_each(f.中身, '$."聞いた組"') e WHERE f.名前 = '聞いた組の一覧';
CREATE VIEW 答えの文 AS SELECT 組順, g, (SELECT 一時 FROM v) || '/使う人の答えの文-' || 番 || '.txt' AS 道 FROM 組;
CREATE VIEW 行 AS SELECT a.組順, l.key AS 行順, 刈る(l.value) AS t FROM 答えの文 a, json_each(分ける(全文(a.道), '\r?\n')) l WHERE 全文(a.道) IS NOT NULL;
CREATE VIEW 名の行 AS SELECT 組順, 行順, 刈る(json_extract(全部の語('^決めた人\s*[:：]\s*(.*)$', t), '$[0]')) AS 名 FROM 行 WHERE t REGEXP '^決めた人\s*[:：]';
CREATE VIEW 番号の行 AS SELECT 組順, 行順, CAST(json_extract(全部の語('^(?:仮-)?([0-9]+)\s*[:：]', t), '$[0]') AS INTEGER) AS n,
  刈る(json_extract(全部の語('^(?:仮-)?[0-9]+\s*[:：]\s*(.*)$', t), '$[0]')) AS 値 FROM 行 WHERE t REGEXP '^(?:仮-)?[0-9]+\s*[:：]\s*.*$';
-- 組ごとの、番号ごとの答え(同じ番号の行は後ろの行)。組で聞いた仮で行がないものは、今は決めない
CREATE VIEW 組の答え AS
  SELECT 組順, n, 値, 行順 FROM 番号の行 a WHERE 値 <> '' AND 行順 = (SELECT max(行順) FROM 番号の行 b WHERE b.組順 = a.組順 AND b.n = a.n AND b.値 <> '')
  UNION ALL SELECT 組.組順, x.value, '今は決めない', 100000 + x.key FROM 組, json_each(組.g, '$."仮の番号"') x WHERE NOT EXISTS (SELECT 1 FROM 番号の行 b WHERE b.組順 = 組.組順 AND b.n = x.value AND b.値 <> '');
CREATE VIEW 最後 AS SELECT n, 値, 組順, 行順 FROM 組の答え a WHERE 組順 = (SELECT max(組順) FROM 組の答え b WHERE b.n = a.n);
CREATE VIEW 今回 AS SELECT n, 値 FROM 最後 a WHERE 値 <> '今は決めない' AND NOT EXISTS (SELECT 1 FROM 材 m WHERE m.n = a.n AND m.前あり AND m.前 IS a.値);
CREATE VIEW 見送り AS SELECT n FROM (SELECT n FROM 最後 WHERE 値 = '今は決めない' UNION SELECT n FROM 材 WHERE n NOT IN (SELECT n FROM 最後))
  WHERE n NOT IN (SELECT n FROM 材 WHERE 前あり);
CREATE VIEW 残す AS SELECT 順, n, c FROM 持ち越し WHERE n NOT IN (SELECT n FROM 今回);
CREATE VIEW 名前 AS SELECT CASE WHEN ifnull(w, '') <> '' THEN w WHEN 刈る(人) <> '' THEN 刈る(人) ELSE '名乗りなし' END AS 名
  FROM (SELECT (SELECT 名 FROM 名の行 ORDER BY 組順 DESC, 行順 DESC LIMIT 1) AS w), v;
CREATE VIEW 決めた行(n, k, d) AS
  SELECT a.n, 0, json_patch(json_object('仮の番号', a.n, '決めた値', a.値, '決めた人', (SELECT 名 FROM 名前), '決めた日', ifnull(v.日, date('now', 'localtime')), '由来', '今回の答え'),
    ifnull((SELECT json_object('前の値', m.前) FROM 材 m WHERE m.n = a.n AND m.前あり LIMIT 1), '{}')) FROM 今回 a, v
  UNION ALL SELECT n, 1, json_object('仮の番号', c -> '$."仮の番号"', '決めた値', c ->> '$."決めた値"', '決めた人', c ->> '$."決めた人"', '決めた日', c ->> '$."決めた日"', '由来', '前の回の決定') FROM 残す;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '--日 の値が YYYY-MM-DD の形でない' AS 理由, '--日 2026-01-31 の形で渡す' AS 直し方, 2 AS 終了 FROM v WHERE 日 IS NOT NULL AND NOT (日 REGEXP '^\d{4}-\d{2}-\d{2}$')
  UNION ALL SELECT 2, '引数', '引数が足りないか、多い', '一時:= 決めた人:= [日:=] 仮ごとの材料の一覧= 使える決定の一覧= 聞いた組の一覧= の形で渡す', 2 FROM v
    WHERE 一時 IS NULL OR 人 IS NULL OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
      OR (SELECT count(*) FROM 値 WHERE 名前 IN ('仮ごとの材料の一覧のパス', '使える決定の一覧のパス', '聞いた組の一覧のパス')) < 3
  UNION ALL SELECT CASE r.名 WHEN '仮ごとの材料の一覧' THEN 3 WHEN '使える決定の一覧' THEN 4 ELSE 5 END, r.道, r.理由, r.次, 1 FROM 読めない r WHERE r.ない = 0 OR r.名 = '使える決定の一覧'
  UNION ALL SELECT CASE 名 WHEN '仮ごとの材料の一覧' THEN 3 WHEN '使える決定の一覧' THEN 4 ELSE 5 END, 名, 理由, 次, 1 FROM 外れの問題
  UNION ALL SELECT 6, '答え', '聞く仮があるのに、聞いた組がない', '答えを書き直してもらい、もう一度実行する(答えの形は、質問の文の末尾の説明のとおり)', 5 WHERE NOT EXISTS (SELECT 1 FROM 組) AND EXISTS (SELECT 1 FROM 材)
  UNION ALL SELECT 7 + 組順 / 100000.0, 道, CASE WHEN 全文(道) IS NULL THEN '答えの文を読めない: ' ELSE '答えの文に、仮の番号の行も「すべて今は決めない」の行もない: ' END || 道,
      '答えを書き直してもらい、もう一度実行する(答えの形は、質問の文の末尾の説明のとおり)', 5 FROM 答えの文 a
    WHERE 全文(道) IS NULL OR (NOT EXISTS (SELECT 1 FROM 番号の行 b WHERE b.組順 = a.組順 AND b.値 <> '') AND NOT EXISTS (SELECT 1 FROM 行 l WHERE l.組順 = a.組順 AND l.t = 'すべて今は決めない'))
  UNION ALL SELECT 8 + (a.値 = '今は決めない') / 10.0 + a.組順 / 100000.0 + a.行順 / 10000000000.0, '答え', '答えの仮 ' || a.n || ' が、聞いた仮にない', '答えを書き直してもらい、もう一度実行する(答えの形は、質問の文の末尾の説明のとおり)', 5
    FROM 最後 a WHERE a.n NOT IN (SELECT n FROM 材)
  UNION ALL SELECT 9, 一時, '一時フォルダがない: ' || 一時, '一時フォルダの道を確かめて、もう一度実行する', 1 FROM v WHERE NOT フォルダか(一時)) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 一時 || '/決めた値の一覧.json', 'json', json_object('版', '1',
    '決めた値', json((SELECT json_group_array(json(d) ORDER BY n, k) FROM 決めた行)), '今は決めない', json((SELECT json_group_array(n ORDER BY n) FROM 見送り))))) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダの権限を確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '表示', json_array('' || json_object('決めた件数', (SELECT count(*) FROM 今回), '今は決めない件数', (SELECT count(*) FROM 見送り), '前の回の決定の件数', (SELECT count(*) FROM 残す)));
