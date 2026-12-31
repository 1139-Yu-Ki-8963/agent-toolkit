-- read-definition.mjs が、業務の名前、スキルのファイル、入力の定義の読み、値の選び.json の読みと形、足りない値、選ぶ値で止めるかと、その理由、直し方、終了コード、標準出力に出す値を決める
-- 入力(中身): 材料 は次のどれか 1 つ。{業務の名前}、{定義を読めない: {道, 符号: e.code, 文: e.message}}、{選びを読めない: e.message}、{選びが並びか: 真偽}、{スキルのファイル: {道, code, lines}}(runShape の結果)、{足りない値: [{名前}]}、{選ぶ: {ページ, 値: [{値: {名前}, 候補, 選び: 値の選び.json に答えがあるか}]}}
-- 出す物: {出す: 標準出力に出す値, 終了} を、止まるときだけ 1 行
CREATE TABLE 要る入力 AS SELECT '材料' AS 名前;
CREATE TABLE 材 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
-- 業務の名前は出力先のフォルダの名前になるので、ほかのフォルダを指す名前を止める
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 'スキルのファイル', 'スキルのファイル ' || (j ->> '$.スキルのファイル.道') || ' を使えない' || char(10) || ifnull((SELECT group_concat(value, char(10) ORDER BY key) FROM json_each(j, '$.スキルのファイル.lines')), ''), 'スキルを入れ直してから、もう一度実行する', 2 FROM 材
    WHERE j ->> '$.スキルのファイル.code' <> 0
  UNION ALL SELECT '引数', '業務の名前「' || (j ->> '$.業務の名前') || '」に、フォルダの区切りが入っている', '業務の名前を 1 つだけ書いて、もう一度頼む', 2 FROM 材
    WHERE instr(j ->> '$.業務の名前', '/') OR instr(j ->> '$.業務の名前', '\') OR j ->> '$.業務の名前' IN ('.', '..')
  UNION ALL SELECT '入力の定義', '入力の定義 ' || (j ->> '$.定義を読めない.道') || ' を JSON として読めない(' || coalesce(nullif(j ->> '$.定義を読めない.符号', ''), j ->> '$.定義を読めない.文') || ')', 'この定義のファイルと中身を確かめてから、もう一度頼む', 2 FROM 材
    WHERE json_type(j, '$.定義を読めない') = 'object'
  UNION ALL SELECT '値の選び.json', '値の選び.json を JSON として読めない(' || (j ->> '$.選びを読めない') || ')', '値の選び.json を書き直してから、もう一度実行する', 6 FROM 材 WHERE json_type(j, '$.選びを読めない') = 'text'
  UNION ALL SELECT '値の選び.json', '値の選び.json が並びでない', '値の選び.json を書き直してから、もう一度実行する', 6 FROM 材 WHERE json_type(j, '$.選びが並びか') = 'false';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '足りない値', json_object('出す', json_object('足りない値', j -> '$.足りない値'), '終了', 4) FROM 材 WHERE json_array_length(j, '$.足りない値') > 0
  -- 答えのない {名前} に候補があるときだけ、候補から選ぶように出して止まる
  UNION ALL SELECT '選ぶ値', json_object('出す', json_object('業務のページ', j ->> '$.選ぶ.ページ', '選ぶ値', json((SELECT json_group_array(json_object('値', e.value ->> '$.値', '候補', e.value -> '$.候補') ORDER BY e.key) FROM json_each(j, '$.選ぶ.値') e WHERE NOT e.value ->> '$.選び' AND json_array_length(e.value, '$.候補') > 0))), '終了', 3) FROM 材
    WHERE EXISTS (SELECT 1 FROM json_each(j, '$.選ぶ.値') e WHERE NOT e.value ->> '$.選び' AND json_array_length(e.value, '$.候補') > 0);
