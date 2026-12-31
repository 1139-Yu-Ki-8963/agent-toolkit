-- step 5-1 で、元の画面の見た目の現状調査結果に、画面で測った値、値の使いみちごとの見つかり方の判定、測った画面、測れなかった画面、画面に出た部品を追加した補った版を、新しい日時のフォルダに書き、画面の写真を 画面の写真/ に写す(値のそろえ方と使いみちに当たるかは、事実のプログラムが流す 決まり/測った値.sql が決め、番号は事実のプログラムが付ける)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/補った版.sql --事実 測定の事実.mjs 動作:=補う 元:=<元の結果のフォルダ> 一時:=<一時フォルダ> 結果:=<結果のフォルダ> 日時:=<開始日時>
-- 終了コード: 0 は書いた。1 は元の結果を読めないか、古い形か、形のファイルに合わないか、結果のフォルダに補った版が既にある。2 は呼び出しの誤りか、一時フォルダの JSON か assets/ の設定を読めないか形に合わないか、書けない
-- 先に: group-parts.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT v ->> '元' 元道, v ->> '結果' 結果, v ->> '日時' 日時, ifnull(v ->> '元', '') = '' OR ifnull(v ->> '一時', '') = '' OR ifnull(v ->> '結果', '') = '' OR v ->> '日時' IS NULL OR v ->> '余り' IS NOT NULL 誤 FROM (SELECT json_group_object(名前, 値) v FROM 値);
CREATE TABLE 元 AS SELECT 中身 v FROM ファイル WHERE 名前 = '元';
-- 測った値の行を、分類、そろえた値、プロパティ、画面、タグ、クラス、css ごとに 1 行にし、当たった要素を数える
CREATE TABLE 実 AS SELECT min(key) 番, value ->> '分類' 分類, value ->> '同' 同, value ->> '値' 値, value ->> 'プロパティ' 性質, value ->> '画面' 画面, value ->> 'タグ' タグ, value -> 'クラス' クラス, value ->> 'ファイル' f, value ->> '種類' 種類, count(*) n
  FROM ファイル, json_each(中身) WHERE 名前 = '測った値'
  -- 値が透明か、0 か、normal のときは、使いみちを決める材料にならないので除く。NUL の字で切れないように、JSON の字のまま比べる
  AND value -> '値' NOT IN ('"normal"', '"transparent"') AND NOT regexp('^"-?0(px|em|rem)?"$', value -> '値') AND NOT regexp('^"[rR][gG][bB][aA]\([^)]*,(\s|\\[tnfr]|\\u000b)*0\)"$', value -> '値')
  GROUP BY 分類, 同, 性質, 画面, タグ, クラス, f, 種類;
CREATE TABLE 測 AS SELECT 分類, 同, json_group_array(値 ORDER BY 番) ->> 0 値, sum(n) 計, min(番) 初, json_group_array(json_object('画面のパス', 画面, 'タグ', タグ, 'クラス', json(クラス), 'プロパティ', 性質, '当たった要素の数', n, 'ファイル', f, '種類', 種類) ORDER BY 番) 件 FROM 実 GROUP BY 分類, 同;
-- ファイルにもある値は 1 件にまとめ(同じ値が 2 件あるときは、先の 1 件)、ない値は、多く測った値から、いちばん大きい番号の次の番号を付けて追加する
CREATE TABLE 前の同 AS SELECT value ->> '分類' 分類, value ->> 'i' i, value ->> '同' 同, row_number() OVER (PARTITION BY value ->> '分類', value ->> '同' ORDER BY key) = 1 先 FROM ファイル, json_each(中身) WHERE 名前 = '元の同';
CREATE TABLE 値の行 AS SELECT c.key 分類, e.key i, CASE WHEN 件 IS NULL THEN e.value ELSE json_set(e.value, '$.出どころ', json('["ファイル","画面で測った"]'), '$.画面で測った', json(件), '$.回数', (e.value ->> '回数') + 計) END v
  FROM 元, json_each(元.v, '$.値') c, json_each(c.value) e LEFT JOIN 前の同 s ON s.分類 = c.key AND s.i = e.key AND 先 LEFT JOIN 測 ON 測.分類 = s.分類 AND 測.同 = s.同;
