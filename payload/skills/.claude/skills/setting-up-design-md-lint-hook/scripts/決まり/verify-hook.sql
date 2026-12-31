-- step 6-1 で、書いた hook の検査に渡す違反の見本と合格の見本を決め、違反が終了コード 2、合格が 0 だったかと、構文の誤りのある CSS を決める。見本を書いて検査を動かすのは、事実のプログラム(見本でhookを動かす.mjs)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/verify-hook.sql --形 "runner=../references/runner.schema.json" --形 "値=../references/値.schema.json" --事実 見本でhookを動かす.mjs プロジェクト:=<フォルダ> runner=<フォルダ>/.design-md-lint/runner.json 値=<値と規則の JSON> 出力:=<確かめ結果の JSON を書くパス>
-- 終了コード: 0 は、見本のすべてが期待の終了コードだった。1 は、期待と違うか、見本が 0 件か、JSON が形に合わないか、書けない。2 は引数の誤りか、runner.json がない
CREATE TABLE 要る入力 AS SELECT value 名前, '引数が足りない。' 理由, 'プロジェクトのフォルダ、runner.json、値と規則の JSON、確かめ結果の JSON を書くパスを渡す。' 直し方 FROM json_each('["プロジェクト","runner","値","出力"]');
CREATE TABLE 道具 AS SELECT t.value ->> '識別' 名, x.value 種 FROM ファイル, json_each(中身, '$.ツール') t, json_each(t.value, '$.拡張子') x WHERE 名前 = 'runner';
-- 違反の値は、トークンにない値を 13 から順に探す
CREATE TABLE 色か寸法 AS SELECT k.column1 順, k.column2 性質, k.column3 級, k.column4 頭, k.column5 尾, t.value 値
  FROM (VALUES (1, 'color', 'bg', '#0a0b', '', 'colors'), (2, 'border-radius', 'rounded', '', 'px', 'rounded'), (3, 'padding', 'p', '', 'px', 'spacing'), (4, 'font-size', 'text', '', 'px', 'fontSize')) k, ファイル, json_each(中身, '$.トークン.' || k.column6) t WHERE 名前 = '値';
CREATE TABLE 違反 AS WITH RECURSIVE n(n) AS (SELECT 13 UNION ALL SELECT n + 1 FROM n WHERE n < 13 + (SELECT count(*) FROM 色か寸法))
  SELECT 性質, 級, 頭 || n || 尾 値 FROM 色か寸法 a, n WHERE lower(頭 || n || 尾) NOT IN (SELECT lower(b.値) FROM 色か寸法 b WHERE b.順 = a.順) ORDER BY 順, n LIMIT 1;
CREATE TABLE 見本 AS WITH 組(順, 種, 頭, 尾) AS (VALUES (1, 'css', '', ''), (2, 'scss', '', ''),
    (3, 'html', '<!doctype html>' || char(10) || '<html lang="en"><head><title>t</title><style>', '</style></head><body>'))
  SELECT 順, iif(悪, 'bad.', 'clean.') || 種 名, 頭 || '.x { ' || 性質 || ': ' || iif(悪, 値, 'var(--x)') || '; }' || char(10) || 尾 || iif(種 = 'html', iif(悪, '', '<p>x</p>') || '</body></html>' || char(10), '') 文, 悪 * 2 期待
    FROM 組, 違反, (SELECT 1 悪 UNION ALL SELECT 0) WHERE EXISTS(SELECT 1 FROM 道具 WHERE 道具.名 = 'stylelint' AND 道具.種 = 組.種)
  UNION ALL SELECT 4, iif(悪, 'inline-bad.html', 'inline-clean.html'), '<!doctype html>' || char(10) || '<html lang="en"><head><title>t</title></head><body><div' || iif(悪, ' style="margin: 0"', '') || '>x</div></body></html>' || char(10), 悪 * 2
    FROM 違反, (SELECT 1 悪 UNION ALL SELECT 0) WHERE EXISTS(SELECT 1 FROM 道具 WHERE 名 = 'htmlhint')
  UNION ALL SELECT 5, iif(悪, 'bad.tsx', 'clean.tsx'), 'export const A = () => <div className="' || iif(悪, 級 || '-[' || 値 || ']', 'flex') || '">x</div>;' || char(10), 悪 * 2
    FROM 違反, (SELECT 1 悪 UNION ALL SELECT 0) WHERE EXISTS(SELECT 1 FROM 道具 WHERE 名 = 'eslint')
  ORDER BY 1, 4 DESC;
