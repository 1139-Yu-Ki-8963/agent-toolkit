-- 目的: 準備の確かめが直しても通らない行を、テストデータの計画.json の欄「保留にした行」に、ID と理由の組で足す(同じ ID があれば理由を置き換え、ほかの欄は変えない)
-- 引数: node ../共通/scripts/shared/書き出す.mjs 決まり/hold-rows.sql 保留="<保留にする行の JSON のパス>" フォルダ:="<e2e のフォルダ>" 工程:=<工程>
-- 書くもの: cases/<工程>/テストデータの計画.json。標準出力に「保留にした: <ID>(<理由>)」の行
-- 終了コード: 0 は書いた。2 は呼び出しの誤りか、読めないか書けないか、計画にない ID か空の理由
-- 先に: 保留の入力.sql
-- 先に: ../../references/準備の3つのJSON.sql
CREATE TABLE 形の外れ AS SELECT 場所, 理由 FROM 問題;
DROP VIEW 問題;
DROP TABLE 要る入力;
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 計画ID AS SELECT x.key AS i, x.value ->> '$."ID"' AS id FROM 計画, json_each(CASE WHEN json_type(j, '$."行"') = 'array' THEN j -> '$."行"' ELSE '[]' END) x;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 2 FROM (
  SELECT 1 AS o, 0 AS i, '引数' AS 場所, 'hold-rows の引数の形が違う' AS 理由, 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/hold-rows.sql" 保留="<保留にする行の JSON のパス>" フォルダ:="<e2e のフォルダ>" 工程:=<工程> の形で実行し直す。' AS 直し方 FROM 引
    WHERE ifnull(dir, '') = '' OR ifnull(stage, '') = '' OR ifnull(一覧, '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, 0, 先, 先 || ' を JSON として読めない', 'step 6-4 から 6-7 でテストデータの計画を書いてから、もう一度実行する。' FROM 計画の先 WHERE (SELECT j FROM 計画) IS NULL
  UNION ALL SELECT 3, 0, 一覧, 一覧 || ' を JSON として読めない', '[{ "ID": "…", "理由": "…" }] の形の JSON を書いてから、もう一度実行する。' FROM 引 WHERE EXISTS(SELECT 1 FROM 値 WHERE 名前 = '保留の誤り')
  UNION ALL SELECT 4, 0, 一覧, 一覧 || ' が、1 件以上の配列でない', '保留にする行を、ID と理由の組の配列にしてから、もう一度実行する。' FROM 引 WHERE NOT EXISTS(SELECT 1 FROM 渡した行)
  UNION ALL SELECT 5, r.i * 2, '行', 'ID「' || ifnull(r.id, 'undefined') || '」が、テストデータの計画の行にない', 'ID を、計画の行の ID(' || ifnull((SELECT group_concat(id, '、') FROM (SELECT id FROM 計画ID ORDER BY i)), '') || ')のどれかにしてから、もう一度実行する。' FROM 渡した r WHERE r.id IS NULL OR r.id NOT IN (SELECT id FROM 計画ID WHERE id IS NOT NULL)
  UNION ALL SELECT 5, r.i * 2 + 1, '行', r.id || ' の理由が空', '理由に、保留にする理由を書いてから、もう一度実行する。' FROM 渡した r WHERE r.理由 IS NULL OR r.理由 = ''
  UNION ALL SELECT 6, rowid, '計画', '保留にした後の計画が決まった形でない(' || 場所 || ': ' || 理由 || ')', '計画の欄を確かめてから、もう一度実行する。' FROM 形の外れ
) ORDER BY o, i;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 先, 'json', json((SELECT j FROM 後)), '形', '../references/テストデータの計画.schema.json')) FROM 計画の先
  UNION ALL SELECT '形の外れ', json_object('理由', '保留にした後の計画が決まった形でない({最初})', '次', '計画の欄を確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_group_array('保留にした: ' || (v ->> '$."ID"') || '(' || (v ->> '$."理由"') || ')') FROM (SELECT v FROM 保留の行 WHERE (v ->> '$."ID"') IN (SELECT id FROM 渡した) ORDER BY o, i)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない', '次', dir || ' に書けるかを確かめてから、もう一度実行する。') FROM 引;
