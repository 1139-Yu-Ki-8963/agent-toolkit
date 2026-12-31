-- read-target.js --decide が、答えのファイル target-answers.json がないときに返す行と終了コードを決める決まり。直せる外れは、終了コード 0 と「外れ:」の行で返す(確かめの step が、その行で答えを決める step へ戻るため)
-- 入力: 値 ある(答えのファイルがあるときは 1、ないときは空)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('ある');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 'target-answers.json', '外れ: target-answers.json: ファイルがない', '答えのファイルを書く', 0 FROM 値 WHERE 名前 = 'ある' AND 値 = '';
