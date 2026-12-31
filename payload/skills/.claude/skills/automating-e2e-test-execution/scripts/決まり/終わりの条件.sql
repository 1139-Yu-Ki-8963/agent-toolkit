-- 先に: 保留の行.sql
-- 先に: 終わりの材料.sql
-- 先に: ../../../共通/scripts/決まり/秘密.sql
-- 先に: ../../../共通/scripts/決まり/秘密の当たり.sql
-- 先に: 秘密の値.sql
-- 終わりの条件 11 本(all-1 の report と rows、all-2 の report と rows、single の report と rows、仕分けの表、静的な確かめ、秘密の値、結果の JSON、試しのファイルの置き場)を確かめる(step 7-1)
-- 入力は 終わり:=<工程>(<e2e のフォルダ> をカレントのフォルダにして実行する)。--伏せる ../../共通/scripts/read-masked.mjs:maskText と --事実 e2e-facts.mjs を付ける
-- 表示は、条件ごとの違反の行と「終わりの条件 <名前>: 終了コード <値>」の行。終了コードは 0(すべて合格)、1(不合格あり)、2(呼び出しの誤りか、読むファイルがない)
-- ── 確かめる中身 ──
-- report と rows の条件は、仕分けの ID ごとの同じ回の行の分類のすべてがアプリの不具合か保留(…)のテストが落ちていることを、違反にしない。
-- rows の条件は、実行しない行(提案の根拠で決まる行と、前提条件の「だれ:」の呼び名か「データ:」が仮-番号の行と、テストデータの計画.json の欄「保留にした行」にある行)にテストのファイルと実行した結果がないことを違反にせず、実行しない行のテストのファイルがあることを違反にする。
-- 秘密の値の条件は、準備の検査 9 と同じ範囲(info/、lib/、cases/、reports/、e2e.config.ts、work/.e2e/try-files/)で、secrets/users.env と secrets/generated.env の利用者の _ID と _PASSWORD の 6 文字以上の値を、元のテストケースの JSON のほかから探し、2 つのファイルが利用者ごとの 3 行の形に合い、同じ <名前> が 2 つのファイルの両方にないことも見る。値は出さない。
-- 仕分けの表の条件は、分類と直したかの値の組と、4 点の点検と判定(はいの数/人数)の値の形と、アプリの不具合の行が 4 点とも通り、はいが多数であることと、保留の行が 4 点とも通ること(根拠が「テストケースが役割か所属を決めていない」で始まる同じ ID の提案を持つ保留(テストケースの修正の提案)の行は、1 点目が外れてもよい)と、判定が同数(はいの数の 2 倍が人数か、人数が 2 より少ない)の行が、保留(テストケースの修正の提案)で、根拠が「判定が割れたまま」で始まる同じ ID の提案を持つことと、保留(テストケースの修正の提案)の行が提案の表に同じ ID の行を持つことと、提案の表に承認が「する」の行がないこと(rows の条件で出す)と、提案の表のすべての行が元の文と直す案を持つことと、4 点目が外れた行が変える前と後の確かめる文を持つことと、変える前と後の確かめる文の形と、確かめる文を変えた行がコードの誤りで 4 点目が外れ、番号がテストケースの期待結果の番号にあり、変えた後の文がその番号の期待結果の「」の値をすべて持ち、変えた後の文が今のテストのファイルにあり変える前の文がないことと、同じ回の行の分類がコードの誤り、準備の不足、時々落ちるのまま落ちているテストがないことを確かめる。
-- ── 確かめる中身の終わり ──
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT coalesce((SELECT 値 FROM 値 WHERE 名前 = '終わり'), '') AS s, (SELECT j FROM 終_材料) AS j;
CREATE TABLE m AS SELECT s, j ->> '$."場"' AS 場, j ->> '$."仕分けの道"' AS 仕道, j ->> '$."突き合わせの道"' AS 突道, j ->> '$."元の誤り"' AS 元誤, j ->> '$."一覧の誤り"' AS 覧誤, j ->> '$."案の誤り"' AS 案誤 FROM a;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '呼び出し', '終わりの条件のスクリプトの呼び出しが誤っている(引数に工程がない)。',
  'スクリプトの出力の違反の行を見て、テストのファイルかテスト準備の一式を直してから、もう一度依頼する。', 2 FROM a WHERE s = '';
