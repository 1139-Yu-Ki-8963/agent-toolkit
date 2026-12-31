-- recheck.js が、引数の形と、渡された一覧が調べ直せる崩れの指摘の一覧かと、組み込んだ点検用の物が前の点検の記録と同じかと、直しの依頼の文が同じ番号に読めるかを確かめ、結び付けた崩れが変わらないかを決める決まり
-- 入力は次のどれか: 値 読めない一覧(一覧を JSON として読めなかったとき)。作り直しの行(写しの HTML を作り直した出力の行の配列)。書いた行(DB の道の設定とテストを書いた出力の行の配列)。値 測定の結果(画面を測った結果の JSON の字)。引数(main が受けた引数の配列)。読み返し({古い版, 読めない数, 読めた, 渡した, 番号})。組と対(下の説明の配列)。一覧([読んだ一覧の JSON])と値 道(一覧のパス)。組み込み(一覧の「組み込み」の行の配列)。値 データ(組み込んだ点検用のデータの全文)と 値の字(今の点検用の値の JSON の字)。根拠([記入の JSON]。中の file と quote を持つ物の、quote の 1 行目が file にあるかを見る)。基準のフォルダは、根拠の file と組み込みのパスの基準
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 一覧(j, 理由) AS SELECT j, iif(json_type(j, '$.runs[0].properties."点検の材料"."できない理由"') IN ('null', 'false'), NULL, j ->> '$.runs[0].properties."点検の材料"."できない理由"') FROM (SELECT 中身 -> '$[0]' AS j FROM ファイル WHERE 名前 = '一覧');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  -- 理由の {0} は、recheck.js が読めなかった訳の字に替える
  SELECT '一覧', '前の崩れの指摘の一覧を読めない({0})', '崩れのチェックが書いた「<部品の名前>.崩れの指摘の一覧.json」のパスを書いて、もう一度頼む。', 2 FROM 値 WHERE 名前 = '読めない一覧'
  UNION ALL SELECT '一覧', (SELECT 値 FROM 値 WHERE 名前 = '道') || ' が、崩れの指摘の一覧でない', '崩れのチェックが書いた「<部品の名前>.崩れの指摘の一覧.json」のパスを書いて、もう一度頼む。', 2 FROM 一覧 WHERE j ->> '$.version' IS NOT '2.1.0' OR json_type(j, '$.version') <> 'text' OR j ->> '$.runs[0].tool.driver.name' IS NOT 'checking-ui-breakage'
  UNION ALL SELECT '一覧', 'この一覧では調べ直せない(' || 理由 || ')', '前の点検の組み込みを元に戻してから、調べ直しでなく、はじめからの点検を頼む。', 2 FROM 一覧 WHERE 理由 IS NOT NULL AND 理由 IS NOT '' AND 理由 IS NOT 0
  UNION ALL SELECT * FROM (SELECT '組み込み', '組み込んだ点検用の物が、前の点検の記録と違う(' || (r.value ->> '$."パス"') || ')', '前の点検の組み込みを元に戻してから、調べ直しでなく、はじめからの点検を頼む。', 2 FROM ファイル, json_each(中身) r WHERE 名前 = '組み込み'
    AND (NOT 在るか(r.value ->> '$."パス"') OR iif(r.value ->> '$."種類"' = '書き換え', EXISTS (SELECT 1 FROM json_each(r.value, '$."断片"') d WHERE NOT instr(全文(r.value ->> '$."パス"'), d.value ->> '$."後"')), ハッシュ(r.value ->> '$."パス"') IS NOT r.value ->> '$.sha256')) ORDER BY r.key LIMIT 1)
  -- スキルの版が変わって値が変わると、前の指摘と比べられない
  UNION ALL SELECT '値', '点検用の値が、前の点検と違う', '前の点検の組み込みを元に戻してから、調べ直しでなく、はじめからの点検を頼む。', 2 WHERE NOT instr((SELECT 値 FROM 値 WHERE 名前 = 'データ'), (SELECT 値 FROM 値 WHERE 名前 = '値の字'))
  -- 読めないファイルが先にあるときは、挙げない(recheck.js が、読めないことを先に知らせる)
  UNION ALL SELECT '根拠', f || ' に、前の点検が根拠にした文「' || 頭 || '」がない', '前の点検の組み込みを元に戻してから、調べ直しでなく、はじめからの点検を頼む。', 2 FROM (SELECT f, 頭, 全文(f) AS 文 FROM (SELECT t.id, t.value ->> '$.file' AS f, substr(t.value ->> '$.quote', 1, instr((t.value ->> '$.quote') || char(10), char(10)) - 1) AS 頭 FROM ファイル, json_tree(中身) t WHERE 名前 = '根拠' AND t.type = 'object' AND json_type(t.value, '$.file') = 'text' AND json_type(t.value, '$.quote') = 'text')
    WHERE 全文(f) IS NULL OR NOT instr(全文(f), 頭) ORDER BY id LIMIT 1) WHERE 文 IS NOT NULL
  -- 引数(main が受けた引数の配列)は「--list <パス> [--look]」の形にする
  UNION ALL SELECT '引数', '引数が「--list <前の崩れの指摘の一覧のパス> [--look]」の形でない', 'SKILL.md の step の引数のとおりに、もう一度実行する。', 2 FROM (SELECT 中身 AS j, (SELECT min(key) FROM json_each(中身) WHERE value = '--list') AS at FROM ファイル WHERE 名前 = '引数')
    WHERE at IS NULL OR ifnull((SELECT value FROM json_each(j) WHERE key = at + 1), '') = '' OR EXISTS (SELECT 1 FROM json_each(j) WHERE key NOT IN (at, at + 1) AND value <> '--look')
  -- 読み返し(直しの依頼の文を読んだ結果)は、版が合い、読めない文がなく、番号が渡したとおりにする
  -- 写しの HTML を作り直した出力(行の配列)に、外れか進展なしの行がない
  UNION ALL SELECT '作り直し', '写しの HTML を作り直せない({0})', '前の点検の組み込みを元に戻してから、調べ直しでなく、はじめからの点検を頼む。', 2 FROM ファイル WHERE 名前 = '作り直しの行' AND EXISTS (SELECT 1 FROM json_each(中身) WHERE substr(value, 1, 4) = '外れ: ' OR substr(value, 1, 6) = '進展なし: ')
  -- DB の道の設定とテストを書いた出力(行の配列)は、書いたの行を持つ
  UNION ALL SELECT '書いた', '点検用の設定とテストを書けない({0})', '前の点検の組み込みを元に戻してから、調べ直しでなく、はじめからの点検を頼む。', 2 FROM ファイル WHERE 名前 = '書いた行' AND NOT EXISTS (SELECT 1 FROM json_each(中身) WHERE substr(value, 1, 5) = '書いた: ')
  -- 画面を測った結果(JSON の字。欄がないときは undefined)
  UNION ALL SELECT '測定', '前の点検と同じ方法で画面を測れない({0})', '前の点検の組み込みを元に戻してから、調べ直しでなく、はじめからの点検を頼む。', 2 FROM 値 WHERE 名前 = '測定の結果' AND 値 <> '"測った"'
  UNION ALL SELECT '依頼の文', '直しの依頼の文を読み返すと、番号が変わる(' || (中身 ->> '$."番号"') || ')', '', 2 FROM ファイル WHERE 名前 = '読み返し' AND (中身 ->> '$."古い版"' OR 中身 ->> '$."読めない数"' OR 中身 ->> '$."読めた"' <> 中身 ->> '$."渡した"');
