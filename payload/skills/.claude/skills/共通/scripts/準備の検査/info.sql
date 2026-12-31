-- info <準備情報.json>: 準備情報が references/準備情報.schema.json の形に合い、画面の部品.components の name が 5 つの種類を持ち、画面の言語が BCP 47 の語で、configSpec がその locale を持ち、
-- データ.db の checkColumn が「<表>: <文字の列>」の形で、marker が E2E- で始まり、どの文字列の値も「<…>」の雛形の字のままでない。形の外れがあるときは、形の外れだけを出す
-- 先に: 前.sql
-- 後に: 後.sql
CREATE VIEW 確かめ AS SELECT 'info' AS 名, '上の行が挙げた info/準備情報.json の欄を、リファレンス「準備情報の雛形」の形に合わせて直す' AS 直し方;
INSERT INTO 誤り SELECT 0, 'info <準備情報.json>。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 WHERE ifnull((SELECT v FROM 引数 WHERE i = 0), '') = '';
INSERT INTO 読む(道) SELECT v FROM 引数 WHERE i = 0;
INSERT INTO 誤り SELECT 1, 道 || ': JSON でない。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 FROM 読む WHERE 字 IS NOT NULL AND j IS NULL;
-- 形の外れは、前の版が空の字で書いた値では止まらないように、埋めてから確かめる。読めないファイルと JSON でないファイルは確かめない
CREATE TABLE 埋 AS SELECT 決まりの結果(道(スキルのフォルダ(), '../共通/scripts/決まり/空の字を埋める.sql'),
    json_object('準備情報', json_object('中身', json(j)), '形', json_object('中身', json(全文(道(スキルのフォルダ(), 'references/準備情報.schema.json'))))), NULL) -> '$."出す物"."埋め方".data' AS 値 FROM 読む WHERE j IS NOT NULL;
CREATE TABLE 形 AS SELECT 決まりの結果(道(スキルのフォルダ(), 'scripts/決まり/準備情報の決まり.sql'), json_object('準備情報', json_object('中身', json(値))), NULL) -> '$."出す物"' AS r FROM 埋;
-- 形の確かめを流せないとき(Ajv 一式を読めないなど)は、その文で投げ、書き出す.mjs が終了コード 2 で止まる
CREATE TABLE 投げる(文 TEXT);
CREATE TRIGGER 投げ BEFORE INSERT ON 投げる BEGIN SELECT RAISE(ABORT, NEW.文); END;
INSERT INTO 投げる SELECT r ->> '$."流せない"' FROM 形 WHERE r ->> '$."流せない"' IS NOT NULL;
INSERT INTO 外れ SELECT 道 || ': ' || x.value FROM 読む, 形, json_each(r, '$."外れ"') x ORDER BY x.key;
CREATE TABLE 欄 AS SELECT j, j ->> '$.categories."画面".language.locale.value' AS 語, j ->> '$.categories."画面".language.configSpec.value' AS 設, j ->> '$.categories."データ".db.checkColumn.value' AS 列, j ->> '$.categories."データ".db.marker.value' AS 印 FROM 読む WHERE j IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 外れ);
INSERT INTO 外れ SELECT '画面の部品.components に、name が「' || k.value || '」を持つ行がない' FROM 欄, json_each('["マウスを重ねると出る操作","確認のダイアログ","遅れて出る表示","表示し終わったことの見分け方","一覧を絞り込む操作"]') k
  WHERE NOT EXISTS (SELECT 1 FROM json_each(j, '$.categories."画面の部品".components') x WHERE instr(x.value ->> '$.name', k.value)) ORDER BY k.key;
INSERT INTO 外れ SELECT CASE WHEN NOT regexp('^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$', 語) THEN '画面.language.locale が「' || 語 || '」で、ja-JP のような BCP 47 の語でない' WHEN NOT instr(設, 'locale: ''' || 語 || '''') THEN '画面.language.configSpec が、locale: ''' || 語 || ''' を持たない' END AS 文 FROM 欄 WHERE 文 IS NOT NULL;
INSERT INTO 外れ SELECT 'データ.db.checkColumn が「' || 列 || '」で、「<表>: <文字の列>」の形でない' FROM 欄 WHERE NOT regexp('^[^:\s][^:]*:\s*\S', 列);
INSERT INTO 外れ SELECT 'データ.db.marker が「' || 印 || '」で、E2E- で始まらない' FROM 欄 WHERE substr(印, 1, 4) <> 'E2E-';
-- 雛形の字は、値の全体(囲む ` を外す)が「<…>」で、「</」を持たず、引用符の外の中身が日本語の字を持つもの
CREATE TABLE 木 AS SELECT t.id, t.parent, t.key, t.type, t.atom FROM 欄, json_tree(j) t;
CREATE INDEX 木の親 ON 木(parent);
INSERT INTO 外れ SELECT 道 || ': 中身が「<…>」のまま' FROM (
  WITH RECURSIVE 道筋(id, 道, type, atom) AS (SELECT id, '$', type, atom FROM 木 WHERE parent IS NULL UNION ALL SELECT k.id, 道 || iif(p.type = 'array', '[' || k.key || ']', '.' || k.key), k.type, k.atom FROM 道筋 p JOIN 木 k ON k.parent = p.id)
  SELECT id, 道, 刈る(iif(regexp('^`(.*)`$', 刈る(atom)), substr(刈る(atom), 2, length(刈る(atom)) - 2), atom)) AS s FROM 道筋 WHERE type = 'text' AND instr(atom, '<'))
  WHERE regexp('^<[\s\S]*>$', s) AND NOT instr(s, '</') AND regexp('[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]', (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(substr(s, 2, length(s) - 2), '"[^"]*"|''[^'']*''')))) ORDER BY id;
