-- 導入の結果の報告の文を出す。使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/make-report.sql --形 値=../references/値.schema.json --形 計画=../references/lintの計画.schema.json --形 仕分け=../references/規則の仕分け結果.schema.json --形 登録=../references/登録結果.schema.json --形 確かめ=../references/確かめ結果.schema.json 値=<JSON> 計画=<JSON> 仕分け=<JSON か -> 登録=<JSON> 確かめ=<JSON>
-- 案内: {"読めない": "スキルをもう一度最初から実行する。", "形": "外れの箇所を確かめてから、もう一度実行する。"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW f AS SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '値') AS t, (SELECT 中身 FROM ファイル WHERE 名前 = '計画') AS p, (SELECT 中身 FROM ファイル WHERE 名前 = '仕分け') AS m,
  (SELECT 中身 FROM ファイル WHERE 名前 = '登録') AS r, (SELECT 中身 FROM ファイル WHERE 名前 = '確かめ') AS v;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数が 5 つない。', '値、lint の計画、規則の仕分け結果(なければ -)、登録結果、確かめ結果の JSON を渡す。', 2 FROM f WHERE t IS NULL OR p IS NULL OR r IS NULL OR v IS NULL;
CREATE VIEW 仕分けの行 AS SELECT CAST(j.key AS INTEGER) AS i, j.value ->> '規則の番号' AS 番号, j.value ->> '答え' AS 答え, j.value ->> '根拠' AS 根拠, j.value ->> '写し先' AS 写し先 FROM f, json_each(f.m, '$."規則"') j;
CREATE VIEW 規則 AS SELECT CAST(j.key AS INTEGER) AS i, j.value ->> '番号' AS 番号, j.value ->> '確かめる場所' AS 場所, ifnull(j.value ->> '候補', 0) AS 候補 FROM f, json_each(f.t, '$."規則"') j;
CREATE VIEW 写せない(組, i, 文) AS
  SELECT 0, r.i, '- ' || r.番号 || '(' || CASE WHEN m.番号 IS NULL THEN '規則の仕分け結果がない' ELSE '答え: ' || m.答え || '。' || m.根拠 END || ')' FROM 規則 r
    LEFT JOIN 仕分けの行 m ON m.i = (SELECT min(i) FROM 仕分けの行 WHERE 番号 = r.番号) WHERE r.候補 AND ifnull(m.答え, '') <> 'はい'
  UNION ALL SELECT 1, min(i), '- ' || group_concat(番号, '、' ORDER BY i) || '(確かめる場所が「' || 場所 || '」で、コードでは確かめられない)' FROM 規則 WHERE NOT 候補 GROUP BY 場所;
CREATE VIEW 件数 AS SELECT (SELECT count(*) FROM 規則 r WHERE NOT 候補 OR ifnull((SELECT 答え FROM 仕分けの行 WHERE 番号 = r.番号 ORDER BY i LIMIT 1), '') <> 'はい') AS 写せない, (SELECT count(*) FROM 仕分けの行 WHERE 答え = 'はい') AS 写した;
CREATE VIEW 行(a, i, s) AS
  SELECT 0, 0, 'DESIGN.md の値を lint に写し、PostToolUse hook に登録しました。' || char(10) || '写した規則: ' || 写した || ' 件' FROM 件数
  UNION ALL SELECT 1, i, '- ' || 番号 || ' → ' || 写し先 FROM 仕分けの行 WHERE 答え = 'はい'
  UNION ALL SELECT 2, 0, '写せなかった規則: ' || 写せない || ' 件' FROM 件数
  UNION ALL SELECT 3 + 組, i, 文 FROM 写せない
  UNION ALL SELECT 5, 0, 'トークンの値から写した対象: ' || ifnull((SELECT group_concat(j.key, '、') FROM json_each(t, '$."トークン"') j WHERE EXISTS(SELECT 1 FROM json_each(j.value))), 'なし') FROM f
  UNION ALL SELECT 6, 0, '使う lint: ' || ifnull((SELECT group_concat((value ->> '名前') || '(' || (SELECT group_concat(k.value, '、') FROM json_each(x.value, '$."種類"') k) || ')', '、') FROM json_each(p, '$."ツール"') x), 'なし') FROM f
  UNION ALL SELECT 7, 0, '対応外の種類: ' || ifnull((SELECT group_concat((value ->> '種類') || '(' || (value ->> '理由') || ')', '、') FROM json_each(p, '$."対応外"')), 'なし') FROM f
  UNION ALL SELECT 8, 0, '入れたパッケージ: ' || ifnull((SELECT group_concat((value ->> '名前') || '@' || (value ->> '版'), '、') FROM json_each(p, '$."入れるパッケージ"')), 'なし') FROM f
  UNION ALL SELECT 9, 0, 'すでにあったパッケージ(確かめた版と違う可能性がある): ' || ifnull((SELECT group_concat((value ->> '名前') || ' ' || (value ->> '版の指定') || '(確かめた版 ' || (value ->> '確かめた版') || ')', '、') FROM json_each(p, '$."すでにあるパッケージ"')), 'なし') FROM f
  UNION ALL SELECT 10, 0, '.claude/settings.json: ' || CASE WHEN r ->> '変更' THEN '登録を追加した' ELSE '同じ登録が既にあり、変更なし' END FROM f
  UNION ALL SELECT 11, 0, 'hook の確かめ: ' || json_array_length(v, '$."確かめた"') || ' 件中 ' || (SELECT count(*) FROM json_each(v, '$."確かめた"') WHERE value ->> '合否' = '合格') || ' 件が期待の終了コード' FROM f
  UNION ALL SELECT 12, 0, '構文の誤りで検査できないファイル: ' || json_array_length(v, '$."構文の誤りのファイル"') || '(' || (SELECT group_concat((value ->> 'ファイル') || ':' || (value ->> '行'), '、') FROM json_each(v, '$."構文の誤りのファイル"')) || ')' FROM f WHERE json_array_length(v, '$."構文の誤りのファイル"') > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array((SELECT group_concat(s, char(10) ORDER BY a, i) FROM 行));
