-- read-request.mjs が読み取った値の確かめ。入力 読み取り は {定義, 業務, 工程, 出力}(読めなかった値は null)。出す物 答え は {除く字数, 業務を使う, 足りない}。値の字は SQL を通すと変わることがあるので返さない
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('読み取り');
-- 足りない項目があっても止めず、聞き取りに回すので、問題の行は出さない
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 読 AS SELECT 中身 ->> '$."定義"' AS 定義, 中身 ->> '$."業務"' AS 業務, 中身 ->> '$."工程"' AS 工程, 中身 ->> '$."出力"' AS 出力 FROM ファイル WHERE 名前 = '読み取り';
-- 末尾の区切りの有無で、同じフォルダのパスが 2 通りにならないようにする。区切りだけのパス(ルートの /)は 1 字目を残す。区切りは 1 バイトなので、除いたバイトの数が字の数になる(length は NUL の字で止まるので使わない)
-- 業務の名前は出力先のフォルダの名前になるので、ほかのフォルダを指す名前を使わない
CREATE TABLE 後 AS SELECT 定義, 工程, 出力,
  ifnull(min(octet_length(出力) - octet_length(rtrim(出力, '/\')), octet_length(出力) - 1), 0) AS 除く字数,
  ifnull(業務 <> '' AND instr(業務, '/') = 0 AND instr(業務, '\') = 0 AND 業務 NOT IN ('.', '..'), 0) AS 使う
  FROM 読;
CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', json_object('除く字数', 除く字数, '業務を使う', 使う, '足りない', json((
  SELECT json_group_array(項目 ORDER BY 順) FROM (
    SELECT 1 AS 順, 'この定義のファイル' AS 項目 WHERE ifnull(定義, '') = ''
    UNION ALL SELECT 2, '業務の名前' WHERE NOT 使う
    UNION ALL SELECT 3, '工程' WHERE ifnull(工程, '') = ''
    UNION ALL SELECT 4, '出力先のフォルダ' WHERE ifnull(出力, '') = '')))) FROM 後
-- 業務の候補(任意の入力)は、見出しのある依頼では {分け: [分けた語]}、見出しのない依頼では {名前: 抜き出した名前}。業務は 1 回に 1 つだけ作るので、2 つ以上なら 多い。資料を指す語は業務の名前ではないので受けず、聞き取りに回す
UNION ALL SELECT '業務', json_object(
    '受ける', ifnull(中身 ->> '$."名前"' <> '' AND NOT regexp('(?:フォルダ|ファイル|資料|定義)$', 中身 ->> '$."名前"'), 0),
    '多い', iif(json_type(中身, '$."分け"') IS NULL, regexp('[・･]|.と.', 中身 ->> '$."名前"'), ifnull(json_array_length(中身, '$."分け"') > 1, 0)))
  FROM ファイル WHERE 名前 = '候補';
