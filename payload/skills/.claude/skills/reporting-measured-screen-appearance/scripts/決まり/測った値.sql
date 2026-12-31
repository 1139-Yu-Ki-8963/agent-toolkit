-- 目的: 決まり/補った版.sql に渡す材料として、測った要素の値を、共通の 決まり/値の使いみち.sql のそろえ方で候補にし、使われ方に当たる値の使いみちを決める
-- 使い方: 測定の事実.mjs の augment が judgeSync で流す。出す物は、測った値(候補にする値の行)、当たる使いみち、元の値(元の調査結果の値のうち、候補にする値)
-- 先に: 測った値の元.sql
-- 先に: ../../../共通/scripts/決まり/値の使いみち.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- 要素の多い画面で、行の突き合わせが遅くならないための索引
CREATE INDEX 値の候補の鍵 ON 値の候補(i) WHERE 測;
CREATE INDEX 使い当たりの所 ON 使い当たり(性質, 選);
CREATE TABLE 候補の行 AS SELECT m.番, m.分類, c.値, m.性質, m.画面, m.タグ, m.クラス, m.選, m.f, m.種類 FROM 測った m JOIN 値の候補 c ON c.測 AND c.i = m.番;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '測った値', (SELECT json_group_array(json_object('分類', 分類, '値', 値, 'プロパティ', 性質, '画面', 画面, 'タグ', タグ, 'クラス', json(クラス), 'ファイル', f, '種類', 種類) ORDER BY 番) FROM 候補の行)
  UNION ALL SELECT '当たる使いみち', (SELECT json_group_array(json_object('名', 名, '分類', 分類, 'プロパティ', 性質, 'タグ', タグ, 'クラス', json(クラス))) FROM (
    SELECT DISTINCT u.v ->> 'トークンの名前' 名, r.分類, r.性質, r.タグ, r.クラス FROM 候補の行 r JOIN 使い当たり h ON h.性質 = r.性質 AND h.選 = r.選 JOIN 使い u ON u.u = h.u AND u.種類 = r.分類))
  UNION ALL SELECT '元の値', (SELECT json_group_array(json_object('分類', 種類, 'i', i, '値', 値)) FROM 値の候補 WHERE NOT 測);
