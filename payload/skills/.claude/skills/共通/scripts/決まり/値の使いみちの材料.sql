-- 目的: 決まり/値の使いみちを判定する.sql が、JavaScript(usage-table.mjs)の渡す材料を、決まり/値の使いみち.sql が読む表に入れる
-- 使い方: 決まり/値の使いみちを判定する.sql が「-- 先に:」で、決まり/値の使いみち.sql の前に読む。ファイル「材料」の欄は、使い(値の使いみち)、値([種類, 番号, 値])、所([プロパティ, セレクタ])、部品、定義なし(定義のないクラスの名前)、使った([使いみちの番号, 順位, 場所の数])。要らない欄はなくてよい
CREATE TABLE 材 AS SELECT 中身 j FROM ファイル WHERE 名前 = '材料';
CREATE TABLE 調査の引 AS SELECT NULL スキル;
CREATE TABLE 調査 AS SELECT '{}' 戻した形;
CREATE TABLE 使いみちの表 AS SELECT NULL 形, NULL j;
CREATE TABLE 使い AS SELECT key u, value v, value ->> '値の種類' 種類 FROM 材, json_each(j, '$.使い');
CREATE TABLE 足す値(種類 TEXT, i INTEGER, 値 TEXT);
INSERT INTO 足す値 SELECT value ->> 0, value ->> 1, value ->> 2 FROM 材, json_each(j, '$.値');
CREATE TABLE 使い所(性質 TEXT, 選 TEXT);
INSERT INTO 使い所 SELECT value ->> 0, value ->> 1 FROM 材, json_each(j, '$.所');
CREATE TABLE 部品表 AS SELECT key i, value v FROM 材, json_each(j, '$.部品');
CREATE TABLE 定義なし(名 TEXT PRIMARY KEY) WITHOUT ROWID;
INSERT OR IGNORE INTO 定義なし SELECT value FROM 材, json_each(j, '$.定義なし') WHERE type = 'text';
CREATE TABLE 使った値(u INTEGER, 種類 TEXT, 同 TEXT, 値 TEXT, 数 REAL, 当 REAL, 位 INTEGER);
-- 決まり/値の使いみち.sql の表「使った値」と同じく、当たる場所がある値だけを入れる
INSERT INTO 使った値(u, 当, 位) SELECT value ->> 0, value ->> 2, value ->> 1 FROM 材, json_each(j, '$.使った') WHERE value ->> 2 > 0;
