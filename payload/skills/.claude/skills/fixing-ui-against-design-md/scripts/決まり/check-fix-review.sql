-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/check-fix-review.sql "一時:=<一時フォルダのパス>"(step 3-5)
-- 最後の回の査読の返り値 2 つか、裏取りの返り値を確かめ、裏取りの指示文と 問題.json か、査読/合格.json を書く。終了コード: 0 合格、1 査読の返り値の外れ、2 続けられない、5 裏取りの返り値の外れ、6 問題が残る、7 裏取りが要る、127 形の確かめを動かせない
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES ('一時', '決まり/check-fix-review.sql の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/check-fix-review.sql" "一時:=<一時フォルダのパス>" の形で、もう一度実行する。');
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
