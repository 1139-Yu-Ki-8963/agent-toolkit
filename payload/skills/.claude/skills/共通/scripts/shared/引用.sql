-- 指摘の一覧(SARIF)と「直さないと決めた箇所の一覧」の引用が、ファイルの行にあるかの合否。sarif-findings.js が読む。基準は、プロジェクトのフォルダ
-- 入力は 中身(SARIF か一覧)と 定数(どちらを確かめるか。一覧では、ここで確かめる件の番号)。外れの 1 行は列「場所」の文
CREATE TABLE d AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '中身';
CREATE TABLE 定 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '定数';
CREATE TABLE 件 AS SELECT x.key AS i, x.value AS o FROM d, 定, json_each(CASE WHEN 定.j ->> '$."種類"' = 'sarif' AND json_type(d.j, '$.runs[0].results') = 'array' THEN d.j -> '$.runs[0].results' ELSE '[]' END) x WHERE x.type = 'object';
CREATE TABLE 場 AS SELECT i, o -> '$.locations[0].physicalLocation' AS p FROM 件
  WHERE (o ->> '$.properties."前の回との比較"') IS NOT 'なくなった' AND json_type(o, '$.properties."画面".file_guessed') IS NOT 'true';
CREATE TABLE 指 AS SELECT i, p ->> '$.artifactLocation.uri' AS uri, p ->> '$.region.startLine' AS 始,
  CASE WHEN json_type(p, '$.region.endLine') = 'integer' THEN p ->> '$.region.endLine' ELSE p ->> '$.region.startLine' END AS 終, p ->> '$.region.snippet.text' AS 引用
  FROM 場 WHERE json_type(p, '$.region.startLine') = 'integer' AND json_type(p, '$.region.snippet') IS NOT NULL AND json_type(p, '$.region.snippet') <> 'null';
CREATE TABLE 外れ(i INTEGER, 文 TEXT);
INSERT INTO 外れ SELECT i, '/runs/0/results/' || i || '/locations/0/physicalLocation' || CASE
    WHEN 全文(uri) IS NULL THEN '/artifactLocation/uri: ファイル ' || uri || ' がない。直し方: プロジェクトのフォルダを確かめるか、checking-ui-against-design-md で調べ直す'
    WHEN 始 > 行の数(uri) THEN '/region/startLine: ' || uri || ' は ' || 字(行の数(uri)) || ' 行で、' || 字(始) || ' 行がない。直し方: checking-ui-against-design-md で調べ直す'
    ELSE '/region/snippet/text: ' || uri || ' の ' || 字(始) || ' 行から ' || 字(終) || ' 行に引用がない。直し方: ファイルが突き合わせのあとに変わっている。checking-ui-against-design-md で調べ直す' END
  FROM 指 WHERE CASE WHEN 全文(uri) IS NULL OR 始 > 行の数(uri) THEN 1 ELSE instr(そろえ(行の範囲(uri, 始, 終)), そろえ(引用)) = 0 AND そろえ(引用) <> '' END;
-- 直さないと決めた箇所。引用の行の数は、改行の数に 1 を足した数
CREATE TABLE 記 AS SELECT x.key AS i, x.value ->> '$."ファイル"' AS f, x.value ->> '$."行"' AS 行, x.value ->> '$."引用"' AS 引用,
    length(x.value ->> '$."引用"') - length(replace(x.value ->> '$."引用"', char(10), '')) + 1 AS n
  FROM d, 定, json_each(CASE WHEN 定.j ->> '$."種類"' = 'skip' THEN d.j -> '$."記録"' ELSE '[]' END) x WHERE x.key IN (SELECT value FROM json_each(定.j, '$."番号"'));
INSERT INTO 外れ SELECT i, '/記録/' || i || CASE
    WHEN 全文(f) IS NULL THEN '/ファイル: ファイル ' || f || ' がない。直し方: パスを直す'
    WHEN 行 > 行の数(f) THEN '/行: ' || f || ' は ' || 字(行の数(f)) || ' 行で、' || 字(行) || ' 行がない。直し方: 行の番号を直す'
    ELSE '/引用: ' || f || ' の ' || 字(行) || ' 行から ' || 字(行 + n - 1) || ' 行に引用がない。直し方: 行の番号か引用を直す' END
  FROM 記 WHERE CASE WHEN 全文(f) IS NULL OR 行 > 行の数(f) THEN 1 ELSE instr(そろえ(行の範囲(f, 行, 行 + n - 1)), そろえ(引用)) = 0 AND そろえ(引用) <> '' END;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 文, '', '', 1 FROM 外れ ORDER BY i;
-- 渡し忘れた入力を「問題なし」と読み違えないために、要る名前を宣言する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('中身'), ('定数');
