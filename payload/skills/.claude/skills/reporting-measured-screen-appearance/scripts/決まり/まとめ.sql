-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ decide-input.sql
-- 目的: 依頼の文面から、画面のパス(/ で始まるパスか、URL のパス。実在するフォルダのパスは除く)の一覧と、アプリのリポジトリ(依頼の文面にある、実在するフォルダの絶対パスのうち最初のもの。なければ作業のフォルダの git の根、それもなければ作業のフォルダ)と、結果のフォルダ(調べるスキルの結果のフォルダ design-inventory-results/ の下の、日時のフォルダ)と、開始日時を決める
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/decide-input.sql 作業:="<作業のフォルダ>" 依頼:="<依頼の文面>" [日時:=YYYY-MM-DDTHH:MM(テストのときだけ)]
-- 出すもの: 標準出力に {"アプリのリポジトリ", "画面のパス", "結果のフォルダ", "開始日時"} の 1 行の JSON
-- 終了コード: 0 は決めた(画面のパスが 0 件のときも 0)。1 はアプリのリポジトリがフォルダでない。2 は呼び出しの誤り
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT 解く((SELECT 値 FROM 値 WHERE 名前 = '作業')) w, ifnull((SELECT 値 FROM 値 WHERE 名前 = '依頼'), '') q,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '日時'), strftime('%Y-%m-%dT%H:%M', 'now', 'localtime')) t,
  ((SELECT count(*) FROM 値 WHERE 名前 IN ('作業', '依頼')) = 2 AND NOT EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')) ok;
-- URL は、パスの部分だけを画面のパスにする(文の区切りの記号を終わりから除き、「?」と「#」より前を取る)
CREATE VIEW url AS SELECT j.key i, j.value v FROM 引数, json_each(全部の語('https?://[^\s/"''`「」()()、。]+(/[^\s"''`「」()()、。,]*)?', 引数.q)) j WHERE substr(j.value, 1, 1) = '/';
-- URL の中のパスをもう一度拾わないように、URL を先に当てる。語の途中の /(a/b、~/x、./x)は、画面のパスの始まりでないので除く
CREATE VIEW 語 AS SELECT j.key i, rtrim(j.value, '.:;、。,)」』') p FROM 引数, json_each(全部の語('https?://[^\s"''`「」()()、。]+|(?<![\w.:~-])/[^\s"''`「」()()、。,]+', 引数.q)) j WHERE substr(j.value, 1, 1) = '/';
CREATE VIEW 画面 AS SELECT p, min(順) 順 FROM (
  SELECT rtrim(CASE WHEN instr(replace(v, '#', '?'), '?') > 0 THEN substr(v, 1, instr(replace(v, '#', '?'), '?') - 1) ELSE v END, '.:;、。,)」』') p, i 順 FROM url
  UNION ALL SELECT CASE WHEN instr(replace(p, '#', '?'), '?') > 0 THEN substr(p, 1, instr(replace(p, '#', '?'), '?') - 1) ELSE p END, 1000000000 + i FROM 語 WHERE NOT フォルダか(p)) GROUP BY p;
-- git の根: 作業のフォルダの実体から上へたどり、HEAD を持つ .git のフォルダか、worktree の .git のファイルがある最初のフォルダ(.git の中にいるときは、なし)
CREATE VIEW 根 AS WITH RECURSIVE 上(n, d) AS (SELECT 0, 実体(w) FROM 引数 WHERE 実体(w) IS NOT NULL AND instr(実体(w) || '/', '/.git/') = 0 UNION ALL SELECT n + 1, 親(d) FROM 上 WHERE 親(d) <> d)
  SELECT d FROM 上 WHERE ファイルか(d || '/.git') OR 在るか(d || '/.git/HEAD') ORDER BY n LIMIT 1;
CREATE VIEW 決定 AS SELECT 解く(coalesce((SELECT p FROM 語 WHERE フォルダか(p) ORDER BY i LIMIT 1), (SELECT d FROM 根), w)) a, t FROM 引数 WHERE ok;
-- 調べられない長さの語(道の全体が 1024 バイト以上か、あるフォルダの下の名前が UTF-16 で 256 単位以上)は、終了コード 1 で止める(置き換える前の stat の例外と同じ)
CREATE VIEW 長すぎる語 AS WITH RECURSIVE 部(p, 前, 残り) AS (SELECT p, '', substr(p, 2) || '/' FROM 語
  UNION ALL SELECT p, 前 || '/' || substr(残り, 1, instr(残り, '/') - 1), substr(残り, instr(残り, '/') + 1) FROM 部 WHERE 残り <> '')
  SELECT p FROM 語 WHERE length(CAST(p AS BLOB)) >= 1024
  UNION ALL SELECT p FROM 部 WHERE 残り <> '' AND length(substr(残り, 1, instr(残り, '/') - 1)) + json_array_length(全部の語('[\uD800-\uDBFF]', substr(残り, 1, instr(残り, '/') - 1))) > 255 AND フォルダか(CASE 前 WHEN '' THEN '/' ELSE 前 END);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/まとめ.sql/decide-input.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/decide-input.sql" 作業:="<作業のフォルダ>" 依頼:="<依頼の文面>" の形で、もう一度実行する。', 2 FROM 引数 WHERE NOT ok
  UNION ALL SELECT p, '依頼の文に、フォルダかどうかを調べられない長さの / で始まる語がある。', '依頼の文の長すぎる語を直して、もう一度依頼する。', 1 FROM 長すぎる語, 引数 WHERE ok
  UNION ALL SELECT a, 'アプリのリポジトリを決められない。', 'アプリのリポジトリの絶対パスを依頼の文に書いて、もう一度依頼する。', 1 FROM 決定 WHERE NOT フォルダか(a);
-- 同じ名前の日時のフォルダが既にあるときは、1 分ずつ進めて、ないものにする
CREATE VIEW 分 AS WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n, 決定 WHERE 在るか(a || '/design-inventory-results/' || strftime('%Y-%m-%d-%H%M', t, i || ' minutes'))) SELECT max(i) i FROM n;
CREATE VIEW 出力 AS SELECT CASE WHEN substr((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ'), 1, 1) = '/' THEN a ELSE replace(a, char(92), '/') END a,
  strftime('%Y-%m-%d-%H%M', t, i || ' minutes') 名, strftime('%Y-%m-%dT%H:%M:00', t, i || ' minutes') 時 FROM 決定, 分;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(json_object('アプリのリポジトリ', a, '画面のパス', json((SELECT json_group_array(p) FROM (SELECT p FROM 画面 ORDER BY 順))), '結果のフォルダ', a || '/design-inventory-results/' || 名, '開始日時', 時) || '') FROM 出力;
-- ■ group-parts.sql
-- 目的: 画面で測った要素を、部品の使いみちの表(assets/部品の使いみちの表.json)で 9 つの部品の使いみちに分け、使いみちごとに、タグとクラスと見た目が同じ要素を 1 件にまとめて、回数の多い順の見た目の種類にする
-- 使い方: 決まり/まとめ.sql/補った版.sql が先に読む。表「ファイル」の 表(部品の使いみちの表の中身)と 画面(測った画面の配列)から、ビュー「画面の部品」を作る
-- 出すもの: ビュー「画面の部品」の欄 v。(使いみち、標準のタグ、見た目の種類)の配列。結果の JSON の欄「画面に出た部品」にする
-- 結果の JSON の欄の順(作るスキルの見本の画面の部品の並びと同じ)
CREATE VIEW 順(i, 使いみち) AS VALUES (1, '画面の題名'), (2, 'ボタン'), (3, '入力欄'), (4, '選択欄'), (5, 'メッセージの欄'), (6, '一覧の表'), (7, '一覧の見出しのセル'), (8, '一覧のセル'), (9, 'ページ送りのリンク');
-- 条件は、表の順に 1 行ずつ。条件の中の欄は「かつ」で結ぶ
CREATE VIEW 条件 AS SELECT r.key ri, r.value ->> '使いみち' 使いみち, r.value ->> '標準のタグ' 標準, c.value c FROM ファイル, json_each(ファイル.中身, '$.使いみち') r, json_each(r.value, '$.条件') c WHERE ファイル.名前 = '表';
CREATE VIEW 要素 AS SELECT s.key si, e.key ei, s.value ->> '画面のパス' 画面, e.value e, e.value ->> 'タグ' タグ, lower(e.value ->> 'タグ') 小,
  lower(ifnull(e.value ->> '種類の属性', '')) 属性, ifnull(e.value ->> '独自のタグ', 0) 独自
  FROM ファイル, json_each(ファイル.中身) s, json_each(s.value, '$.要素') e WHERE ファイル.名前 = '画面';
-- 要素の使いみちは、表を上から見て最初に当たった物。当たらない要素は出さない
CREATE VIEW 分け AS SELECT x.*, (SELECT ri FROM 条件 c WHERE
    (c.c -> 'タグ' IS NULL OR EXISTS(SELECT 1 FROM json_each(c.c, '$.タグ') WHERE value = x.小))
    AND (c.c -> '種類の属性' IS NULL OR EXISTS(SELECT 1 FROM json_each(c.c, '$.種類の属性') WHERE value = x.属性))
    AND (c.c -> 'クラスに含む語' IS NULL OR EXISTS(SELECT 1 FROM json_each(x.e, '$.クラス') k, json_each(c.c, '$.クラスに含む語') w WHERE instr(lower(k.value), w.value) > 0))
    AND (c.c -> '独自のタグ名に含む語' IS NULL OR (x.独自 AND EXISTS(SELECT 1 FROM json_each(c.c, '$.独自のタグ名に含む語') w WHERE instr(x.小, w.value) > 0)))
    -- 「th」のような短い語は、含むかどうかだけでは別の語の一部にも当たるので、表が正規表現で書いた区切りの位置で比べる
    AND (c.c ->> '独自のタグ名の正規表現' IS NULL OR (x.独自 AND regexp(c.c ->> '独自のタグ名の正規表現', x.小)))
  ORDER BY ri LIMIT 1) ri FROM 要素 x;
-- クラスを書いた順が違っても同じ見た目の要素を 1 件にまとめる。クラスは、呼ぶ側が並べ替えて渡す
CREATE VIEW 件 AS SELECT si * 1000000000 + ei 番, c.使いみち, 画面, e, タグ,
  (SELECT json_group_array(value) FROM (SELECT value FROM json_each(x.e, '$.クラス') ORDER BY key)) クラス,
  e -> '種類の属性' 属性,
  (SELECT json_object('背景の色', 見 -> '背景の色' -> '値', '文字の色', 見 -> '文字の色' -> '値', '書体', 見 -> '書体' -> '値', '文字の大きさ', 見 -> '文字の大きさ' -> '値', '文字の太さ', 見 -> '文字の太さ' -> '値', '行の高さ', 見 -> '行の高さ' -> '値', '内側の余白', 見 -> '内側の余白' -> '値', '外側の余白', 見 -> '外側の余白' -> '値', '枠線', 見 -> '枠線' -> '値', '角の丸み', 見 -> '角の丸み' -> '値') FROM (SELECT x.e -> '見た目' 見)) 見た目
  FROM 分け x JOIN (SELECT DISTINCT ri, 使いみち FROM 条件) c USING (ri);
CREATE VIEW 組 AS SELECT 使いみち, タグ, クラス, ifnull(属性, 'null') 属性, 見た目, count(*) 回数, min(番) 初 FROM 件 GROUP BY 使いみち, タグ, クラス, ifnull(属性, 'null'), 見た目;
CREATE VIEW 当たり AS SELECT 件.使いみち, 件.タグ, 件.クラス, ifnull(件.属性, 'null') 属性, 件.見た目, 件.画面, a.value -> 'css' css FROM 件, json_each(件.e, '$.見た目') a
  WHERE a.key IN ('背景の色', '文字の色', '書体', '文字の大きさ', '文字の太さ', '行の高さ', '内側の余白', '外側の余白', '枠線', '角の丸み');
-- 多く使われている見た目から並べる。同じ回数の件は、見た目の文字の順(同じ見た目は、先に出た順)。画面のパスと css は、測った順に依らない並びにする
CREATE VIEW 種類 AS SELECT 使いみち, json_object('タグ', タグ, 'クラス', json(クラス), '種類の属性', json(属性), '見た目', json(見た目), '回数', 回数,
  '画面のパス', json((SELECT json_group_array(画面) FROM (SELECT DISTINCT 画面 FROM 当たり t WHERE t.使いみち = g.使いみち AND t.タグ = g.タグ AND t.クラス = g.クラス AND t.属性 = g.属性 AND t.見た目 = g.見た目 ORDER BY 画面))),
  '決めているcss', json((SELECT json_group_array(json_object('ファイル', f, '種類', k)) FROM (SELECT DISTINCT css ->> 'ファイル' f, css ->> '種類' k FROM 当たり t WHERE t.使いみち = g.使いみち AND t.タグ = g.タグ AND t.クラス = g.クラス AND t.属性 = g.属性 AND t.見た目 = g.見た目 AND css IS NOT NULL AND css <> 'null' ORDER BY k || f)))) v, 回数, 見た目, 初 FROM 組 g;
CREATE VIEW 画面の部品(v) AS SELECT (SELECT json_group_array(json(o)) FROM (
  SELECT json_object('使いみち', o.使いみち, '標準のタグ', (SELECT 標準 FROM 条件 c WHERE c.使いみち = o.使いみち LIMIT 1),
    '見た目の種類', json((SELECT json_group_array(json(v)) FROM (SELECT v FROM 種類 k WHERE k.使いみち = o.使いみち ORDER BY 回数 DESC, 見た目, 初)))) o
  FROM 順 o WHERE EXISTS(SELECT 1 FROM 件 WHERE 件.使いみち = o.使いみち) ORDER BY o.i));
-- ■ 前提の確かめ.sql
-- step 3-1 で、アプリのリポジトリに、setting-up-e2e-test-harness が作った e2e/ があって準備の検査に合格していることと、調べるスキルの結果(design-inventory-results/ の下の、欄「画面の測定」を持たない、いちばん新しい日時のフォルダ)があって、その引用が今のファイルと合うことを確かめ、元の結果のハッシュ値(JSON と HTML の sha256)を一時フォルダに書く(結果の形と引用は、共通の 決まり/まとめ.sql/調査結果を読む.sql が確かめる)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/前提の確かめ.sql 動作:=前提 プロジェクト:=<アプリのリポジトリ> 一時:=<一時フォルダ>
-- 終了コード: 0 は前提がそろっている。1 は e2e/ がないか準備の検査に合格していない、または調べるスキルの結果がないか、読めないか、古い形か、形か引用が合わない。2 は呼び出しの誤りか、元の結果の指紋.json を書けないか確かめられない。127 は、e2e/ の準備のうち node_modules の中だけがない
-- 後に: ../../../共通/scripts/決まり/まとめ.sql/調査結果を読む.sql
-- 後に: まとめ.sql/調査の理由.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT 解く(v ->> 'プロジェクト') 根, v ->> '一時' 一時, v ->> '余り' 余り FROM (SELECT json_group_object(名前, 値) v FROM 値);
CREATE TABLE 準備 AS SELECT 読み解く(全文(根 || '/e2e/info/準備情報.json')) v FROM 引;
CREATE TABLE 結果 AS SELECT value 日時, 根 || '/design-inventory-results/' || value d, 根 || '/design-inventory-results/' || value || '/画面の見た目の現状調査結果.json' p FROM 引, json_each(一覧(根 || '/design-inventory-results', 0)) WHERE regexp('^\d{4}-\d{2}-\d{2}-\d{4}$', value);
-- 読めない結果を飛ばして前の日時の結果に戻ると、古い画面に測った値を補うので、読めない結果も選ぶ(決まり/まとめ.sql/調査結果を読む.sql が読めないと分かり、決まりが止める)
CREATE TABLE 元 AS SELECT d, p FROM 結果 WHERE 在るか(p) AND json_type(読み解く(全文(p)), '$.画面の測定') IS NULL ORDER BY 日時 DESC LIMIT 1;
-- 選んだ元の結果を、決まり/まとめ.sql/調査結果を読む.sql が読む
INSERT OR REPLACE INTO 値 SELECT '調査結果', p FROM 元;
CREATE VIEW 無い物 AS SELECT value f, key k FROM 引, json_each('["e2e.config.ts","lib/run-e2e.mjs","lib/users.mjs","lib/auth.setup.e2e.ts","info/準備情報.json","info/記録.json","node_modules/e2e/package.json"]') WHERE NOT 在るか(根 || '/e2e/' || value);
-- 無い物が node_modules の中だけのときは、仕組みはできているので、終了コード 127 で返し、step 3-1 が、入れてよいかを 1 回だけ聞く
CREATE VIEW 入れれば続く AS SELECT count(*) = 1 AND max(f) = 'node_modules/e2e/package.json' AS か FROM 無い物;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/まとめ.sql/前提の確かめ.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/前提の確かめ.sql" 動作:=前提 プロジェクト:="<アプリのリポジトリ>" 一時:="<一時フォルダのパス>" の形で、もう一度実行する。', 2 FROM 引 WHERE ifnull(根, '') = '' OR ifnull(一時, '') = '' OR 余り IS NOT NULL
  UNION ALL SELECT 'e2e', 'e2e/ に ' || (SELECT f FROM 無い物) || ' がない。', 'AI が、step 3-1 で、入れてよいかを 1 回だけ聞き、入れてから、この step を続ける。', 127 WHERE (SELECT か FROM 入れれば続く)
  UNION ALL SELECT 'e2e', 理由 || '。', 'setting-up-e2e-test-harness で E2E テストを実行する仕組みを作る。', 1 FROM (
    SELECT 根 || '/e2e がない(e2e/ の仕組みがない)' 理由 FROM 引 WHERE NOT フォルダか(根 || '/e2e')
    UNION ALL SELECT 'e2e/ に ' || group_concat(f, '、' ORDER BY k) || ' がない(準備の検査に合格していない)' FROM 無い物 WHERE NOT (SELECT か FROM 入れれば続く) HAVING count(*) > 0
    UNION ALL SELECT 'e2e/info/準備情報.json を JSON として読めない' FROM 準備 WHERE v IS NULL
    UNION ALL SELECT 'e2e/ の準備の検査に合格していない(' || group_concat((value ->> 'file') || ': ' || ifnull(value ->> 'lastCheck', '記録がない'), '、' ORDER BY key) || ')' FROM 準備, json_each(v, '$.プロジェクトが持つ部品') WHERE substr(ifnull(value ->> 'lastCheck', ''), 1, 2) <> '合格' HAVING count(*) > 0)
  UNION ALL SELECT '調べるスキルの結果', '調べるスキルの結果(design-inventory-results/ の下の画面の見た目の現状調査結果.json)がない。', 'reporting-repository-design-inventory を先に流す。', 1 WHERE NOT EXISTS(SELECT 1 FROM 元)
  UNION ALL SELECT '一時', 一時 || ' がないので、元の結果の指紋.json を書けない。', '一時フォルダに書けるかを確かめてから、もう一度依頼する。', 2 FROM 引 WHERE NOT フォルダか(一時)
  UNION ALL SELECT '調べるスキルの結果', 理由, 次, 1 FROM 調査の理由
  UNION ALL SELECT '引用', '元の結果 ' || p || ' の引用が、今のファイルと合わない(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(引用の外れ) WHERE key < 3) || ')。', (SELECT 次 FROM 調査の次), 1 FROM 元, 調査 WHERE 戻した形 IS NOT NULL AND json_array_length(引用の外れ) > 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '元', json_quote(p) FROM 元
  UNION ALL SELECT '書く', json_array(json_object('先', つなぐ(一時, '元の結果の指紋.json'), 'json', json_object('json', ハッシュ(p), 'html', ハッシュ(d || '/画面の見た目の現状調査結果.html'), 'フォルダ', d), '形', '../references/元の結果の指紋.schema.json')) FROM 元, 引
  UNION ALL SELECT '表示', json_array(json_object('e2eのフォルダ', 根 || '/e2e', '元の結果のフォルダ', d) || '') FROM 元, 引
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかを確かめてから、もう一度依頼する。', '終了', 2);
-- ■ 権限の材料.sql
-- step 4-1 で、画面ごとに開ける権限のグループを決める材料として、準備情報の権限のグループとその出典、利用者、画面のパスかそこから作った鍵を持つ文書の行(前後 2 行、当たった鍵、見出しと識別子をたどったつながりの行つき。画面ごとに 20 行、つながりは 1 行に 30 行まで)を、一時フォルダの 権限の材料.json に書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/権限の材料.sql 動作:=材料 プロジェクト:=<アプリのリポジトリ> e2e:=<e2e のフォルダ> 一時:=<一時フォルダ> 画面1:=<画面のパス> 画面2:=…
-- 終了コード: 0 は書いた。2 は呼び出しの誤りか、読めないか書けないか、形のファイルに合わない
-- 読めないフォルダ: {"終了":2,"理由":"e2e/lib/users.mjs か、アプリのリポジトリの文書を読めない({道}: {コード})。","次":"e2e/info/準備情報.json と e2e/lib/users.mjs を確かめてから、もう一度依頼する。"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT v ->> 'プロジェクト' 案件, v ->> '一時' 一時, 読み解く(全文(道(v ->> 'e2e', 'info/準備情報.json'))) 情報, ifnull(v ->> 'プロジェクト', '') = '' OR ifnull(v ->> 'e2e', '') = '' OR ifnull(v ->> '一時', '') = '' OR v ->> '画面1' IS NULL OR v ->> '余り' IS NOT NULL 誤 FROM (SELECT json_group_object(名前, 値) v FROM 値);
CREATE TABLE 権限 AS SELECT key i, value v FROM 引, json_each(情報, '$.categories.アカウント.roles');
CREATE TABLE 欄 AS SELECT key i, value v, value ->> 'name' 名 FROM 引, json_each(情報, '$.categories.画面.facts');
-- 公開のパスの頭。終わりに「/」があってもなくても、同じ頭として扱う
CREATE TABLE 頭 AS SELECT ifnull((SELECT iif(substr(h, -1) = '/', substr(h, 1, length(h) - 1), h) FROM (SELECT iif(json_type(v, '$.value') = 'text' AND v ->> 'value' <> 'なし', v ->> 'value', '') h FROM 欄 WHERE 名 = '公開パスの頭' ORDER BY i LIMIT 1)), '') h;
-- 準備情報の欄の名前は調べた人が付けるので、「道筋」か「ルート」を持つ名前を、画面の道筋の定義とみなす
CREATE TABLE 道筋 AS SELECT row_number() OVER (ORDER BY 順, t.key) n, t.value t FROM (SELECT min(欄.i * 1000 + e.key) 順, e.value ->> '$.source.file' f FROM 欄, json_each(v, '$.evidence') e WHERE regexp('道筋|ルート', 名) AND 名 <> '公開パスの頭' AND ifnull(e.value ->> '$.source.file', '') <> '' GROUP BY f), 引,
  json_each(分ける(全文(CASE WHEN ファイルか(道(案件, f)) THEN 道(案件, f) WHEN ファイルか(道(案件, 'e2e/' || f)) THEN 道(案件, 'e2e/' || f) END), '\r?\n')) t;
CREATE TABLE 画面 AS SELECT CAST(substr(名前, 3) AS INTEGER) s, 値 p, CASE WHEN h <> '' AND (値 = h OR substr(値, 1, length(h) + 1) = h || '/') THEN ifnull(nullif(substr(値, length(h) + 1), ''), '/') ELSE 値 END 素 FROM 値, 頭 WHERE regexp('^画面\d+$', 名前);
-- 探す鍵。道筋の定義の行からは、引用符で囲んだページとファイルの名前を、文書での書き方に合わせて、拡張子と相対パスの頭を除いて取り出す。「/」も拡張子もない語は、コマンドの設定の値と見分けられないので除く
CREATE TABLE 鍵 AS SELECT s, 1 類, 0 順, '画面のパス' 種類, p 値 FROM 画面 UNION ALL SELECT s, 2, 0, '公開のパスの頭を除いたパス', 素 FROM 画面 WHERE 素 <> p;
INSERT INTO 鍵 SELECT s, 3, min(順), '道筋の定義の名前', 値 FROM (SELECT s, n * 10000 + w.key * 2 + b.key 順, b.value 値 FROM (SELECT s, 素, n, t FROM 画面, 道筋 WHERE instr(t, 素) > 0), json_each(全部の語('[''"`]([^''"`\s]+)[''"`]', t)) w, json_each(全部の語('^(?:\.{1,2}/)*(?:@/)?(.*?)(?:\.[A-Za-z0-9]+)?$', w.value)) x, json_each(json_array(x.value, 全部の語('[^/]*$', x.value) ->> 0)) b
  WHERE w.value NOT IN (素, '/') AND regexp('[A-Za-z0-9]', w.value) AND regexp('/|\.[A-Za-z0-9]+$', w.value) AND x.value NOT IN ('', iif(substr(素, 1, 1) = '/', substr(素, 2), 素)) AND b.value <> '') GROUP BY s, 値;
INSERT INTO 鍵 SELECT s, 4, min(順), '最後の語をそろえた鍵', w FROM (SELECT s, 類 * 1000000000 + 順 順, (SELECT group_concat(value, '') FROM json_each(分ける(lower(全部の語('([^/]+?)(?:\.[A-Za-z0-9]+)?/*$', 値) ->> 0), '[^a-z0-9]+'))) w FROM 鍵) WHERE w <> '' GROUP BY s, w;
-- 語の鍵は、英字の大文字と小文字、「_」と「-」を区別せずに、1 語の全体と比べる
CREATE TABLE 探し AS SELECT *, iif(類 = 4, '(?:^|[^a-z0-9_-])[_-]*' || (SELECT group_concat(value, '[_-]*' ORDER BY key) FROM json_each(分ける(値, ''))) || '[_-]*(?:$|[^a-z0-9_-])', NULL) 式 FROM 鍵 WHERE 類 = 4 OR 値 <> '/';
-- 利用者は、ID とパスワードを読み出さずに、名前と権限のグループだけを読む
CREATE TABLE 利用者 AS SELECT ifnull(j ->> '誤り', iif(フォルダか(案件), NULL, 案件 || ' がない')) 誤り, (SELECT json_group_array(json('{' || concat_ws(',', '"名前":' || (value -> 'name'), '"権限のグループ":' || (value -> 'role')) || '}') ORDER BY key) FROM json_each(j, '$.行')) v
  FROM (SELECT 案件, モジュールの欄(道((SELECT 値 FROM 値 WHERE 名前 = 'e2e'), 'lib/users.mjs'), '["loginUsers","users"]', '["name","role"]') j FROM 引 WHERE NOT 誤);
-- 文が読める形式の文書だけを、除くフォルダに入らずに、パスの順に集める
CREATE TABLE 文書 AS WITH RECURSIVE 下(p) AS (SELECT value FROM 引, json_each(一覧(案件, 0)) WHERE NOT 誤 UNION ALL SELECT 下.p || '/' || x.value FROM 引, 下, json_each(iif(名前(下.p) NOT IN ('node_modules', '.git', 'dist', 'build', 'design-inventory-results', 'vendor', '.next', 'work') AND フォルダか(道(案件, 下.p)) AND NOT リンクか(道(案件, 下.p)), 一覧(道(案件, 下.p), 0), '[]')) x)
  SELECT row_number() OVER (ORDER BY p) d, p f, 字コードの全文(道(案件, p)) t FROM 下, 引 WHERE regexp('\.(md|mdx|txt|adoc|rst)$', lower(p)) AND NOT (フォルダか(道(案件, p)) AND NOT リンクか(道(案件, p)));
CREATE TABLE 文 AS SELECT row_number() OVER (ORDER BY d, key) - 1 n, f, key + 1 行, value t FROM 文書, json_each(分ける(文書.t, '\r?\n')) WHERE 文書.t IS NOT NULL;
CREATE UNIQUE INDEX 文の番 ON 文(n);
CREATE TABLE 当 AS SELECT s, n, 類, 順, 種類, 値 FROM 文, 探し WHERE 刈る(t) <> '' AND iif(類 = 4, regexp(式, lower(t)), instr(t, 値) > 0);
CREATE TABLE 候 AS SELECT row_number() OVER () c, * FROM (SELECT *, row_number() OVER (PARTITION BY s ORDER BY n) 位 FROM (SELECT DISTINCT s, n FROM 当)) WHERE 位 <= 20;
-- 識別子は、コード表記の 1 語、「_」か「:」でつないだ語、見出しか表の欄の頭にある「-」でつないだ語。「-」でつないだ語を文の中からも拾うと、普通の英単語が識別子になる
CREATE TABLE 識 AS SELECT DISTINCT n, w.value v FROM 文, json_each(json_array('`([^`\s/]{2,})`', '(?<![\w/.-])[A-Za-z][A-Za-z0-9]*(?:[_:][A-Za-z0-9]+)+(?![\w/-])', '(?:^\s*(?:#{1,6}|={1,6})\s+|\|\s*)([A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)+)(?=\s*(?:\||$|[(（]))')) r, json_each(全部の語(r.value, t)) w WHERE EXISTS(SELECT 1 FROM 候) AND regexp('[A-Za-z]', w.value);
CREATE INDEX 識の行 ON 識(n, v);
CREATE INDEX 識の語 ON 識(v, n);
-- 定は、識別子の意味を決める行(識別子を 1 つだけ持つ、表の行か箇条書きの行)。群は、権限のグループの名前を持つ行。深は、見出しの階層
CREATE TABLE 性 AS SELECT n, f, 数, 数 = 1 AND regexp('^\s*(\||[-*]\s)', t) 定, EXISTS(SELECT 1 FROM 権限 WHERE v ->> 'name' <> '' AND instr(t, v ->> 'name') > 0) 群, length(全部の語('^\s*(#{1,6}|={1,6})\s', t) ->> 0) 深 FROM (SELECT n, f, t, (SELECT count(*) FROM 識 WHERE 識.n = 文.n) 数 FROM 文 WHERE EXISTS(SELECT 1 FROM 候));
CREATE UNIQUE INDEX 性の番 ON 性(n);
CREATE INDEX 性の見出し ON 性(f, n) WHERE 深 IS NOT NULL;
-- 行の上にある見出しのうち、階層が浅くなる物を近い方から見て、識別子を持つ最初の見出し(なければ、いちばん近い見出し)
CREATE TABLE 親 AS SELECT c, 候.n, (SELECT max(h.n) FROM 性 h WHERE h.f = x.f AND h.n < x.n AND h.深 IS NOT NULL) 近, (SELECT max(h.n) FROM 性 h WHERE h.f = x.f AND h.n < x.n AND h.深 IS NOT NULL AND h.数 > 0 AND NOT EXISTS(SELECT 1 FROM 性 j WHERE j.f = x.f AND j.n > h.n AND j.n < x.n AND j.深 <= h.深)) 識親 FROM 候 JOIN 性 x USING (n);
CREATE TABLE 上 AS SELECT c, n, min(順) 順 FROM (SELECT c, ifnull(識親, 近) n, 1 順 FROM 親 UNION ALL SELECT c, 近, 2 FROM 親 JOIN 性 ON 性.n = 近 AND 群 UNION ALL SELECT c, 親.n - 1, 3 FROM 親 JOIN 性 x ON x.n = 親.n JOIN 性 y ON y.n = 親.n - 1 AND y.f = x.f AND y.群) WHERE n IS NOT NULL GROUP BY c, n;
CREATE TABLE 源 AS SELECT DISTINCT c, v FROM 親 JOIN 識 ON 識.n IN (親.n, ifnull(識親, 近));
CREATE UNIQUE INDEX 源の鍵 ON 源(c, v);
CREATE TABLE 起 AS SELECT c, n, EXISTS(SELECT 1 FROM 識 WHERE 識.n = x.n AND v NOT IN (SELECT v FROM 源 WHERE 源.c = x.c)) 他有 FROM (SELECT DISTINCT c, n FROM 源 JOIN 識 USING (v)) x;
CREATE TABLE 他 AS SELECT DISTINCT c, v FROM 起 JOIN 識 USING (n) WHERE 他有 AND NOT EXISTS(SELECT 1 FROM 源 WHERE 源.c = 起.c AND 源.v = 識.v);
-- 1 段目は、元の識別子を、ほかの識別子か権限のグループに結び付ける行。2 段目は、それらの識別子の意味を決める行。両方に当たる行は、意味を決める行だけを 2 段目にする
CREATE TABLE 段 AS SELECT c, n, 段, row_number() OVER (PARTITION BY c, 段 ORDER BY n) 位, count(*) OVER (PARTITION BY c, 段) 数 FROM (SELECT c, n, CASE WHEN 起 AND 定 THEN 2 WHEN 起 AND (他有 OR 群) THEN 1 WHEN 他 AND (定 OR 群) THEN 2 END 段 FROM (SELECT c, n, max(起) 起, max(他有) 他有, max(他) 他 FROM (SELECT c, n, 1 起, 他有, 0 他 FROM 起 UNION ALL SELECT c, n, 0, 0, 1 FROM 他 JOIN 識 USING (v)) GROUP BY c, n) JOIN 性 USING (n)
  WHERE (c, n) NOT IN (SELECT c, n FROM 候 UNION ALL SELECT c, n FROM 上)) WHERE 段 IS NOT NULL;
-- 1 段目だけで上限が埋まると、識別子を権限のグループに結び付ける 2 段目の行が落ちるので、残りの枠の半分を 2 段目に取り、余った枠は互いに使う
CREATE TABLE 枠 AS SELECT c, 残, min(二, max(残 / 2, 残 - 一)) 二枠 FROM (SELECT c, 30 - (SELECT count(*) FROM 上 WHERE 上.c = 候.c) 残, ifnull((SELECT max(数) FROM 段 WHERE 段.c = 候.c AND 段 = 1), 0) 一, ifnull((SELECT max(数) FROM 段 WHERE 段.c = 候.c AND 段 = 2), 0) 二 FROM 候);
CREATE TABLE つな AS SELECT c, n, 順 FROM 上 UNION ALL SELECT c, n, 段 * 1000 + 位 FROM 段 JOIN 枠 USING (c) WHERE 位 <= iif(段 = 1, 残 - 二枠, 二枠);
CREATE INDEX つなの鍵 ON つな(c);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/まとめ.sql/権限の材料.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/権限の材料.sql" 動作:=材料 プロジェクト:="<アプリのリポジトリ>" e2e:="<e2e/ のフォルダ>" 一時:="<一時フォルダのパス>" 画面1:="<画面のパス>" 画面2:="<画面のパス>"… の形で、もう一度実行する。', 2 FROM 引 WHERE 誤
  UNION ALL SELECT '利用者', 'e2e/lib/users.mjs か、アプリのリポジトリの文書を読めない(' || ifnull(誤り, (SELECT f FROM 文書 WHERE t IS NULL ORDER BY d LIMIT 1)) || ')。', 'e2e/info/準備情報.json と e2e/lib/users.mjs を確かめてから、もう一度依頼する。', 2 FROM 利用者 WHERE 誤り IS NOT NULL OR EXISTS(SELECT 1 FROM 文書 WHERE t IS NULL)
  UNION ALL SELECT '準備情報', 'e2e/info/準備情報.json を読めない。', 'e2e/info/準備情報.json と e2e/lib/users.mjs を確かめてから、もう一度依頼する。', 2 FROM 引 WHERE 情報 IS NULL
  UNION ALL SELECT '一時', 一時 || ' がないので、権限の材料.json を書けない。', '一時フォルダに書けるかを確かめてから、もう一度依頼する。', 2 FROM 引 WHERE NOT フォルダか(一時);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', つなぐ(一時, '権限の材料.json'), '形', '../references/権限の材料.schema.json', 'json', json_object(
    '権限のグループ', json((SELECT json_group_array(json_object('名前', v ->> 'name', '説明', ifnull(v ->> 'description', ''), '出典', json((SELECT json_group_array(json_object('ファイル', value ->> '$.source.file', '行', value -> '$.source.line') ORDER BY key) FROM json_each(v, '$.evidence') WHERE ifnull(value ->> '$.source.file', '') <> ''))) ORDER BY i) FROM 権限)),
    '利用者', json((SELECT json(v) FROM 利用者)),
    '画面ごとの候補の行', json((SELECT json_group_array(json_object('画面のパス', p, '候補', json(o)) ORDER BY s) FROM (SELECT p, s, (SELECT json_group_array(json(w) ORDER BY 位) FROM (SELECT 位, json_object('ファイル', f, '行', 行, '引用', t,
      '前後の行', json((SELECT json_group_array(t ORDER BY n) FROM 文 y WHERE y.n BETWEEN x.n - 2 AND x.n + 2 AND y.f = x.f)),
      '当たった鍵', json((SELECT json_group_array(json_object('種類', 種類, '値', 値) ORDER BY 類, 順) FROM 当 WHERE 当.s = 候.s AND 当.n = x.n)),
      'つながりの行', json((SELECT json_group_array(json_object('ファイル', z.f, '行', z.行, '引用', z.t) ORDER BY 順) FROM つな JOIN 文 z USING (n) WHERE つな.c = 候.c))) w FROM 候 JOIN 文 x USING (n) WHERE 候.s = 画面.s)) o FROM 画面)))))) FROM 引
  UNION ALL SELECT '表示', json_array(json_object('権限のグループの数', (SELECT count(*) FROM 権限), '利用者の数', (SELECT json_array_length(v) FROM 利用者), '候補の行の数', (SELECT count(*) FROM 候)) || '')
  UNION ALL SELECT '形の外れ', json_object('理由', '書く {先} が形のファイルに合わない({最初})。', '次', 'e2e/info/準備情報.json と e2e/lib/users.mjs を確かめてから、もう一度依頼する。', '終了', 2)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかを確かめてから、もう一度依頼する。', '終了', 2);
