-- step 5-2 で、補った版の画面の見た目の現状調査結果.json が、元の結果から変わっていないところと、値の回数と出どころ、内容の番号と id、判定と見つかった値、測った画面と測れなかった画面と写真が合うことと、元の結果の JSON と HTML が書き換わっていないことを確かめ、外れを 1 件 1 行で出す(形、つながり、指紋の形は、決まり/調査の中身.sql と共通の 決まり/受け渡し.sql が確かめ、番号の付け直しだけを事実のプログラムが行う)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/補った版の確かめ.sql --事実 測定の事実.mjs 動作:=確かめる 結果:=<結果のフォルダ> 元:=<元の結果のフォルダ> 一時:=<一時フォルダ> プロジェクト:=<アプリのリポジトリ> 画面1:=<画面のパス> 画面2:=…
-- 終了コード: 0 はすべて合う。1 は外れ。2 は呼び出しの誤りか、読めない
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT v ->> '元' 元道, v ->> '結果' 結果, ifnull(v ->> '元', '') = '' OR ifnull(v ->> '結果', '') = '' OR ifnull(v ->> '一時', '') = '' OR ifnull(v ->> 'プロジェクト', '') = '' OR v ->> '余り' IS NOT NULL 誤 FROM (SELECT json_group_object(名前, 値) v FROM 値);
CREATE TABLE 読む AS SELECT v ->> '元' 元道, v ->> '結果' 結果, v ->> '一時' 一時, v ->> 'プロジェクト' 案件, v ->> 'スキルのフォルダ' スキル FROM (SELECT json_group_object(名前, 値) v FROM 値), 引 WHERE NOT 誤 AND v ->> '動作' = '確かめる';
-- 元の結果を先に読み、使えるときだけ補った版を読む
CREATE TABLE 元読 AS SELECT 決まりの結果(スキル || '/scripts/決まり/調査の中身.sql', json_object('元', json_object('値', 元道), 'スキルのフォルダ', json_object('値', スキル)), NULL) ->> '$.出す物.中' v FROM 読む;
CREATE TABLE 結果読 AS SELECT 決まりの結果(スキル || '/scripts/決まり/調査の中身.sql', json_object('結果', json_object('値', 結果), 'プロジェクト', json_object('値', 案件), 'スキルのフォルダ', json_object('値', スキル)), NULL) ->> '$.出す物.中' v FROM 読む, 元読 WHERE v ->> '理由' IS NULL;
CREATE TABLE 止 AS SELECT v ->> '種' 種, v ->> '理由' 理由, v ->> '次' 次, v -> '行' 行 FROM (SELECT 1 順, v FROM 元読 UNION ALL SELECT 2, v FROM 結果読) WHERE v ->> '理由' IS NOT NULL ORDER BY 順 LIMIT 1;
CREATE TABLE 版 AS SELECT n.v -> '戻した形' 新, o.v -> '戻した形' 元, n.v -> '中身' 新中身, o.v -> '中身' 元中身, iif(フォルダか(案件), n.v -> '引用の外れ', json_array('基準フォルダ ' || 案件 || ' がない。直し方: フォルダのパスを直す')) 引用の外れ FROM 結果読 n, 元読 o, 読む WHERE NOT EXISTS(SELECT 1 FROM 止);
CREATE TABLE 指紋 AS SELECT 決まりの結果(スキル || '/../共通/scripts/決まり/受け渡し.sql', json_object('形', json_object('値', 道(スキル, 'references/元の結果の指紋.schema.json')), '道', json_object('値', 道(一時, '元の結果の指紋.json'))), NULL) v FROM 読む WHERE NOT EXISTS(SELECT 1 FROM 止 WHERE 種 IN ('止まる', '読めない'));
CREATE TABLE 新値 AS SELECT c.id 群, c.key 類, e.key i, e.value v, e.value ->> 'id' id, e.value ->> '内容の番号' 番, '/値/' || c.key || '/' || e.key || '(' || (e.value ->> 'id') || ')' 所, ifnull(e.value -> '出どころ', '["ファイル"]') 源, json_array_length(e.value, '$.出現') 出, (SELECT CAST(total(value ->> '当たった要素の数') AS INTEGER) FROM json_each(e.value, '$.画面で測った')) 測 FROM 版, json_each(新, '$.値') c, json_each(c.value) e;
CREATE TABLE 元値 AS SELECT c.key 類, e.value v, e.value ->> 'id' id FROM 版, json_each(元, '$.値') c, json_each(c.value) e;
CREATE UNIQUE INDEX 元値の鍵 ON 元値(類, id);
CREATE INDEX 新値の鍵 ON 新値(id);
CREATE TABLE 使い AS SELECT n.key i, '/値の使いみちごとの見つかり方/' || (n.value ->> '$.値の使いみち.トークンの名前') 所, n.value ->> '判定' 判, o.value ->> '判定' 元判, substr(n.value ->> '判定', 1, 6) = '画面で測った' 測, EXISTS(SELECT 1 FROM json_each(n.value, '$.見つかった値') w WHERE json_array_length(w.value, '$.画面で測った') > 0) 値有
  FROM 版, json_each(新, '$.値の使いみちごとの見つかり方') n LEFT JOIN json_each(元, '$.値の使いみちごとの見つかり方') o ON o.value ->> '$.値の使いみち.トークンの名前' = n.value ->> '$.値の使いみち.トークンの名前';
