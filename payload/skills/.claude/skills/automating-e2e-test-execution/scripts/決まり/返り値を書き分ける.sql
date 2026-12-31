-- 判定者の返り値を受け取るファイル 判定-<url か bug>-受け取り.md を返り値ごとに分け、判定者の番号を振ったファイル 判定-<url か bug>-<番号>.md に書いて、受け取りのファイルを消す(step 3-18、5-5)
-- 入力は 種類:=<url か bug> 一時:=<一時フォルダのパス>。番号は、一時フォルダにある同じ種類のファイルの最も大きい番号の次から(ないときは 1 から)
-- 終了コード: 0 はすべて書けた、1 は受け取りのファイルがないか返り値を持たないか書けない(この回に書いたファイルは残さない)、2 は呼び出しの誤り
-- 消してよい: {"フォルダ": "{一時}", "名前": "判定-{種類}-受け取り.md"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE p AS SELECT coalesce((SELECT 値 FROM 値 WHERE 名前 = '種類'), '') AS k, coalesce((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS t,
  (SELECT count(*) FROM 値 WHERE 名前 = '余り') AS 余;
CREATE TABLE a AS SELECT k, t, 余, 道(t, '判定-' || k || '-受け取り.md') AS 道, 道(t, '判定-' || k || '-') AS 頭,
  CASE WHEN k IN ('url', 'bug') AND t <> '' THEN 全文(道(t, '判定-' || k || '-受け取り.md')) END AS 文 FROM p;
CREATE TABLE 呼 AS SELECT k IN ('url', 'bug') AND t <> '' AND 余 = 0 AS ok FROM a;
-- 行「=== 返り値 ===」から次の同じ行の前までを 1 人の返り値とする。最初の行の前の文は、返り値に入れない
CREATE TABLE 行 AS SELECT x.key AS i, x.value AS v, 刈る(x.value) = '=== 返り値 ===' AS 印 FROM a, json_each(分ける(a.文, '\r?\n')) x WHERE a.文 IS NOT NULL;
CREATE TABLE 組 AS SELECT i, v, 印, sum(印) OVER (ORDER BY i) AS g FROM 行;
-- 返り値の頭の空の行と末尾の空白を除き、本文だけにする
CREATE TABLE r AS SELECT g - 1 AS i, 全部の語('^(?:\s*\n)*([\s\S]*?)\s*$', coalesce(group_concat(v, char(10) ORDER BY i) FILTER (WHERE NOT 印), '')) ->> '$[0]' AS v
  FROM 組 WHERE g > 0 GROUP BY g;
-- 一時フォルダにある同じ種類の判定者の番号
CREATE TABLE 番 AS SELECT CAST(substr(x.value, length('判定-' || k || '-') + 1) AS INTEGER) AS n FROM a, json_each(CASE WHEN a.文 IS NULL THEN '[]' ELSE 一覧(a.t, 0) END) x
  WHERE regexp('^判定-' || k || '-\d+\.md$', x.value);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '呼び出し', '判定者の返り値をファイルに書くスクリプトの呼び出しが誤っている(引数が <url か bug> と "<一時フォルダのパス>" の 2 つでない)。',
    'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/返り値を書き分ける.sql" 種類:=<url か bug> 一時:="<一時フォルダのパス>" の形で、もう一度実行する。', 2 FROM 呼 WHERE NOT ok
  -- 中身が空の返り値が 1 つでもあると、判定者の番号がずれて多数の数え方が変わるので、0 件と同じに断る
  UNION ALL SELECT '受け取り', '判定者の返り値を受け取るファイル ' || 道 || ' がないか、返り値を持たない。',
    '判定者の返り値を、リファレンス references/判定の委任の指示文.md の「返り値を受け取るファイルの形」の章の形で書いてから、もう一度実行する。', 1
    FROM a, 呼 WHERE ok AND (NOT EXISTS (SELECT 1 FROM r) OR EXISTS (SELECT 1 FROM r WHERE 刈る(v) = ''));
CREATE TABLE w AS SELECT i, 頭 || (coalesce((SELECT max(n) FROM 番), 0) + i + 1) || '.md' AS 先, v || char(10) AS 中身 FROM a, r;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', (SELECT json_group_array(json(o)) FROM (SELECT json_object('先', 先, '中身', 中身, 'ないときだけ', json('true')) AS o FROM w ORDER BY i))
  UNION ALL SELECT '消す', json_array(道) FROM a
  -- 書いたパスは、受け取りのファイルを消せたときだけ出す
  UNION ALL SELECT '消した表示', json_quote((SELECT group_concat(先, char(10) ORDER BY i) FROM w))
  UNION ALL SELECT '書けない', json_object('理由', '{先} に書けない。', '次', t || ' に書けるかを確かめてから、もう一度実行する。', '終了', 1) FROM a
  UNION ALL SELECT '消せない', json_object('理由', '{先} に書けない。', '次', t || ' に書けるかを確かめてから、もう一度実行する。', '終了', 1) FROM a;
