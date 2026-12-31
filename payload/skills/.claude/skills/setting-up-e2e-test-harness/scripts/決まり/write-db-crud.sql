-- 目的: lib/data.ts の全体を、DB の種類に合う汎用の操作で作り直す。プロジェクトが持つ lib/data.ts と、前の版の印を持つ lib/data.ts は書かない
-- 引数: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/write-db-crud.sql" フォルダ:="<e2e のフォルダ>" 種類:=<sqlite か postgres か mysql か sqlserver>
-- 終了コード: 0 は書けたか、中身が同じで書かなかった。2 は呼び出しの誤りか、書けない。5 はプロジェクトが持つので書かなかった。6 は前の版の印があるので書かなかった
-- 先に: lib-data.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir, kind FROM data先;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: e2e のフォルダか DB の種類が渡されていない。直し方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/write-db-crud.sql" フォルダ:="<e2e のフォルダ>" 種類:=<sqlite か postgres か mysql か sqlserver> の形で実行し直す(4 つ以外の DB は、スキルが lib/data.ts を書かないので、プロジェクトが書き、頭の 2 行目を「// プロジェクトが持つ。スキルは上書きしない」にする)', NULL, 2 FROM 引 WHERE ifnull(dir, '') = '' OR ifnull(kind, '') NOT IN ('sqlite', 'postgres', 'mysql', 'sqlserver')
  UNION ALL SELECT 'フォルダ', '呼び出しの誤り: フォルダがない: ' || dir || '。直し方: アプリのリポジトリの e2e/ のパスを渡して実行し直す', NULL, 2 FROM 引 WHERE NOT フォルダか(dir)
  UNION ALL SELECT '持ち主', '書かなかった: lib/data.ts はプロジェクトが持つ(頭に「// プロジェクトが持つ。スキルは上書きしない」の行がある)。汎用の操作の 7 つの関数を、プロジェクトの lib/data.ts が書き出すかは、準備の検査 crud で確かめる。直し方: スキルに書かせるときは、頭の行を消して実行し直す。プロジェクトが持つままにするときは、何もせずに次へ進む', NULL, 5 FROM 今data WHERE project
  UNION ALL SELECT '印', '前の版の印: ' || 印 || '。印の外の行を lib/services/app-data.ts に移してから流し直す。直し方: リファレンス「準備のファイルの書き方」の章「古い方法」の手順で、lib/data.ts を移して消してから、同じコマンドを実行し直す', NULL, 6 FROM 今data WHERE 印 IS NOT NULL AND NOT project;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 先, '中身', (SELECT t FROM 本文))) FROM 今data WHERE t IS NOT (SELECT t FROM 本文)
  UNION ALL SELECT '表示', json_array(CASE WHEN t IS (SELECT t FROM 本文) THEN '変更なし: lib/data.ts(' || (SELECT kind FROM 引) || ')' ELSE '書いた: lib/data.ts(' || (SELECT kind FROM 引) || '。全体を作り直した)' END) FROM 今data
  UNION ALL SELECT '書けない', json_object('理由', '呼び出しの誤り: lib/data.ts を書けない', '次', 'e2e/lib/ の書き込みの権限を直して実行し直す');
