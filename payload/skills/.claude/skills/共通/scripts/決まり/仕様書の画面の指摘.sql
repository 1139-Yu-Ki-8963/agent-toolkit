-- 仕様書をブラウザで測る.js がブラウザで得た事実から、はみ出し、モーダルの頭の形、流す人向けの語、バッククォート、折り返し、Esc で閉じるかを決める。件数と並びの比べは 決まり/仕様書の確かめ.sql が持つ
-- 入力: 事実 の欄「行」は、事実の配列。欄「種」ごとの欄は下の各文のとおり。字は呼ぶ側に残し、文の中の {名} {字} の印は呼ぶ側が入れる
-- 出す物: 判定(事実と同じ順の配列)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事 AS SELECT CAST(e.key AS INTEGER) AS i, e.value ->> '$."種"' AS 種, e.value ->> '$.w' AS w, e.value AS j FROM ファイル f, json_each(f.中身, '$."行"') e WHERE f.名前 = '事実';
-- はみ出し: 欄「要素」は [[scrollWidth, clientWidth, 箱があるか, 横に動く枠の中か, overflow-x, text-overflow]]。外れは、中の幅があり、中の字の幅が 1px を超えて広い要素。名は 5 件まで出し、残りは数にする
-- 箱がない要素、横に動く枠(overflow-x が auto か scroll)とその中の要素は数えない。省略の印を出す要素も数えない(指摘の一覧の行は、押すと全文を開くので、1 行に収めて省略の印を出す)
CREATE TABLE 外れ AS SELECT 事.i AS i, CAST(e.key AS INTEGER) AS k, row_number() OVER (PARTITION BY 事.i ORDER BY CAST(e.key AS INTEGER)) AS n
  FROM 事, json_each(事.j, '$."要素"') e WHERE 事.種 = 'はみ出し' AND e.value ->> 0 > (e.value ->> 1) + 1 AND e.value ->> 1 > 0
    AND e.value ->> 2 AND NOT e.value ->> 3 AND e.value ->> 4 NOT IN ('auto', 'scroll') AND e.value ->> 5 <> 'ellipsis';
-- 折り返し: 欄「項目」は [[[top, bottom, width, height]]]。上から順に見て、前の箱の下(2px の重なりまで)に出た箱を新しい行と数え、2 行以上を出す
CREATE TABLE 箱 AS SELECT 事.i AS i, CAST(p.key AS INTEGER) AS k, r.value ->> 0 AS t, r.value ->> 1 AS b, CAST(r.key AS INTEGER) AS o
  FROM 事, json_each(事.j, '$."項目"') p, json_each(p.value) r WHERE 事.種 = '折り返し' AND r.value ->> 2 > 0 AND r.value ->> 3 > 0;
CREATE TABLE 行数 AS SELECT i, k, sum(前 IS NULL OR t >= 前 - 2) AS n FROM (SELECT i, k, t, max(b) OVER (PARTITION BY i, k ORDER BY t, o ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS 前 FROM 箱) GROUP BY i, k;
CREATE TABLE 語(o INTEGER, 語 TEXT);
INSERT INTO 語 SELECT key, value FROM json_each('["もう一度流す","回目","前の回","スキルを流し直す","チャットで伝える"]');
CREATE TABLE 判(i INTEGER, v TEXT);
INSERT INTO 判 SELECT i, json_object('bad', json((SELECT json_group_array(k ORDER BY n) FROM 外れ WHERE 外れ.i = 事.i AND n <= 5)), 'more', max(0, (SELECT count(*) FROM 外れ WHERE 外れ.i = 事.i) - 5)) FROM 事 WHERE 種 = 'はみ出し';
-- モーダルの頭: 対象の行は枠の内の幅いっぱい、結果、日付、人、環境は 1 行([高さ, 行の高さ])、道具のボタンは 3 個か 4 個、見える文にバッククォートがない、ID、確かめること、対象、結果の札、実施日、実施者、実施した環境が文書の中でこの順(欄「順」は各要素の番号)(外れかは 決まり/仕様書の確かめ.sql が決める)
INSERT INTO 判 SELECT i, json_object('objectFull', json(iif(j ->> '$."行の幅"' >= (j ->> '$."内の幅"') - 1, 'true', 'false')),
    'oneLine', json((SELECT json_group_array(json(iif(e.value ->> 0 <= (e.value ->> 1) * 1.5, 'true', 'false')) ORDER BY e.key) FROM json_each(j, '$."高さ"') e)),
    'tools', json(iif(j ->> '$."ボタン"' IN (3, 4), 'true', 'false')), 'backtick', json(iif(instr(j ->> '$."文"', '`') > 0, 'true', 'false')),
    'inOrder', json(iif(EXISTS (SELECT 1 FROM json_each(j, '$."順"') a, json_each(j, '$."順"') b WHERE b.key = a.key + 1 AND b.value <= a.value), 'false', 'true'))) FROM 事 WHERE 種 = '頭';
INSERT INTO 判 SELECT i, json((SELECT json_group_array('文: ' || w || 'px の {名} の見える文に、「' || 語 || '」がある' ORDER BY o) FROM 語 WHERE instr(事.j ->> '$."文"', 語) > 0)) FROM 事 WHERE 種 = '語';
INSERT INTO 判 SELECT i, iif(instr(j ->> '$."文"', '`') > 0, json_array('バッククォート: ' || w || 'px の画面「{名}」の見える文に、バッククォートの字が出る'), json_array()) FROM 事 WHERE 種 = '引用符';
INSERT INTO 判 SELECT i, json_object('項目', json((SELECT json_group_array(k ORDER BY k) FROM 行数 WHERE 行数.i = 事.i AND n > 1)), '文', '折り返し: ' || w || 'px の画面「{名}」で、{字} が 1 行に収まらない') FROM 事 WHERE 種 = '折り返し';
INSERT INTO 判 SELECT i, iif(j ->> '$."開"', json_array('モーダル: ' || w || 'px で Esc を押しても、モーダルが閉じない'), json_array()) FROM 事 WHERE 種 = '閉じる';
CREATE VIEW 出す物(名前, 中身) AS SELECT '判定', json_group_array(json(v) ORDER BY i) FROM (SELECT 事.i, coalesce(判.v, 'null') AS v FROM 事 LEFT JOIN 判 USING (i));
