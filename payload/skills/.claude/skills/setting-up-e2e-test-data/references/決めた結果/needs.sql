-- 決めた結果の needs の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON>
-- 先に: ../../../共通/scripts/決まり/秘密.sql
-- 先に: ../../../共通/scripts/決まり/元のテストケース.sql
-- 先に: 共通の前.sql
-- 後に: 共通の後.sql
-- 案内: {"名": ["結果"], "形": "標準出力の JSON の「問題」の「場所」と「理由」が指す、元のテストケースの JSON の行の前提条件を確かめて、リファレンス references/決めた結果の JSON の形.md の「要る利用者とデータの決定の JSON の形」の章の形に直してから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES ('元', '呼び出しの誤り: needs は元のテストケースの JSON が要る', '元:=<元の JSON のパス> を付けて実行し直す');
INSERT INTO 候補 SELECT '利用者', '欄「利用者」が配列でない', '欄「利用者」を、配列(なければ空の配列)にする' FROM r WHERE NOT ifnull(json_type(r.j, '$."利用者"') = 'array', 0);
INSERT INTO 候補 SELECT 'データ', '欄「データ」が配列でない', '欄「データ」を、配列(なければ空の配列)にする' FROM r WHERE NOT ifnull(json_type(r.j, '$."データ"') = 'array', 0);
INSERT INTO 候補 SELECT '役割か所属を決めていない行', '欄「役割か所属を決めていない行」が配列でない', '欄「役割か所属を決めていない行」を、配列(なければ空の配列)にする' FROM r WHERE NOT ifnull(json_type(r.j, '$."役割か所属を決めていない行"') = 'array', 0);
CREATE TABLE 止 AS SELECT count(*) AS n FROM 候補;
CREATE TABLE 利用者 AS SELECT e.key AS i, e.type AS t, e.value AS v, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS o FROM r, json_each(CASE WHEN ifnull(json_type(r.j, '$."利用者"') = 'array', 0) THEN json_extract(r.j, '$."利用者"') ELSE '[]' END) e;
CREATE TABLE データ AS SELECT e.key AS i, e.type AS t, e.value AS v, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS o FROM r, json_each(CASE WHEN ifnull(json_type(r.j, '$."データ"') = 'array', 0) THEN json_extract(r.j, '$."データ"') ELSE '[]' END) e;
CREATE TABLE 未定 AS SELECT e.key AS i, e.type AS t, e.value AS v, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS o FROM r, json_each(CASE WHEN ifnull(json_type(r.j, '$."役割か所属を決めていない行"') = 'array', 0) THEN json_extract(r.j, '$."役割か所属を決めていない行"') ELSE '[]' END) e;
INSERT INTO 候補 SELECT '利用者[' || i || ']', '呼び名「' || 表示(o -> '$."呼び名"') || '」が元の JSON にない', '呼び名を、元の JSON の前提条件の「だれ:」の呼び名の字のままにする' FROM 利用者, 止 WHERE n = 0 AND NOT ((ifnull(json_type(o, '$."呼び名"') = 'text', 0) AND (o ->> '$."呼び名"') <> '') AND NOT EXISTS (SELECT 1 FROM json_each(分ける((o ->> '$."呼び名"'), '<パスワードの字>')) p WHERE p.value <> '' AND instr((SELECT s FROM 元の字), p.value) = 0));
INSERT INTO 候補 SELECT '利用者[' || i || ']', '役割「' || 表示(o -> '$."役割"') || '」が呼び名の中の語でない', '役割を、呼び名の中の語にする(「A か B」の呼び名は、つないだ語の 1 つずつ)' FROM 利用者, 止 WHERE n = 0 AND (NOT (ifnull(json_type(o, '$."役割"') = 'text', 0) AND (o ->> '$."役割"') <> '') OR instr(表示(o -> '$."呼び名"'), (o ->> '$."役割"')) = 0);
INSERT INTO 候補 SELECT '利用者[' || i || ']', '所属「' || 表示(o -> '$."所属"') || '」が呼び名の中の語でも「なし」でもない', '所属を、呼び名の中の語か「なし」にする' FROM 利用者, 止 WHERE n = 0 AND NOT (ifnull(json_type(o, '$."所属"') = 'text', 0) AND (o ->> '$."所属"') = 'なし') AND (NOT (ifnull(json_type(o, '$."所属"') = 'text', 0) AND (o ->> '$."所属"') <> '') OR instr(表示(o -> '$."呼び名"'), (o ->> '$."所属"')) = 0);
INSERT INTO 候補 SELECT '利用者[' || i || ']', '欄「ID」が空の配列か配列でない', '欄「ID」を、その組を使う行の ID の配列にする' FROM 利用者, 止 WHERE (n = 0) AND (NOT ifnull(json_type(o, '$."ID"') = 'array', 0) OR json_array_length(o, '$.ID') = 0);
INSERT INTO 候補 SELECT '利用者[' || i || ']', 'ID ' || x.value || ' が元の JSON の ID にない', 'ID を、元の JSON の ID(' || (SELECT s FROM ids列) || ')のどれかにする' FROM 利用者, 止, json_each(CASE WHEN ifnull(json_type(o, '$."ID"') = 'array', 0) THEN json_extract(o, '$.ID') ELSE '[]' END) x WHERE (n = 0) AND x.value NOT IN (SELECT id FROM ids);
INSERT INTO 候補 SELECT '利用者[' || i || ']', '欄「作らない」が真偽でない', '欄「作らない」を true か false にする' FROM 利用者, 止 WHERE n = 0 AND NOT ifnull(json_type(o, '$."作らない"') IN ('true', 'false'), 0);
INSERT INTO 候補 SELECT '利用者[' || i || ']', '仮-番号を持つ呼び名だけが「作らない」が true でない', '仮-番号を持つ呼び名は true、ほかは false にする' FROM 利用者, 止 WHERE n = 0 AND ifnull(json_type(o, '$."作らない"') IN ('true', 'false'), 0) AND (表示(o -> '$."呼び名"') REGEXP '仮-[0-9]+') <> (json_type(o, '$."作らない"') = 'true');
INSERT INTO 候補 SELECT 'データ[' || i || ']', '欄「ID」が空の配列か配列でない', '欄「ID」を、その組を使う行の ID の配列にする' FROM データ, 止 WHERE (n = 0) AND (NOT ifnull(json_type(o, '$."ID"') = 'array', 0) OR json_array_length(o, '$.ID') = 0);
INSERT INTO 候補 SELECT 'データ[' || i || ']', 'ID ' || x.value || ' が元の JSON の ID にない', 'ID を、元の JSON の ID(' || (SELECT s FROM ids列) || ')のどれかにする' FROM データ, 止, json_each(CASE WHEN ifnull(json_type(o, '$."ID"') = 'array', 0) THEN json_extract(o, '$.ID') ELSE '[]' END) x WHERE (n = 0) AND x.value NOT IN (SELECT id FROM ids);
INSERT INTO 候補 SELECT 'データ[' || i || ']', '欄「作らない」が真偽でない', '欄「作らない」を true か false にする' FROM データ, 止 WHERE n = 0 AND NOT ifnull(json_type(o, '$."作らない"') IN ('true', 'false'), 0);
INSERT INTO 候補 SELECT 'データ[' || i || ']', '仮-番号を持つ文だけが「作らない」が true でない', '仮-番号を持つ文は true、ほかは false にする' FROM データ, 止 WHERE n = 0 AND ifnull(json_type(o, '$."作らない"') IN ('true', 'false'), 0) AND (表示(o -> '$."文"') REGEXP '仮-[0-9]+') <> (json_type(o, '$."作らない"') = 'true');
INSERT INTO 候補 SELECT 'データ[' || i || ']', '文「' || 表示(o -> '$."文"') || '」が元の JSON にない', '文を、元の JSON の前提条件の「データ:」の文の字のままにする' FROM データ, 止 WHERE n = 0 AND NOT ((ifnull(json_type(o, '$."文"') = 'text', 0) AND (o ->> '$."文"') <> '') AND NOT EXISTS (SELECT 1 FROM json_each(分ける((o ->> '$."文"'), '<パスワードの字>')) p WHERE p.value <> '' AND instr((SELECT s FROM 元の字), p.value) = 0));
INSERT INTO 候補 SELECT '役割か所属を決めていない行[' || i || ']', 'ID ' || 表示(o -> '$."ID"') || ' が元の JSON の ID にない', '元の JSON の行の ID にする' FROM 未定, 止 WHERE n = 0 AND NOT (ifnull(json_type(o, '$."ID"') = 'text', 0) AND (o ->> '$."ID"') IN (SELECT id FROM ids));
INSERT INTO 候補 SELECT '役割か所属を決めていない行[' || i || ']', '元の文が、元の JSON のその行の欄「実施する利用者」の「役割」の字でない', '元の文を、元の JSON のその行の「役割」の字のままにする' FROM 未定, 止 WHERE n = 0 AND NOT ((ifnull(json_type(o, '$."元の文"') = 'text', 0) AND (o ->> '$."元の文"') <> '') AND NOT EXISTS (SELECT 1 FROM json_each(分ける((o ->> '$."元の文"'), '<パスワードの字>')) p WHERE p.value <> '' AND instr((SELECT s FROM 元の字), p.value) = 0));
INSERT INTO 候補 SELECT '役割か所属を決めていない行[' || i || ']', '直す案が空', '直す案を書く' FROM 未定, 止 WHERE n = 0 AND NOT (ifnull(json_type(o, '$."直す案"') = 'text', 0) AND (o ->> '$."直す案"') <> '');
INSERT INTO 候補 SELECT '役割か所属を決めていない行[' || i || ']', '根拠が「テストケースが役割か所属を決めていない。」で始まらない', '根拠を「テストケースが役割か所属を決めていない。」で始める' FROM 未定, 止 WHERE n = 0 AND instr(表示(o -> '$."根拠"'), 'テストケースが役割か所属を決めていない。') <> 1;
CREATE VIEW 知らせ(文) AS SELECT '理由: 要る利用者とデータの決定が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、元のテストケースの JSON の行の前提条件を確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題);
