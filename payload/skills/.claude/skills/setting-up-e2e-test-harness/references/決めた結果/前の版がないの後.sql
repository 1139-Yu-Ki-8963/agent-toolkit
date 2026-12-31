-- 前の版の lib/data.ts がないときは、呼び出しの誤り(終了コード 2)だけを出す
DROP VIEW 問題;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: 前の版の lib/data.ts がない: ' || p, 'アプリのリポジトリのパスを直して実行し直す', 2 FROM 前 WHERE NOT 在る
  UNION ALL SELECT 場所, '値が「決まらない」で、決めていない', '決めるのに要る材料(アプリのコード、アプリの文書)を追加して、決める step からやり直す', 1 FROM 未決 WHERE EXISTS (SELECT 1 FROM 前 WHERE 在る)
  UNION ALL SELECT 場所, 理由, 直し方, 1 FROM 候補 WHERE NOT EXISTS (SELECT 1 FROM 未決) AND EXISTS (SELECT 1 FROM 前 WHERE 在る);
