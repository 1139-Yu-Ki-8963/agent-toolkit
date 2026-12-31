-- 入力の定義の形の外れを、止める物と知らせて進む物に分け、業務のページ、条件の表、シナリオに要る情報の資料がそろうかを決める。read-definition.mjs が、調べた事実がそろった順に、入力の一部だけを渡して 3 回呼ぶ。見つからない資料と、読まずに進む知らせも決める
-- 入力(中身。1 回に渡すのは 1 つの段の分だけ): 形の外れ=形の制約が返す外れの配列 {種, 道, 余分, 文}、前の外れ=決まり/入力の定義の確かめ.sql の問題の文の配列、ページ={フォルダ=業務の資料のフォルダがあるか, 件=見つけたページの道の配列}
--   | 資料=読む資料の配列 {パス, 組=業務のページから決めた値ごとに当たった条件の表の道の配列, 外れ=見出しの外れの配列}、残る表=読まないまま残った条件の表の配列 {道, 名=最初の見出しの名前}
--   | 探し=(資料、残る表と同じ回)読む資料の配列 {情報, 種類, パス, 名=パスの {名前}, 無い=値の選びでファイルが無いとした [{名前}, 値] の配列, 組=[{c: 当てた値, n: 当たったファイルの件数}]}
--   | 項目=工程の情報の項目(シナリオに要る情報の項目.json の 1 工程)、ある情報=読む置き場がある情報の配列。値: 業務、ページの道、ページの行
-- 問題 の終了は、資料が無いときだけ 5。出す物: 指摘=足りない箇所の配列、仮=仮に決めた点にする情報の配列、無い資料=見つからない資料の配列
CREATE TABLE 要る入力 AS SELECT '業務' AS 名前;
CREATE TABLE 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '業務') AS 業務, (SELECT 中身 FROM ファイル WHERE 名前 = 'ページ') AS 頁, ifnull((SELECT 中身 FROM ファイル WHERE 名前 = '前の外れ'), '[]') AS 前;
CREATE TABLE 要素 AS SELECT 名前 AS 入力, key AS k, value AS v FROM ファイル, json_each(中身) WHERE 名前 IN ('形の外れ', '資料', '残る表');

-- 書いていなくても読む範囲が変わらない外れ(知らない欄、空の備考と見出しと根拠)では止めない。知らない情報の名前は、決まり/入力の定義の確かめ.sql が知らせる
CREATE TABLE 形 AS SELECT k, v ->> '$.種' AS 種, v ->> '$.道' AS 道, 末, v ->> '$.余分' AS 余分, v ->> '$.文' AS 文, CASE WHEN v ->> '$.種' = 'enum' AND 末 = '情報' THEN '見ない' WHEN v ->> '$.種' = 'additionalProperties' THEN '知らない欄'
    WHEN v ->> '$.種' = 'minLength' AND 末 IN ('備考', '見出し', '根拠') THEN '空' ELSE '止める' END AS 扱い FROM (SELECT k, v, 分ける(v ->> '$.道', '/') ->> '$[#-1]' AS 末 FROM 要素 WHERE 入力 = '形の外れ');
