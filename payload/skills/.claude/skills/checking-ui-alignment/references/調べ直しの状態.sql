-- 前の指摘ごとの状態と、新しく出たずれを決める。recheck.mjs の compare が judgeSync で動かす。入力: 比べ {指摘: [{今, 前の幅, 今の幅, 幅の数, 状態の数, 有, 項目なし, 残り}], 今: [{指紋, 種類, 一致, 対象外}]}
--   指摘 は、なくなっていない前の指摘。今 は同じ指紋の候補の種類の JSON の字(なければ null)、前の幅 と 今の幅 は幅ごとの位置の字、有 は測った状態ごとに容器と項目があったか、残り は同じ容器の組に残るずれの指紋
-- 2 つ以上の step が使う理由: 引数の違い
--   今 の一覧は、測り直した候補。一致 は前の指摘と指紋が同じか、対象外 は直さないと決めた指紋か
-- 出す物の 指摘 は、順に {状態, 測れなかった}。新規 は、新しく出たと数える候補の番号
CREATE TABLE 要る入力 AS SELECT '比べ' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 指摘 AS SELECT CAST(e.key AS INTEGER) AS n, e.value AS v FROM ファイル f, json_each(f.中身, '$.指摘') e WHERE f.名前 = '比べ';
CREATE TABLE 判定 AS SELECT n, v,
    CASE WHEN v ->> '$.今' = '"参考"' THEN 'なくなった'
      WHEN v ->> '$.今' IS NOT NULL THEN iif(v ->> '$.今の幅' IS NOT v ->> '$.前の幅', '変わった', '変わらない')
      WHEN 測れない THEN '変わらない'
      WHEN NOT (v ->> '$.項目なし') THEN 'なくなった'
      -- 決めてほしい線だった組は、線が決まったあとに、線から外れた項目が残っていれば、同じ指摘の続きとして扱う
      ELSE iif(json_array_length(v, '$.残り') = 0, 'なくなった', '変わった') END AS 状態,
    v ->> '$.今' IS NULL AND 測れない AS 測れなかった,
    v ->> '$.今' IS NULL AND NOT 測れない AND v ->> '$.項目なし' AS 残りを使う
  FROM (SELECT n, v, v ->> '$.状態の数' <> v ->> '$.幅の数' OR EXISTS(SELECT 1 FROM json_each(v, '$.有') WHERE NOT value) AS 測れない FROM 指摘);
CREATE TABLE 使った AS SELECT r.value AS 指紋 FROM 判定 h, json_each(h.v, '$.残り') r WHERE h.残りを使う;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '指摘', json_group_array(json_object('状態', 状態, '測れなかった', json(iif(測れなかった, 'true', 'false'))) ORDER BY n) FROM 判定
  UNION ALL SELECT '新規', json_group_array(CAST(e.key AS INTEGER) ORDER BY CAST(e.key AS INTEGER)) FROM ファイル f, json_each(f.中身, '$.今') e
    WHERE f.名前 = '比べ' AND e.value ->> '$.種類' IS NOT '"参考"' AND NOT (e.value ->> '$.一致') AND NOT (e.value ->> '$.対象外')
      AND NOT EXISTS(SELECT 1 FROM 使った u WHERE u.指紋 = e.value ->> '$.指紋');
