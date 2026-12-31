-- 流れの表.json が、確定した置き場、種類と 1 件の単位、行の表と承認のノードの表、指摘.json の矛盾、条件の表の行に合うかを決める。count-flows.mjs が、数えた流れを書く前に呼ぶ
-- 入力(すべて中身): 表=流れの表.json、置き場=確定した置き場の配列(テストケースで読む情報を除いた物)、行=束ごとの行の表の行の配列、ノード=承認のノードの表のノードの配列(ファイルがないときは空)、矛盾=指摘.json の種類「矛盾」の指摘の配列、条件の行=シナリオの決まり.sql が返す条件の表の行の配列。値: 工程、作業(作業フォルダ)、数える(数える流れの件数)
-- 終了: 問題 は 1 行で、終了 1 と、外れの全件を持つ理由と、次にすること
CREATE TABLE 要る入力 AS SELECT column1 AS 名前 FROM (VALUES ('表'), ('置き場'), ('行'), ('ノード'), ('矛盾'), ('条件の行'), ('工程'), ('作業'), ('数える'));
CREATE TABLE 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '工程') AS 工程, (SELECT 値 FROM 値 WHERE 名前 = '作業') AS 作業, (SELECT 中身 FROM ファイル WHERE 名前 = '表') AS j;
CREATE VIEW 配(名, i, v) AS SELECT f.名前, e.key, e.value FROM ファイル f, json_each(f.中身) e WHERE f.名前 <> '表';

-- 工程ごとの流れの種類(references/シナリオの割り出しの決まり.md の章「流れの種類と数える単位」の表)
CREATE TABLE 種類 AS SELECT '結合' AS 工程, key AS 順, value AS 名 FROM json_each('["承認の順","差戻し","引戻し","取止め","否認","保留","代理","確認","一時保存","処理と連携","画面の流れ","失敗"]')
  UNION ALL SELECT '総合', key, value FROM json_each('["承認の順","差戻し","引戻し","取止め","否認","保留","代理","画面遷移","外部連携","失敗","業務の結果"]');
CREATE TABLE 流 AS SELECT e.key AS i, e.value ->> '$.番号' AS n, '流れ ' || (e.value ->> '$.番号') || '(' || (e.value ->> '$.流れ') || ')' AS 名, e.value ->> '$.経路の種類' AS 種, e.value ->> '$.出どころ' AS 側, e.value AS f,
    json_array_length(e.value, '$.承認する人') AS 人数, ifnull(json_array_length(e.value, '$.食い違い.相手'), 0) AS 相手数, e.value ->> '$.食い違い.指摘' AS 指摘
  FROM 引, json_each(引.j, '$.流れ') e;
CREATE INDEX 流の番号 ON 流(n, i);
CREATE TABLE 食 AS SELECT 流.i, 流.n, e.key AS k, e.value AS 相手 FROM 流, json_each(流.f, '$.食い違い.相手') e;
CREATE TABLE 人 AS SELECT 流.i, 流.種, e.key AS k, e.value AS 名 FROM 流, json_each(流.f, '$.承認する人') e;
-- 出典と置き場。道 は作業フォルダから解いた道、始 と 終 は行の範囲(「3」は 3 行だけ)
CREATE TABLE 出 AS SELECT i, k, ファイル, 範, つなぐ(作業, ファイル) AS 道, CAST(範 AS INTEGER) AS 始, CAST(substr(範, instr(範, '-') + 1) AS INTEGER) AS 終 FROM 引, (
  SELECT 流.i, e.key AS k, e.value ->> '$.ファイル' AS ファイル, e.value ->> '$.行の範囲' AS 範 FROM 流, json_each(流.f, '$.出典') e
  UNION ALL SELECT -1, e.key, e.value ->> '$.出典.ファイル', e.value ->> '$.出典.行の範囲' FROM 引, json_each(引.j, '$.できない操作') e);
