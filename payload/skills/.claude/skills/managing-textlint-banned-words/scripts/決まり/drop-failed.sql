-- 試験に通らなかった項目を、辞書に入れない理由と代わりの方法を添えて、見送った項目の JSON に加える。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/drop-failed.sql --確かめ 結果=../references/試験の結果.schema.json:決まり/形だけ.sql --確かめ 変更=../references/変更の内容.schema.json:決まり/形だけ.sql --確かめ 前=../references/見送った項目.schema.json:決まり/形だけ.sql 一時:=<一時フォルダ> 結果=<一時>/試験の結果.json 辞書=<一時>/案/ai-words-dict.json 変更=<一時>/変更の内容.json 前=<一時>/見送った項目.json
-- 終了コード: 0 は加えた。1 は JSON が形に合わない。2 は引数の不足。8 は前提ツールの Ajv 一式がない。5 は、ファイルがないか、読めないか書けない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp, EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り') AS 余り;
CREATE VIEW 入(順, 名, 形の名, 道) AS
  SELECT 1, '結果', '試験の結果', (SELECT 値 FROM 値 WHERE 名前 = '結果のパス')
  UNION ALL SELECT 2, '辞書', NULL, (SELECT 値 FROM 値 WHERE 名前 = '辞書のパス')
  UNION ALL SELECT 3, '変更', '変更の内容', (SELECT 値 FROM 値 WHERE 名前 = '変更のパス')
  UNION ALL SELECT 4, '前', '見送った項目', (SELECT 値 FROM 値 WHERE 名前 = '前のパス');
CREATE VIEW 中(名, j) AS SELECT 名前, 中身 FROM ファイル;
-- 通らない項目。試験の結果の項目は、辞書の案の項目と同じ順で並ぶので、同じ位置の項目を対応させる
CREATE VIEW 通らない(i, 語, 使い方, 項目) AS
  SELECT r.key, r.value ->> '$.語', r.value ->> '$.使い方', (SELECT e.value FROM 中, json_each(中.j, '$.entries') e WHERE 中.名 = '辞書' AND e.key = r.key)
  FROM 中, json_each(中.j, '$.項目') r WHERE 中.名 = '結果' AND r.value ->> '$.合否' = '通らない';
CREATE VIEW 加える(i, j) AS
  SELECT i, json_object('語', 語, '使い方', 使い方, '理由', '前後の形が同じで意味だけが違うので、textlint では分けられない', '代わり', '文章の書き方の規約に違反の例として追加する', '項目の文字列', 項目 || '',
    '依頼の文字列', (SELECT json_group_array(json(value)) FROM (SELECT c.value FROM 中, json_each(中.j, '$.追加と変更') c WHERE 中.名 = '変更' AND c.value ->> '$.語' = 通らない.語 ORDER BY c.key)) || '') FROM 通らない;
CREATE VIEW 並び(組, i, j) AS
  SELECT 1, p.key, p.value FROM 中, json_each(中.j, '$.見送った項目') p WHERE 中.名 = '前'
  UNION ALL SELECT 2, i, j FROM 加える;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, 終了 FROM (
    SELECT 0 AS 順, '引数' AS 場所, '引数が 2 つでない' AS 理由, 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/drop-failed.sql" … 一時:="<一時フォルダのパス>" 結果=<JSON> 辞書=<JSON> 変更=<JSON> 前=<JSON> の形で実行する' AS 直し方, 2 AS 終了
      FROM v WHERE tmp = '' OR 余り OR EXISTS(SELECT 1 FROM 入 WHERE 道 IS NULL)
    UNION ALL SELECT 入.順 * 10, 道, 道 || ' を読めないか、JSON として解析できない(' || (SELECT 値 FROM 値 WHERE 名前 = 入.名 || 'の誤り') || ')', 'ファイルのパスと、権限と、JSON の形を確かめてから、もう一度実行する', 5
      FROM 入 WHERE 在るか(道) AND NOT EXISTS(SELECT 1 FROM 中 WHERE 中.名 = 入.名)
    UNION ALL SELECT 入.順 * 10 + 1, 道, 道 || ' が形のファイル ' || 形の名 || '.schema.json に合わない(' || (SELECT group_concat(value, ' / ') FROM 中, json_each(中.j) WHERE 中.名 = 入.名 || 'の外れ') || ')', '外れの行の直し方のとおりに JSON を直してから、もう一度実行する', 1
      FROM 入 WHERE 入.順 < 4 AND EXISTS(SELECT 1 FROM 中, json_each(中.j) WHERE 中.名 = 入.名 || 'の外れ')
    UNION ALL SELECT 35, tmp, tmp || ' に、変更の内容か試験の結果か辞書の案がない', 'スキルを最初から実行し直す', 5
      FROM v WHERE (SELECT count(*) FROM 中 WHERE 名 IN ('結果', '辞書', '変更')) < 3
    UNION ALL SELECT 41, 道, 道 || ' が形のファイル ' || 形の名 || '.schema.json に合わない(' || (SELECT group_concat(value, ' / ') FROM 中, json_each(中.j) WHERE 中.名 = '前の外れ') || ')', '外れの行の直し方のとおりに JSON を直してから、もう一度実行する', 1
      FROM 入 WHERE 入.順 = 4 AND EXISTS(SELECT 1 FROM 中, json_each(中.j) WHERE 中.名 = '前の外れ')
    UNION ALL SELECT 50, '辞書', '通らない項目に対応する辞書の案の項目がない', 'スキルを最初から実行し直す', 1 FROM v WHERE EXISTS(SELECT 1 FROM 通らない WHERE 項目 IS NULL)
  ) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身)
  AS SELECT '書く', json_array(json_object('先', rtrim(tmp, '/') || '/見送った項目.json', 'json', json_object('版', '1', '見送った項目', json((SELECT json_group_array(json(j)) FROM (SELECT j FROM 並び ORDER BY 組, i)))))) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} に書けない', '次', 'フォルダに書けるかを確かめてから、もう一度実行する', '終了', 5) FROM v;
