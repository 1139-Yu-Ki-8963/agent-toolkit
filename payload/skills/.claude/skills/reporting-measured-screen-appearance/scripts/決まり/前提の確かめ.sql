-- step 3-1 で、アプリのリポジトリに、setting-up-e2e-test-harness が作った e2e/ があって準備の検査に合格していることと、調べるスキルの結果(design-inventory-results/ の下の、欄「画面の測定」を持たない、いちばん新しい日時のフォルダ)があって、その引用が今のファイルと合うことを確かめ、元の結果の指紋(JSON と HTML の sha256)を一時フォルダに書く(結果の形と引用は、共通の 決まり/調査結果を読む.sql が確かめる)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/前提の確かめ.sql 動作:=前提 プロジェクト:=<アプリのリポジトリ> 一時:=<一時フォルダ>
-- 終了コード: 0 は前提がそろっている。1 は e2e/ がないか準備の検査に合格していない、または調べるスキルの結果がないか、読めないか、古い形か、形か引用が合わない。2 は呼び出しの誤りか、元の結果の指紋.json を書けないか確かめられない。127 は、e2e/ の準備のうち node_modules の中だけがない
-- 後に: ../../../共通/scripts/決まり/調査結果を読む.sql
-- 後に: 調査の理由.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT 解く(v ->> 'プロジェクト') 根, v ->> '一時' 一時, v ->> '余り' 余り FROM (SELECT json_group_object(名前, 値) v FROM 値);
CREATE TABLE 準備 AS SELECT 読み解く(全文(根 || '/e2e/info/準備情報.json')) v FROM 引;
CREATE TABLE 結果 AS SELECT value 日時, 根 || '/design-inventory-results/' || value d, 根 || '/design-inventory-results/' || value || '/画面の見た目の現状調査結果.json' p FROM 引, json_each(一覧(根 || '/design-inventory-results', 0)) WHERE regexp('^\d{4}-\d{2}-\d{2}-\d{4}$', value);
-- 読めない結果を飛ばして前の日時の結果に戻ると、古い画面に測った値を補うので、読めない結果も選ぶ(決まり/調査結果を読む.sql が読めないと分かり、決まりが止める)
CREATE TABLE 元 AS SELECT d, p FROM 結果 WHERE 在るか(p) AND json_type(読み解く(全文(p)), '$.画面の測定') IS NULL ORDER BY 日時 DESC LIMIT 1;
-- 選んだ元の結果を、決まり/調査結果を読む.sql が読む
INSERT OR REPLACE INTO 値 SELECT '調査結果', p FROM 元;
CREATE VIEW 無い物 AS SELECT value f, key k FROM 引, json_each('["e2e.config.ts","lib/run-e2e.mjs","lib/users.mjs","lib/auth.setup.e2e.ts","info/準備情報.json","info/記録.json","node_modules/e2e/package.json"]') WHERE NOT 在るか(根 || '/e2e/' || value);
-- 無い物が node_modules の中だけのときは、仕組みはできているので、終了コード 127 で返し、step 3-1 が、入れてよいかを 1 回だけ聞く
CREATE VIEW 入れれば続く AS SELECT count(*) = 1 AND max(f) = 'node_modules/e2e/package.json' AS か FROM 無い物;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/前提の確かめ.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/前提の確かめ.sql" 動作:=前提 プロジェクト:="<アプリのリポジトリ>" 一時:="<一時フォルダのパス>" の形で、もう一度実行する。', 2 FROM 引 WHERE ifnull(根, '') = '' OR ifnull(一時, '') = '' OR 余り IS NOT NULL
  UNION ALL SELECT 'e2e', 'e2e/ に ' || (SELECT f FROM 無い物) || ' がない。', 'AI が、step 3-1 で、入れてよいかを 1 回だけ聞き、入れてから、この step を続ける。', 127 WHERE (SELECT か FROM 入れれば続く)
  UNION ALL SELECT 'e2e', 理由 || '。', 'setting-up-e2e-test-harness で E2E テストを実行する仕組みを作る。', 1 FROM (
    SELECT 根 || '/e2e がない(e2e/ の仕組みがない)' 理由 FROM 引 WHERE NOT フォルダか(根 || '/e2e')
    UNION ALL SELECT 'e2e/ に ' || group_concat(f, '、' ORDER BY k) || ' がない(準備の検査に合格していない)' FROM 無い物 WHERE NOT (SELECT か FROM 入れれば続く) HAVING count(*) > 0
    UNION ALL SELECT 'e2e/info/準備情報.json を JSON として読めない' FROM 準備 WHERE v IS NULL
    UNION ALL SELECT 'e2e/ の準備の検査に合格していない(' || group_concat((value ->> 'file') || ': ' || ifnull(value ->> 'lastCheck', '記録がない'), '、' ORDER BY key) || ')' FROM 準備, json_each(v, '$.プロジェクトが持つ部品') WHERE substr(ifnull(value ->> 'lastCheck', ''), 1, 2) <> '合格' HAVING count(*) > 0)
  UNION ALL SELECT '調べるスキルの結果', '調べるスキルの結果(design-inventory-results/ の下の画面の見た目の現状調査結果.json)がない。', 'reporting-repository-design-inventory を先に流す。', 1 WHERE NOT EXISTS(SELECT 1 FROM 元)
  UNION ALL SELECT '一時', 一時 || ' がないので、元の結果の指紋.json を書けない。', '一時フォルダに書けるかを確かめてから、もう一度依頼する。', 2 FROM 引 WHERE NOT フォルダか(一時)
  UNION ALL SELECT '調べるスキルの結果', 理由, 次, 1 FROM 調査の理由
  UNION ALL SELECT '引用', '元の結果 ' || p || ' の引用が、今のファイルと合わない(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(引用の外れ) WHERE key < 3) || ')。', (SELECT 次 FROM 調査の次), 1 FROM 元, 調査 WHERE 戻した形 IS NOT NULL AND json_array_length(引用の外れ) > 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '元', json_quote(p) FROM 元
  UNION ALL SELECT '書く', json_array(json_object('先', つなぐ(一時, '元の結果の指紋.json'), 'json', json_object('json', ハッシュ(p), 'html', ハッシュ(d || '/画面の見た目の現状調査結果.html'), 'フォルダ', d), '形', '../references/元の結果の指紋.schema.json')) FROM 元, 引
  UNION ALL SELECT '表示', json_array(json_object('e2eのフォルダ', 根 || '/e2e', '元の結果のフォルダ', d) || '') FROM 元, 引
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかを確かめてから、もう一度依頼する。', '終了', 2);
