-- link <テストケースの JSON> <突き合わせ>: つながる前の行が「なし」の行はつながりが「なし」、ほかの行は「合う」「合わない」「割れたまま」。「合わない」の行は表「テストケースの修正の提案」に同じ ID の行を持ち、
-- 「割れたまま」(前の版の値)の行は、根拠が「判定が割れたまま」で始まる同じ ID の提案の行を持つ
-- 先に: 前.sql
-- 後に: 後.sql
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
