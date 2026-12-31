-- 目的: design.md lint --format json の結果のうち contrast-ratio の warning を、半透明の背景で重ねると 4.5:1 以上のもの(translucent)、既にある DESIGN.md と同じもの(existing)、ルールの文書と同じもの(rule-document)、ほかのもの(new)に分け、errors が 0 で new が 0 件かを JSON の 1 行で出す。npm もネットワークも使わない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/classify-contrast-findings.sql draft=<下書きの lint の JSON> backdrop:=<重ねる背景の色 #RRGGBB> [existing=<既にある DESIGN.md の lint の JSON>] [rule=<ルールの文書の lint の JSON> rule2=… ]
-- 書くもの: 標準出力に JSON の 1 行(errors は下書きの summary.errors、counts は分け方ごとの件数、items は warning ごとの path、message、category、compositeRatio(半透明の色を重ねて出し直した比。半透明の色がないときは null)、pass は合格か)
-- 終了コード: 0 は合格(errors が 0 で、new が 0 件)。1 は不合格。2 は呼び出しの誤りか、JSON を読めない
CREATE TABLE 要る入力(名前 TEXT);
-- 読んだ lint の JSON。順は、下書き、既にある DESIGN.md、ルールの文書の順。
CREATE VIEW 入力(順, 名) AS
  SELECT CASE WHEN 名前 = 'draftのパス' THEN 0 WHEN 名前 = 'existingのパス' THEN 1 ELSE 2 END, substr(名前, 1, length(名前) - 3)
  FROM 値 WHERE 名前 IN ('draftのパス', 'existingのパス') OR regexp('^rule\d*のパス$', 名前);
CREATE TABLE lint(順 INTEGER, 名 TEXT, j TEXT, 読めない TEXT);
INSERT INTO lint SELECT i.順, i.名, f.中身, CASE
    WHEN e.値 IS NOT NULL THEN e.値
    WHEN ifnull(json_type(f.中身, '$.findings'), '') <> 'array' OR ifnull(json_type(f.中身, '$.summary.errors'), '') NOT IN ('integer', 'real')
      THEN 'lint の JSON でない: ' || (SELECT 値 FROM 値 WHERE 名前 = i.名 || 'のパス') END
  FROM 入力 i LEFT JOIN ファイル f ON f.名前 = i.名 LEFT JOIN 値 e ON e.名前 = i.名 || 'の誤り';
-- 重ねる背景の色。半透明の色を重ねても見える色が 1 つに決まるように、不透明の色だけを受ける。
-- backdrop の代わりに DESIGN.md の下書きの道(下書き)を渡したときは、colors の surface の不透明の色、なければ白とする。
CREATE VIEW 背景(c) AS SELECT lower(値) FROM 値 WHERE 名前 = 'backdrop'
  UNION ALL SELECT lower(ifnull(json_extract(全部の語('\n[ \t]+surface:[ \t]*["'']?(#[0-9A-Fa-f]{6})["'']?[ \t]*(?=\n|$)', ifnull(json_extract(全部の語('\n(colors:\n(?:[ \t]+.*\n?)*)', substr(t, 4, instr(substr(t, 4), char(10) || '---'))), '$[0]'), '')), '$[0]'), '#FFFFFF')) FROM (SELECT iif(substr(全文(値), 1, 4) = '---' || char(10), 全文(値), '') AS t FROM 値 WHERE 名前 = '下書き');
CREATE TABLE 指摘(順 INTEGER, i INTEGER, path TEXT, message TEXT);
INSERT INTO 指摘 SELECT l.順, f.key, json_extract(f.value, '$.path'), json_extract(f.value, '$.message')
  FROM lint l, json_each(l.j, '$.findings') f WHERE l.読めない IS NULL AND json_extract(f.value, '$.rule') = 'contrast-ratio';
-- 道具の message の textColor と backgroundColor の色。6 桁の色と、あれば 2 桁の透明度。
CREATE TABLE 色(i INTEGER, どれ TEXT, h TEXT);
INSERT INTO 色 SELECT i, k.column1, json_extract(全部の語(k.column2, lower(message)), '$[0]')
  FROM 指摘, (VALUES ('text', 'textcolor \((#[0-9a-f]+)\) on backgroundcolor \((?:#[0-9a-f]+)\)'), ('bg', 'textcolor \((?:#[0-9a-f]+)\) on backgroundcolor \((#[0-9a-f]+)\)')) k
  WHERE 順 = 0 AND message IS NOT NULL;
CREATE VIEW 値の色(i, どれ, r, g, b, a) AS
  SELECT i, どれ,
    (instr('0123456789abcdef', substr(h, 2, 1)) - 1) * 16 + instr('0123456789abcdef', substr(h, 3, 1)) - 1,
    (instr('0123456789abcdef', substr(h, 4, 1)) - 1) * 16 + instr('0123456789abcdef', substr(h, 5, 1)) - 1,
    (instr('0123456789abcdef', substr(h, 6, 1)) - 1) * 16 + instr('0123456789abcdef', substr(h, 7, 1)) - 1,
    CASE WHEN length(h) = 9 THEN ((instr('0123456789abcdef', substr(h, 8, 1)) - 1) * 16 + instr('0123456789abcdef', substr(h, 9, 1)) - 1) / 255.0 ELSE 1 END
  FROM (SELECT i, どれ, h FROM 色 UNION ALL SELECT -1, 'back', c FROM 背景)
  WHERE regexp('^#[0-9a-f]{6}([0-9a-f]{2})?$', h);
