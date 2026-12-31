-- 目的: 上流か下流のつながりがない記載のうち、答えを持たない記載を決める(仕様台帳.mjs の findUnansweredItems が使う)
-- 入力: 材料(中身は {記載: [{側: up(下流のつながりがない上流の記載)か down, 番号, 列: 下流の工程, 指紋: 却下の答えの中身のハッシュ}], 却下: 却下した中身のハッシュ, 待ち: {up: [[番号, 列]], down: [[番号, 列]]}(答えを待つ行), 承認: {up: [[番号, 工程]](下流なし), down: [[番号, 工程]](上流なし)}})
-- 出す物: 行(答えを持たない記載の場所の配列)
CREATE TABLE 要る入力 AS SELECT '材料' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS d FROM ファイル WHERE 名前 = '材料';
CREATE TABLE 却下 AS SELECT e.value AS h FROM 元, json_each(d, '$."却下"') e;
CREATE TABLE 済み AS SELECT s.column1 AS 側, e.value ->> '$[0]' AS 番号, e.value ->> '$[1]' AS 列 FROM (VALUES('up'), ('down')) s, 元, json_each(d, '$."待ち"."' || s.column1 || '"') e
  UNION ALL SELECT s.column1, e.value ->> '$[0]', e.value ->> '$[1]' FROM (VALUES('up'), ('down')) s, 元, json_each(d, '$."承認"."' || s.column1 || '"') e;
CREATE INDEX 却下の字 ON 却下(h);
CREATE INDEX 済みの番号 ON 済み(側, 番号, 列);
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(k ORDER BY k) FROM (SELECT r.key AS k FROM 元, json_each(d, '$."記載"') r
  WHERE NOT EXISTS (SELECT 1 FROM 却下 WHERE h = r.value ->> '$."指紋"')
    AND NOT EXISTS (SELECT 1 FROM 済み WHERE 側 = r.value ->> '$."側"' AND 番号 = r.value ->> '$."番号"' AND 列 = r.value ->> '$."列"')));
