-- 突き合わせの決定の JSON を使えるかを決める。test-data.mjs の matching が judgeSync で読む
-- 入力は 道(決定の JSON のパス)と、読めないときは 誤り(読み取りの文)、読めたときは 決定(最上位の欄だけを持ち、配列とオブジェクトは空にした値)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('道');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', p.値 || ' を JSON として読めない(' || e.値 || ')', '決める step で書いた JSON があるかを確かめてから、もう一度実行する', 2
    FROM 値 p, 値 e WHERE p.名前 = '道' AND e.名前 = '誤り'
  UNION ALL SELECT '', p.値 || ' が欄「行」と欄「提案」の配列を持たない', '決める step で、リファレンスの「突き合わせの決定の JSON の形」の章の形で書き直す', 2
    FROM 値 p, ファイル f WHERE p.名前 = '道' AND f.名前 = '決定'
    AND (ifnull(json_type(f.中身, '$."行"'), '') <> 'array' OR ifnull(json_type(f.中身, '$."提案"'), '') <> 'array');