-- ■ 測った値.sql
-- 目的: 決まり/まとめ.sql/補った版.sql に渡す材料として、測った要素の値を、共通の 決まり/まとめ.sql/値の使いみち.sql のそろえ方で候補にし、使われ方に当たる値の使いみちを決める
-- 使い方: 測定の事実.mjs の augment が judgeSync で流す。出す物は、測った値(候補にする値の行)、当たる使いみち、元の値(元の調査結果の値のうち、候補にする値)
-- 先に: まとめ.sql/測った値の元.sql
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/値の使いみち.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- 要素の多い画面で、行の突き合わせが遅くならないための索引
CREATE INDEX 値の候補の鍵 ON 値の候補(i) WHERE 測;
CREATE INDEX 使い当たりの所 ON 使い当たり(性質, 選);
CREATE TABLE 候補の行 AS SELECT m.番, m.分類, c.値, m.性質, m.画面, m.タグ, m.クラス, m.選, m.f, m.種類 FROM 測った m JOIN 値の候補 c ON c.測 AND c.i = m.番;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '測った値', (SELECT json_group_array(json_object('分類', 分類, '値', 値, 'プロパティ', 性質, '画面', 画面, 'タグ', タグ, 'クラス', json(クラス), 'ファイル', f, '種類', 種類) ORDER BY 番) FROM 候補の行)
  UNION ALL SELECT '当たる使いみち', (SELECT json_group_array(json_object('名', 名, '分類', 分類, 'プロパティ', 性質, 'タグ', タグ, 'クラス', json(クラス))) FROM (
    SELECT DISTINCT u.v ->> 'トークンの名前' 名, r.分類, r.性質, r.タグ, r.クラス FROM 候補の行 r JOIN 使い当たり h ON h.性質 = r.性質 AND h.選 = r.選 JOIN 使い u ON u.u = h.u AND u.種類 = r.分類))
  UNION ALL SELECT '元の値', (SELECT json_group_array(json_object('分類', 種類, 'i', i, '値', 値)) FROM 値の候補 WHERE NOT 測);