CREATE TABLE 撮 AS SELECT key i, value ->> '画面のパス' p, value ->> '写真' 写真, value ->> '測った要素の数' n FROM 版, json_each(新, '$.画面の測定.測った画面');
-- 列 a、b、c は、行を出す順
CREATE TABLE 外れ AS SELECT 0 a, -1 b, 0 c, 理由 t FROM 止 WHERE 種 IN ('古い', '形')
  UNION ALL SELECT 0, key, 0, value FROM 止, json_each(行) WHERE 種 IN ('古い', '形')
  UNION ALL SELECT 0, key, 0, value FROM 版, json_each(引用の外れ)
  UNION ALL SELECT 0, 1000000000, 0, '/引用の一覧 の先頭が、元の結果の引用の一覧と違う。直し方: step 5-1 を実行し直す' FROM 版 WHERE EXISTS(SELECT 1 FROM json_each(元中身, '$.引用の一覧') x LEFT JOIN json_each(新中身, '$.引用の一覧') y ON y.key = x.key WHERE x.value IS NOT y.value)
  UNION ALL SELECT 1, 0, 0, '欄「画面の測定」がない。直し方: step 5-1 を実行し直す' FROM 版 WHERE 新 -> '画面の測定' IS NULL
  UNION ALL SELECT 2, key, 0, '/' || value || ' が元の結果と違う。直し方: 元の結果の値のまま写す' FROM 版, json_each('["調べた範囲","CSS変数","部品","クラス","組","外部","文書の候補","保留","部品のまとまり"]') WHERE 新 -> value IS NOT 元 -> value
  UNION ALL SELECT 4, 元値.rowid, 0, '/値/' || 類 || ' から、元の値 ' || id || ' が消えた' FROM 元値 WHERE NOT EXISTS(SELECT 1 FROM 新値 WHERE 新値.id = 元値.id AND 新値.類 = 元値.類)
  UNION ALL SELECT 5, i, 0, 所 || CASE WHEN 元判 IS NULL THEN ' が元の結果にない' WHEN NOT 測 THEN ' の判定が元の結果と違う' WHEN 元判 <> '案件の中で決まっていない' THEN ' の判定が「' || 判 || '」だが、元の判定は「' || 元判 || '」である。直し方: 元が「案件の中で決まっていない」の使いみちだけを変える' ELSE ' の判定が「' || 判 || '」だが、画面で測った見つかった値がない' END FROM 使い
    WHERE 元判 IS NULL OR iif(測, 元判 <> '案件の中で決まっていない' OR NOT 値有, 判 <> 元判)
  UNION ALL SELECT 6, 0, 0, '/値の使いみちごとの見つかり方 の件数が元の結果と違う' FROM 版 WHERE json_array_length(新, '$.値の使いみちごとの見つかり方') <> json_array_length(元, '$.値の使いみちごとの見つかり方')
  UNION ALL SELECT 7, 0, 0, '/画面の測定 の id か内容の番号が、中身から作った番号と違う。直し方: step 5-1 を実行し直す' FROM 版 WHERE 新中身 -> '$.画面の測定' IS NOT (SELECT json(中身) FROM ファイル WHERE 名前 = '番号つきの測定') AND 新中身 -> '$.画面の測定' IS NOT NULL
  UNION ALL SELECT 8, 順, 0, '画面 ' || 値 || ' が、測った画面と測れなかった画面に合わせて ' || n || ' 回ある(1 回であるはず)' FROM (SELECT 値.rowid 順, 値, (SELECT count(*) FROM json_each(json_array(新 -> '$.画面の測定.測った画面', 新 -> '$.画面の測定.測れなかった画面')) x, json_each(x.value) y WHERE y.value ->> '画面のパス' = 値) n FROM 値, 版 WHERE regexp('^画面\d+$', 名前)) WHERE n <> 1
  UNION ALL SELECT 9, i, 0, p || ' の写真 ' || 写真 || ' がない' FROM 撮, 引 WHERE NOT 在るか(つなぐ(結果, 写真))
  UNION ALL SELECT 9, i, 1, p || ' の測った要素の数が 0 である' FROM 撮 WHERE n < 1;
