-- 目的: step 6-4 の「準備の検査の結果」の表示を、手順の進め方の値と、info/準備情報.json から作る。表示の行の決まりは assets/手順の進め方/結果の表示.md
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/show-prep-result.sql "一時:=<一時フォルダのパス>" ["<値の名前>:=<値>"]...(後ろの引数は、手順の進め方の値に無い、実行者が持つ値を渡す。値が [ か { で始まるときは JSON として読む。値のファイルは書き換えない)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 場所 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '一時') AS tmp, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS skill;
CREATE VIEW 渡した値 AS SELECT 名前 AS k, 値 AS s, substr(値, 1, 1) IN ('[', '{') AS 解く FROM 値 WHERE 名前 NOT IN ('一時', 'スキルのフォルダ', '余り');
CREATE VIEW 元の字 AS SELECT 全文(tmp || '/手順の進め方の値.json') AS s FROM 場所;
CREATE VIEW 元 AS SELECT CASE WHEN json_valid(s) THEN json(s) END AS j FROM 元の字;
CREATE VIEW 項(k, j) AS
  SELECT e.key, CASE e.type WHEN 'text' THEN json_quote(e.value) WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' WHEN 'null' THEN 'null' ELSE e.value END
    FROM 元, json_each(元.j) e WHERE e.key NOT IN (SELECT k FROM 渡した値)
  UNION ALL SELECT k, CASE WHEN 解く AND json_valid(s) THEN json(s) ELSE json_quote(s) END FROM 渡した値;
CREATE VIEW 全 AS SELECT json_group_object(k, json(j)) AS v FROM 項;
CREATE VIEW 要 AS SELECT v, v ->> 'アプリのリポジトリのパス' AS repo, v ->> '準備の検査のコマンドの終了コード' AS checks,
  ifnull(v ->> 'e2e', rtrim(v ->> 'アプリのリポジトリのパス', '/') || '/e2e') AS e2e FROM 全;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT * FROM (
    SELECT '引数' AS a, 'show-prep-result.mjs の引数が足りない' AS b, '"一時:=<一時フォルダのパス>" を渡して、もう一度実行する。' AS c, 2 AS d FROM 場所 WHERE ifnull(tmp, '') = ''
    UNION ALL SELECT '値', tmp || '/手順の進め方の値.json を読めない', '手順の進め方の next.mjs を step 6-1 まで実行してから、もう一度実行する。', 2 FROM 場所, 元 WHERE ifnull(tmp, '') <> '' AND j IS NULL
    UNION ALL SELECT '引数', '引数 ' || 値 || ' を読めない', '<値の名前>:=<値> の形で渡す。', 2 FROM 値 WHERE 名前 = '余り'
    UNION ALL SELECT '引数', k || ' の値が [ か { で始まるのに、JSON として読めない', '"' || k || ':=<JSON>" の形で渡し直す。', 2 FROM 渡した値 WHERE 解く AND NOT json_valid(s)
    UNION ALL SELECT '値', '手順の進め方の値に、アプリのリポジトリのパスか、準備の検査のコマンドの終了コードがない', '手順の進め方の next.mjs で step 6-1 を実行してから、もう一度実行する。', 2 FROM 要, 元 WHERE 元.j IS NOT NULL AND (ifnull(repo, '') = '' OR ifnull(checks, '') = '')
  );
-- 値が配列なら要素、ほかの空でない値は 1 件の並びとして読む欄
CREATE VIEW 並びの元(組, j, t) AS
  SELECT '確かめ', v -> '$."準備の検査のコマンドの終了コード"."checks"', json_type(v, '$."準備の検査のコマンドの終了コード"."checks"') FROM 全
  UNION ALL SELECT '部品', 準備 -> '$."プロジェクトが持つ部品"', json_type(準備, '$."プロジェクトが持つ部品"') FROM (SELECT CASE WHEN json_valid(s) THEN s ELSE '{}' END AS 準備 FROM (SELECT 全文(e2e || '/info/準備情報.json') AS s FROM 要))
  UNION ALL SELECT '雛形', v -> '$."雛形から書いた準備のファイルの結果"."templateNewer"', json_type(v, '$."雛形から書いた準備のファイルの結果"."templateNewer"') FROM 全
  UNION ALL SELECT '除いた', v -> '$."利用者の確かめの結果"."excluded"', json_type(v, '$."利用者の確かめの結果"."excluded"') FROM 全
  UNION ALL SELECT '直し', v -> '$."利用者の確かめの結果"."problems"', json_type(v, '$."利用者の確かめの結果"."problems"') FROM 全
  UNION ALL SELECT '呼び名', v -> '$."利用者の確かめの結果"."roleMapLines"', json_type(v, '$."利用者の確かめの結果"."roleMapLines"') FROM 全
  UNION ALL SELECT '手順', v -> '$."前の形の一式の移す手順"."移す手順"', json_type(v, '$."前の形の一式の移す手順"."移す手順"') FROM 全
  UNION ALL SELECT '伏せ', v -> '$."伏せ漏れ"', json_type(v, '$."伏せ漏れ"') FROM 全;
CREATE VIEW 並び(組, i, s, j) AS
  SELECT b.組, CAST(e.key AS INTEGER), CASE e.type WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE e.value END, CASE WHEN e.type = 'object' THEN e.value END
    FROM 並びの元 b, json_each(b.j) e WHERE b.t = 'array'
  UNION ALL SELECT 組, 0, j ->> '$', CASE WHEN t = 'object' THEN j END FROM 並びの元 WHERE t = 'object' OR (t = 'text' AND j ->> '$' <> '') OR t = 'true' OR (t IN ('integer', 'real') AND j ->> '$' <> 0);
-- 書いたファイルとフォルダは、「書く先の比べた結果」で「この実行で書いた」の印を持つパス。SKILL.md の step が書いたパスは、「書く先の比べた結果に加える」で受ける
CREATE VIEW 比べた(p, 順, 印) AS
  SELECT e.key, e.id, CASE e.type WHEN 'object' THEN ifnull(e.value ->> 'この実行で書いた', 0) NOT IN (0, '') ELSE 0 END FROM 全, json_each(全.v, '$."書く先の比べた結果"') e;
CREATE VIEW 加える(p, 順, 印) AS
  SELECT e.key, e.id, e.value = 'この実行で書いた' FROM 全, json_each(全.v, '$."書く先の比べた結果に加える"') e;
CREATE VIEW 書いた(組, 順, p) AS
  SELECT 0, 順, p FROM 比べた WHERE 印 OR p IN (SELECT p FROM 加える WHERE 印)
  UNION ALL SELECT 1, 順, p FROM 加える WHERE 印 AND p NOT IN (SELECT p FROM 比べた);
CREATE VIEW 雛形の行(i, n, s) AS SELECT x.i, CAST(l.key AS INTEGER), l.value FROM 並び x, json_each(x.j, '$."lines"') l WHERE x.組 = '雛形';
CREATE VIEW 除いた(i, 全部, 後) AS SELECT i, s, CASE WHEN instr(s, '除いた利用者: ') > 0 THEN substr(s, instr(s, '除いた利用者: ') + length('除いた利用者: ')) END FROM 並び WHERE 組 = '除いた';
CREATE VIEW 除いた分け AS SELECT *, instr(substr(後, 2), '。足りない行: ') AS n FROM 除いた;
CREATE VIEW 除いた行(i, 名, 足りない) AS
  SELECT i, CASE WHEN n > 0 AND length(substr(後, n + 1 + length('。足りない行: '))) > 0 THEN substr(後, 1, n) ELSE 全部 END,
    CASE WHEN n > 0 AND length(substr(後, n + 1 + length('。足りない行: '))) > 0 THEN substr(後, n + 1 + length('。足りない行: ')) ELSE '足りない行' END
  FROM 除いた分け;
CREATE VIEW 古い名前(f) AS SELECT value ->> 'from' FROM 場所, json_each(全文(skill || '/assets/e2e-layout.json'), '$."renamed"');
CREATE VIEW 注記 AS SELECT j ->> '名前を変えたファイルの移す手順の注記' AS 名前を変えた, j ->> '前の形のファイルの移す手順の注記' AS 前の形, j ->> '工程と元のJSONを受け取る' AS 工程を受け取る FROM (SELECT 全文(skill || '/assets/共通のスクリプトの値.json') AS j FROM 場所);
CREATE VIEW 手順の字(i, 文) AS
  SELECT i, CASE WHEN substr(s, 1, 5) = '移す手順:' THEN ltrim(substr(s, 6), char(32, 9, 10, 13, 12288)) ELSE s END FROM 並び WHERE 組 = '手順';
CREATE VIEW 手順の行(i, 文, 古い) AS SELECT i, 文, substr(文, 1, instr(文 || ' を ', ' を ') - 1) IN (SELECT f FROM 古い名前) FROM 手順の字;
-- 保留にした行は、テストデータの計画の欄「保留にした行」から出す。工程が決まらないときと、工程を受け取らないスキルは、出さない
CREATE VIEW 工程 AS SELECT ifnull(nullif(v ->> '工程', ''), CASE WHEN json_valid(t) THEN t ->> '工程' END) AS 名 FROM 全, (SELECT 全文(tmp || '/調べた結果.json') AS t FROM 場所);
CREATE VIEW 計画 AS SELECT CASE WHEN json_valid(s) THEN s ELSE '{}' END AS j FROM (SELECT 全文(e2e || '/cases/' || 名 || '/テストデータの計画.json') AS s FROM 要, 工程, 注記 WHERE 工程を受け取る AND 名 <> '');
CREATE VIEW 保留の元(i, id, 理由) AS SELECT CAST(e.key AS INTEGER), 刈る(e.value ->> 'ID'), 刈る(e.value ->> '理由') FROM 計画, json_each(計画.j, '$."保留にした行"') e
  WHERE e.type = 'object' AND json_type(e.value, '$."ID"') = 'text' AND json_type(e.value, '$."理由"') = 'text';
CREATE VIEW 保留(i, id, 理由) AS SELECT i, id, 理由 FROM 保留の元 a WHERE id <> '' AND 理由 <> '' AND i = (SELECT min(i) FROM 保留の元 b WHERE b.id = a.id AND b.理由 <> '');
CREATE VIEW 行(a, i, j, s) AS
  SELECT 0, 0, 0, '準備の検査の結果'
  UNION ALL SELECT 1, 0, 0, '- 書いたファイルとフォルダ: ' || ifnull((SELECT group_concat(p, '、' ORDER BY 組, 順) FROM 書いた), 'なし')
  UNION ALL SELECT 2, 0, 0, '- 準備の検査: ' || ifnull((SELECT group_concat(ifnull(j ->> 'name', 'undefined') || ' ' || ifnull(j ->> 'exitCode', CASE json_type(j, '$.exitCode') WHEN 'null' THEN 'null' ELSE 'undefined' END), '、' ORDER BY i) FROM 並び WHERE 組 = '確かめ'), '')
  UNION ALL SELECT 3, i, 0, '- プロジェクトが持つ部品: ' || ifnull(j ->> 'file', 'undefined') || '(雛形 ' || ifnull(j ->> 'template', 'undefined') || ' ' || ifnull(j ->> 'version', 'undefined') || '。' || ifnull(j ->> 'wrote', 'undefined') || '。最後に確かめた結果: ' || ifnull(j ->> 'lastCheck', 'undefined') || ')' FROM 並び WHERE 組 = '部品'
  UNION ALL SELECT 4, x.i, 0, '- 雛形の直す提案: ' || CASE WHEN substr(h, 1, 7) = '雛形が新しい:' THEN ltrim(substr(h, 8), char(32, 9, 10, 13, 12288)) ELSE h END
      || '(このスキルは上書きしない。+ の行を、改造を残して入れる提案: + ' || (SELECT count(*) FROM 雛形の行 l WHERE l.i = x.i AND l.n > 0 AND substr(l.s, 1, 1) = '+') || ' 行、- ' || (SELECT count(*) FROM 雛形の行 l WHERE l.i = x.i AND l.n > 0 AND substr(l.s, 1, 1) = '-') || ' 行)'
    FROM (SELECT i, ifnull((SELECT s FROM 雛形の行 l WHERE l.i = y.i AND l.n = 0), ifnull(j ->> 'file', '')) AS h FROM 並び y WHERE 組 = '雛形') x
  UNION ALL SELECT 5, 0, CAST(l.key AS INTEGER), '- プロジェクトが用意するもの: ' || ltrim(substr(l.value, length('用意してもらうもの:') + 1), char(32, 9, 13, 12288)) || '(スキルでは越えられないので、ユーザーが用意してから、このスキルをもう一度呼ぶ)'
    FROM 全, json_each(分ける(v ->> '利用者の追加の仕方の返り値', '\n')) l
    WHERE substr(l.value, 1, length('用意してもらうもの:')) = '用意してもらうもの:' AND EXISTS(SELECT 1 FROM 全, json_each(分ける(v ->> '利用者の追加の仕方の返り値', '\n')) m WHERE substr(m.value, 1, length('結果: 越えられない')) = '結果: 越えられない')
  UNION ALL SELECT 6, i, 0, '- 除いた利用者: ' || 名 || '(3 行がそろわないので、このスキルは使わない。ユーザーが、' || e2e || '/secrets/users.env に、' || 足りない || 'を追加し、_ROLE をテストケースの「だれ:」の呼び名にしてから、このスキルをもう一度呼ぶ。パスワードは 6 字以上にする。値は、このスキルに見せない)' FROM 除いた行, 要
  UNION ALL SELECT 7, o, i, '- users.env の直し方: ' || prob || '(ユーザーが、' || e2e || '/secrets/users.env を、利用者ごとに E2E_USER_<名前>_ID、E2E_USER_<名前>_ROLE、E2E_USER_<名前>_PASSWORD の 3 行の形に直し、_ROLE をテストケースの「だれ:」の呼び名にしてから、このスキルをもう一度呼ぶ。パスワードは 6 字以上にする)'
    FROM (SELECT 0 AS o, 0 AS i, 'secrets/users.env がない' AS prob FROM 全 WHERE v ->> '$."利用者の確かめの結果"."usersFile"' = 'ない' UNION ALL SELECT 1, i, s FROM 並び WHERE 組 = '直し'), 要
  UNION ALL SELECT 8, i, 0, '- 移す手順: ' || 文 || '(' || 名前を変えた || ')' FROM 手順の行, 注記, 全 WHERE 古い AND v ->> '$."前の形の一式の移す手順"."古い名前のファイル"' = 'ある'
  UNION ALL SELECT 9, i, 0, '- 移す手順: ' || 文 || '(' || 前の形 || ')' FROM 手順の行, 注記, 全 WHERE NOT 古い AND v ->> '$."前の形の一式の移す手順"."前の形の一式"' = 'ある'
  UNION ALL SELECT 10, 0, 0, '- 前のパスワードのファイル: リポジトリの外に置いた前のパスワードのファイル(1 行に 1 つ `E2E_USER_<名前>_PASSWORD=<値>`)があるときは、ユーザーが、利用者ごとに `_ID`、`_ROLE`、`_PASSWORD` の 3 行の形に書き直して ' || e2e || '/secrets/users.env に置く(このスキルは、そのファイルを読まず、動かさない)' FROM 全, 要 WHERE 全.v ->> '$."前の形の一式の移す手順"."前の形の一式"' = 'ある'
  UNION ALL SELECT 11, i, 0, '- 呼び名の対応が無い: ' || s || '(ユーザーが、' || e2e || '/info/利用者の呼び名.json の欄「対応」に、この行を追加してから、このスキルをもう一度呼ぶ。このファイルはプロジェクトが持つので、このスキルは書かない)' FROM 並び, 要 WHERE 組 = '呼び名'
  UNION ALL SELECT 12, i, 0, '- 保留にした行: ' || id || '(' || 理由 || ')' FROM 保留
  UNION ALL SELECT 13, i, 0, '- 伏せ漏れ: ' || CASE WHEN substr(s, 1, 5) = '伏せ漏れ:' THEN ltrim(substr(s, 6), char(32, 9, 10, 13, 12288)) ELSE s END FROM 並び WHERE 組 = '伏せ'
  UNION ALL SELECT 14, 0, 0, '- 次に使うスキル: テストケースの JSON ができたら、テストケースの JSON のパスとアプリのリポジトリのパス ' || repo || ' を添えて、setting-up-e2e-test-data を呼ぶ(場所のファイル、テストデータの計画、突き合わせ、行ごとの準備の確かめを作り、準備情報に requiredData と caseScreens の行を追加して、E2E テスト準備情報を作り直す)' FROM 要;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array((SELECT group_concat(s, char(10) ORDER BY a, i, j) FROM 行));