-- 組(前の崩れと結び付けた今回の崩れの組の配列)の 1 つは、[前の指紋, 今の指紋, 前の重さ, 今の重さ, 前の条件, 今の条件, 前の状態, 今の状態] の字。条件と状態は、並べ替えた配列の JSON の字で、作れないときは null。
-- still は、組ごとに 1(変わらない)、0(変わった)、null(比べる条件か状態を作れない)
CREATE VIEW still(k, s) AS SELECT p.key, CASE
    WHEN p.value ->> 0 IS NOT p.value ->> 1 OR p.value ->> 2 IS NOT p.value ->> 3 THEN 0
    WHEN p.value ->> 4 IS NULL OR p.value ->> 5 IS NULL THEN NULL
    WHEN p.value ->> 4 <> p.value ->> 5 THEN 0
    WHEN p.value ->> 6 IS NULL OR p.value ->> 7 IS NULL THEN NULL
    ELSE p.value ->> 6 = p.value ->> 7 END
  FROM ファイル, json_each(中身) p WHERE 名前 = '組';
-- 対は、前の指摘の順に、結び付けた組の番号か、結び付かないときの null。結果は、前の指摘ごとの なくなった、変わらない、変わった(比べられないときは null)。新は、結び付かない今回の指摘の結果
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '結果', json_group_array(r ORDER BY k) FROM (SELECT p.key AS k, CASE WHEN p.type = 'null' THEN 'なくなった' ELSE (SELECT CASE s WHEN 1 THEN '変わらない' WHEN 0 THEN '変わった' END FROM still WHERE still.k = p.value) END AS r
    FROM ファイル, json_each(中身) p WHERE 名前 = '対')
  UNION ALL SELECT '新', json_quote('新しく出た')
  -- 直さないと決めた崩れの記録を読めないときは、止めずに 0 件とする
  UNION ALL SELECT '直さない記録', '[]' FROM ファイル WHERE 名前 = '直さない記録の誤り';
