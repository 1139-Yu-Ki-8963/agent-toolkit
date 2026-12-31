-- step 4-2 の 食い違い.json の組の 2 つの文が、違う番号で、振り分けの表で規則になった文にあり、組が重ならず、理由が 1 行かを確かめ、答えが「決まらない」の組があれば 5。
-- 形は呼び出しの --形 で確かめる(食い違い は終了コード 1、振り分け-<番号> は 2)。振り分け-<番号> は、一時フォルダにある件数だけ渡す。
-- 使い方: node ../共通/scripts/shared/確かめる.mjs 決まり/check-conflicts.sql --BOMを残す --任意 食い違い --終了 食い違い=1,1 --形 食い違い=<食い違い.schema.json> --終了 振り分け-1=2,2 --形 振り分け-1=<文の振り分け.schema.json> 一時:=<フォルダ> 振り分け-1=<パス> 食い違い=<パス>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 一時 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS dir;
-- 文の番号の一覧(ルールの文書の番号ごと)
CREATE VIEW 文 AS SELECT CAST(substr(f.名前, 6) AS INTEGER) AS doc, json_extract(j.value, '$.番号') AS n, json_extract(j.value, '$.案') AS 案, json_extract(j.value, '$.text') AS text
  FROM ファイル f, json_each(f.中身, '$.文') j WHERE f.名前 GLOB '振り分け-*';
CREATE VIEW 渡し忘れ AS SELECT j.value AS 名前 FROM 一時, json_each(一覧(dir, 0)) j
  WHERE regexp('^振り分け-[0-9]+\.json$', j.value) AND NOT EXISTS(SELECT 1 FROM ファイル WHERE 名前 = substr(j.value, 1, length(j.value) - 5));
CREATE VIEW 組 AS SELECT j.key AS i, json_extract(j.value, '$.文[0]') AS a, json_extract(j.value, '$.文[1]') AS b,
  json_extract(j.value, '$.理由') AS 理由, json_extract(j.value, '$.答え') AS 答え
  FROM ファイル f, json_each(f.中身, '$.組') j WHERE f.名前 = '食い違い';
CREATE VIEW 指す番号 AS SELECT i, pos, v, CAST(substr(v, 1, instr(v, ':') - 1) AS INTEGER) AS doc, CAST(substr(v, instr(v, ':') + 1) AS INTEGER) AS n
  FROM (SELECT i, 0 AS pos, a AS v FROM 組 UNION ALL SELECT i, 1, b FROM 組);
CREATE VIEW つながりの外れ AS SELECT i, pos, '/組/' || i || '/文: 値 ' || v || ' の指す番号 ' || n || ' が 振り分け-' || doc || '.json に'
  || CASE WHEN EXISTS(SELECT 1 FROM ファイル WHERE 名前 = '振り分け-' || doc) THEN 'ない' ELSE 'ない(ファイルがない)' END
  || '。直し方: 値を 振り分け-' || doc || '.json の文の「番号」に直す' AS t
  FROM 指す番号 x WHERE NOT EXISTS(SELECT 1 FROM 文 m WHERE m.doc = x.doc AND m.n = x.n);
CREATE VIEW 規則の文 AS SELECT doc || ':' || n AS k FROM 文 WHERE 案 GLOB '規則: *';
CREATE VIEW 中身の外れ(i, 順, t) AS
  SELECT i, 0, '組 ' || (i + 1) || ' の「文」が、違う 2 つの番号でない' FROM 組 WHERE a = b
  UNION ALL SELECT i, 1, '組 ' || (i + 1) || ' の文 ' || a || ' が、表で規則になった文にない' FROM 組 WHERE a <> b AND a NOT IN (SELECT k FROM 規則の文)
  UNION ALL SELECT i, 2, '組 ' || (i + 1) || ' の文 ' || b || ' が、表で規則になった文にない' FROM 組 WHERE a <> b AND b NOT IN (SELECT k FROM 規則の文)
  UNION ALL SELECT i, 3, '組 ' || (i + 1) || ' が、前の組と同じ' FROM 組 x WHERE a <> b
    AND EXISTS(SELECT 1 FROM 組 y WHERE y.i < x.i AND y.a <> y.b AND min(y.a, y.b) = min(x.a, x.b) AND max(y.a, y.b) = max(x.a, x.b))
  UNION ALL SELECT i, 4, '組 ' || (i + 1) || CASE WHEN 刈る(理由) = '' OR instr(刈る(理由), char(10)) > 0 THEN ' の「理由」が、空か改行を持つ' ELSE ' の「理由」が、決定の記録の区切りの文字の並びを持つ' END
    FROM 組 WHERE a <> b AND (刈る(理由) = '' OR instr(刈る(理由), char(10)) > 0 OR instr(理由, '」(入れなかった理由') > 0);
CREATE VIEW 外れの文 AS SELECT CASE WHEN EXISTS(SELECT 1 FROM つながりの外れ)
  THEN (SELECT group_concat(t, '。' ORDER BY i, pos) FROM つながりの外れ)
  ELSE (SELECT group_concat(t, '。' ORDER BY i, 順) FROM 中身の外れ) END AS s;
CREATE VIEW 決まらない AS SELECT i, '「' || (SELECT text FROM 文 WHERE doc || ':' || n = a LIMIT 1) || '」と「' || (SELECT text FROM 文 WHERE doc || ':' || n = b LIMIT 1) || '」: ' || 理由 AS t
  FROM 組 WHERE 答え = '決まらない';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '一時フォルダ(一時:=)が渡されていない。', 'SKILL.md の step 4-2 の形で、もう一度実行する。', 2 FROM 一時 WHERE dir = ''
  UNION ALL SELECT 名前, '一時フォルダの ' || 名前 || ' が渡されていない。', 'SKILL.md の step 4-2 の形で、すべての 振り分け-<番号>.json を渡して、もう一度実行する。', 2 FROM 渡し忘れ
  UNION ALL SELECT dir || '/食い違い.json', dir || '/食い違い.json がない。', '食い違い.json を書いてから、もう一度実行する。', 2 FROM 一時
    WHERE dir <> '' AND NOT EXISTS(SELECT 1 FROM ファイル WHERE 名前 = '食い違い')
  UNION ALL SELECT '食い違い', '食い違う組が、決めた形と合わない(' || s || ')。', '食い違い.json を直して、もう一度実行する。', 1 FROM 外れの文 WHERE s IS NOT NULL AND NOT EXISTS(SELECT 1 FROM 渡し忘れ)
  UNION ALL SELECT '食い違い', '食い違うかが「決まらない」の組が ' || (SELECT count(*) FROM 決まらない) || ' 件ある(' || (SELECT group_concat(t, '。' ORDER BY i) FROM 決まらない) || ')。',
    'ルールの文書の、挙がった組の文を、同じ対象の決まりかが分かる文に直してから、もう一度依頼する。', 5 FROM 外れの文 WHERE s IS NULL AND EXISTS(SELECT 1 FROM 決まらない) AND NOT EXISTS(SELECT 1 FROM 渡し忘れ);
