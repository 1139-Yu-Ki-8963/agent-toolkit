-- 束の範囲の見出しの本文から、箇条書きの行、表のデータ行、後に続く業務へ渡すものを書いた文の行を 1 つ残らず拾い、行の表の下書き(束-<部分の番号>-行の下書き.json)を書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/extract-rows.sql --事実 places-to-headings.mjs 一時:=<一時フォルダのパス> 部分:=<部分の番号> [作業:=<作業フォルダ>]
-- 束の一覧と資料は、決まり/行の表の材料.sql が読む。資料の行は、パスワードの字を伏せてから DB に入れる
-- 先に: 行の表の材料.sql
-- 終了: 0 は書けた。1 は束か業務の資料を読めないか、拾う行もコードフェンスもない。2 は引数の誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT a.値 AS dir, CAST(b.値 AS INTEGER) AS n FROM 値 a, 値 b WHERE a.名前 = '一時' AND b.名前 = '部分' AND a.値 <> '' AND b.値 REGEXP '^\s*([+-]?\d+)?\s*$' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE TABLE 束の元 AS SELECT ifnull((SELECT 中身 FROM ファイル WHERE 名前 = '束'), '{}') AS j;
CREATE TABLE 束 AS SELECT e.value AS b FROM 束の元, 引数, json_each(CASE WHEN json_type(j, '$."中身"') = 'array' THEN j -> '$."中身"' ELSE '[]' END) e
  WHERE json_type(e.value, '$."部分の番号"') IN ('integer', 'real') AND e.value ->> '$."部分の番号"' = 引数.n ORDER BY e.key LIMIT 1;
CREATE TABLE 見出し AS SELECT h.key AS 順, h.value ->> '$."ファイル"' AS f, h.value ->> '$."行の範囲"' AS 範囲, CAST(h.value ->> '$."行の範囲"' AS INTEGER) AS a, 0 AS z
  FROM 束, json_each(b, '$."見出し"') h WHERE NOT EXISTS (SELECT 1 FROM 束の壊れ);
UPDATE 見出し SET z = CASE WHEN instr(範囲, '-') > 0 AND CAST(substr(範囲, instr(範囲, '-') + 1) AS INTEGER) <> 0 THEN CAST(substr(範囲, instr(範囲, '-') + 1) AS INTEGER) ELSE a END;
CREATE TABLE 資料 AS SELECT d.key AS f, d.value ->> '$."誤り"' AS 誤り, coalesce(json_array_length(d.value, '$."行"'), 0) AS 行数 FROM ファイル, json_each(中身) d WHERE 名前 = '資料';
CREATE TABLE 行 AS SELECT d.key AS f, l.key AS i, l.value AS raw, json_extract(分ける(l.value, '^(?:\s*>)+\s?'), '$[#-1]') AS s
  FROM ファイル, json_each(中身) d, json_each(d.value, '$."行"') l WHERE 名前 = '資料';
