-- compare-findings.mjs の、直さない記録との照合と、なくなった指摘に付ける印。止めない。入力「材料」は {今: [{規則, 記録の規則}], 消えた: [{規則, 記録の規則, 規則の並び, 番号, 画面, url, ファイル}], 規則の一覧, 突き合わせたURL, 突き合わせたファイル, 直した番号}。記録の規則は指紋が同じ記録の規則の一覧(ないときは null)、ファイルは場所がないときに null。出す物の「今」は照合の並び、「消えた」は {照合, 規則が消えた, 範囲の外, 直した記録にある} の並びで、入力と同じ順。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替えて渡す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('材料');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 指摘 AS SELECT a.key AS 組, e.key AS 順, e.value AS j FROM ファイル f, json_each(f.中身) a, json_each(a.value) e WHERE f.名前 = '材料' AND a.key IN ('今', '消えた');
CREATE TABLE 一覧 AS SELECT a.key AS 名, e.value AS 値 FROM ファイル f, json_each(f.中身) a, json_each(a.value) e WHERE f.名前 = '材料' AND a.key NOT IN ('今', '消えた');
CREATE VIEW 照合(組, 順, 値) AS
  SELECT 組, 順, CASE WHEN j ->> '$."記録の規則"' IS NULL THEN 'なし'
    WHEN EXISTS (SELECT 1 FROM json_each(j, '$."記録の規則"') r WHERE r.value IS j ->> '$."規則"') THEN '直さないと決めた' ELSE '別の決まりの指摘' END FROM 指摘;
-- 範囲の外は、画面の指摘は突き合わせた URL、ほかは突き合わせたファイルにないもの。場所のない指摘は範囲の中
CREATE VIEW 印(順, 規則が消えた, 範囲の外, 直した記録にある) AS
  SELECT 順,
    NOT EXISTS (SELECT 1 FROM json_each(j, '$."規則の並び"') r JOIN 一覧 ON 一覧.名 = '規則の一覧' AND 一覧.値 IS r.value),
    CASE WHEN j ->> '$."画面"' THEN NOT EXISTS (SELECT 1 FROM 一覧 WHERE 名 = '突き合わせたURL' AND 値 IS j ->> '$."url"')
      WHEN j ->> '$."ファイル"' IS NOT NULL THEN NOT EXISTS (SELECT 1 FROM 一覧 WHERE 名 = '突き合わせたファイル' AND 値 IS j ->> '$."ファイル"') ELSE 0 END,
    EXISTS (SELECT 1 FROM 一覧 WHERE 名 = '直した番号' AND 値 IS j ->> '$."番号"')
  FROM 指摘 WHERE 組 = '消えた';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '今', (SELECT json_group_array(値 ORDER BY 順) FROM 照合 WHERE 組 = '今')
  UNION ALL SELECT '消えた', (SELECT json_group_array(json_object('照合', 照合.値, '規則が消えた', 規則が消えた, '範囲の外', 範囲の外, '直した記録にある', 直した記録にある) ORDER BY 印.順) FROM 印 JOIN 照合 ON 照合.組 = '消えた' AND 照合.順 = 印.順);
