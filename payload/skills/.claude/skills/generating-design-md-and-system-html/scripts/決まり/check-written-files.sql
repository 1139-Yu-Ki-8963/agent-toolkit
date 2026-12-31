-- 目的: 書いた DESIGN.md を確かめる。ファイルを書くツールに掛かる hook は、スクリプトが書くファイルには動かないので、hook の検査 checkLinks(.md のリンク先のファイルがある)と checkBannedWords(.md が禁止語の辞書の語を持たない)と同じ中身を確かめる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/check-written-files.sql --事実 tool-facts.mjs 書いた:="<書いたファイルのパス>"。環境変数 TEXTLINT_JS(textlint.js のパス)と TEXTLINT_DIR(.textlintrc.json と ai-words-dict.json のフォルダ)を決めないときは、禁止語の確かめを飛ばし、理由を出す
-- 書くもの: なし(標準出力に「書いたファイルの確かめ:」と「禁止語の確かめ:」の 2 行)
-- 終了コード: 0 は合格(禁止語の確かめを飛ばしたときも 0)。1 は合わない。2 は呼び出しの誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数(f) AS SELECT ifnull((SELECT つなぐ('', 値) FROM 値 WHERE 名前 = '書いた' AND 値 <> ''), '');
-- Markdown のリンクの先のうち、「#」の後ろを除いて、空と URL と絶対パスを除いた物。%XX は字に戻す(区切りの字の %XX は、そのまま残す)。
CREATE TABLE 先(i INTEGER, 元 TEXT, 道 TEXT, 残り TEXT);
INSERT INTO 先 SELECT key, value, substr(value, 1, instr(value || '#', '#') - 1), substr(value, 1, instr(value || '#', '#') - 1)
  FROM 引数, json_each(全部の語('\[[^\]]*\]\(([^)\s]+)\)', 全文(f))) WHERE f GLOB '*.md' AND 在るか(f);
DELETE FROM 先 WHERE 道 = '' OR 道 GLOB '/*' OR regexp('^[A-Za-z]+:', 道);
UPDATE 先 SET 道 = (WITH RECURSIVE d(n, s) AS (SELECT 0, 残り UNION ALL SELECT n + 1, replace(s, w.value, CAST(unhex(replace(w.value, '%', '')) AS TEXT)) FROM d, json_each(全部の語('((?:%(?!2[346BbCcFf]|3[ABDFabdf]|40)[0-9A-Fa-f]{2})+)', 残り)) w WHERE w.key = d.n)
  SELECT s FROM d ORDER BY n DESC LIMIT 1) WHERE 道 LIKE '%\%%' ESCAPE '\';
CREATE VIEW 切れた(i, 元) AS SELECT i, 元 FROM 先, 引数 WHERE NOT 在るか(つなぐ(親(f), 道));
CREATE VIEW 飛ばす(理由) AS SELECT CASE
    WHEN js = '' THEN '環境変数 TEXTLINT_JS(textlint.js のパス)を決めていない'
    WHEN dir = '' THEN '環境変数 TEXTLINT_DIR(.textlintrc.json と ai-words-dict.json を置くフォルダ)を決めていない'
    WHEN NOT 在るか(js) THEN 'textlint がない(' || js || ')'
    WHEN NOT 在るか(道(dir, '.textlintrc.json')) THEN '.textlintrc.json がない(' || 道(dir, '.textlintrc.json') || ')'
    WHEN NOT 在るか(道(dir, 'ai-words-dict.json')) THEN '禁止語の辞書がない(' || 道(dir, 'ai-words-dict.json') || ')' END
  FROM (SELECT json_extract(中身, '$.js') AS js, json_extract(中身, '$.dir') AS dir FROM ファイル WHERE 名前 = '禁止語の道具');
CREATE VIEW 外れ(順, t) AS
  SELECT 0, '書く先のファイルがある」に合わない(ファイルがない)' FROM 引数 WHERE NOT 在るか(f)
  UNION ALL SELECT 1, 'checkLinks」に合わない(リンク先のファイルがない: ' || (SELECT group_concat(元, '、' ORDER BY i) FROM 切れた) || ')' WHERE EXISTS(SELECT 1 FROM 切れた)
  UNION ALL SELECT 2, 'checkBannedWords」に合わない(' || (SELECT group_concat(value, ' / ' ORDER BY key) FROM json_each(分ける(json_extract(中身, '$.出力'), '\n')) WHERE key < 3) || ')'
    FROM ファイル WHERE 名前 = '禁止語' AND json_extract(中身, '$.終了') <> 0 AND json_extract(中身, '$.出力') <> '';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '書いたファイルのパスが渡されていない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/check-written-files.sql" --事実 tool-facts.mjs 書いた:="<書いたファイルのパス>" の形で、もう一度実行する。', 2 FROM 引数 WHERE f = ''
  UNION ALL SELECT 'ファイル', (SELECT group_concat(f || ' の検査「' || t, '。' ORDER BY 順) FROM 外れ) || '。', '指摘のファイルのパスと検査の名前を、スキルを直す人に伝え、スキルを直してから、もう一度実行する。', 1 FROM 引数 WHERE f <> '' AND EXISTS(SELECT 1 FROM 外れ);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('書いたファイルの確かめ: 合格(1 ファイル)', '禁止語の確かめ: ' || CASE
    WHEN f NOT GLOB '*.md' THEN '対象なし(.md のファイルがない)' WHEN 理由 IS NOT NULL THEN '飛ばした(' || 理由 || ')' ELSE '通った' END) FROM 引数, 飛ばす;
