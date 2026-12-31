-- 使い方: node ../共通/scripts/shared/確かめる.mjs 決まり/check-html-written.sql ファイル:=<シナリオの HTML のパス>
-- シナリオの HTML が、書く先にあり、HTML の文書の宣言(大文字小文字を区別せずに「<!doctype html」)で始まることを確かめる
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', 'ファイルのパスがない', 'ファイル:=<シナリオの HTML のパス> を渡す', 2 WHERE ifnull((SELECT 値 FROM 値 WHERE 名前 = 'ファイル'), '') = ''
  UNION ALL SELECT 値, '読めない', 'step 5-5 のスクリプトが HTML を書いたかと、出力先のフォルダの権限を確かめてから、もう一度実行する', 1 FROM 値 WHERE 名前 = 'ファイル' AND 値 <> '' AND 全文(値) IS NULL
  UNION ALL SELECT 値, '空か、HTML の文書の宣言で始まらない', 'シナリオの JSON の形を確かめてから、step 5-5 をもう一度実行する', 1 FROM 値 WHERE 名前 = 'ファイル' AND 全文(値) IS NOT NULL AND NOT regexp('^\s*<![Dd][Oo][Cc][Tt][Yy][Pp][Ee] [Hh][Tt][Mm][Ll]', 全文(値));
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('ファイル');