INSERT INTO 値の行 SELECT 分類, 1000000000 + 番, json_object('id', printf('V%03d', (SELECT max(CAST(substr(v ->> 'id', 2) AS INTEGER)) FROM 値の行) + 番), '内容の番号', 'v-' || substr(sha256(刈る(NFC(分類)) || char(10) || 刈る(NFC(値))), 1, 16), '値', 値, '書き方', 値, '回数', 計, '出現', json('[]'), '出どころ', json('["画面で測った"]'), '画面で測った', json(件))
  FROM (SELECT *, row_number() OVER (ORDER BY (SELECT min(初) FROM 測 x WHERE x.分類 = 測.分類), 計 DESC, 値) 番 FROM 測 WHERE NOT EXISTS(SELECT 1 FROM 前の同 s WHERE s.分類 = 測.分類 AND s.同 = 測.同));
-- 元が「案件の中で決まっていない」の使いみちだけに、当たる測った値を、多い順に 5 件まで入れる
CREATE TABLE 当たる AS SELECT value ->> '名' 名, value ->> '分類' 分類, value ->> 'プロパティ' 性質, value ->> 'タグ' タグ, value -> 'クラス' クラス FROM ファイル, json_each(中身) WHERE 名前 = '当たる使いみち';
CREATE TABLE 使い AS SELECT key i, value v, value ->> '$.値の使いみち.トークンの名前' 名 FROM 元, json_each(v, '$.値の使いみちごとの見つかり方');
CREATE TABLE 測当 AS SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY i ORDER BY 計 DESC, 値) 位 FROM (SELECT i, 同, json_group_array(値 ORDER BY 番) ->> 0 値, sum(n) 計, total(n * (種類 = '外の css')) 外, json_group_array(json_object('画面のパス', 画面, 'タグ', タグ, 'クラス', json(クラス), '当たった要素の数', n, 'ファイル', f, '種類', 種類) ORDER BY 番) 件
  FROM 使い JOIN 当たる USING (名) JOIN 実 USING (分類, 性質, タグ, クラス) WHERE v ->> '判定' = '案件の中で決まっていない' GROUP BY i, 同)) WHERE 位 <= 5;
CREATE TABLE 見前 AS SELECT value ->> 'i' i, value ->> 'k' k, value ->> '同' 同 FROM ファイル, json_each(中身) WHERE 名前 = '見つかった同';
CREATE TABLE 見つかり AS SELECT i, k, CASE WHEN 件 IS NULL THEN w.v ELSE json_set(w.v, '$.出どころ', json('["ファイル","画面で測った"]'), '$.画面で測った', json(件), '$.場所の数', (w.v ->> '場所の数') + 計) END v FROM (SELECT i, k, 同, (SELECT v -> '見つかった値' -> k FROM 使い WHERE 使い.i = 見前.i) v FROM 見前) w LEFT JOIN 測当 USING (i, 同)
  UNION ALL SELECT i, 1000000 + 位, json_object('値', 値, '場所の数', 計, '場所', json('[]'), '出どころ', json('["画面で測った"]'), '画面で測った', json(件)) FROM 測当 WHERE (i, 同) NOT IN (SELECT i, 同 FROM 見前);
