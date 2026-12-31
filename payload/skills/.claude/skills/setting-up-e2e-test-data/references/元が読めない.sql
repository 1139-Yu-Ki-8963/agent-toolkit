-- place の元のテストケースの JSON と、matching の前の写しと元の JSON を読めないときの、止まる理由と直し方と終了コードを決める。test-data.mjs の place と matching が judgeSync で読む
-- 入力: 誤り = 読み取りの文、突き合わせのe2e = matching のときだけ渡す e2e のフォルダのパス
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('誤り');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', a.値,
    CASE WHEN e.値 IS NULL THEN 'テストケースの JSON のパスを直して実行し直す' ELSE e.値 || '/ の読み取りの権限と、ファイルの中身を確かめてから、もう一度依頼する' END,
    CASE WHEN e.値 IS NULL THEN 2 ELSE 1 END
  FROM 値 a LEFT JOIN 値 e ON e.名前 = '突き合わせのe2e' WHERE a.名前 = '誤り';
