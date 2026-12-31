-- 目的: 仕様台帳の検査.mjs の collectFindings が指摘にする物(孤立、抜け、問い合わせ、ずれ)の条件と、指摘の引用を確かめの対象から外す条件(不在)を決める。指摘の中身(場所、引用、文)は JavaScript が組み立てる
-- 入力: 事実(中身){仕様: [{番, 状態, 記号: [列ごとの重さ]}], 問い中: [「同じ仕様か」の問い合わせ中の仕様の番号], 対象外: [工程の列の名前], 問い合わせ: [{種, 種の全部, 列, 要件の状態, 記載(今の記載があるか), 仕様}], つながり: [[上の工程, 下の工程]], 端: [つながりの組ごとに [{状態, 上状態, 下状態, 元指紋, 元今, 先指紋, 先今, 相手(下の端があるか), 試験(今のテストが番号を持つか), 文書(下の端の場所があるか), a, b}]]}
-- 出す物: 仕様(並びの順に {孤立, 不在, 抜け: [列の番号]})、問い合わせ(並びの順に {指摘, 不在})、つながり(並びの順に、指摘にするか)、端(組ごと、並びの順に、指摘にしないなら null、するなら {下, 何, 不在})
-- 名前に NUL の字があっても字が切れないように、列と番号は JSON の書き方のまま比べる。状態、指紋、種の全部と要件の状態は「型:全部のバイトの 16 進」で受け取る(node:sqlite が NUL の字の手前で切るため)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事 AS SELECT 中身 AS d FROM ファイル WHERE 名前 = '事実';
CREATE TABLE 外 AS SELECT '"' || x.value || '"' AS 列 FROM 事, json_each(事.d, '$."対象外"') x;
CREATE TABLE 中 AS SELECT 事.d -> x.fullkey AS 番 FROM 事, json_each(事.d, '$."問い中"') x;
CREATE TABLE 仕 AS SELECT e.key AS k, e.value -> '$."番"' AS 番, e.value -> '$."状態"' IS NOT '"有効"' AS 無効, e.value AS v FROM 事, json_each(事.d, '$."仕様"') e;
-- 指紋がないつながりは、違うと数えない
CREATE TABLE 端 AS SELECT p.key AS g, r.key AS k, r.value AS v,
    r.value ->> '$."相手"' = 0 AS 消,
    ifnull(nullif(r.value -> '$."元指紋"', 'null') <> nullif(r.value -> '$."元今"', 'null'), 0) AS 元違,
    ifnull(nullif(r.value -> '$."先指紋"', 'null') <> nullif(r.value -> '$."先今"', 'null'), 0) AS 先違
  FROM 事, json_each(事.d, '$."端"') p, json_each(p.value) r;
CREATE VIEW 出す物(名前, 中身) AS
  -- 有効でない仕様は孤立とし、抜けは数えない。有効な仕様は、重さが 4(✕)の列を抜けにする。孤立と問い合わせ中の仕様は、今のファイルに文がないので、引用を確かめない
  SELECT '仕様', json_group_array(json(v) ORDER BY k) FROM (SELECT k, json_object('孤立', 無効, '不在', 無効 OR 番 IN (SELECT 番 FROM 中),
    '抜け', json((SELECT json_group_array(s.key ORDER BY s.key) FROM json_each(仕.v, '$."記号"') s WHERE s.value = 4))) AS v FROM 仕)
  -- 「同じ仕様か」は、要件が有効でなくても、対象外の工程でも指摘にする。ほかの種類の問い合わせは、要件が有効で、列が対象外でないときに指摘にする。今の記載がなく、仕様が問い合わせ中か有効でないときは、引用を確かめない
  UNION ALL SELECT '問い合わせ', json_group_array(json(v) ORDER BY k) FROM (SELECT e.key AS k, json_object(
      '指摘', (e.value ->> '$."種の全部"' IS 'text:' || hex('同じ仕様か') OR e.value ->> '$."要件の状態"' IS 'text:' || hex('有効'))
        AND (e.value -> '$."種"' IS '"同じ仕様か"' OR NOT EXISTS (SELECT 1 FROM 外 WHERE 列 = e.value -> '$."列"')),
      '不在', e.value ->> '$."記載"' = 0 AND (e.value -> '$."仕様"' IN (SELECT 番 FROM 中) OR EXISTS (SELECT 1 FROM 仕 WHERE 番 = e.value -> '$."仕様"' AND 無効))) AS v FROM 事, json_each(事.d, '$."問い合わせ"') e)
  -- つながりは、両端の工程のどちらかが対象外なら指摘にしない。下の端の「関数」は、列「コード」に当たる
  UNION ALL SELECT 'つながり', json_group_array(v ORDER BY k) FROM (SELECT e.key AS k, NOT EXISTS (SELECT 1 FROM 外 WHERE 列 IN (e.value -> '$[0]', iif(e.value ->> '$[1]' = '関数', '"コード"', e.value -> '$[1]'))) AS v FROM 事, json_each(事.d, '$."つながり"') e)
  -- 有効なつながりの両端が有効で、下の端が消えたか、どちらかの指紋が変わったものをずれにする。今のテストが同じ番号を持つつながりは除く。引用は、下の端が変わって場所があるときだけ下の端を使う
  UNION ALL SELECT '端', json_group_array(json(組) ORDER BY g) FROM (SELECT p.key AS g, (SELECT json_group_array(json(w) ORDER BY k) FROM (SELECT k, CASE
        WHEN v ->> '$."状態"' IS 'text:' || hex('有効') AND v ->> '$."上状態"' IS 'text:' || hex('有効') AND v ->> '$."下状態"' IS 'text:' || hex('有効') AND (消 OR 元違 OR 先違) AND v ->> '$."試験"' = 0
        THEN json_object('下', 下, '何', CASE WHEN 消 THEN '消えた' WHEN NOT 消 AND 先違 THEN '下' ELSE '上' END, '不在', v -> iif(下, '$."b"', '$."a"') IN (SELECT 番 FROM 中)) END AS w
      FROM (SELECT *, NOT 消 AND 先違 AND v ->> '$."文書"' = 1 AS 下 FROM 端 WHERE g = p.key)) ) AS 組 FROM 事, json_each(事.d, '$."端"') p);
