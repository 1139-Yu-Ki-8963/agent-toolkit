-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ check-fix-review.sql
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-fix-review.sql "一時:=<一時フォルダのパス>"(step 3-5)
-- 最後の回の査読の返り値 2 つか、裏取りの返り値を確かめ、裏取りの指示文と 問題.json か、査読/合格.json を書く。終了コード: 0 合格、1 査読の返り値の外れ、2 続けられない、5 裏取りの返り値の外れ、6 問題が残る、7 裏取りが要る、127 形の確かめを動かせない
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES ('一時', '決まり/まとめ.sql/check-fix-review.sql の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/check-fix-review.sql" "一時:=<一時フォルダのパス>" の形で、もう一度実行する。');
CREATE TABLE 止(順 INTEGER, 行 TEXT, 理由 TEXT, 次 TEXT, 終了 INTEGER);
CREATE TABLE 所 AS SELECT t, 道(t, '査読') AS r FROM (SELECT 解く(値) AS t FROM 値 WHERE 名前 = '一時');
-- 回は、名前が数字だけのフォルダのうち、数として最も大きいもの
CREATE TABLE 回 AS SELECT *, 道(r, 字(n)) AS d, 在るか(道(道(r, 字(n)), '裏取りの指示文.md')) AS 裏 FROM (SELECT t, r, max(CAST(value AS INTEGER)) AS n FROM 所, json_each(一覧(r, 0)) WHERE value REGEXP '^[0-9]+$' AND フォルダか(道(r, value))) WHERE n IS NOT NULL;
INSERT INTO 止 SELECT 1, '', r || ' に、査読の回のフォルダがない。', 'step 3-3 の査読から、もう一度実行する。', 2 FROM 所 WHERE NOT EXISTS (SELECT 1 FROM 回);
CREATE TABLE 読(名 TEXT, 道 TEXT, 形 TEXT, 果 TEXT, j TEXT);
CREATE VIEW 読む(名, 道, 形) AS SELECT NULL, NULL, NULL WHERE 0;
CREATE TRIGGER 読み込み INSTEAD OF INSERT ON 読む BEGIN INSERT INTO 読 SELECT NEW.名, NEW.道, NEW.形, 形の外れ(道(値, 'references/' || NEW.形 || '.schema.json'), NEW.道), 読み解く(全文(NEW.道)) FROM 値 WHERE 名前 = 'スキルのフォルダ'; END;
INSERT INTO 読む SELECT v.column1, 道(d, v.column1 || '.json'), v.column2 FROM 回, (VALUES ('材料', '直しの材料', NULL), ('査読-1', '直しの査読', 0), ('査読-2', '直しの査読', 0), ('問題', '直しの問題', 1), ('裏取り', '直しの裏取り', 1)) v WHERE v.column3 IS NULL OR v.column3 = 裏;
CREATE VIEW 良 AS SELECT 名, j FROM 読 WHERE j IS NOT NULL AND 果 ->> 'code' = 0;
CREATE TABLE 頁 AS SELECT f.key AS fi, f.value ->> 'file' AS f, f.value ->> 'after' AS 後の道, 全文(f.value ->> 'after') AS 後, f.value ->> 'diff' AS 差の道, 全文(f.value ->> 'diff') AS 差 FROM 良, 回, json_each(j, '$.files') f WHERE 名 = '材料' AND NOT 裏;
CREATE TABLE 決 AS SELECT j ->> 'design' AS 道, 全文(j ->> 'design') AS 文 FROM 良, 回 WHERE 名 = '材料' AND NOT 裏;
INSERT INTO 止 SELECT 3, '', 道 || ' を読めない。', 'step 3-3 の査読から、もう一度実行する。', 2 FROM (SELECT 道 FROM 決 WHERE 文 IS NULL UNION ALL SELECT iif(後 IS NULL, 後の道, 差の道) FROM 頁 WHERE 後 IS NULL OR 差 IS NULL);
CREATE TABLE 問 AS SELECT 名, p.key AS i, p.value AS p, p.value ->> 'file' AS f, p.value ->> 'kind' AS kind, p.value ->> 'rule' AS rule FROM 良, json_each(j, '$.problems') p WHERE 名 LIKE '査読-_';
-- 引用は、字下げと空の行を除いて比べる。頭 は、つないだ中身での行の始まり。足 は、差分の「+」の行
CREATE TABLE 差の行 AS SELECT *, max(頭) OVER (PARTITION BY fi, 塊) + count(*) FILTER (WHERE 印 IN ('+', ' ')) OVER (PARTITION BY fi, 塊 ORDER BY k) - 1 AS n FROM (SELECT *, count(頭) OVER (PARTITION BY fi ORDER BY k) AS 塊 FROM (SELECT fi, l.key AS k, substr(l.value, 1, 1) AS 印, CAST(全部の語('^@@ -\d+,\d+ \+(\d+),\d+ @@$', l.value) ->> 0 AS INTEGER) AS 頭 FROM 頁, json_each(分ける(差, '\n')) l));
CREATE TABLE 行 AS SELECT *, 1 + sum(length(t) + 1) OVER (PARTITION BY fi ORDER BY n) - length(t) - 1 AS 頭, (fi, n) IN (SELECT fi, n FROM 差の行 WHERE 印 = '+') AS 足 FROM (SELECT fi, l.key + 1 AS n, 刈る(l.value) AS t FROM 頁, json_each(分ける(後, '\r?\n')) l) WHERE t <> '';
CREATE TABLE 引 AS SELECT 名, i, 問.f, (SELECT group_concat(刈る(l.value), char(10) ORDER BY l.key) FROM json_each(分ける(p ->> 'quote', '\r?\n')) l WHERE 刈る(l.value) <> '') AS q FROM 問;
CREATE TABLE 出 AS WITH RECURSIVE 全 AS MATERIALIZED (SELECT fi, group_concat(t, char(10) ORDER BY n) AS s FROM 行 GROUP BY fi), 位(名, i, fi, q, s, x) AS (SELECT 名, i, fi, q, s, instr(s, q) FROM 引 JOIN 頁 USING (f) JOIN 全 USING (fi) WHERE instr(s, q) > 0
  UNION ALL SELECT 名, i, fi, q, s, x + instr(substr(s, x + 1), q) FROM 位 WHERE instr(substr(s, x + 1), q) > 0) SELECT 名, i, EXISTS (SELECT 1 FROM 行 WHERE 行.fi = 位.fi AND 足 AND 頭 >= x AND 頭 + length(t) <= x + length(q)) AS 足 FROM 位;
CREATE TABLE 外れ(名 TEXT, 段 INTEGER, a INTEGER, b INTEGER, 行 TEXT);
INSERT INTO 外れ SELECT 名, 0, 0, 0, iif(全文(道) IS NULL, '返り値のファイル ' || 道 || ' がないか、読めない。直し方: 返す書式の JSON を、このファイルに書く', 'JSON として読めない。直し方: 返す書式の JSON だけを書く') FROM 読 WHERE 形 IN ('直しの査読', '直しの裏取り') AND j IS NULL
  UNION ALL SELECT 名, 0, l.key, 0, l.value FROM 読, json_each(果, '$.lines') l WHERE 形 IN ('直しの査読', '直しの裏取り') AND j IS NOT NULL AND 果 ->> 'code' = 1;
