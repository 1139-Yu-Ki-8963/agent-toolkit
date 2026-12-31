-- 今回の答えで決めた仮を、中身のハッシュと識別と番号を付けて、決めた記録に追記した全文を、一時フォルダの書く中身のフォルダに作る(step 6-4)。前の行は書き換えず消さない。追記が 0 件で出力先に記録があるときは書かない。
-- 入力は テスト=<テストケースの JSON> 一時:=<一時フォルダ> 出力:=<出力先のフォルダ> 記録=<出力先のフォルダ>/決めた記録-<工程>.json 元の記録=<テストケースの JSON があるフォルダ>/決めた記録-<工程>.json 決めた値の一覧=<一時フォルダ>/決めた値の一覧.json
-- 終了は 0、4(書く先に今ある決めた記録を書き換える)、1(読めない、形の外れ、仮が節にないか決めた仮、書けない)、2(引数)
-- 先に: 仮の共通.sql
-- 先に: 前の記録.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 答え AS SELECT e.key AS 順, e.value ->> '$."仮の番号"' AS n, e.value AS d, e.value ->> '$."決めた値"' AS 値
  FROM ファイル f, json_each(f.中身, '$."決めた値"') e WHERE f.名前 = '決めた値の一覧' AND e.value ->> '$."由来"' = '今回の答え';
-- 同じ (仮の番号, 中身のハッシュ) の有効な行(後ろの行)と値が同じ答えは、行を追加しない
CREATE VIEW 追記 AS SELECT ROW_NUMBER() OVER (ORDER BY a.順) AS 連, a.順, a.n, a.d, x.h, x.id FROM 答え a JOIN 識別 x ON x.番号 = a.n
  WHERE a.値 IS NOT ifnull((SELECT b.値 FROM 答え b WHERE b.n = a.n AND b.順 < a.順 ORDER BY b.順 DESC LIMIT 1),
    (SELECT 記.d ->> '$."決めた値"' FROM 記録の行 記 WHERE 記.n = a.n AND 記.h = x.h ORDER BY 記.順 DESC LIMIT 1));
CREATE VIEW 最大 AS SELECT ifnull((SELECT max(CAST(substr(d ->> '$."番号"', 2) AS INTEGER)) FROM 記録の行), 0) AS m;
CREATE VIEW 全部(順, d) AS SELECT 順, d FROM 記録の行
  UNION ALL SELECT 1000000 + 連, json_object('識別', id, '番号', printf('D%03d', m + 連), '仮の番号', n, '決めた値', d ->> '$."決めた値"', '決めた人', d ->> '$."決めた人"', '決めた日', d ->> '$."決めた日"', '中身のハッシュ', h) FROM 追記, 最大;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 順, 場所, 理由, 直し方, 終了 FROM 記録の問題
  UNION ALL SELECT 1.5, '引数', '引数が足りない', '決めた値の一覧= を渡す', 2 WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '決めた値の一覧のパス')
  UNION ALL SELECT 3.5, p, '工程が読めない', 'テストケースの JSON の工程を確かめる', 1 FROM v WHERE ifnull((SELECT json_type(j, '$."工程"') FROM テスト), '') <> 'text' OR 工程 = ''
  UNION ALL SELECT 6, 道, 理由, 次, 1 FROM 読めない WHERE 名 = '決めた値の一覧'
  UNION ALL SELECT 6, 名, 理由, 次, 1 FROM 外れの問題 WHERE 名 = '決めた値の一覧'
  UNION ALL SELECT 7, p, '節「仮に決めた点」が配列でない', 'テストケースの JSON の形を確かめる', 1 FROM v WHERE 配列 = 0
  UNION ALL SELECT 8 + a.順 / 100000.0, p,
      CASE WHEN NOT EXISTS (SELECT 1 FROM 仮の行 r WHERE r.番号 = a.n) THEN '仮 ' || a.n || ' が節「仮に決めた点」にない' ELSE '仮 ' || a.n || ' は既に決めた仮で、中身のハッシュを作れない' END,
      CASE WHEN NOT EXISTS (SELECT 1 FROM 仮の行 r WHERE r.番号 = a.n) THEN '答えの仮の番号を確かめる' ELSE '決めた仮を答えに入れない' END, 1
    FROM 答え a, v WHERE NOT EXISTS (SELECT 1 FROM 中身 x WHERE x.番号 = a.n)
  UNION ALL SELECT 9, p, '番号が D999 を超える', '決めた記録のファイルを確かめる', 1 FROM v, 最大 WHERE (SELECT count(*) FROM 追記) > 0 AND m + (SELECT count(*) FROM 追記) > 999) ORDER BY 順;
CREATE VIEW w AS SELECT v.*, 一時 || '/書く中身' AS 下書きのフォルダ, 一時 || '/書く中身/' || 名 AS 下書き,
  (SELECT count(*) FROM 追記) AS 追記数, 在るか(記録の先) AS 先がある FROM v;
CREATE VIEW x AS SELECT *, 追記数 = 0 AND 先がある AS 変更なし FROM w;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT 'フォルダ', json_array(下書きのフォルダ) FROM x
  UNION ALL SELECT '書く', CASE WHEN 変更なし THEN json_array() ELSE json_array(json_object('先', 下書き, 'json', json_object('版', '1', '工程', 工程, '決めた記録', json((SELECT json_group_array(json(d) ORDER BY 順) FROM 全部))))) END FROM x
  UNION ALL SELECT '書けない', json_object('理由', (SELECT 下書きのフォルダ FROM x) || ' に書けない', '次', '一時フォルダの権限を確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '終了', CASE WHEN NOT 変更なし AND 先がある THEN 4 ELSE 0 END FROM x
  UNION ALL SELECT '表示', json_array('' || json_object('記録のパス', 記録の先, '追記した件数', 追記数, '記録の件数', (SELECT count(*) FROM 全部), '変更なし', json(CASE WHEN 変更なし THEN 'true' ELSE 'false' END),
    '書く一覧', json(CASE WHEN 変更なし THEN '[]' ELSE json_array(json_object('書く先', 記録の先, '一時フォルダの中のパス', 下書き)) END),
    '上書きするパスの一覧', json(CASE WHEN NOT 変更なし AND 先がある THEN json_array(記録の先) ELSE '[]' END))) FROM x;
