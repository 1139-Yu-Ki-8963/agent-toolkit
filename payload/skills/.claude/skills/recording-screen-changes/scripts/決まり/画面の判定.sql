-- 画面の状態、理由の文、中止、結果の決まり。画面の記録.mjs が、問 で 1 つを選んで使う。ブラウザとファイルで調べた事実は、呼ぶ側が渡す
-- 引数: 画面:=<{ 問, 問ごとの事実 }>。問は 道具、前の証跡、起動、開き、状態、結果、当たらない、疑い、比べ、初めの理由、幅の安定、読み、利用者の部品、開けた、隠すセレクタ。開けた と 隠すセレクタ は、assets/capture.e2e.ts が撮影の中で使う
-- 終了コード: 0 は決めた。出す物の 答え は問ごとの値。127 は道具がない(本文の step 1-2 へ進み、入れてよいかを 1 回だけ聞く)。5 は中止(作業の前の証跡がない、e2e が動かない、1 つの画面も開けない、JSON のファイルを読めない、利用者の部品を読み込めない)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('画面');
CREATE VIEW 元 AS SELECT 中身 AS j, 中身 ->> '$."問"' AS 問 FROM ファイル WHERE 名前 = '画面';

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '道具', (j ->> '$."置き場"') || ' に pixelmatch と pngjs がない', 'step 1-2 へ進む(前提ツールを入れてよいかを 1 回だけ聞き、入れてから、この step を続ける)', 127
    FROM 元 WHERE 問 = '道具' AND NOT (j ->> '$."pixelmatch"' AND j ->> '$."pngjs"')
  UNION ALL SELECT '証跡', (j ->> '$."置き場"') || ' に作業の前の証跡がない', '作業の前を撮ってから、画面を直し、もう一度実行する', 5
    FROM 元 WHERE 問 = '前の証跡' AND j ->> '$."件"' = 0
  UNION ALL SELECT '読み', (j ->> '$."呼び名"') || '(' || (j ->> '$."道"') || ')を読めない', (j ->> '$."道"') || ' があり、JSON として正しいかを確かめてから、もう一度実行する', 5
    FROM 元 WHERE 問 = '読み' AND NOT j ->> '$."読めた"'
  UNION ALL SELECT '利用者の部品', (j ->> '$."道"') || ' を読み込めない', 'e2e/ の利用者の部品が動くかを確かめてから、もう一度実行する', 5
    FROM 元 WHERE 問 = '利用者の部品' AND NOT j ->> '$."読み込めた"'
  UNION ALL SELECT '起動', 'e2e の実行が、1 つの画面の結果も書かずに終わった', 'e2e/ の準備の確かめが通るかを確かめる。サンドボックスがブラウザの起動かサーバーの待ち受けを止めたときは、サンドボックスの外で実行する', 5
    FROM 元 WHERE 問 = '起動' AND NOT j ->> '$."動いた"'
  UNION ALL SELECT '画面', '1 つの画面も開けなかった(' || ifnull((SELECT group_concat((s.value ->> '$."パス"') || ': ' || (s.value ->> '$."理由"'), '、' ORDER BY s.key) FROM json_each(j, '$."画面"') s), '') || ')',
      '画面のパス、利用者、アプリの起動を確かめてから、もう一度実行する', 5
    FROM 元 WHERE 問 = '起動' AND j ->> '$."動いた"' AND json_type(j, '$."画面"') = 'array' AND NOT EXISTS (SELECT 1 FROM json_each(j, '$."画面"') s WHERE s.value ->> '$."開けた"');

-- 開き: 幅 1 つ分の 2 回の撮影。理由は、開けなかった最初の回の理由。比べる は、2 回とも安定し、写真の中身が違うとき
CREATE VIEW 回 AS SELECT r.key AS n, r.value AS v, j ->> '$."利用者"' AS 利用者 FROM 元, json_each(j, '$."回"') r WHERE 問 = '開き';
CREATE VIEW 開けない回 AS SELECT CASE
    WHEN v ->> '$."閉じた理由"' IS NOT NULL THEN v ->> '$."閉じた理由"'
    WHEN NOT v ->> '$."結果なし"' THEN '開くときに失敗した(' || (v ->> '$."誤り"') || ')'
    WHEN 利用者 = 'なし' THEN 'テストが動かなかった'
    ELSE '利用者 ' || 利用者 || ' でログインできないか、テストが動かなかった'
  END AS 理由 FROM 回 WHERE NOT v ->> '$."開けた"' OR v ->> '$."閉じた理由"' IS NOT NULL ORDER BY n LIMIT 1;

-- 修正のある画面。パスは、型まで同じときに同じとするため、呼ぶ側が JSON の字にして渡す
CREATE VIEW 画面のパス AS SELECT s.value ->> '$."パス"' AS パス, s.value ->> '$."結果"' AS 結果 FROM 元, json_each(j, '$."画面"') s WHERE 問 IN ('当たらない', '疑い');
CREATE VIEW 修正 AS SELECT f.key AS n, f.value ->> '$."パス"' AS パス, f.value ->> '$."件"' AS 件 FROM 元, json_each(j, '$."修正"') f WHERE 問 IN ('当たらない', '疑い');

CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', CASE 問
  WHEN '開き' THEN json_object(
    '動いた', json(CASE WHEN EXISTS (SELECT 1 FROM 回 WHERE NOT v ->> '$."結果なし"') THEN 'true' ELSE 'false' END),
    '理由', (SELECT 理由 FROM 開けない回),
    -- 安定の回: 2 回とも安定なら後の回、そうでなければ安定でない最初の回。呼ぶ側は、その回の値をそのまま使う
    '安定の回', ifnull((SELECT min(n) FROM 回 WHERE NOT v ->> '$."安定"'), 1),
    '比べる', json(CASE WHEN NOT EXISTS (SELECT 1 FROM 開けない回) AND NOT EXISTS (SELECT 1 FROM 回 WHERE NOT v ->> '$."安定"')
      AND (SELECT v ->> '$."ハッシュ"' FROM 回 WHERE n = 0) IS NOT (SELECT v ->> '$."ハッシュ"' FROM 回 WHERE n = 1) THEN 'true' ELSE 'false' END))
  WHEN '状態' THEN CASE
    WHEN json_type(j, '$."幅ごと"') IS NOT 'array' THEN json_object('状態', '開けない', '理由', j ->> '$."理由"')
    WHEN NOT EXISTS (SELECT 1 FROM json_each(j, '$."幅ごと"') w WHERE NOT w.value ->> '$."安定"') THEN json_object('状態', '撮れた', '理由', NULL)
    ELSE json_object('状態', '安定しない', '理由', '2 回開いて撮った写真が違う(幅 ' ||
      (SELECT group_concat(w.value ->> '$."幅"', '、' ORDER BY w.key) FROM json_each(j, '$."幅ごと"') w WHERE NOT w.value ->> '$."安定"') || ')')
    END
  WHEN '結果' THEN json_quote(CASE
    WHEN EXISTS (SELECT 1 FROM json_each(j, '$."幅ごと"') WHERE value = '変わった') THEN '変わった'
    WHEN EXISTS (SELECT 1 FROM json_each(j, '$."幅ごと"') WHERE value = '比べられない') THEN '比べられない'
    ELSE '変わらない' END)
  -- 撮った画面のどれにも当たらない修正の番号と、パスの決まらない修正を加えるか
  WHEN '当たらない' THEN json_object(
    '残す', json((SELECT json_group_array(n ORDER BY n) FROM 修正 m WHERE 件 > 0 AND NOT EXISTS (SELECT 1 FROM 画面のパス s WHERE s.パス = m.パス))),
    '決まらない', json(CASE WHEN j ->> '$."決まらない"' THEN 'true' ELSE 'false' END))
  -- 撮った画面の修正も、画面が決まらない修正も 1 件もないときは、変わらなくても疑わない
  WHEN '疑い' THEN json(CASE WHEN NOT (j ->> '$."指定あり"' AND NOT j ->> '$."決まらない"'
        AND NOT EXISTS (SELECT 1 FROM 修正 m WHERE 件 > 0 AND EXISTS (SELECT 1 FROM 画面のパス s WHERE s.パス = m.パス)))
      AND NOT EXISTS (SELECT 1 FROM 画面のパス WHERE 結果 = '変わった') AND EXISTS (SELECT 1 FROM 画面のパス WHERE 結果 = '変わらない') THEN 'true' ELSE 'false' END)
  -- 写真 2 枚は、違う画素があるか、大きさが違えば、変わった
  WHEN '比べ' THEN json(CASE WHEN j ->> '$."違う画素"' > 0 OR j ->> '$."前"[0]' <> j ->> '$."後"[0]' OR j ->> '$."前"[1]' <> j ->> '$."後"[1]' THEN 'true' ELSE 'false' END)
  -- 画面ごとの、開く前の理由。どれも開けないときは、開きの理由で置き換わる
  WHEN '初めの理由' THEN (SELECT json_group_array(CASE WHEN c.value THEN '開けない' ELSE '利用者の候補が e2e/ の利用者にいない' END ORDER BY c.key) FROM json_each(j, '$."候補の数"') c)
  -- 2 回の写真の中身が違う幅は、画素が変わっていなければ安定
  WHEN '幅の安定' THEN json(CASE WHEN j ->> '$."変わった"' THEN 'false' ELSE 'true' END)
  -- 開いた画面で写真を撮ってよいか。理由が null なら撮る。望みと今は、末尾の / を除いて decodeURI したパス。LIKE は ASCII の大文字と小文字を区別しない
  WHEN '開けた' THEN json_object('理由', CASE
    WHEN j ->> '$."今"' <> j ->> '$."望み"' AND NOT (j ->> '$."望み"' <> '/' AND substr(j ->> '$."今"', -length(j ->> '$."望み"')) = j ->> '$."望み"')
      THEN '別の画面(' || (j ->> '$."今"') || ')へ移った'
    WHEN j ->> '$."欄"' AND NOT EXISTS (SELECT 1 FROM json_each('["login","signin","sign-in","password","auth"]') k WHERE j ->> '$."望み"' LIKE '%' || k.value || '%')
      THEN 'ログインの画面が出た'
    WHEN EXISTS (SELECT 1 FROM json_each('["権限がありません","権限がない","アクセス権がありません","アクセスできません","アクセスが拒否","403 Forbidden","Access Denied","Permission Denied","not authorized"]') k WHERE j ->> '$."字"' LIKE '%' || k.value || '%')
      THEN '権限がない旨の画面が出た'
    END)
  -- 正しくないセレクタは、どこにも当たらないとして、止めずに外す
  WHEN '隠すセレクタ' THEN (SELECT json_group_array(s.value ->> '$."セレクタ"' ORDER BY s.key) FROM json_each(j, '$."セレクタ"') s WHERE s.value ->> '$."正"')
  ELSE 'null' END FROM 元;