-- 番号とファイルの名前が、材料か 問題.json にあるか
CREATE TABLE 先 AS SELECT 0 AS 種, f AS 値 FROM 頁 UNION ALL SELECT 2, n.value ->> 'number' FROM 良, json_each(j, '$.findings') n WHERE 名 = '材料' UNION ALL SELECT 4, p.value ->> 'id' FROM 良, json_each(j, '$.problems') p WHERE 名 = '問題';
INSERT INTO 外れ SELECT 名, 1 + 種, a, b, 所 || ': 値 ' || 値 || ' が ' || CASE 種 WHEN 2 THEN '材料.json の /findings/*/number' WHEN 4 THEN '問題.json の /problems/*/id' ELSE '材料.json の /files/*/file' END || ' にない。直し方: 値を先の値に直す' FROM (
    SELECT 名, 0 AS 種, f.key AS a, 0 AS b, '/files/' || f.key || '/file' AS 所, f.value ->> 'file' AS 値 FROM 良, json_each(j, '$.files') f WHERE 名 LIKE '査読-_'
    UNION ALL SELECT 名, 1, i, 0, '/problems/' || i || '/file', f FROM 問
    UNION ALL SELECT 名, 2, i, n.key, '/problems/' || i || '/numbers/' || n.key, n.value FROM 問, json_each(p, '$.numbers') n
    UNION ALL SELECT 名, 4, x.key, 0, '/answers/' || x.key || '/id', x.value ->> 'id' FROM 良, json_each(j, '$.answers') x WHERE 名 = '裏取り') WHERE (iif(種 = 1, 0, 種), 値) NOT IN (SELECT 種, 値 FROM 先)
  UNION ALL SELECT 名, 4, i, 0, '/problems/' || i || '/rule: 値 ' || rule || ' が DESIGN.md に語としてない。直し方: 値を DESIGN.md にある番号に直す' FROM 問, 決 WHERE rule IS NOT NULL AND NOT 文 REGEXP ('(?<![A-Za-z0-9_\-])' || 逃がす(rule) || '(?![A-Za-z0-9_\-])')
  UNION ALL SELECT 名, 6, fi, 0, '/files: 材料の files の ' || f || ' を ' || c || ' 回持つ。直し方: ' || f || ' の before と after を全文読み、files に 1 回だけ書く' FROM (SELECT 名, fi, f, (SELECT count(*) FROM json_each(j, '$.files') x WHERE x.value ->> 'file' = f) AS c FROM 良, (SELECT min(fi) AS fi, f FROM 頁 GROUP BY f) WHERE 名 LIKE '査読-_') WHERE c <> 1
  UNION ALL SELECT 名, 7, i, 0, '/problems/' || i || iif(NOT EXISTS (SELECT 1 FROM 出 WHERE 出.名 = 問.名 AND 出.i = 問.i), '/quote: 引用が、' || f || ' の直したあとの中身(after)にない。直し方: after のファイルの行を、字のとおりに写す', '/quote: 引用が、差分(diff)の「+」の行を 1 行も持たない。直し方: 反する文を持つ「+」の行の全文を、頭の「+」を除いて写す。直しが書いた文でない問題は、problems から除く')
    FROM 問 WHERE f IN (SELECT f FROM 頁) AND NOT EXISTS (SELECT 1 FROM 出 WHERE 出.名 = 問.名 AND 出.i = 問.i AND (足 OR kind <> '別の決まりに反する'))
  UNION ALL SELECT 名, 7, i, 1, '/problems/' || i || '/rule: kind が「' || kind || iif(rule IS NULL, '」なのに rule がない。直し方: 反した DESIGN.md の規則の番号を書く', '」なのに rule がある。直し方: rule を消すか、kind を「別の決まりに反する」にする') FROM 問 WHERE (kind = '別の決まりに反する') = (rule IS NULL)
  UNION ALL SELECT 名, 6, 値, 0, '/answers: 問題.json の id ' || 値 || ' の答えを ' || c || ' 件持つ。直し方: id ' || 値 || ' の答えを 1 件だけ書く' FROM (SELECT 名, 値, (SELECT count(*) FROM json_each(j, '$.answers') x WHERE x.value ->> 'id' = 値) AS c FROM 良, 先 WHERE 名 = '裏取り' AND 種 = 4) WHERE c <> 1;
INSERT INTO 止 SELECT 5, group_concat(文, char(10) ORDER BY 名, 段, a, b) || char(10), iif(裏, '裏取りの返り値が、決めた書式か挙げられた問題と合わない(', '査読者の返り値が、決めた書式か材料と合わない(') || count(*) || ' 件。' || そろえ(max(文) FILTER (WHERE 番 = 1)) || ')。', 'もう一度返事をして、直しの査読をやり直す。', iif(裏, 5, 1)
  FROM (SELECT *, 名 || '.json: ' || 行 AS 文, row_number() OVER (ORDER BY 名, 段, a, b) AS 番 FROM 外れ), 回 HAVING count(*) > 0;
-- 「決まらない」は、壊れた直しを書き込まないために、「起きる」と同じに残す
INSERT INTO 止 SELECT 6, group_concat('書き直す: ' || (p ->> 'file') || '(' || 番 || ')は、' || (p ->> 'kind') || ': ' || そろえ(p ->> 'result') || '(直し方: ' || iif(n >= 3, 番 || ' の組をすべての直しの組から除き、unresolved に理由「査読で見つかった問題を直せない」で入れる', そろえ(p ->> 'fix')) || ')', char(10) ORDER BY k) || char(10),
  '直しを書き込むと起きる問題か、起きるかが決まらない問題が残る(' || count(*) || ' 件)。', '標準エラーの「書き直す: 」の行の直し方で、直しの組の json と直しの案.json を書き直し、step 3-2 の確かめから、もう一度実行する。', 6
  FROM (SELECT x.key AS k, x.value AS p, '番号 ' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(x.value, '$.numbers')) AS 番 FROM 良, json_each(j, '$.problems') x WHERE 名 = '問題' AND x.value ->> 'id' NOT IN (SELECT a.value ->> 'id' FROM 良, json_each(j, '$.answers') a WHERE 名 = '裏取り' AND a.value ->> 'answer' = '起きない')), 回 HAVING count(*) > 0;
-- 合格にするのは、直しの案を読み直し、査読した中身と今の中身が同じときだけ
INSERT INTO 読む SELECT '案', 道(t, '直しの案.json'), '直しの案' FROM 回 WHERE NOT EXISTS (SELECT 1 FROM 止) AND NOT EXISTS (SELECT 1 FROM 問);
INSERT INTO 止 SELECT 2, ifnull((SELECT group_concat(value, char(10)) || char(10) FROM json_each(果, '$.lines') WHERE 果 ->> 'code' = 1), ''), CASE WHEN 果 ->> 'code' = 1 THEN 道 || ' の中身が、形のファイル ' || 形 || '.schema.json に合わない(' || json_array_length(果, '$.lines') || ' 件。' || (果 ->> '$.lines[0]') || ')。' WHEN j IS NULL THEN 道 || iif(在るか(道), ' を JSON として読めない。', ' がない。') ELSE '形の確かめを実行できない(' || そろえ(果 ->> '$.lines[0]') || ')。' END,
  iif(果 ->> 'code' = 2 AND j IS NOT NULL, '理由の行が示す原因を除いてから、もう一度返事をする。', 'step 3-3 の査読から、もう一度実行する。'), iif(果 ->> 'code' = 2 AND j IS NOT NULL, 127, 2) FROM 読 WHERE 形 IN ('直しの材料', '直しの問題', '直しの案') AND (j IS NULL OR 果 ->> 'code' <> 0) OR 果 ->> 'code' = 2 AND j IS NOT NULL;
