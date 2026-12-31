-- 目的: design-md-parse.mjs が読んだ front matter の行に読めない行があるかと、そのときに投げる文を決める
-- 引数: 行:=<読んだ順の [{"番号": 行の番号の字, "文": 行の字, "分けた": 「キー: 値」に分けられたか, "並び": 「- 」で始まるか, "読み残し": 読み終えたあとに残ったか}] の JSON>
-- 出す物: 「文」= 投げる文。読めない行がないときは null
-- 読めない行は、読み残した行と、対応の中でキーと値に分けられないか「- 」で始まる行。最初の 1 行だけを出す
-- 字は -> で JSON の字のまま取り出してつなぐ。->> で取り出すと、NUL の後ろが切れ、片方だけのサロゲートが別の字になるため
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('行');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 読めない行(順, 文) AS
  SELECT j.key, '"front matter の ' || (j.value ->> '$."番号"') || ' 行目「' || substr(f.中身 -> ('$[' || j.key || ']."文"'), 2, length(f.中身 -> ('$[' || j.key || ']."文"')) - 2) || '」を読めない"'
  FROM ファイル f, json_each(f.中身) j
  WHERE f.名前 = '行' AND (j.value ->> '$."読み残し"' OR NOT (j.value ->> '$."分けた"') OR j.value ->> '$."並び"');
CREATE VIEW 出す物(名前, 中身) AS SELECT '文', coalesce((SELECT 文 FROM 読めない行 ORDER BY 順 LIMIT 1), 'null');
