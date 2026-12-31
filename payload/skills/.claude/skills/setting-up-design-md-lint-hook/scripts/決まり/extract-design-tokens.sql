-- DESIGN.md の front matter の値(colors、rounded、spacing、typography の fontSize)と、本文の規則の塊(番号、見出しの行、重さ、確かめる場所)を JSON にし、確かめる場所に「コード」を持つ規則を候補にする
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/extract-design-tokens.sql 設計:=<DESIGN.md のパス> 出力:=<値と規則の JSON を書くパス>
-- 終了: 0 は読めた。1 は front matter がないか、結果の JSON が形に合わない(例: 値が空のトークンがある)か、書けない。2 は引数の誤りか、読めないファイル
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数(f, 出) AS SELECT a.値, b.値 FROM 値 a, 値 b WHERE a.名前 = '設計' AND b.名前 = '出力' AND b.値 <> '';
CREATE VIEW 行(i, s) AS SELECT CAST(j.key AS INTEGER), j.value FROM 引数, json_each(分ける(全文(引数.f), '\n')) j WHERE 全文(引数.f) IS NOT NULL;
-- front matter は、先頭の --- から、字がちょうど --- の次の行まで
CREATE VIEW 終(e) AS SELECT MIN(i) FROM 行 WHERE i >= 1 AND s = '---' AND EXISTS (SELECT 1 FROM 行 WHERE i = 0 AND 刈る(s) = '---');
-- 「キー: 値」の行。字下げは、行の頭の空白の数。値の中にもコロンと # があるので、最初のコロンだけで分ける
CREATE VIEW 対(i, 字下げ, k0, v0) AS
  SELECT i, length(s) - length(刈る(s || 'x')) + 1, substr(t, 1, instr(t, ':') - 1), 刈る(substr(t, instr(t, ':') + 1))
  FROM (SELECT i, s, 刈る(s) AS t FROM 行, 終 WHERE i >= 1 AND i < e) WHERE instr(t, ':') > 1 AND substr(t, 1, 1) <> '#';
-- 引用符で囲んでも囲まなくても同じ値なので、両端の同じ引用符を除く
CREATE VIEW 外1(i, 字下げ, k, v, 子) AS SELECT i, 字下げ,
  iif(length(刈る(k0)) > 1 AND 刈る(k0) GLOB '"*"', substr(刈る(k0), 2, length(刈る(k0)) - 2), 刈る(k0)),
  iif(length(v0) > 1 AND v0 GLOB '"*"', substr(v0, 2, length(v0) - 2), v0), v0 = '' FROM 対;
CREATE VIEW 外(i, 字下げ, k, v, 子) AS SELECT i, 字下げ, iif(length(k) > 1 AND k GLOB '''*''', substr(k, 2, length(k) - 2), k), iif(length(v) > 1 AND v GLOB '''*''', substr(v, 2, length(v) - 2), v), 子 FROM 外1;
-- 親は、あとの行がどれもより深い字下げを保っている、いちばん近い値のない行(なければ 0 段目の -1)
CREATE VIEW 木(i, 親, k, v, 子) AS SELECT c.i, COALESCE((SELECT MAX(p.i) FROM 外 p WHERE p.子 AND p.i < c.i
    AND NOT EXISTS (SELECT 1 FROM 外 q WHERE q.i > p.i AND q.i <= c.i AND q.字下げ <= p.字下げ)), -1), c.k, c.v, c.子 FROM 外 c;
-- 同じ親の同じ名前は、あとの行が勝ち、並びは最初の行の位置にする
CREATE VIEW 欄(親, k, i, 順) AS SELECT 親, k, MAX(i), MIN(i) FROM 木 GROUP BY 親, k;
CREATE VIEW 中(名, p) AS SELECT 欄.k, 欄.i FROM 欄 JOIN 木 ON 木.i = 欄.i WHERE 欄.親 = -1 AND 木.子;
CREATE VIEW 組(名, v) AS SELECT n.value, (SELECT json_group_object(a.k, t.v ORDER BY a.順) FROM 中 JOIN 欄 a ON a.親 = 中.p JOIN 木 t ON t.i = a.i WHERE 中.名 = n.value AND NOT t.子)
  FROM json_each('["colors","rounded","spacing"]') n;
