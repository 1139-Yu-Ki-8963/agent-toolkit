-- 目的: 準備のファイルの決定の JSON の欄「中身」のファイルと、DB の種類が project でないときの lib/data.ts を、今の中身と比べて書く。この実行の前からあり中身が違うファイルがあるときは、yes がなければ書かずに上書きするパスを出す。前の版の印を持つ lib/data.ts は、移し方の中身を書いて、同じ回に作り直す
-- 引数: node ../共通/scripts/shared/書き出す.mjs 決まり/write-prep-decision-files.sql 決定="<準備のファイルの決定の JSON>" フォルダ:="<e2e のフォルダ>" 種類:=<sqlite か postgres か mysql か sqlserver か project> 控え:="<この実行で書いたファイルの一覧の JSON>" [yes:=1] [移し方="<前の版の data.ts の移し方の JSON>"]
-- 終了コード: 0 は書き終えた。2 は呼び出しの誤りか、読めないか書けない。4 は上書きするファイルがあり yes がないので書かなかった。6 は lib/data.ts が前の版の印を持ち、移し方がないので、どのファイルも書かなかった
-- 先に: lib-data.sql
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir, (SELECT 値 FROM 値 WHERE 名前 = '控え') AS 控え, (SELECT 値 FROM 値 WHERE 名前 = '決定のパス') AS 決定, (SELECT 値 FROM 値 WHERE 名前 = '移し方のパス') AS 移し方, kind, ifnull(kind, '') <> 'project' AS crud, EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'yes' AND 値 = '1') AS yes FROM data先;
-- 前の版の印を持つ lib/data.ts だけは、移し方の中身を決定の中身に重ねる
CREATE VIEW 古い AS SELECT crud AND EXISTS(SELECT 1 FROM 今data WHERE 印 IS NOT NULL AND NOT project) AS y FROM v;
-- 前の版の印があり移し方がないときは、どのファイルも書かずに 6
CREATE VIEW 止め AS SELECT y AND (SELECT 移し方 FROM v) IS NULL AS y FROM 古い;
CREATE VIEW 中身の欄 AS SELECT CAST(j.key AS TEXT) AS rel, j.type AS 型, j.value AS body, 1 AS o, j.id AS id FROM ファイル f, json_each(f.中身, '$."中身"') j WHERE f.名前 = '決定' AND json_type(f.中身, '$."中身"') IN ('object', 'array')
  UNION ALL SELECT CAST(j.key AS TEXT), j.type, j.value, 2, j.id FROM 古い, ファイル f, json_each(f.中身, '$."中身"') j WHERE 古い.y AND f.名前 = '移し方' AND json_type(f.中身, '$."中身"') IN ('object', 'array');
CREATE VIEW ファイルの行 AS SELECT a.rel, a.型, a.body, rtrim(v.dir, '/') || '/' || a.rel AS 先, a.o * 1000000 + a.id AS n FROM v, 中身の欄 a
  WHERE a.o = (SELECT max(o) FROM 中身の欄 b WHERE b.rel = a.rel) AND NOT (v.crud AND a.rel = 'lib/data.ts');
CREATE VIEW 比べた AS SELECT rel, 型, body, 先, n, CASE WHEN NOT 在るか(先) THEN 'ない' WHEN 全文(先) IS NULL THEN '読めない' WHEN 型 = 'text' AND 全文(先) = body THEN '同じ' ELSE '違う' END AS s FROM ファイルの行
  UNION ALL SELECT 'lib/data.ts', 'text', (SELECT t FROM 本文), d.先, 9000000000, CASE WHEN NOT d.ある THEN 'ない' WHEN d.project THEN '同じ' WHEN d.t IS (SELECT t FROM 本文) THEN '同じ' ELSE '違う' END FROM v, 今data d WHERE v.crud;