-- 違反の行 と 読めない物。組は (条件, 区, i, k)。読めない物より後の違反は出さない
CREATE TABLE 違(c INTEGER, 区 INTEGER, i INTEGER, k INTEGER, t TEXT);
CREATE TABLE 読(c INTEGER, 区 INTEGER, i INTEGER, t TEXT);
-- ── report.json ──
CREATE TABLE 報 AS SELECT g.key + 1 AS 組, f.key AS n, f.value AS v, f.value ->> '$."パス"' AS p, f.value ->> '$."誤り"' AS 誤 FROM a, json_each(a.j, '$."報"') g, json_each(g.value) f;
CREATE TABLE 果 AS SELECT b.組, b.n, x.key AS i, x.value ->> '$.kind' AS kind, x.value ->> '$.file' AS file, x.value ->> '$.status' AS st, x.value ->> '$.title' AS title FROM 報 b, json_each(b.v, '$.results') x;
CREATE INDEX 果索引 ON 果(組, file);
CREATE TABLE 一覧の誤 AS SELECT j ->> '$."単体の一覧の誤り"' AS t FROM a;
-- ── 仕分けの同じ回の行 ──
CREATE TABLE 仕 AS SELECT x.key AS k, x.value AS v, x.value ->> '$.ID' AS id, x.value ->> '$."分類"' AS 分, x.value ->> '$."原因"' AS 因, x.value ->> '$."直したか"' AS 直,
  x.value ->> '$."4 点の点検"' AS 四, x.value ->> '$."判定(はいの数/人数)"' AS 票, x.value ->> '$."変える前の確かめる文"' AS 前, x.value ->> '$."変えた後の確かめる文"' AS 後 FROM a, json_each(a.j, '$."仕分けの行"') x;
CREATE TABLE 役 AS SELECT k, id, CASE WHEN substr(因, 1, 3) = '役割 ' AND instr(substr(因, 4), ':') > 1 THEN substr(因, 4, instr(substr(因, 4), ':') - 1) END AS r FROM 仕;
CREATE TABLE 回 AS WITH RECURSIVE g(id, k, 役, 済) AS (
  SELECT v.id, v.k, v.r, char(1) || v.r || char(1) FROM 役 v WHERE v.k = (SELECT max(k) FROM 仕 WHERE 仕.id = v.id)
  UNION ALL SELECT g.id, v.k, v.r, g.済 || v.r || char(1) FROM g JOIN 役 v ON v.k = g.k - 1 AND v.id = g.id WHERE g.役 IS NOT NULL AND v.r IS NOT NULL AND instr(g.済, char(1) || v.r || char(1)) = 0
) SELECT g.id, g.k, 仕.分, (SELECT min(k) FROM 仕 x WHERE x.id = g.id) AS 初 FROM g JOIN 仕 ON 仕.k = g.k;
CREATE VIEW 分けた AS SELECT value AS c FROM json_each('["アプリの不具合","保留(テストケースの修正の提案)","保留(設計書への質問)"]');
CREATE VIEW 直す分類 AS SELECT value AS c FROM json_each('["コードの誤り","準備の不足","時々落ちる"]');
CREATE TABLE 許 AS SELECT id FROM 回 GROUP BY id HAVING sum(分 NOT IN (SELECT c FROM 分けた)) = 0;
-- ── 条件 1、3、5: report ──
CREATE TABLE 報条 AS SELECT value ->> '$[0]' AS c, value ->> '$[1]' AS 組 FROM json_each('[[1,1],[3,2],[5,3]]');
INSERT INTO 読 SELECT c, -1, 0, t FROM 報条, 一覧の誤 WHERE 組 = 3 AND t IS NOT NULL;
INSERT INTO 読 SELECT c, n, 0, 誤 FROM 報条 JOIN 報 USING (組) WHERE 誤 IS NOT NULL;
CREATE TABLE 落件 AS SELECT b.組, b.n, b.p, b.v,
  (SELECT count(*) FROM 果 r WHERE r.組 = b.組 AND r.n = b.n AND r.kind = 'test' AND r.st IS NOT 'passed') AS 落,
  (SELECT count(*) FROM 果 r, m WHERE r.組 = b.組 AND r.n = b.n AND r.kind = 'test' AND r.st IS NOT 'passed' AND NOT coalesce(
    substr(r.file, 1, length(m.場 || '/' || m.s || '-')) = m.場 || '/' || m.s || '-' AND substr(r.file, -7) = '.e2e.ts'
    AND substr(r.file, length(m.場 || '/' || m.s || '-') + 1, length(r.file) - length(m.場 || '/' || m.s || '-') - 7) IN (SELECT id FROM 許), 0)) AS 残
  FROM 報 b WHERE b.誤 IS NULL;
