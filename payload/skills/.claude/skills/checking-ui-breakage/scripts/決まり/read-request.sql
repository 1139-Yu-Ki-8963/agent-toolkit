-- 後に: request-values.sql
-- 後に: facts-common.sql
-- 依頼の文の写し request.txt と、AI が項目ごとに依頼の文の引用を書いた request.json から、引用が依頼の文にあるかを確かめ、引用から値を取り出して confirmed-request.json を書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/read-request.sql tmp:=<一時フォルダ>
-- 書く: <一時フォルダ>/confirmed-request.json(書かれていない項目は「ない」。range は「点検用のデータと切り替えだけ」か「すべての流れ」。finish は、依頼の文が語「修正まで」を持つときだけ「修正まで」)と、空のフォルダ write/(後の step が、書く前に比べる中身を置く)
-- 終了: 0 は合格、1 は外れ(「外れ:」の行)、6 は止まる(2 回直しても外れた「止まる:」か、「決まらない:」)、2 は引数の誤りか、request.txt を読めない
-- 消してよい: {"フォルダ": "{tmp}/attempts", "名前": "request"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 一時(d) AS SELECT rtrim(値, '/') FROM 値 WHERE 名前 = 'tmp' AND 値 <> '' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE VIEW 記入(種類, 道, 基準, tmp) AS SELECT 'request', d || '/request.json', '', d FROM 一時;
CREATE VIEW 依頼(t) AS SELECT 全文(d || '/request.txt') FROM 一時;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '依頼を読み取れない(引数が tmp:=<一時フォルダ> の形でない)', 'step の引数の形を確かめてから、もう一度実行する。', 2 WHERE NOT EXISTS (SELECT 1 FROM 一時)
  UNION ALL SELECT 'request.txt', '依頼を読み取れない(request.txt を読めない(' || d || '/request.txt))', '一時フォルダに request.txt があり、読めるかを確かめてから、もう一度実行する。', 2 FROM 依頼, 一時 WHERE t IS NULL
  UNION ALL SELECT 'request.json', '依頼を読み取れない(' || 理由 || ')', '理由が挙げたことを確かめてから、もう一度実行する。', 2 FROM 確かめられない WHERE (SELECT j FROM 記入の中身) IS NOT NULL;
CREATE TABLE 欄(n INTEGER PRIMARY KEY, k TEXT, ない理由 TEXT);
INSERT INTO 欄(k, ない理由) VALUES ('target', 'パスの形(「/」か拡張子を持つ語)の語がない'), ('writeTo', 'パスの形(「/」か拡張子を持つ語)の語がない'), ('devUrl', 'http か https の URL がない'), ('scope', '範囲の文字がない'), ('normalWidth', '「<数>px」の形の数がない'), ('wideWidth', '「<数>px」の形の数がない');
CREATE VIEW 引用(k, q) AS SELECT k, j ->> ('$.' || k || '.quote') FROM 欄, 記入の中身 WHERE 形 ->> '$.code' = 0 AND json_type(j, '$.' || k) = 'object';
CREATE VIEW 値取り(k, v) AS SELECT k, CASE k WHEN 'devUrl' THEN URL WHEN 'scope' THEN 範囲 WHEN 'normalWidth' THEN 幅 WHEN 'wideWidth' THEN 幅 ELSE 道 END FROM 取り出し;
CREATE VIEW 追加の外れ(順, 道, 理由) AS
  SELECT n, iif(k = 'writeTo' AND 理由 LIKE 'フォルダのパスでない%', k, k || '.quote'), 理由 FROM (SELECT n, k, CASE
    WHEN instr(t, q) = 0 THEN '引用「' || q || '」が依頼の文(request.txt)にない'
    WHEN COALESCE(v, '') = '' THEN '引用から値を取り出せない(' || ない理由 || ')'
    WHEN k IN ('normalWidth', 'wideWidth') AND v < 320 THEN '幅 ' || v || ' は 320 以上の整数でない'
    WHEN k = 'writeTo' AND regexp('[^.]\.[A-Za-z0-9]{1,5}$', 名前(rtrim(v, '/'))) THEN 'フォルダのパスでない(' || v || ')。書く先は、フォルダのパスを書く' END AS 理由
    FROM 欄 JOIN 引用 USING (k) JOIN 値取り USING (k), 依頼) WHERE 理由 IS NOT NULL
  UNION ALL SELECT 9, 'noReport.quote', '引用「' || q || '」が依頼の文(request.txt)にない' FROM (SELECT j ->> '$.noReport.quote' AS q FROM 記入の中身 WHERE j ->> '$.noReport.answer' = 'はい'), 依頼 WHERE instr(t, q) = 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT 'フォルダ', json_array(d || '/write') FROM 一時
  UNION ALL SELECT '書く', json_array(json(j)) FROM 回数を書く
  UNION ALL SELECT '書く', json_array(json_object('先', d || '/confirmed-request.json', 'json', json(json_patch((SELECT json_group_object(k, COALESCE(v, 'ない') ORDER BY n) FROM 欄 LEFT JOIN 値取り USING (k)),
    json_object('range', iif(j ->> '$.noReport.answer' = 'はい', '点検用のデータと切り替えだけ', 'すべての流れ'), 'finish', iif(instr(t, '修正まで'), '修正まで', '報告まで')))))) FROM 一時, 記入の中身, 依頼, 判定 WHERE 結果 = '合格'
  UNION ALL SELECT '書けない', json_object('理由', '依頼を読み取れない({先} を書けない)', '次', 'OS の一時フォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '消す', json_array(p) FROM 回数の道, 判定 WHERE 結果 = '合格'
  UNION ALL SELECT '表示', iif(結果 = '合格', json_array('書いた: ' || d || '/confirmed-request.json'), (SELECT json_group_array(iif(n = 1000000, '止まる' || substr(行, 5), 行) ORDER BY n) FROM 確かめの行)) FROM 判定, 一時
  UNION ALL SELECT '終了', iif(結果 = '外れ', 1, 6) FROM 判定 WHERE 結果 <> '合格';
