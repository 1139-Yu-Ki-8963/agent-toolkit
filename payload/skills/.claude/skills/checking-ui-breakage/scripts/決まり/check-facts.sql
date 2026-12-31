-- 先に: check-items.sql
-- 先に: check-kit.sql
-- 後に: facts-common.sql
-- AI が書いた記入 1 つ(target-answers、items、switch、kit、kit-db、overwrite)を、決まり/facts-common.sql の確かめ(形、根拠、決まらない、外れた回数)と、問いの答えの id の過不足で確かめる
-- 使い方: node ../../共通/scripts/shared/書き出す.mjs 決まり/check-facts.sql 種類:=<記入の種類> 記入:=<JSON のファイル> tmp:=<一時フォルダ> [base:=<根拠のファイルの基準のフォルダ。既定は今のフォルダ>]
-- 読む: 記入、references/<種類>.schema.json、根拠のファイル、<一時フォルダ>/target-questions.json(種類 target-answers のとき。読めないときは id を確かめない)
-- 終了: 0 は合格、1 は外れ(「外れ:」の行)、6 は決まらない(「決まらない:」の行)か 2 回直しても外れた(「止まる:」の行)、2 は引数の誤りか、形のファイルを読めない
-- 種類 items は、値 行(ふだんの 1 行の JSON。字は空にしてよい)と 道(点検の道)があるとき、決まり/check-items.sql の確かめを加える。種類 kit と kit-db は、決まり/check-kit.sql の確かめを加える
-- 値 追加([{ path, reason }])は、切り替えの組み立てで見つかった外れ。値 下見 があるときは、合格しても外れた回数を消さない(あとの確かめが残っているため)
-- 消してよい: {"フォルダ": "{tmp}/attempts", "名前": "{種類}"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数(種類, 道, 基準, tmp) AS SELECT max(iif(名前 = '種類', 値, NULL)), max(iif(名前 = '記入', 値, NULL)), COALESCE(max(iif(名前 = 'base', 値, NULL)), ''), max(iif(名前 = 'tmp', 値, NULL)) FROM 値;
CREATE VIEW 記入(種類, 道, 基準, tmp) AS SELECT 種類, 道, 基準, tmp FROM 引数 WHERE 種類 IN ('request', 'target-answers', 'items', 'switch', 'kit', 'kit-db', 'texts', 'overwrite') AND 道 <> '' AND tmp <> '' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/check-facts.sql の引数の形が違う。', 'SKILL.md の step のコマンドの形で実行し直す。', 2 WHERE NOT EXISTS (SELECT 1 FROM 記入)
  UNION ALL SELECT '記入', '記入を確かめられない(' || 理由 || ')。', '記入の JSON のファイルを確かめてから、もう一度実行する。', 2 FROM 確かめられない;
CREATE TABLE 問い AS SELECT key AS i, value ->> '$.id' AS id FROM (SELECT 読み解く(全文(rtrim(tmp, '/') || '/target-questions.json')) AS q FROM 記入 WHERE 種類 = 'target-answers'), json_each(q, iif(json_type(q) = 'array', '$', '$.questions')) WHERE json_type(value, '$.id') = 'text';
CREATE VIEW 答え(i, id) AS SELECT e.key, e.value ->> '$.id' FROM 記入の中身, json_each(iif(種類 = 'target-answers' AND 形 ->> '$.code' = 0, j, '{}'), '$.answers') e WHERE EXISTS (SELECT 1 FROM 問い);
CREATE VIEW 追加の外れ(順, 道, 理由) AS
  SELECT printf('1%06d1', i), 'answers[' || i || '].id', 'id「' || id || '」の答えが 2 回ある' FROM 答え a WHERE EXISTS (SELECT 1 FROM 答え b WHERE b.id = a.id AND b.i < a.i)
  UNION ALL SELECT printf('1%06d2', i), 'answers[' || i || '].id', 'id「' || id || '」は、問いの一覧にない' FROM 答え WHERE id NOT IN (SELECT id FROM 問い)
  UNION ALL SELECT printf('2%06d', i), 'answers', 'id「' || id || '」の答えがない' FROM 問い WHERE id NOT IN (SELECT id FROM 答え)
  UNION ALL SELECT printf('3%06d', 順), 道, 理由 FROM 項目の事実の外れ
  UNION ALL SELECT printf('3%06d', 順), 道, 理由 FROM 準備の外れ
  UNION ALL SELECT printf('4%06d', e.key), e.value ->> '$.path', e.value ->> '$.reason' FROM 値, json_each(値) e WHERE 名前 = '追加';
CREATE VIEW 並び(頭, s) AS SELECT substr(行, 1, instr(行, ': ') - 1), group_concat(行, '、' ORDER BY n) FROM 確かめの行 GROUP BY 1;
-- read-target.js --decide(値 段 が decide)は、答えを直して続けられる外れ(外れと、2 回直しても外れた)を、終了コード 0 と「外れ:」「進展なし:」の行で返す。決まらないは読み替えない
CREATE VIEW 読み替え(する) AS SELECT 1 FROM 値, 記入の中身, 判定 WHERE 名前 = '段' AND 値 = 'decide' AND 種類 = 'target-answers' AND 結果 IN ('外れ', '進展なし');
CREATE VIEW 出す行(n, 行) AS SELECT n, iif(種類 IN ('items', 'switch', 'kit', 'kit-db'), 行, replace(行, '進展なし: ' || 種類 || ' を', '止まる: ' || 種類 || ' を')) FROM 確かめの行, 記入の中身;
-- 読み替えるときは、行の中の改行の字のあとの「止まる: 」も「進展なし: 」にする
CREATE VIEW 表示の行(n, 行) AS SELECT n, iif(EXISTS (SELECT 1 FROM 読み替え),
  substr(replace(replace(replace(replace(char(10) || 行, char(10) || '止まる: ', char(10) || '進展なし: '), char(13) || '止まる: ', char(13) || '進展なし: '), char(8232) || '止まる: ', char(8232) || '進展なし: '), char(8233) || '止まる: ', char(8233) || '進展なし: '), 2), 行) FROM 出す行;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json(j)) FROM 回数を書く
  UNION ALL SELECT '消す', json_array(p) FROM 回数の道, 判定 WHERE 結果 = '合格' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '下見')
  UNION ALL SELECT '表示', (SELECT json_group_array(行 ORDER BY n) FROM 表示の行)
  UNION ALL SELECT '後で中止', CASE 結果
      WHEN '外れ' THEN json_object('終了', iif(EXISTS (SELECT 1 FROM 読み替え), 0, 1),'理由', '記入が確かめに外れた(' || s || ')', '次', '外れの行が挙げた欄を直してから、もう一度実行する。')
      WHEN '進展なし' THEN json_object('終了', iif(EXISTS (SELECT 1 FROM 読み替え), 0, 6),'理由', '記入を 2 回直しても外れた(' || s || ')', '次', '外れの行が挙げた欄の根拠のファイルと行を確かめてから、もう一度実行する。')
      ELSE json_object('終了', 6, '理由', '記入の答えが決まらない(' || s || ')', '次', 'その行が挙げた問いの答えを、依頼の文か会話で決めてから、もう一度実行する。') END FROM 判定, 並び WHERE 頭 IN ('外れ', '決まらない');