-- ■ 測った値の元.sql
-- 目的: 決まり/まとめ.sql/測った値.sql が、共通の 決まり/まとめ.sql/値の使いみち.sql に渡す表を作る。測った要素の見た目の値を 1 つずつの行にし、表「足す値」と「使い所」に入れる
-- 使い方: 決まり/まとめ.sql/測った値.sql が「-- 先に:」で、決まり/まとめ.sql/値の使いみち.sql の前に読む。ファイル「元」(元の調査結果)と「画面」(測った画面の配列)、値「スキルのフォルダ」を渡す
CREATE TABLE 調査の引 AS SELECT 値 スキル FROM 値 WHERE 名前 = 'スキルのフォルダ';
CREATE TABLE 調査 AS SELECT 中身 戻した形 FROM ファイル WHERE 名前 = '元';
-- 測った見た目の欄、値の分類、css のプロパティ
CREATE TABLE 測欄(k INTEGER PRIMARY KEY, 欄 TEXT, 分類 TEXT, 性質 TEXT);
INSERT INTO 測欄 VALUES (1, '背景の色', '色', 'background-color'), (2, '文字の色', '色', 'color'), (3, '書体', '書体', 'font-family'), (4, '文字の大きさ', '文字の大きさ', 'font-size'), (5, '文字の太さ', '文字の太さ', 'font-weight'), (6, '行の高さ', '行の高さ', 'line-height'), (7, '内側の余白', '余白', 'padding'), (8, '外側の余白', '余白', 'margin'), (9, '角の丸み', '角の丸み', 'border-radius');
-- 決めている css がない値(ブラウザの既定か継承)は、値の候補にしない。余白と角の丸みは、辺ごとの値を別々の値にする
CREATE TABLE 測った AS SELECT row_number() OVER (ORDER BY s, e, k, min(w.key)) 番, 分類, 性質, 画面, タグ, クラス, タグ || ifnull((SELECT group_concat('.' || value, '' ORDER BY key) FROM json_each(クラス)), '') 選, css ->> 'ファイル' f, css ->> '種類' 種類, w.value 生
  FROM (SELECT s.key s, e.key e, k, 分類, 性質, s.value ->> '画面のパス' 画面, e.value ->> 'タグ' タグ, e.value -> 'クラス' クラス, e.value -> '見た目' -> 欄 -> 'css' css, e.value -> '見た目' -> 欄 ->> '値' 値
      FROM ファイル, json_each(中身) s, json_each(s.value, '$.要素') e, 測欄 WHERE 名前 = '画面') x, json_each(iif(分類 IN ('余白', '角の丸み'), 分ける(値, ' '), json_array(値))) w
  WHERE css <> 'null' GROUP BY s, e, k, w.value;