CREATE TABLE 置 AS SELECT v ->> '$.種類' AS 側, つなぐ(作業, v ->> '$.ファイル') AS 道, CAST(範 AS INTEGER) AS 始, CAST(substr(範, instr(範, '-') + 1) AS INTEGER) AS 終
  FROM 引, (SELECT v, v ->> '$.行の範囲' AS 範 FROM 配 WHERE 名 = '置き場') WHERE 範 REGEXP '^[0-9]+(-[0-9]+)?$';
CREATE TABLE 中 AS SELECT 出.i, 出.k, 置.側 FROM 出 JOIN 置 ON 置.道 = 出.道 AND 置.始 <= 出.始 AND 出.終 <= 置.終;

CREATE TABLE 外れ(段, i, 種, k, 文);
-- 1 流れごとの番号と出典
INSERT INTO 外れ SELECT 1, i, 0, 0, 名 || ': 番号が重複している' FROM 流 WHERE EXISTS (SELECT 1 FROM 流 a WHERE a.n = 流.n AND a.i < 流.i);
INSERT INTO 外れ SELECT 1, 流.i, 1, 出.k, 名 || ': 出典 ' || ファイル || ' ' || 範 || ' 行が、確定した置き場の外である' FROM 流 JOIN 出 ON 出.i = 流.i WHERE NOT EXISTS (SELECT 1 FROM 中 WHERE 中.i = 出.i AND 中.k = 出.k);
INSERT INTO 外れ SELECT 1, i, 2, 0, 名 || ': 出どころが「' || 側 || '」なのに、出典に' || 側 || 'の置き場の行が無い' FROM 流 WHERE EXISTS (SELECT 1 FROM 中 WHERE 中.i = 流.i) AND NOT EXISTS (SELECT 1 FROM 中 WHERE 中.i = 流.i AND 中.側 = 流.側);
-- 2 食い違いの相手と項目
INSERT INTO 外れ SELECT 2, i, 0, k, '流れ ' || n || ': 食い違いの相手 ' || 相手 || ' が、ほかの流れの番号でない' FROM 食 WHERE 相手 = n OR 相手 NOT IN (SELECT n FROM 流);
INSERT INTO 外れ SELECT 2, i, 1, 0, '流れ ' || n || ': 食い違いの項目が空である' FROM 流 WHERE 相手数 > 0 AND f ->> '$.食い違い.項目' = '';
-- 3 できない操作の出典
INSERT INTO 外れ SELECT 3, e.key, 0, 0, 'できない操作(' || (e.value ->> '$.承認する人') || 'の' || (e.value ->> '$.操作') || '): 出典 ' || ファイル || ' ' || 範 || ' 行が、確定した置き場の外である'
  FROM 引, json_each(引.j, '$.できない操作') e JOIN 出 ON 出.i = -1 AND 出.k = e.key WHERE NOT EXISTS (SELECT 1 FROM 中 WHERE 中.i = -1 AND 中.k = e.key);
-- 4 種類と 1 件の単位。総合は、種類と、総合で要る欄だけを見る
INSERT INTO 外れ SELECT 4, i, 0, 0, 流.名 || ': 経路の種類「' || 種 || '」が、' || 工程 || 'の種類(' || (SELECT group_concat(k.名, '、' ORDER BY k.順) FROM 種類 k WHERE k.工程 = 引.工程) || ')でない' FROM 引, 流 WHERE 種 NOT IN (SELECT k.名 FROM 種類 k WHERE k.工程 = 引.工程);
INSERT INTO 外れ SELECT 4, i, 1, 欄.key, 名 || ': 総合の流れに、欄 ' || 欄.value || ' が無い' FROM 引, 流, json_each('["外部との連携","通常の扱い"]') 欄 WHERE 工程 <> '結合' AND json_type(f, '$.' || 欄.value) IS NULL;
INSERT INTO 外れ SELECT 4, i, 2, 0, 名 || ': 経路の種類が外部連携なのに、外部との連携が false である' FROM 引, 流 WHERE 工程 <> '結合' AND 種 = '外部連携' AND json_type(f, '$.外部との連携') = 'false';
INSERT INTO 外れ SELECT 4, i, 3, 欄.key, 名 || ': ' || CASE 種 WHEN '画面の流れ' THEN 種 ELSE 種 || 'の流れ' END || 'に、欄 ' || (欄.value ->> 1) || ' が無い' FROM 引, 流, json_each('[["処理と連携","きっかけ"],["処理と連携","相手"],["画面の流れ","始まる画面"],["画面の流れ","操作"],["画面の流れ","行き先"]]') 欄
  WHERE 工程 = '結合' AND 種 = 欄.value ->> 0 AND CASE WHEN 欄.value ->> 1 = '相手' THEN ifnull(json_array_length(f, '$.相手'), 0) = 0 ELSE json_type(f, '$.' || (欄.value ->> 1)) IS NULL END;
