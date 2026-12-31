-- read-target.js --decide が、答えから点検の道を決めて target.json を書く前に、中止にする入力の外れを挙げる決まり。問題は判定の順に並び、read-target.js は先頭の 1 件の理由と直し方で中止する
-- 入力: 値 tmp(一時フォルダの絶対パス。target-scan.json、target-questions.json、target-answers.json を読む)、一式のファイル(準備の一式が 1 つのときの、その下のファイルの、一式からの相対パスの配列)。基準のフォルダは作業フォルダ
-- 点検の道は、ふだんのデータがブラウザ側のファイルにあれば「ブラウザ側」、準備の一式がそろっていれば「DB」、開発サーバーの URL と API の候補があれば「API」、どれでもなければ「なし」
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('tmp');
CREATE TABLE 材 AS SELECT 読み解く(全文(値 || '/target-scan.json')) AS S, 読み解く(全文(値 || '/target-questions.json')) AS Q, 読み解く(全文(値 || '/target-answers.json')) AS A FROM 値 WHERE 名前 = 'tmp';
CREATE TABLE はい AS SELECT a.value ->> '$.id' AS id FROM 材, json_each(A, '$.answers') a WHERE a.value ->> '$.answer' = 'はい';
CREATE TABLE 問い AS SELECT q.value ->> '$.kind' AS 種, q.value ->> '$.file' AS f, q.value ->> '$.id' IN (SELECT id FROM はい) AS 答え FROM 材, json_each(Q, '$.questions') q;
CREATE TABLE 的 AS SELECT t.value AS f FROM 材, json_each(S, '$.targetFiles') t;
CREATE TABLE データ全 AS SELECT DISTINCT f FROM 問い WHERE 種 = 'q1' AND 答え AND f NOT IN (SELECT f FROM 問い WHERE 種 = 'q2' AND 答え);
CREATE TABLE データ AS SELECT f FROM データ全 WHERE f NOT IN (SELECT f FROM 的);
CREATE TABLE 辺 AS SELECT e.key AS n, e.value AS v, e.value ->> '$.status' AS 状 FROM 材, json_each(S, '$.edges') e;
CREATE TABLE 入口 AS SELECT DISTINCT v ->> '$.from' AS f FROM 辺, json_each(v, '$.to') t WHERE 状 = 'resolved' AND (SELECT count(*) FROM データ) = 1 AND t.value = (SELECT f FROM データ);
CREATE TABLE API AS SELECT DISTINCT a.value ->> '$.path' AS p FROM 材, json_each(S, '$.apiCandidates') a;
CREATE TABLE 一式 AS SELECT S ->> '$.kit.items.dir' AS dir, S ->> '$.kit.items.layout' AS 形, json_array_length(S, '$.kit.configs') AS 数, S -> '$.kit.items.missing' AS 足りない FROM 材;
CREATE TABLE 道 AS SELECT 対象, URL, だけ, CASE WHEN (SELECT count(*) FROM データ) = 1 OR EXISTS (SELECT 1 FROM データ全 WHERE f IN (SELECT f FROM 的)) THEN 'ブラウザ側' WHEN 数 = 1 AND json_array_length(足りない) = 0 THEN 'DB' WHEN URL AND EXISTS (SELECT 1 FROM API) THEN 'API' ELSE 'なし' END AS 道
  FROM (SELECT S ->> '$.request.targetPath' AS 対象, COALESCE(S ->> '$.request.devUrl', '') <> '' AS URL, COALESCE(S ->> '$.request.dataOnly', 0) AS だけ FROM 材), 一式;
-- 前の実行の残り。名前に worst-case を持つファイルと、点検用の関数の名前を持つ、lib/(前の形では prep/ と services/)の下のファイル
CREATE VIEW 残り(f) AS SELECT DISTINCT 道(dir, k.value) FROM 一式, ファイル, json_each(中身) k WHERE 名前 = '一式のファイル'
  AND (instr(名前(k.value), 'worst-case') OR (regexp(iif(形 = '前の形', '^(prep|services)/', '^lib/'), k.value) AND regexp('worstCaseMark|insertWorstCaseRows|removeWorstCaseRows|countLeftoverWorstCaseRows|countWorstCaseTables|\bworstCase\b', 全文(道(dir, k.value)))));
