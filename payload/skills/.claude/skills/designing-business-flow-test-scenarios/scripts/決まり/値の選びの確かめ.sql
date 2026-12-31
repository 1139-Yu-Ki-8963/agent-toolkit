-- 実行者が 値の選び.json に書いた 1 つの {名前} の答えが、候補の全件への答えと、業務のページの行の根拠を持つかを決める。read-definition.mjs が、選ぶ {名前} ごとに呼ぶ
-- 入力: 選び=1 つの {名前} の答え、答える候補=終了コード 3 で出した候補の配列、合う候補=ほかの値の選びとファイルが合う候補の配列(すべて中身)。値: 名=<{名前}>、作業=作業フォルダ、ページ=業務のページの道、ページの表示=文に書く道
-- 問題 は、外れごとに 1 行(終了 6)。出す物: 採る=「はい」が通った答えの位置の配列、無い=ファイルが無い値の配列
CREATE TABLE 要る入力 AS SELECT column1 AS 名前 FROM (VALUES ('選び'), ('答える候補'), ('合う候補'), ('名'), ('作業'), ('ページ'), ('ページの表示'));
CREATE TABLE 引 AS SELECT 名, 作業, 頁, 表, (SELECT 中身 FROM ファイル WHERE 名前 = '選び') AS j,
    ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM ファイル, json_each(中身) WHERE 名前 = '答える候補'), '') AS 全, ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM ファイル, json_each(中身) WHERE 名前 = '合う候補'), '') AS 合
  FROM (SELECT max(値) FILTER (WHERE 名前 = '名') AS 名, max(値) FILTER (WHERE 名前 = '作業') AS 作業, max(値) FILTER (WHERE 名前 = 'ページ') AS 頁, max(値) FILTER (WHERE 名前 = 'ページの表示') AS 表 FROM 値);
CREATE TABLE 候補 AS SELECT 名前 = '合う候補' AS 合う, key AS k, value AS v FROM ファイル, json_each(中身) WHERE 名前 IN ('答える候補', '合う候補');
CREATE TABLE 頁の行 AS SELECT e.key + 1 AS n, e.value AS l FROM 引, json_each(分ける(全文(頁), '\r?\n')) e;
-- 種 1 は 選び、種 2 は ファイルが無い の答え
CREATE TABLE 答 AS SELECT 種, i, c, '値の選びの ' || 名 || CASE 種 WHEN 1 THEN ' の「' ELSE ' のファイルが無い値「' END || 表示(c -> '$.中身') || '」' AS 所, CASE WHEN ifnull(json_type(c, '$.中身'), 'null') = 'null' THEN '' ELSE NFC(表示(c -> '$.中身')) END AS 値,
    表示(c -> '$.使う') AS 使う, json_type(c, '$.理由') IS 'text' AND NOT 空か(c ->> '$.理由') AS 理由あり, CASE WHEN json_type(c, '$.根拠') IS 'array' THEN c -> '$.根拠' END AS 根
  FROM 引, (SELECT 1 AS 種, e.key AS i, CASE e.type WHEN 'object' THEN e.value ELSE '{}' END AS c FROM 引, json_each(CASE WHEN json_type(j, '$.選び') = 'array' THEN j -> '$.選び' ELSE '[]' END) e
    UNION ALL SELECT 2, e.key, CASE e.type WHEN 'object' THEN e.value ELSE '{}' END FROM 引, json_each(CASE WHEN json_type(j, '$.ファイルが無い') = 'array' THEN j -> '$.ファイルが無い' ELSE '[]' END) e);
-- 根拠の 1 行。文 は、業務のページの行を指すときの、その行の文
CREATE TABLE 根拠 AS SELECT 種, i, k, 行, l AS 文, ifnull(json_type(b, '$.行') IN ('integer', 'real') AND 整数か(行), 0) AS 整数,
    空か(l) OR regexp('^\s*#', l) AS 見出し FROM (SELECT 答.種, 答.i, e.key AS k, CASE e.type WHEN 'object' THEN e.value ELSE '{}' END AS b, 数(CASE e.type WHEN 'object' THEN e.value ->> '$.行' END) AS 行 FROM 答, json_each(ifnull(根, '[]')) e), 引
  LEFT JOIN 頁の行 ON つなぐ(作業, 表示(b -> '$.ファイル')) = 解く(頁) AND n = 行;
-- リンクと URL と箇条書きの記号を除くと文字が残らない行を、リンクだけの行とする
CREATE TABLE 除く形 AS SELECT key AS 順, value AS 形 FROM json_each(json_array('\[[^\]]*\]\((?:[^()]|\([^()]*\))*\)', '\[\[[^\]]*\]\]', '<?https?:\/\/[^\s>]+>?', '^\s*(?:[-*+]|\d+[.)])\s+'));
CREATE TABLE 残り AS WITH r(文, 順, x) AS (SELECT DISTINCT 文, 0, 文 FROM 根拠 WHERE 文 IS NOT NULL
  UNION ALL SELECT 文, r.順 + 1, (SELECT group_concat(p.value, '' ORDER BY p.key) FROM json_each(分ける(r.x, 形)) p) FROM r JOIN 除く形 f ON f.順 = r.順) SELECT 文, NOT regexp('[\p{L}\p{N}]', x) AS リンクだけ FROM r WHERE 順 = 4;