INSERT INTO 違 SELECT c, n, 0, 0, p || ': run.status が ' || coalesce(v ->> '$.status', 'undefined') FROM 報条 JOIN 落件 USING (組) WHERE 残 = 落 AND v ->> '$.status' IS NOT 'passed';
INSERT INTO 違 SELECT c, n, 1, x.key, p || ': summary.' || x.value || ' が ' || coalesce(v ->> ('$.summary.' || x.value), 'undefined')
  FROM 報条 JOIN 落件 USING (組), json_each(CASE WHEN 残 = 落 THEN '["failed","interrupted","flaky","skipped"]' ELSE '["interrupted","flaky","skipped"]' END) x WHERE v ->> ('$.summary.' || x.value) IS NOT 0;
INSERT INTO 違 SELECT c, n, 2, 0, p || ': summary.passed が ' || coalesce(v ->> '$.summary.passed', 'undefined') || '、selected が ' || coalesce(v ->> '$.summary.selected', 'undefined')
  FROM 報条 JOIN 落件 USING (組) WHERE 残 = 落 AND (NOT coalesce(v ->> '$.summary.selected' > 0, 0) OR v ->> '$.summary.passed' IS NOT v ->> '$.summary.selected');
INSERT INTO 違 SELECT c, n, 2, 0, p || ': summary.selected が ' || coalesce(v ->> '$.summary.selected', 'undefined') FROM 報条 JOIN 落件 USING (組) WHERE 残 <> 落 AND NOT coalesce(v ->> '$.summary.selected' > 0, 0);
INSERT INTO 違 SELECT c, b.n, 3, r.i, b.p || ': ' || coalesce(r.file, 'undefined') || ' が ' || coalesce(r.st, 'undefined') || '(仕分けで、アプリの不具合か保留に分かれていない)'
  FROM 報条 JOIN 落件 b USING (組) JOIN 果 r ON r.組 = b.組 AND r.n = b.n, m WHERE b.残 <> b.落 AND r.kind = 'test' AND r.st IS NOT 'passed' AND NOT coalesce(
    substr(r.file, 1, length(m.場 || '/' || m.s || '-')) = m.場 || '/' || m.s || '-' AND substr(r.file, -7) = '.e2e.ts'
    AND substr(r.file, length(m.場 || '/' || m.s || '-') + 1, length(r.file) - length(m.場 || '/' || m.s || '-') - 7) IN (SELECT id FROM 許), 0);
INSERT INTO 違 SELECT c, n, 4, 0, p || ': run.errors が ' || (v ->> '$."誤りの件数"') || ' 件' FROM 報条 JOIN 落件 USING (組) WHERE v ->> '$."誤りの件数"' > 0;
-- ── 条件 2、4、6: rows ──
CREATE TABLE 元 AS SELECT x.key AS i, x.value ->> '$.ID' AS id, x.value ->> '$."仮"' AS 仮, x.value AS v FROM a, json_each(a.j, '$."元の行"') x;
CREATE TABLE 案 AS SELECT x.key AS n, x.value ->> '$.ID' AS id, x.value ->> '$."元の文"' AS f, x.value ->> '$."直す案"' AS t, x.value ->> '$."根拠"' AS why, x.value ->> '$."承認"' AS ok FROM a, json_each(a.j, '$."案"') x;
CREATE VIEW 実行しない根拠 AS SELECT value AS w FROM json_each('["テストケースの手順を、この e2e の道具ではそのまま行えない","テストケースが画面の URL を決めていない"]');
CREATE TABLE 飛 AS SELECT id FROM 元 WHERE 仮 UNION SELECT value FROM a, json_each(a.j, '$."保留にした行"') WHERE value IN (SELECT id FROM 元)
  UNION SELECT 案.id FROM 案 WHERE EXISTS (SELECT 1 FROM 実行しない根拠 WHERE substr(案.why, 1, length(w)) = w) AND 案.id IN (SELECT id FROM 元);
