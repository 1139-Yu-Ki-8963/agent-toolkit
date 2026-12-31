-- 作業の前後の写真の、幅 1 つ分の理由と結果を決める。画面の記録.mjs の after が使う
-- 引数: 幅:=<幅 1 つ分の事実。比べる前は 前、後(撮れないときは null)、開けない理由。比べたあとは 比べ。字は JSON の字の中身の書き方で渡す>
-- 終了コード: 0 は決めた。出す物の 答え は { 理由, 結果 }。理由 がなければ null、比べる前の 結果 は null
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('幅');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '幅';
CREATE VIEW 比べる前 AS SELECT nullif(concat_ws('。',
  CASE
    WHEN j ->> '$."前"."状態"' = '開けない' THEN '作業の前は開けなかった(' || (j ->> '$."前"."理由"') || ')'
    WHEN NOT j ->> '$."前"."写真がある"' THEN '前の写真がない'
  END,
  CASE WHEN j ->> '$."前"."写真がある"' AND j ->> '$."前"."今のハッシュ"' IS NOT j ->> '$."前"."記録のハッシュ"' THEN '前の写真が記録と違う' END,
  CASE WHEN j ->> '$."前"."写真がある"' AND NOT j ->> '$."前"."安定"' THEN '作業の前の写真が安定しない' END,
  CASE WHEN j ->> '$."後"' IS NULL THEN '作業の後は開けない(' || (j ->> '$."開けない理由"') || ')' END,
  CASE WHEN NOT j ->> '$."後"."安定"' THEN '作業の後の写真が安定しない' END,
  '作業の前と環境(' || (SELECT group_concat(k.value, '、' ORDER BY k.key)
    FROM json_each('["platform","browserVersion","devicePixelRatio","locale","timezone"]') k
    WHERE j ->> '$."後"' IS NOT NULL
      AND j ->> ('$."後"."前の環境"."' || k.value || '"') IS NOT j ->> ('$."後"."後の環境"."' || k.value || '"')) || ')が違う'
), '') AS 理由 FROM 元;
CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', (SELECT CASE
  WHEN j ->> '$."比べ"' IS NULL THEN json_object('理由', (SELECT 理由 FROM 比べる前), '結果', NULL)
  ELSE json_object(
    '理由', CASE WHEN j ->> '$."比べ"."前の高さ"' IS NOT j ->> '$."比べ"."後の高さ"'
      THEN 'ページの高さが ' || (j ->> '$."比べ"."前の高さ"') || 'px から ' || (j ->> '$."比べ"."後の高さ"') || 'px に変わった' END,
    '結果', CASE WHEN j ->> '$."比べ"."変わった"' THEN '変わった' ELSE '変わらない' END)
  END FROM 元);
