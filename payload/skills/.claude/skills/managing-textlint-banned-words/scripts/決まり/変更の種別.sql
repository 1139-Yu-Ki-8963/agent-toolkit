-- 変更の内容の種別に「決まらない」がないか。入力: 変更=<変更の内容の JSON>(形は references/変更の内容.schema.json)
-- 案内: {"名": ["変更"], "ない": "一時フォルダに書けるかを確かめてから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('変更');
CREATE TABLE 開き AS SELECT group_concat(j.value ->> '語', '、') 語 FROM ファイル f, json_each(f.中身, '$.追加と変更') j WHERE f.名前 = '変更' AND j.value ->> '種別' = '決まらない';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '追加か変更かが決まらない語がある(' || 語 || ')', '挙がった語を新しく追加するのか、今の登録を変えるのかを書き足してから、もう一度依頼する', 6 FROM 開き WHERE 語 IS NOT NULL;
