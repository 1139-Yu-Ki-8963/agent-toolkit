-- read-target.js --collect が、対象のファイルを集める前と後に、中止にする入力の外れを挙げる決まり。read-target.js は先頭の 1 件の理由と直し方で中止する
-- 入力: 材(JSON。段ごとに分かる欄だけを持つ。対象の型と対象の字(依頼の対象の値の typeof の字と、String にした字。null の型は null)、対象(対象のパスの字)、件数、上限、読めない(読めなかったファイルのパスの配列))。JSONを読めない(記入や途中のファイルを JSON として読めなかったとき。理由の {0}、{1}、{2} は、read-target.js が名前、パス、訳の字に替える)。importmapの誤り(HTML の importmap を読めなかったときの誤りの文。ファイルと行を添える)は、止めずに無視する(出す物の 無視)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('材');
CREATE VIEW 元 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '入力', '失敗: {0} を読めない({1}: {2})', '', 2 FROM 元 WHERE json_type(j, '$."JSONを読めない"') = 'true'
  UNION ALL SELECT 'target', '<対象のパス> を読めない。', '確かめる部品か画面のパスを書く(パスを確かめてから、もう一度実行する)。', 2 FROM 元 WHERE j ->> '$."対象の型"' IN ('null', 'undefined') OR (j ->> '$."対象の型"' = 'string' AND j ->> '$."対象の字"' IN ('ない', 'なし', ''))
    OR (j ->> '$."対象の型"' = 'boolean' AND j ->> '$."対象の字"' = 'false') OR (j ->> '$."対象の型"' = 'number' AND j ->> '$."対象の字"' = '0')
  UNION ALL SELECT 'target', '集めたファイルが ' || (j ->> '$."件数"') || ' 件あり、上限の ' || (j ->> '$."上限"') || ' 件を超える。', '確かめる部品か画面のファイルを 1 つに絞ったパスを書いて、もう一度実行する。', 2 FROM 元 WHERE (j ->> '$."件数"') > (j ->> '$."上限"')
  UNION ALL SELECT 'target', (j ->> '$."対象"') || ' を読めない。', '確かめる部品か画面のパスを書く(パスを確かめてから、もう一度実行する)。', 2 FROM 元 WHERE (j ->> '$."件数"') = 0
  UNION ALL SELECT 'target', (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(j, '$."読めない"')) || ' を読めない。', 'そのファイルの権限を確かめてから、もう一度実行する。', 2 FROM 元 WHERE json_array_length(j, '$."読めない"') > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '無視', 'true' FROM 元 WHERE json_type(j, '$."importmapの誤り"') = 'text';