CREATE UNIQUE INDEX 行の索引 ON 行(f, i);
CREATE TABLE 語 AS SELECT value AS w FROM json_each(読み解く(全文((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/assets/行の表の決まり.json')), '$."後に続く業務へ渡すものを書いた文の語"');
-- 行ごとの種類: fence はコードの囲みの行の記号、sep は表の区切りの行、拾う は箇条書きか渡すものを書いた文
CREATE TABLE 種 AS SELECT f, i, instr(s, '|') > 0 AS 縦,
  CASE WHEN s REGEXP '^\s*(`{3,}|~{3,})' THEN substr(json_extract(分ける(s, '^\s*'), '$[#-1]'), 1, 1) END AS 囲み,
  s REGEXP '^(?=[^-]*-)(?=[^|]*\|)[\s|:-]+$' AS 区切り,
  NOT (s REGEXP '^#{1,6}\s') AND (s REGEXP '^\s*(?:(?:[-*+]|[0-9０-９]+[.)．）])\s+\S|[・•①-⑳]\s*\S)' OR EXISTS (SELECT 1 FROM 語 WHERE instr(s, w) > 0)) AS 本文,
  ifnull((SELECT instr(p.raw, '|') > 0 FROM 行 p WHERE p.f = 行.f AND p.i = 行.i - 1), 0) AS 前に縦
  FROM 行;
CREATE UNIQUE INDEX 種の索引 ON 種(f, i);
CREATE TABLE 拾い AS WITH RECURSIVE r(f, i, fence, t, 拾う) AS (
  SELECT f, -1, '', 0, 0 FROM 資料
  UNION ALL SELECT r.f, k.i,
    CASE WHEN k.囲み IS NULL THEN r.fence WHEN r.fence = k.囲み THEN '' WHEN r.fence = '' THEN k.囲み ELSE r.fence END,
    CASE WHEN k.囲み IS NOT NULL THEN 0 WHEN r.fence <> '' THEN r.t WHEN r.t AND k.縦 THEN 1 WHEN k.区切り AND k.前に縦 THEN 1 ELSE 0 END,
    CASE WHEN k.囲み IS NOT NULL OR r.fence <> '' THEN 0 WHEN r.t AND k.縦 THEN 1 WHEN k.区切り AND k.前に縦 THEN 0 ELSE k.本文 END
  FROM r JOIN 種 k ON k.f = r.f AND k.i = r.i + 1)
  SELECT f, i FROM r WHERE 拾う;
CREATE UNIQUE INDEX 拾いの索引 ON 拾い(f, i);
CREATE TABLE 下書き行 AS SELECT row_number() OVER (ORDER BY min(h.順), p.i) AS 番号, p.f, p.i + 1 AS 行番号, json_extract(分ける(l.raw, '\s+$'), '$[0]') AS 原文
  FROM 見出し h JOIN 拾い p ON p.f = h.f AND p.i >= h.a - 1 AND p.i < h.z JOIN 行 l ON l.f = p.f AND l.i = p.i GROUP BY p.f, p.i;
CREATE VIEW ファイルの欄 AS SELECT min(h.順) AS 順, h.f, json_object('テストベースのファイル', h.f, '行の数', d.行数, '読んだ行の範囲', group_concat(h.範囲, '、' ORDER BY h.順) || ' 行') AS v
  FROM 見出し h JOIN 資料 d ON d.f = h.f GROUP BY h.f;
CREATE VIEW 図がある AS SELECT 1 FROM 見出し h JOIN 行 l ON l.f = h.f AND l.i >= h.a - 1 AND l.i < h.z WHERE l.raw REGEXP '^\s*(`{3,}|~{3,})';
CREATE VIEW 書く先 AS SELECT 道(dir, '束-' || n || '-行の下書き.json') AS p FROM 引数;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, 0 AS k, '束の一覧' AS 場所, 理由, 'スキルを入れ直してから、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 束の壊れ
  UNION ALL SELECT 1, 0, '引数' AS 場所, '引数が、一時:=<一時フォルダのパス> 部分:=<部分の番号> [作業:=<作業フォルダ>] の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了 WHERE NOT EXISTS (SELECT 1 FROM 引数)
  UNION ALL SELECT 2, 0, '束の一覧', '束の一覧.json を読めない(' || (j ->> '$."誤り"') || ')', '束を作る step を実行してから、もう一度実行する', 1 FROM 束の元 WHERE json_type(j, '$."誤り"') IS NOT NULL
  UNION ALL SELECT 3, 0, '束の一覧', '束の一覧に、部分の番号 ' || n || ' の束がない', '束の一覧の部分の番号を渡して、もう一度実行する', 1 FROM 引数 WHERE NOT EXISTS (SELECT 1 FROM 束)
  UNION ALL SELECT 4, h.順, d.f, '業務の資料 ' || d.f || ' を読めない(' || d.誤り || ')', 'パスを確かめてから、もう一度実行する', 1 FROM 見出し h JOIN 資料 d ON d.f = h.f WHERE d.誤り IS NOT NULL
  UNION ALL SELECT 5, 0, '見出し', '束の範囲の見出し(' || ifnull((SELECT group_concat((v ->> '$."テストベースのファイル"') || ' の ' || (v ->> '$."読んだ行の範囲"'), '、' ORDER BY 順) FROM ファイルの欄), '') || ')に、拾える行が 1 件もない', '業務の流れを箇条書きか表で書いてから、もう一度実行する', 1
    WHERE NOT EXISTS (SELECT 1 FROM 下書き行) AND NOT EXISTS (SELECT 1 FROM 図がある)
) ORDER BY 順, k;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', p, 'json', json_object('ファイル', json((SELECT json_group_array(json(v) ORDER BY 順) FROM ファイルの欄)),
      '行', json((SELECT json_group_array(json_object('番号', 番号, 'ファイル', f, '行番号', 行番号, '原文', 原文) ORDER BY 番号) FROM 下書き行))), '形', '../references/行の下書きの形.schema.json')) FROM 書く先
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない', '次', 'フォルダの権限を確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '表示', json_array('' || json_object('書いた', p, '行の件数', (SELECT count(*) FROM 下書き行))) FROM 書く先;
