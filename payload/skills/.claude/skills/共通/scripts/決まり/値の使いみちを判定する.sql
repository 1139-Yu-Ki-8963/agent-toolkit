-- 目的: usage-table.mjs の判定(候補にする値、当たらないセレクタの形、使われ方に当たるか、決まっているか、関係する部品、見立て、段の判定、推奨なしの理由)を、決まり/値の使いみち.sql で行って返す
-- 使い方: usage-table.mjs が judgeSync で流す。ファイル「材料」の欄は、決まり/値の使いみちの材料.sql の欄のほかに、段({名前の数, 数})と理由({使いみち, 測った, 段})
-- 出すもの: 渡した材料で決まる物だけに中身がある。候補値([番号, 値])、当([使いみちの番号, プロパティ, セレクタ])、並びの 1 件ずつ、塊(最後の要素)、外れ(当たらないセレクタの形に当たるか)、関係([使いみちの番号, 部品の番号, 定義がないクラス])、判定([使いみちの番号, 決まっているか, 判定, 見立て, 人にしてほしいこと])、段、理由
-- 先に: 値の使いみちの材料.sql
-- 先に: 値の使いみち.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 使いみちの理由 AS SELECT '理由' 名, CASE WHEN r ->> '有' = 0 OR r ->> '数' < 2
    THEN 'この使いみちらしい使われ方(' || (r ->> '呼び名') || ')が 2 か所以上ある値がない'
    ELSE 'この使いみちらしい使われ方(' || (r ->> '呼び名') || ')の場所の数が、1 番多い値と 2 番目の値で同じ' END
  || '。' || (r ->> '見立て') || '(調査の結果の「' || (r ->> '項目') || '」)' 文 FROM (SELECT j -> '$.理由.使いみち' r FROM 材) WHERE r IS NOT NULL;
-- 調査の結果の判定が「画面で測った(…)」のときは、見立てがないので、画面で測った要素を入れた場所の数から書く
CREATE VIEW 測った理由 AS SELECT '理由' 名, CASE WHEN r ->> '数' < 2
    THEN 'この使いみちらしい使われ方(' || (r ->> '呼び名') || ')が、画面で測った要素を入れても 2 か所未満'
    ELSE 'この使いみちらしい使われ方(' || (r ->> '呼び名') || ')の場所の数が、画面で測った要素を入れても、1 番多い値と 2 番目の値で同じ' END
  || '。(調査の結果の「' || (r ->> '項目') || '」の判定: ' || (r ->> '判定') || ')' 文 FROM (SELECT j -> '$.理由.測った' r FROM 材) WHERE substr(r ->> '判定', 1, 6) = '画面で測った';
CREATE VIEW 段の理由 AS SELECT '理由' 名, CASE WHEN json_array_length(r, '$.値') < r ->> '名前の数'
    THEN (r ->> '説明') || 'に当てる値が、段の名前の数(' || (r ->> '名前の数') || ' つ)そろわない(候補にできる値は ' || json_array_length(r, '$.値') || ' 種類)'
    ELSE (r ->> '説明') || 'に当てる値のうち、2 か所未満にしかない値がある(' || ifnull((SELECT group_concat(value ->> 0, '、' ORDER BY key) FROM json_each(r, '$.値') WHERE value ->> 1 < 2), '') || ')' END 文
  FROM (SELECT j -> '$.理由.段' r FROM 材) WHERE r IS NOT NULL;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '候補値', (SELECT json_group_array(json_array(i, 値)) FROM 値の候補 WHERE 測)
  UNION ALL SELECT '当', (SELECT json_group_array(json_array(u, 性質, 選)) FROM 使い当たり)
  UNION ALL SELECT '並び', (SELECT json_group_array(刈る(x.value) ORDER BY 選, x.key) FROM 選の分け, json_each(分ける(a, char(1))) x WHERE 刈る(x.value) <> '')
  UNION ALL SELECT '塊', (SELECT json_object('text', 尾, 'tag', タグ, 'classes', json(クラス)) FROM 塊 LIMIT 1)
  UNION ALL SELECT '外れ', json_quote((SELECT count(*) FROM 塊) > (SELECT count(*) FROM 使い塊))
  UNION ALL SELECT '関係', (SELECT json_group_array(json_array(u, i, json(ない))) FROM 使う部品)
  UNION ALL SELECT '判定', (SELECT json_group_array(json_array(u, 決, v ->> '判定', v ->> '見立て', v ->> '人にしてほしいこと') ORDER BY u) FROM 見つかり方 JOIN 決まり USING (u) WHERE j -> '$.使った' IS NOT NULL) FROM 材
  UNION ALL SELECT '段', json_quote(json_array_length(j, '$.段.数') = j ->> '$.段.名前の数' AND NOT EXISTS(SELECT 1 FROM json_each(j, '$.段.数') WHERE NOT ifnull(value >= 2, 0))) FROM 材
  UNION ALL SELECT '理由', json_quote((SELECT 文 FROM (SELECT * FROM 使いみちの理由 UNION ALL SELECT * FROM 測った理由 UNION ALL SELECT * FROM 段の理由)));
