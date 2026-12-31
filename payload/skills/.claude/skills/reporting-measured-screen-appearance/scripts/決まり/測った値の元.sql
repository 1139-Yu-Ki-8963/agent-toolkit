-- 目的: 決まり/測った値.sql が、共通の 決まり/値の使いみち.sql に渡す表を作る。測った要素の見た目の値を 1 つずつの行にし、表「足す値」と「使い所」に入れる
-- 使い方: 決まり/測った値.sql が「-- 先に:」で、決まり/値の使いみち.sql の前に読む。ファイル「元」(元の調査結果)と「画面」(測った画面の配列)、値「スキルのフォルダ」を渡す
CREATE TABLE 調査の引 AS SELECT 値 スキル FROM 値 WHERE 名前 = 'スキルのフォルダ';
CREATE TABLE 調査 AS SELECT 中身 戻した形 FROM ファイル WHERE 名前 = '元';
-- 測った見た目の欄、値の分類、css のプロパティ
CREATE TABLE 測欄(k INTEGER PRIMARY KEY, 欄 TEXT, 分類 TEXT, 性質 TEXT);
INSERT INTO 測欄 VALUES (1, '背景の色', '色', 'background-color'), (2, '文字の色', '色', 'color'), (3, '書体', '書体', 'font-family'), (4, '文字の大きさ', '文字の大きさ', 'font-size'), (5, '文字の太さ', '文字の太さ', 'font-weight'), (6, '行の高さ', '行の高さ', 'line-height'), (7, '内側の余白', '余白', 'padding'), (8, '外側の余白', '余白', 'margin'), (9, '角の丸み', '角の丸み', 'border-radius');
-- 決めている css がない値(ブラウザの既定か継承)は、値の候補にしない。余白と角の丸みは、辺ごとの値を別々の値にする
CREATE TABLE 測った AS SELECT row_number() OVER (ORDER BY s, e, k, min(w.key)) 番, 分類, 性質, 画面, タグ, クラス, タグ || ifnull((SELECT group_concat('.' || value, '' ORDER BY key) FROM json_each(クラス)), '') 選, css ->> 'ファイル' f, css ->> '種類' 種類, w.value 生
  FROM (SELECT s.key s, e.key e, k, 分類, 性質, s.value ->> '画面のパス' 画面, e.value ->> 'タグ' タグ, e.value -> 'クラス' クラス, e.value -> '見た目' -> 欄 -> 'css' css, e.value -> '見た目' -> 欄 ->> '値' 値
      FROM ファイル, json_each(中身) s, json_each(s.value, '$.要素') e, 測欄 WHERE 名前 = '画面') x, json_each(iif(分類 IN ('余白', '角の丸み'), 分ける(値, ' '), json_array(値))) w
  WHERE css <> 'null' GROUP BY s, e, k, w.value;
CREATE TABLE 足す値 AS SELECT 分類 種類, 番 i, 生 値 FROM 測った;
CREATE TABLE 使い所 AS SELECT DISTINCT 性質, 選 FROM 測った;