CREATE TABLE 足す値 AS SELECT 分類 種類, 番 i, 生 値 FROM 測った;
CREATE TABLE 使い所 AS SELECT DISTINCT 性質, 選 FROM 測った;
-- ■ 測れた画面の数.sql
-- 目的: measure-screens.mjs が、画面を 1 つも測れなかったときに止まるかと、止まる文と、終了コードを決める
-- 入力: 中身の 測定({測った画面の数, 測れなかった画面: [{画面のパス, 理由}]})
-- 終了コード: 1 は、1 つの画面も測れなかった
CREATE TABLE 要る入力 AS SELECT '測定' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '測定', '1 つの画面も測れなかった(' || ifnull((SELECT group_concat((value ->> '$."画面のパス"') || ': ' || (value ->> '$."理由"'), '。' ORDER BY key) FROM json_each(中身, '$."測れなかった画面"')), '') || ')。',
    '理由の画面と利用者を確かめ(sandbox がポートを開けないときは、sandbox の外で実行する)、もう一度依頼する。', 1
  FROM ファイル WHERE 名前 = '測定' AND 中身 ->> '$."測った画面の数"' = 0;
-- ■ 測定の一覧の引用の確かめ.sql
-- 目的: 測定の一覧の、利用者の根拠の引用が、アプリのリポジトリのファイルのその行にあるかを確かめる(引用の合否は、共有の まとめ.sql/つながり.sql が決める)。measure-screens.mjs が、書いた直後に流す
-- 引数: スキルのフォルダ:=<SKILL.md があるフォルダ> プロジェクト:=<アプリのリポジトリ> 一覧=<測定の一覧.json>
-- 終了コード: 2 は、引用がファイルの行と合わない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('スキルのフォルダ'), ('プロジェクト'), ('一覧');
CREATE TABLE 場 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS skill, (SELECT 値 FROM 値 WHERE 名前 = 'プロジェクト') AS project;
-- つながりの一覧の配列は、画面ごとの根拠を指すので、1 つの配列に集めてから渡し、外れの場所を元の場所に戻す。根拠が null の画面には引用がない
CREATE TABLE 根拠 AS SELECT row_number() OVER (ORDER BY s.key) - 1 AS i, s.key AS 画面, s.value -> '$.利用者.根拠' AS v FROM ファイル, json_each(中身, '$.測った画面') s WHERE 名前 = '一覧' AND json_type(s.value, '$.利用者.根拠') = 'object';
CREATE TABLE 結果 AS SELECT 決まりの結果(skill || '/scripts/shared/まとめ.sql/つながり.sql', json_object('一覧', json_object('中身', json(json_set(全文(skill || '/references/測定の一覧.つながり.json'), '$.つながり[0].配列', '/行'))),
  '中身', json_object('中身', json_object('行', json((SELECT json_group_array(json(v) ORDER BY i) FROM 根拠))))), project) AS r FROM 場;