CREATE TABLE 結果 AS SELECT 見本.rowid r, 名, 期待, j.value ->> '終了' 終了, 期待 IS j.value ->> '終了' 合, j.value ->> '文' 文 FROM 見本, ファイル, json_each(中身) j WHERE 名前 = '見本の結果' AND j.value ->> '名' = 名;
-- 検査のスクリプトが構文の誤りのときだけ出す行で見分け、行の番号を読めないときは 1 行目とする
CREATE TABLE 構文 AS SELECT j.key r, json_object('ファイル', j.value ->> '名', '行', ifnull((SELECT CAST(全部の語('^- .+:(\d+):\d+ ', l.value) ->> 0 AS INTEGER) FROM json_each(分ける(j.value ->> '文', '\n')) l WHERE regexp('^- .+:\d+:\d+ ', l.value) ORDER BY l.key LIMIT 1), 1)) 件
  FROM ファイル, json_each(中身) j WHERE 名前 = 'CSSの結果' AND regexp('構文の誤りが \d+ 件ある', j.value ->> '文');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '値', '確かめられる見本が 0 件(DESIGN.md が colors、rounded、spacing、fontSize のどの値も持たない)。', 'DESIGN.md の front matter に値を追加してから、もう一度実行する。', 1 WHERE NOT EXISTS(SELECT 1 FROM 違反);
CREATE VIEW 出す物(名前, 中身) AS SELECT '見本', json_group_array(json_object('名', 名, '文', 文) ORDER BY rowid) FROM 見本
  UNION ALL SELECT 'CSSも', iif(EXISTS(SELECT 1 FROM 道具 WHERE 名 = 'stylelint'), 'true', 'false')
  UNION ALL SELECT '書く', json_array(json_object('先', 値, '形', '../references/確かめ結果.schema.json', 'json', json_patch(json_object('確かめた', json((SELECT json_group_array(json_object('ファイル', '.design-md-lint/samples/' || 名, '期待', 期待, '結果', 終了, '合否', iif(合, '合格', '不合格')) ORDER BY r) FROM 結果)), '飛ばした', json('[]')),
    (SELECT iif(count(*), json_object('構文の誤りのファイル', json_group_array(json(件) ORDER BY r)), '{}') FROM 構文)))) FROM 値 WHERE 名前 = '出力'
  UNION ALL SELECT '形の外れ', '{"終了":1}' UNION ALL SELECT '書けない', '{"終了":1}'
  UNION ALL SELECT '後で中止', json_object('理由', 'hook の確かめが期待と違う(' || group_concat(名 || ': 期待の終了コード ' || 期待 || '、結果 ' || ifnull(終了, 'null') || '。' || (分ける(刈る(文), '\n') ->> 0), ' / ' ORDER BY r) || ')。', '次', 'プロジェクトの node_modules に lint のパッケージがあるかと、すでにあったパッケージの版が確かめた版と大きく違わないかを確かめてから、もう一度実行する。', '終了', 1) FROM 結果 WHERE NOT 合 HAVING count(*) > 0
  UNION ALL SELECT '後で中止', json_object('理由', '確かめられる見本が 0 件。', '次', '画面のファイルの種類が lint の対応表にあるかを確かめてから、もう一度実行する。', '終了', 1) WHERE NOT EXISTS(SELECT 1 FROM 見本);
