-- 決めた結果の running の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON>
-- 先に: 共通の前.sql
-- 後に: 共通の後.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 候補 SELECT k.key, '決まっていない欄 ' || k.key || ' がある', '欄 ' || k.key || ' を消し、欄「答え」と欄「引用」だけにする' FROM r, json_each(r.j) k WHERE k.key NOT IN ('答え', '引用');
INSERT INTO 候補 SELECT '答え', '答えが 使う、使わない、聞く、聞けない のどれでもない', '答えを、使う、使わない、聞く、聞けない のどれか 1 つにする' FROM r WHERE NOT (ifnull(json_type(j, '$."答え"') = 'text', 0) AND (j ->> '$."答え"') IN ('使う','使わない','聞く','聞けない','決まらない'));
INSERT INTO 候補 SELECT '引用', '答えが「' || (j ->> '$."答え"') || '」なのに、引用がない', '引用に、依頼の文か会話の、その答えを書いた文の字そのまま(2 字以上)を書く' FROM r WHERE (ifnull(json_type(j, '$."答え"') = 'text', 0) AND (j ->> '$."答え"') IN ('使う','使わない')) AND NOT (ifnull(json_type(j, '$."引用"') = 'text', 0) AND length(刈る((j ->> '$."引用"'))) >= 2);
INSERT INTO 候補 SELECT '引用', '答えが「' || (j ->> '$."答え"') || '」なのに、引用がある', '引用を消す(引用は、答えが「使う」か「使わない」のときだけ書く)' FROM r WHERE (ifnull(json_type(j, '$."答え"') = 'text', 0) AND (j ->> '$."答え"') IN ('使う','使わない','聞く','聞けない','決まらない')) AND NOT (ifnull(json_type(j, '$."答え"') = 'text', 0) AND (j ->> '$."答え"') IN ('使う','使わない')) AND json_type(j, '$."引用"') IS NOT NULL;
CREATE TABLE url AS SELECT ifnull(json_extract(中身, '$.categories."環境".shape.runningUrl.value'), 'なし') AS u FROM ファイル WHERE 名前 = '下書き';
INSERT INTO 候補 SELECT '答え', '起動済みの環境 ' || u || ' をテストに使ってよいかを許す文がなく、ユーザーに聞けないので使わずに止まった', '依頼の文に、その環境をテストに使ってよいかを書いて、もう一度依頼する' FROM r, url WHERE (ifnull(json_type(j, '$."答え"') = 'text', 0) AND (j ->> '$."答え"') = '聞けない') AND NOT EXISTS (SELECT 1 FROM 候補);
INSERT INTO 要る入力 VALUES ('下書き', '呼び出しの誤り: running は準備情報の下書きが要る', '下書き=<一時フォルダのパス>/準備情報.json を付けて実行し直す');
CREATE VIEW 知らせ(文) AS SELECT '理由: 起動済みの環境の使い方の答えが確かめに合わない。ユーザーが次にすること: 依頼の文に、その環境をテストに使ってよいかを書いて、もう一度依頼する。' WHERE EXISTS (SELECT 1 FROM 問題) AND NOT EXISTS (SELECT 1 FROM 問題 WHERE 理由 GLOB '起動済みの環境*');