CREATE TABLE 探 AS SELECT e.key AS k, e.value AS v FROM ファイル, json_each(中身) e WHERE 名前 = '探し';
CREATE TABLE 探の組 AS SELECT k, c.key AS g, c.value ->> '$.c' AS c, c.value ->> '$.n' AS n, json_remove(c.value ->> '$.c', '$."{業務}"') AS 他 FROM 探, json_each(v, '$.組') c;
CREATE VIEW 知らせ(文) AS SELECT 文 FROM (
  SELECT 1 AS 段, k, CASE 扱い WHEN '空' THEN '入力の定義の ' || 道 || ' が空なので、書いていないものとして扱う' ELSE '入力の定義の ' || coalesce(nullif(道, ''), '/') || ' の欄「' || 余分 || '」は、このスキルが知らない欄なので使わない' END AS 文 FROM 形 WHERE 扱い IN ('空', '知らない欄')
  -- どの値でもファイルが無い資料は、読まずに進む
  UNION ALL SELECT 2, k, '「' || (v ->> '$.情報') || '」の資料 ' || (v ->> '$.パス') || ' は、業務「' || 業務 || '」には無いので、読まずに進む' FROM 探, 引 WHERE NOT EXISTS (SELECT 1 FROM 探の組 x WHERE x.k = 探.k AND x.n > 0)
) ORDER BY 段, k;
-- 見つからない資料。値の選びで無いとした値と、{業務} のほかの値を当てたパスで、{業務} のどの値でもファイルが無い組(業務の名前で出す)
CREATE VIEW 無い値(k, 順, g, 値) AS
  SELECT k, 1, e.key, (e.value ->> 0) || '=' || (e.value ->> 1) FROM 探, json_each(v, '$.無い') e
  UNION ALL SELECT x.k, 2, min(x.g), (SELECT group_concat(key || '=' || value, '、' ORDER BY id) FROM json_each(json_replace(x.c, '$."{業務}"', (SELECT 業務 FROM 引))))
    FROM 探の組 x JOIN 探 ON 探.k = x.k
    WHERE EXISTS (SELECT 1 FROM json_each(探.v, '$.名') WHERE value <> '{業務}') AND NOT EXISTS (SELECT 1 FROM 探の組 y WHERE y.k = x.k AND y.他 = x.他 AND y.n > 0)
    GROUP BY x.k, x.他;

-- 段 1: 形とページ。形の外れは、前の外れが同じ外れを出しているので、前の外れが無いときだけ出す
CREATE TABLE 外れ(段, a, b, 終了, 文);
INSERT INTO 外れ SELECT 1, 0, k, 1, '入力の定義の ' || 文 FROM 形, 引 WHERE 扱い = '止める' AND 前 = '[]';
INSERT INTO 外れ SELECT 1, 1, 0, 1, '資料のフォルダ に「業務の資料」のフォルダが無い' FROM 引 WHERE NOT 頁 ->> '$.フォルダ' AND NOT EXISTS (SELECT 1 FROM json_each(前) WHERE instr(value, '業務の資料')) AND NOT EXISTS (SELECT 1 FROM 外れ WHERE instr(文, '業務の資料'))
  UNION ALL SELECT 1, 1, 0, 1, CASE json_array_length(頁, '$.件') WHEN 0 THEN '業務「' || 業務 || '」のページが、業務の資料のフォルダに無い(ファイルの最初の見出しが「' || 業務 || '」か「' || 業務 || 'の業務フロー」のファイルを置く)'
    ELSE '業務「' || 業務 || '」のページが ' || json_array_length(頁, '$.件') || ' 件ある(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(頁, '$.件')) || ')。1 件にする' END FROM 引 WHERE 頁 ->> '$.フォルダ' AND json_array_length(頁, '$.件') <> 1;

-- 段 2: 条件の表。値が 2 つ以上あり、別々の表に当たるときは、どれか 1 つに決まらない。同じファイルの組は、見つけた順が違っても同じ組とする
CREATE TABLE 組 AS SELECT 要素.k, g.key AS g, f.key AS f, f.value AS 道 FROM 要素, json_each(v, '$.組') g, json_each(g.value) f WHERE 入力 = '資料';
INSERT INTO 外れ SELECT 2, k, -1, 1, '条件の表が 1 つに決まらない(' || (SELECT group_concat(道, '、' ORDER BY g, f) FROM (SELECT 道, g, f FROM 組 x WHERE x.k = 要素.k AND NOT EXISTS (SELECT 1 FROM 組 y WHERE y.k = x.k AND y.道 = x.道 AND (y.g < x.g OR y.g = x.g AND y.f < x.f)))) || ')。パス「' || (v ->> '$.パス') || '」に当たる表を 1 つにする' FROM 要素
    WHERE 入力 = '資料' AND (SELECT count(DISTINCT 列) FROM (SELECT json_group_array(道 ORDER BY 道) AS 列 FROM 組 WHERE 組.k = 要素.k GROUP BY g)) > 1
  UNION ALL SELECT 2, k, e.key, 1, e.value FROM 要素, json_each(v, '$.外れ') e WHERE 入力 = '資料'
  UNION ALL SELECT 3, 0, 0, 1, '条件の表 ' || group_concat(v ->> '$.道', '、' ORDER BY k) || ' を、定義のパスの形から決められない。パスの形を、業務のページのファイルの名前で表が決まる形にする' FROM 要素, 引 WHERE 入力 = '残る表' AND NFC(v ->> '$.名') = NFC(業務) HAVING count(*);

