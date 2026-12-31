-- 目的: 準備情報の HTML を作るときと、下書きを今の中身と比べるときに出す警告の行を決める。前の版が空の字で書いた欄、根拠のファイル(source.file)がないか行(source.line)がファイルの行の数を超える根拠、行き先のファイルがない ref
-- 入力: ファイル「準備情報」(空の字を埋めたあとの中身)と「空の欄」(read-preparation-info.mjs の fillEmpty が返した filled と none)。基準のフォルダは、アプリのリポジトリ(e2e のフォルダの親)。相対パスはそこから探し、絶対パスはそのまま確かめる
-- 出す物: 「警告」(文の配列。空の字の欄、「なし」を入れた欄、準備情報の中に出る順の根拠と ref の順)。build-preparation-info.mjs が「警告: 」を頭に付けて標準出力に出す。警告は合否を変えないので、ビュー「問題」は行を持たない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('準備情報'), ('空の欄');
CREATE TABLE 警告(文 TEXT);
INSERT INTO 警告 SELECT '空の字の欄: ' || x.value FROM ファイル, json_each(中身, '$.filled') x WHERE 名前 = '空の欄' ORDER BY x.key;
INSERT INTO 警告 SELECT '空の字の欄に「なし」を入れた: ' || (x.value ->> '$.at') || '。理由: ' || (x.value ->> '$.reason') FROM ファイル, json_each(中身, '$.none') x WHERE 名前 = '空の欄' ORDER BY x.key;
CREATE TABLE 木 AS SELECT t.id, t.parent, t.key, t.type, t.atom FROM ファイル, json_tree(中身) t WHERE 名前 = '準備情報';
CREATE INDEX 木の親 ON 木(parent, key);
-- 根拠のファイルの行の数。ファイルでないときは 0
CREATE TABLE 根拠 AS SELECT s.parent AS 持ち主, f.atom AS 道, l.type AS 行の型, l.atom AS 行, iif(ファイルか(f.atom), 行の数(f.atom), 0) AS 数
  FROM 木 s JOIN 木 f ON f.parent = s.id AND f.key = 'file' AND f.type = 'text' LEFT JOIN 木 l ON l.parent = s.id AND l.key = 'line' WHERE s.key = 'source' AND s.type = 'object';
-- 空の字の ref は、基準のフォルダそのものを指す
INSERT INTO 警告 SELECT 文 FROM (
  SELECT 持ち主 AS o, 0 AS k, iif(数 = 0, '根拠のファイルがない: ' || 道, '根拠の行がファイルの行の数を超える: ' || 道 || ':' || 行) AS 文 FROM 根拠 WHERE 数 = 0 OR (行の型 IN ('integer', 'real') AND 行 > 数)
  UNION ALL SELECT parent, 1, 'ref の行き先がない: ' || atom FROM 木 WHERE key = 'ref' AND type = 'text' AND atom <> 'リポジトリに書かれていない' AND NOT 在るか(iif(atom = '', '.', atom))
) ORDER BY o, k;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '警告', (SELECT json_group_array(文 ORDER BY rowid) FROM 警告);
