-- テストケースの行ごとの、始まりの種類と URL、総合の手順の途中で開いてよい URL、「だれ:」の呼び名、「データ:」の文、期待結果の項(番号と文)を出す(step 2-10 と 3-14 の材料)
-- 入力: 行の元(中身 = { 工程, 頭(公開パスの頭), 準備情報, 行: [{ 前提条件, 手順, 準備, 手順ら(手順の文の配列), 期待結果(NUL と片方だけのサロゲートは、呼ぶ側が別の字に替える) }] })。e2e-facts.mjs の caseFacts が judgeSync で流す
-- 決め方は、決まり/始まりのURL.sql と、test-cases.mjs の screenUrlMap、middleUrlsOf と、e2e-code-scan.mjs の whoNames、dataSentences と同じ
-- 終了コード: なし(合否は、読む側の決まりが決める)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT 中身 AS j, 中身 ->> '$."工程"' AS s, CASE WHEN json_type(中身, '$."頭"') = 'text' THEN 中身 ->> '$."頭"' ELSE '' END AS h FROM ファイル WHERE 名前 = '行の元';
CREATE TABLE 行 AS SELECT x.key AS k, x.value ->> '$."前提条件"' AS 前, ifnull(x.value ->> '$."手順"', '') AS 手, ifnull(x.value ->> '$."準備"', '') AS 準, x.value -> '$."手順ら"' AS 手ら,
  刈る(ifnull(全部の語('画面: ([^。]+)。', x.value ->> '$."前提条件"') ->> 0, '')) AS 面,
  -- 外した項目の文(行の頭か、空白か「。」のすぐあとの「外した項目: 」)から後ろは、期待結果に数えない
  分ける(replace(x.value ->> '$."期待結果"', '<br>', ' '), '(?:^|\s|(?<=。))外した項目: ') ->> 0 AS 期 FROM a, json_each(j, '$."行"') x;
-- 期待結果の項(番号と文)。同じ形の 2 つの正規表現で番号と文を取り、順番で結ぶ
CREATE TABLE 項 AS SELECT 行.k, n.key AS i, n.value AS n, 刈る(t.value) AS 文 FROM 行, json_each(全部の語('(?:^|\s)(\d+)\. [\s\S]*?(?=\s\d+\. |$)', 期)) n
  JOIN json_each(全部の語('(?:^|\s)\d+\. ([\s\S]*?)(?=\s\d+\. |$)', 期)) t ON t.key = n.key;
-- 行ごとの URL の候補。画面の括弧の 1 つ目か、手順の「」の字と準備の「URL: 」の値
CREATE TABLE 候 AS SELECT k, 0 AS 段, 0 AS n, 刈る(分ける(ifnull(全部の語('[(（]([^)）]*)[)）]$', 面) ->> 0, ''), '、') ->> 0) AS u, 1 AS 内 FROM 行 WHERE NOT (面 = '' OR 面 GLOB 'なし*')
  UNION ALL SELECT k, 1, x.key, 刈る(x.value), 0 FROM 行, json_each(全部の語('「([^」]*)」', 手)) x WHERE regexp('^なし[(（]外部:', 面)
  UNION ALL SELECT k, 2, x.key, x.value, 0 FROM 行, json_each(全部の語('URL: ([^。\s]+)。', 準)) x WHERE regexp('^なし[(（]外部:', 面);
DELETE FROM 候 WHERE NOT regexp('^(https?://|/)', u);
CREATE TABLE 種 AS SELECT k, CASE WHEN 面 = '' OR (面 GLOB 'なし*' AND NOT regexp('^なし[(（]外部:', 面)) THEN 'api' WHEN EXISTS (SELECT 1 FROM 候 WHERE 候.k = 行.k) THEN iif(面 GLOB 'なし*', 'external', 'url') ELSE 'undecided' END AS 種 FROM 行;
CREATE TABLE 画面 AS SELECT 名, url FROM (SELECT CASE WHEN json_type(x.value, '$.name') = 'text' THEN 刈る(x.value ->> '$.name') ELSE '' END AS 名, CASE WHEN json_type(x.value, '$.url') = 'text' THEN 刈る(x.value ->> '$.url') ELSE '' END AS url, min(x.key)
  FROM a, json_each(CASE WHEN json_type(j, '$."準備情報".categories."画面".caseScreens') = 'array' THEN j -> '$."準備情報".categories."画面".caseScreens' ELSE '[]' END) x
  WHERE x.type = 'object' AND 名 <> '' AND regexp('^(https?://|/)', url) GROUP BY 名);
