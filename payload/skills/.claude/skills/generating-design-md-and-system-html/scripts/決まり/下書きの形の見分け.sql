-- 既にある DESIGN.md が、前の版の形、front matter のトークンの形、文章の形のどれかを決める。build-design-md.mjs の formOf が、ファイル「事実」に行を読んだ結果(真偽)を渡す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
SELECT '形', json_quote(CASE
  WHEN 中身 ->> '$."前の版の節か規則"' THEN '前の版の形'
  WHEN NOT 中身 ->> '$."frontがある"' THEN '文章の形'
  -- 前の版の形の front matter は、sources か radii か配列の spacing を持つか、typography に書体か大きさを直接持つ
  WHEN 中身 ->> '$."前の版のキー"' OR 中身 ->> '$."配列のspacing"' OR (中身 ->> '$."typography"' AND 中身 ->> '$."書体か大きさ"') THEN '前の版の形'
  WHEN 中身 ->> '$."キーの行"' THEN 'front matter のトークンの形'
  ELSE '文章の形' END)
FROM ファイル WHERE 名前 = '事実';
