-- 目的: 利用者のファイル secrets/users.env と secrets/generated.env の読み取りと、呼び名を利用者の役割に引く決まり。使う決まりが「-- 先に:」で流す。合否は、使う決まりが決める
-- 場所: 値 e2e(e2e のフォルダ)か、値 リポジトリ の下の e2e。どちらもないときは、いまのフォルダ。値 元(テストケースの JSON)があるときは、呼び名も引く
-- 表 秘_人 と 秘_全員 は ID とパスワードの値を持つ。使う決まりは、その値を理由と出す物に入れない。表 秘_実 と、ビュー 秘_結果 は値を持たない
CREATE TABLE 秘_場 AS SELECT coalesce((SELECT 値 FROM 値 WHERE 名前 = 'e2e'), (SELECT つなぐ(値, 'e2e') FROM 値 WHERE 名前 = 'リポジトリ'), '.') AS 場, coalesce((SELECT 値 FROM 値 WHERE 名前 = '元'), (SELECT nullif(nullif(v.値 ->> k.i, ''), '-') FROM 値 v, 値 c, (SELECT 'accounts' AS 名, 0 AS i UNION ALL SELECT 'verified', 4 UNION ALL SELECT 'prep', 3) k WHERE v.名前 = '引数' AND c.名前 = '確かめ' AND c.値 = k.名 AND NOT (k.名 = 'verified' AND v.値 ->> 1 IS '-'))) AS 元;
CREATE TABLE 秘_文書 AS SELECT n, 道(場, 'secrets/' || f) AS 道, f, 在るか(道(場, 'secrets/' || f)) AS 在, env読む(道(場, 'secrets/' || f)) AS j FROM 秘_場, (SELECT 0 AS n, 'users.env' AS f UNION ALL SELECT 1, 'generated.env');
CREATE TABLE 秘_変数 AS SELECT n, f, e.id AS i, e.key AS 変数, e.value AS 値, e.key REGEXP '^E2E_USER_[A-Za-z0-9_]+_(ID|ROLE|PASSWORD)$' AS 形,
  CASE WHEN substr(e.key, -9) = '_PASSWORD' THEN 'PASSWORD' WHEN substr(e.key, -5) = '_ROLE' THEN 'ROLE' ELSE 'ID' END AS 欄 FROM 秘_文書, json_each(ifnull(j, '{}')) e;
-- 利用者。ファイルの中は <名前> の順。そろう は、3 行に空でない値があること
CREATE TABLE 秘_全員 AS SELECT n, f AS file, 名, replace(lower(名), '_', '-') AS name, max(iif(欄 = 'ID', 値, NULL)) AS id, max(iif(欄 = 'ROLE', 値, NULL)) AS role, max(iif(欄 = 'PASSWORD', 値, NULL)) AS password, count(nullif(値, '')) = 3 AS そろう
  FROM (SELECT *, substr(変数, 10, length(変数) - 10 - length(欄)) AS 名 FROM 秘_変数 WHERE 形) GROUP BY n, 名 ORDER BY n, 名;
-- users.env の利用者のうち 3 行がそろわないものは除く
CREATE TABLE 秘_人 AS SELECT row_number() OVER (ORDER BY n, 名) - 1 AS i, file, 名, name, id, role, password FROM 秘_全員 WHERE n = 1 OR そろう ORDER BY n, 名;

-- テストケースの前提条件の字(test-cases-json.mjs の preconditionText と同じ)。字(道) は、文字列でない値を空とする
CREATE TABLE 秘_元の字 AS SELECT 読み解く(全文(元)) AS j FROM 秘_場;
CREATE TABLE 秘_件 AS SELECT c.key AS i, c.value AS v FROM 秘_元の字, json_each(iif(json_type(j, '$."テストケース"') = 'array', j -> '$."テストケース"', '[]')) c WHERE c.type = 'object';
CREATE TABLE 秘_欄 AS SELECT i, k.o, 刈る(ifnull(iif(json_type(v, k.字) = 'text', v ->> k.字), '')) AS 字,
    ifnull((SELECT group_concat('仮-' || n.value, '、' ORDER BY n.key) FROM json_each(iif(json_type(v, k.仮) = 'array', v -> k.仮, '[]')) n WHERE n.type = 'integer'), '') AS 仮, 刈る(ifnull(iif(json_type(v, '$."前提条件"."開始する画面".URL') = 'text', v ->> '$."前提条件"."開始する画面".URL'), '')) AS url
  FROM 秘_件, (SELECT 0 AS o, '$."前提条件"."実施する利用者"."役割"' AS 字, '$."前提条件"."実施する利用者"."仮の番号"' AS 仮 UNION ALL SELECT 1, '$."前提条件"."開始する画面"."名前"', '$."前提条件"."開始する画面"."仮の番号"' UNION ALL SELECT 2, '$."前提条件"."事前のデータ"."内容"', '$."前提条件"."事前のデータ"."仮の番号"') k;