-- 段 3: シナリオに要る情報の資料
CREATE TABLE 項目 AS SELECT e.key AS k, e.value ->> '$.項目' AS 名, e.value ->> '$.無いときの扱い' AS 扱い, EXISTS (SELECT 1 FROM ファイル a, json_each(a.中身) x WHERE a.名前 = 'ある情報' AND x.value = e.value ->> '$.項目') AS ある FROM ファイル f, json_each(f.中身, '$.項目') e WHERE f.名前 = '項目';
CREATE TABLE どれか AS SELECT e.key AS k, e.value AS 名, EXISTS (SELECT 1 FROM ファイル a, json_each(a.中身) x WHERE a.名前 = 'ある情報' AND x.value = e.value) AS ある FROM ファイル f, json_each(f.中身, '$.どれも無いとき止める項目') e WHERE f.名前 = '項目';
INSERT INTO 外れ SELECT 4, 0, 0, 5, 'シナリオに要る情報の資料が無い(' || group_concat(文, ' / ' ORDER BY k) || ')' FROM (SELECT k, '「' || 名 || '」の資料が無い' AS 文 FROM 項目 WHERE 扱い = '止める' AND NOT ある
  UNION ALL SELECT 1e9, group_concat('「' || 名 || '」', 'と' ORDER BY k) || 'の資料が、どちらも無い' FROM どれか HAVING count(*) AND NOT max(ある)) HAVING count(*);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '入力の定義', 文, CASE 終了 WHEN 5 THEN '資料を足すか、入力の定義の「資料との対応」に指してから、もう一度頼む' ELSE '入力の定義を直してから、もう一度頼む(定義の書き方は references/入力の定義の書き方.md)' END, 終了 FROM 外れ ORDER BY 段, a, b;
CREATE VIEW 出す物(名前, 中身) AS SELECT '指摘', (SELECT json_group_array(json_object('項目', 名, '場所', '入力の定義の「資料との対応」の「' || 名 || '」', 'ファイル', (SELECT 値 FROM 値 WHERE 名前 = 'ページの道'), '行', (SELECT CAST(値 AS INTEGER) FROM 値 WHERE 名前 = 'ページの行'),
      '問題', '「' || 名 || '」を書いた資料が、業務「' || 業務 || '」に無い。', '直し方の案', '「' || 名 || '」を書いた資料を足し、入力の定義の「資料との対応」に指す。', '確かめる相手', '業務の資料を書いた人', '影響', '「' || 名 || '」を使うシナリオを作れない。') ORDER BY k) FROM 項目, 引 WHERE 扱い = '足りない箇所' AND NOT ある)
  UNION ALL SELECT '仮', (SELECT json_group_array(名 ORDER BY k) FROM 項目 WHERE 扱い = '仮に決めた点' AND NOT ある)
  UNION ALL SELECT '無い資料', (SELECT json_group_array(json_object('情報', v ->> '$.情報', '種類', v ->> '$.種類', 'パス', v ->> '$.パス', '値', 値) ORDER BY k, 順, g) FROM 無い値 JOIN 探 USING (k));
