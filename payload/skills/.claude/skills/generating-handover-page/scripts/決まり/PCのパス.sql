-- 決まりが先に読む共通の決まり。表 文(s) の字のうち、作った人の PC にしかないパスを持つ字を、ビュー PCのパスがある(s) に並べる
-- 2 つ以上の step が使う理由: 書く前と書いたあとの確かめ
CREATE TABLE 文(s TEXT PRIMARY KEY);
-- http と https の URL の中の文字と、チルダとスラッシュで始まるパス(利用者の名前を含まない。パスに使う文字(ひらがなを除く)だけ)は、PC のパスと判定しないので、先に取り除く。
-- ホーム、一時フォルダ、Windows のドライブ(区切りは \ と / の両方)は、受け取る人が開けず、利用者の名前も含む
CREATE VIEW 除いた(s, t) AS SELECT s, (SELECT group_concat(b.value, '' ORDER BY a.key, b.key) FROM json_each(分ける(s, 'https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&''()*+,;=%]+')) a, json_each(分ける(a.value, '~\/(?:(?!\p{Script=Hiragana})[\p{L}\p{M}\p{N}._\-/])*')) b) FROM 文;
CREATE VIEW PCのパスがある AS SELECT s FROM 除いた WHERE regexp('\/Users\/|\/home\/|(?<![A-Za-z])[A-Za-z]:[\\/]|~\\|\/tmp\/|\/private\/var\/|\/var\/folders\/', t);
