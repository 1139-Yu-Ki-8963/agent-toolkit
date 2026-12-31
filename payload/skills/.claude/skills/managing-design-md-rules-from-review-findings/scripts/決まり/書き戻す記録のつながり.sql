-- 目的: common.mjs の書き戻す前のつながりの確かめが流す決まり。書き戻す記録の番号と引用が指す先にあるかを 決まり/番号と引用の先.sql で確かめ、止まる理由、次にすること、終了コードを決める。書き戻す前の記録からある引用の外れは除く
-- 引数: 一覧(つながりの一覧の行の配列)、記録(書き戻す記録)、前の記録、プロジェクト(根拠のファイルの基準の道。NULL でもよい)、突き合わせ(決まり/番号と引用の先.sql の道)。judgeSync の base は 画面の見た目の現状調査結果.json があるフォルダ
-- 終了コード: 1 はつながりが外れている
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('一覧'), ('記録'), ('前の記録'), ('プロジェクト'), ('突き合わせ');
-- 順 0 は、除く外れを集める回。順 1 と 2 の外れが、この順に理由の行になる
CREATE TABLE 回(順 INTEGER, 種類 TEXT, 名 TEXT);
INSERT INTO 回 VALUES (0, '引用', '前の記録'), (1, '番号', '記録'), (2, '引用', '記録');
CREATE TABLE 結果 AS SELECT 順, 決まりの結果((SELECT 値 FROM 値 WHERE 名前 = '突き合わせ'), json_object(
    '一覧', json_object('中身', json_object('つながり', json((SELECT json_group_array(json(l.value) ORDER BY l.key) FROM ファイル f, json_each(f.中身) l WHERE f.名前 = '一覧' AND l.value ->> '種類' = 回.種類)))),
    '中身', json_object('中身', json((SELECT 中身 FROM ファイル WHERE 名前 = 回.名))),
    'プロジェクト', json_object('値', (SELECT 値 FROM 値 WHERE 名前 = 'プロジェクト'))), NULL) AS r FROM 回;
CREATE TABLE 行 AS SELECT 順, e.key AS i, ifnull(e.value ->> '場所', 'null') || ': ' || ifnull(e.value ->> '理由', 'null') || '。直し方: ' || ifnull(e.value ->> '直し方', 'null') AS 行 FROM 結果, json_each(r, '$.問題') e;
-- 項目が増えると配列の番号がずれるので、外れの行の場所を除いた文で、書き戻す前と比べる。前の決定の根拠は、決めた時点の画面の行を指し、指摘を直すと今のファイルから消える
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 'DESIGN.mdの決定の記録.json のつながりが外れている:' || char(10) || group_concat(行, char(10) ORDER BY 順, i), '外れの行の直し方のとおりに決定の記録を直すか、スキル generating-design-decision-record を流し直す', 1
  FROM 行 WHERE 順 > 0 AND NOT (順 = 2 AND substr(行, instr(行, ': ') + 2) IN (SELECT substr(行, instr(行, ': ') + 2) FROM 行 WHERE 順 = 0)) HAVING count(*) > 0;
