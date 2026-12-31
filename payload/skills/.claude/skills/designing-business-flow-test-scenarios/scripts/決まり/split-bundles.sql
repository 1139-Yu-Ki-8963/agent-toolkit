-- 確定した置き場の業務の資料の見出しを、本文の行の数の和が 2000 行を超えない束に、置き場の順に切り、束の一覧の JSON を書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/split-bundles.sql --事実 places-to-headings.mjs 一時:=<一時フォルダのパス> 作業:=<作業フォルダ>
-- 終了: 0 は書けた。1 は読めないか、業務の資料の見出しが 0 件か、書く JSON が形のファイルに合わないか、書けない。2 は引数の誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 結果(v) AS SELECT 中身 FROM ファイル WHERE 名前 = '見出しの結果';
CREATE VIEW 対象(i, ファイル, 見出し, 範囲, 行数) AS
  SELECT row_number() OVER (ORDER BY CAST(j.key AS INTEGER)), j.value ->> 'ファイル', COALESCE(NULLIF(j.value ->> '見出し', ''), '(見出しの前)'), j.value ->> '行の範囲',
    CAST(iif(instr(j.value ->> '行の範囲', '-'), substr(j.value ->> '行の範囲', instr(j.value ->> '行の範囲', '-') + 1), j.value ->> '行の範囲') AS INTEGER)
      - CAST(j.value ->> '行の範囲' AS INTEGER) + 1
  FROM 結果, json_each(結果.v, '$.headings') j WHERE j.value ->> '種類' = '業務の資料';
-- 1 つ前の束に足すと 2000 行を超えるときだけ、新しい束を始める(1 つの見出しが超えても、その見出しだけで 1 つの束にする)
CREATE VIEW 束(i, 番号, 和) AS
  WITH RECURSIVE r(i, 番号, 和) AS (
    SELECT i, 2, 行数 FROM 対象 WHERE i = 1
    UNION ALL SELECT t.i, r.番号 + (r.和 + t.行数 > 2000), iif(r.和 + t.行数 > 2000, t.行数, r.和 + t.行数) FROM r JOIN 対象 t ON t.i = r.i + 1)
  SELECT * FROM r;
CREATE VIEW 一覧表(番号, v) AS SELECT b.番号, json_object('部分の番号', b.番号, '見出し', json_group_array(json_object('ファイル', t.ファイル, '見出し', t.見出し, '行の範囲', t.範囲, '行の数', t.行数) ORDER BY t.i))
  FROM 束 b JOIN 対象 t ON t.i = b.i GROUP BY b.番号;
CREATE VIEW 引数(一時) AS SELECT a.値 FROM 値 a, 値 b WHERE a.名前 = '一時' AND b.名前 = '作業' AND a.値 <> '' AND b.値 <> '' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が、一時:=<一時フォルダのパス> 作業:=<作業フォルダ> の形でない', '引数をこの形にそろえて、もう一度実行する', 2 WHERE NOT EXISTS (SELECT 1 FROM 引数)
  UNION ALL SELECT '置き場.json', '置き場.json を読めない(' || 値 || ')', '読む範囲を確定する step を実行してから、もう一度実行する', 1 FROM 値 WHERE 名前 = '読めない' AND EXISTS (SELECT 1 FROM 引数)
  UNION ALL SELECT '置き場', (SELECT group_concat(j.value, ' / ' ORDER BY CAST(j.key AS INTEGER)) FROM 結果, json_each(結果.v, '$.errors') j), '読む範囲を確定する step をもう一度実行してから、もう一度実行する', 1
    FROM 結果 WHERE json_array_length(v, '$.errors') > 0
  UNION ALL SELECT '置き場', '業務の資料の見出しが 0 件で、シナリオを作る材料がない', '入力の定義の「資料との対応」に、業務の資料を指してから、もう一度頼む', 1
    FROM 結果 WHERE json_array_length(v, '$.errors') = 0 AND NOT EXISTS (SELECT 1 FROM 対象);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 一時 || '/束の一覧.json', 'json', json((SELECT json_group_array(json(v) ORDER BY 番号) FROM 一覧表)), '形', '../references/束の一覧の形.schema.json')) FROM 引数
  UNION ALL SELECT '形の外れ', json_object('理由', '書く {先} が形のファイル {形} に合わない({最初})', '次', '置き場.json を確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない', '次', '置き場.json を確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '表示', json_array('' || json_object('束の件数', count(*), '部分の番号', json_group_array(番号 ORDER BY 番号))) FROM 一覧表;
