-- 目的: 実行者が書いた隠す箇所の記入 masks-answer.json を、安定しない画面すべてへの答え、根拠の引用(リポジトリのファイルの行にある)、セレクタの字で確かめ、合うときは masks.json と masks-rounds.json を書く(形は --形 で確かめる)
-- 使い方: node ../共通/scripts/shared/確かめる.mjs 決まり/隠す箇所の確かめ.sql --基準 <アプリのリポジトリ> --任意 記入 --任意 結果 --任意 回数 --形 記入=<隠す箇所の記入.schema.json> --形 結果=<比べた結果.schema.json> --形 回数=<隠す箇所の決めの回数.schema.json> --終了 結果=2,2 --終了 回数=2,2 記入=<tmp>/masks-answer.json 結果=<tmp>/result/結果.json 回数=<tmp>/masks-rounds.json --出す masks=<tmp>/masks.json --出す rounds=<tmp>/masks-rounds.json
-- 終了: 0 は合った。1 は直せる外れ。2 は引数の誤りか、ファイルがないか読めない。3 は、答えが「いいえ」か「決まらない」か、隠す箇所を 2 回決めても安定しない画面が残る(中止)
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES('記入', '引数が足りない', 'SKILL.md の step のコマンドの形で実行する'), ('結果', '引数が足りない', 'SKILL.md の step のコマンドの形で実行する'), ('回数', '引数が足りない', 'SKILL.md の step のコマンドの形で実行する');
CREATE TABLE 回 AS SELECT ifnull((SELECT 中身 ->> '$.rounds' FROM ファイル WHERE 名前 = '回数'), 0) n;
CREATE TABLE 不安定 AS SELECT min(i.key) k, i.value ->> 'url' url FROM ファイル f, json_each(f.中身, '$.items') i WHERE f.名前 = '結果' AND i.value ->> 'status' = '安定しない' GROUP BY 2;
CREATE TABLE 答え AS SELECT a.key k, a.value ->> 'url' url, a.value ->> 'answer' answer FROM ファイル f, json_each(f.中身, '$.answers') a WHERE f.名前 = '記入';
CREATE TABLE 隠す AS SELECT m.key k, m.value ->> 'url' url, m.value ->> 'selector' s, m.value ->> 'file' f, m.value ->> 'line' n, m.value ->> 'quote' q FROM ファイル x, json_each(x.中身, '$.masks') m WHERE x.名前 = '記入';
CREATE TABLE 外れ(a INTEGER, b INTEGER, c INTEGER, 場所 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT 1, k, 0, 'answers', '安定しない画面 ' || url || ' への答えが ' || (SELECT count(*) FROM 答え a WHERE a.url = u.url) || ' 件', '1 件にする' FROM 不安定 u WHERE (SELECT count(*) FROM 答え a WHERE a.url = u.url) <> 1;
INSERT INTO 外れ SELECT 2, k, 0, 'answers', url || ' は安定しない画面でない', '答えを消す' FROM 答え WHERE url NOT IN (SELECT url FROM 不安定);
INSERT INTO 外れ SELECT 3, k, 0, 'masks', url || ' の答えが「はい」なのに、隠す箇所がない', '隠す要素のセレクタと根拠を足す' FROM 答え a WHERE answer = 'はい' AND NOT EXISTS(SELECT 1 FROM 隠す m WHERE m.url = a.url);
INSERT INTO 外れ SELECT 3, k, 0, 'masks', url || ' の答えが「' || answer || '」なのに、隠す箇所がある', '隠す箇所を消す' FROM 答え a WHERE answer <> 'はい' AND EXISTS(SELECT 1 FROM 隠す m WHERE m.url = a.url);
-- CSS の規則を壊す字を持つセレクタ。一時のテストが CSS に差し込むため
INSERT INTO 外れ SELECT 4, k, 0, 'masks', 'セレクタ ' || s || ' が、CSS の規則を壊す文字を持つ', '要素を指す CSS のセレクタだけにする' FROM 隠す WHERE s REGEXP '[{};@\\]|/\*' OR s REGEXP '^\s|\s$';
-- 根拠の引用(共有の つながり.sql の引用と同じ分け方。基準はアプリのリポジトリ)
INSERT INTO 外れ SELECT 5, k, 0, '/masks/' || k || CASE 種 WHEN 1 THEN '/quote' WHEN 2 THEN '/file' WHEN 3 THEN '/line' ELSE '/quote' END,
    CASE 種 WHEN 1 THEN '引用の欄がないか、空' WHEN 2 THEN 'ファイル ' || f || ' がない' WHEN 3 THEN f || ' は ' || 字(行の数(基準内(f))) || ' 行で、' || 字(n) || ' 行がない' ELSE f || ' の ' || 字(n) || ' 行に引用がない' END,
    CASE 種 WHEN 1 THEN '行にある文を書く' WHEN 2 THEN 'パスを直す' WHEN 3 THEN '行の番号を直す' ELSE '行の番号か引用を直す' END
  FROM (SELECT 隠す.*, CASE WHEN そろえ(q) = '' THEN 1 WHEN 全文(基準内(f)) IS NULL THEN 2 WHEN n > 行の数(基準内(f)) THEN 3 WHEN instr(そろえ(行の文(基準内(f), n)), そろえ(q)) = 0 THEN 4 END 種 FROM 隠す) WHERE 種 IS NOT NULL;
CREATE TABLE 止める AS SELECT group_concat(url || '(' || answer || ')', '、') 画面 FROM (SELECT url, answer FROM 答え WHERE answer <> 'はい' ORDER BY k);
CREATE TABLE ある AS SELECT (SELECT count(*) FROM ファイル WHERE 名前 IN ('記入', '結果')) = 2 ok;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT '引数' 場所, 'masks-answer.json か result/結果.json がない' 理由, '隠す箇所の記入を書いてから、もう一度実行する' 直し方, 2 終了, 0 a, 0 b FROM ある WHERE NOT ok
  UNION ALL SELECT '回数', '隠す箇所を 2 回決めても、写真が安定しない画面が残る', '結果.json の、状態が「安定しない」の項目の備考を読み、動き続ける部品、書体の読み込みの遅れ、外部の画像の読み込みの遅れのどれが原因かを確かめて直してから、もう一度実行する', 3, 0, 0 FROM ある, 回 WHERE ok AND n >= 2
  UNION ALL SELECT '基準', '基準フォルダ(アプリのリポジトリ)がない', 'フォルダのパスを直す', 2, 0, 0 FROM ある, 回 WHERE ok AND n < 2 AND NOT フォルダか('.')
  UNION ALL SELECT 場所, 理由, 直し方, 1, a, b FROM 外れ, ある, 回 WHERE ok AND n < 2 AND フォルダか('.')
  UNION ALL SELECT '答え', '安定しない画面 ' || 画面 || ' に、実行のたびに値が変わる表示を描く要素を見つけられない(動きや書体や読み込みの遅れが原因の恐れ)', 'その画面の写真が揺れる原因を、画面のコードと e2e/work/.e2e の記録で確かめ、直してから、もう一度実行する', 3, 0, 0
    FROM 止める, ある, 回 WHERE 画面 IS NOT NULL AND ok AND n < 2 AND フォルダか('.') AND NOT EXISTS(SELECT 1 FROM 外れ)
) ORDER BY a, b;
-- 書くのは、問題がないときだけ
CREATE VIEW 出す物(名前, 中身) AS SELECT 'masks', 中身 FROM ファイル WHERE 名前 = '記入' AND NOT EXISTS(SELECT 1 FROM 問題)
  UNION ALL SELECT 'rounds', json_object('rounds', n + 1) FROM 回 WHERE NOT EXISTS(SELECT 1 FROM 問題);
