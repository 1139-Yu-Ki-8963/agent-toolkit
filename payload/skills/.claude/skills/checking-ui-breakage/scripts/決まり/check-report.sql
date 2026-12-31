-- 後に: facts-common.sql
-- 文の欄だけの記入 texts.json を、形と直す場所(決まり/facts-common.sql)で確かめ、レポートの下書き draft.json の番号と、文の決まりと照らし合わせ、合うときは 2 つからレポートの中身 report.json を書く。数で決まる欄は、下書きのままにする
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/check-report.sql" tmp:=<一時フォルダ> [base:=<直す場所のファイルの基準にする作業フォルダ。既定は今のフォルダ>]
-- 読む: <一時フォルダ> の draft.json、texts.json、photos.json(ないときは、photo.frames が空の直すところだけが、赤い枠が囲んでいる所を空にできる)
-- 終了: 0 は合格(「合っている:」の 1 行)、1 は直せる外れ(「外れ:」の行。2 回直しても外れたときは「進展なし:」の行も)、6 は決まらない、2 は読めないファイルか引数の誤り
-- 消してよい: {"フォルダ": "{tmp}/attempts", "名前": "texts"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 一時(d) AS SELECT rtrim(値, '/') FROM 値 WHERE 名前 = 'tmp' AND 値 <> '';
CREATE VIEW 記入(種類, 道, 基準, tmp) AS SELECT 'texts', d || '/texts.json', COALESCE((SELECT 値 FROM 値 WHERE 名前 = 'base'), ''), d FROM 一時;
CREATE TABLE 下書き AS SELECT 読み解く(全文(d || '/draft.json')) AS j, 読み解く(全文(d || '/photos.json')) AS 写真 FROM 一時;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '文の欄', '文の欄を確かめられない(' || 理由 || ')。', 'texts.json が JSON の形かを確かめてから、もう一度実行する。', 2 FROM (
  SELECT '使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/check-report.sql" tmp:=<一時フォルダ> [base:=<作業フォルダ>]' AS 理由 WHERE NOT EXISTS (SELECT 1 FROM 一時) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 'draft.json を JSON として読めない' FROM 下書き WHERE j IS NULL
  UNION ALL SELECT '下書きが fixes と decisions の配列を持たない。draft.json に fixes と decisions の配列を書いてください。' FROM 下書き WHERE j IS NOT NULL AND NOT (json_type(j, '$.fixes') IS 'array' AND json_type(j, '$.decisions') IS 'array')
  UNION ALL SELECT 'texts.json を JSON として読めない' FROM 記入の中身 WHERE j IS NULL
  UNION ALL SELECT 理由 FROM 確かめられない);
CREATE TABLE 区分(p INTEGER, part TEXT, label TEXT);
INSERT INTO 区分 VALUES (1, 'fixes', '直すところ'), (2, 'decisions', '決めてほしいこと');
CREATE TABLE 欄(p INTEGER, k INTEGER, 名 TEXT, 呼び名 TEXT);
INSERT INTO 欄 VALUES (1, 1, 'title', '題'), (1, 2, 'expected', '本来の表示'), (1, 3, 'actual', '実際の表示'), (1, 4, 'frameLabel', '赤い枠が囲んでいる所'), (1, 5, 'fix', '直し方'),
  (2, 1, 'title', '題'), (2, 2, 'expected', '本来の表示'), (2, 3, 'actual', '実際の表示'), (2, 4, 'candidates', '候補'), (2, 5, 'recommend', '勧めと理由');
CREATE TABLE 語(種 INTEGER, w TEXT);
INSERT INTO 語 VALUES (1, '確かめていない'), (1, '未確認'), (2, '最悪'), (2, '見本'), (3, '入れ物'), (3, '箱'), (3, '帯'), (3, '要素'), (3, 'サロゲートペア'), (3, '禁則'), (3, 'null'),
  (4, 'ふだんの幅'), (4, '320px'), (4, '狭い画面'), (4, '広い画面'), (4, '最大の幅'), (4, '拡大'), (4, '暗い配色');
CREATE VIEW 書いた件(p, i, no, t) AS SELECT p, e.key, e.value ->> '$.no', e.value FROM 区分, 記入の中身, json_each(j, '$.' || part) e WHERE 形 ->> '$.code' = 0;
CREATE VIEW 下書きの件(p, i, no, x) AS SELECT p, e.key, e.value ->> '$.no', e.value FROM 区分, 下書き, json_each(j, '$.' || part) e;
-- 下書きの件に、同じ番号の最後の文の欄を入れる。決めてほしいことの「実際の表示」は、下書きに文があれば下書きの文を使う
CREATE VIEW 件(p, i, 位置, no, x, t, r) AS SELECT d.p, d.i, COALESCE(w.i, d.i), d.no, d.x, w.t, CASE WHEN w.t IS NULL THEN d.x WHEN d.p = 1
    THEN json_set(d.x, '$.title', w.t ->> '$.title', '$.expected', w.t ->> '$.expected', '$.actual', w.t ->> '$.actual', '$.frameLabel', w.t ->> '$.frameLabel', '$.fix', w.t ->> '$.fix', '$.where', json(w.t -> '$.where'))
    ELSE json_set(d.x, '$.title', w.t ->> '$.title', '$.expected', w.t ->> '$.expected', '$.actual', iif(刈る(d.x ->> '$.actual') <> '', d.x ->> '$.actual', w.t ->> '$.actual'), '$.candidates', w.t ->> '$.candidates', '$.recommend', w.t ->> '$.recommend') END
  FROM 下書きの件 d LEFT JOIN 書いた件 w ON w.p = d.p AND w.i = (SELECT MAX(i) FROM 書いた件 z WHERE z.p = d.p AND z.no = d.no);
CREATE VIEW 文(p, i, 所, no, k, 名, 呼び名, v) AS SELECT c.p, i, part || '[' || 位置 || ']', no, k, 名, 呼び名, r ->> ('$.' || 名) FROM 件 c JOIN 区分 USING (p) JOIN 欄 USING (p);
CREATE VIEW 指す(p, i, k, 所, 呼び名, m, label, n) AS SELECT p, i, k, 所 || '.' || 名, 呼び名, a.value, iif(a.value GLOB '直すところ*', '直すところ', '決めてほしいこと'), CAST(ltrim(replace(replace(a.value, '直すところ', ''), '決めてほしいこと', '')) AS INTEGER) FROM 文, json_each(全部の語('(?:直すところ|決めてほしいこと) ?\d+', COALESCE(v, ''))) a;
CREATE VIEW 番号の外れ(順, 道, 理由) AS
  SELECT printf('0%d0%05d', p, w.i), part || '[' || w.i || '].no', label || ' ' || no || CASE WHEN EXISTS (SELECT 1 FROM 下書きの件 d WHERE d.p = w.p AND d.no = w.no) THEN ' が 2 回ある' ELSE ' は、下書きにない番号' END FROM 書いた件 w JOIN 区分 USING (p)
    WHERE NOT EXISTS (SELECT 1 FROM 下書きの件 d WHERE d.p = w.p AND d.no = w.no) OR EXISTS (SELECT 1 FROM 書いた件 z WHERE z.p = w.p AND z.no = w.no AND z.i < w.i)
  UNION ALL SELECT printf('0%d1%05d', p, i), part, label || ' ' || no || ' の文の欄が、texts.json にない' FROM 件 JOIN 区分 USING (p) WHERE t IS NULL;
CREATE VIEW 文の外れ(p, i, k, s, 道, 理由) AS
  SELECT p, i, k, 0, 所 || '.' || 名, 呼び名 || 'が空' FROM 文 WHERE COALESCE(刈る(v), '') = '' AND NOT (名 = 'frameLabel' AND EXISTS (SELECT 1 FROM 下書きの件 d, 下書き WHERE d.p = 1 AND d.i = 文.i AND (d.x -> '$.photo.frames' = '[]' OR 写真 -> ('$.fixes."' || d.no || '".frames') = '0')))
  UNION ALL SELECT p, i, k, 種 * 100 + 語.rowid, 所 || '.' || 名, 呼び名 || CASE 種 WHEN 1 THEN 'が「' || w || '」を持つ' WHEN 2 THEN 'が「' || w || '」を持つ(「点検用のデータ」「ふだんのデータ」と書く)' ELSE 'が、直し方と直す場所のほかに書かない語「' || w || '」を持つ' END FROM 文, 語
    -- 作りの言葉は、かぎかっこで引いた画面の文字を除いて探す
    WHERE 種 < 4 AND (種 < 3 OR 名 <> 'fix') AND instr(iif(種 = 3, (SELECT group_concat(value, '') FROM json_each(分ける(v, '「[^」]*」'))), v), w) > 0
  UNION ALL SELECT p, i, k, 400, 所, 呼び名 || iif(instr(m, ' ') = 0, 'が、空白のない「' || m || '」を持つ(「' || label || ' ' || n || '」と書く)', 'が、ない「' || label || ' ' || n || '」を指す') FROM 指す WHERE instr(m, ' ') = 0 OR NOT EXISTS (SELECT 1 FROM 下書きの件 d JOIN 区分 b USING (p) WHERE b.label = 指す.label AND d.no = n)
  UNION ALL SELECT c.p, c.i, 6, w.key * 1000 + iif(語.rowid IS NULL, 0, 語.rowid), 'fixes[' || 位置 || '].where[' || w.key || '].text', CASE 種 WHEN 1 THEN 'text が「' || 語.w || '」を持つ' WHEN 2 THEN 'text が「' || 語.w || '」を持つ(「点検用のデータ」「ふだんのデータ」と書く)' ELSE 'text が空' END
    FROM 件 c, json_each(r, '$.where') w LEFT JOIN 語 ON 種 < 3 AND instr(w.value ->> '$.text', 語.w) > 0 WHERE c.p = 1 AND w.type = 'object' AND (語.w IS NOT NULL OR 刈る(w.value ->> '$.text') = '')
  UNION ALL SELECT p, i, 7, 0, 所 || '.recommend', 呼び名 || 'が「。」を持たない(勧めを 1 文で言い切り、続けて理由を書く)' FROM 文 WHERE 名 = 'recommend' AND 刈る(v) <> '' AND instr(v, '。') = 0
  -- 候補は読点で並べさせ、候補が 1 つで勧めの初めの 1 文と同じときだけ許す
  UNION ALL SELECT c.p, c.i, 7, 1, c.所 || '.candidates', c.呼び名 || 'が読点「、」を持たない(候補を読点で並べる)' FROM 文 c JOIN 文 m ON m.p = c.p AND m.i = c.i AND m.名 = 'recommend' WHERE c.名 = 'candidates' AND 刈る(c.v) <> '' AND instr(c.v, '、') = 0
    AND iif(substr(刈る(c.v), -1) = '。', substr(刈る(c.v), 1, length(刈る(c.v)) - 1), 刈る(c.v)) <> 刈る(分ける(COALESCE(m.v, ''), '。') ->> '$[0]')
  UNION ALL SELECT p, i, 8, 0, 所 || '.title', '題が 40 字を超える(' || length(v) || ' 字)' FROM 文 WHERE 名 = 'title' AND length(v) > 40
  UNION ALL SELECT p, i, 8, 語.rowid, 所 || '.title', '題が条件の語「' || w || '」を持つ' FROM 文, 語 WHERE 名 = 'title' AND 種 = 4 AND instr(v, w) > 0;
CREATE VIEW 追加の外れ(順, 道, 理由) AS SELECT * FROM 番号の外れ UNION ALL SELECT printf('1%d%05d%d%09d', p, i, k, s), 道, 理由 FROM 文の外れ;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json(j)) FROM 回数を書く
  UNION ALL SELECT '書く', json_array(json_object('先', d || '/report.json', 'json', json(json_set(j, '$.fixes', json((SELECT json_group_array(json(r) ORDER BY i) FROM 件 WHERE p = 1)), '$.decisions', json((SELECT json_group_array(json(r) ORDER BY i) FROM 件 WHERE p = 2)))))) FROM 一時, 下書き, 判定 WHERE 結果 = '合格'
  UNION ALL SELECT '書けない', json_object('理由', '文の欄を確かめられない({先} を書けない)。', '次', 'texts.json が JSON の形かを確かめてから、もう一度実行する。')
  UNION ALL SELECT '消す', json_array(p) FROM 回数の道, 判定 WHERE 結果 = '合格'
  UNION ALL SELECT '表示', iif(結果 = '合格', (SELECT json_array('合っている: 直すところ ' || json_array_length(j, '$.fixes') || ' 件、決めてほしいこと ' || json_array_length(j, '$.decisions') || ' 件(書いた: ' || 解く(d) || '/report.json)') FROM 下書き, 一時), (SELECT json_group_array(行 ORDER BY n) FROM 確かめの行)) FROM 判定
  UNION ALL SELECT '終了', 1 FROM 判定 WHERE 結果 IN ('外れ', '進展なし')
  UNION ALL SELECT '後で中止', json_object('理由', (SELECT group_concat(行, '、' ORDER BY n) FROM 確かめの行), '次', 'その行が挙げた欄を、リファレンス references/記入の書き方.md の「文の欄の書き方」の章で確かめて書き直してから、もう一度実行する。', '終了', 6) FROM 判定 WHERE 結果 = '決まらない';