CREATE TABLE ファ AS SELECT x.key AS n, x.value AS f FROM a, json_each(a.j, '$."ファイル"') x, m
  WHERE substr(x.value, 1, length(m.s) + 1) = m.s || '-' AND substr(x.value, -7) = '.e2e.ts';
CREATE TABLE 行条 AS SELECT value ->> '$[0]' AS c, value ->> '$[1]' AS 組 FROM json_each('[[2,1],[4,2],[6,3]]');
INSERT INTO 読 SELECT c, -1, 0, t FROM 行条, 一覧の誤 WHERE 組 = 3 AND t IS NOT NULL;
INSERT INTO 読 SELECT c, 0, 0, 元誤 FROM 行条, m WHERE 元誤 IS NOT NULL;
INSERT INTO 違 SELECT c, 1, n, 0, id || ': ' || 突道 || ' の表「テストケースの修正の提案」に、承認が「する」の提案がある(designing-black-box-test-cases で元のテストケースの JSON を直して承認し、setting-up-e2e-test-data から実行し直す)'
  FROM 行条, 案, m WHERE ok = 'する';
INSERT INTO 読 SELECT c, 2, 0, 覧誤 FROM 行条, m WHERE 覧誤 IS NOT NULL;
INSERT INTO 読 SELECT c, 3, n, 誤 FROM 行条 JOIN 報 USING (組) WHERE 誤 IS NOT NULL;
CREATE TABLE 行見 AS SELECT c, 組, 元.i, 元.id, m.s || '-' || 元.id || '.e2e.ts' AS 名, m.場 || '/' || m.s || '-' || 元.id || '.e2e.ts' AS 道 FROM 行条, 元, m;
INSERT INTO 違 SELECT c, 4, i, 0, id || ': 実行しない行(' || 突道 || ' の表「テストケースの修正の提案」に、根拠が「' || (SELECT group_concat(w, '」か「') FROM 実行しない根拠)
  || '」で始まる提案を持つ行か、前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行か、テストデータの計画.json の欄「保留にした行」にある行)なのに、' || 道 || ' がある'
  FROM 行見, m WHERE id IN (SELECT id FROM 飛) AND 名 IN (SELECT f FROM ファ);
INSERT INTO 違 SELECT c, 4, i, 0, id || ': ' || 道 || ' がない' FROM 行見 WHERE id NOT IN (SELECT id FROM 飛) AND 名 NOT IN (SELECT f FROM ファ);
CREATE TABLE 私 AS SELECT v.c, v.i, v.id, v.道, (SELECT count(*) FROM 果 r WHERE r.組 = v.組 AND r.kind = 'test' AND r.file = v.道) AS 件,
  (SELECT count(*) FROM 果 r WHERE r.組 = v.組 AND r.kind = 'test' AND r.file = v.道 AND r.st IS NOT 'passed') AS 落, v.組 FROM 行見 v WHERE v.id NOT IN (SELECT id FROM 飛) AND v.名 IN (SELECT f FROM ファ);
INSERT INTO 違 SELECT c, 4, i, 0, id || ': report の中の ' || 道 || ' のテストが 0 件(1 件以上のはず)' FROM 私 WHERE 件 = 0;
INSERT INTO 違 SELECT c, 4, i, 0, id || ': ' || (SELECT group_concat(CASE WHEN 私.件 > 1 THEN coalesce(r.st, 'undefined') || '(' || r.title || ')' ELSE r.st END, '、' ORDER BY r.n, r.i) FROM 果 r WHERE r.組 = 私.組 AND r.kind = 'test' AND r.file = 私.道 AND r.st IS NOT 'passed')
  || '(仕分けで、アプリの不具合か保留に分かれていない)' FROM 私 WHERE 件 > 0 AND 落 > 0 AND id NOT IN (SELECT id FROM 許);
INSERT INTO 違 SELECT c, 5, ファ.n, 0, 場 || '/' || ファ.f || ': テストケースの md にない行のファイル' FROM 行条, ファ, m
  WHERE substr(ファ.f, length(m.s) + 2, length(ファ.f) - length(m.s) - 8) NOT IN (SELECT id FROM 元);