UPDATE 秘_欄 SET 字 = substr(字, 1, length(字) - 1) WHERE substr(字, -1) = '。';
UPDATE 秘_欄 SET 字 = 字 || '(' || 仮 || ')' WHERE o <> 1 AND 仮 <> '' AND NOT 字 REGEXP '仮-\d+';
UPDATE 秘_欄 SET 字 = 字 || '(' || url || iif(url <> '' AND 仮 <> '', '、', '') || 仮 || ')' WHERE o = 1 AND substr(字, 1, 2) <> 'なし' AND url || 仮 <> '';
CREATE TABLE 秘_前提 AS SELECT i, 'だれ: ' || max(iif(o = 0, 字, NULL)) || '。画面: ' || max(iif(o = 1, 字, NULL)) || '。データ: ' || max(iif(o = 2, 字, NULL)) || '。' AS 前提 FROM 秘_欄 GROUP BY i;

-- 呼び名。前提条件の「だれ: 〜。」を、括弧と鉤括弧の外の「、」で分ける(空の語と「ログインしていない」を除く)
CREATE TABLE 秘_呼び名 AS WITH RECURSIVE w(i, k, 残り, 深さ, 今, 出) AS (
    SELECT i, 0, 全部の語('だれ: ([^。]+)。', 前提) ->> 0 || '、', 0, '', NULL FROM 秘_前提 WHERE 全部の語('だれ: ([^。]+)。', 前提) <> '[]'
    UNION ALL SELECT i, k + 1, substr(残り, 2), 深さ + CASE WHEN instr('(（「', substr(残り, 1, 1)) THEN 1 WHEN instr(')）」', substr(残り, 1, 1)) AND 深さ > 0 THEN -1 ELSE 0 END,
      iif(substr(残り, 1, 1) = '、' AND 深さ = 0, '', 今 || iif(length(残り) = 1, '', substr(残り, 1, 1))), iif(length(残り) = 1 OR substr(残り, 1, 1) = '、' AND 深さ = 0, 今, NULL) FROM w WHERE 残り <> '')
  SELECT row_number() OVER (ORDER BY min(i * 1000000 + k)) - 1 AS i, 刈る(出) AS 名 FROM w WHERE 刈る(出) NOT IN ('', 'ログインしていない') GROUP BY 刈る(出);
-- 「A か B」の呼び名を、括弧と鉤括弧の外の「か」で分けた語(p は 0 から)。p が -1 の行は、呼び名のまま
CREATE TABLE 秘_語 AS WITH RECURSIVE w(i, k, 残り, 深さ, 今, 出) AS (
    SELECT i, 0, 名 || 'か', 0, '', NULL FROM 秘_呼び名
    UNION ALL SELECT i, k + 1, substr(残り, 2), 深さ + CASE WHEN instr('(（「', substr(残り, 1, 1)) THEN 1 WHEN instr(')）」', substr(残り, 1, 1)) AND 深さ > 0 THEN -1 ELSE 0 END,
      iif(substr(残り, 1, 1) = 'か' AND 深さ = 0, '', 今 || iif(length(残り) = 1, '', substr(残り, 1, 1))), iif(length(残り) = 1 OR substr(残り, 1, 1) = 'か' AND 深さ = 0, 今, NULL) FROM w WHERE 残り <> '')
  SELECT i, row_number() OVER (PARTITION BY i ORDER BY k) - 1 AS p, 刈る(出) AS 語 FROM w WHERE 刈る(出) <> '' UNION ALL SELECT i, -1, 名 FROM 秘_呼び名;
-- 呼び名の対応(info/利用者の呼び名.json)。同じ呼び名は、先の行を使う
CREATE TABLE 秘_対応の字 AS SELECT 道, 在るか(道) AS 在, 読み解く(ltrim(全文(道), char(65279))) AS j FROM (SELECT 道(場, 'info/利用者の呼び名.json') AS 道 FROM 秘_場 WHERE 元 IS NOT NULL);
CREATE TABLE 秘_対応 AS SELECT e.key AS i, iif(e.type = 'object' AND json_type(e.value, '$."呼び名"') = 'text', 刈る(e.value ->> '$."呼び名"'), '') AS 名,
    CASE WHEN e.type <> 'object' THEN '[null]' WHEN json_type(e.value, '$."役割"') = 'array' THEN e.value -> '$."役割"' ELSE json_array(json(ifnull(e.value -> '$."役割"', 'null'))) END AS 役ら
  FROM 秘_対応の字, json_each(iif(json_type(j, '$."対応"') = 'array', j -> '$."対応"', '[]')) e;