CREATE TABLE 鍵 AS SELECT sha256(json_group_array(json_array(p, ph, e, eh) ORDER BY k)) AS 今, count(*) = count(ph) AND count(*) = count(eh) AS 読めた FROM (SELECT f.key AS k, f.value ->> 'path' AS p, ハッシュ(f.value ->> 'path') AS ph, f.value ->> 'edits' AS e, ハッシュ(f.value ->> 'edits') AS eh FROM 良, json_each(j, '$.files') f WHERE 名 = '案' AND f.value ->> 'status' = '書く') WHERE EXISTS (SELECT 1 FROM 良 WHERE 名 = '案') HAVING EXISTS (SELECT 1 FROM 良 WHERE 名 = '案');
INSERT INTO 止 SELECT 7, '', iif(読めた, '査読のあとに、直しの組か画面のファイルが変わった。', '直しの組か画面のファイルを読めないので、査読した中身と同じかを確かめられない。'), 'step 3-3 の査読から、もう一度実行する。', 2 FROM 鍵, 良 WHERE 名 = '材料' AND (NOT 読めた OR 今 IS NOT j ->> '直し');
-- 裏取りの指示文は、雛形の空欄を 1 回の置き換えで埋める(埋める値が { } を持ってもよいように、分けてからつなぐ)
CREATE TABLE 章 AS SELECT 全部の語('\n## 裏取りの委任の指示文\n[\s\S]*?\n```text\n([\s\S]*?)\n```\n', s) ->> 0 AS 雛形, 刈る(全部の語('\n## 裏取りの返す書式\n([\s\S]*?)(?=\n## |$)', s) ->> 0) AS 書式 FROM (SELECT replace(全文(道(値, 'references/直しの査読.md')), char(13, 10), char(10)) AS s FROM 値 WHERE 名前 = 'スキルのフォルダ');
CREATE TABLE 空欄 AS SELECT e.key AS 名, e.value AS 値 FROM 回, 良, json_each(json_object('作業用のフォルダのパス', 道(d, '作業-裏取り'), '材料のパス', 道(d, '材料.json'), '問題のパス', 道(d, '問題.json'), 'プロジェクトのフォルダ', j ->> 'project', '返り値のパス', 道(d, '裏取り.json'))) e WHERE 良.名 = '材料';
CREATE TABLE 片 AS SELECT x.key AS k, x.value AS 字, x.key % 2 AS 空 FROM 章, json_each(分ける(雛形, '\{([^{}\n]*)\}')) x;
INSERT INTO 止 SELECT 8, '', '裏取りの指示文を作れない(references/直しの査読.md の「裏取りの委任の指示文」か「裏取りの返す書式」の章か空欄が、決めた形と違う)。', 'スキルのフォルダの references/直しの査読.md を確かめてから、もう一度返事をする。', 2 FROM 章 WHERE EXISTS (SELECT 1 FROM 問) AND (雛形 IS NULL OR 書式 IS NULL OR EXISTS (SELECT 1 FROM 片 WHERE 空 AND 字 NOT IN (SELECT 名 FROM 空欄)) OR EXISTS (SELECT 1 FROM 空欄 WHERE 名 NOT IN (SELECT 字 FROM 片 WHERE 空)));
CREATE VIEW 問題 AS SELECT * FROM (SELECT '直しの査読' AS 場所, 行 || '理由: ' || 理由 || char(10) || 'ユーザーが次にすること: ' || 次 AS 理由, NULL AS 直し方, 終了 FROM 止 ORDER BY 順 LIMIT 1);
CREATE VIEW 出す物(名前, 中身) AS SELECT '書く', json_array(json_object('先', 道(r, '合格.json'), 'json', json_object('回', n, '直し', 今), '形', '../references/査読の合格.schema.json', '読み直す', json('true'))) FROM 回, 鍵
  UNION ALL SELECT '表示', json_array('合格: 査読の ' || n || ' 回目で、画面のファイル ' || (SELECT json_array_length(j, '$.files') FROM 良 WHERE 名 = '材料') || ' 件の直しに、起きる問題が残らない(挙がった問題 ' || (SELECT count(*) FROM 先 WHERE 種 = 4) || ' 件)') FROM 回, 鍵
  UNION ALL SELECT '書く', json_array(json_object('先', 道(d, '問題.json'), 'json', json_object('problems', json((SELECT json_group_array(json_patch(json_object('id', id), p) ORDER BY id) FROM (SELECT p, row_number() OVER (ORDER BY 名, i) AS id FROM 問)))), '形', '../references/直しの問題.schema.json', '読み直す', json('true')),
    json_object('先', 道(d, '裏取りの指示文.md'), '読み直す', json('true'), '中身', (SELECT group_concat(iif(空, (SELECT 値 FROM 空欄 WHERE 名 = 字), 字), '' ORDER BY k) FROM 片) || char(10, 10) || '## 返す書式' || char(10, 10) || 書式 || char(10))) FROM 回, 章 WHERE EXISTS (SELECT 1 FROM 問)
  UNION ALL SELECT 'フォルダ', json_array(道(d, '作業-裏取り')) FROM 回 WHERE EXISTS (SELECT 1 FROM 問)
  UNION ALL SELECT '表示', json_array('裏取りの指示文のファイル: ' || 道(d, '裏取りの指示文.md')) FROM 回 WHERE EXISTS (SELECT 1 FROM 問)
  UNION ALL SELECT '終了', '7' WHERE EXISTS (SELECT 1 FROM 問)
  UNION ALL SELECT '書けない', '{"止める": true, "次": "一時フォルダに書けるかを確かめてから、もう一度返事をする。"}';
-- ■ find-project-folder.sql
-- find-project-folder の行(決まり/e2eを動かす.json)の計算。値 argv(引数の並び)、sarif(指摘の一覧の中身)、cwd(作業フォルダ)、abs(プロジェクトのフォルダの絶対パス)のうち、渡された物の分だけ、表「出力」を作る
CREATE VIEW v(名, j) AS SELECT 名前, 中身 FROM 値;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
-- 引数を前から読む。--screen の次の値は画面のパス(空か、ないときは呼び出しの誤り)、ほかは位置の引数
CREATE VIEW 語(i, 種, 語, 待ち) AS
  WITH RECURSIVE s(i, 種, 語, 待ち) AS (
    SELECT -1, NULL, NULL, 0
    UNION ALL SELECT e.key, CASE WHEN s.待ち THEN iif(e.value <> '', '画面', '誤り') WHEN e.value = '--screen' THEN NULL ELSE '位置' END, e.value, NOT s.待ち AND e.value = '--screen'
      FROM s, v, json_each(v.j) e WHERE v.名 = 'argv' AND e.key = s.i + 1)
  SELECT i, 種, 語, 待ち FROM s;
CREATE VIEW 位置(n, 語) AS SELECT row_number() OVER (ORDER BY i) - 1, 語 FROM 語 WHERE 種 = '位置';
INSERT INTO 出力 SELECT 'bad', iif(EXISTS (SELECT 1 FROM 語 WHERE 種 = '誤り') OR (SELECT 待ち FROM 語 ORDER BY i DESC LIMIT 1)
    OR (SELECT count(*) FROM 位置) NOT IN (1, 2) OR ifnull((SELECT 語 FROM 位置 WHERE n = 0), '') = '', 'true', 'false') FROM v WHERE 名 = 'argv';
INSERT INTO 出力 SELECT 'folder', json_quote((SELECT 語 FROM 位置 WHERE n = 0)) FROM v WHERE 名 = 'argv';
INSERT INTO 出力 SELECT 'asked', json_quote((SELECT 語 FROM 位置 WHERE n = 1 AND 取り出し(語, '^\s*([\s\S]*?)\s*$') <> '')) FROM v WHERE 名 = 'argv';
INSERT INTO 出力 SELECT 'screens', (SELECT json_group_array(語 ORDER BY i) FROM 語 WHERE 種 = '画面') FROM v WHERE 名 = 'argv';
-- 指摘の一覧の run の properties「プロジェクトのフォルダ」(前後の空白を除く。空なら null)と「画面」の / で始まる文字列
INSERT INTO 出力 SELECT 'place', json_quote(CASE WHEN json_type(j, '$.runs[0].properties."プロジェクトのフォルダ"') = 'text' THEN nullif(取り出し(j ->> '$.runs[0].properties."プロジェクトのフォルダ"', '^\s*([\s\S]*?)\s*$'), '') END) FROM v WHERE 名 = 'sarif';
INSERT INTO 出力 SELECT 'list', (SELECT json_group_array(e.value ORDER BY e.key) FROM json_each(v.j, '$.runs[0].properties."画面"') e
    WHERE json_type(v.j, '$.runs[0].properties."画面"') = 'array' AND e.type = 'text' AND substr(e.value, 1, 1) = '/') FROM v WHERE 名 = 'sarif';
