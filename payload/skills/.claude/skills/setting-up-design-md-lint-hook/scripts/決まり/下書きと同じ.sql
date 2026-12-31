-- 目的: プロジェクトに書いたファイルが、書く中身のフォルダの下書きと 1 字も違わないかを確かめる
-- 使い方: node ../共通/scripts/shared/確かめる.mjs 決まり/下書きと同じ.sql 下書き:=<書く中身のフォルダ> 先:=<プロジェクトのフォルダ>
-- 終了: 0 は全部同じ。1 は、ないか中身が違うファイルがあるか、読めない。2 は引数の誤り。5 は下書きが 0 件
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES('下書き', '引数が 2 つない。', '書く中身のフォルダとプロジェクトのフォルダを渡す。'), ('先', '引数が 2 つない。', '書く中身のフォルダとプロジェクトのフォルダを渡す。');
CREATE TABLE 対 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '下書き') d, (SELECT 値 FROM 値 WHERE 名前 = '先') p;
CREATE TABLE 下書き AS SELECT j.value rel, rtrim(d, '/') || '/' || j.value a, rtrim(p, '/') || '/' || j.value b
  FROM 対, json_each(CASE WHEN フォルダか(d) THEN 一覧(d, 1) ELSE '[]' END) j
  WHERE p <> '' AND ファイルか(rtrim(d, '/') || '/' || j.value) AND NOT リンクか(rtrim(d, '/') || '/' || j.value);
CREATE TABLE 違う AS SELECT rel, b FROM 下書き WHERE ハッシュ(b) IS NULL OR ハッシュ(a) IS NULL OR ハッシュ(a) <> ハッシュ(b);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 2 つない', '書く中身のフォルダとプロジェクトのフォルダを渡す', 2 FROM 対 WHERE p = ''
  UNION ALL SELECT d, '処理の途中で止まった(' || d || ' がフォルダでないか、ない)', '一時フォルダとプロジェクトのフォルダを読めるかを確かめてから、もう一度実行する', 1 FROM 対 WHERE p <> '' AND NOT フォルダか(d)
  UNION ALL SELECT d, d || ' に下書きがない', 'スキルをもう一度最初から実行する', 5 FROM 対 WHERE p <> '' AND フォルダか(d) AND NOT EXISTS(SELECT 1 FROM 下書き)
  UNION ALL SELECT p, '書いたファイルが下書きと違う(' || (SELECT group_concat(b, '、') FROM (SELECT b FROM 違う ORDER BY rel)) || ')',
    '挙がったファイルに書けるかと、ファイルを書いた直後に中身を変える hook がないかを確かめてから、もう一度実行する', 1 FROM 対 WHERE EXISTS(SELECT 1 FROM 違う);