CREATE TABLE 秘_対応の外れ AS SELECT i FROM 秘_対応 WHERE 名 = '' OR 役ら = '[]' OR EXISTS (SELECT 1 FROM json_each(役ら) WHERE type <> 'text' OR 刈る(value) = '');
CREATE VIEW 秘_対応の誤り(i, 文) AS
  SELECT 0, 道 || ' を JSON として読めない(' || coalesce(読めない理由(道), (SELECT substr(s, 1, instr(s, ')。直し方: ') - 1) FROM (SELECT substr(t, instr(t, ' を読めない(') + 7) AS s FROM (SELECT 形の外れ(道, 道) ->> '$.lines[0]' AS t)))) || ')' FROM 秘_対応の字 WHERE 在 AND j IS NULL
  UNION ALL SELECT 0, 道 || ' に、欄「対応」の配列がない' FROM 秘_対応の字 WHERE 在 AND j IS NOT NULL AND json_type(j, '$."対応"') IS NOT 'array'
  UNION ALL SELECT i, 道 || ': 対応[' || i || '] の欄「呼び名」か欄「役割」が空か文字列でない' FROM 秘_対応の字, 秘_対応の外れ;
CREATE TABLE 秘_対応の役 AS SELECT d.名, r.key AS k, 刈る(r.value) AS 役 FROM (SELECT 名, 役ら, min(i) FROM 秘_対応 WHERE i NOT IN (SELECT i FROM 秘_対応の外れ) GROUP BY 名) d, json_each(役ら) r;
-- 語ごとの引き方。同じ字の _ROLE の利用者がいるときは 1、対応の役割のどれかに利用者がいるときは 2、どちらもないときは 0
CREATE TABLE 秘_引き AS SELECT i, p, 語, CASE WHEN EXISTS (SELECT 1 FROM 秘_人 h WHERE h.role = 語) THEN 1 WHEN EXISTS (SELECT 1 FROM 秘_対応の役 t JOIN 秘_人 h ON h.role = t.役 WHERE t.名 = 語) THEN 2 ELSE 0 END AS 種 FROM 秘_語;
-- 呼び名のままで引けるときはそれを、引けないときは、2 つ以上に分けた語のどれかが引けるときだけ、分けた語を使う
CREATE TABLE 秘_使う AS SELECT q.*, iif(q.p < 0, q.種 > 0, 1) AS 当 FROM 秘_引き q JOIN (SELECT i, max(iif(p < 0, 種, 0)) > 0 AS 直, count(*) > 2 AND max(iif(p >= 0, 種, 0)) > 0 AS 分 FROM 秘_引き GROUP BY i) z USING (i) WHERE iif(z.直 OR NOT z.分, q.p < 0, q.p >= 0);
CREATE TABLE 秘_役割 AS SELECT i, p * 1000 AS o, 語 AS 役, 当 FROM 秘_使う WHERE 種 < 2 UNION ALL SELECT u.i, u.p * 1000 + t.k, t.役, 1 FROM 秘_使う u JOIN 秘_対応の役 t ON t.名 = u.語 WHERE u.種 = 2;

-- 読めないファイルの理由。NULL は、すべて読めた
CREATE VIEW 秘_誤り AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 秘_文書 WHERE 在 AND j IS NULL) THEN (SELECT 読めない理由(道) FROM 秘_文書 WHERE 在 AND j IS NULL ORDER BY n LIMIT 1) WHEN 元 IS NOT NULL AND (SELECT j FROM 秘_元の字) IS NULL THEN '' END AS 符号 FROM 秘_場;

