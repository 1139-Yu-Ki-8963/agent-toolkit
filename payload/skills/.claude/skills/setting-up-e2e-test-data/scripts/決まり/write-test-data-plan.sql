-- テストデータの計画の下書きを確かめて cases/<工程>/テストデータの計画.json に書く。使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/write-test-data-plan.sql --確かめ 下書き=../references/テストデータの計画.schema.json:../../共通/references/準備の3つのJSON.sql 下書き=<下書きの JSON> フォルダ:=<e2e> 工程:=<工程> 控え:=<書いたファイルの一覧> [yes:=1]
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '下書きのパス') AS draft, (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir, (SELECT 値 FROM 値 WHERE 名前 = '工程') AS 工程,
  (SELECT 値 FROM 値 WHERE 名前 = '控え') AS 控え, EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'yes' AND 値 = '1') AS yes, (SELECT 値 FROM 値 WHERE 名前 = '下書きの整形') AS body;
CREATE VIEW 先 AS SELECT *, 'cases/' || 工程 || '/テストデータの計画.json' AS rel, rtrim(dir, '/') || '/cases/' || 工程 || '/テストデータの計画.json' AS 先 FROM v;
CREATE VIEW 比べた AS SELECT *, CASE WHEN NOT 在るか(先) THEN 'ない' WHEN 全文(先) IS NULL THEN '読めない' WHEN 全文(先) = body THEN '同じ' ELSE '違う' END AS s FROM 先;
CREATE VIEW 控えの行 AS SELECT j.value AS rel, j.type AS 型 FROM v, json_each(CASE WHEN json_type(読み解く(全文(控え))) = 'array' THEN 全文(控え) ELSE '[]' END) j;
CREATE VIEW 外れの行 AS SELECT CAST(j.key AS INTEGER) AS k, j.value AS 文 FROM ファイル f, json_each(f.中身) j WHERE f.名前 = '下書きの外れ';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', 'write-test-data-plan.mjs の引数の形が違う', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/write-test-data-plan.sql" --確かめ 下書き=../references/テストデータの計画.schema.json:../references/準備の3つのJSON.sql 下書き="<下書きの JSON>" フォルダ:="<e2e のフォルダ>" 工程:=<工程> 控え:="<この実行で書いたファイルの一覧の JSON>" [yes:=1] の形で実行し直す。', 2 FROM v WHERE ifnull(draft, '') = '' OR ifnull(dir, '') = '' OR ifnull(工程, '') = '' OR ifnull(控え, '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT draft, draft || CASE WHEN 全文(draft) IS NULL THEN ' を読めない。' ELSE ' を JSON として読めない(' || e.値 || ')。' END, CASE WHEN 全文(draft) IS NULL THEN draft || ' があるかを確かめてから、もう一度実行する。' ELSE '決める step で、決まった形の JSON に書き直してから、もう一度実行する。' END, 2 FROM v, 値 e WHERE e.名前 = '下書きの誤り'
  UNION ALL SELECT draft, draft || ' が、テストデータの計画の決まった形でない(' || count(*) || ' 件。最初の外れ: ' || (SELECT 文 FROM 外れの行 ORDER BY k LIMIT 1) || ')。' || char(10) || group_concat(文, char(10) ORDER BY k), 'リファレンス「テストデータの計画と突き合わせの形」の章「テストデータの計画の形」に合わせて、下書きを書き直してから、もう一度実行する。', 2 FROM 外れの行, v HAVING count(*) > 0
  UNION ALL SELECT 先, 先 || ' を読めない。', 'そのファイルの読み取りの権限を確かめてから、もう一度依頼する。', 2 FROM 比べた WHERE s = '読めない'
  UNION ALL SELECT 控え, 控え || ' が、この実行で書いたファイルのパスの配列の JSON でない。', 控え || ' を消してから、もう一度依頼する。', 2 FROM v WHERE 在るか(控え) AND (ifnull(json_type(読み解く(全文(控え))), '') <> 'array' OR EXISTS(SELECT 1 FROM 控えの行 WHERE 型 <> 'text' OR rel = '') OR (SELECT count(*) - count(DISTINCT rel) FROM 控えの行) > 0);
-- この実行の前からあり中身が違うファイルだけを、上書きの前に聞く
CREATE VIEW 結果 AS SELECT *, CASE WHEN s = '同じ' THEN '同じ' WHEN s = '違う' AND NOT yes AND rel NOT IN (SELECT rel FROM 控えの行) THEN '上書き' ELSE '書いた' END AS 語 FROM 比べた;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(語 || ': ' || rel) FROM 結果
  UNION ALL SELECT '終了', '4' FROM 結果 WHERE 語 = '上書き'
  UNION ALL SELECT '書く', json_array(json_object('先', 先, '中身', body, '控え', rel)) FROM 結果 WHERE 語 = '書いた'
  UNION ALL SELECT '控え', json_quote(控え) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', dir || ' に書けるかを確かめてから、もう一度依頼する。') FROM v;
