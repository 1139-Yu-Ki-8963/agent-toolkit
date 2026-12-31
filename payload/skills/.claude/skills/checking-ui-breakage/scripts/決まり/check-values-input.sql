-- make-values.js が、項目の型の一覧(items.json の中身)を、値を作る前に確かめる決まり。先頭の 1 件だけを使う
-- 入力: 入力(項目の型の一覧を 1 件だけ持つ配列)、型(使える型の名前の配列)。項目の型の一覧を JSON として読めないときは、この 2 つの代わりに 読みの誤り({文})
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 全体 AS SELECT 中身 -> '$[0]' AS d, 中身 -> '$[0].normal' AS 行 FROM ファイル WHERE 名前 = '入力';
CREATE VIEW 項目 AS SELECT i.key AS i, i.type IN ('null', 'false') OR i.type <> 'true' AND i.value IN (0, '') AS 空, iif(i.type = 'object', i.value, '{}') AS v, 行 FROM 全体, json_each(d, '$.items') i WHERE json_type(d, '$.items') = 'array';
CREATE VIEW 項目の字 AS SELECT *, v ->> '$.name' AS 名, iif(json_type(v, '$.label') = 'text', v ->> '$.label', '') AS 見出し FROM 項目;
CREATE VIEW 外れ(順, 理由) AS
  SELECT -1, 中身 ->> '$."文"' FROM ファイル WHERE 名前 = '読みの誤り'
  UNION ALL
  SELECT iif(i IS NULL, 0, 10 + i * 10), '項目の型の一覧に scope がある(点検する範囲は measure.json が決める。依頼の文が範囲を書くときだけ、measure.json に手で追加する)' FROM (SELECT NULL AS i, d IN ('null', 'false', '0', '""') OR json_type(d, '$.scope') IS NOT NULL AS 悪い FROM 全体 UNION ALL SELECT i, 空 OR json_type(v, '$.scope') IS NOT NULL FROM 項目) WHERE 悪い
  UNION ALL SELECT 1, 'items が 1 件以上の配列でない。項目の型の一覧の items に、項目を 1 件以上書いてください。' FROM 全体 WHERE NOT EXISTS (SELECT 1 FROM 項目)
  UNION ALL SELECT 2, 'normal がふだんの 1 行のオブジェクトでない。normal に、項目の名前と値の組のオブジェクトを書いてください。' FROM 全体 WHERE json_type(行) IS NOT 'object'
  UNION ALL SELECT 11 + i * 10, '項目 ' || (i + 1) || ' の name が normal の項目でない。name を normal のキーのどれかに直してください。' FROM 項目の字 WHERE json_type(v, '$.name') IS NOT 'text' OR NOT EXISTS (SELECT 1 FROM json_each(iif(json_type(行) = 'object', 行, '{}')) k WHERE k.key = 名)
  UNION ALL SELECT 12 + i * 10, '項目「' || 名 || '」の type が ' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(f.中身)) || ' のどれでもない。type を 7 つの型のどれかに直してください。' FROM 項目の字, ファイル f WHERE f.名前 = '型' AND (json_type(v, '$.type') IS NOT 'text' OR v ->> '$.type' NOT IN (SELECT value FROM json_each(f.中身)))
  UNION ALL SELECT 13 + i * 10, '項目「' || 名 || '」の required か stops が true か false でない。どちらも true か false にしてください。' FROM 項目の字 WHERE COALESCE(json_type(v, '$.required'), '') NOT IN ('true', 'false') OR COALESCE(json_type(v, '$.stops'), '') NOT IN ('true', 'false')
  UNION ALL SELECT 14 + i * 10, '項目「' || 名 || '」の label(画面の見出しか列名)がない。画面に出る見出しの文字を label に書いてください。' FROM 項目の字 WHERE NOT regexp('\S', 見出し)
  UNION ALL SELECT 15 + i * 10, '項目「' || 名 || '」の label「' || 見出し || '」に、英字の項目の名前の括弧がある(画面の文字だけを書く)' FROM 項目の字 WHERE regexp('[(（]\s*[A-Za-z_][A-Za-z0-9_.\-]*\s*[)）]', 見出し)
  UNION ALL SELECT 16 + i * 10, '項目「' || 名 || '」の label「' || 見出し || '」に、列の番号がある(画面の文字だけを書く)' FROM 項目の字 WHERE regexp('(第\s*[0-9０-９]+\s*列|[0-9０-９]+\s*列目)', 見出し);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 'items.json', 理由, '項目の型の一覧を直す', 2 FROM 外れ ORDER BY 順;
