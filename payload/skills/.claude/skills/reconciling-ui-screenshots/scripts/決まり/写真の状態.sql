-- 写真 1 件の状態と、その説明を決める。見た目の差.mjs の judge が、事実を足しながら judgeSync で動かす。事実(中身)の欄は、失敗(文の並び)、枚数、安定(全部の写真が安定したら 1)、切れた、二枚目、基準、記録、比べ
-- compare の 2 枚の画素を比べるときは、欄 画素(baseWidth、baseHeight、curWidth、curHeight、数えたあとは diffPixels と maxDiffPixels)だけを渡す。決定 は {状態}(大きさが違う、同じ、差あり)か {要る: diffPixels}
-- 出す物の 決定 は、{要る: 次に調べる欄} か、{状態, 説明, 違い: 写真の違い(二枚目か比べ)を結果に書くときの欄の名前}。画素を比べる、ファイルを読む仕事は呼ぶ側がする
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事 AS SELECT 中身 AS f, iif(中身 ->> '$.切れた', '。ページが上限の高さを超えるので、先頭だけを撮った', '') AS 切 FROM ファイル WHERE 名前 = '事実';
-- 基準を作った環境と今の環境で、描画が変わる値を比べる。ブラウザの版は、主版だけを比べる
CREATE VIEW 環境の違い(n, 名) AS SELECT 0, 'platform' FROM 事 WHERE f ->> '$.記録.環境.platform' IS NOT f ->> '$.記録.今の環境.platform'
  UNION ALL SELECT 1, 'browserVersion' FROM 事 WHERE 分ける(ifnull(f ->> '$.記録.環境.browserVersion', 'undefined'), '\.') ->> 0 IS NOT 分ける(ifnull(f ->> '$.記録.今の環境.browserVersion', 'undefined'), '\.') ->> 0
  UNION ALL SELECT 2, 'devicePixelRatio' FROM 事 WHERE f ->> '$.記録.環境.devicePixelRatio' IS NOT f ->> '$.記録.今の環境.devicePixelRatio'
  UNION ALL SELECT 3, 'locale' FROM 事 WHERE f ->> '$.記録.環境.locale' IS NOT f ->> '$.記録.今の環境.locale'
  UNION ALL SELECT 4, 'timezone' FROM 事 WHERE f ->> '$.記録.環境.timezone' IS NOT f ->> '$.記録.今の環境.timezone';
CREATE VIEW 出す物(名前, 中身) AS SELECT '決定', CASE
  WHEN json_type(f, '$.画素') IS NOT NULL THEN CASE
    WHEN f ->> '$.画素.baseWidth' <> f ->> '$.画素.curWidth' OR f ->> '$.画素.baseHeight' <> f ->> '$.画素.curHeight' THEN json_object('状態', '大きさが違う')
    WHEN json_type(f, '$.画素.diffPixels') IS NULL THEN json_object('要る', 'diffPixels')
    WHEN f ->> '$.画素.diffPixels' <= f ->> '$.画素.maxDiffPixels' THEN json_object('状態', '同じ')
    ELSE json_object('状態', '差あり') END
  WHEN json_array_length(f, '$.失敗') > 0 OR f ->> '$.枚数' = 0 THEN json_object('状態', '撮れない', '説明', coalesce((SELECT group_concat(value, ' / ' ORDER BY key) FROM json_each(f, '$.失敗')), '写真がない'))
  WHEN NOT f ->> '$.安定' THEN json_object('状態', '安定しない', '説明', '連続して撮った 2 枚が同じにならなかった' || 切)
  WHEN f ->> '$.枚数' > 1 AND json_type(f, '$.二枚目') IS NULL THEN json_object('要る', '二枚目')
  WHEN f ->> '$.二枚目.status' <> '同じ' THEN json_object('状態', '安定しない', '説明', '2 回開いて撮った写真が違う(違う画素 ' || (f ->> '$.二枚目.diffPixels') || ')' || 切, '違い', '二枚目')
  WHEN json_type(f, '$.基準') IS NULL THEN json_object('要る', '基準')
  WHEN NOT f ->> '$.基準.ある' THEN json_object('状態', '基準なし', '説明', '基準の画像がない' || 切)
  WHEN f ->> '$.基準.比べる動作' AND json_type(f, '$.記録') IS NULL THEN json_object('要る', '記録')
  WHEN f ->> '$.基準.比べる動作' AND EXISTS (SELECT 1 FROM 環境の違い) THEN json_object('状態', '環境が違う', '説明', '基準を作った環境と、' || (SELECT group_concat(名, '、' ORDER BY n) FROM 環境の違い) || ' が違う' || 切)
  -- 承認のときに基準の記録へ残した SHA-256 と、今の基準の画像の SHA-256 が違うときは、承認していない画像なので比べに使わない
  WHEN f ->> '$.基準.比べる動作' AND json_type(f, '$.記録.承認') = 'object' AND f ->> '$.記録.承認.sha256' IS NOT f ->> '$.基準.sha256' THEN json_object('状態', '基準が承認と違う', '説明', '基準の画像の SHA-256 が、承認のときに基準の記録へ残した値と違う' || 切)
  WHEN json_type(f, '$.比べ') IS NULL THEN json_object('要る', '比べ')
  ELSE json_object('状態', f ->> '$.比べ.status', '違い', '比べ', '説明', CASE f ->> '$.比べ.status'
    WHEN '同じ' THEN '差なし'
    WHEN '大きさが違う' THEN '基準は ' || (f ->> '$.比べ.baseWidth') || 'x' || (f ->> '$.比べ.baseHeight') || '、今は ' || (f ->> '$.比べ.curWidth') || 'x' || (f ->> '$.比べ.curHeight')
    ELSE '違う画素 ' || (f ->> '$.比べ.diffPixels') || '(' || (f ->> '$.比べ.百分') || '%)' END || 切)
END FROM 事;
