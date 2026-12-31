-- 目的: read-masked.mjs に渡されたファイルに、秘密の値を持つので読まないファイルがあるかと、止まる文と終了コードを決める
-- 引数: 渡すファイル:=<渡された順の [{"段": 絶対パスを区切りで分けた並び, "名前": ファイルの名前}] の JSON>
-- 出すもの: ビュー「問題」。渡された順で最初の 1 件だけを出す。1 つのファイルでは、secrets の段、.env で始まる名前、.env で終わる名前の順に見る
-- .env と見本の語は、英字の大文字と小文字を区別しない。secrets の段は区別する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('渡すファイル');
CREATE VIEW 渡した物(順, 段, 名前) AS
  SELECT j.key, j.value -> '$."段"', lower(j.value ->> '$."名前"') FROM ファイル f, json_each(f.中身) j WHERE f.名前 = '渡すファイル';
CREATE VIEW 外れ(順, 決まり, 理由, 直し方) AS
  SELECT 順, 1, 'パスの段に secrets を持つので読めない', 'secrets/ の下のファイルを引数から除いて実行し直す'
  FROM 渡した物 WHERE EXISTS (SELECT 1 FROM json_each(段) WHERE value = 'secrets')
  UNION ALL
  SELECT 順, 2, '名前が .env で始まり見本でないので読めない', '.env.example のような見本のファイルだけを渡して実行し直す'
  FROM 渡した物 WHERE substr(名前, 1, 4) = '.env' AND NOT (instr(名前, 'example') OR instr(名前, 'sample') OR instr(名前, 'template'))
  UNION ALL
  SELECT 順, 3, '名前が .env で終わるので読めない', '.env で終わらない名前のファイルだけを渡して実行し直す'
  FROM 渡した物 WHERE substr(名前, -4) = '.env';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', (順 + 1) || ' 番目のファイルは、' || 理由, 直し方, 2 FROM 外れ ORDER BY 順, 決まり LIMIT 1;