-- ── 条件 7: 仕分け ──
INSERT INTO 読 SELECT 7, 0, 0, j ->> '$."仕分けの読み誤り"' FROM a WHERE j ->> '$."仕分けの読み誤り"' IS NOT NULL;
INSERT INTO 違 SELECT 7, 1, x.key, 0, 仕道 || ': ' || x.value FROM a, m, json_each(a.j, '$."仕分けの形の外れ"') x;
INSERT INTO 読 SELECT 7, 2, 0, j ->> '$."仕分けの表の誤り"' FROM a WHERE j ->> '$."仕分けの表の誤り"' IS NOT NULL;
INSERT INTO 読 SELECT 7, 3, 0, 案誤 FROM m WHERE 案誤 IS NOT NULL;
INSERT INTO 違 SELECT 7, 4, n, 0, 突道 || ': 表「テストケースの修正の提案」の ' || id || ' の行の、元の文か直す案が空' FROM 案, m WHERE 刈る(f) = '' OR 刈る(t) = '';
INSERT INTO 読 SELECT 7, 5, 0, 元誤 FROM m WHERE 元誤 IS NOT NULL;
INSERT INTO 違 SELECT 7, 6, x.key, 0, x.value FROM a, json_each(a.j, '$."保留の行の違反"') x;
CREATE TABLE 票数 AS SELECT k, CASE WHEN 票 REGEXP '^\d+/\d+$' THEN 1 ELSE 0 END AS 形, CAST(substr(票, 1, instr(票, '/') - 1) AS INTEGER) AS y, CAST(substr(票, instr(票, '/') + 1) AS INTEGER) AS n FROM 仕;
CREATE TABLE 点 AS SELECT 仕.*, 票数.形, 票数.y, 票数.n, 分 = '保留(テストケースの修正の提案)' AS 保, 四 REGEXP '確かめる文 外れた$' AS 外,
  EXISTS (SELECT 1 FROM 案 WHERE 案.id = 仕.id AND substr(why, 1, 8) = '判定が割れたまま') AS 割,
  票数.形 AND (2 * 票数.y = 票数.n OR 票数.n < 2) AS 同 FROM 仕 JOIN 票数 USING (k);
INSERT INTO 違 SELECT 7, 7, k, 0, 仕道 || ': ' || id || ': 分類が「' || 分 || '」' FROM 点, m WHERE 分 NOT IN (SELECT c FROM 直す分類 UNION ALL SELECT c FROM 分けた);
INSERT INTO 違 SELECT 7, 7, k, 0, 仕道 || ': ' || id || ': 分類が「' || 分 || '」で、直したかが「' || 直 || '」' FROM 点, m
  WHERE 分 IN (SELECT c FROM 直す分類 UNION ALL SELECT c FROM 分けた) AND 直 IS NOT CASE WHEN 分 IN (SELECT c FROM 直す分類) THEN 'はい' ELSE '不要' END;
INSERT INTO 違 SELECT 7, 7, k, 1, 仕道 || ': ' || id || ': 4 点の点検が「' || 四 || '」' FROM 点, m
  WHERE 四 <> 'なし' AND NOT 四 REGEXP '^操作する人 (通った|外れた|見ていない)、事前データと場面 (通った|外れた|見ていない)、手順のとおり (通った|外れた|見ていない)、確かめる文 (通った|外れた|見ていない)$';
INSERT INTO 違 SELECT 7, 7, k, 2, 仕道 || ': ' || id || ': 判定が「' || 票 || '」' FROM 点, m WHERE 票 <> 'なし' AND NOT (形 AND y <= n AND (n >= 2 OR (保 AND 割)));
INSERT INTO 違 SELECT 7, 7, k, 3, 仕道 || ': ' || id || ': 分類がアプリの不具合で、4 点の点検が「' || 四 || '」、判定が「' || 票 || '」' FROM 点, m
  WHERE 分 = 'アプリの不具合' AND NOT (四 = '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った' AND 形 AND 2 * y > n);
INSERT INTO 違 SELECT 7, 7, k, 4, 仕道 || ': ' || id || ': 判定が「' || 票 || '」で同数のまま、分類が「' || 分 || '」か、' || 突道 || ' の表「テストケースの修正の提案」に、根拠が「判定が割れたまま」で始まるこの ID の行がない'
  FROM 点, m WHERE 同 AND (NOT 保 OR NOT 割);