-- 値を持たない事実。行 は「ある」「空」「ない」。長さは、JavaScript の数え方(絵文字は 2)
CREATE TABLE 秘_実 AS SELECT json_object(
    'files', json((SELECT json_group_object(f, json_object('exists', json(iif(在, 'true', 'false')), 'other', (SELECT count(*) FROM 秘_変数 v WHERE v.n = d.n AND NOT 形)) ORDER BY n) FROM 秘_文書 d)),
    '除いた', json((SELECT json_group_array(json_object('key', 名, 'name', name, 'missing', json((SELECT json_group_array('E2E_USER_' || 名 || '_' || c.value ORDER BY c.key) FROM json_each('["ID","ROLE","PASSWORD"]') c WHERE ifnull(CASE c.value WHEN 'ID' THEN h.id WHEN 'ROLE' THEN h.role ELSE h.password END, '') = ''))) ORDER BY 名) FROM 秘_全員 h WHERE n = 0 AND NOT そろう)),
    '人', json((SELECT json_group_array(json_object('file', file, 'key', 名, 'role', role, '行', json_object('ID', CASE WHEN id IS NULL THEN 'ない' WHEN id = '' THEN '空' ELSE 'ある' END, 'ROLE', CASE WHEN role IS NULL THEN 'ない' WHEN role = '' THEN '空' ELSE 'ある' END, 'PASSWORD', CASE WHEN password IS NULL THEN 'ない' WHEN password = '' THEN '空' ELSE 'ある' END),
      '短い', json(iif(ifnull(password, '') <> '' AND length(password) + json_array_length(分ける(password, '[\u{10000}-\u{10FFFF}]')) - 1 < 6, 'true', 'false')), '追加のID', json(iif(substr(id, 1, 4) = 'e2e-', 'true', 'false'))) ORDER BY i) FROM 秘_人))) AS j;
UPDATE 秘_実 SET j = json_set(j, '$."対応の誤り"', json((SELECT json_group_array(文 ORDER BY i) FROM 秘_対応の誤り)), '$."呼び名"', json((SELECT json_group_array(json_object('名', 名, '当たる', json(iif((SELECT max(当) FROM 秘_使う u WHERE u.i = n.i), 'true', 'false')),
      '役割', json((SELECT json_group_array(json_object('role', 役, 'users', json((SELECT json_group_array(h.名 ORDER BY h.i) FROM 秘_人 h WHERE h.role = 役))) ORDER BY o) FROM 秘_役割 r WHERE r.i = n.i)),
      '分けた', json((SELECT json_group_array(語 ORDER BY p) FROM 秘_語 g WHERE g.i = n.i AND p >= 0)), '行', '呼び名の対応が無い: ' || 名 || '。追加する行: { "呼び名": ' || json_quote(名) || ', "役割": "<利用者のファイルの役割の名前>" }') ORDER BY i) FROM 秘_呼び名 n))) WHERE (SELECT 元 FROM 秘_場) IS NOT NULL;
CREATE TABLE 秘_人の表 AS SELECT key AS i, value AS v, value ->> 'file' AS file, value ->> 'key' AS 名, nullif(value ->> 'role', '') AS role, (value ->> 'file') || ' の ' || (value ->> 'key') AS 所, replace(replace(nullif(value ->> 'role', ''), '（', '('), '）', ')') AS 半 FROM 秘_実, json_each(j, '$."人"');
CREATE TABLE 秘_呼の表 AS SELECT key AS i, value AS v, value ->> '名' AS 名, value ->> '当たる' AS 当たる, value ->> '名' REGEXP '仮-\d+' AS 仮, EXISTS (SELECT 1 FROM 秘_人の表 WHERE 半 = replace(replace(value ->> '名', '（', '('), '）', ')')) AS 幅だけ FROM 秘_実, json_each(j, '$."呼び名"');
-- 呼び名ごとの、利用者のいない役割。どの順でも当たらない呼び名は、括弧の幅だけが違う利用者がいるときは分けず、いないときは「A か B」を分けた役割ごとに見る
CREATE TABLE 秘_欠の表 AS SELECT 秘_呼の表.i, 秘_呼の表.名, r.key AS k, r.value ->> 'role' AS 役 FROM 秘_呼の表, json_each(v, '$."役割"') r WHERE NOT 仮 AND 当たる AND json_array_length(r.value, '$.users') = 0
  UNION ALL SELECT i, 名, 0, 名 FROM 秘_呼の表 WHERE NOT 仮 AND NOT 当たる AND 幅だけ
  UNION ALL SELECT 秘_呼の表.i, 秘_呼の表.名, p.key, p.value FROM 秘_呼の表, json_each(v, '$."分けた"') p WHERE NOT 仮 AND NOT 当たる AND NOT 幅だけ;
