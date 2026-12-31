-- step 5-4: プロジェクトのフォルダの下の CSS と画面のファイルから、CSS の変数の定義(「--名前: 値」と setProperty('--名前', 値))を集め、名前ごとの、ファイル、行、値と、CSS の規則を追加する先(insert_target)を JSON に書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs ../references/CSSの変数を集める.sql 根:=<プロジェクトのフォルダ> 先:=<書く JSON のパス>
-- 先に: 画面のファイルを探す.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引数 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '根') AS 根, (SELECT 値 FROM 値 WHERE 名前 = '先') AS 先;
CREATE TABLE 始め AS SELECT 解く(根) AS 道 FROM 引数 WHERE ifnull(根, '') <> '';
-- アプリの画面が読み込まない HTML や CSS の変数(モックだけにある --surface のような)を、定義ありとしないため、見本とテストのフォルダとファイルも飛ばす
CREATE TABLE 飛ばす AS SELECT 名 FROM 作った物 UNION SELECT value FROM 書き方, json_each(j, '$."見本とテストのフォルダ"');
CREATE TABLE 読む AS SELECT 道, substr(道, length((SELECT rtrim(道, '/') FROM 始め)) + 2) AS 相 FROM 歩いた WHERE NOT 秘密 AND 拡張子 IN (SELECT 名 FROM 拡張) AND NOT EXISTS (SELECT 1 FROM 書き方, json_each(j, '$."見本とテストのファイルの名前の形"') r WHERE regexp(r.value, 名));
-- 囲みを 2 つ持つ形で分けると、地の文、名前、値の 3 つの繰り返しになる。var(--名前) は、名前の後ろがコロンでないので当たらない
CREATE TABLE 形(番, 式);
INSERT INTO 形 VALUES (1, '(?<![\w\-])[''"]?(--[A-Za-z0-9_\-]+)[''"]?\s*:\s*([^;\}\n]*)'), (2, 'setProperty\(\s*[''"](--[A-Za-z0-9_\-]+)[''"]\s*,\s*([^\)\n]*)');
CREATE TABLE 行 AS SELECT 相, l.key + 1 AS 行, l.value AS 字 FROM 読む, json_each(分ける(全文(道), '\r?\n')) l WHERE instr(l.value, '--') > 0;
CREATE TABLE 分 AS SELECT 相, 行, 番, 分ける(字, 式) AS 分 FROM 行, 形;
CREATE TABLE 当 AS SELECT 相, 行, 番, p.key AS 位, p.value AS 名, 刈る(分 ->> ('$[' || (p.key + 1) || ']')) AS 生 FROM 分, json_each(分) p WHERE p.key % 3 = 1;
-- 引用符で始まる値は閉じる引用符まで、ほかは行の終わりのカンマを除いた字を、値にする
CREATE TABLE 定義 AS SELECT row_number() OVER (ORDER BY 相, 行, 番, 位) AS 順, 相, 行, 名, substr(coalesce(分ける(生, '^([''"])(.*?)\1') ->> '$[2]', 分ける(生, '[,\s]+$') ->> '$[0]'), 1, 80) AS 値 FROM 当;
CREATE TABLE 変数 AS SELECT 名, min(順) AS 順, json_group_array(json_object('file', 相, 'line', 行, 'value', 値) ORDER BY 順) AS 並び FROM 定義 GROUP BY 名;
-- CSS の規則を追加できるのは CSS のファイルだけなので、.css と .scss の定義だけを数える。定義の数の多い順、同じ数ならパスの名前の順(記号、数字、英字の大小を区別しない順)で先の物にする
CREATE TABLE 置く先 AS SELECT 相 FROM (SELECT 相, count(*) AS 数 FROM 定義 WHERE regexp('\.(css|scss)$', lower(相)) GROUP BY 相)
  ORDER BY 数 DESC, (SELECT group_concat(printf('%03d', iif(instr('_-,;:!?.''"()[]{}@*/\&#%`^+<=>|~$0123456789abcdefghijklmnopqrstuvwxyz', lower(c.value)) = 0, 200, instr('_-,;:!?.''"()[]{}@*/\&#%`^+<=>|~$0123456789abcdefghijklmnopqrstuvwxyz', lower(c.value)))) || iif(unicode(c.value) > 127, c.value, ''), '' ORDER BY c.key) FROM json_each(分ける(相, '')) c), 相 DESC LIMIT 1;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: 根 と 先 が要る。', 'assets/手順の進め方/流れ.md の step 5-4 の形で、もう一度実行する。', 2 FROM 引数 WHERE ifnull(根, '') = '' OR ifnull(先, '') = '' OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT '根', 'プロジェクトのフォルダがない: ' || 道 || '。', '確定した入力.json のプロジェクトのフォルダを確かめてから、もう一度依頼する。', 2 FROM 始め WHERE NOT フォルダか(道);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 先, 'json', json_object('root', (SELECT 道 FROM 始め), 'insert_target', ifnull((SELECT 相 FROM 置く先), ''), 'vars', json((SELECT json_group_object(名, json(並び) ORDER BY 順) FROM 変数))), '形', '../references/CSSの変数.schema.json')) FROM 引数
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} に書く中身が、形のファイル {形} に合わない({件数} 件。{最初})。', '次', 'スキルを最初から実行し直す。', '終了', 2)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない({コード})。', '次', '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。', '終了', 2)
  UNION ALL SELECT '表示', json_array('集めた: ' || (SELECT count(*) FROM 変数) || ' 個の CSS の変数(' || (SELECT count(DISTINCT 相) FROM 定義) || ' 本のファイル)。置く先の CSS のファイル: ' || ifnull((SELECT 相 FROM 置く先), 'なし'));