INSERT INTO 外れ SELECT 3, 群, i * 10 + f.key, 所 || f.value FROM (SELECT *, row_number() OVER (PARTITION BY id ORDER BY 群, i) 重, row_number() OVER (PARTITION BY 類, 番 ORDER BY i) 番重 FROM 新値) n LEFT JOIN 元値 o USING (類, id), json_each(json_array(
  iif(n.v ->> '回数' <> 出 + 測, ' の回数 ' || (n.v ->> '回数') || ' が、出現の件数 ' || 出 || ' と画面で測った要素の数 ' || 測 || ' の和と違う', NULL),
  iif((instr(源, '"ファイル"') > 0) <> (出 > 0), ' の出どころの「ファイル」と出現の有無が合わない', NULL),
  iif((instr(源, '"画面で測った"') > 0) <> (ifnull(json_array_length(n.v, '$.画面で測った'), 0) > 0), ' の出どころの「画面で測った」と画面で測った欄の有無が合わない', NULL),
  iif(番 <> 'v-' || substr(sha256(刈る(NFC(類)) || char(10) || 刈る(NFC(n.v ->> '値'))), 1, 16), ' の内容の番号が、分類と値から作った番号と違う', NULL),
  iif(重 > 1, ' の id が重なる', NULL), iif(番重 > 1, ' の内容の番号が同じ分類の中で重なる', NULL),
  iif((n.v ->> '値', 番, n.v -> '出現') <> (o.v ->> '値', o.v ->> '内容の番号', o.v -> '出現'), ' の元の値(値、内容の番号、出現)が書き換わっている', NULL))) f WHERE f.value IS NOT NULL;
-- 欄「画面の測定」がないときは、中身の外れを、その 1 件だけにする
DELETE FROM 外れ WHERE a > 1 AND EXISTS(SELECT 1 FROM 外れ WHERE a = 1);
INSERT INTO 外れ SELECT 10, 0, 0, '元の結果の ' || upper(key) || ' が書き換わっている。直し方: 元の結果のフォルダには書かない' FROM 引, 指紋, json_each(指紋.v, '$.出す物.中身') WHERE key IN ('json', 'html') AND value IS NOT NULL AND value IS NOT ハッシュ(つなぐ(元道, '画面の見た目の現状調査結果.' || key))
  UNION ALL SELECT 11, 0, 0, '結果のフォルダが元の結果のフォルダと同じである。直し方: 新しい日時のフォルダに書く' FROM 引 WHERE 解く(結果) = 解く(元道);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/補った版の確かめ.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/補った版の確かめ.sql" --事実 測定の事実.mjs 動作:=確かめる 結果:="<結果のフォルダ>" 元:="<元の結果のフォルダ>" 一時:="<一時フォルダのパス>" プロジェクト:="<アプリのリポジトリ>" 画面1:="<画面のパス>" 画面2:="<画面のパス>"… の形で、もう一度実行する。', 2 FROM 引 WHERE 誤
  UNION ALL SELECT '調査結果', 理由, 次, 2 FROM 止 WHERE 種 IN ('止まる', '読めない')
  UNION ALL SELECT '指紋', v ->> '$.問題[0].理由', v ->> '$.問題[0].直し方', 2 FROM 指紋 WHERE v ->> '$.問題[0].理由' IS NOT NULL
  UNION ALL SELECT '補った版', group_concat(t, char(10) ORDER BY a, b, c) || char(10) || '理由: 補った版が確かめに外れた(' || count(*) || ' 件。上の行)。' || char(10) || 'ユーザーが次にすること: 上の行が挙げる欄を確かめてから、もう一度依頼する。補った版は、新しい日時のフォルダに作り直される。', NULL, 1 FROM 外れ HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '終了', 0;
