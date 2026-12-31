-- 目的: 既にある DESIGN.md の行が、DESIGN.md の下書きに、同じ順で一字一句残っているかを、順を保つ最長の部分列で比べ、残っていない行(消えたか変わった行)を JSON の 1 行で出す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/check-existing-lines-kept.sql 既存:="<既にある DESIGN.md のパス>" 下書き:="<DESIGN.md の下書きのパス>"
-- 書くもの: 標準出力に JSON の 1 行(existingLines は既にある行の数、missing は残っていない行の、1 から数えた line と text)
-- 終了コード: 0 はすべて残っている。1 は消えたか変わった行がある。2 は呼び出しの誤りか、ファイルを読めない
-- JSON の入力 記録(決定の記録)と 組み立て(組み立ての記録)があるときは、組み立てが決めた通りに置き換えたか消した行(置き換えた規則と消した規則の塊、決めた値の行、版更新と決定の記録の出典の行)を除いた行を、既にある行とする
-- 先に: design-document.sql
CREATE TABLE 要る入力(名前 TEXT);
-- 値 既存の形 が「前の版の形」のときは、組み立てが今の形に移すので、行を比べない(引数を空にして、何も読まない)
CREATE VIEW 前の版 AS SELECT 1 FROM 値 WHERE 名前 = '既存の形' AND 値 = '前の版の形';
CREATE VIEW 引数 AS SELECT
  iif(EXISTS(SELECT 1 FROM 前の版), '', ifnull((SELECT 値 FROM 値 WHERE 名前 = '既存'), '')) AS a,
  iif(EXISTS(SELECT 1 FROM 前の版), '', ifnull((SELECT 値 FROM 値 WHERE 名前 = '下書き'), '')) AS b;
-- OS の改行の違いと末尾の空行で違いを出さないため、改行を 1 つの形にそろえ、末尾の改行を 1 つ除く。
CREATE TABLE 全部(側 INTEGER, t TEXT);
CREATE INDEX 塊の見出し ON 文書の行(どれ, 節, 塊, 見出し);
CREATE VIEW 記録(j) AS SELECT 中身 FROM ファイル WHERE 名前 = '記録';
INSERT INTO 文書 SELECT '既存', 全文(a) FROM 引数, 記録 WHERE NOT EXISTS(SELECT 1 FROM 前の版);
CREATE VIEW 期待(t) AS SELECT ifnull(group_concat(CASE WHEN 部 = '---' THEN '---' WHEN 見出し = 2 THEN '## ' || 題 ELSE l END, char(10) ORDER BY 行.i), '') || char(10) FROM 文書の行 行 LEFT JOIN 文書の節 USING (どれ, 節), 記録 WHERE NOT ifnull(CASE
    WHEN 部 = 'front' THEN EXISTS(SELECT 1 FROM json_each(j, '$.値') v WHERE instr(刈る(l), json_extract(分ける(json_extract(v.value, '$.トークンの名前'), '\.'), '$[#-1]') || ':') = 1 AND instr(l, json_extract(v.value, '$.値')) = 0)
    WHEN 塊 = 0 AND 題 = 'Sources' THEN json_extract(全部の語('^- (S\d+): ', l), '$[0]') IN (SELECT json_extract(s.value, '$."文書の id"') FROM json_each(j, '$.出典') s WHERE json_extract(s.value, '$.状態') IN ('版更新', '決定の記録'))
    WHEN 塊 > 0 THEN (SELECT 番号 FROM 文書の行 h WHERE h.どれ = 行.どれ AND h.節 = 行.節 AND h.塊 = 行.塊 AND h.見出し = 3) IN (SELECT x.value FROM ファイル, json_each(json_array(中身 -> '$.置き換えた規則', 中身 -> '$.消した規則')) g, json_each(g.value) x WHERE 名前 = '組み立て') END, 0) HAVING EXISTS(SELECT 1 FROM 記録);
