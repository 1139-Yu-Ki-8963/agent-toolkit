-- この定義のファイルがファイル名だけのときに、作業フォルダの下から同じ名前のファイルを探し、使う定義のパスを決める(.git と node_modules は探さない)
-- 使い方(作業フォルダで実行する): node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/find-definition.sql すること:=<確かめる|新しく作る|直す|画面を作り直す> 定義:=<この定義のファイル>
-- 終了: 0 は決まった(同じ名前が 1 件もないときと、新しく作るときは、渡された値のまま)。2 は引数の誤りか、フォルダを読めない。5 は同じ名前の定義が 2 件以上あり、決まらない
-- 読めないフォルダ: {"終了": 2, "理由": "作業フォルダの下を探せない({コード}: {道})", "次": "この定義のファイルを、フォルダを含むパスで書いて、もう一度依頼する"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数(すること, 定義) AS SELECT a.値, b.値 FROM 値 a, 値 b
  WHERE a.名前 = 'すること' AND b.名前 = '定義' AND a.値 IN ('確かめる', '新しく作る', '直す', '画面を作り直す') AND b.値 <> ''
    AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
-- 区切りの字を持つ指定は、フォルダまで決まっているので、探さない。新しく作るときは、渡された場所に作るので、探さない
CREATE VIEW 当たり(f) AS
  WITH RECURSIVE t(道, 相対, 深い) AS (
    SELECT 解く('.'), '', 1 FROM 引数 WHERE すること <> '新しく作る' AND instr(定義, '/') = 0 AND instr(定義, '\') = 0
    UNION ALL SELECT つなぐ(t.道, j.value), iif(t.相対 = '', '', t.相対 || '/') || j.value, フォルダか(つなぐ(t.道, j.value)) AND NOT リンクか(つなぐ(t.道, j.value))
      FROM t, json_each(一覧(t.道, 0)) j WHERE t.深い AND j.value NOT IN ('.git', 'node_modules'))
  -- macOS の名前は、濁点を分けた形で返ることがあるので、そろえてから比べる
  SELECT 相対 FROM t, 引数 WHERE NOT 深い AND NFC(名前(道)) = NFC(定義);
-- 2 件以上のとき、作業フォルダの直下の候補は、選んだあとにもう一度探さないように、./ を付ける
CREATE VIEW 候補(順, p) AS SELECT f, iif(instr(f, '/'), f, './' || f) FROM 当たり;
CREATE VIEW 決(f) AS SELECT COALESCE((SELECT f FROM 当たり), 定義) FROM 引数 WHERE (SELECT count(*) FROM 当たり) <= 1;
-- 定義のフォルダは、作業フォルダからの相対パス。同じ先頭の段を飛ばし、残りの作業フォルダの段の数だけ .. を置く
CREATE VIEW 根(i, s) AS SELECT CAST(j.key AS INTEGER), j.value FROM json_each(分ける(解く('.'), '[/\\]')) j WHERE j.value <> '';
CREATE VIEW 段(i, s) AS SELECT CAST(j.key AS INTEGER), j.value FROM 決, json_each(分ける(親(解く(決.f)), '[/\\]')) j WHERE j.value <> '';
CREATE VIEW 別れ(n) AS SELECT COALESCE(
  (SELECT MIN(根.i) FROM 根 WHERE NOT EXISTS (SELECT 1 FROM 段 d WHERE d.i = 根.i AND d.s = 根.s)),
  (SELECT COALESCE(MAX(i), 0) + 1 FROM 根));
CREATE VIEW 相対(f) AS SELECT COALESCE((SELECT group_concat(s, '/' ORDER BY 組, i) FROM (
  SELECT 0 AS 組, 根.i, '..' AS s FROM 根, 別れ WHERE 根.i >= 別れ.n UNION ALL SELECT 1, 段.i, 段.s FROM 段, 別れ WHERE 段.i >= 別れ.n)), '.');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が、すること:=<確かめる|新しく作る|直す|画面を作り直す> 定義:=<この定義のファイル> の形でない', 'することとこの定義のファイルを添えて、もう一度依頼する', 2 WHERE NOT EXISTS (SELECT 1 FROM 引数);
CREATE VIEW 出す物(名前, 中身)  AS
  SELECT '表示', json_array(json_object('定義の候補の一覧', json((SELECT json_group_array(p ORDER BY 順) FROM 候補)))) WHERE (SELECT count(*) FROM 当たり) > 1
  UNION ALL SELECT '表示', json_array(json_object('使う定義のパス', f, '定義のフォルダ', (SELECT f FROM 相対), '定義のファイルの名前', 名前(解く(f)))) FROM 決
  UNION ALL SELECT '後で中止', json_object('理由', '同じ名前の定義が 2 件以上あるので、使う定義が決まらない。次の候補から 1 つを選ぶ' || (SELECT group_concat(char(10) || '- ' || p, '' ORDER BY 順) FROM 候補), '次', '候補から 1 つを選んで、答える', '終了', 5) WHERE (SELECT count(*) FROM 当たり) > 1;