CREATE TABLE 外れ AS SELECT p.key AS k, '/測った画面/' || 画面 || '/利用者/根拠' || substr(p.value ->> '場所', length('/行/' || i) + 1) || ': ' || (p.value ->> '理由') || '。直し方: ' || (p.value ->> '直し方') AS 文
  FROM 結果, json_each(r, '$.問題') p JOIN 根拠 ON (p.value ->> '場所') LIKE '/行/' || i || '/%';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT パス, 名前(パス) || ' の引用が、アプリのリポジトリのファイルの行と合わない(' || (SELECT group_concat(文, '、') FROM (SELECT 文 FROM 外れ ORDER BY k LIMIT 3)) || ')。',
  'アプリのリポジトリの文書を、実行の間に変えずに、もう一度依頼する。', 2 FROM ファイル WHERE 名前 = '一覧' AND EXISTS (SELECT 1 FROM 外れ);
-- ■ 画面の権限の確かめ.sql
-- 目的: AI が書いた 画面の権限.json が、依頼のすべての画面を 1 回ずつ持ち、権限のグループが準備情報の名前で、根拠が候補の行にあり、引用がアプリのリポジトリの行にあるかを確かめる
-- 使い方: node ../共通/scripts/shared/確かめる.mjs 決まり/まとめ.sql/画面の権限の確かめ.sql --基準 <アプリのリポジトリ> --形 材料=<権限の材料.schema.json> --形 権限=<画面の権限.schema.json> --終了 材料=2,2 材料=<権限の材料.json> 権限=<画面の権限.json>
-- 依頼の画面は、決まり/まとめ.sql/権限の材料.sql が依頼の画面の順に書く、材料の「画面ごとの候補の行」の画面のパス
-- 案内: {"名": ["材料"], "読めない": "もう一度依頼する。一時フォルダのファイルは、スキルが作り直す。", "形": "もう一度依頼する。一時フォルダのファイルは、スキルが作り直す。"}
-- 案内: {"名": ["権限"], "読めない": "形のファイル 画面の権限.schema.json の形の JSON を書く"}
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES('材料', '画面の権限の確かめの引数が足りない。', 'SKILL.md の step のコマンドの形で、もう一度実行する。'), ('権限', '画面の権限の確かめの引数が足りない。', 'SKILL.md の step のコマンドの形で、もう一度実行する。');
CREATE TABLE 依頼 AS SELECT c.key k, c.value ->> '画面のパス' 画面 FROM ファイル f, json_each(f.中身, '$.画面ごとの候補の行') c WHERE f.名前 = '材料';
CREATE TABLE 出た AS SELECT s.value ->> '画面のパス' 画面 FROM ファイル f, json_each(f.中身, '$.判定した画面') s WHERE f.名前 = '権限'
  UNION ALL SELECT s.value ->> '画面のパス' FROM ファイル f, json_each(f.中身, '$.決まらない画面') s WHERE f.名前 = '権限';
CREATE TABLE 組 AS SELECT g.key k, g.value ->> '名前' 名前 FROM ファイル f, json_each(f.中身, '$.権限のグループ') g WHERE f.名前 = '材料';
CREATE TABLE 候補 AS SELECT c.value ->> '画面のパス' 画面, x.value ->> 'ファイル' f, x.value ->> '行' n, x.value ->> '引用' q, x.value v
  FROM ファイル m, json_each(m.中身, '$.画面ごとの候補の行') c, json_each(c.value, '$.候補') x WHERE m.名前 = '材料';
CREATE TABLE 判 AS SELECT s.key i, s.value ->> '画面のパス' 画面, s.value ->> '権限のグループ' 組名, s.value ->> 'ファイル' f, s.value ->> '行' n, s.value ->> '引用' q, s.value v
  FROM ファイル m, json_each(m.中身, '$.判定した画面') s WHERE m.名前 = '権限';
CREATE TABLE つながり AS SELECT i, l.key j, l.value ->> 'ファイル' f, l.value ->> '行' n, l.value ->> '引用' q FROM 判, json_each(判.v, '$.つながりの行') l;
-- 引用が、アプリのリポジトリのファイルのその行にあるか(共有の まとめ.sql/つながり.sql の引用と同じ分け方。つながりの行は配列の中の配列なので、ここで見る)
CREATE TABLE 引用の件 AS SELECT 1 a, i b, 0 c, '/判定した画面/' || i 所, f, n, q FROM 判
  UNION ALL SELECT 2, i, j, '/判定した画面/' || i || '/つながりの行/' || j, f, n, q FROM つながり;
CREATE TABLE 引用の外れ AS SELECT a, b, c, 所, f, n, CASE
    WHEN そろえ(q) = '' THEN 1
    WHEN 全文(基準内(f)) IS NULL THEN 2
    WHEN n > 行の数(基準内(f)) THEN 3
    WHEN instr(そろえ(行の文(基準内(f), n)), そろえ(q)) = 0 THEN 4 END 種 FROM 引用の件;
