-- 指摘 1 件の、欄どうしの関係を確かめる(欄の有無、型、空、決まった値は、形のファイルが確かめる)。ほかの決まりが「-- 先に:」で読むか、merge-findings.js が入力「指摘」(指摘の配列)を渡して流す
-- 2 つ以上の step が使う理由: AI の結果の確かめ
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 指摘(組 INTEGER, 番 INTEGER, j TEXT, 挙げた INTEGER);
INSERT INTO 指摘 SELECT 0, e.key + 1, e.value, 0 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '指摘';
CREATE VIEW 欄 AS SELECT 組, 番, j, j ->> '$.kind' AS kind, j ->> '$.file' AS file, j ->> '$.line' AS line, ifnull(j ->> '$.quote', '') AS quote, ifnull(j ->> '$.fix_before', '') AS 前, json_type(j, '$.fix_after') = 'array' AS 並び,
    iif(json_type(j, '$.fix_after') = 'array', j -> '$.fix_after', json_array(j ->> '$.fix_after')) AS 案, json_type(j, '$.url') IS NOT NULL AS 画面, j ->> '$.selector' AS selector FROM 指摘;
CREATE VIEW 関係 AS SELECT *, json_array_length(案) AS 数, replace(quote, char(13) || char(10), char(10)) AS 引, 刈る(replace(前, char(13) || char(10), char(10))) AS 刈前,
    EXISTS (SELECT 1 FROM json_each(案) WHERE 刈る(value) = '') AS 空案, kind = 'replace' AND 刈る(前) <> '' AS 空でよい FROM 欄;
-- 番号の小さい外れを、その指摘の理由にする
CREATE VIEW 関係の外れ AS SELECT 組, 番, 順, 理由 FROM (
  SELECT 組, 番, 1 AS 順, 'kind が insert の指摘の file が空' AS 理由 FROM 関係 WHERE kind = 'insert' AND 刈る(file) = ''
  UNION ALL SELECT 組, 番, 2, 'kind が insert の指摘の fix_before が空の文字列でない' FROM 関係 WHERE kind = 'insert' AND 前 <> ''
  UNION ALL SELECT 組, 番, 3, 'kind が insert の指摘の insert_after が文字列でない' FROM 関係 WHERE kind = 'insert' AND json_type(j, '$.insert_after') IS NOT 'text'
  UNION ALL SELECT 組, 番, 4, 'kind が insert の指摘の fix_after が空' FROM 関係 WHERE kind = 'insert' AND 空案
  -- 直すスキルは 1 件で 1 か所を直すので、引用の中の 2 つの行に直す前の文がある指摘は、1 か所ずつに分けて返させる
  UNION ALL SELECT 組, 番, 5, 'quote の中に fix_before が 2 行以上にある。1 か所につき 1 件に分ける' FROM (SELECT *, replace(引, 刈前, char(1)) AS 印 FROM 関係 WHERE kind = 'replace' AND 刈前 <> '')
    WHERE regexp('\x01[\s\S]*\n[\s\S]*\x01', 印) OR (instr(刈前, char(10)) > 0 AND regexp('\x01[\s\S]*\x01', 印))
  UNION ALL SELECT 組, 番, 6, 'decision_needed が true なのに fix_after が 2 つ以上の文字列の配列でない(空の文字列は、前の文を消すだけの replace の直しだけ)' FROM 関係 WHERE j ->> '$.decision_needed' AND (NOT 並び OR (空案 AND NOT 空でよい))
  UNION ALL SELECT 組, 番, 7, 'decision_needed が false なのに fix_after が文字列でない(空の文字列は、前の文を消すだけの replace の直しだけ)' FROM 関係 WHERE NOT j ->> '$.decision_needed' AND (並び OR (空案 AND NOT 空でよい))
  UNION ALL SELECT 組, 番, 8, 'after_look が、fix_after と同じ数の空でない文の並び(案が 1 つのときは空でない 1 文)でない' FROM 関係 WHERE json_type(j, '$.after_look') IS NOT NULL AND ((json_type(j, '$.after_look') = 'array') <> 並び OR iif(json_type(j, '$.after_look') = 'array', json_array_length(j, '$.after_look'), 1) <> 数)
  UNION ALL SELECT 組, 番, 9, 'other_changes が、案の数と同じ数の変更の配列を持つ配列でない' FROM 関係 WHERE json_type(j, '$.other_changes') IS NOT NULL AND json_array_length(j, '$.other_changes') <> 数
  UNION ALL SELECT 組, 番, 10, 'photo_area を持つ指摘が url を持たない' FROM 関係 WHERE json_type(j, '$.photo_area') IS NOT NULL AND NOT 画面
  UNION ALL SELECT 組, 番, 11, '画面の指摘の ' || (SELECT group_concat(k.value, '、' ORDER BY k.key) FROM json_each('["selector","width","photo","file_guessed"]') k WHERE json_type(j, '$.' || k.value) IS NULL) || ' がない' FROM 関係 WHERE 画面
  UNION ALL SELECT 組, 番, 12, '写真の指摘でない画面の指摘の selector が空' FROM 関係 WHERE 画面 AND json_type(j, '$.photo_area') IS NULL AND selector = ''
) WHERE 理由 IS NOT NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 'まとめた指摘', 番 || ' 件目の ' || 理由, NULL, 2 FROM 関係の外れ WHERE 組 = 0 ORDER BY 番, 順;