INSERT INTO 外れ SELECT 4, i, 4, e.key, 名 || ': 承認の順の段「' || (e.value ->> '$.名前') || '」が、承認する段でない(段の種類「' || (e.value ->> '$.種類') || '」)。申請と確認は段に入れず、承認で動く処理は処理と連携の流れにする'
  FROM 引, 流, json_each(流.f, '$.段') e WHERE 工程 = '結合' AND 種 = '承認の順' AND e.value ->> '$.種類' <> '承認';
INSERT INTO 外れ SELECT 4, i, 5, 0, 名 || ': 承認の順の流れに、承認する人が無い' FROM 引, 流 WHERE 工程 = '結合' AND 種 = '承認の順' AND 人数 = 0;
INSERT INTO 外れ SELECT 4, i, 6, 0, 名 || ': 差戻しの流れの承認する人が ' || 人数 || ' 人である。差し戻す人 1 人につき 1 件にする' FROM 引, 流 WHERE 工程 = '結合' AND 種 = '差戻し' AND 人数 <> 1;
INSERT INTO 外れ SELECT 5, min(人.i * 100000 + 人.k), 0, 0, '承認する人「' || 人.名 || '」: 差戻しの流れも、欄「できない操作」の差戻しの記載も無い' FROM 引, 人 WHERE 工程 = '結合' AND 種 = '承認の順'
    AND 人.名 NOT IN (SELECT b.名 FROM 人 b WHERE b.種 = '差戻し') AND NOT EXISTS (SELECT 1 FROM json_each(引.j, '$.できない操作') c WHERE c.value ->> '$.操作' = '差戻し' AND c.value ->> '$.承認する人' = 人.名) GROUP BY 人.名;
-- 6 と 7 行の表の「承認の経路」「外部連携」の行を、どれかの流れの出典か、欄「流れにしない行」が 1 行残らず受けている
CREATE TABLE 行 AS SELECT i, v ->> '$.ファイル' AS ファイル, つなぐ(作業, v ->> '$.ファイル') AS 道, v ->> '$.行番号' AS n, v ->> '$.原文' AS 原文,
    (SELECT group_concat(c.value, '、' ORDER BY c.key) FROM json_each('["承認の経路","外部連携"]') c WHERE EXISTS (SELECT 1 FROM json_each(v, '$.分類') b WHERE b.value = c.value)) AS 分類 FROM 引, 配 WHERE 名 = '行' AND 工程 = '結合';
CREATE INDEX 行の場所 ON 行(道, n);
CREATE TABLE 除く AS SELECT e.key AS i, e.value ->> '$.ファイル' AS ファイル, つなぐ(作業, e.value ->> '$.ファイル') AS 道, e.value ->> '$.行' AS n FROM 引, json_each(引.j, '$.流れにしない行') e WHERE 工程 = '結合';
INSERT INTO 外れ SELECT 6, i, 0, 0, '流れにしない行 ' || ファイル || ':' || n || ': 行の表に無い行である。直し方: 行の表の行のファイルと行番号を書く' FROM 除く x WHERE NOT EXISTS (SELECT 1 FROM 行 WHERE 行.道 = x.道 AND 行.n = x.n);
INSERT INTO 外れ SELECT 7, i, 0, 0, ファイル || ':' || n || '「' || substr(刈る(原文), 1, 30) || '」: 分類「' || 分類 || '」の行が、どの流れの出典にも、「流れにしない行」にも無い。直し方: この行が書く流れを足すか、流れにする行でなければ「流れにしない行」に理由を書く'
  FROM 行 WHERE 分類 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 出 WHERE 出.i >= 0 AND 出.道 = 行.道 AND 行.n BETWEEN 出.始 AND 出.終) AND NOT EXISTS (SELECT 1 FROM 除く x WHERE x.道 = 行.道 AND x.n = 行.n);