CREATE TABLE 一つめ AS SELECT b.i, c.q, c.v FROM 判 b JOIN 候補 c ON c.rowid = (SELECT min(x.rowid) FROM 候補 x WHERE x.画面 = b.画面 AND x.f = b.f AND x.n = b.n);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 1 FROM (
  SELECT 1 a, a b, b c, c d,
    所 || CASE 種 WHEN 1 THEN '/引用' WHEN 2 THEN '/ファイル' WHEN 3 THEN '/行' ELSE '/引用' END 場所,
    CASE 種 WHEN 1 THEN '引用の欄がないか、空' WHEN 2 THEN 'ファイル ' || f || ' がない' WHEN 3 THEN f || ' は ' || 字(行の数(基準内(f))) || ' 行で、' || 字(n) || ' 行がない' ELSE f || ' の ' || 字(n) || ' 行に引用がない' END 理由,
    CASE 種 WHEN 1 THEN '行にある文を書く' WHEN 2 THEN 'パスを直す' WHEN 3 THEN '行の番号を直す' ELSE '行の番号か引用を直す' END 直し方
    FROM 引用の外れ WHERE 種 IS NOT NULL
  UNION ALL SELECT 2, 1, k, 1, '画面 ' || 画面, 'が、判定した画面にも決まらない画面にもない', '判定した画面か決まらない画面に 1 件書く' FROM 依頼 WHERE 画面 NOT IN (SELECT 画面 FROM 出た)
  UNION ALL SELECT 2, 1, k, 2, '画面 ' || 画面, 'が ' || (SELECT count(*) FROM 出た d WHERE d.画面 = r.画面) || ' 回ある', '1 件にする' FROM 依頼 r WHERE (SELECT count(*) FROM 出た d WHERE d.画面 = r.画面) > 1
  UNION ALL SELECT DISTINCT 2, 2, 0, 0, '依頼にない画面 ' || 画面, 'がある', '消す' FROM 出た WHERE 画面 NOT IN (SELECT 画面 FROM 依頼)
  UNION ALL SELECT 2, 3, i, 1, '/判定した画面/' || i || '/権限のグループ「' || 組名 || '」', 'が、準備情報の権限のグループ(' || ifnull((SELECT group_concat(名前, '、' ORDER BY k) FROM (SELECT min(k) k, 名前 FROM 組 GROUP BY 名前)), 'なし') || ')にない', '準備情報の権限のグループの名前にする。決まらないときは、決まらない画面に移す' FROM 判 WHERE 組名 NOT IN (SELECT 名前 FROM 組)
  UNION ALL SELECT 2, 3, i, 2, '/判定した画面/' || i || '/引用', 'が複数行である', '1 行だけを引用する' FROM 判 WHERE instr(q, char(10)) > 0
  UNION ALL SELECT 2, 3, i, 3, '/判定した画面/' || i || ' の根拠(' || f || ':' || n || ')', 'が、権限の材料.json の候補の行にない', '候補の行から選ぶ。候補の行がない画面は、決まらない画面に移す' FROM 判 b
    WHERE NOT EXISTS(SELECT 1 FROM 候補 c WHERE c.画面 = b.画面 AND c.f = b.f AND c.n = b.n)
  -- 根拠の行が候補にあるときは、同じファイルと行の 1 つめの候補と、引用とつながりの行を比べる
  UNION ALL SELECT 2, 3, b.i, 4, '/判定した画面/' || b.i || '/引用', 'が、権限の材料.json の候補の行の引用と違う', '候補の行の引用を 1 字も変えずに写す' FROM 判 b, 一つめ c
    WHERE c.i = b.i AND b.q IS NOT c.q
  UNION ALL SELECT 2, 3, t.i, 5 + t.j, '/判定した画面/' || t.i || '/つながりの行/' || t.j, 'が、その候補の行のつながりの行にない', '権限の材料.json のつながりの行を 1 字も変えずに写す' FROM つながり t, 一つめ c
    WHERE c.i = t.i AND NOT EXISTS(SELECT 1 FROM json_each(c.v, '$.つながりの行') x WHERE x.value ->> 'ファイル' = t.f AND x.value ->> '行' = t.n AND x.value ->> '引用' = t.q)
) ORDER BY a, b, c, d;
-- ■ 結果のファイル.sql
-- スクリプトが結果のフォルダに直接書いた .gitignore と報告の HTML があり、空でなく、HTML が最後まで書かれていること。値: 結果=<結果のフォルダ>
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('結果');
CREATE TABLE 道 AS SELECT n.column1 順, n.column2 name, rtrim(値, '/') || '/' || n.column2 p FROM 値, (VALUES (1, '.gitignore'), (2, '画面の見た目の現状調査結果.html')) n WHERE 名前 = '結果';
CREATE TABLE 中 AS SELECT 順, name, p, CASE WHEN ファイルか(p) THEN 刈る(coalesce(全文(p), '')) END body FROM 道;
CREATE TABLE 外れ AS SELECT 順, CASE WHEN body IS NULL THEN p || ' がない' WHEN body = '' THEN p || ' が空である' ELSE p || ' が、最後の </html> まで書かれていない' END t
  FROM 中 WHERE body IS NULL OR body = '' OR (順 = 2 AND substr(body, -7) <> '</html>');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '結果のフォルダに書いたファイルが、確かめに外れた(' || group_concat(t, '。') || ')。', '結果のフォルダに書けるかと、ディスクの空きを確かめてから、もう一度依頼する。', 1
  FROM (SELECT t FROM 外れ ORDER BY 順) HAVING count(*) > 0;
CREATE VIEW 知らせ AS SELECT '確かめた: ' || p AS 文 FROM 道 WHERE 順 = 2;
-- ■ 補うを読むか.sql
-- 目的: 補った版を作る前に、元の結果と一時フォルダを読むかを決める。読まないときの理由は、決まり/まとめ.sql/補った版.sql が出す
-- 使い方: 測定の事実.mjs の「補う」が judgeSync で流す。値は、呼び出しの引数をそのまま渡す。出す物「読む」は、引数がそろい、結果のフォルダに補った版がまだないときに 1
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '読む', ifnull(v ->> '元', '') <> '' AND ifnull(v ->> '一時', '') <> '' AND ifnull(v ->> '結果', '') <> '' AND v ->> '日時' IS NOT NULL AND NOT 在るか(道(v ->> '結果', '画面の見た目の現状調査結果.json')) FROM (SELECT json_group_object(名前, 値) v FROM 値);
-- ■ 補った版.sql
-- step 5-1 で、元の画面の見た目の現状調査結果に、画面で測った値、値の使いみちごとの見つかり方の判定、測った画面、測れなかった画面、画面に出た部品を追加した補った版を、新しい日時のフォルダに書き、画面の写真を 画面の写真/ に写す(値のそろえ方と使いみちに当たるかは、事実のプログラムが流す 決まり/まとめ.sql/測った値.sql が決め、番号は事実のプログラムが付ける)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/補った版.sql --事実 測定の事実.mjs 動作:=補う 元:=<元の結果のフォルダ> 一時:=<一時フォルダ> 結果:=<結果のフォルダ> 日時:=<開始日時>
-- 終了コード: 0 は書いた。1 は元の結果を読めないか、古い形か、形のファイルに合わないか、結果のフォルダに補った版が既にある。2 は呼び出しの誤りか、一時フォルダの JSON か assets/ の設定を読めないか形に合わないか、書けない
-- 先に: まとめ.sql/group-parts.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT v ->> '元' 元道, v ->> '結果' 結果, v ->> '日時' 日時, ifnull(v ->> '元', '') = '' OR ifnull(v ->> '一時', '') = '' OR ifnull(v ->> '結果', '') = '' OR v ->> '日時' IS NULL OR v ->> '余り' IS NOT NULL 誤 FROM (SELECT json_group_object(名前, 値) v FROM 値);
CREATE TABLE 元 AS SELECT 中身 v FROM ファイル WHERE 名前 = '元';
-- 測った値の行を、分類、そろえた値、プロパティ、画面、タグ、クラス、css ごとに 1 行にし、当たった要素を数える
CREATE TABLE 実 AS SELECT min(key) 番, value ->> '分類' 分類, value ->> '同' 同, value ->> '値' 値, value ->> 'プロパティ' 性質, value ->> '画面' 画面, value ->> 'タグ' タグ, value -> 'クラス' クラス, value ->> 'ファイル' f, value ->> '種類' 種類, count(*) n
  FROM ファイル, json_each(中身) WHERE 名前 = '測った値'
  -- 値が透明か、0 か、normal のときは、使いみちを決める材料にならないので除く。NUL の字で切れないように、JSON の字のまま比べる
  AND value -> '値' NOT IN ('"normal"', '"transparent"') AND NOT regexp('^"-?0(px|em|rem)?"$', value -> '値') AND NOT regexp('^"[rR][gG][bB][aA]\([^)]*,(\s|\\[tnfr]|\\u000b)*0\)"$', value -> '値')
  GROUP BY 分類, 同, 性質, 画面, タグ, クラス, f, 種類;
CREATE TABLE 測 AS SELECT 分類, 同, json_group_array(値 ORDER BY 番) ->> 0 値, sum(n) 計, min(番) 初, json_group_array(json_object('画面のパス', 画面, 'タグ', タグ, 'クラス', json(クラス), 'プロパティ', 性質, '当たった要素の数', n, 'ファイル', f, '種類', 種類) ORDER BY 番) 件 FROM 実 GROUP BY 分類, 同;
-- ファイルにもある値は 1 件にまとめ(同じ値が 2 件あるときは、先の 1 件)、ない値は、多く測った値から、いちばん大きい番号の次の番号を付けて追加する
CREATE TABLE 前の同 AS SELECT value ->> '分類' 分類, value ->> 'i' i, value ->> '同' 同, row_number() OVER (PARTITION BY value ->> '分類', value ->> '同' ORDER BY key) = 1 先 FROM ファイル, json_each(中身) WHERE 名前 = '元の同';
CREATE TABLE 値の行 AS SELECT c.key 分類, e.key i, CASE WHEN 件 IS NULL THEN e.value ELSE json_set(e.value, '$.出どころ', json('["ファイル","画面で測った"]'), '$.画面で測った', json(件), '$.回数', (e.value ->> '回数') + 計) END v
  FROM 元, json_each(元.v, '$.値') c, json_each(c.value) e LEFT JOIN 前の同 s ON s.分類 = c.key AND s.i = e.key AND 先 LEFT JOIN 測 ON 測.分類 = s.分類 AND 測.同 = s.同;
INSERT INTO 値の行 SELECT 分類, 1000000000 + 番, json_object('id', printf('V%03d', (SELECT max(CAST(substr(v ->> 'id', 2) AS INTEGER)) FROM 値の行) + 番), '内容の番号', 'v-' || substr(sha256(刈る(NFC(分類)) || char(10) || 刈る(NFC(値))), 1, 16), '値', 値, '書き方', 値, '回数', 計, '出現', json('[]'), '出どころ', json('["画面で測った"]'), '画面で測った', json(件))
  FROM (SELECT *, row_number() OVER (ORDER BY (SELECT min(初) FROM 測 x WHERE x.分類 = 測.分類), 計 DESC, 値) 番 FROM 測 WHERE NOT EXISTS(SELECT 1 FROM 前の同 s WHERE s.分類 = 測.分類 AND s.同 = 測.同));
-- 元が「案件の中で決まっていない」の使いみちだけに、当たる測った値を、多い順に 5 件まで入れる
CREATE TABLE 当たる AS SELECT value ->> '名' 名, value ->> '分類' 分類, value ->> 'プロパティ' 性質, value ->> 'タグ' タグ, value -> 'クラス' クラス FROM ファイル, json_each(中身) WHERE 名前 = '当たる使いみち';
CREATE TABLE 使い AS SELECT key i, value v, value ->> '$.値の使いみち.トークンの名前' 名 FROM 元, json_each(v, '$.値の使いみちごとの見つかり方');
CREATE TABLE 測当 AS SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY i ORDER BY 計 DESC, 値) 位 FROM (SELECT i, 同, json_group_array(値 ORDER BY 番) ->> 0 値, sum(n) 計, total(n * (種類 = '外の css')) 外, json_group_array(json_object('画面のパス', 画面, 'タグ', タグ, 'クラス', json(クラス), '当たった要素の数', n, 'ファイル', f, '種類', 種類) ORDER BY 番) 件
  FROM 使い JOIN 当たる USING (名) JOIN 実 USING (分類, 性質, タグ, クラス) WHERE v ->> '判定' = '案件の中で決まっていない' GROUP BY i, 同)) WHERE 位 <= 5;
CREATE TABLE 見前 AS SELECT value ->> 'i' i, value ->> 'k' k, value ->> '同' 同 FROM ファイル, json_each(中身) WHERE 名前 = '見つかった同';
CREATE TABLE 見つかり AS SELECT i, k, CASE WHEN 件 IS NULL THEN w.v ELSE json_set(w.v, '$.出どころ', json('["ファイル","画面で測った"]'), '$.画面で測った', json(件), '$.場所の数', (w.v ->> '場所の数') + 計) END v FROM (SELECT i, k, 同, (SELECT v -> '見つかった値' -> k FROM 使い WHERE 使い.i = 見前.i) v FROM 見前) w LEFT JOIN 測当 USING (i, 同)
  UNION ALL SELECT i, 1000000 + 位, json_object('値', 値, '場所の数', 計, '場所', json('[]'), '出どころ', json('["画面で測った"]'), '画面で測った', json(件)) FROM 測当 WHERE (i, 同) NOT IN (SELECT i, 同 FROM 見前);