-- 変える前と後の確かめる文。段 1 は外れたのに「なし」、2 は両方「なし」、3 は形が違う、0 は確かめる
CREATE TABLE 文組 AS SELECT k, x.key AS i, '前' AS 側, x.value ->> '$[0]' AS num, x.value ->> '$[1]' AS 文, x.type = 'null' AS 無, v ->> ('$."前にある"[' || x.key || ']') AS ある FROM 点, json_each(v, '$."前"') x
  UNION ALL SELECT k, x.key, '後', x.value ->> '$[0]', x.value ->> '$[1]', x.type = 'null', v ->> ('$."後にある"[' || x.key || ']') FROM 点, json_each(v, '$."後"') x;
CREATE TABLE 変 AS SELECT k, CASE WHEN 外 AND (前 = 'なし' OR 後 = 'なし') THEN 1 WHEN 前 = 'なし' AND 後 = 'なし' THEN 2
  WHEN 前 = 'なし' OR 後 = 'なし' OR 前 = 後 OR EXISTS (SELECT 1 FROM 文組 g WHERE g.k = 点.k AND g.無) THEN 3 ELSE 0 END AS 段 FROM 点;
INSERT INTO 違 SELECT 7, 7, k, 5, 仕道 || ': ' || id || ': 4 点の点検の確かめる文が「外れた」で、変える前か後の確かめる文が「なし」' FROM 点 JOIN 変 USING (k), m WHERE 段 = 1;
INSERT INTO 違 SELECT 7, 7, k, 5, 仕道 || ': ' || id || ': 変える前の確かめる文が「' || 前 || '」、変えた後の確かめる文が「' || 後 || '」' FROM 点 JOIN 変 USING (k), m WHERE 段 = 3;
INSERT INTO 違 SELECT 7, 7, k, 5, 仕道 || ': ' || id || ': 確かめる文を変えたのに、分類が「' || 分 || '」で、4 点の点検が「' || 四 || '」' FROM 点 JOIN 変 USING (k), m WHERE 段 = 0 AND (分 <> 'コードの誤り' OR NOT 外);
CREATE TABLE 期 AS SELECT k, (SELECT v FROM 元 WHERE 元.id = 点.id ORDER BY i LIMIT 1) AS e FROM 点;
INSERT INTO 違 SELECT 7, 7, g.k, 1000 + (g.側 = '後') * 500 + g.i, 仕道 || ': ' || 点.id || ': 確かめる文の「期待結果 ' || g.num || '」が、テストケースの期待結果の番号にない'
  FROM 文組 g JOIN 変 USING (k) JOIN 点 USING (k) JOIN 期 USING (k), m WHERE 段 = 0 AND NOT EXISTS (SELECT 1 FROM json_each(coalesce(期.e, '{}'), '$."番号"') n WHERE n.value = g.num);
INSERT INTO 違 SELECT 7, 7, g.k, 10000 + g.i * 1000 + q.key, 仕道 || ': ' || 点.id || ': 変えた後の確かめる文「' || g.文 || '」が、期待結果 ' || g.num || ' の「' || q.value || '」を持たない'
  FROM 文組 g JOIN 変 USING (k) JOIN 点 USING (k) JOIN 期 USING (k), m, json_each(coalesce(期.e, '{}'), '$."値"."' || g.num || '"') q WHERE 段 = 0 AND g.側 = '後' AND instr(g.文, q.value) = 0;
-- ID ごとの最後の変更の、変えた後の文が今のテストのファイルにあり、変える前の文がない
CREATE TABLE 末 AS SELECT 点.id, max(点.k) AS k, min(点.k) AS 初 FROM 点 JOIN 変 USING (k) WHERE 段 = 0 GROUP BY 点.id;
INSERT INTO 違 SELECT 7, 8, 初, 0, 仕道 || ': ' || 末.id || ': ' || (点.v ->> '$."ファイル"') || ' を読めない' FROM 末 JOIN 点 USING (k), m WHERE NOT (点.v ->> '$."読める"');
INSERT INTO 違 SELECT 7, 8, 初, 1 + g.i, 仕道 || ': ' || 末.id || ': 変えた後の確かめる文「' || g.文 || '」が ' || (点.v ->> '$."ファイル"') || ' にない'
  FROM 末 JOIN 点 USING (k) JOIN 文組 g USING (k), m WHERE 点.v ->> '$."読める"' AND g.側 = '後' AND NOT g.ある;