-- 画面のパスは「/」や「?」を持ち、ファイルの名前にできないので、名前に使えない字の並びを「-」1 つに置き換える
CREATE TABLE 写 AS SELECT key i, value s, printf('画面の写真/%03d-', key + 1) || ifnull(nullif(trim((SELECT group_concat(value, '-' ORDER BY key) FROM json_each(分ける(s.value ->> '画面のパス', '[^\w぀-ヿ一-鿿\-]+'))), '-'), ''), 'root') || '.png' 名 FROM ファイル, json_each(中身) s WHERE 名前 = '画面';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/補った版.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/補った版.sql" --事実 測定の事実.mjs 動作:=補う 元:="<元の結果のフォルダ>" 一時:="<一時フォルダのパス>" 結果:="<結果のフォルダ>" 日時:="<開始日時>" の形で、もう一度実行する。', 2 FROM 引 WHERE 誤
  UNION ALL SELECT '結果', '結果のフォルダ ' || 結果 || ' に、補った版が既にある。', '1 分待ってから、もう一度依頼する。', 1 FROM 引 WHERE 在るか(つなぐ(結果, '画面の見た目の現状調査結果.json'));
CREATE VIEW 出す物(名前, 中身) AS
  -- 判定は、いちばん多い測った値の、当たった要素の数が多い側の css(同数なら外)で決める
  SELECT '補った版', json_set(v, '$.値', json((SELECT json_group_object(分類, json(w) ORDER BY 順) FROM (SELECT c.key 分類, c.id 順, (SELECT json_group_array(json(v) ORDER BY i) FROM 値の行 WHERE 値の行.分類 = c.key) w FROM json_each(元.v, '$.値') c))),
    '$.値の使いみちごとの見つかり方', json((SELECT json_group_array(json(w) ORDER BY i) FROM (SELECT 使い.i, CASE WHEN 外 IS NULL THEN v ELSE json_set(v, '$.判定', iif(外 >= 計 - 外, '画面で測った(外の css)', '画面で測った(案件の css)'), '$.見つかった値', json((SELECT json_group_array(json(v) ORDER BY v ->> '場所の数' DESC, v ->> '値', k) FROM 見つかり WHERE 見つかり.i = 使い.i))) END w FROM 使い LEFT JOIN 測当 ON 測当.i = 使い.i AND 位 = 1))),
    '$.画面の測定', json_object('版', 'screenMeasure/v1', '元の結果のフォルダ', 'design-inventory-results/' || 名前(元道), '日時', 日時,
      '測った画面', json((SELECT json_group_array(json_object('画面のパス', s ->> '画面のパス', '利用者', s -> '利用者', '最終のパス', s -> '最終のパス', '幅', s -> '幅', '高さ', s -> '高さ', '測った要素の数', json_array_length(s, '$.要素'), '写真', 名) ORDER BY i) FROM 写)),
      '測れなかった画面', json((SELECT json(中身) FROM ファイル WHERE 名前 = '測れなかった画面')), '画面に出た部品', json((SELECT json(v) FROM 画面の部品)))) FROM 元, 引
  UNION ALL SELECT 'フォルダ', json_array(つなぐ(結果, '画面の写真')) FROM 引
  UNION ALL SELECT '書く', json_group_array(json(w)) FROM (SELECT json_object('先', つなぐ(結果, '.gitignore'), '中身', '*' || char(10)) w FROM 引
    UNION ALL SELECT json_object('元', s ->> '写真ファイル', '先', つなぐ(結果, 名)) FROM 写, 引
    UNION ALL SELECT json_object('先', つなぐ(結果, '画面の見た目の現状調査結果.json'), 'json', json(中身), '形', '../references/画面の見た目の現状調査結果.schema.json') FROM ファイル, 引 WHERE 名前 = '新しい調査結果')
  UNION ALL SELECT '表示', json_array('書いた: ' || 道(結果, '画面の見た目の現状調査結果.json')) FROM 引
  UNION ALL SELECT '形の外れ', json_object('理由', '書く {先} が形のファイルに合わない({最初})。', '次', '外れの行が挙げる欄の値を、その値の元の JSON で直してから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダの測定の一覧.json と結果のフォルダの権限を確かめてから、もう一度依頼する。', '終了', 2, '止める', json('true'));
