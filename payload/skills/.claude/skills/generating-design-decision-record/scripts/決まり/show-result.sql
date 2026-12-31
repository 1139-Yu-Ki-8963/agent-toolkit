-- 決定の記録の書き出しの結果の 3 行を出す。形の確かめは呼び出しの --形 で行う。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/show-result.sql --形 記録=../../共通/references/DESIGN.mdの決定の記録.schema.json:2 記録=<決定の記録> status:=<新しく書いた|上書きした|変更なし>
-- 案内: {"名": ["記録"], "読めない": "決定の記録のパスを確かめてから、もう一度実行する。", "形": "決定の記録のパスを確かめてから、もう一度実行する。"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT
  (SELECT 中身 FROM ファイル WHERE 名前 = '記録') AS j,
  (SELECT 値 FROM 値 WHERE 名前 = '記録のパス') AS file,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'status'), '') AS status;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が、記録=<決定の記録のパス> と status:=<新しく書いた|上書きした|変更なし> の形でない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/show-result.sql" --形 記録=../references/DESIGN.mdの決定の記録.schema.json:2 記録="<決定の記録のパス>" status:=<新しく書いた|上書きした|変更なし> の形で、もう一度実行する。', 2 FROM v
  WHERE j IS NULL OR status NOT IN ('新しく書いた', '上書きした', '変更なし') OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT (SELECT 値 FROM 値 WHERE 名前 = '記録のパス'), '決定の記録の先頭に BOM があり、JSON として読めない。', '決定の記録のパスを確かめてから、もう一度実行する。', 2 FROM 値 WHERE 名前 = '記録のパス' AND substr(全文(値), 1, 1) = char(65279);
CREATE VIEW 出典(state) AS SELECT json_extract(s.value, '$."状態"') FROM v, json_each(v.j, '$."出典"') s;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(
    CASE status WHEN '新しく書いた' THEN '決定の記録を新しく書きました。' WHEN '上書きした' THEN '決定の記録を上書きしました。' ELSE '決定の記録は、今の選択から変わる箇所がなく、書き換えませんでした。' END
      || '値 ' || json_array_length(j, '$."値"') || ' 件、部品 ' || json_array_length(j, '$."部品"') || ' 件'
      || CASE WHEN ifnull(json_array_length(j, '$."画面に出た部品の見た目"'), 0) > 0 THEN '、画面に出た見た目 ' || json_array_length(j, '$."画面に出た部品の見た目"') || ' 件' ELSE '' END
      || '、規則 ' || json_array_length(j, '$."規則"') || ' 件、入れなかった決まり ' || json_array_length(j, '$."入れなかった決まり"') || ' 件です。決定の記録: ' || file,
    '規則の出典: ' || (SELECT count(*) FROM 出典 WHERE state IS NOT '決定の記録') || ' 件(新規 ' || (SELECT count(*) FROM 出典 WHERE state = '新規') || ' 件、版更新 ' || (SELECT count(*) FROM 出典 WHERE state = '版更新') || ' 件、作り直さない ' || (SELECT count(*) FROM 出典 WHERE state = '作り直さない') || ' 件、雛形を使う ' || (SELECT count(*) FROM 出典 WHERE state = '雛形を使う') || ' 件)',
    '次は、generating-design-md-and-system-html で、この決定の記録から DESIGN.md とデザインシステムの HTML を作れます。') FROM v;
