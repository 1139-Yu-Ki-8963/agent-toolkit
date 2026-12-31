-- 目的: 画面で測った要素を、部品の使いみちの表(assets/部品の使いみちの表.json)で 9 つの部品の使いみちに分け、使いみちごとに、タグとクラスと見た目が同じ要素を 1 件にまとめて、回数の多い順の見た目の種類にする
-- 使い方: 決まり/補った版.sql が先に読む。表「ファイル」の 表(部品の使いみちの表の中身)と 画面(測った画面の配列)から、ビュー「画面の部品」を作る
-- 出すもの: ビュー「画面の部品」の欄 v。(使いみち、標準のタグ、見た目の種類)の配列。結果の JSON の欄「画面に出た部品」にする
-- 結果の JSON の欄の順(作るスキルの見本の画面の部品の並びと同じ)
CREATE VIEW 順(i, 使いみち) AS VALUES (1, '画面の題名'), (2, 'ボタン'), (3, '入力欄'), (4, '選択欄'), (5, 'メッセージの欄'), (6, '一覧の表'), (7, '一覧の見出しのセル'), (8, '一覧のセル'), (9, 'ページ送りのリンク');
-- 条件は、表の順に 1 行ずつ。条件の中の欄は「かつ」で結ぶ
CREATE VIEW 条件 AS SELECT r.key ri, r.value ->> '使いみち' 使いみち, r.value ->> '標準のタグ' 標準, c.value c FROM ファイル, json_each(ファイル.中身, '$.使いみち') r, json_each(r.value, '$.条件') c WHERE ファイル.名前 = '表';
CREATE VIEW 要素 AS SELECT s.key si, e.key ei, s.value ->> '画面のパス' 画面, e.value e, e.value ->> 'タグ' タグ, lower(e.value ->> 'タグ') 小,
  lower(ifnull(e.value ->> '種類の属性', '')) 属性, ifnull(e.value ->> '独自のタグ', 0) 独自
  FROM ファイル, json_each(ファイル.中身) s, json_each(s.value, '$.要素') e WHERE ファイル.名前 = '画面';
-- 要素の使いみちは、表を上から見て最初に当たった物。当たらない要素は出さない
CREATE VIEW 分け AS SELECT x.*, (SELECT ri FROM 条件 c WHERE
    (c.c -> 'タグ' IS NULL OR EXISTS(SELECT 1 FROM json_each(c.c, '$.タグ') WHERE value = x.小))
    AND (c.c -> '種類の属性' IS NULL OR EXISTS(SELECT 1 FROM json_each(c.c, '$.種類の属性') WHERE value = x.属性))
    AND (c.c -> 'クラスに含む語' IS NULL OR EXISTS(SELECT 1 FROM json_each(x.e, '$.クラス') k, json_each(c.c, '$.クラスに含む語') w WHERE instr(lower(k.value), w.value) > 0))
    AND (c.c -> '独自のタグ名に含む語' IS NULL OR (x.独自 AND EXISTS(SELECT 1 FROM json_each(c.c, '$.独自のタグ名に含む語') w WHERE instr(x.小, w.value) > 0)))
    -- 「th」のような短い語は、含むかどうかだけでは別の語の一部にも当たるので、表が正規表現で書いた区切りの位置で比べる
    AND (c.c ->> '独自のタグ名の正規表現' IS NULL OR (x.独自 AND regexp(c.c ->> '独自のタグ名の正規表現', x.小)))
  ORDER BY ri LIMIT 1) ri FROM 要素 x;
-- クラスを書いた順が違っても同じ見た目の要素を 1 件にまとめる。クラスは、呼ぶ側が並べ替えて渡す
CREATE VIEW 件 AS SELECT si * 1000000000 + ei 番, c.使いみち, 画面, e, タグ,
  (SELECT json_group_array(value) FROM (SELECT value FROM json_each(x.e, '$.クラス') ORDER BY key)) クラス,
  e -> '種類の属性' 属性,
  (SELECT json_object('背景の色', 見 -> '背景の色' -> '値', '文字の色', 見 -> '文字の色' -> '値', '書体', 見 -> '書体' -> '値', '文字の大きさ', 見 -> '文字の大きさ' -> '値', '文字の太さ', 見 -> '文字の太さ' -> '値', '行の高さ', 見 -> '行の高さ' -> '値', '内側の余白', 見 -> '内側の余白' -> '値', '外側の余白', 見 -> '外側の余白' -> '値', '枠線', 見 -> '枠線' -> '値', '角の丸み', 見 -> '角の丸み' -> '値') FROM (SELECT x.e -> '見た目' 見)) 見た目
  FROM 分け x JOIN (SELECT DISTINCT ri, 使いみち FROM 条件) c USING (ri);
CREATE VIEW 組 AS SELECT 使いみち, タグ, クラス, ifnull(属性, 'null') 属性, 見た目, count(*) 回数, min(番) 初 FROM 件 GROUP BY 使いみち, タグ, クラス, ifnull(属性, 'null'), 見た目;
CREATE VIEW 当たり AS SELECT 件.使いみち, 件.タグ, 件.クラス, ifnull(件.属性, 'null') 属性, 件.見た目, 件.画面, a.value -> 'css' css FROM 件, json_each(件.e, '$.見た目') a
  WHERE a.key IN ('背景の色', '文字の色', '書体', '文字の大きさ', '文字の太さ', '行の高さ', '内側の余白', '外側の余白', '枠線', '角の丸み');
-- 多く使われている見た目から並べる。同じ回数の件は、見た目の文字の順(同じ見た目は、先に出た順)。画面のパスと css は、測った順に依らない並びにする
CREATE VIEW 種類 AS SELECT 使いみち, json_object('タグ', タグ, 'クラス', json(クラス), '種類の属性', json(属性), '見た目', json(見た目), '回数', 回数,
  '画面のパス', json((SELECT json_group_array(画面) FROM (SELECT DISTINCT 画面 FROM 当たり t WHERE t.使いみち = g.使いみち AND t.タグ = g.タグ AND t.クラス = g.クラス AND t.属性 = g.属性 AND t.見た目 = g.見た目 ORDER BY 画面))),
  '決めているcss', json((SELECT json_group_array(json_object('ファイル', f, '種類', k)) FROM (SELECT DISTINCT css ->> 'ファイル' f, css ->> '種類' k FROM 当たり t WHERE t.使いみち = g.使いみち AND t.タグ = g.タグ AND t.クラス = g.クラス AND t.属性 = g.属性 AND t.見た目 = g.見た目 AND css IS NOT NULL AND css <> 'null' ORDER BY k || f)))) v, 回数, 見た目, 初 FROM 組 g;
CREATE VIEW 画面の部品(v) AS SELECT (SELECT json_group_array(json(o)) FROM (
  SELECT json_object('使いみち', o.使いみち, '標準のタグ', (SELECT 標準 FROM 条件 c WHERE c.使いみち = o.使いみち LIMIT 1),
    '見た目の種類', json((SELECT json_group_array(json(v)) FROM (SELECT v FROM 種類 k WHERE k.使いみち = o.使いみち ORDER BY 回数 DESC, 見た目, 初)))) o
  FROM 順 o WHERE EXISTS(SELECT 1 FROM 件 WHERE 件.使いみち = o.使いみち) ORDER BY o.i));
