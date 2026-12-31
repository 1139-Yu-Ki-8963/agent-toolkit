-- step 5-7: 画面の権限の確かめ。入力: 権限=画面の権限.json、材料=権限の材料.json、入力=確定した入力.json
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('権限'), ('材料'), ('入力');
CREATE TABLE 依頼 AS SELECT s.key AS k, s.value AS 画面 FROM ファイル f, json_each(f.中身, '$.画面のパスの一覧') s WHERE f.名前 = '入力';
CREATE TABLE 出た AS SELECT s.value ->> '画面のパス' AS 画面 FROM ファイル f, json_each(f.中身, '$.判定した画面') s WHERE f.名前 = '権限'
  UNION ALL SELECT s.value ->> '画面のパス' FROM ファイル f, json_each(f.中身, '$.決まらない画面') s WHERE f.名前 = '権限';
CREATE TABLE 組 AS SELECT g.key AS k, g.value ->> '名前' AS 名前 FROM ファイル f, json_each(f.中身, '$.権限のグループ') g WHERE f.名前 = '材料';
CREATE TABLE 候補 AS SELECT c.value ->> '画面のパス' AS 画面, x.value ->> 'ファイル' AS ファイル, x.value ->> '行' AS 行 FROM ファイル f, json_each(f.中身, '$.画面ごとの候補の行') c, json_each(c.value, '$.候補') x WHERE f.名前 = '材料';
CREATE TABLE 判 AS SELECT s.key AS i, s.value ->> '画面のパス' AS 画面, s.value ->> '権限のグループ' AS 組名, s.value ->> 'ファイル' AS ファイル, s.value ->> '行' AS 行, s.value ->> '引用' AS 引用
  FROM ファイル f, json_each(f.中身, '$.判定した画面') s WHERE f.名前 = '権限';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 1 FROM (
  SELECT 1 AS a, k AS b, 1 AS c, '画面 ' || 画面 AS 場所, 'が、判定した画面にも決まらない画面にもない' AS 理由, '判定した画面か決まらない画面に 1 件書く' AS 直し方 FROM 依頼 WHERE 画面 NOT IN (SELECT 画面 FROM 出た)
  UNION ALL SELECT 1, k, 2, '画面 ' || 画面, 'が ' || (SELECT count(*) FROM 出た d WHERE d.画面 = r.画面) || ' 回ある', '1 件にする' FROM 依頼 r WHERE (SELECT count(*) FROM 出た d WHERE d.画面 = r.画面) > 1
  UNION ALL SELECT DISTINCT 2, 0, 0, '依頼にない画面 ' || 画面, 'がある', '消す' FROM 出た WHERE 画面 NOT IN (SELECT 画面 FROM 依頼)
  UNION ALL SELECT 3, i, 1, '/判定した画面/' || i || '/権限のグループ「' || 組名 || '」', 'が、準備情報の権限のグループ(' || ifnull((SELECT group_concat(名前, '、' ORDER BY k) FROM 組), 'なし') || ')にない', '準備情報の権限のグループの名前にする。決まらないときは、決まらない画面に移す' FROM 判 WHERE 組名 NOT IN (SELECT 名前 FROM 組)
  UNION ALL SELECT 3, i, 2, '/判定した画面/' || i || '/引用', 'が複数行である', '1 行だけを引用する' FROM 判 WHERE instr(引用, char(10)) > 0
  UNION ALL SELECT 3, i, 3, '/判定した画面/' || i || '/引用', 'が、画面のパス ' || 画面 || ' を持たない', 'その画面のパスを持つ行を引用する。ない画面は、決まらない画面に移す' FROM 判 WHERE instr(引用, 画面) = 0
  UNION ALL SELECT 3, i, 4, '/判定した画面/' || i || ' の根拠(' || ファイル || ':' || 行 || ')', 'が、権限の材料.json の候補の行にない', '候補の行から選ぶ' FROM 判 b
    WHERE EXISTS (SELECT 1 FROM 候補 c WHERE c.画面 = b.画面) AND NOT EXISTS (SELECT 1 FROM 候補 c WHERE c.画面 = b.画面 AND c.ファイル = b.ファイル AND c.行 = b.行)
) ORDER BY a, b, c;
