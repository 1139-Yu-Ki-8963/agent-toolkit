-- md のリンク先のうち、切れている相対パスのリンクを決める。site.mjs の brokenLinks が、judgeSync で動かす
-- リンク(中身)は、{先: 「#」より前の書かれたリンク先, 道: 読み解いた先の絶対パス} の並び。出す物の 切れた は、空と「<英字>:」か「/」で始まるものを除き、ファイルがない先の並び
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '切れた', json_group_array(e.value ->> '$.先' ORDER BY e.key) FROM ファイル, json_each(中身) e
  WHERE 名前 = 'リンク' AND e.value ->> '$.先' <> '' AND NOT regexp('^[A-Za-z]+:', e.value ->> '$.先') AND substr(e.value ->> '$.先', 1, 1) <> '/' AND 実体(e.value ->> '$.道') IS NULL;