INSERT INTO 違 SELECT 7, 8, 初, 10000 + g.i, 仕道 || ': ' || 末.id || ': 変える前の確かめる文「' || g.文 || '」が ' || (点.v ->> '$."ファイル"') || ' に残っている'
  FROM 末 JOIN 点 USING (k) JOIN 文組 g USING (k), m WHERE 点.v ->> '$."読める"' AND g.側 = '前' AND g.ある;
-- コードの誤り、準備の不足、時々落ちるの役割を直さずに終えない
CREATE TABLE 落ち AS SELECT substr(f.file, length(m.場 || '/' || m.s || '-') + 1, length(f.file) - length(m.場 || '/' || m.s || '-') - 7) AS id, f.p, min(f.n) AS n
  FROM (SELECT x.key AS n, x.value ->> '$.file' AS file, x.value ->> '$."パス"' AS p FROM a, json_each(a.j, '$."落ち"') x) f, m
  WHERE substr(f.file, 1, length(m.場 || '/' || m.s || '-')) = m.場 || '/' || m.s || '-' AND substr(f.file, -7) = '.e2e.ts' GROUP BY 1;
INSERT INTO 違 SELECT 7, 9, 回.初, 回.k, 仕道 || ': ' || 回.id || ': 同じ回の行の分類が「' || 回.分 || '」のまま、' || 落ち.p || ' で落ちている' FROM 回 JOIN 落ち USING (id), m WHERE 回.分 IN (SELECT c FROM 直す分類);
-- ── 条件 8: 静的な確かめ ──
INSERT INTO 読 SELECT 8, 0, 0, coalesce(j ->> '$."静的"."行"[0]', '静的な確かめを実行できない') FROM a WHERE j ->> '$."静的"."終了"' IS NULL OR j ->> '$."静的"."終了"' = 2;
INSERT INTO 違 SELECT 8, 1, x.key, 0, x.value FROM a, json_each(a.j, '$."静的"."行"') x WHERE j ->> '$."静的"."終了"' IS NOT 0;
-- ── 条件 9: 秘密の値 ──
INSERT INTO 読 SELECT 9, 0, 0, 道 || ' を読めない(' || 読めない理由(道) || ')' FROM (SELECT 道 FROM 秘_文書 WHERE 在 AND j IS NULL ORDER BY n LIMIT 1), 終_段 WHERE s <> '';
INSERT INTO 違 SELECT 9, 1, 順, 0, 文 FROM 値_外れ, 終_段 WHERE s <> '' AND NOT EXISTS (SELECT 1 FROM 秘_文書 WHERE 在 AND j IS NULL);
INSERT INTO 違 SELECT 9, 2, 順, 0, 道 || ': 秘密の値が ' || 種類 || ' 種類ある' FROM 値_当たり, 終_段 WHERE s <> '' AND 種類 > 0 AND NOT EXISTS (SELECT 1 FROM 秘_文書 WHERE 在 AND j IS NULL);
INSERT INTO 読 SELECT 9, 3, 0, j ->> '$."秘密"."後の誤り"' FROM a WHERE j ->> '$."秘密"."後の誤り"' IS NOT NULL;
-- ── 条件 10: 結果の JSON ──
CREATE TABLE r AS SELECT j -> '$."結果"' AS o FROM a;
INSERT INTO 読 SELECT 10, 0, 0, o ->> '$."読み誤り"' FROM r WHERE o ->> '$."読み誤り"' IS NOT NULL;
INSERT INTO 違 SELECT 10, 1, x.key, 0, (o ->> '$."道"') || ': ' || x.value FROM r, json_each(r.o, '$."外れ"') x;
INSERT INTO 読 SELECT 10, 2, 0, o ->> '$."元の誤り"' FROM r WHERE o ->> '$."元の誤り"' IS NOT NULL;
INSERT INTO 違 SELECT 10, 3, 0, 0, (o ->> '$."道"') || ': 結果の欄のほかの中身が、元のテストケースの JSON と違う' FROM r WHERE o ->> '$."違う"';
INSERT INTO 違 SELECT 10, 4, 0, 0, (o ->> '$."道"') || ': 最上位の欄「テスト環境」が空' FROM r WHERE NOT (o ->> '$."環境がある"');
INSERT INTO 違 SELECT 10, 5, x.key, 0, (o ->> '$."道"') || ': ' || (x.value ->> '$.ID') || ': 結果が ' || (x.value ->> '$."結果"') || ' なのに、実施した環境が空' FROM r, json_each(r.o, '$."行"') x
  WHERE x.value ->> '$."結果"' <> '実行前' AND x.value ->> '$."環境が空"';