-- 半透明の背景を決まった背景に重ね、その上に文字の色を重ねる。
CREATE VIEW 下(i, r, g, b) AS SELECT x.i, x.r * x.a + k.r * (1 - x.a), x.g * x.a + k.g * (1 - x.a), x.b * x.a + k.b * (1 - x.a)
  FROM 値の色 x, 値の色 k WHERE x.どれ = 'bg' AND k.どれ = 'back';
-- WCAG の相対輝度と比
CREATE VIEW 面(i, side, r, g, b) AS
  SELECT i, 0, r, g, b FROM 下
  UNION ALL SELECT t.i, 1, t.r * t.a + u.r * (1 - t.a), t.g * t.a + u.g * (1 - t.a), t.b * t.a + u.b * (1 - t.a) FROM 値の色 t JOIN 下 u ON u.i = t.i WHERE t.どれ = 'text';
CREATE VIEW 輝度(i, side, l) AS SELECT i, side,
  0.2126 * CASE WHEN r / 255.0 <= 0.03928 THEN r / 255.0 / 12.92 ELSE pow((r / 255.0 + 0.055) / 1.055, 2.4) END
  + 0.7152 * CASE WHEN g / 255.0 <= 0.03928 THEN g / 255.0 / 12.92 ELSE pow((g / 255.0 + 0.055) / 1.055, 2.4) END
  + 0.0722 * CASE WHEN b / 255.0 <= 0.03928 THEN b / 255.0 / 12.92 ELSE pow((b / 255.0 + 0.055) / 1.055, 2.4) END
  FROM 面;
CREATE TABLE 比(i INTEGER PRIMARY KEY, v REAL);
INSERT INTO 比 SELECT t.i, floor((max(t.l, u.l) + 0.05) / (min(t.l, u.l) + 0.05) * 100 + 0.5) / 100.0
  FROM 輝度 t JOIN 輝度 u ON u.i = t.i AND u.side = 0 WHERE t.side = 1
    AND EXISTS(SELECT 1 FROM 値の色 x JOIN 値の色 y ON y.i = x.i WHERE x.i = t.i AND x.どれ = 'bg' AND y.どれ = 'text' AND (x.a < 1 OR y.a < 1));
-- 道具が重ねずに出した誤った warning を先に分け、path と message が同じ警告を持つ出どころで分ける。
CREATE VIEW 分けた(i, path, message, category, ratio) AS
  SELECT f.i, f.path, f.message, CASE
      WHEN p.v >= 4.5 THEN 'translucent'
      WHEN EXISTS(SELECT 1 FROM 指摘 o WHERE o.順 = 1 AND o.path IS f.path AND o.message IS f.message) THEN 'existing'
      WHEN EXISTS(SELECT 1 FROM 指摘 o WHERE o.順 = 2 AND o.path IS f.path AND o.message IS f.message) THEN 'rule-document'
      ELSE 'new' END,
    CASE WHEN p.v = CAST(p.v AS INTEGER) THEN CAST(p.v AS INTEGER) ELSE p.v END
  FROM 指摘 f LEFT JOIN 比 p ON p.i = f.i WHERE f.順 = 0;
CREATE VIEW 数(errors, new) AS SELECT (SELECT json_extract(j, '$.summary.errors') FROM lint WHERE 順 = 0), (SELECT count(*) FROM 分けた WHERE category = 'new');
CREATE VIEW 呼び出し(t) AS
  SELECT '知らない引数: ' || 値 FROM 値 WHERE 名前 = '余り'
  UNION ALL SELECT 'draft と backdrop の 2 つが要る' WHERE NOT EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'draftのパス') OR ifnull((SELECT c FROM 背景), '') = ''
  UNION ALL SELECT 読めない FROM (SELECT 読めない FROM lint WHERE 読めない IS NOT NULL ORDER BY 順, 名)
  UNION ALL SELECT '重ねる背景の色が #RRGGBB でない: ' || 値 FROM 値 WHERE 名前 = 'backdrop' AND NOT EXISTS(SELECT 1 FROM 値の色 WHERE どれ = 'back' AND a >= 1);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: ' || t, 'lint の JSON のファイルが design.md lint --format json の出力かと、backdrop が #RRGGBB の色かを確かめてから、もう一度実行する。', 2 FROM 呼び出し;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(json_object(
      'errors', errors,
      'counts', json_object('translucent', (SELECT count(*) FROM 分けた WHERE category = 'translucent'), 'existing', (SELECT count(*) FROM 分けた WHERE category = 'existing'),
        'rule-document', (SELECT count(*) FROM 分けた WHERE category = 'rule-document'), 'new', new),
      'items', json((SELECT json_group_array(json_object('path', path, 'message', message, 'category', category, 'compositeRatio', ratio) ORDER BY i) FROM 分けた)),
      'pass', json(CASE WHEN errors = 0 AND new = 0 THEN 'true' ELSE 'false' END)) || '') FROM 数
  UNION ALL SELECT '終了', CASE WHEN errors = 0 AND new = 0 THEN 0 ELSE 1 END FROM 数;