CREATE TABLE 根拠の外れ AS SELECT 種, i, k, CASE WHEN 文 IS NULL OR NOT 整数 THEN ' の根拠が、業務のページ ' || 表 || ' の行でない' WHEN 見出し THEN ' の根拠の ' || CAST(行 AS INTEGER) || ' 行が、空の行か見出しである'
    WHEN (SELECT リンクだけ FROM 残り WHERE 残り.文 = 根拠.文) THEN ' の根拠の ' || CAST(行 AS INTEGER) || ' 行が、リンクだけの行である(業務の人かシステムがすることを書いた行を根拠にする)' END AS 文, 根拠.文 AS 行の文 FROM 根拠, 引;
-- 答えの扱い: 候補に無い、2 つ目、使う の外れ、いいえ、合わない、はい(根拠を見る)
CREATE TABLE 扱い AS SELECT 種, i, CASE WHEN 値 NOT IN (SELECT v FROM 候補 WHERE NOT 合う) THEN '候補に無い' WHEN EXISTS (SELECT 1 FROM 答 a WHERE a.種 = 1 AND a.値 = 答.値 AND a.i < 答.i) THEN '2 つ目'
    WHEN 使う = 'いいえ' THEN 'いいえ' WHEN 使う <> 'はい' THEN '使うの外れ' WHEN 値 NOT IN (SELECT v FROM 候補 WHERE 合う) THEN '合わない' ELSE '見る' END AS 扱い FROM 答 WHERE 種 = 1
  UNION ALL SELECT 種, i, CASE WHEN json_type(c, '$.中身') IS NOT 'text' OR 値 = '' OR 値 IN (SELECT v FROM 候補 WHERE 合う) THEN '空か候補' ELSE '見る' END FROM 答 WHERE 種 = 2;
CREATE VIEW 通った AS SELECT 答.* FROM 答 JOIN 扱い USING (種, i) WHERE 扱い = '見る' AND EXISTS (SELECT 1 FROM 根拠の外れ g WHERE g.種 = 答.種 AND g.i = 答.i AND g.文 IS NULL);
CREATE VIEW 外れ(段, i, 順, k, 文) AS
  SELECT 種 * 2 - 1, i, 1, 0, 所 || CASE 扱い WHEN '候補に無い' THEN ' が、候補(' || 全 || ')に無い' WHEN '2 つ目' THEN ' の答えが 2 つある' WHEN '使うの外れ' THEN ' の欄 使う が、「はい」「いいえ」のどちらでもない' WHEN '空か候補' THEN ' が、空か、候補(' || 合 || ')にある' END FROM 答 JOIN 扱い USING (種, i), 引
  UNION ALL SELECT 1, i, 2, 0, 所 || ' に理由が無い' FROM 答 JOIN 扱い USING (種, i) WHERE 種 = 1 AND 扱い IN ('いいえ', '合わない', '見る') AND NOT 理由あり
  UNION ALL SELECT 1, i, 3, 0, 所 || ' は、ほかの値の選びと合うファイルが無いので「はい」にできない(合う候補: ' || coalesce(nullif(合, ''), 'なし') || ')' FROM 答 JOIN 扱い USING (種, i), 引 WHERE 扱い = '合わない'
  -- 「いいえ」は、行が無いことが理由にもなるので、根拠は空でよい。書いた根拠は、業務のページの行かを確かめる
  UNION ALL SELECT 1, i, 3, 0, 所 || ' の欄 根拠 が並びでない(行が無いときは空の並びを書く)' FROM 答 JOIN 扱い USING (種, i) WHERE 扱い = 'いいえ' AND 根 IS NULL
  UNION ALL SELECT 1, 答.i, 3, k, 所 || ' の根拠が、業務のページ ' || 表 || ' の行でない' FROM 答 JOIN 扱い USING (種, i) JOIN 根拠 USING (種, i), 引 WHERE 扱い = 'いいえ' AND 文 IS NULL
  UNION ALL SELECT 種 * 2 - 1, i, 3, 0, 所 || ' に根拠の行が無い' FROM 答 JOIN 扱い USING (種, i) WHERE 扱い = '見る' AND ifnull(json_array_length(根), 0) = 0
  UNION ALL SELECT 種 * 2 - 1, i, 3, k, 所 || g.文 FROM 答 JOIN 扱い USING (種, i) JOIN 根拠の外れ g USING (種, i) WHERE 扱い = '見る'
  UNION ALL SELECT 2, k, 0, 0, '値の選びの ' || 名 || ' の候補「' || v || '」に答えが無い(選び に、使う、理由、根拠を書く)' FROM 候補, 引 WHERE NOT 合う AND v NOT IN (SELECT 値 FROM 答 WHERE 種 = 1)
  UNION ALL SELECT 3, i, 4, 0, 所 || ' が、根拠の行に書かれていない' FROM 通った WHERE 種 = 2 AND NOT EXISTS (SELECT 1 FROM 根拠の外れ g WHERE g.種 = 2 AND g.i = 通った.i AND g.文 IS NULL AND instr(NFC(行の文), 値));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '値の選び.json', 文, NULL, 6 FROM 外れ WHERE 文 IS NOT NULL ORDER BY 段, i, 順, k;
CREATE VIEW 出す物(名前, 中身) AS SELECT '採る', (SELECT json_group_array(i ORDER BY i) FROM 通った WHERE 種 = 1)
  UNION ALL SELECT '無い', (SELECT json_group_array(値 ORDER BY i) FROM 通った WHERE 種 = 2 AND EXISTS (SELECT 1 FROM 根拠の外れ g WHERE g.種 = 2 AND g.i = 通った.i AND g.文 IS NULL AND instr(NFC(行の文), 値)));
