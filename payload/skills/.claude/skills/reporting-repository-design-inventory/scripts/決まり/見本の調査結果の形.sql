-- 目的: make-sample.mjs がプロジェクトのフォルダのパスを置き換えたあとの見本の調査結果の JSON が、形のファイルに合うかを決める
-- 入力: 値の 形(形のファイルのパス)、道(確かめる JSON のパス)、名(理由の文に出すファイルの名前)。見本を作る途中の子を確かめるときは、値の 子、終了(終了コード)、誤り出力だけを渡す(理由は、子の標準エラーのまま)
-- 終了コード: 1 は、形に合わないか、形を確かめられない。外れは先頭の 3 件を出す。8 は、前提ツールの Ajv 一式がない(子の終了コードが 8 のときを含む)。AI が、入れてよいかを 1 回だけ聞き、入れて続ける
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '形' AS 名前 UNION ALL SELECT '道' UNION ALL SELECT '名') WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '子');
CREATE TABLE 見 AS SELECT 形の外れ((SELECT 値 FROM 値 WHERE 名前 = '形'), (SELECT 値 FROM 値 WHERE 名前 = '道')) AS r WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '子');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '道'), 'パスを置き換えた ' || (SELECT 値 FROM 値 WHERE 名前 = '名') || ' が形のファイルに合うと確かめられない(' || ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(r, '$.lines') WHERE key < 3), '') || ')。',
  CASE WHEN regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(r ->> '$.lines[0]', '')) THEN '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。' WHEN r ->> '$.code' = 2 THEN '挙がったファイルを読めるかを確かめてから、もう一度実行する。' ELSE '外れの行が挙げる欄を書くスクリプトを直してから、もう一度実行する。' END, iif(regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(r ->> '$.lines[0]', '')), 8, 1) FROM 見 WHERE r ->> '$.code' <> 0
  UNION ALL SELECT '子', e.値, '', iif(c.値 = '8', 8, 1) FROM 値 c, 値 e WHERE c.名前 = '終了' AND e.名前 = '誤り出力' AND c.値 <> '0';
