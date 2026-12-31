-- passwords <準備情報.json>: secrets/users.env と secrets/generated.env の E2E_USER_<名前>_PASSWORD の値が、利用者の名前と _ROLE の値、lib/ と cases/ の下の *.e2e.ts のテストの題名、準備情報のすべての文字の値の
-- どれにも、部分の字として含まれない(テストの題名のほかでは、同じ利用者の ID と _ROLE の字の中の一致を数えない)。当たった字は、パスワードを含むので出さず、変数の名前と場所だけを出す
-- 先に: 前.sql
-- 先に: ../決まり/秘密.sql
-- 先に: passwordsの当たり.sql
-- 後に: 後.sql
CREATE VIEW 確かめ AS SELECT 'passwords' AS 名, '上の行が挙げた場所の題名か準備情報の値を変えるか、使う人にパスワードを変えてもらう' AS 直し方;
CREATE TABLE 材 AS SELECT nullif((SELECT v FROM 引数 WHERE i = 0), '') AS p, (SELECT coalesce(符号, NULL) FROM 秘_誤り) AS 符号;
INSERT INTO 誤り SELECT o, 文 || '。直し方: ' || CASE o WHEN 1 THEN 'そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「戻る phase」が指す)' ELSE '記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す' END, 2 FROM (
  SELECT 0 AS o, 'passwords <準備情報.json>' AS 文 FROM 材 WHERE p IS NULL
  UNION ALL SELECT 1, '読めない: ' || p FROM 材 WHERE p IS NOT NULL AND 全文(p) IS NULL
  UNION ALL SELECT 2, p || ': JSON でない' FROM 材 WHERE 全文(p) IS NOT NULL AND 読み解く(全文(p)) IS NULL
  UNION ALL SELECT 3, 'secrets/ のファイルを読めない(' || iif(符号 = '', '.env の形でない', 符号) || ')' FROM 材 WHERE 読み解く(全文(p)) IS NOT NULL AND 符号 IS NOT NULL);
INSERT INTO 外れ SELECT 'パスワードの変数 ' || 変数 || ' の値が、' || 場所 || ' に含まれる(当たった字は出さない。そのパスワードか、名前か役割か題名を変える)'
  FROM (SELECT min(順) AS i, 変数, 場所 FROM パスワードの当たり, 材 WHERE 読み解く(全文(p)) IS NOT NULL GROUP BY 2, 3) ORDER BY i;
