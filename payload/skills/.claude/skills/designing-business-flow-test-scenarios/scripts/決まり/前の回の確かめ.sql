-- 先に: シナリオの事実.sql
-- 先に: ../shared/シナリオ.sql
-- 先に: シナリオの外れの行.sql
-- 出力先のフォルダの直下の、前の回のシナリオの JSON(シナリオ-<工程>.json)があるかを調べ、あれば形が決まりに合うかを確かめる。何も書かない
-- 呼び方: 書き出す.mjs 決まり/前の回の確かめ.sql --確かめ "元=../../共通/references/シナリオの JSON の形.schema.json:決まり/形だけ.sql" 元=<出力先のフォルダ>/シナリオ-<結合|総合>.json
-- 標準出力は、前の回の JSON のパスか「なし」の 1 行。終了は 0(ないか、あって形が合う)、1(あって形が合わないか読めない)、2(引数の誤り)
DROP VIEW 問題;
DELETE FROM 要る入力;
CREATE TABLE 前_状 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '元のパス') AS p, (SELECT 値 FROM 値 WHERE 名前 = '元の誤り') AS e;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が、元=<出力先のフォルダ>/シナリオ-<結合か総合>.json の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了 FROM 前_状
    WHERE ifnull(名前(p), '') NOT IN ('シナリオ-結合.json', 'シナリオ-総合.json') OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, p, '前の回の JSON ' || p || ' の形が決まりと違う(' || CASE WHEN e IS NOT NULL THEN 'JSON として読めない(' || CASE WHEN e GLOB 'E[A-Z]*: *' THEN substr(e, 1, instr(e, ':') - 1) ELSE e END || ')' ELSE (SELECT 行 FROM シの文 WHERE 順 = 1) END || ')',
    '前の回の JSON を別のフォルダへ移すか名前を変えてから、もう一度頼む', 1 FROM 前_状 WHERE ifnull(e, '') NOT GLOB 'ENOENT*' AND (e IS NOT NULL OR EXISTS (SELECT 1 FROM シの文))
) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(CASE WHEN e GLOB 'ENOENT*' THEN 'なし' ELSE p END) FROM 前_状;
