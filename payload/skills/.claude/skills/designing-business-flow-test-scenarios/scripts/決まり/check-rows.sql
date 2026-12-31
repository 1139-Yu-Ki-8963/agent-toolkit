-- AI が分類を付けた行の表が、下書きの行を 1 つも消さず、原文を変えず、どの行も分類を持ち、分類ごとの欄を埋めていること、下書きにない行が無いことを確かめる。実行のたびに、結果を記録のファイルへ足す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/check-rows.sql --事実 places-to-headings.mjs 一時:=<一時フォルダのパス> 部分:=<部分の番号> [作業:=<作業フォルダ>]
-- 記録のファイルは、環境変数 SKILL_ROW_CHECK_LOG のパス。ないときは <スキルのフォルダ>/.tools/行の表の確かめの記録.jsonl
-- 行の表、下書き、資料は、決まり/行の表の材料.sql が読む。資料の行は、パスワードの字を伏せてから DB に入れる
-- 先に: 行の表の材料.sql
-- 終了: 0 は合う。1 は外れがあるか、ファイルを読めない。2 は引数の誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT a.値 AS dir, b.値 AS n FROM 値 a, 値 b WHERE a.名前 = '一時' AND b.名前 = '部分' AND a.値 <> '' AND b.値 REGEXP '^\d+$' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE TABLE 下書きの元 AS SELECT ifnull((SELECT 中身 FROM ファイル WHERE 名前 = '下書き'), '{}') AS j;
CREATE TABLE 表の元 AS SELECT ifnull((SELECT 中身 FROM ファイル WHERE 名前 = '表'), '{}') AS j;
CREATE TABLE 決まり AS SELECT c.key AS 順, c.value AS c FROM json_each(読み解く(全文((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/assets/行の表の決まり.json')), '$."分類"') c;
CREATE TABLE 要る欄(c TEXT, k INTEGER, 欄 TEXT);
INSERT INTO 要る欄 VALUES ('条件', 0, '名前'), ('条件', 1, '結果の名前'), ('結果', 0, '名前'), ('渡すもの', 0, '名前'), ('渡すもの', 1, '渡す先'), ('承認の経路', 0, '名前'), ('外部連携', 0, '名前'), ('どれでもない', 0, '理由');
CREATE TABLE 行 AS SELECT t.i, t.r, 道('', ifnull(t.r ->> '$."ファイル"', 'undefined')) AS f, 道('', ifnull(t.r ->> '$."ファイル"', 'undefined')) || ':' || ifnull(t.r ->> '$."行番号"', 'undefined') AS id
  FROM (SELECT e.key AS i, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS r FROM 表の元, json_each(CASE WHEN json_type(j, '$."中身"."行"') = 'array' THEN j -> '$."中身"."行"' ELSE '[]' END) e) t;
CREATE INDEX 行の索引 ON 行(id, i);
CREATE TABLE 下 AS SELECT e.key AS i, e.value AS d, ifnull(e.value ->> '$."ファイル"', 'undefined') || ':' || ifnull(e.value ->> '$."行番号"', 'undefined') AS id
  FROM 下書きの元, json_each(CASE WHEN json_type(j, '$."中身"."行"') = 'array' THEN j -> '$."中身"."行"' ELSE '[]' END) e;
CREATE INDEX 下の索引 ON 下(id);
CREATE TABLE 資料行 AS SELECT d.key AS f, l.key AS i, l.value AS s FROM ファイル, json_each(中身) d, json_each(d.value, '$."行"') l WHERE 名前 = '資料';
CREATE INDEX 資料行の索引 ON 資料行(f, i);
CREATE TABLE 分類 AS SELECT 行.i, 行.id, c.key AS ci, c.value AS c, json_array_length(行.r, '$."分類"') AS 数
  FROM 行, json_each(CASE WHEN json_type(行.r, '$."分類"') = 'array' THEN 行.r -> '$."分類"' ELSE '[]' END) c;
CREATE TABLE 項目 AS SELECT 分類.i, 分類.id, 分類.ci, 分類.c, e.key AS vi, CASE WHEN e.type IN ('object', 'array') THEN e.value ELSE '{}' END AS v
  FROM 分類 JOIN 行 ON 行.i = 分類.i, json_each(CASE json_type(行.r, '$."' || 分類.c || '"') WHEN 'array' THEN 行.r -> ('$."' || 分類.c || '"') WHEN 'null' THEN '[]' ELSE CASE WHEN json_type(行.r, '$."' || 分類.c || '"') IS NULL THEN '[]' ELSE json_array(json(行.r -> ('$."' || 分類.c || '"'))) END END) e
  WHERE 分類.c IN (SELECT c FROM 決まり);
CREATE TABLE 関係 AS SELECT i, id, ci, vi, v -> '$."関係"' AS rel, ifnull(v ->> '$."関係"."行"', 'undefined') AS 指す, v ->> '$."関係"."抜粋"' AS 抜粋, json_type(v, '$."関係"."抜粋"') AS 抜粋の型
  FROM 項目 WHERE c = '条件' AND NOT (ifnull(json_type(v, '$."関係"'), '') = 'text' AND v ->> '$."関係"' = '書いていない');
CREATE VIEW 相手 AS SELECT 関係.*, (SELECT s FROM 資料行 l WHERE 指す REGEXP '^.+:\d+$' AND l.f = json_extract(全部の語('^(.+):\d+$', 指す), '$[0]') AND l.i = CAST(json_extract(全部の語(':(\d+)$', 指す), '$[0]') AS INTEGER) - 1) AS 文 FROM 関係;
CREATE VIEW 直し(分) AS SELECT group_concat(c, '、' ORDER BY 順) FROM 決まり;
CREATE TABLE 外れ(組 INTEGER, i INTEGER, ci INTEGER, vi INTEGER, k INTEGER, 文 TEXT);
INSERT INTO 外れ SELECT 1, 0, 0, 0, 0, '行: 配列がない。直し方: 欄 行 に、行の表を配列で書く' FROM 表の元 WHERE ifnull(json_type(j, '$."中身"."行"'), '') <> 'array';
INSERT INTO 外れ SELECT 2, i, 0, 0, 0, id || ': 同じ行が 2 回ある。直し方: 1 行にまとめ、分類を並べる' FROM 行 WHERE EXISTS (SELECT 1 FROM 行 p WHERE p.id = 行.id AND p.i < 行.i);
INSERT INTO 外れ SELECT 3, 下.i, 0, 0, 0, CASE WHEN r.id IS NULL THEN 下.id || ': 下書きの行が消えている。直し方: 下書きの行を、そのまま表に戻す' ELSE 下.id || ': 原文が下書きと違う。直し方: 原文を「' || ifnull(下.d ->> '$."原文"', 'undefined') || '」に戻す' END
  FROM 下 LEFT JOIN 行 r ON r.id = 下.id AND r.i = (SELECT max(i) FROM 行 m WHERE m.id = 下.id) WHERE r.id IS NULL OR (r.r -> '$."原文"') IS NOT (下.d -> '$."原文"');
INSERT INTO 外れ SELECT 4, i, 0, 0, 0, id || ': 下書きにない行がある。直し方: 下書きの行だけにする' FROM 行 WHERE id NOT IN (SELECT id FROM 下);
INSERT INTO 外れ SELECT 5, i, -2, 0, 0, id || ': 分類がない。直し方: 分類に ' || (SELECT 分 FROM 直し) || ' のどれかを 1 つ以上並べる' FROM 行 WHERE i NOT IN (SELECT i FROM 分類);
INSERT INTO 外れ SELECT DISTINCT 5, i, -1, 0, 0, id || ': 「どれでもない」とほかの分類が並んでいる。直し方: どちらかにする' FROM 分類 WHERE c = 'どれでもない' AND 数 > 1;
INSERT INTO 外れ SELECT 5, i, ci, 0, 0, id || ': 分類「' || ifnull(c, 'null') || '」は決まった分類にない。直し方: ' || (SELECT 分 FROM 直し) || ' のどれかにする' FROM 分類 WHERE c IS NULL OR c NOT IN (SELECT c FROM 決まり);
INSERT INTO 外れ SELECT 5, i, ci, 0, 0, id || ': 分類「' || c || '」の欄がない。直し方: 欄 ' || c || ' に、' || (SELECT group_concat(欄, '、' ORDER BY k) FROM 要る欄 w WHERE w.c = 分類.c) || ' などを書く'
  FROM 分類 WHERE c IN (SELECT c FROM 決まり) AND NOT EXISTS (SELECT 1 FROM 項目 p WHERE p.i = 分類.i AND p.ci = 分類.ci);
INSERT INTO 外れ SELECT 5, p.i, p.ci, p.vi, w.k, p.id || ': 欄 ' || p.c || ' の ' || w.欄 || ' が空。直し方: ' || w.欄 || ' を書く'
  FROM 項目 p JOIN 要る欄 w ON w.c = p.c WHERE NOT (ifnull(json_type(p.v, '$."' || w.欄 || '"'), '') = 'text' AND NOT ifnull((p.v ->> ('$."' || w.欄 || '"')) REGEXP '^\s*$', 1));
INSERT INTO 外れ SELECT 5, i, ci, vi, 10, id || ': 欄 条件 の 値 が 2 つ未満か、空か、重なっている。直し方: 取る値を、当てはまらないときの値も入れて、配列で書く' FROM 項目
  WHERE c = '条件' AND (ifnull(json_type(v, '$."値"'), '') <> 'array' OR json_array_length(v, '$."値"') < 2
    OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_type(v, '$."値"') = 'array' THEN v -> '$."値"' ELSE '[]' END) e WHERE e.type <> 'text' OR e.value REGEXP '^\s*$')
    OR (SELECT count(*) - count(DISTINCT value) FROM json_each(CASE WHEN json_type(v, '$."値"') = 'array' THEN v -> '$."値"' ELSE '[]' END)) > 0);
INSERT INTO 外れ SELECT 5, i, ci, vi, 11, id || ': 欄 条件 の 関係 が、相手の行と原文の抜粋を持たない。直し方: "書いていない" か、{"行": "ファイル名:行番号", "抜粋": "相手の原文の一部"} を書く' FROM 相手
  WHERE 指す = id OR ifnull(文, '') = '' OR ifnull(抜粋の型, '') <> 'text' OR ifnull(抜粋 REGEXP '^\s*$', 1) OR instr(ifnull(文, ''), ifnull(抜粋, '')) = 0;
CREATE VIEW 並び AS SELECT 文, row_number() OVER (ORDER BY 組, i, ci, vi, k) AS 順 FROM 外れ;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, '束の一覧' AS 場所, 理由, 'スキルを入れ直してから、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 束の壊れ
  UNION ALL SELECT 1, '引数' AS 場所, '引数が、一時:=<一時フォルダのパス> 部分:=<部分の番号> [作業:=<作業フォルダ>] の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了 WHERE NOT EXISTS (SELECT 1 FROM 引数)
  UNION ALL SELECT 2, '下書き', '束-' || n || '-行の下書き.json を JSON として読めない(' || (j ->> '$."誤り"') || ')', 'ファイルを書いてから、もう一度実行する', 1 FROM 下書きの元, 引数 WHERE json_type(j, '$."誤り"') IS NOT NULL
  UNION ALL SELECT 3, '表', '束-' || n || '-行の表.json を JSON として読めない(' || (j ->> '$."誤り"') || ')', 'ファイルを書いてから、もう一度実行する', 1 FROM 表の元, 引数 WHERE json_type(j, '$."誤り"') IS NOT NULL
) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 記.値, '中身', ifnull(全文(記.値), '') || json_object('日時', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), '一時フォルダ', dir, '部分の番号', CAST(n AS INTEGER), '行の件数', (SELECT count(*) FROM 行), '外れ', json((SELECT json_group_array(文 ORDER BY 順) FROM 並び))) || char(10)))
    FROM 引数, 値 記 WHERE 記.名前 = '記録の先'
  UNION ALL SELECT '書けない', json_object('理由', '記録のファイル {先} に追記できない({コード})', '次', '記録のファイルを置くフォルダに書けるかを確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '後で中止', CASE WHEN EXISTS (SELECT 1 FROM 外れ) THEN json_object('理由', (SELECT group_concat(文, char(10) ORDER BY 順) FROM 並び), '次', '外れの行を直してから、もう一度実行する', '終了', 1) END
  UNION ALL SELECT '表示', CASE WHEN EXISTS (SELECT 1 FROM 外れ) THEN '[]' ELSE json_array('行の表の確かめに合った(' || (SELECT count(*) FROM 行) || ' 行)。') END;