CREATE TABLE 秘_欠けた役割の表 AS SELECT 役, min(i * 1000 + k) AS 順, (SELECT json_group_array(所 ORDER BY 秘_人の表.i) FROM 秘_人の表 WHERE 半 = replace(replace(役, '（', '('), '）', ')')) AS 近い FROM 秘_欠の表 GROUP BY 役;
CREATE VIEW 秘_不備の表(大, i, 小, 文) AS
  SELECT 0, f.id, 0, f.key || ': E2E_USER_<名前>_ID、_ROLE、_PASSWORD の形でない変数が ' || (f.value ->> 'other') || ' 個' FROM 秘_実, json_each(j, '$.files') f WHERE f.value ->> 'other' > 0
  UNION ALL SELECT 1, i, 0, 所 || ': 名前が英大文字と数字と _ だけの字でない' FROM 秘_人の表 WHERE 名 GLOB '*[^A-Z0-9_]*'
  UNION ALL SELECT 1, i, 1 + (r.key = 'ROLE') + 2 * (r.key = 'PASSWORD'), 所 || ': _' || r.key || iif(r.value = '空', ' の値が空', ' の行がない') FROM 秘_人の表, json_each(v, '$."行"') r WHERE r.value <> 'ある'
  UNION ALL SELECT 1, i, 4, 所 || ': パスワードが 6 字より短い' FROM 秘_人の表 WHERE v ->> '短い'
  UNION ALL SELECT 1, i, 5, 所 || ': 名前が E2E_ で始まらない' FROM 秘_人の表 WHERE file = 'generated.env' AND 名 NOT GLOB 'E2E_*'
  UNION ALL SELECT 1, i, 6, 所 || ': ID が e2e- で始まらない' FROM 秘_人の表 WHERE file = 'generated.env' AND v ->> '$."行".ID' = 'ある' AND NOT v ->> '追加のID'
  UNION ALL SELECT 2, i, 0, 名 || ': users.env と generated.env の両方にある' FROM 秘_人の表 g WHERE file = 'generated.env' AND 名 IN (SELECT 名 FROM 秘_人の表 WHERE file = 'users.env')
  UNION ALL SELECT 3, key, 0, value FROM 秘_実, json_each(j, '$."対応の誤り"');
CREATE VIEW 秘_除いたの表(i, 文) AS SELECT key, '除いた利用者: ' || (value ->> 'key') || '。足りない行: ' || (SELECT group_concat(m.value, '、' ORDER BY m.key) FROM json_each(x.value, '$.missing') m) FROM 秘_実, json_each(j, '$."除いた"') x;
CREATE VIEW 秘_結果(j) AS SELECT CASE WHEN json_type(j, '$."呼び名"') IS NULL THEN o ELSE json_set(o,
    '$.roleUsers', json((SELECT json_group_object(名, json((SELECT json_group_array(u) FROM (SELECT u.value AS u FROM json_each(v, '$."役割"') r, json_each(r.value, '$.users') u GROUP BY u.value ORDER BY min(r.key * 1000 + u.key)))) ORDER BY i) FROM 秘_呼の表 WHERE NOT 仮)),
    '$.missingRoles', json((SELECT json_group_array(役 ORDER BY 順) FROM 秘_欠けた役割の表 WHERE 近い = '[]')),
    '$.missingByName', json((SELECT json_group_object(名, json(足) ORDER BY i) FROM (SELECT i, 名, json_group_array(役 ORDER BY k) AS 足 FROM 秘_欠の表 GROUP BY i))),
    '$.undecidedRoles', json((SELECT json_group_array(名 ORDER BY i) FROM 秘_呼の表 WHERE 仮)),
    '$.widthByRole', json((SELECT json_group_object(役, json(近い) ORDER BY 順) FROM 秘_欠けた役割の表 WHERE 近い <> '[]')),
    '$.unmappedNames', json((SELECT json_group_array(名 ORDER BY i) FROM 秘_呼の表 WHERE NOT 仮 AND NOT 当たる AND NOT 幅だけ)),
    '$.roleMapLines', json((SELECT json_group_array(v ->> '行' ORDER BY i) FROM 秘_呼の表 WHERE NOT 仮 AND NOT 当たる AND NOT 幅だけ))) END
  FROM (SELECT j, json_object(
    'usersFile', iif(j ->> '$.files."users.env".exists', 'ある', 'ない'), 'generatedFile', iif(j ->> '$.files."generated.env".exists', 'ある', 'ない'),
    'users', json((SELECT json_group_array(名 ORDER BY i) FROM 秘_人の表 WHERE file = 'users.env')),
    'roles', json((SELECT json_group_array(role ORDER BY 順) FROM (SELECT role, min(i) AS 順 FROM 秘_人の表 WHERE file = 'users.env' AND role IS NOT NULL GROUP BY role))),
    'generated', json((SELECT json_group_array(名 ORDER BY i) FROM 秘_人の表 WHERE file = 'generated.env')),
    'excluded', json((SELECT json_group_array(文 ORDER BY i) FROM 秘_除いたの表)),
    'problems', json((SELECT json_group_array(文 ORDER BY 大, i, 小) FROM 秘_不備の表))) AS o FROM 秘_実);