CREATE TABLE 途 AS SELECT 行.k, t.key AS i, min(m.key) AS n, 画面.url AS u, 画面.名 FROM a, 行, json_each(行.手ら) t, json_each(全部の語('「([^」]*)」', CASE WHEN t.type IN ('null') THEN '' ELSE 字(t.value) END)) m JOIN 画面 ON 画面.名 = 刈る(m.value)
  WHERE a.s = '総合' GROUP BY 行.k, t.key, 画面.名;
-- 公開パスの頭は、頭の形が正しく、URL が / で始まり(// は除く)、まだ頭で始まっていないときに付ける
CREATE VIEW 付け(u, v) AS SELECT u, CASE WHEN regexp('^/[^\s?#]*[^/\s?#]$', h) AND substr(u, 1, 1) = '/' AND substr(u, 1, 2) <> '//' AND u <> h AND substr(u, 1, length(h) + 1) NOT IN (h || '/', h || '?', h || '#') THEN h || u ELSE u END FROM (SELECT u FROM 候 UNION SELECT u FROM 途), a;
-- 「だれ:」の語は「、」で、「データ:」のあとの字は「。」で分ける。括弧と鉤括弧の中では分けない
CREATE TABLE 語 AS WITH RECURSIVE w(k, 類, 区, n, 残, 深, 今, 出) AS (
    SELECT k, '誰', '、', 0, ifnull(全部の語('だれ: ([^。]+)。', 前) ->> 0, ''), 0, '', NULL FROM 行
    UNION ALL SELECT k, '文', '。', 0, ifnull(全部の語('データ: (.+)$', 前) ->> 0, ''), 0, '', NULL FROM 行
    UNION ALL SELECT k, 類, 区, n + 1, substr(残, 2), 深 + CASE WHEN instr('(（「', substr(残, 1, 1)) THEN 1 WHEN instr(')）」', substr(残, 1, 1)) AND 深 > 0 THEN -1 ELSE 0 END,
      iif(substr(残, 1, 1) = 区 AND 深 = 0, '', 今 || substr(残, 1, 1)), iif(substr(残, 1, 1) = 区 AND 深 = 0, 今, NULL) FROM w WHERE 残 <> '')
  SELECT k, 類, n, 0 AS 末, 刈る(出) AS 語 FROM w WHERE 出 IS NOT NULL UNION ALL SELECT k, 類, n, 1, 刈る(今) FROM w WHERE 残 = '';
DELETE FROM 語 WHERE 語 IN ('', iif(類 = '文', 'なし', 'ログインしていない'));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(json_object('種', 種,
    '始', json((SELECT json_group_array(v ORDER BY 順) FROM (SELECT (SELECT v FROM 付け WHERE 付け.u = c.u LIMIT 1) AS v, min(段 * 1000000 + n) AS 順 FROM 候 c WHERE c.k = 行.k AND 種 IN ('url', 'external') GROUP BY c.u))),
    '途', json((SELECT json_group_array(json_object('no', i + 1, 'url', (SELECT v FROM 付け WHERE 付け.u = 途.u LIMIT 1), 'name', 名) ORDER BY i, n) FROM 途 WHERE 途.k = 行.k)),
    '誰', json((SELECT json_group_array(語 ORDER BY n, 末) FROM 語 WHERE 語.k = 行.k AND 類 = '誰')),
    '文', json((SELECT json_group_array(語 ORDER BY n, 末) FROM 語 WHERE 語.k = 行.k AND 類 = '文')),
    '項', json((SELECT json_group_array(json_object('n', n, '文', 文) ORDER BY i) FROM 項 WHERE 項.k = 行.k))) ORDER BY 行.k) FROM 行 JOIN 種 USING (k));
