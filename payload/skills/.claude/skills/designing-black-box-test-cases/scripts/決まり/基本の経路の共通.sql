-- 内部結合のシナリオについて、業務ごとの基本の経路のシナリオと、シナリオごとのテストケースにする段を決める(references/シナリオからのテストケースの作り方.md の章「テストケースの単位」)
-- 先の決まりが、表「経路元」(j: シナリオの JSON)を作る。結果は、ビュー「経路の結果」(j) に {業務: [{業務, 基本の経路}], シナリオ: [{ID, 業務, 基本の経路か, テストする対象, 済んでいる段}]} で出る
CREATE TABLE 経の決め AS SELECT EXISTS (SELECT 1 FROM json_each(CASE WHEN json_type(m.j, '$."テストの決めごと"') = 'array' THEN m.j -> '$."テストの決めごと"' ELSE '[]' END) r
  WHERE r.type = 'object' AND r.value ->> '$."決めごと"' = 'テストの種類' AND r.value ->> '$."値"' = 'シナリオテストだけ') AS 全 FROM 経路元 m;
CREATE TABLE 経の内 AS SELECT si, o, num, 業, row_number() OVER (PARTITION BY 業 ORDER BY si <> 基, num, si) - 1 AS 順位, 基 = si AS 基か FROM (
  SELECT *, first_value(si) OVER (PARTITION BY 業 ORDER BY ifnull(o ->> '$."種類"' = '主要', 0) DESC, num, si) AS 基 FROM (
    SELECT s.key AS si, s.value AS o, CAST(ifnull(全部の語('\d+', ifnull(字(s.value ->> '$.ID'), 'undefined')) ->> 0, 0) AS INTEGER) AS num, ifnull(s.value -> '$."業務"', 'u') AS 業
    FROM 経路元 m, json_each(CASE WHEN json_type(m.j, '$."シナリオ"') = 'array' THEN m.j -> '$."シナリオ"' ELSE '[]' END) s
    WHERE s.type = 'object' AND s.value ->> '$."区分"' = '内部結合'));
-- 段。名前が同じ段は、流れの初めの 1 つだけを数える(初 = 1)
CREATE TABLE 経の段 AS SELECT si, 業, 順位, pos, 名, 対, row_number() OVER (PARTITION BY si, 名 ORDER BY pos) = 1 AS 初, 空 FROM (
  SELECT n.si, n.業, n.順位, f.key AS pos, ifnull(CASE WHEN f.type = 'object' THEN f.value -> '$."名前"' END, 'null') AS 名,
    ifnull(CASE WHEN f.type = 'object' THEN f.value ->> '$."種類"' END, 'undefined') || '：' || ifnull(CASE WHEN f.type = 'object' THEN f.value ->> '$."名前"' END, 'undefined') AS 対, f.type = 'null' AS 空
  FROM 経の内 n, json_each(CASE WHEN json_type(n.o, '$."流れ"') = 'array' THEN n.o -> '$."流れ"' ELSE '[]' END) f);
CREATE INDEX 経の段の索引 ON 経の段(si, pos);
-- 段の持ち主は、その名前の段を持つシナリオのうち、順位がいちばん小さい物(基本の経路は 0)
CREATE TABLE 経の持ち AS SELECT d.si, d.pos, d.対 FROM 経の段 d JOIN (SELECT 業, 名, min(順位) AS 最 FROM 経の段 WHERE 初 GROUP BY 業, 名) m ON m.業 = d.業 AND m.名 = d.名 AND m.最 = d.順位, 経の決め k WHERE d.初 AND NOT k.全;
CREATE TABLE 経の対象 AS SELECT n.si, CASE WHEN k.全 THEN json_array(ifnull((SELECT group_concat(対, '→' ORDER BY pos) FROM 経の段 d WHERE d.si = n.si), ''))
    WHEN NOT EXISTS (SELECT 1 FROM 経の持ち h WHERE h.si = n.si) THEN json_array('終わりの状態：' || ifnull(n.o ->> '$."名前"', 'undefined'))
    ELSE (SELECT json_group_array(対) FROM (SELECT 対 FROM 経の持ち h WHERE h.si = n.si ORDER BY pos)) END AS 対象,
  CASE WHEN k.全 THEN json_object(ifnull((SELECT group_concat(対, '→' ORDER BY pos) FROM 経の段 d WHERE d.si = n.si), ''), json('[]'))
    WHEN NOT EXISTS (SELECT 1 FROM 経の持ち h WHERE h.si = n.si) THEN json_object('終わりの状態：' || ifnull(n.o ->> '$."名前"', 'undefined'),
      json((SELECT json_group_array(json(名)) FROM (SELECT 名 FROM 経の段 d WHERE d.si = n.si AND d.初 ORDER BY pos))))
    ELSE (SELECT json_group_object(対, json(前)) FROM (SELECT h.対, (SELECT json_group_array(json(名)) FROM (SELECT 名 FROM 経の段 d WHERE d.si = h.si AND d.初 AND d.pos < h.pos ORDER BY pos)) AS 前 FROM 経の持ち h WHERE h.si = n.si ORDER BY h.pos)) END AS 済
  FROM 経の内 n, 経の決め k;
CREATE VIEW 経の業務 AS SELECT 業, row_number() OVER (ORDER BY num, si) AS 順 FROM (SELECT 業, num, si, row_number() OVER (PARTITION BY 業 ORDER BY num, si) AS r FROM 経の内) WHERE r = 1;
CREATE VIEW 経路の結果(j) AS SELECT json_object(
  '業務', json((SELECT json_group_array(json(v)) FROM (SELECT json_remove(json_object('業務', json(CASE WHEN n.業 = 'u' THEN 'null' ELSE n.業 END), '基本の経路', n.o -> '$.ID'),
      CASE WHEN n.業 = 'u' THEN '$."業務"' ELSE '$."ない"' END, CASE WHEN json_type(n.o, '$.ID') IS NULL THEN '$."基本の経路"' ELSE '$."ない"' END) AS v
    FROM 経の内 n JOIN 経の業務 b ON b.業 = n.業 WHERE n.基か ORDER BY b.順))),
  'シナリオ', json((SELECT json_group_array(json(v)) FROM (SELECT json_remove(json_object('ID', n.o -> '$.ID', '業務', json(CASE WHEN n.業 = 'u' THEN 'null' ELSE n.業 END), '基本の経路か', json(CASE WHEN n.基か THEN 'true' ELSE 'false' END),
      'テストする対象', json(t.対象), '済んでいる段', json(t.済)), CASE WHEN json_type(n.o, '$.ID') IS NULL THEN '$."ID"' ELSE '$."ない"' END, CASE WHEN n.業 = 'u' THEN '$."業務"' ELSE '$."ない"' END) AS v
    FROM 経の内 n JOIN 経の対象 t ON t.si = n.si JOIN 経の業務 b ON b.業 = n.業 ORDER BY n.num, b.順, n.順位))));