-- 画面のパスは「/」や「?」を持ち、ファイルの名前にできないので、名前に使えない字の並びを「-」1 つに置き換える
CREATE TABLE 写 AS SELECT key i, value s, printf('画面の写真/%03d-', key + 1) || ifnull(nullif(trim((SELECT group_concat(value, '-' ORDER BY key) FROM json_each(分ける(s.value ->> '画面のパス', '[^\w぀-ヿ一-鿿\-]+'))), '-'), ''), 'root') || '.png' 名 FROM ファイル, json_each(中身) s WHERE 名前 = '画面';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/まとめ.sql/補った版.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/補った版.sql" --事実 測定の事実.mjs 動作:=補う 元:="<元の結果のフォルダ>" 一時:="<一時フォルダのパス>" 結果:="<結果のフォルダ>" 日時:="<開始日時>" の形で、もう一度実行する。', 2 FROM 引 WHERE 誤
  UNION ALL SELECT '結果', '結果のフォルダ ' || 結果 || ' に、補った版が既にある。', '1 分待ってから、もう一度依頼する。', 1 FROM 引 WHERE 在るか(つなぐ(結果, '画面の見た目の現状調査結果.json'));
CREATE VIEW 出す物(名前, 中身) AS
  -- 判定は、いちばん多い測った値の、当たった要素の数が多い側の css(同数なら外)で決める
  SELECT '補った版', json_set(v, '$.値', json((SELECT json_group_object(分類, json(w) ORDER BY 順) FROM (SELECT c.key 分類, c.id 順, (SELECT json_group_array(json(v) ORDER BY i) FROM 値の行 WHERE 値の行.分類 = c.key) w FROM json_each(元.v, '$.値') c))),
    '$.値の使いみちごとの見つかり方', json((SELECT json_group_array(json(w) ORDER BY i) FROM (SELECT 使い.i, CASE WHEN 外 IS NULL THEN v ELSE json_set(v, '$.判定', iif(外 >= 計 - 外, '画面で測った(外の css)', '画面で測った(案件の css)'), '$.見つかった値', json((SELECT json_group_array(json(v) ORDER BY v ->> '場所の数' DESC, v ->> '値', k) FROM 見つかり WHERE 見つかり.i = 使い.i))) END w FROM 使い LEFT JOIN 測当 ON 測当.i = 使い.i AND 位 = 1))),
    '$.画面の測定', json_object('版', 'screenMeasure/v1', '元の結果のフォルダ', 'design-inventory-results/' || 名前(元道), '日時', 日時,
      '測った画面', json((SELECT json_group_array(json_object('画面のパス', s ->> '画面のパス', '利用者', s -> '利用者', '最終のパス', s -> '最終のパス', '幅', s -> '幅', '高さ', s -> '高さ', '測った要素の数', json_array_length(s, '$.要素'), '写真', 名) ORDER BY i) FROM 写)),
      '測れなかった画面', json((SELECT json(中身) FROM ファイル WHERE 名前 = '測れなかった画面')), '画面に出た部品', json((SELECT json(v) FROM 画面の部品)))) FROM 元, 引
  UNION ALL SELECT 'フォルダ', json_array(つなぐ(結果, '画面の写真')) FROM 引
  UNION ALL SELECT '書く', json_group_array(json(w)) FROM (SELECT json_object('先', つなぐ(結果, '.gitignore'), '中身', '*' || char(10)) w FROM 引
    UNION ALL SELECT json_object('元', s ->> '写真ファイル', '先', つなぐ(結果, 名)) FROM 写, 引
    UNION ALL SELECT json_object('先', つなぐ(結果, '画面の見た目の現状調査結果.json'), 'json', json(中身), '形', '../references/画面の見た目の現状調査結果.schema.json') FROM ファイル, 引 WHERE 名前 = '新しい調査結果')
  UNION ALL SELECT '表示', json_array('書いた: ' || 道(結果, '画面の見た目の現状調査結果.json')) FROM 引
  UNION ALL SELECT '形の外れ', json_object('理由', '書く {先} が形のファイルに合わない({最初})。', '次', '外れの行が挙げる欄の値を、その値の元の JSON で直してから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダの測定の一覧.json と結果のフォルダの権限を確かめてから、もう一度依頼する。', '終了', 2, '止める', json('true'));
-- ■ 補った版の確かめ.sql
-- step 5-2 で、補った版の画面の見た目の現状調査結果.json が、元の結果から変わっていないところと、値の回数と出どころ、内容の番号と id、判定と見つかった値、測った画面と測れなかった画面と写真が合うことと、元の結果の JSON と HTML が書き換わっていないことを確かめ、外れを 1 件 1 行で出す(形、つながり、ハッシュ値の形は、決まり/まとめ.sql/調査の中身.sql と共通の 決まり/まとめ.sql/受け渡し.sql が確かめ、番号の付け直しだけを事実のプログラムが行う)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/補った版の確かめ.sql --事実 測定の事実.mjs 動作:=確かめる 結果:=<結果のフォルダ> 元:=<元の結果のフォルダ> 一時:=<一時フォルダ> プロジェクト:=<アプリのリポジトリ> 画面1:=<画面のパス> 画面2:=…
-- 終了コード: 0 はすべて合う。1 は外れ。2 は呼び出しの誤りか、読めない
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT v ->> '元' 元道, v ->> '結果' 結果, ifnull(v ->> '元', '') = '' OR ifnull(v ->> '結果', '') = '' OR ifnull(v ->> '一時', '') = '' OR ifnull(v ->> 'プロジェクト', '') = '' OR v ->> '余り' IS NOT NULL 誤 FROM (SELECT json_group_object(名前, 値) v FROM 値);
CREATE TABLE 読む AS SELECT v ->> '元' 元道, v ->> '結果' 結果, v ->> '一時' 一時, v ->> 'プロジェクト' 案件, v ->> 'スキルのフォルダ' スキル FROM (SELECT json_group_object(名前, 値) v FROM 値), 引 WHERE NOT 誤 AND v ->> '動作' = '確かめる';
-- 元の結果を先に読み、使えるときだけ補った版を読む
CREATE TABLE 元読 AS SELECT 決まりの結果(スキル || '/scripts/決まり/まとめ.sql/調査の中身.sql', json_object('元', json_object('値', 元道), 'スキルのフォルダ', json_object('値', スキル)), NULL) ->> '$.出す物.中' v FROM 読む;
CREATE TABLE 結果読 AS SELECT 決まりの結果(スキル || '/scripts/決まり/まとめ.sql/調査の中身.sql', json_object('結果', json_object('値', 結果), 'プロジェクト', json_object('値', 案件), 'スキルのフォルダ', json_object('値', スキル)), NULL) ->> '$.出す物.中' v FROM 読む, 元読 WHERE v ->> '理由' IS NULL;
CREATE TABLE 止 AS SELECT v ->> '種' 種, v ->> '理由' 理由, v ->> '次' 次, v -> '行' 行 FROM (SELECT 1 順, v FROM 元読 UNION ALL SELECT 2, v FROM 結果読) WHERE v ->> '理由' IS NOT NULL ORDER BY 順 LIMIT 1;
CREATE TABLE 版 AS SELECT n.v -> '戻した形' 新, o.v -> '戻した形' 元, n.v -> '中身' 新中身, o.v -> '中身' 元中身, iif(フォルダか(案件), n.v -> '引用の外れ', json_array('基準フォルダ ' || 案件 || ' がない。直し方: フォルダのパスを直す')) 引用の外れ FROM 結果読 n, 元読 o, 読む WHERE NOT EXISTS(SELECT 1 FROM 止);
CREATE TABLE 指紋 AS SELECT 決まりの結果(スキル || '/../共通/scripts/決まり/まとめ.sql/受け渡し.sql', json_object('形', json_object('値', 道(スキル, 'references/元の結果の指紋.schema.json')), '道', json_object('値', 道(一時, '元の結果の指紋.json'))), NULL) v FROM 読む WHERE NOT EXISTS(SELECT 1 FROM 止 WHERE 種 IN ('止まる', '読めない'));
CREATE TABLE 新値 AS SELECT c.id 群, c.key 類, e.key i, e.value v, e.value ->> 'id' id, e.value ->> '内容の番号' 番, '/値/' || c.key || '/' || e.key || '(' || (e.value ->> 'id') || ')' 所, ifnull(e.value -> '出どころ', '["ファイル"]') 源, json_array_length(e.value, '$.出現') 出, (SELECT CAST(total(value ->> '当たった要素の数') AS INTEGER) FROM json_each(e.value, '$.画面で測った')) 測 FROM 版, json_each(新, '$.値') c, json_each(c.value) e;
CREATE TABLE 元値 AS SELECT c.key 類, e.value v, e.value ->> 'id' id FROM 版, json_each(元, '$.値') c, json_each(c.value) e;
CREATE UNIQUE INDEX 元値の鍵 ON 元値(類, id);
CREATE INDEX 新値の鍵 ON 新値(id);
CREATE TABLE 使い AS SELECT n.key i, '/値の使いみちごとの見つかり方/' || (n.value ->> '$.値の使いみち.トークンの名前') 所, n.value ->> '判定' 判, o.value ->> '判定' 元判, substr(n.value ->> '判定', 1, 6) = '画面で測った' 測, EXISTS(SELECT 1 FROM json_each(n.value, '$.見つかった値') w WHERE json_array_length(w.value, '$.画面で測った') > 0) 値有
  FROM 版, json_each(新, '$.値の使いみちごとの見つかり方') n LEFT JOIN json_each(元, '$.値の使いみちごとの見つかり方') o ON o.value ->> '$.値の使いみち.トークンの名前' = n.value ->> '$.値の使いみち.トークンの名前';
