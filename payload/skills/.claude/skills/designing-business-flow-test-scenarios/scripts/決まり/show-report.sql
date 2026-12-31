-- シナリオを作ったことを伝える 11 行を出す。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/show-report.sql" シナリオ=<シナリオの JSON> html:=<シナリオの HTML>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'シナリオのパス') AS p, (SELECT 値 FROM 値 WHERE 名前 = 'html') AS h, (SELECT 中身 FROM ファイル WHERE 名前 = 'シナリオ') AS j;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が、node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/show-report.sql" シナリオ=<シナリオの JSON のパス> html:=<シナリオの HTML のパス> の形でない', '引数をこの形にそろえて、もう一度実行する', 2 FROM v WHERE ifnull(p, '') = '' OR ifnull(h, '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT p, p || ' を JSON として読めない(' || e.値 || ')', '前の step が JSON を書いたかを確かめてから、もう一度実行する', 1 FROM v, 値 e WHERE e.名前 = 'シナリオの誤り';
CREATE VIEW 節 AS SELECT *, json_extract(j, '$."節"') AS s, json_extract(j, '$."節"."今回の状態"') AS st, json_extract(j, '$."節"."今回の状態"."前の回"') = 'なし' AS 初回 FROM v;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(
  'シナリオを作りました',
  '- シナリオの JSON: ' || p,
  '- シナリオの HTML: ' || h,
  '- シナリオ: ' || json_array_length(j, '$."シナリオ"') || ' 件(追加したシナリオ: ' || ifnull((SELECT group_concat(value, '、') FROM json_each(st, '$."追加したシナリオ"')), 'なし') || ')',
  '- 網羅: 確かめている ' || (SELECT count(*) FROM json_each(s, '$."網羅"') WHERE json_extract(value, '$."網羅"') = '○') || ' 件、確かめていない ' || (SELECT count(*) FROM json_each(s, '$."網羅"') WHERE json_extract(value, '$."網羅"') = '×') || ' 件、全 ' || json_array_length(s, '$."網羅"') || ' 件(' || p || ' の `節.網羅`)',
  '- 前の回との差: ' || CASE WHEN 初回 THEN 'なし(この工程の 1 回目)' ELSE '消えた指摘 ' || json_array_length(st, '$."消えた指摘"') || ' 件、増えた指摘 ' || json_array_length(st, '$."増えた指摘"') || ' 件、残った指摘 ' || json_array_length(st, '$."残った指摘"') || ' 件、仮に決めた点 ' || json_extract(st, '$."仮に決めた点の件数"."前の回"') || ' 件 → ' || json_extract(st, '$."仮に決めた点の件数"."今回"') || ' 件' END,
  '- 足りない箇所: ' || json_array_length(s, '$."足りない箇所"') || ' 件(' || p || ' の `節.足りない箇所`)',
  '- 仮に決めた点: ' || json_array_length(s, '$."仮に決めた点"') || ' 件(' || p || ' の `節.仮に決めた点`)',
  '- 指摘: ' || (SELECT group_concat(k.value || ' ' || (SELECT count(*) FROM json_each(s, '$."業務の資料への指摘"') f WHERE json_extract(f.value, '$."種類"') = k.value) || ' 件', '、') FROM json_each('["欠落","矛盾","曖昧"]') k) || '(' || p || ' の `節.業務の資料への指摘`)',
  '- 読んだ範囲: ' || json_array_length(s, '$."読んだ範囲"."ファイル"') || ' ファイルの、確定した置き場の見出しを読んだ(' || p || ' の `確定した置き場`)',
  '- 数えなかった流れ: ' || (SELECT count(*) FROM json_each(ifnull(json_extract(j, '$."数えた流れ"'), '[]')) f WHERE NOT ifnull(json_extract(f.value, '$."数える"'), 0)) || ' 件(' || p || ' の `数えた流れ`)'
) FROM 節;
