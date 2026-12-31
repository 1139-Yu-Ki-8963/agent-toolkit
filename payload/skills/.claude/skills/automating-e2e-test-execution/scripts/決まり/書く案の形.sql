-- e2e-write.mjs cases(step 3-2、3-4、3-10、5-9、5-11)の、引数と案の JSON の形と書く候補のパスの合否。入力: 引数(<compare か proposals か write> <工程> <案の JSON のパス> の配列)、案(案の JSON の値。読む前はない)、候補(書く候補ごとの {名, 書}。書は、このスキルが作るか書き換える置き場に当たるか)
-- 問題は、止まる順に並べる。e2e-write.mjs は先頭の 1 行で止まる(終了コード 2)
-- 2 つ以上の step が使う理由: AI の結果の確かめ
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('引数');
CREATE TABLE a AS SELECT 中身 AS j, 中身 ->> 0 AS mode, 中身 ->> 1 AS s, 中身 ->> 2 AS p FROM ファイル WHERE 名前 = '引数';
CREATE TABLE d AS SELECT 中身 AS j, ifnull(json_type(中身) = 'object' AND json_type(中身, '$."テストのファイル"') IS NOT NULL, 0) AS 案か, ifnull(json_type(中身) = 'object' AND json_type(中身, '$."直すファイル"') IS NOT NULL, 0) AS 直しか FROM ファイル WHERE 名前 = '案';
CREATE TABLE 書き直す(文 TEXT);
INSERT INTO 書き直す VALUES ('案の JSON を書く step で、リファレンスの形の JSON を書き直してから、もう一度実行する。');
-- 配列でなければならない欄(ないか null のときは 0 件)。o は確かめる順
CREATE TABLE 欄(o INTEGER, n TEXT, 案の欄 INTEGER);
INSERT INTO 欄 VALUES (1, 'テストのファイル', 1), (2, '部品', 1), (3, '実行しない行の提案', 1), (4, '保留にした行', 1), (1, '直すファイル', 0), (2, '追加する提案', 0), (3, '仕分けの行', 0), (6, '改造した部品', 0);
CREATE TABLE 並び AS SELECT 欄.o, 欄.n, ifnull(json_type(d.j, '$."' || 欄.n || '"'), 'null') AS t FROM 欄, d WHERE d.案か <> d.直しか AND 欄.案の欄 = d.案か;
-- 書く候補: 案はテストのファイルと部品、直し方の案は直すファイル。候補の事実とは、並びの順で合わせる
CREATE TABLE 候 AS SELECT row_number() OVER (ORDER BY 並び.o, x.key) - 1 AS k, x.type AS t, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS v
  FROM 並び, d, json_each(d.j, '$."' || 並び.n || '"') x WHERE 並び.t = 'array' AND 並び.n IN ('テストのファイル', '部品', '直すファイル');
CREATE TABLE 外 AS SELECT 候.k, f.value ->> '名' AS 名 FROM 候 JOIN (SELECT x.key, x.value FROM ファイル, json_each(中身) x WHERE 名前 = '候補') f ON f.key = 候.k
  WHERE json_type(v, '$."パス"') IS NOT 'text' OR 空か(v ->> '$."パス"') OR json_type(v, '$."全文"') IS NOT 'text' OR instr('/' || (v ->> '$."パス"') || '/', '/../') > 0 OR NOT (f.value ->> '書');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 2 FROM (
  SELECT 0 AS o, 0 AS k, '引数' AS 場所, 'テスト準備のファイルを書くスクリプトの呼び出しが誤っている(引数が <compare か proposals か write> と <工程> と "<案の JSON のパス>" の 3 つでない)。' AS 理由,
      'node "<SKILL.md があるフォルダ>/scripts/e2e-write.mjs" cases <compare か proposals か write> <工程> "<案の JSON のパス>" を、<e2e のフォルダ> をカレントのフォルダにして、もう一度実行する。' AS 直し方
    FROM a WHERE json_array_length(j) <> 3 OR mode NOT IN ('compare', 'proposals', 'write') OR s = '' OR p = '' OR instr(s, '/') > 0 OR instr(s, char(92)) > 0 OR substr(s, 1, 1) = '.'
  UNION ALL SELECT 1, 0, '案', p || ' が、欄「テストのファイル」と欄「直すファイル」のどちらか 1 つだけを持つ JSON でない。', '案の JSON を書く step で、テストのファイルの案か直し方の案の形の JSON を書き直してから、もう一度実行する。' FROM a, d WHERE 案か = 直しか
  UNION ALL SELECT 2, 0, '工程', p || ' の欄「工程」が、引数の工程 ' || s || ' と違う。', '確定した依頼の工程を引数と案の JSON の両方に書いて、もう一度実行する。' FROM a, d WHERE 案か <> 直しか AND (json_type(d.j, '$."工程"') IS NOT 'text' OR (d.j ->> '$."工程"') <> s)
  UNION ALL SELECT 3, 0, '案', 'proposals は、テストのファイルの案だけを受ける(直し方の案が渡された)。', 'テストのファイルの案の JSON のパスを渡して、もう一度実行する。' FROM a, d WHERE mode = 'proposals' AND 直しか AND NOT 案か
  UNION ALL SELECT 4, 並び.o, n, p || ' の欄「' || n || '」が配列でない。', 文 FROM a, 並び, 書き直す WHERE 並び.o < 5 AND t NOT IN ('array', 'null')
  UNION ALL SELECT 5, 0, '保留にした行', p || ' の欄「保留にした行」に、欄「ID」か欄「理由」が空の行がある。', '案の JSON を書く step で、保留にした行の ID と理由を書き直してから、もう一度実行する。' FROM a, d
    WHERE 案か AND json_type(d.j, '$."保留にした行"') IS 'array' AND EXISTS (SELECT 1 FROM json_each(d.j, '$."保留にした行"') x WHERE CASE WHEN x.type = 'object' THEN json_type(x.value, '$.ID') IS NOT 'text' OR 空か(x.value ->> '$.ID') OR json_type(x.value, '$."理由"') IS NOT 'text' OR 空か(x.value ->> '$."理由"') ELSE 1 END)
  UNION ALL SELECT 6, 0, n, p || ' の欄「' || n || '」が配列でない。', 文 FROM a, 並び, 書き直す WHERE 並び.o = 6 AND t NOT IN ('array', 'null')
  UNION ALL SELECT 7, 0, '書く候補', '書く候補のパス ' || (SELECT group_concat(名, '、' ORDER BY k) FROM 外) || ' が、全文を持たないか、定義 ../共通/assets/e2e-layout.json でこのスキルが作るか書き換える置き場にない。',
      '案の JSON のパスを、e2e のフォルダからの相対のパスで、このスキルが作るか書き換える置き場に直してから、もう一度実行する。' FROM (SELECT 1) WHERE EXISTS (SELECT 1 FROM 外)
  ORDER BY o, k);