CREATE VIEW 字の大きさ(v) AS SELECT json_group_object(a.k, json(iif(f.子, '{}', json_quote(f.v))) ORDER BY a.順)
  FROM 中 JOIN 欄 a ON a.親 = 中.p JOIN 木 t ON t.i = a.i AND t.子 JOIN 欄 b ON b.親 = a.i AND b.k = 'fontSize' JOIN 木 f ON f.i = b.i
  WHERE 中.名 = 'typography' AND (f.子 OR f.v <> '');
-- 規則の塊の始まりと終わり。「頭の語-2 桁以上の番号: 規則の文」の見出しで始まり、次の見出しで終わる。消した規則は数えない
CREATE VIEW 境(i, 番号, s) AS SELECT i, iif(substr(s, instr(s, ': ') + 2) GLOB '(消した規則)*', NULL, 全部の語('^### ([A-Za-z]+-\d{2,}): (?=.+$)', s) ->> 0), s
  FROM 行, 終 WHERE i > e AND (regexp('^### [A-Za-z]+-\d{2,}: .+$', s) OR regexp('^##? ', s));
CREATE VIEW 塊(i, 番号, s, 次) AS SELECT i, 番号, s, COALESCE((SELECT MIN(i) FROM 境 n WHERE n.i > 境.i), 1e9) FROM 境;
CREATE VIEW 規(i, 番号, s, 重さ, 場所) AS SELECT i, 番号, s,
  COALESCE((SELECT 刈る(substr(r.s, length('- 重さ: ') + 1)) FROM 行 r WHERE r.i > 塊.i AND r.i < 塊.次 AND regexp('^- 重さ: .+$', r.s) ORDER BY r.i DESC LIMIT 1), 'なし'),
  COALESCE((SELECT 刈る(substr(r.s, length('- 確かめる場所: ') + 1)) FROM 行 r WHERE r.i > 塊.i AND r.i < 塊.次 AND regexp('^- 確かめる場所: .+$', r.s) ORDER BY r.i DESC LIMIT 1), 'なし')
  FROM 塊 WHERE 番号 IS NOT NULL;
CREATE VIEW 結果(v) AS SELECT json_object(
  'トークン', json_object('colors', json((SELECT v FROM 組 WHERE 名 = 'colors')), 'rounded', json((SELECT v FROM 組 WHERE 名 = 'rounded')), 'spacing', json((SELECT v FROM 組 WHERE 名 = 'spacing')), 'fontSize', json((SELECT v FROM 字の大きさ))),
  '規則', json((SELECT json_group_array(json_object('番号', 番号, '見出し', s, '行', i + 1, '重さ', 重さ, '確かめる場所', 場所, '候補', json(iif(instr(場所, 'コード'), 'true', 'false'))) ORDER BY i) FROM 規)));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 2 つない。', 'DESIGN.md のパスと、値と規則の JSON を書くパスを渡す。', 2 WHERE NOT EXISTS (SELECT 1 FROM 引数)
  UNION ALL SELECT f, f || ' を読めない。', 'DESIGN.md のパスと、読む権限があるかを確かめてから、もう一度実行する。', 2 FROM 引数 WHERE 全文(f) IS NULL
  UNION ALL SELECT f, f || ' が front matter(先頭の --- から次の --- まで)を持たない。', 'DESIGN.md を、スキル generating-design-md-and-system-html で作り直してから、もう一度実行する。', 1 FROM 引数 WHERE 全文(f) IS NOT NULL AND (SELECT e FROM 終) IS NULL;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 出, 'json', json((SELECT v FROM 結果)), '形', '../references/値.schema.json')) FROM 引数
  UNION ALL SELECT '形の外れ', json_object('理由', '書くファイル {先} の JSON(値)が形のファイルに合わない({最初})。', '次', '外れの箇所を確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '処理の途中で止まった({先} を書けない)。', '次', 'DESIGN.md を読めるかを確かめてから、もう一度実行する。', '終了', 1);
