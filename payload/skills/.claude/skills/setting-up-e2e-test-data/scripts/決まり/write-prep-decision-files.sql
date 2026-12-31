-- 準備のファイルの決定の JSON の欄「中身」のファイル(cases/<工程>/ の下、lib/fixtures.ts、lib/services/ の下、lib/users.mjs、info/準備情報.json)を、今の中身と比べて書く。使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/write-prep-decision-files.sql 決定=<決定の JSON> フォルダ:=<e2e のフォルダ> 控え:=<この実行で書いたファイルの一覧の JSON> [yes:=1]
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir, (SELECT 値 FROM 値 WHERE 名前 = '控え') AS 控え, (SELECT 値 FROM 値 WHERE 名前 = '決定のパス') AS 決定, EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'yes' AND 値 = '1') AS yes;
CREATE VIEW 中身の欄 AS SELECT json_type(中身, '$."中身"') AS t, json_extract(中身, '$."中身"') AS x, 中身 FROM ファイル WHERE 名前 = '決定';
CREATE VIEW ファイルの行 AS SELECT CAST(j.key AS TEXT) AS rel, j.type AS 型, j.value AS body, rtrim(dir, '/') || '/' || j.key AS 先 FROM v, 中身の欄 f, json_each(f.中身, '$."中身"') j WHERE f.t IN ('object', 'array')
  UNION ALL SELECT '0', 'text', x, rtrim(dir, '/') || '/0' FROM v, 中身の欄 WHERE t = 'text' AND x <> '';
-- このスキルが書いてよいのは、テストケースに結び付くファイル、テストデータの計画の行の fixture と関数を追加する部品、利用者の追加の仕方の違反を直す部品、準備情報だけ。ほかの部品は setting-up-e2e-test-harness が書く。英字の大小を区別して比べる
CREATE VIEW ほか AS SELECT group_concat(rel, '、') AS s FROM ファイルの行 WHERE rel NOT GLOB 'cases/*' AND rel NOT GLOB 'lib/services/*' AND rel NOT IN ('lib/fixtures.ts', 'lib/users.mjs', 'info/準備情報.json');
CREATE VIEW 比べた AS SELECT *, CASE WHEN NOT 在るか(先) THEN 'ない' WHEN 全文(先) IS NULL THEN '読めない' WHEN 型 = 'text' AND 全文(先) = body THEN '同じ' ELSE '違う' END AS s FROM ファイルの行;
CREATE VIEW 控えの行 AS SELECT j.value AS rel, j.type AS 型 FROM v, json_each(CASE WHEN json_type(読み解く(全文(控え))) = 'array' THEN 全文(控え) ELSE '[]' END) j;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', 'write-prep-decision-files.mjs の引数の形が違う', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/write-prep-decision-files.sql" 決定="<準備のファイルの決定の JSON>" フォルダ:="<e2e のフォルダ>" 控え:="<この実行で書いたファイルの一覧の JSON>" [yes:=1] の形で実行し直す。', 2 FROM v WHERE 決定 IS NULL OR 決定 = '' OR ifnull(dir, '') = '' OR ifnull(控え, '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 決定, 決定 || ' を読めない(' || e.値 || ')。', '準備のファイルの中身を決める step からやり直す。', 2 FROM v, 値 e WHERE e.名前 = '決定の誤り'
  UNION ALL SELECT '決定', '準備のファイルの決定の欄「中身」が、このスキルが書かないファイル ' || s || ' を持つ。', s || ' の違反は、setting-up-e2e-test-harness を実行し直して直してから、もう一度依頼する。', 2 FROM ほか WHERE s IS NOT NULL
  UNION ALL SELECT 'フォルダ', group_concat(先, '、') || ' を読めない。', (SELECT dir FROM v) || ' の読み取りの権限を確かめてから、もう一度依頼する。', 2 FROM 比べた WHERE s = '読めない' HAVING count(*) > 0
  UNION ALL SELECT 控え, 控え || ' が、この実行で書いたファイルのパスの配列の JSON でない。', 控え || ' を消してから、もう一度依頼する。', 2 FROM v WHERE 在るか(控え) AND (ifnull(json_type(読み解く(全文(控え))), '') <> 'array' OR EXISTS(SELECT 1 FROM 控えの行 WHERE 型 <> 'text' OR rel = '') OR (SELECT count(*) - count(DISTINCT rel) FROM 控えの行) > 0);
-- この実行の前からあり中身が違うファイルだけを、書く前に聞く
CREATE VIEW 聞く AS SELECT rel FROM 比べた, v WHERE s = '違う' AND NOT yes AND rel NOT IN (SELECT rel FROM 控えの行);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_group_array('上書き: ' || rel) FROM 聞く HAVING count(*) > 0
  UNION ALL SELECT '終了', '4' WHERE EXISTS(SELECT 1 FROM 聞く)
  UNION ALL SELECT '書く', (SELECT json_group_array(json_object('先', 先, '中身', CASE WHEN 型 = 'text' THEN body END, '控え', rel)) FROM 比べた WHERE s <> '同じ') WHERE NOT EXISTS(SELECT 1 FROM 聞く)
  UNION ALL SELECT '控え', json_quote(控え) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', dir || ' に書けるかを確かめてから、もう一度依頼する。') FROM v
  UNION ALL SELECT '表示', json_array(json_object('compared', json((SELECT json_group_object(rel, s) FROM 比べた)), 'written', json((SELECT json_group_array(rel) FROM 比べた WHERE s <> '同じ')), 'notes', json('[]'))) WHERE NOT EXISTS(SELECT 1 FROM 聞く);
