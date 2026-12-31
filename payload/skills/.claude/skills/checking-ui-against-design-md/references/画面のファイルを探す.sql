-- ほかの決まりが「-- 先に:」で読む部品。フォルダの下の画面のファイルを探す(共通の設定の JSON の ../共通/assets/画面のファイルの書き方.json の拡張子と名前の形を使う)
-- 使う決まりは、このあとに表「始め」(道)と表「飛ばす」(名)を作り、ビュー「歩いた」(道, 名, 拡張子, 秘密)を読む。呼ぶ側が読んだ名前の配列(ファイル の「名」)を扱う決まりは、ビュー「選んだ」(番)と「名の行」(番, 名, 秘密)を読む
CREATE TABLE 書き方 AS SELECT 全文((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/assets/画面のファイルの書き方.json') AS j;
CREATE TABLE 拡張 AS SELECT DISTINCT lower(e.value) AS 名 FROM 書き方, json_each(j, '$."画面のファイルの拡張子"') k, json_each(k.value) e;
-- 依存と作った物のフォルダと、このスキルと前のスキルが結果を書くフォルダ。名前の一覧で飛ばし、名前の形(前方一致など)では飛ばさない
CREATE TABLE 作った物 AS SELECT value AS 名 FROM 書き方, json_each(j, '$."依存と作った物のフォルダ"') UNION SELECT value FROM json_each('["ui-check-results","design-inventory-results","design-decision-results","design-system-results"]');
-- リンクはたどらない
CREATE VIEW 歩き AS WITH RECURSIVE w(道, 名, 夾) AS (SELECT 道, '', 1 FROM 始め UNION ALL SELECT rtrim(w.道, '/') || '/' || e.value, e.value, フォルダか(rtrim(w.道, '/') || '/' || e.value) FROM w, json_each(一覧(w.道, 0)) e WHERE w.夾 AND w.名 NOT IN (SELECT 名 FROM 飛ばす) AND NOT リンクか(rtrim(w.道, '/') || '/' || e.value)) SELECT * FROM w;
-- 秘密の情報のファイル(.env で始まる物、鍵、認証の情報)は、読まない。名前の形はここだけに持つ。小 が 1 の式は、大文字を小文字にした名前に当てる
CREATE TABLE 秘密の形(式 TEXT, 小 INTEGER);
INSERT INTO 秘密の形 VALUES ('^\.env|^id_(rsa|ed25519|ecdsa|dsa)', 0), ('\.(pem|key|p12|pfx)$|^credentials', 1);
CREATE VIEW 歩いた AS SELECT 道, 名, ifnull(lower(分ける(名, '^.+(\.[^.]*)$') ->> '$[1]'), '') AS 拡張子, EXISTS (SELECT 1 FROM 秘密の形 WHERE regexp(式, iif(小, lower(名), 名))) AS 秘密 FROM 歩き WHERE NOT 夾 AND ファイルか(道);
-- 名の行と名の形は、ファイルが多いときに同じ計算を繰り返さないため、表にする
CREATE TABLE 名の行 AS SELECT e.key AS 番, e.value AS 名, EXISTS (SELECT 1 FROM 秘密の形 WHERE regexp(式, iif(小, lower(e.value), e.value))) AS 秘密 FROM ファイル, json_each(ファイル.中身) e WHERE ファイル.名前 = '名';
-- list-ui-files.js の画面のファイル。秘密の名前を外し、値を決める設定のファイルの名前の形か、拡張子で選ぶ。.json は、名前に token か theme を持つ物だけ
-- 拡張子は、改行を持つ名前でも取り、大文字は小文字にする(K の形のケルビンの字 U+212A も k にする)
CREATE TABLE 名の形 AS SELECT r.value AS 式 FROM 書き方, json_each(j, '$."値を決める設定のファイルの名前の形"') r;
CREATE VIEW 選んだ AS SELECT 番 FROM (SELECT 番, 名, ifnull(分ける(lower(replace(名, char(8490), 'k')), '^[\s\S]+(\.[^.]*)$') ->> '$[1]', '') AS 拡張子 FROM 名の行 WHERE NOT 秘密)
  WHERE (EXISTS (SELECT 1 FROM 名の形 WHERE regexp(式, 名))
    OR iif(拡張子 = '.json', regexp('token|theme', lower(名)), 拡張子 IN (SELECT 名 FROM 拡張)));
