-- e2e-write.mjs の、JSON の読み込み、欄の配列、要る値、件数の行の合否。入力は 件(中身)1 つで、欄「種」で分ける。問題の終了が終了コード。直し方が NULL のときは、呼ぶ側の既定の文を使う
--   今の読み({道}): cases の、今のファイルの読めない JSON
--   突き合わせの欄({道, 欄, 型}): 欄の型が配列か
--   仕分けの欄({道, 欄, 型})
--   書く案({道, 誤り}): cases の案の読めない JSON
--   値の読み({一時})、set({名})、要る値({名, 値})、件数({状態, 行, 誤り行})、提案の欄({道, 型}): end の合否
--   案({道, 誤り, 次})、実行し直し({次})、準備情報({道}): parts の読めない JSON
CREATE TABLE 要る入力 AS SELECT '件' AS 名前;
CREATE TABLE 件 AS SELECT 中身 AS j, 中身 ->> '$."種"' AS 種 FROM ファイル WHERE 名前 = '件';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '案', (j ->> '$."道"') || ' を JSON として読めない(' || (j ->> '$."誤り"') || ')。', j ->> '$."次"', 2 FROM 件 WHERE 種 = '案'
  UNION ALL SELECT '実行し直し', '実行し直しの結果を JSON として読めない。', j ->> '$."次"', 2 FROM 件 WHERE 種 = '実行し直し'
  UNION ALL SELECT '準備情報', (j ->> '$."道"') || ' を JSON として読めない。setting-up-e2e-test-harness で準備情報を作り直してください。', NULL, 2 FROM 件 WHERE 種 = '準備情報'
  UNION ALL SELECT '今のファイル', (j ->> '$."道"') || ' を JSON として読めない。', 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度実行する。', 1 FROM 件 WHERE 種 = '今の読み'
  UNION ALL SELECT '突き合わせ', (j ->> '$."道"') || ' に、欄「' || (j ->> '$."欄"') || '」の配列がない。', 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度実行する。', 2 FROM 件 WHERE 種 = '突き合わせの欄' AND j ->> '$."型"' <> 'array'
  UNION ALL SELECT '仕分け', (j ->> '$."道"') || ' に、欄「' || (j ->> '$."欄"') || '」の配列がない。', '仕分け.json を作り直してから、もう一度実行する。', 1 FROM 件 WHERE 種 = '仕分けの欄' AND j ->> '$."型"' <> 'array'
  UNION ALL SELECT '案', (j ->> '$."道"') || ' を JSON として読めない(' || (j ->> '$."誤り"') || ')。', '案の JSON を書く step で、リファレンスの形の JSON を書き直してから、もう一度実行する。', 2 FROM 件 WHERE 種 = '書く案'
  UNION ALL SELECT '値', (j ->> '$."一時"') || '/手順の進め方の値.json を読めない。', '手順の進め方の 順に動かす.mjs next を step 6-2 まで実行してから、もう一度実行する。', 2 FROM 件 WHERE 種 = '値の読み'
  UNION ALL SELECT 'set', '--set ' || (j ->> '$."名"') || ' の値が [ か { で始まるのに、JSON として読めない。', '--set ' || (j ->> '$."名"') || '=<JSON> の形で渡し直す。', 2 FROM 件 WHERE 種 = 'set'
  UNION ALL SELECT '要る値', '手順の進め方の値に ' || group_concat(j ->> ('$."名"[' || x.key || ']'), '、' ORDER BY x.key) || ' がない。', '手順の進め方の 順に動かす.mjs next を step 6-2 まで実行し、足りない値を --set で渡してから、もう一度実行する。', 2
    FROM 件, json_each(j, '$."値"') x WHERE 種 = '要る値' AND (x.type = 'null' OR (x.type = 'text' AND x.value = '')) HAVING count(*) > 0
  UNION ALL SELECT '件数', '結果入りのテストケースの JSON の欄「結果」の値ごとの行の数を数えられない(' || coalesce((SELECT substr(x.value, 5) FROM json_each(j, '$."誤り行"') x WHERE substr(x.value, 1, 4) = '理由: ' ORDER BY x.key LIMIT 1), j ->> '$."誤り行"[0]', '出力なし') || ')。',
      '結果入りのテストケースの JSON の欄「結果」の値を確かめてから、もう一度依頼する。', 1 FROM 件 WHERE 種 = '件数' AND (j ->> '$."状態"' IS NOT 0 OR j ->> '$."行"' IS NULL)
  UNION ALL SELECT '提案', (j ->> '$."道"') || ' を読めない。', 'ファイルの権限と、欄「テストケースの修正の提案」があるかを確かめてから、もう一度依頼する。', 1 FROM 件 WHERE 種 = '提案の欄' AND j ->> '$."型"' <> 'array';
-- 止めずに分ける 2 つ。部品の欄({型}): 配列でないときは、空の配列から作り直す。保留の計画({有, 誤り}): ファイルがないか読めないときは、保留にした行を出さない
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '引き継ぐ', iif(j ->> '$."型"' = 'array', 'true', 'false') FROM 件 WHERE 種 = '部品の欄'
  UNION ALL SELECT '保留を出す', iif(j ->> '$."有"' AND j ->> '$."誤り"' IS NULL, 'true', 'false') FROM 件 WHERE 種 = '保留の計画';