CREATE TABLE 撮 AS SELECT key i, value ->> '画面のパス' p, value ->> '写真' 写真, value ->> '測った要素の数' n FROM 版, json_each(新, '$.画面の測定.測った画面');
-- 列 a、b、c は、行を出す順
CREATE TABLE 外れ AS SELECT 0 a, -1 b, 0 c, 理由 t FROM 止 WHERE 種 IN ('古い', '形')
  UNION ALL SELECT 0, key, 0, value FROM 止, json_each(行) WHERE 種 IN ('古い', '形')
  UNION ALL SELECT 0, key, 0, value FROM 版, json_each(引用の外れ)
  UNION ALL SELECT 0, 1000000000, 0, '/引用の一覧 の先頭が、元の結果の引用の一覧と違う。直し方: step 5-1 を実行し直す' FROM 版 WHERE EXISTS(SELECT 1 FROM json_each(元中身, '$.引用の一覧') x LEFT JOIN json_each(新中身, '$.引用の一覧') y ON y.key = x.key WHERE x.value IS NOT y.value)
  UNION ALL SELECT 1, 0, 0, '欄「画面の測定」がない。直し方: step 5-1 を実行し直す' FROM 版 WHERE 新 -> '画面の測定' IS NULL
  UNION ALL SELECT 2, key, 0, '/' || value || ' が元の結果と違う。直し方: 元の結果の値のまま写す' FROM 版, json_each('["調べた範囲","CSS変数","部品","クラス","組","外部","文書の候補","保留","部品のまとまり"]') WHERE 新 -> value IS NOT 元 -> value
  UNION ALL SELECT 4, 元値.rowid, 0, '/値/' || 類 || ' から、元の値 ' || id || ' が消えた' FROM 元値 WHERE NOT EXISTS(SELECT 1 FROM 新値 WHERE 新値.id = 元値.id AND 新値.類 = 元値.類)
  UNION ALL SELECT 5, i, 0, 所 || CASE WHEN 元判 IS NULL THEN ' が元の結果にない' WHEN NOT 測 THEN ' の判定が元の結果と違う' WHEN 元判 <> '案件の中で決まっていない' THEN ' の判定が「' || 判 || '」だが、元の判定は「' || 元判 || '」である。直し方: 元が「案件の中で決まっていない」の使いみちだけを変える' ELSE ' の判定が「' || 判 || '」だが、画面で測った見つかった値がない' END FROM 使い
    WHERE 元判 IS NULL OR iif(測, 元判 <> '案件の中で決まっていない' OR NOT 値有, 判 <> 元判)
  UNION ALL SELECT 6, 0, 0, '/値の使いみちごとの見つかり方 の件数が元の結果と違う' FROM 版 WHERE json_array_length(新, '$.値の使いみちごとの見つかり方') <> json_array_length(元, '$.値の使いみちごとの見つかり方')
  UNION ALL SELECT 7, 0, 0, '/画面の測定 の id か内容の番号が、中身から作った番号と違う。直し方: step 5-1 を実行し直す' FROM 版 WHERE 新中身 -> '$.画面の測定' IS NOT (SELECT json(中身) FROM ファイル WHERE 名前 = '番号つきの測定') AND 新中身 -> '$.画面の測定' IS NOT NULL
  UNION ALL SELECT 8, 順, 0, '画面 ' || 値 || ' が、測った画面と測れなかった画面に合わせて ' || n || ' 回ある(1 回であるはず)' FROM (SELECT 値.rowid 順, 値, (SELECT count(*) FROM json_each(json_array(新 -> '$.画面の測定.測った画面', 新 -> '$.画面の測定.測れなかった画面')) x, json_each(x.value) y WHERE y.value ->> '画面のパス' = 値) n FROM 値, 版 WHERE regexp('^画面\d+$', 名前)) WHERE n <> 1
  UNION ALL SELECT 9, i, 0, p || ' の写真 ' || 写真 || ' がない' FROM 撮, 引 WHERE NOT 在るか(つなぐ(結果, 写真))
  UNION ALL SELECT 9, i, 1, p || ' の測った要素の数が 0 である' FROM 撮 WHERE n < 1;
INSERT INTO 外れ SELECT 3, 群, i * 10 + f.key, 所 || f.value FROM (SELECT *, row_number() OVER (PARTITION BY id ORDER BY 群, i) 重, row_number() OVER (PARTITION BY 類, 番 ORDER BY i) 番重 FROM 新値) n LEFT JOIN 元値 o USING (類, id), json_each(json_array(
  iif(n.v ->> '回数' <> 出 + 測, ' の回数 ' || (n.v ->> '回数') || ' が、出現の件数 ' || 出 || ' と画面で測った要素の数 ' || 測 || ' の和と違う', NULL),
  iif((instr(源, '"ファイル"') > 0) <> (出 > 0), ' の出どころの「ファイル」と出現の有無が合わない', NULL),
  iif((instr(源, '"画面で測った"') > 0) <> (ifnull(json_array_length(n.v, '$.画面で測った'), 0) > 0), ' の出どころの「画面で測った」と画面で測った欄の有無が合わない', NULL),
  iif(番 <> 'v-' || substr(sha256(刈る(NFC(類)) || char(10) || 刈る(NFC(n.v ->> '値'))), 1, 16), ' の内容の番号が、分類と値から作った番号と違う', NULL),
  iif(重 > 1, ' の id が重なる', NULL), iif(番重 > 1, ' の内容の番号が同じ分類の中で重なる', NULL),
  iif((n.v ->> '値', 番, n.v -> '出現') <> (o.v ->> '値', o.v ->> '内容の番号', o.v -> '出現'), ' の元の値(値、内容の番号、出現)が書き換わっている', NULL))) f WHERE f.value IS NOT NULL;
-- 欄「画面の測定」がないときは、中身の外れを、その 1 件だけにする
DELETE FROM 外れ WHERE a > 1 AND EXISTS(SELECT 1 FROM 外れ WHERE a = 1);
INSERT INTO 外れ SELECT 10, 0, 0, '元の結果の ' || upper(key) || ' が書き換わっている。直し方: 元の結果のフォルダには書かない' FROM 引, 指紋, json_each(指紋.v, '$.出す物.中身') WHERE key IN ('json', 'html') AND value IS NOT NULL AND value IS NOT ハッシュ(つなぐ(元道, '画面の見た目の現状調査結果.' || key))
  UNION ALL SELECT 11, 0, 0, '結果のフォルダが元の結果のフォルダと同じである。直し方: 新しい日時のフォルダに書く' FROM 引 WHERE 解く(結果) = 解く(元道);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/まとめ.sql/補った版の確かめ.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/補った版の確かめ.sql" --事実 測定の事実.mjs 動作:=確かめる 結果:="<結果のフォルダ>" 元:="<元の結果のフォルダ>" 一時:="<一時フォルダのパス>" プロジェクト:="<アプリのリポジトリ>" 画面1:="<画面のパス>" 画面2:="<画面のパス>"… の形で、もう一度実行する。', 2 FROM 引 WHERE 誤
  UNION ALL SELECT '調査結果', 理由, 次, 2 FROM 止 WHERE 種 IN ('止まる', '読めない')
  UNION ALL SELECT '指紋', v ->> '$.問題[0].理由', v ->> '$.問題[0].直し方', 2 FROM 指紋 WHERE v ->> '$.問題[0].理由' IS NOT NULL
  UNION ALL SELECT '補った版', group_concat(t, char(10) ORDER BY a, b, c) || char(10) || '理由: 補った版が確かめに外れた(' || count(*) || ' 件。上の行)。' || char(10) || 'ユーザーが次にすること: 上の行が挙げる欄を確かめてから、もう一度依頼する。補った版は、新しい日時のフォルダに作り直される。', NULL, 1 FROM 外れ HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '終了', 0;
-- ■ 調査の中身.sql
-- 目的: 決まり/まとめ.sql/補った版の確かめ.sql が、元の結果と補った版の 2 つを 1 つずつ読むために、画面の見た目の現状調査結果.json 1 つの、中身、戻した形、使えない理由、引用の外れを返す
-- 使い方: 決まり/まとめ.sql/補った版の確かめ.sql が 決まりの結果() で、値 元 か 結果(結果のフォルダ)、プロジェクト、スキルのフォルダを渡して流す。出す物「中」の 理由 が NULL なら使える。種 が 止まる は、BOM を持つ JSON
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/調査結果を読む.sql
-- 先に: まとめ.sql/調査の理由.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- 形の確かめは BOM を除いて読むので、形が合っても JSON として読めないファイル(BOM を持つ)は、ここで止める
CREATE TABLE 止まる理由 AS SELECT '止まる' 種, '書き出しの決まりを実行できない(' || (分ける(JSONの誤り(道), char(10)) ->> 0) || ')' 理由, 'スキルを入れ直してから、もう一度実行する。' 次, '[]' 行 FROM 調査 WHERE 形 ->> 'code' = 0 AND 中身 IS NULL
  UNION ALL SELECT * FROM 調査の理由;
CREATE VIEW 出す物(名前, 中身) AS SELECT '中', json_object('種', s.種, '理由', s.理由, '次', s.次, '行', json(s.行), '中身', json(中身), '戻した形', json(戻した形), '引用の外れ', json(引用の外れ)) FROM 調査 LEFT JOIN (SELECT * FROM 止まる理由 LIMIT 1) s;
-- ■ 調査の理由.sql
-- 目的: 共通の 決まり/まとめ.sql/調査結果を読む.sql が読んだ 画面の見た目の現状調査結果.json を使えないときの、理由、ユーザーが次にすること、外れの行を 1 つにする
-- 使い方: 決まりの「-- 先に:」か「-- 後に:」で、決まり/まとめ.sql/調査結果を読む.sql の次に読む。ビュー「調査の理由」(種, 理由, 次, 行)は、使えるときは 0 行。ビュー「調査の次」(次)は、調査結果を作り直すときの、ユーザーが次にすること。種は、古い(古い形)、読めない(読めないか、形を確かめられない)、形(形のファイルか、引用の番号に外れる)
CREATE VIEW 調査の次(次) AS SELECT 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直す。画面で測った値も使うときは、続けて reporting-measured-screen-appearance を流す。そのあとに、もう一度依頼する。';
CREATE VIEW 調査の理由(種, 理由, 次, 行) AS WITH 調査の名 AS (SELECT 調査.*, iif(substr(スキル, 1, 1) = '/', 調査.道, replace(調査.道, char(92), '/')) 名 FROM 調査, 調査の引) SELECT 種, 理由, 次, 行 FROM 調査の次, (
  SELECT '古い' 種, 古い形 ->> 'reason' 理由, json_array(古い形 ->> 'reason') 行 FROM 調査 WHERE 古い形 IS NOT NULL
  UNION ALL SELECT iif(形 ->> 'code' = 2, '読めない', '形'), 名 || iif(形 ->> 'code' = 2, ' を確かめられない(', ' が形のファイルに合わない(') || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(形, '$.lines') WHERE key < 3) || ')。', 形 -> 'lines' FROM 調査の名 WHERE 形 ->> 'code' <> 0
  UNION ALL SELECT '形', 名 || ' の引用の番号が、引用の一覧と合わない(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(番号の外れ) WHERE key < 3) || ')。', 番号の外れ FROM 調査の名 WHERE 形 ->> 'code' = 0 AND json_array_length(番号の外れ) > 0);
