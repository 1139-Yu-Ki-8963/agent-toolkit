-- 当日の成果が当日の材料に合うかの決まり。入力: 成果、材料、写し=実行中の会話と読めないファイルの文.json(なくてもよい)
-- 外れがあれば 1、外れがなく決まらない候補があれば 6、どちらもなく成果が 0 件なら 5
-- 案内: {"読めない": "一時フォルダのファイルを確かめてから、もう一度実行する。"}
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('成果'), ('材料');
CREATE TABLE o AS SELECT 中身 v FROM ファイル WHERE 名前 = '成果';
CREATE TABLE 更新 AS SELECT j.value p FROM ファイル, json_each(中身, '$.更新されたファイル') j WHERE 名前 = '材料';
CREATE TABLE 他人 AS SELECT j.value p FROM ファイル, json_each(中身, '$."ほかの人だけがコミットしたファイル"') j WHERE 名前 = '材料';
CREATE TABLE 文のファイル AS SELECT replace(つなぐ(親(パス), n.column1), '\', '/') p, n.column1 n, n.column2 順
  FROM ファイル, (VALUES ('ほかのセッションの発言.json', 1), ('実行中の会話と読めないファイルの文.json', 2)) n WHERE 名前 = '材料';
CREATE TABLE 材料のファイル AS SELECT p FROM 更新 UNION SELECT p FROM 文のファイル;
CREATE TABLE 写し AS SELECT j.key i, j.value ->> '出どころ' s, j.value ->> 'ファイル' f,
  coalesce((SELECT trim(group_concat(x.value, ' ')) FROM json_each(分ける(j.value ->> '文', '\s+')) x), '') t FROM ファイル, json_each(中身, '$.文の一覧') j WHERE 名前 = '写し';
CREATE TABLE 成果 AS SELECT key i, value ->> '番号' n, value ->> '作業した人' who, value ->> '文' t FROM o, json_each(v, '$.成果');
CREATE TABLE 根拠 AS SELECT key i, value ->> '成果の番号' n, value ->> 'ファイル' f, value ->> '引用' q FROM o, json_each(v, '$.根拠');
CREATE TABLE 決まらない AS SELECT key i, value ->> '問い' w, value ->> 'ファイル' f, value ->> '行' l, value ->> '引用' q FROM o, json_each(v, '$."決まらない"');
-- 根拠が、ほかの人だけがコミットしたファイルから来たか。写した文は、引用を持つ件の元のファイルで決める
CREATE TABLE 根拠2 AS SELECT i, n, f, coalesce((SELECT trim(group_concat(x.value, ' ')) FROM json_each(分ける(q, '\s+')) x), '') q,
  substr(f, -length('/実行中の会話と読めないファイルの文.json')) = '/実行中の会話と読めないファイルの文.json' copied FROM 根拠;
CREATE TABLE 他人の根拠 AS SELECT i, n, CASE WHEN copied THEN
    EXISTS(SELECT 1 FROM 写し c WHERE instr(c.t, b.q) > 0) AND NOT EXISTS(SELECT 1 FROM 写し c WHERE instr(c.t, b.q) > 0 AND c.f NOT IN (SELECT p FROM 他人))
  ELSE f IN (SELECT p FROM 他人) END others FROM 根拠2 b;
-- 拡張子のない名前は、普通の語と同じことがあり、正しい文を外れにするので見ない
CREATE TABLE 名 AS SELECT rowid i, 名前(p) x FROM 更新 WHERE instr(名前(p), '.') > 0;
CREATE TABLE 外れ(a INTEGER, b INTEGER, c INTEGER, 理由 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT 1, i, 0, '写し の /文の一覧/' || i || '/ファイル: 出どころが「実行中の会話」なのに、「なし」でない', '「なし」にする' FROM 写し WHERE s = '実行中の会話' AND f IS NOT 'なし';
INSERT INTO 外れ SELECT 1, i, 1, '実行中の会話と読めないファイルの文.json の /文の一覧/' || i || '/ファイル: ' || f || ' が、当日の材料の「更新されたファイル」にない', '「更新されたファイル」のパスを、1 字も変えずに写す'
  FROM 写し WHERE s = '文字で読めないファイル' AND f NOT IN (SELECT p FROM 更新);
UPDATE 外れ SET 理由 = replace(理由, '写し の ', '実行中の会話と読めないファイルの文.json の ') WHERE a = 1;
CREATE TABLE 直し(t TEXT);
INSERT INTO 直し SELECT '「更新されたファイル」のパスか、' || (SELECT group_concat(p, 'か、') FROM (SELECT p FROM 文のファイル ORDER BY 順)) || ' を、1 字も変えずに写す';
INSERT INTO 外れ SELECT 2, i, 0, '/決まらない/' || i || '/ファイル: ' || f || ' が、当日の材料にない', t FROM 決まらない, 直し WHERE f NOT IN (SELECT p FROM 材料のファイル);
INSERT INTO 外れ SELECT 3, i, 0, '/根拠/' || i || '/成果の番号: ' || n || ' が、成果の番号にない', '成果の番号のどれかにする' FROM 根拠 WHERE n NOT IN (SELECT n FROM 成果);
INSERT INTO 外れ SELECT 3, i, 1, '/根拠/' || i || '/ファイル: ' || f || ' が、当日の材料にない', t FROM 根拠, 直し WHERE f NOT IN (SELECT p FROM 材料のファイル);
INSERT INTO 外れ SELECT 4, i, 0, '/成果/' || i || '/番号: ' || n || ' が 2 回ある', '成果ごとに違う番号にする' FROM 成果 s WHERE EXISTS(SELECT 1 FROM 成果 p WHERE p.n = s.n AND p.i < s.i);
INSERT INTO 外れ SELECT 4, i, 1, '/成果/' || i || ': 根拠が 1 件もない', '「根拠」に、この成果の根拠を書く。根拠がなければ、この成果を消す' FROM 成果 WHERE n NOT IN (SELECT n FROM 根拠);
INSERT INTO 外れ SELECT 4, i, 1, '/成果/' || i || '/作業した人: 根拠が、ほかの人だけがコミットしたファイルだけなのに、「ユーザー」になっている', '「判別できない」にする'
  FROM 成果 s WHERE who = 'ユーザー' AND n IN (SELECT n FROM 根拠) AND NOT EXISTS(SELECT 1 FROM 他人の根拠 e WHERE e.n = s.n AND NOT e.others);
INSERT INTO 外れ SELECT 4, i, 2, '/成果/' || i || '/文: 作業の動作で終わっている', '分かったことか決まったことを言う文にする。どちらもなければ、この成果を消す'
  FROM 成果 WHERE t REGEXP '(置いた|置きました|(移|登録|更新|作成|追加|コミット|公開)し(た|ました))(\(.*\))?$';
INSERT INTO 外れ SELECT 4, i, 3, '/成果/' || i || '/文: 「。」で終わっている', '末尾の「。」を消す' FROM 成果 WHERE substr(t, -1) = '。';
INSERT INTO 外れ SELECT 4, s.i, 3 + 名.i, '/成果/' || s.i || '/文: ファイル名 ' || x || ' を持つ', 'ファイル名を、そのファイルが扱う対象の名前に替える' FROM 成果 s, 名 WHERE instr(t, x) > 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT '' 場所, 理由, 直し方, 1 終了, a, b, c FROM 外れ
  UNION ALL SELECT '', '判断の問いに答えられない候補がある(' || group_concat(w || ': ' || f || ':' || l || ': ' || q, '、') || ')',
    '挙がった候補を、成果に入れるか、入れるなら何が分かったか決まったかを、依頼の文に書いてから、もう一度実行する', 6, 9, 0, 0 FROM 決まらない WHERE NOT EXISTS(SELECT 1 FROM 外れ) HAVING count(*) > 0
  UNION ALL SELECT '', '当日のファイルと会話に、調べて分かったことと決まったことが見つからない', '報告したい成果か、成果のファイルがあるフォルダのパスを依頼の文に書いてから、もう一度実行する', 5, 9, 0, 0
    WHERE NOT EXISTS(SELECT 1 FROM 外れ) AND NOT EXISTS(SELECT 1 FROM 決まらない) AND NOT EXISTS(SELECT 1 FROM 成果)
) ORDER BY a, b, c;