CREATE VIEW 見つからない(名, 探した) AS SELECT
  (SELECT group_concat(s, '、' ORDER BY n) FROM (SELECT v ->> '$.spec' AS s, min(n) AS n FROM 辺 WHERE 状 = 'unresolved' GROUP BY 1)),
  COALESCE((SELECT group_concat(s, '、' ORDER BY n) FROM (SELECT x.value AS s, min(n * 1000000 + x.key) AS n FROM 辺, json_each(v, '$.searched') x WHERE 状 = 'unresolved' GROUP BY 1)), '');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 'target-answers.json', 理由, 次, 2 FROM (
  SELECT 1 AS 順, group_concat(r.value, '、' ORDER BY r.key) || ' に、前の実行の切り替えか、点検用のデータの読み込みが残っている。' AS 理由, '直しを確かめるときは、前の点検が書いた「<部品の名前>.崩れの指摘の一覧.json」のパスを書いて、調べ直しを頼む。はじめから点検するときは、前の実行が書き換えた箇所を元に戻し、前の実行が写した `worst-case-switch.js` と前の実行が書いた点検用のデータのファイルを消してから、もう一度実行する。' AS 次
    FROM 材, json_each(S, '$.residue') r WHERE r.value IN (SELECT f FROM 的) OR r.value IN (SELECT f FROM データ全) HAVING count(*)
  UNION ALL SELECT 2, 'ふだんのデータのファイルが 2 つ以上ある(' || group_concat(f, '、' ORDER BY f) || ')。', '点検する画面が読むふだんのデータのファイルを 1 つにしてから、もう一度実行する。' FROM データ HAVING count(*) >= 2
  UNION ALL SELECT 3, group_concat(f, '、' ORDER BY f) || ' が 2 つ以上あり、切り替えを置く場所を 1 つに決められない。', '入口か公開用のフォルダの読み込み先を 1 つにしてから、もう一度実行する。' FROM 入口 HAVING count(*) >= 2
  UNION ALL SELECT 4, COALESCE((SELECT group_concat(f, '、' ORDER BY f) FROM (SELECT DISTINCT t.value AS f FROM 辺, json_each(v, '$.to') t WHERE v ->> '$.suffixMatches' >= 2)), '') || ' が 2 つ以上あり、切り替えを置く場所を 1 つに決められない。', '入口か公開用のフォルダの読み込み先を 1 つにしてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 辺 WHERE v ->> '$.suffixMatches' >= 2)
  UNION ALL SELECT 5, 対象 || ' に、切り替えを置く場所を決められない。', 'ふだんのデータを読み込む箇所か、ふだんのデータを持つ部品のパスを確かめてから、もう一度実行する。' FROM 道 WHERE (SELECT count(*) FROM データ) = 1 AND NOT EXISTS (SELECT 1 FROM 入口)
  UNION ALL SELECT 6, 対象 || ' は、パッケージの名前で ' || (SELECT group_concat(p.value, '、' ORDER BY p.key) FROM 材, json_each(S, '$.packages') p) || ' を import するので、開発サーバーがないと画面を開いて測れない。', '開発サーバーを起動して、その URL を依頼の文に添えて、もう一度実行する。' FROM 道, 材 WHERE 道 = 'ブラウザ側' AND NOT だけ AND NOT URL AND json_array_length(S, '$.packages') > 0
  UNION ALL SELECT 7, '測るページを決められない。', '開発サーバーを起動して、その URL を依頼の文に添えて、もう一度実行する。' FROM 道 WHERE 道 = 'ブラウザ側' AND NOT だけ AND NOT URL AND NOT EXISTS (SELECT 1 FROM (SELECT f FROM 入口 UNION ALL SELECT f FROM 的) WHERE regexp('\.[hH][tT][mM][lL]?$', f))
  UNION ALL SELECT 8, 名 || ' を見つけられない(探したパス: ' || 探した || ')。', 探した || ' に、そのファイルを置くか写してから、もう一度実行する。' FROM 道, 一式, 見つからない WHERE 道 IN ('API', 'なし') AND 名 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 問い WHERE 種 = 'q2' AND 答え) AND NOT (URL AND EXISTS (SELECT 1 FROM API))
  UNION ALL SELECT 9, '設定のファイル e2e.config.ts が ' || 数 || ' 個あり、一式のフォルダを 1 つに決められない。', '一式のフォルダを依頼の文に書いてから、もう一度実行する。' FROM 道, 一式 WHERE 道 = 'なし' AND 数 <> 1
  UNION ALL SELECT 10, 対象 || ' の画面の値がブラウザ側のファイルになく、テスト用の DB に行を入れる E2E のテストの準備の一式のうち、' || m || ' がなく、開発サーバーの API から行を取る画面でもない。', m || ' をプロジェクトに用意するか、開発サーバーの URL を依頼の文に添えるか、ふだんのデータをファイルで持つ画面のパスを確かめてから、もう一度実行する。'
    FROM 道, (SELECT (SELECT group_concat(x.value, '、' ORDER BY x.key) FROM json_each(足りない) x) AS m, 数 FROM 一式) WHERE 道 = 'なし' AND 数 = 1
  UNION ALL SELECT 11, '対象が描く行を返す API が 2 つ以上ある(' || (SELECT group_concat(p, '、' ORDER BY p) FROM API) || ')。', '点検する画面が行を取る API を 1 つにしてから、もう一度実行する。' FROM 道 WHERE 道 = 'API' AND (SELECT count(*) FROM API) >= 2
  UNION ALL SELECT 12, 'API の道は、点検用のデータと切り替えを作らないので、作る範囲「点検用のデータと切り替えだけ」で作るものがない。', '作る範囲を「すべての流れ」にするか、ふだんのデータをファイルで持つ画面のパスを確かめてから、もう一度実行する。' FROM 道 WHERE 道 = 'API' AND だけ
  UNION ALL SELECT 13, 'ログインの状態のファイル ' || st || ' がない。', 'プロジェクトの E2E の準備(global setup など)を実行して、ログインの状態のファイルを作ってから、もう一度実行する。' FROM 道, (SELECT S ->> '$.storageState.path' AS st FROM 材) WHERE 道 = 'API' AND st <> '' AND NOT ファイルか(st)
  UNION ALL SELECT 14, 'DB に入れる道では、対象のパスがフォルダで、点検する画面のファイルを 1 つに決められない。', '点検する画面のファイルのパスを書いて、もう一度実行する。' FROM 道 WHERE 道 = 'DB' AND フォルダか(対象)
  UNION ALL SELECT 15, 'DB の道は、点検用のデータと切り替えのファイルを作らないので、作る範囲「点検用のデータと切り替えだけ」で作るものがない。', '作る範囲を「すべての流れ」にするか、ふだんのデータをファイルで持つ画面のパスを確かめてから、もう一度実行する。' FROM 道 WHERE 道 = 'DB' AND だけ
  -- 前の形の一式に残った主キーの控えは、新しい置き場へ移すと、次の実行の点検のテストが、初めにその主キーで点検用の行を消す
  UNION ALL SELECT 16, 控え || ' に、前の実行の点検用の行の主キーの控えが残っている。', 控え || ' を ' || 道(dir, 'work/worst-case/inserted-keys.json') || ' に移してから、もう一度実行する。次の実行の点検のテストが、初めにその主キーで点検用の行を消す。'
    FROM 道, (SELECT dir, 形, 道(dir, '.e2e/worst-case/inserted-keys.json') AS 控え FROM 一式) WHERE 道 = 'DB' AND 形 = '前の形' AND ファイルか(控え)
  UNION ALL SELECT 17, (SELECT group_concat(f, '、' ORDER BY f) FROM 残り) || ' に、前の実行の点検のテストか、点検用の関数が残っている。', '前の実行が書いた点検のテスト(`*.worst-case.*.e2e.ts`)と、' || iif(形 = '前の形', '`prep/` と `services/`', '`lib/`') || ' に追加した点検用の関数とサービス `worstCase` を消してから、もう一度実行する。' FROM 道, 一式 WHERE 道 = 'DB' AND EXISTS (SELECT 1 FROM 残り)
  UNION ALL SELECT 18, '入れた行のうち、画面に出るのは 1 件だけなので、点検できない。', '行を並べて出す画面のパスを書いて、もう一度実行する。' FROM 道 WHERE 道 = 'DB' AND 'q3' NOT IN (SELECT id FROM はい)
  ORDER BY 順);