-- 作業フォルダから親へたどる順の相対パス(. .. ../.. …)。区切りの数より 1 つ多く出せば、根まで届く
INSERT INTO 出力 SELECT 'ups', (WITH RECURSIVE u(k, p) AS (SELECT 0, '.' UNION ALL SELECT k + 1, iif(k = 0, '..', p || '/..') FROM u
      WHERE k < length(j ->> '$') - length(replace(replace(j ->> '$', '/', ''), '\', '')))
    SELECT json_group_array(p ORDER BY k) FROM u) FROM v WHERE 名 = 'cwd';
-- 指摘の一覧のフォルダの引数(folder)の絶対パス
INSERT INTO 出力 SELECT 'dir', json_quote(解く(j ->> '$')) FROM v WHERE 名 = 'folder';
-- プロジェクトのフォルダ(project)を作業フォルダ(at)から解いた絶対パスと、区切りを / にした字
CREATE TABLE 先 AS SELECT つなぐ((SELECT j ->> '$' FROM v WHERE 名 = 'at'), j ->> '$') AS p FROM v WHERE 名 = 'project';
INSERT INTO 出力 SELECT 'abs', json_quote(p) FROM 先;
INSERT INTO 出力 SELECT 'abs2', json_quote(CASE WHEN (SELECT j ->> '$' FROM v WHERE 名 = '区切り') = ';' THEN replace(p, char(92), '/') ELSE p END) FROM 先;
-- プロジェクトのフォルダ(abs)がフォルダか。調べられないときは、誤りの文と場所も返す
INSERT INTO 出力 SELECT 'isdir', フォルダか(j ->> '$', 1) FROM v WHERE 名 = 'abs';
-- ■ make-fix-draft.sql
-- 選んだ指摘から、直しの案の JSON と直しの組の json の下書きを作る(step 3-2)。使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/make-fix-draft.sql 一時:=<一時フォルダのパス> 指摘:=<指摘の一覧のフォルダ> プロジェクト:=<プロジェクトのフォルダ>
-- 値が 1 つに決まる欄を写し、画面のファイルを決められない指摘と、変更のファイルを読めない指摘を unresolved に分ける。下書きの status は「書く」で、実行者が change を直す
-- 次の 2 行の JSON は、書き出す.mjs が、読めるかと形を確かめて、表「ファイル」に入れる(引数の誤りがあるときは読まない)
-- 受け渡し: {"名前": "選んだ", "フォルダ": "一時", "ファイル": "選んだ指摘.json", "形": "選んだ指摘", "次": "step 3-1 から、もう一度返事をする。"}
-- 受け渡し: {"名前": "中身", "フォルダ": "一時", "ファイル": "選んだ指摘の中身.json", "形": "選んだ指摘の中身", "次": "step 3-1 から、もう一度返事をする。"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数の誤り AS SELECT 1 WHERE EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  OR ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') = '' OR ifnull((SELECT 値 FROM 値 WHERE 名前 = '指摘'), '') = '' OR ifnull((SELECT 値 FROM 値 WHERE 名前 = 'プロジェクト'), '') = '';
CREATE VIEW v AS SELECT 道((SELECT 値 FROM 値 WHERE 名前 = '一時'), '.') AS tmp, (SELECT 値 FROM 値 WHERE 名前 = '指摘') AS folder, (SELECT 値 FROM 値 WHERE 名前 = 'プロジェクト') AS project,
  (SELECT 中身 FROM ファイル WHERE 名前 = '選んだ') AS sel, (SELECT 中身 FROM ファイル WHERE 名前 = '中身') AS items;
-- 同じ番号の指摘が 2 件あるときは、後の物を使う
CREATE VIEW 指摘の行(n, x) AS SELECT j.value ->> 'number', j.value FROM v, json_each(v.items) j WHERE j.key = (SELECT max(k.key) FROM json_each(v.items) k WHERE k.value ->> 'number' IS j.value ->> 'number');
CREATE VIEW 直す(i, n, x, full, changes) AS SELECT CAST(j.key AS INTEGER), j.value, p.x, つなぐ(v.project, p.x ->> 'file'), ifnull(v.sel -> ('$.changes."' || j.value || '"'), '[]')
  FROM v, json_each(v.sel, '$.fix') j LEFT JOIN 指摘の行 p ON p.n = j.value;
CREATE VIEW 欠け(o, i, n) AS SELECT 0, i, n FROM 直す WHERE x IS NULL
  UNION ALL SELECT 1, CAST(j.key AS INTEGER), j.value ->> 'number' FROM v, json_each(v.sel, '$.skip') j WHERE NOT EXISTS(SELECT 1 FROM 指摘の行 p WHERE p.n = j.value ->> 'number');
CREATE VIEW 分け(i, n, x, full, changes, 理由) AS SELECT i, n, x, full, changes, CASE
    WHEN ifnull(x ->> 'url', '') <> '' AND 空か(x ->> 'file') THEN 'file が空'
    WHEN ifnull(x ->> 'url', '') <> '' AND x ->> 'kind' IS NOT 'insert' AND (空か(x ->> 'quote') OR 空か(x ->> 'fix_before')) THEN 'quote か fix_before が空'
    WHEN 全文(full) IS NULL THEN CASE WHEN x ->> 'file_guessed' THEN '推し量ったファイルを読めない' ELSE '止める' END
    -- 1 件でも書けない変更があるときに、片方のファイルだけを書き換えないため、指摘ごと外す
    WHEN EXISTS(SELECT 1 FROM json_each(changes) c WHERE 全文(つなぐ((SELECT project FROM v), c.value ->> 'file')) IS NULL) THEN '直す前の文も直した後の文もファイルにない'
  END FROM 直す WHERE x IS NOT NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, 終了 FROM (
    SELECT -2 AS o, '引数' AS 場所, '決まり/まとめ.sql/make-fix-draft.sql の引数が、一時フォルダのパス、指摘の一覧のフォルダ、プロジェクトのフォルダの 3 つでない。' AS 理由,
      'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/make-fix-draft.sql" 一時:="<一時フォルダのパス>" 指摘:="<指摘の一覧のフォルダ>" プロジェクト:="<プロジェクトのフォルダ>" の形で、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 引数の誤り
    UNION ALL SELECT -1, '選んだ指摘' AS 場所, '直す指摘も直さない指摘もない。' AS 理由, '指摘の一覧にある番号か「全部直して」を書いて、もう一度返事をする。' AS 直し方, 1 AS 終了 FROM v WHERE json_array_length(sel, '$.fix') = 0 AND json_array_length(sel, '$.skip') = 0
    UNION ALL SELECT o * 1000000 + i, '選んだ指摘の中身', '選んだ指摘の中身.json に、番号 ' || n || ' の指摘がない。', 'step 3-1 から、もう一度返事をする。', 2 FROM 欠け
    UNION ALL SELECT i, '直すファイル', full || ' を読めない(指摘 ' || n || ')。', 'プロジェクトのフォルダを確かめ、checking-ui-against-design-md で調べ直してから、もう一度返事をする。', 1 FROM 分け WHERE 理由 = '止める'
  ) ORDER BY o;
-- 画面の指摘は URL と写真の中の場所で、コードの指摘はファイル:行で、人が見る場所を指す
CREATE VIEW 外した(i, n, j) AS SELECT i, x ->> 'number', CASE WHEN ifnull(x ->> 'url', '') <> '' AND 理由 <> '直す前の文も直した後の文もファイルにない'
    THEN json_object('number', x -> 'number', 'url', x -> 'url', 'width', json(ifnull(nullif(x -> 'width', 'null'), '[]')), 'where', coalesce(nullif(x ->> 'photo_area', ''), nullif(x ->> 'selector', ''), x ->> 'url'), 'guessed_file', ifnull(nullif(x ->> 'file', ''), 'なし'), 'reason', 理由)
    ELSE json_object('number', x -> 'number', 'url', '', 'width', json('[]'), 'where', (x ->> 'file') || ':' || (x ->> 'line'), 'guessed_file', 'なし', 'reason', 理由) END
  FROM 分け WHERE 理由 IS NOT NULL;
-- 1 件目の直し(s = 0)と、2 件目からの変更(s = 1〜)
CREATE VIEW 足す(o, p, file, guessed, n, edit, line, change) AS
  SELECT i * 1000, full, x ->> 'file', json_type(x, '$.file_guessed') IS 'true', n,
    json_patch('{}', CASE WHEN x ->> 'kind' IS 'insert'
      THEN json_object('numbers', json_array(n), 'kind', 'insert', 'insert_after', json(x -> 'insert_after'), 'after', json(後.a))
      ELSE json_object('numbers', json_array(n), 'kind', 'replace', 'quote', json(x -> 'quote'), 'occurrence', json(x -> 'occurrence'), 'before', json(x -> 'fix_before'), 'after', json(後.a)) END),
    x -> 'line', x -> 'fix_reason'
  FROM 分け JOIN (SELECT i AS k, CASE WHEN json_type(x, '$.fix_after') = 'array' THEN x -> ('$.fix_after[' || (ifnull((SELECT sel ->> ('$.plans."' || n || '"') FROM v), 1) - 1) || ']') ELSE x -> 'fix_after' END AS a FROM 分け) 後 ON 後.k = 分け.i WHERE 理由 IS NULL
  UNION ALL SELECT i * 1000 + 1 + c.key, つなぐ((SELECT project FROM v), c.value ->> 'file'), c.value ->> 'file', 0, n,
    json_patch('{}', json_object('numbers', json_array(n), 'kind', 'replace', 'quote', json(c.value -> 'before'), 'occurrence', json(c.value -> 'occurrence'), 'before', json(c.value -> 'before'), 'after', json(c.value -> 'after'))),
    '0', x -> 'fix_reason'
  FROM 分け, json_each(分け.changes) c WHERE 理由 IS NULL;
CREATE VIEW ファイル順(k, p, file, guessed, editsPath) AS SELECT row_number() OVER (ORDER BY o), p, file, (SELECT max(guessed) FROM 足す b WHERE b.p = a.p), (SELECT tmp FROM v) || '/直しの組-' || row_number() OVER (ORDER BY o) || '.json'
  FROM 足す a WHERE o = (SELECT min(o) FROM 足す b WHERE b.p = a.p);
CREATE VIEW 組(k, j) AS SELECT f.k, json_group_array(json(a.edit) ORDER BY a.o) FROM ファイル順 f JOIN 足す a ON a.p = f.p GROUP BY f.k;
-- 同じファイルに同じ指摘の直しが 2 件あるときも、番号は 1 回だけ入れる
CREATE VIEW 直し(k, o, n, j) AS SELECT f.k, a.o, a.n, json_patch('{}', json_object('number', a.n, 'line', json(a.line), 'change', json(a.change))) FROM ファイル順 f JOIN 足す a ON a.p = f.p WHERE a.o = (SELECT min(o) FROM 足す b WHERE b.p = a.p AND b.n = a.n);
CREATE VIEW 案のファイル(k, j, 表示) AS SELECT k,
    json_object('path', p, 'file', file, 'guessed', json(CASE WHEN guessed THEN 'true' ELSE 'false' END), 'status', '書く', 'edits', editsPath, 'fixes', json((SELECT json_group_array(json(j) ORDER BY o) FROM 直し d WHERE d.k = f.k))),
    json_object('path', p, 'edits', editsPath, 'numbers', json((SELECT json_group_array(n ORDER BY o) FROM 直し d WHERE d.k = f.k)))
  FROM ファイル順 f;
CREATE VIEW 見送りの行(a, b, j) AS SELECT a, b, json_patch('{}', json_object('number', n, 'rule', rule, 'reason', reason)) FROM (
  SELECT CAST(s.key AS INTEGER) AS a, 0 AS b, s.value ->> 'number' AS n, p.x ->> 'rule_id' AS rule, CASE WHEN 空か(s.value ->> 'reason') THEN 'ユーザーの返事に理由がない' ELSE s.value ->> 'reason' END AS reason
    FROM v, json_each(v.sel, '$.skip') s JOIN 指摘の行 p ON p.n = s.value ->> 'number'
  UNION ALL SELECT CAST(s.key AS INTEGER), 1 + r.key, s.value ->> 'number', r.value ->> 'rule_id', CASE WHEN 空か(s.value ->> 'reason') THEN 'ユーザーの返事に理由がない' ELSE s.value ->> 'reason' END
    FROM v, json_each(v.sel, '$.skip') s JOIN 指摘の行 p ON p.n = s.value ->> 'number', json_each(p.x, '$.related_rules') r);
CREATE VIEW 案(j) AS SELECT json_object('folder', 解く(folder), 'project', 解く(project),
    'files', json((SELECT json_group_array(json(j) ORDER BY k) FROM 案のファイル)),
    'unresolved', json((SELECT json_group_array(json(j) ORDER BY i) FROM 外した)),
    'looks', json(ifnull(nullif(sel -> 'looks', 'null'), '{}')),
    'skip', json((SELECT json_group_array(value ->> 'number' ORDER BY key) FROM json_each(sel, '$.skip'))),
    'no_recommended', json(ifnull(nullif(sel -> 'no_recommended', 'null'), '[]')),
    'skip_rows', json((SELECT json_group_array(json(j) ORDER BY a, b) FROM 見送りの行))) FROM v;
CREATE VIEW 書く行(k, j) AS
  SELECT g.k, json_object('先', f.editsPath, 'json', json(g.j), '形', '../references/直しの組.schema.json') FROM 組 g JOIN ファイル順 f ON f.k = g.k
  UNION ALL SELECT 1000000, json_object('先', tmp || '/直しの案.json', 'json', json((SELECT j FROM 案)), '形', '../references/直しの案.schema.json') FROM v;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', (SELECT json_group_array(json(j) ORDER BY k) FROM 書く行)
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} の中身が、形のファイル {形} に合わない({件数} 件。{最初})。', '次', 'もう一度返事をする。', '終了', 2)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', (SELECT tmp FROM v) || ' に書けるかと、ファイルの権限を確かめてから、もう一度返事をする。', '終了', 2)
  UNION ALL SELECT '表示', json_array('' || json_object('直しの案', tmp || '/直しの案.json',
      '直すファイル', json((SELECT json_group_array(json(表示) ORDER BY k) FROM 案のファイル)),
      '画面のファイルを決められない指摘', json((SELECT json_group_array(n ORDER BY i) FROM 外した)))) FROM v;
-- ■ make-fix-review.sql
-- 目的: make-fix-review.mjs が止まる条件と、理由の文、次にすること、終了コードを決める
-- 入力「材料」: 欄を 1 つだけ持つ JSON。欄の名前が調べる場面で、下の問題の行が 1 場面ずつ読む。NUL と片方だけのサロゲートは、呼ぶ側が私用領域の字に替えて渡し、戻す
-- 終了コード: 1 は査読の回が上限を超えた。2 はほかの止まり。127 は形の確かめを動かせない。5 は「書く」のファイルが 0 件(呼ぶ側は、理由の文だけを標準出力に出す)。場所は、理由の行の前に出す行(ないときは NULL)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 材 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
-- 形の外れの行。if と then を持つ形の「must match "then" schema」の行は、直す場所を指さないので除き、同じ行は 1 つにする(除いて 0 行になるときは、除く前の行)
CREATE TABLE 全行 AS SELECT e.key AS i, e.value AS 文 FROM 材, json_each(材.j, '$."形"."外れ".lines') e;
CREATE TABLE 絞った行 AS SELECT min(i) AS i, 文 FROM 全行 WHERE NOT regexp('must match "(?:then|else)" schema', 文) GROUP BY 文;
CREATE VIEW 外れ行 AS SELECT i, 文 FROM 絞った行 UNION ALL SELECT i, 文 FROM 全行 WHERE NOT EXISTS (SELECT 1 FROM 絞った行);
-- 指示文の雛形の空欄の名前と、埋める値の名前
CREATE TABLE 雛形の名 AS SELECT e.key AS i, e.value AS 名 FROM 材, json_each(材.j, '$."空欄"."雛形"') e;
CREATE TABLE 値の名 AS SELECT e.key AS i, e.value AS 名 FROM 材, json_each(材.j, '$."空欄"."値"') e;
CREATE VIEW 合わない AS SELECT
  (SELECT group_concat(名, '、' ORDER BY i) FROM 雛形の名 WHERE 名 NOT IN (SELECT 名 FROM 値の名)) AS 値なし,
  (SELECT group_concat(名, '、' ORDER BY i) FROM 値の名 WHERE 名 NOT IN (SELECT 名 FROM 雛形の名)) AS 空欄なし;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT NULL, 'make-fix-review.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/make-fix-review.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。', 2
    FROM 材 WHERE j ->> '$."引数"."数"' <> 1 OR j ->> '$."引数"."空"' = 1
  UNION ALL SELECT NULL, (j ->> '$."消せない"') || ' を消せない。', '一時フォルダに書けるかを確かめてから、もう一度返事をする。', 2 FROM 材 WHERE j ->> '$."消せない"' IS NOT NULL
  UNION ALL SELECT NULL, (j ->> '$."読めない字"."道"') || ' を読めない。', 'step 3-2 から、もう一度返事をする。', 2 FROM 材 WHERE j -> '$."読めない字"' IS NOT NULL
  -- 形を確かめて読む JSON。読めない、JSON でない、形を確かめられない、形に合わない
  UNION ALL SELECT NULL, (j ->> '$."読めない"."道"') || ' がない。', j ->> '$."読めない"."次"', 2 FROM 材 WHERE j ->> '$."読めない"."符号"' = 'ENOENT'
  UNION ALL SELECT NULL, (j ->> '$."読めない"."道"') || ' を読めない(' || (j ->> '$."読めない"."符号"') || ')。', (j ->> '$."読めない"."道"') || ' の権限と、ファイルであることを確かめてから、もう一度返事をする。', 2
    FROM 材 WHERE j ->> '$."読めない"."符号"' <> 'ENOENT'
  UNION ALL SELECT NULL, (j ->> '$."壊れ"."道"') || ' を JSON として読めない(' || (分ける(j ->> '$."壊れ"."誤り"', char(10)) ->> 0) || ')。', j ->> '$."壊れ"."次"', 2 FROM 材 WHERE j -> '$."壊れ"' IS NOT NULL
  UNION ALL SELECT (SELECT group_concat(文, char(10) ORDER BY i) FROM 全行), (j ->> '$."形"."道"') || ' の形の確かめを実行できない。', '理由の行が示す原因を除いてから、もう一度返事をする。', 127
    FROM 材 WHERE j ->> '$."形"."外れ".code' = 2
  UNION ALL SELECT (SELECT group_concat(文, char(10) ORDER BY i) FROM 外れ行),
      (j ->> '$."形"."道"') || ' の中身が、形のファイル ' || (j ->> '$."形"."名"') || '.schema.json に合わない(' || (SELECT count(*) FROM 外れ行) || ' 件。' || (SELECT 文 FROM 外れ行 ORDER BY i LIMIT 1) || ')。',
      j ->> '$."形"."次"', 2
    FROM 材 WHERE j ->> '$."形"."外れ".code' NOT IN (0, 2) AND EXISTS (SELECT 1 FROM 外れ行)
  -- 査読の回と、材料を作る途中
  UNION ALL SELECT NULL, '書くファイルが 0 件なので、査読の材料を作らない', '', 5 FROM 材 WHERE j ->> '$."書くファイル"' = 0
  UNION ALL SELECT NULL, '直しの査読を ' || (j ->> '$."回"."上限"') || ' 回行っても、査読に合格する直しにならない(画面のファイルは書き換えていない。最後の回に問題が挙がった指摘の番号: '
      || coalesce((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(材.j, '$."回"."番号"')), 'なし') || ')。',
      '理由の行の番号の指摘を直さない番号にして、もう一度返事をする。番号が「なし」のときは、そのままもう一度返事をする。', 1
    FROM 材 WHERE j ->> '$."回"."番"' > j ->> '$."回"."上限"'
  UNION ALL SELECT NULL, (j ->> '$."書けない"') || ' を書けない。', '一時フォルダに書けるかを確かめてから、もう一度返事をする。', 2 FROM 材 WHERE j ->> '$."書けない"' IS NOT NULL
  UNION ALL SELECT NULL, '直しの組か画面のファイルを読めない。', 'step 3-2 から、もう一度返事をする。', 2 FROM 材 WHERE j -> '$."組を読めない"' IS NOT NULL
  UNION ALL SELECT NULL, (j ->> '$."写せない"') || ' を読めないか、一時フォルダに写せない。', 'ファイルの権限と、一時フォルダに書けるかを確かめてから、もう一度返事をする。', 2 FROM 材 WHERE j ->> '$."写せない"' IS NOT NULL
  -- written が false でも、「書く」の組があれば、当てたあとの中身が今と同じだったので、当てられたとする
  UNION ALL SELECT NULL, (j ->> '$."当て"."画面"') || ' に ' || (j ->> '$."当て"."組"') || ' の直しを当てられない(apply-fixes.js の終了コード ' || coalesce(j ->> '$."当て"."終了"', 'null') || ')。', 'step 3-2 から、もう一度返事をする。', 2
    FROM 材 WHERE j -> '$."当て"' IS NOT NULL AND (j ->> '$."当て"."終了"' IS NOT 0 OR j ->> '$."当て"."出力"' IS NOT 1
      OR (j ->> '$."当て"."書いた"' IS NOT 1 AND NOT EXISTS (SELECT 1 FROM json_each(材.j, '$."当て"."状態"') WHERE value = '書く')))
  -- 番号の順で、最初に欠ける指摘を 1 件だけ出す
  UNION ALL SELECT * FROM (SELECT NULL,
      CASE WHEN e.value ->> '$."あり"' = 0 THEN '選んだ指摘の中身.json に、直しの組の番号 ' || (e.value ->> '$."番号"') || ' の指摘がない。'
        ELSE '指摘 ' || (e.value ->> '$."番号"') || ' の案 ' || (e.value ->> '$."案"') || ' の文が、選んだ指摘の中身.json にない。' END,
      'step 3-2 から、もう一度返事をする。', 2
    FROM 材, json_each(材.j, '$."指摘"') e
    -- 案の文がないまま材料にすると、削除の変更に読めるので、止める
    WHERE e.value ->> '$."あり"' = 0 OR e.value ->> '$."型"' <> 'string' ORDER BY e.key LIMIT 1)
  UNION ALL SELECT NULL, (j ->> '$."設計の道"."一覧"') || ' を読めないか、DESIGN.md のパスがない。', 'checking-ui-against-design-md で突き合わせ、指摘の一覧のフォルダを確かめてから、もう一度依頼する。', 2
    FROM 材 WHERE j ->> '$."設計の道"."ある"' = 0
  UNION ALL SELECT NULL, 'DESIGN.md(' || (j ->> '$."設計を読めない"') || ')を読めない。', 'DESIGN.md の場所と権限を確かめてから、もう一度返事をする。', 2 FROM 材 WHERE j ->> '$."設計を読めない"' IS NOT NULL
  -- 写しを作る間に画面のファイルか直しの組が変わると、写しと違う中身の値を材料に書くので、止める
  UNION ALL SELECT NULL, '査読の材料を作る間に、直しの組か画面のファイルが変わった。', 'step 3-2 から、もう一度返事をする。', 2 FROM 材 WHERE j ->> '$."直し"."後"' <> j ->> '$."直し"."前"'
  UNION ALL SELECT NULL, '査読の指示文を作れない(' || (分ける(j ->> '$."指示文の誤り"', char(10)) ->> 0) || ')。', 'スキルのフォルダの references/直しの査読.md を確かめてから、もう一度返事をする。', 2
    FROM 材 WHERE j ->> '$."指示文の誤り"' IS NOT NULL
  -- 指示文の雛形の形。呼ぶ側は、理由の文を例外にする
  UNION ALL SELECT NULL, (j ->> '$."章"."道"') || ' に「## ' || (j ->> '$."章"."名"') || '」の章がない', '', 2 FROM 材 WHERE j ->> '$."章"."ある"' = 0
  UNION ALL SELECT NULL, (j ->> '$."囲み"."道"') || ' の「' || (j ->> '$."囲み"."名"') || '」の章に、text のコードブロックがない', '', 2 FROM 材 WHERE j ->> '$."囲み"."ある"' = 0
  UNION ALL SELECT NULL, (j ->> '$."空欄"."道"') || ' の「' || (j ->> '$."空欄"."名"') || '」の章の空欄が、埋める値と合わない(値のない空欄: ' || coalesce(nullif(値なし, ''), 'なし') || '。空欄のない値: ' || coalesce(nullif(空欄なし, ''), 'なし') || ')', '', 2
    FROM 材, 合わない WHERE j -> '$."空欄"' IS NOT NULL AND (値なし IS NOT NULL OR 空欄なし IS NOT NULL);
-- ■ select-findings.sql
-- 返事か承認から読んだ番号(got)と指摘の一覧(list、results)から、選んだ指摘、直す前の文、選んだ指摘の中身を作る
CREATE VIEW in_(名前, j) AS SELECT 名前, 中身 FROM 値;
CREATE VIEW got AS SELECT j FROM in_ WHERE 名前 = 'got';
CREATE TABLE e AS SELECT CAST(x.key AS INTEGER) AS i, x.value ->> 'number' AS n, x.value AS x FROM json_each((SELECT j FROM in_ WHERE 名前 = 'list')) x
  WHERE ifnull(x.value ->> 'status', '') NOT IN ('直さないと決めた箇所への、別の決まりの指摘', 'なくなった');
CREATE TABLE byn AS SELECT n, x, x ->> 'needs_value' AS need, x ->> 'status' AS status, iif(json_type(x, '$.fix_after') IS 'array', json_array_length(x, '$.fix_after'), NULL) AS plans
  FROM e WHERE i IN (SELECT max(i) FROM e GROUP BY n);
CREATE UNIQUE INDEX by_n ON byn(n);
CREATE TABLE rec AS SELECT n, k FROM (SELECT CAST(r.key AS INTEGER) AS i, r.value ->> '$.properties.number' AS n, r.value ->> '$.properties.勧める案' AS k,
  json_type(r.value, '$.properties.勧める案') AS t FROM json_each((SELECT j FROM in_ WHERE 名前 = 'results')) r) WHERE t = 'integer' GROUP BY n HAVING max(i) >= 0;
CREATE TABLE skip AS SELECT n, reason, o FROM (SELECT s.value ->> '$[0]' AS n, s.value ->> '$[1]' AS reason, CAST(s.key AS INTEGER) AS o FROM got, json_each(got.j, '$.skip') s) GROUP BY n HAVING max(o) >= 0;
CREATE TABLE plans AS SELECT p.key AS k, CAST(p.key AS INTEGER) AS n, p.value AS v FROM got, json_each(got.j, '$.plans') p;
CREATE VIEW vals AS SELECT CAST(p.key AS INTEGER) AS n, p.value AS v, p.type AS t FROM got, json_each(got.j, '$.values') p;
-- asked は返事に番号で書かれた指摘。fix は、それに「全部直して」の指摘を追加し、直さない指摘を除いたもの(o は読んだ順)
CREATE TABLE asked AS SELECT f.value AS n, min(CAST(f.key AS INTEGER)) AS o FROM got, json_each(got.j, '$.fix') f WHERE f.value NOT IN (SELECT n FROM skip) GROUP BY f.value;
CREATE TABLE fix AS SELECT n, min(o) AS o FROM (SELECT n, o FROM asked
  UNION ALL SELECT byn.n, 1000000 + e.i FROM got, e JOIN byn ON byn.n = e.n WHERE got.j ->> 'all' AND ifnull(e.x ->> 'status', '') <> '直さないと決めた' AND ifnull(e.x ->> 'needs_value', '') = ''
    AND e.n NOT IN (SELECT n FROM skip)) GROUP BY n;
CREATE TABLE why(a INTEGER, b INTEGER, t TEXT);
INSERT INTO why SELECT 1, CAST(b.key AS INTEGER), b.value FROM got, json_each(got.j, '$.bad') b;
INSERT INTO why SELECT 2, fix.o, CASE
    WHEN byn.need = '手' AND ((SELECT j FROM in_ WHERE 名前 = 'approved') = 'true' OR fix.n IN (SELECT n FROM asked)) THEN fix.n || ' は、値の決まらない箇所を手で直す指摘なので、番号で頼めない'
    WHEN byn.need = '値' AND v.n IS NULL THEN fix.n || ' は値が要る指摘なので、「' || fix.n || ' は (値) で直して」の形で値を添える'
    WHEN ifnull(byn.need, '') = '' AND v.n IS NOT NULL THEN fix.n || ' は値が要らない指摘なので、値を指定できない'
    WHEN v.n IS NOT NULL AND ifnull(byn.need, '') <> '手' AND NOT (v.t = 'integer' AND v.v >= 1) THEN fix.n || ' の値は 1 以上の整数にする' END
  FROM fix JOIN byn ON byn.n = fix.n LEFT JOIN vals v ON v.n = fix.n;
DELETE FROM why WHERE t IS NULL;
INSERT INTO why SELECT 3, 0, '直す指摘がない。値が要る指摘は「' || n || ' は (値) で直して」の形で値を添える' FROM (SELECT n FROM e WHERE x ->> 'needs_value' = '値' AND ifnull(x ->> 'status', '') <> '直さないと決めた' ORDER BY i LIMIT 1)
  WHERE NOT EXISTS(SELECT 1 FROM fix) AND NOT EXISTS(SELECT 1 FROM skip) AND NOT EXISTS(SELECT 1 FROM why);
-- 選ぶ案。決めてもらう指摘は「案 2 で」か「勧める案で」、案が 2 つ以上の指摘は勧める案か 1
CREATE TABLE auto AS SELECT fix.n, CASE WHEN byn.x ->> 'decision_needed' IS 1 AND got.j ->> 'allPlan' IS NOT NULL THEN got.j ->> 'allPlan'
    WHEN r.k BETWEEN 1 AND byn.plans AND (byn.plans >= 2 OR (byn.x ->> 'decision_needed' IS 1 AND got.j ->> 'useRec')) THEN r.k
    WHEN byn.plans >= 2 OR (byn.x ->> 'decision_needed' IS 1 AND got.j ->> 'useRec') THEN 1 END AS v,
  byn.x ->> 'decision_needed' IS 1 AND got.j ->> 'allPlan' IS NULL AND got.j ->> 'useRec' AND NOT ifnull(r.k BETWEEN 1 AND byn.plans, 0) AS noRec
  FROM got, fix JOIN byn ON byn.n = fix.n LEFT JOIN rec r ON r.n = fix.n WHERE byn.plans IS NOT NULL AND CAST(fix.n AS TEXT) NOT IN (SELECT k FROM plans);
INSERT INTO plans SELECT CAST(n AS TEXT), n, v FROM auto WHERE v IS NOT NULL;
INSERT INTO why SELECT 4, p.n, p.k || ' は案 ' || p.v FROM plans p JOIN byn ON byn.n = p.n JOIN fix ON fix.n = p.n WHERE byn.plans IS NULL OR p.v < 1 OR p.v > byn.plans;
CREATE VIEW unknown AS SELECT n FROM (SELECT n FROM fix UNION SELECT n FROM skip UNION SELECT n FROM plans) WHERE n NOT IN (SELECT n FROM byn) ORDER BY n;
-- 値の要る指摘は、指定された値を案の {値} に入れる。jsx と tsx だけが、数の属性の値を {} で書く
CREATE VIEW fill AS SELECT fix.n, v.v, byn.x, lower(byn.x ->> 'file') AS file FROM fix JOIN byn ON byn.n = fix.n JOIN vals v ON v.n = fix.n;
CREATE TABLE filled AS SELECT f.n, json_set(f.x, '$.user_value', f.v,
    '$.fix_after', CASE WHEN json_type(f.x, '$.fix_after') = 'array' THEN json((SELECT json_group_array(replace(replace(a.value, '={値}', iif(f.file GLOB '*.jsx' OR f.file GLOB '*.tsx', '={' || f.v || '}', '="' || f.v || '"')), '{値}', f.v) ORDER BY a.key) FROM json_each(f.x, '$.fix_after') a))
      ELSE replace(replace(f.x ->> 'fix_after', '={値}', iif(f.file GLOB '*.jsx' OR f.file GLOB '*.tsx', '={' || f.v || '}', '="' || f.v || '"')), '{値}', f.v) END,
    '$.other_changes', json((SELECT json_group_array(json((SELECT json_group_array(json(json_set(c.value, '$.after',
        replace(replace(c.value ->> 'after', '={値}', iif(lower(c.value ->> 'file') GLOB '*.jsx' OR lower(c.value ->> 'file') GLOB '*.tsx', '={' || f.v || '}', '="' || f.v || '"')), '{値}', f.v))) ORDER BY c.key) FROM json_each(g.value) c)) ORDER BY g.key) FROM json_each(f.x, '$.other_changes') g))) AS x
  FROM fill f;
CREATE VIEW blank(c) AS SELECT ' ' || char(9, 10, 11, 12, 13, 160, 12288, 65279);
CREATE TABLE chosen AS SELECT fix.n, ifnull(f.x, byn.x) AS x, iif(byn.x ->> 'weight' IS '直す', 0, 1) AS rank,
    CASE WHEN p.k IS NOT NULL THEN iif(p.v < 1, 1000001, p.v) WHEN r.k BETWEEN 1 AND byn.plans THEN r.k ELSE 1 END - 1 AS k
  FROM fix JOIN byn ON byn.n = fix.n LEFT JOIN filled f ON f.n = fix.n LEFT JOIN plans p ON p.k = CAST(fix.n AS TEXT) LEFT JOIN rec r ON r.n = fix.n;
CREATE VIEW changes AS SELECT n, (SELECT json_group_array(json_object('file', c.value ->> 'file', 'before', c.value ->> 'before', 'occurrence', ifnull(c.value ->> 'occurrence', 1), 'after', c.value ->> 'after') ORDER BY c.key)
    FROM json_each(chosen.x, '$.other_changes[' || k || ']') c) AS j FROM chosen
  WHERE json_type(x, '$.other_changes[' || k || ']') IS 'array' AND json_array_length(x, '$.other_changes[' || k || ']') > 0;
CREATE VIEW looks AS SELECT n, v FROM (SELECT n, CASE WHEN json_type(x, '$.after_look') IS 'array' THEN iif(json_type(x, '$.after_look[' || k || ']') IS 'text', x ->> ('$.after_look[' || k || ']'), NULL)
    WHEN json_type(x, '$.after_look') IS 'text' THEN x ->> 'after_look' END AS v FROM chosen) WHERE v <> '';
CREATE VIEW places AS SELECT n, json_object('line', x ->> 'line', 'line_end', x ->> 'line_end', 'before', x ->> 'fix_before') AS j FROM chosen, blank
  WHERE x ->> 'line_end' > x ->> 'line' AND json_type(x, '$.fix_before') IS 'text' AND trim(x ->> 'fix_before', c) <> '';
CREATE VIEW waiting AS SELECT byn.need, e.n FROM e JOIN byn ON byn.n = e.n AND e.i = (SELECT max(k.i) FROM e k WHERE k.n = e.n)
  WHERE byn.need IN ('値', '手') AND ifnull(byn.status, '') <> '直さないと決めた' AND e.n NOT IN (SELECT n FROM fix) AND e.n NOT IN (SELECT n FROM skip);
CREATE VIEW parts(o, k, v) AS
  SELECT 1, 'fix', (SELECT json_group_array(n ORDER BY rank, n) FROM chosen)
  UNION ALL SELECT 2, 'skip', (SELECT json_group_array(json_object('number', n, 'reason', reason) ORDER BY n) FROM skip)
  UNION ALL SELECT 3, 'plans', (SELECT json_group_object(k, v ORDER BY n) FROM plans WHERE n IN (SELECT n FROM fix))
  UNION ALL SELECT 4, 'no_recommended', (SELECT json_group_array(n ORDER BY n) FROM auto WHERE noRec) FROM got WHERE got.j ->> 'useRec'
  UNION ALL SELECT 5, 'value_needed', json_group_array(n ORDER BY n) FROM waiting WHERE need = '値' HAVING count(*) > 0
  UNION ALL SELECT 6, 'manual_needed', json_group_array(n ORDER BY n) FROM waiting WHERE need = '手' HAVING count(*) > 0
  UNION ALL SELECT 7, 'places', json_group_object(n, json(j) ORDER BY n) FROM places HAVING count(*) > 0
  UNION ALL SELECT 8, 'changes', json_group_object(n, json(j) ORDER BY n) FROM changes HAVING count(*) > 0
  UNION ALL SELECT 9, 'looks', json_group_object(n, v ORDER BY n) FROM looks HAVING count(*) > 0;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'unknown', json_quote(ifnull((SELECT '一覧にない番号: ' || group_concat(n, '、' ORDER BY n) FROM unknown), ''));
INSERT INTO 出力 SELECT 'bad', json_quote(ifnull((SELECT '読み取れない返事: ' || group_concat(t, '、' ORDER BY a, b) FROM why), ''));
INSERT INTO 出力 SELECT 'why', json_quote((SELECT ifnull(group_concat(t, '。' ORDER BY o), '') FROM (SELECT 1 AS o, '一覧にない番号: ' || group_concat(n, '、' ORDER BY n) AS t FROM unknown HAVING count(*) > 0
  UNION ALL SELECT 2, '読み取れない返事: ' || group_concat(t, '、' ORDER BY a, b) FROM why HAVING count(*) > 0)));
INSERT INTO 出力 SELECT 'none', json_quote(NOT EXISTS(SELECT 1 FROM fix) AND NOT EXISTS(SELECT 1 FROM skip));
INSERT INTO 出力 SELECT 'out', json_group_object(k, json(v) ORDER BY o) FROM parts;
INSERT INTO 出力 SELECT 'befores', json_group_object(n, json_object('line', x ->> 'line', 'before', x ->> 'fix_before') ORDER BY n) FROM chosen, blank
  WHERE ifnull(x ->> 'kind', '') <> 'insert' AND json_type(x, '$.fix_before') IS 'text' AND trim(x ->> 'fix_before', c) <> '';
INSERT INTO 出力 SELECT 'contents', json_group_array(json(x) ORDER BY o, a, b) FROM (SELECT 1 AS o, rank AS a, n AS b, x FROM chosen UNION ALL SELECT 2, skip.n, 0, byn.x FROM skip JOIN byn ON byn.n = skip.n);
-- ■ 追加の確かめ.sql
-- 目的: append-skip-list.mjs が追加する件を、直さないと決めた箇所の一覧に書いてよいかの合否と、止まる文と、外れの行を決める。件を作る前の、直しの案が欄 skip_rows を持つかと、指摘の一覧を読めるかと、skip_rows の番号が指摘の一覧にあるかの合否も決める
-- 引数: 材料。欄の確かめでは(道=直しの案のパス、skip_rowsがない)、一覧の確かめでは(一覧=指摘の一覧のパス、読めない、次=次にすること)、番号の確かめでは(一覧=指摘の一覧のパス、番号=[{番号, ある}])、書く前の確かめでは(DESIGN.md のパス、DESIGNがある、形の外れの行、つながりの外れの行、書く前の中身の引用の外れの行、今の中身の引用の外れの行)。つながりと引用の合否は、shared/まとめ.sql/つながり.sql と shared/まとめ.sql/引用.sql が先に決める
-- 終了コード: 2 は、欄がないか、一覧を読めないか、番号が一覧にない。1 は、外れの行が 1 件以上
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 元 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
-- 外れの行は、形、DESIGN.md かつながり、書く前の引用、今の引用の順に並べる
CREATE VIEW 外れ(組, 順, 行) AS
  SELECT 1, key, value FROM 元, json_each(元.j -> '$."形"')
  UNION ALL SELECT 2, 0, '/: DESIGN.md(' || coalesce(j ->> '$."DESIGN"', '指摘の一覧の DESIGN.md のパス') || ')がない。直し方: プロジェクトのフォルダを確かめる' FROM 元 WHERE j ->> '$."DESIGNがある"' = 0
  UNION ALL SELECT 2, key, value FROM 元, json_each(元.j -> '$."つながり"')
  UNION ALL SELECT 3, key, value FROM 元, json_each(元.j -> '$."書く前"')
  UNION ALL SELECT 4, key, value FROM 元, json_each(元.j -> '$."今"');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', (j ->> '$."道"') || ' が、欄「skip_rows」を持たない。', 'step 3-2 から、もう一度返事をする。', 2 FROM 元 WHERE j ->> '$."skip_rowsがない"'
  UNION ALL SELECT '', '指摘の一覧 ' || (j ->> '$."一覧"') || ' を読めないか、JSON として読めない。', j ->> '$."次"', 2 FROM 元 WHERE j ->> '$."読めない"'
  UNION ALL SELECT '', '追加する件が、直さないと決めた箇所の一覧の形かつながりの確かめに外れた(' || count(*) || ' 件)。', '標準エラーの外れの行を確かめ、プロジェクトのフォルダと指摘の一覧が合うかを確かめてから、もう一度返事をする。', 1 FROM 外れ HAVING count(*) > 0
  UNION ALL SELECT '', 文, 'step 3-2 から、もう一度返事をする。', 2 FROM (SELECT '直しの案の skip_rows の番号 ' || (e.value ->> '$."番号"') || ' が、指摘の一覧 ' || (元.j ->> '$."一覧"') || ' にない。' AS 文 FROM 元, json_each(元.j -> '$."番号"') e WHERE e.value ->> '$."ある"' = 0 ORDER BY e.key LIMIT 1);
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(行) FROM (SELECT 行 FROM 外れ ORDER BY 組, 順));
-- ■ 道と版.sql
-- 目的: 決まり/e2eを動かす.json の行 select-findings と find-selection の、パス、承認の返事の小さい計算。渡された物の分だけ、表「出力」に出す
-- 引数(表「値」): arg(指摘の一覧のフォルダの引数)、folder(読めるかを見るフォルダ)、list(直す対象の一覧のパス)、out(選んだ指摘の JSON のパス)、hash(一覧の版を作るファイルのパス)、reply(返事のファイルのパス)
-- 出力: folder。isdir と names。name、dir、dirAt。outDir。version と hashed(版と、読めないときの誤りの文と場所)。sel(返事が欄「承認」を持つ object のときは中身、ほかは null)
-- 2 つ以上の step が使う理由: 引数の違い
CREATE VIEW v(名, p) AS SELECT 名前, 中身 ->> '$' FROM 値;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'folder', json_quote(解く(p)) FROM v WHERE 名 = 'arg';
INSERT INTO 出力 SELECT 'isdir', フォルダか(p) FROM v WHERE 名 = 'folder';
INSERT INTO 出力 SELECT 'names', 一覧(p, 0) FROM v WHERE 名 = 'folder';
CREATE TABLE 版 AS SELECT ハッシュ(p, 1) AS j FROM v WHERE 名 = 'hash';
INSERT INTO 出力 SELECT 'hashed', j FROM 版;
INSERT INTO 出力 SELECT 'version', json_quote(j ->> '$."値"') FROM 版;
INSERT INTO 出力 SELECT 'name', json_quote(名前(p)) FROM v WHERE 名 = 'list';
INSERT INTO 出力 SELECT 'dir', json_quote(親(p)) FROM v WHERE 名 = 'list';
INSERT INTO 出力 SELECT 'dirAt', json_quote(解く(親(p))) FROM v WHERE 名 = 'list';
INSERT INTO 出力 SELECT 'outDir', json_quote(親(p)) FROM v WHERE 名 = 'out';
-- 返事の字は SQL の JSON の関数に通さない(NUL で字が切れず、深い入れ子も同じに読むため、読み解く と 指す で見る)
CREATE TABLE 返事 AS SELECT CASE WHEN JSONの誤り(p) IS NULL THEN 読み解く(全文(p)) END AS t FROM v WHERE 名 = 'reply';
INSERT INTO 出力 SELECT 'sel', CASE WHEN substr(t, 1, 1) = '{' AND 指す(t, '/承認') IS NOT NULL THEN t END FROM 返事;
