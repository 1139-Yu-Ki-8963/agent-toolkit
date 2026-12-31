-- teardown.sql の「先に」: lib/users.mjs と lib/services/ のコードから注記を除いた字を、表「ファイル」の コード に入れる。引数の形の誤りと合否は teardown.sql が決める
INSERT INTO ファイル SELECT 'コード', '(事実)', json_object(
  '利用者', ifnull(JS空白(全文('lib/users.mjs')), ''),
  'サービス', json((SELECT json_group_array(json_object('道', 道, '字', JS空白(全文(道))) ORDER BY replace(道, '/', char(1)))
    FROM (SELECT 'lib/services/' || value AS 道 FROM json_each(一覧('lib/services', 1)))
    WHERE ファイルか(道) AND 大きさ(道) < 10000000 AND 道 REGEXP '\.(ts|mts|cts|tsx|js|mjs|cjs|jsx)$' AND NOT 親(道) REGEXP '(^|[\\/])(node_modules|\.npm-cache|\.git|sessions)$')));
