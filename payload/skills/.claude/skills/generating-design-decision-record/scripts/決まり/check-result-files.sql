-- 結果のフォルダに直接書いたファイルがあり、空でないことを確かめる。対象:=answer の JSON の形は、呼び出しの --形 で確かめる。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/check-result-files.sql 対象:=page フォルダ:=<結果のフォルダ>
--         node ../共通/scripts/shared/書き出す.mjs 決まり/check-result-files.sql --形 決定の選択.json=../references/決定の選択.schema.json:1 --形 承認の記録.json=../references/承認の記録.schema.json:1 対象:=answer フォルダ:=<結果のフォルダ> 決定の選択.json=<結果のフォルダ>/決定の選択.json 承認の記録.json=<結果のフォルダ>/承認の記録.json
-- 2 つ以上の step が使う理由: 引数の違い
-- 案内: {"読めない": "結果のフォルダに書けるかと、ディスクの空きを確かめてから、もう一度依頼する。", "形": "結果のフォルダに書けるかと、ディスクの空きを確かめてから、もう一度依頼する。"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '対象'), '') AS kind,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'フォルダ'), '') AS dir;
CREATE VIEW 対象のファイル(順, f, kind) AS
  SELECT n.column1, dir || '/' || n.column2, kind FROM v, (VALUES (1, '.gitignore'), (2, '決定の選択.html')) n WHERE kind = 'page'
  UNION ALL SELECT n.column1, dir || '/' || n.column2, kind FROM v, (VALUES (1, '決定の選択.json'), (2, '承認の記録.json')) n WHERE kind = 'answer';
CREATE VIEW 外れ(順, t) AS
  SELECT 順, CASE WHEN NOT ファイルか(f) THEN f || ' がない' ELSE f || ' が空である' END FROM 対象のファイル
  WHERE NOT ファイルか(f) OR ifnull(刈る(全文(f)), '') = ''
  -- JSON は、先頭に BOM があると読めないものとする
  UNION ALL SELECT 順, f || ' の先頭に BOM があり、JSON として読めない' FROM 対象のファイル WHERE kind = 'answer' AND substr(全文(f), 1, 1) = char(65279);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が、結果のフォルダと、対象:=page か answer でない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/check-result-files.sql" 対象:=page(か answer) フォルダ:="<結果のフォルダ>" の形で、もう一度実行する。', 2 FROM v
  WHERE dir = '' OR kind NOT IN ('page', 'answer') OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
    OR (kind = 'answer' AND (SELECT count(*) FROM ファイル WHERE 名前 IN ('決定の選択.json', '承認の記録.json')) < 2)
  UNION ALL SELECT dir, '結果のフォルダに書いたファイルが、確かめに外れた(' || (SELECT group_concat(t, '。' ORDER BY 順) FROM 外れ) || ')。', '結果のフォルダに書けるかと、ディスクの空きを確かめてから、もう一度依頼する。', 1 FROM v WHERE EXISTS(SELECT 1 FROM 外れ);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('確かめたファイル: ' || (SELECT count(*) FROM 対象のファイル) || ' 件');
