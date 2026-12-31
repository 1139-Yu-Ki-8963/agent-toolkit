-- fixing-ui-alignment の結果の行の文から、直したファイルの有無と、選んだ線の番号と案を取り出し、<一時フォルダ>/直しの結果-<依頼の番号>.json に書く
-- 入力: 依頼=<一時フォルダ>/直しの依頼.json(形を確かめる)、tmp:=<一時フォルダ>、number:=<依頼の番号>、files:=<「直したファイル: 」の後ろの文>、lines:=<「選んだ線: 」の後ろの文>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT
  (SELECT 値 FROM 値 WHERE 名前='tmp') AS tmp, (SELECT 値 FROM 値 WHERE 名前='number') AS number,
  (SELECT 値 FROM 値 WHERE 名前='files') AS files, (SELECT 値 FROM 値 WHERE 名前='lines') AS lines;
-- 選んだ線は「5 は案 2」の形を「、」で並べた文。「なし」は 0 件
CREATE VIEW 語 AS SELECT CAST(j.key AS INTEGER) AS 順, j.value AS 語
  FROM 引数, json_each(分ける(刈る(lines), '、')) j WHERE 空か(lines)=0 AND 刈る(lines)<>'なし';
CREATE VIEW 線 AS SELECT 順, 語, regexp('^\d+ は案 \d+$', 語) AS 合う, 分ける(語, '^(\d+) は案 (\d+)$') AS 組 FROM 語;
CREATE VIEW 中止 AS
  SELECT 1 AS 順, 0 AS 内, '引数「' || 名前 || '」が、使い方に合わない' AS 理由, NULL AS 次 FROM 値 WHERE (名前 = '余り' OR 名前 NOT GLOB '*[^-A-Za-z0-9_]*') AND 名前 NOT IN ('tmp','number','files','lines','依頼のパス')
  UNION ALL SELECT 2, 0, '引数 --tmp が 1 つでない', NULL FROM 引数 WHERE tmp IS NULL
  UNION ALL SELECT 3, 0, '依頼の番号「' || COALESCE(number, 'undefined') || '」が、直しの依頼.json にない', NULL FROM 引数
    WHERE NOT EXISTS(SELECT 1 FROM ファイル f, json_each(f.中身, '$.依頼') r WHERE f.名前='依頼' AND json_extract(r.value, '$.番号') = 数(number))
  UNION ALL SELECT 4, 0, '直しの結果の行の「直したファイル: 」か「選んだ線: 」の後ろに、文がない', 'fixing-ui-alignment の結果の行が出たかを確かめてから、もう一度依頼する' FROM 引数 WHERE 空か(files) OR 空か(lines)
  UNION ALL SELECT 5, 順, '直しの結果の選んだ線「' || replace(replace(語, char(13), ' '), char(10), ' ') || '」が、「<番号> は案 <案の番号>」の形でない', 'fixing-ui-alignment の結果の行が出たかを確かめてから、もう一度依頼する' FROM 線 WHERE NOT 合う
  -- 書く値が、直しの結果の形(番号と案は 1 以上)に合わないとき
  UNION ALL SELECT 6, 順, '直しの結果の選んだ線「' || 語 || '」の番号か案が 1 未満である', NULL FROM 線 WHERE 合う AND (数(json_extract(組, '$[1]')) < 1 OR 数(json_extract(組, '$[2]')) < 1);
CREATE VIEW 問題 AS SELECT '引数' AS 場所, 理由, COALESCE(次, 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す') AS 直し方, 2 AS 終了 FROM 中止 ORDER BY 順, 内;
CREATE VIEW 出す物 AS
  SELECT '書く' AS 名前, json_array(json_object('先', つなぐ(tmp, '直しの結果-' || CAST(数(number) AS INTEGER) || '.json'), 'json',
    json_object('直したファイルがある', json(CASE WHEN 刈る(files)<>'なし' THEN 'true' ELSE 'false' END),
      '選んだ線', json((SELECT json_group_array(json_object('番号', CAST(json_extract(組, '$[1]') AS INTEGER), '案', CAST(json_extract(組, '$[2]') AS INTEGER)) ORDER BY 順) FROM 線))))) AS 中身 FROM 引数
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '理由の行が指すファイルかフォルダを読み書きできるかを確かめてから、もう一度依頼する');
