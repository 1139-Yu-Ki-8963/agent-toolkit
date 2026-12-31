-- デザインシステムの HTML を作る途中の合否を決める。build-html.mjs が、入力「事実」に次のどれかの組を入れて流す
--   {"使いみち": [{役, 型}]}: 見本の画面のひな形の部品の使いみちと、固定の表で引いた値の型。固定の表にない役があれば問題(終了 2)
--   {"省いた型": 型}: front matter の omitted の型。出す物「省いたを読む」は、配列のときだけ true
--   {"色の使いみち": [[名, token]], "色の名前": [..], "決定のトークン": [..]}: 出す物「足りない色」は、DESIGN.md の colors にも決定の記録にもない [名, token]
--   {"作り": [{件数, 定義, 使わない, 取れた, 属性の数, 条件なしで取れた}]}: 出す物「保留の理由」は、作りの順の、保留の理由の文か null
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 事実 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '見本の画面のひな形', '見本の画面のひな形の部品の使いみち ' || (e.value ->> '役') || ' が、固定の表にない', '入力のファイルを確かめてから、もう一度実行する。', 2
  FROM 事実, json_each(j, '$."使いみち"') e WHERE e.value ->> '型' = 'undefined' ORDER BY e.key LIMIT 1;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '省いたを読む', json(iif(j ->> '$."省いた型"' = 'array', 'true', 'false')) FROM 事実
  UNION ALL SELECT '足りない色', (SELECT json_group_array(json(c.value) ORDER BY c.key) FROM json_each(j, '$."色の使いみち"') c
      WHERE c.value ->> 1 NOT IN (SELECT value FROM json_each(j, '$."色の名前"'))
        AND NOT EXISTS (SELECT 1 FROM json_each(j, '$."決定のトークン"') d WHERE d.value IN (c.value ->> 1, 'colors.' || (c.value ->> 1)))) FROM 事実
  UNION ALL SELECT '保留の理由', (SELECT json_group_array(CASE
        WHEN b.value ->> '件数' = 0 THEN '画面の見た目の現状調査結果.json にこの作りの部品がない'
        WHEN json_array_length(b.value, '$."定義"') > 0 AND NOT EXISTS (SELECT 1 FROM json_each(b.value, '$."定義"') x WHERE x.type <> 'false') THEN '外の CSS にしか定義のないクラスだけの作り'
        WHEN b.value ->> '使わない' OR b.value ->> '取れた' THEN NULL
        -- 属性の条件を外せば取り出せるときは、属性の条件が理由である
        WHEN b.value ->> '属性の数' > 0 AND b.value ->> '条件なしで取れた' THEN '作りの属性の条件に合う要素が引用にない'
        ELSE '引用から作りに当たる要素を取り出せない' END ORDER BY b.key) FROM json_each(j, '$."作り"') b) FROM 事実;