INSERT INTO 全部 SELECT 0, ifnull((SELECT t FROM 期待), replace(全文(a), char(13, 10), char(10))) FROM 引数 WHERE a <> '' UNION ALL SELECT 1, replace(全文(b), char(13, 10), char(10)) FROM 引数 WHERE b <> '';
UPDATE 全部 SET t = substr(t, 1, length(t) - 1) WHERE substr(t, -1) = char(10);
CREATE TABLE 行(側 INTEGER, i INTEGER, l TEXT, PRIMARY KEY (側, i));
INSERT INTO 行 SELECT 側, j.key, j.value FROM 全部, json_each(分ける(t, '\n')) j WHERE t IS NOT NULL;
-- 行の字は、番号に置き換えて比べる。
CREATE TABLE 字(n INTEGER PRIMARY KEY, l TEXT UNIQUE);
INSERT OR IGNORE INTO 字(l) SELECT l FROM 行;
CREATE TABLE 前(i INTEGER PRIMARY KEY, n INTEGER);
INSERT INTO 前 SELECT 行.i, 字.n FROM 行 JOIN 字 USING (l) WHERE 側 = 0;
CREATE TABLE 後(k INTEGER PRIMARY KEY, n INTEGER);
INSERT INTO 後 SELECT 行.i, 字.n FROM 行 JOIN 字 USING (l) WHERE 側 = 1;
-- 部分列の長さは、後ろから数えると、下書きの 1 行ごとに 0 か 1 だけ増える。増えるかどうかを 1 ビットで持ち、60 行を 1 つの整数にまとめて計算する(増える所が 0)。
CREATE TABLE 決まった数 AS SELECT count(*) AS 前の数, (SELECT count(*) FROM 後) AS 後の数, ((SELECT count(*) FROM 後) + 59) / 60 AS 組の数, (1 << 60) - 1 AS 全ビット FROM 前;
CREATE TABLE 同じ所(n INTEGER, w INTEGER, m INTEGER, PRIMARY KEY (n, w)) WITHOUT ROWID;
INSERT INTO 同じ所 SELECT n, p / 60, sum(1 << (p % 60)) FROM (SELECT n, 後の数 - 1 - k AS p FROM 後, 決まった数) GROUP BY 1, 2;
-- 組の値は 19 桁の数にそろえ、つないだ 1 つの字で次の行へ渡す。
CREATE TABLE 増える所(i INTEGER PRIMARY KEY, r TEXT);
-- v は同じ組の前の値、m は同じ行の所。
INSERT INTO 増える所 WITH RECURSIVE d(i, w, 上がり, 元, r, v, m) AS (
  SELECT 前の数, 組の数, 0, '', replace(printf('%.*c', 組の数, 'x'), 'x', printf('%019d', 全ビット)), 0, 0 FROM 決まった数
  UNION ALL
  SELECT i, w + 1, (v + (v & m) + 上がり) >> 60, 元, r || printf('%019d', ((v + (v & m) + 上がり) & 全ビット) | (v & ~m)),
    CAST(substr(元, (w + 1) * 19 + 1, 19) AS INTEGER), ifnull((SELECT 同じ所.m FROM 前 JOIN 同じ所 USING (n) WHERE 前.i = d.i AND 同じ所.w = d.w + 1), 0)
  FROM d, 決まった数 WHERE w < 組の数
  UNION ALL
  SELECT i - 1, 0, 0, r, '', CAST(substr(r, 1, 19) AS INTEGER), ifnull((SELECT 同じ所.m FROM 前 JOIN 同じ所 USING (n) WHERE 前.i = d.i - 1 AND 同じ所.w = 0), 0)
  FROM d, 決まった数 WHERE w = 組の数 AND i > 0
) SELECT i, r FROM d, 決まった数 WHERE w = 組の数;
-- 前からたどる。同じ行なら両方を進め、下書きの行を飛ばしても部分列が短くならないときは下書きの行を飛ばし、ほかは残っていない行とする。
CREATE TABLE 抜け(i INTEGER);
INSERT INTO 抜け WITH RECURSIVE t(i, j, 進み) AS (
  SELECT 0, 0, 0
  UNION ALL
  SELECT t.i + (t.進み IN (1, 3)), t.j + (t.進み IN (1, 2)),
    (SELECT CASE WHEN a.n = b.n THEN 1 WHEN b.n IS NOT NULL AND (CAST(substr(u.r, (後の数 - 1 - b.k) / 60 * 19 + 1, 19) AS INTEGER) >> ((後の数 - 1 - b.k) % 60)) & 1 THEN 2 ELSE 3 END
     FROM 前 a JOIN 増える所 u ON u.i = a.i JOIN 決まった数 LEFT JOIN 後 b ON b.k = t.j + (t.進み IN (1, 2)) WHERE a.i = t.i + (t.進み IN (1, 3)))
  FROM t WHERE t.進み IS NOT NULL
) SELECT i FROM t WHERE 進み = 3;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: ' || t, '既にある DESIGN.md と DESIGN.md の下書きのパスがあり、読めるかを確かめてから、もう一度実行する。', 2 FROM (
    SELECT '既にある DESIGN.md のパスと DESIGN.md の下書きのパスの 2 つが要る' AS t FROM 引数 WHERE a = '' OR b = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
    UNION ALL SELECT 'ファイルを読めない: ' || CASE WHEN 全文(a) IS NULL THEN a ELSE b END FROM 引数 WHERE a <> '' AND b <> '' AND (全文(a) IS NULL OR 全文(b) IS NULL))
  WHERE NOT EXISTS(SELECT 1 FROM 前の版);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(json_object('existingLines', (SELECT count(*) FROM 前),
      'missing', json((SELECT json_group_array(json_object('line', 抜け.i + 1, 'text', 行.l) ORDER BY 抜け.i) FROM 抜け JOIN 行 ON 行.側 = 0 AND 行.i = 抜け.i))) || '')
  UNION ALL SELECT '期待', json_quote(t) FROM 期待 WHERE t IS NOT NULL AND NOT EXISTS(SELECT 1 FROM 前の版)
  UNION ALL SELECT '終了', CASE WHEN EXISTS(SELECT 1 FROM 抜け) THEN 1 ELSE 0 END;