CREATE VIEW 控えの行 AS SELECT j.value AS rel, j.type AS 型 FROM v, json_each(CASE WHEN json_type(読み解く(全文(控え))) = 'array' THEN 全文(控え) ELSE '[]' END) j;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS o, '引数' AS 場所, 'write-prep-decision-files の引数の形が違う' AS 理由, 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/write-prep-decision-files.sql" 決定="<準備のファイルの決定の JSON>" フォルダ:="<e2e のフォルダ>" 種類:=<DB の種類> 控え:="<この実行で書いたファイルの一覧の JSON>" [yes:=1] [移し方="<前の版の data.ts の移し方の JSON>"] の形で実行し直す。' AS 直し方, 2 AS 終了 FROM v WHERE ifnull(決定, '') = '' OR ifnull(dir, '') = '' OR ifnull(kind, '') = '' OR ifnull(控え, '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, 決定, 決定 || ' を読めない(' || e.値 || ')。', '準備のファイルの中身を決める step からやり直す。', 2 FROM v, 値 e WHERE e.名前 = '決定の誤り'
  UNION ALL SELECT 3, 'DB の種類', d.先 || ' を今の中身と比べられない(呼び出しの誤り: e2e のフォルダがないか、DB の種類 ' || v.kind || ' が分からない)。', '準備情報の `データ.db.kind` と、' || rtrim(dir, '/') || '/lib を読めるかを確かめてから、もう一度依頼する。', 2 FROM v, data先 d WHERE crud AND (v.kind NOT IN ('sqlite', 'postgres', 'mysql', 'sqlserver') OR NOT フォルダか(dir))
  UNION ALL SELECT 4, 移し方, 移し方 || ' を読めない(' || e.値 || ')。', '前の版の lib/data.ts の移し方を決める step からやり直す。', 2 FROM v, 古い, 値 e WHERE 古い.y AND e.名前 = '移し方の誤り'
  UNION ALL SELECT 6, 'フォルダ', (SELECT group_concat(先, '、') FROM (SELECT 先 FROM 比べた WHERE s = '読めない' ORDER BY n)) || ' を読めない。', dir || ' の読み取りの権限を確かめてから、もう一度依頼する。', 2 FROM v WHERE EXISTS(SELECT 1 FROM 比べた WHERE s = '読めない') AND NOT (SELECT y FROM 止め)
  UNION ALL SELECT 7, 控え, 控え || ' が、この実行で書いたファイルのパスの配列の JSON でない。', 控え || ' を消してから、もう一度依頼する。', 2 FROM v WHERE NOT (SELECT y FROM 止め) AND 在るか(控え) AND (ifnull(json_type(読み解く(全文(控え))), '') <> 'array' OR EXISTS(SELECT 1 FROM 控えの行 WHERE 型 <> 'text' OR rel = '') OR (SELECT count(*) - count(DISTINCT rel) FROM 控えの行) > 0)
) ORDER BY o;
-- この実行の前からあり中身が違うファイルだけを、書く前に聞く
CREATE VIEW 聞く AS SELECT rel, n FROM 比べた, v WHERE s = '違う' AND NOT yes AND rel NOT IN (SELECT rel FROM 控えの行);
CREATE VIEW 書く行 AS SELECT * FROM 比べた WHERE s <> '同じ' ORDER BY n;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array('前の版の印: lib/data.ts') FROM 止め WHERE y
  UNION ALL SELECT '終了', '6' FROM 止め WHERE y
  UNION ALL
SELECT '表示', json_group_array('上書き: ' || rel) FROM (SELECT rel FROM 聞く ORDER BY n) WHERE NOT (SELECT y FROM 止め) HAVING count(*) > 0
  UNION ALL SELECT '終了', '4' WHERE NOT (SELECT y FROM 止め) AND EXISTS(SELECT 1 FROM 聞く)
  UNION ALL SELECT '書く', (SELECT json_group_array(json_object('先', 先, '中身', CASE WHEN 型 = 'text' THEN body END, '控え', rel)) FROM 書く行) WHERE NOT EXISTS(SELECT 1 FROM 聞く) AND NOT (SELECT y FROM 止め)
  UNION ALL SELECT '控え', json_quote(控え) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', dir || ' に書けるかを確かめてから、もう一度依頼する。', '止める', json('true')) FROM v
  UNION ALL SELECT '表示', json_array(json_object('compared', json((SELECT json_group_object(rel, s) FROM (SELECT rel, s FROM 比べた ORDER BY n))), 'written', json((SELECT json_group_array(rel) FROM 書く行)), 'notes', json('[]'))) WHERE NOT EXISTS(SELECT 1 FROM 聞く) AND NOT (SELECT y FROM 止め);
