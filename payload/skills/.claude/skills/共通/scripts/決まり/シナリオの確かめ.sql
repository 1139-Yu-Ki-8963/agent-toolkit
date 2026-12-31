-- 先に: シナリオの事実.sql
-- 先に: ../shared/シナリオ.sql
-- 先に: シナリオの外れの行.sql
-- シナリオの JSON の確かめ(形と、形で書けない決まり)。何も書かない
-- 呼び方: 書き出す.mjs 決まり/シナリオの確かめ.sql --確かめ "元=../references/シナリオの JSON の形.schema.json:決まり/形だけ.sql" 元=<シナリオの JSON> [作業:=<資料の相対パスを解くフォルダ>]
-- 終了は 0(問題なし)、1(外れがあるか、JSON を読めない)、2(引数の誤り)
DROP VIEW 問題;
DELETE FROM 要る入力;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が、元=<シナリオの JSON のパス> [作業:=<引用の基準のフォルダ>] の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了
    WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元のパス') OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, p.値, p.値 || ' を JSON として読めない(' || CASE WHEN e.値 GLOB 'E[A-Z]*: *' THEN substr(e.値, 1, instr(e.値, ':') - 1) ELSE e.値 END || ')', 'JSON のパスと中身の書き方を確かめてから、もう一度実行する', 1 FROM 値 e, 値 p WHERE e.名前 = '元の誤り' AND p.名前 = '元のパス'
  UNION ALL SELECT 3, 'テストの決めごと', 'スキルの assets/テストの決めごと.json を読めない', 'スキルを入れ直してから、もう一度実行する', 2 FROM 決めごとの元 WHERE j IS NULL
  UNION ALL SELECT 4, '元', 'シナリオの JSON の形から外れた箇所が ' || count(*) || ' 件ある' || char(10) || group_concat(行, char(10) ORDER BY 順), '上の行の箇所を直してから、もう一度実行する', 1 FROM シの文 HAVING count(*) > 0
) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('問題なし: ' || (SELECT 値 FROM 値 WHERE 名前 = '元のパス'))
  UNION ALL SELECT '行', (SELECT json_group_array(行) FROM (SELECT 行 FROM シの文 ORDER BY 順));