-- ── 条件 11: 試しのファイル ──
CREATE TABLE 知(c INTEGER, i INTEGER, t TEXT);
INSERT INTO 読 SELECT 11, 0, 0, j ->> '$."試しの誤り"' FROM a WHERE j ->> '$."試しの誤り"' IS NOT NULL;
INSERT INTO 知 SELECT 11, x.key, '案内: ' || (x.value ->> '$."道"') || ': フォルダは試しのファイルでないので消さない。要らなければ e2e のフォルダの外に移す' FROM a, json_each(a.j, '$."試し"') x WHERE x.value ->> '$."フォルダ"';
INSERT INTO 違 SELECT 11, 1, x.key, 0, (x.value ->> '$."道"') || ': ' || (j ->> '$."決まらない"') FROM a, json_each(a.j, '$."試し"') x WHERE x.value ->> '$."フォルダ"' IS NULL AND x.value ->> '$."持ち主"' IS NULL;
INSERT INTO 違 SELECT 11, 1, x.key, 0, (x.value ->> '$."道"') || ' が残っている' || CASE WHEN substr(x.value ->> '$."道"', -3) = '.ts' THEN '' ELSE '(.ts でないので、このスキルは消さない。e2e のフォルダの外に移す)' END
  FROM a, json_each(a.j, '$."試し"') x, m WHERE x.value ->> '$."持ち主"' = m.s;
-- ── まとめ ──
CREATE TABLE 条 AS SELECT key + 1 AS c, value AS 名 FROM json_each('["all-1 の report","all-1 の rows","all-2 の report","all-2 の rows","single の report","single の rows","仕分け","静的な確かめ","秘密の値","結果の JSON","試しのファイル"]');
CREATE TABLE 止 AS SELECT c, 区, i, t FROM 読 x WHERE NOT EXISTS (SELECT 1 FROM 読 y WHERE y.c = x.c AND (y.区, y.i) < (x.区, x.i));
CREATE TABLE 出違 AS SELECT v.* FROM 違 v LEFT JOIN 止 USING (c) WHERE 止.c IS NULL OR (v.区, v.i) < (止.区, 止.i);
CREATE TABLE 符 AS SELECT c, 名, CASE WHEN c IN (SELECT c FROM 止) THEN 2 WHEN c IN (SELECT c FROM 出違) THEN 1 ELSE 0 END AS v FROM 条;
CREATE TABLE 行(c INTEGER, 段 INTEGER, 区 INTEGER, i INTEGER, k INTEGER, t TEXT);
INSERT INTO 行 SELECT c, 0, 0, i, 0, t FROM 知;
INSERT INTO 行 SELECT c, 1, 区, i, k, t FROM 出違;
INSERT INTO 行 SELECT c, 2, 0, 0, 0, t FROM 止;
INSERT INTO 行 SELECT c, 3, 0, 0, 0, '終わりの条件 ' || 名 || ': 終了コード ' || v FROM 符;
CREATE TABLE 全 AS SELECT max(v) AS 全, (SELECT group_concat(名, '、' ORDER BY c) FROM 符 WHERE v <> 0) AS 悪,
  (SELECT '終わりの条件 ' || 名 || ': ' || 止.t FROM 止 JOIN 条 USING (c) ORDER BY c LIMIT 1) AS 因 FROM 符;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array(t) FROM (SELECT t FROM 行 ORDER BY c, 段, 区, i, k))
  UNION ALL SELECT '終了', CAST(全 AS TEXT) FROM 全
  UNION ALL SELECT '後で中止', CASE WHEN 全 = 0 THEN 'null' ELSE json_object('理由', '終わりの条件 ' || 悪 || ' の終了コードが 0 でない' || CASE WHEN 全 = 2 THEN '(' || 因 || ')' ELSE '' END || '。',
    '次', 'スクリプトの出力の違反の行を見て、テストのファイルかテスト準備の一式を直してから、もう一度依頼する。', '終了', 全) END FROM 全;