-- 8 承認のノードの表で「許可」の操作は、同じ種類の流れとして流れの表にある
INSERT INTO 外れ SELECT 8, o.key, 0, 0, '承認のノードの表で「許可」の' || o.value || '(ノード: ' || group_concat(d.v ->> '$.ノード', '、' ORDER BY d.i) || ')の流れが、流れの表に無い。直し方: この操作の流れを流れの表に足す'
  FROM 引, json_each('["引戻し","取止め","否認","保留","代理"]') o JOIN 配 d ON d.名 = 'ノード' AND d.v ->> ('$.' || o.value) = '許可' WHERE 工程 = '結合' AND o.value NOT IN (SELECT 種 FROM 流) GROUP BY o.key, o.value;
-- 9 食い違いの指摘。欄 指摘 がないときは、相手の流れがこの流れを食い違いの相手に挙げるときだけ、相手の欄を使う
INSERT INTO 外れ SELECT 9, i, 0, 0, CASE WHEN ifnull(指摘, '') <> '' AND 指摘 NOT IN (SELECT v ->> '$.key' FROM 配 WHERE 名 = '矛盾' AND v ->> '$.key' IS NOT NULL) THEN '流れ ' || n || ': 食い違いの指摘 ' || 指摘 || ' が、指摘.json の矛盾の指摘に無い'
    WHEN 指摘 IS NULL AND EXISTS (SELECT 1 FROM 配 WHERE 名 = '矛盾') AND EXISTS (SELECT 1 FROM 食 WHERE 食.i = 流.i AND NOT EXISTS (SELECT 1 FROM 流 a WHERE a.i = (SELECT min(b.i) FROM 流 b WHERE b.n = 食.相手) AND a.指摘 IS NOT NULL AND EXISTS (SELECT 1 FROM 食 c WHERE c.i = a.i AND c.相手 = 流.n)))
      THEN '流れ ' || n || ': 指摘.json に矛盾の指摘があるので、食い違いの欄 指摘 を書く(同じ食い違いの指摘があればその key、なければ "")' END FROM 流 WHERE 相手数 > 0;
-- 10 総合は、条件の表の行を、どれかの流れの出典に持たせる(シナリオを書く前に、流れの表を直せるようにする)
INSERT INTO 外れ SELECT 10, i, 0, 0, (v ->> '$.at') || ': 条件の表の行(条件「' || (v ->> '$.name') || '」の値「' || (v ->> '$.value') || '」)を出典に持つ流れが無い(その 1 行だけを指す行の範囲を、流れの出典に入れる)' FROM 配 WHERE 名 = '条件の行' AND json_array_length(v, '$.持つ') = 0;
DELETE FROM 外れ WHERE 文 IS NULL AND 段 = 9;

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '流れの表.json', '流れの表に外れが ' || count(*) || ' 件ある' || char(10) || group_concat(ifnull(文, '(文を作れない外れ)'), char(10) ORDER BY 段, i, 種, k), '外れの行を直してから、もう一度実行する', 1 FROM 外れ HAVING count(*) > 0
  UNION ALL SELECT '流れの表.json', '数える流れが 0 件である', '流れの表とテストの決めごとを確かめてから、もう一度実行する', 1 FROM 値 WHERE 名前 = '数える' AND 値 = '0' AND NOT EXISTS (SELECT 1 FROM 外れ);
