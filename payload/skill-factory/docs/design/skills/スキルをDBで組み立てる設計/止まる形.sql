-- 「必要な物の入れ方を伝えて止まる」形を断る決まり(設計.md の章 97)。型.sql のあとに読む。
-- 正しい形は 1 つだけ: 入れてよいかを 1 回聞く → 入れるなら AI が入れる → 確かめ直して続ける。
-- この決まりには、取り込みの間の例外(legacy_load)と、前からある違反の一覧(violation_known)の例外がない。

-- 1. 必要な物の表。入れるコマンドは、ここと表 tool、tool_host だけに置く。
-- 道具(tool が NULL でない行)の見方と入れ方は、表 tool、tool_probe、tool_host だけが持つ。ここには書けない。読むのはビュー need_item_all。
-- tool の行は、スキルの取り込みのときに入るので、外部キーにはできない(空の DB では、指す先がない)。
CREATE TABLE need_item (
  name TEXT NOT NULL PRIMARY KEY CHECK (length(trim(name)) > 0),
  kind TEXT NOT NULL CHECK (kind IN ('コマンド', 'パッケージ', 'ブラウザ', '書体', '版')),
  tool TEXT CHECK (tool = name),                             -- 表 tool の名前。道具でない物は NULL
  probe TEXT CHECK (length(trim(probe)) > 0),                -- 有無の見方(動かすコマンドか、見るファイル)。道具でない物だけが持つ
  install TEXT CHECK (length(trim(install)) > 0),            -- 入れるコマンド。道具でない物だけが持つ
  CHECK ((tool IS NULL) = (probe IS NOT NULL)), CHECK ((tool IS NULL) = (install IS NOT NULL))
) STRICT, WITHOUT ROWID;
CREATE TRIGGER need_item_tool_insert BEFORE INSERT ON need_item WHEN NEW.tool IS NULL AND EXISTS (SELECT 1 FROM tool t WHERE t.name = NEW.name)
BEGIN SELECT RAISE(ABORT, '表 tool にある道具の見方と入れ方は、必要な物の表に書けない'); END;
CREATE TRIGGER need_item_tool_update BEFORE UPDATE ON need_item WHEN NEW.tool IS NULL AND EXISTS (SELECT 1 FROM tool t WHERE t.name = NEW.name)
BEGIN SELECT RAISE(ABORT, '表 tool にある道具の見方と入れ方は、必要な物の表に書けない'); END;
CREATE TRIGGER tool_need_item_insert BEFORE INSERT ON tool WHEN EXISTS (SELECT 1 FROM need_item i WHERE i.name = NEW.name AND i.tool IS NULL)
BEGIN SELECT RAISE(ABORT, '必要な物の表が、同じ名前の物の見方と入れ方を持っている'); END;
CREATE TRIGGER tool_need_item_update BEFORE UPDATE OF name ON tool WHEN EXISTS (SELECT 1 FROM need_item i WHERE i.name = NEW.name AND i.tool IS NULL)
BEGIN SELECT RAISE(ABORT, '必要な物の表が、同じ名前の物の見方と入れ方を持っている'); END;
-- 必要な物の全部。1 行が 1 つの物。道具の見方と入れ方は、表 tool と tool_host から読む。
CREATE VIEW need_item_all AS SELECT i.name, i.kind,
  CASE WHEN i.tool IS NULL THEN i.probe WHEN t.class = '前提' THEN t.check_command ELSE (SELECT group_concat('node_modules/' || p.tool || '/' || p.probe, ' / ' ORDER BY p.probe) FROM tool_probe p WHERE p.tool = i.tool) END AS probe,
  CASE WHEN i.tool IS NULL THEN i.install WHEN t.class = '前提' THEN (SELECT group_concat(h.manager || ': ' || h.package, ' / ' ORDER BY h.os) FROM tool_host h WHERE h.tool = i.tool) WHEN t.name IS NOT NULL THEN 'npm install --prefix <ツールのフォルダ> ' || t.name || '@' || t.version END AS install
FROM need_item i LEFT JOIN tool t ON t.name = i.tool;
-- 必要な物の別の名前。1 行が、別の名前と、指す物の組。
CREATE TABLE need_alias (alias TEXT NOT NULL PRIMARY KEY CHECK (length(trim(alias)) > 0), item TEXT NOT NULL REFERENCES need_item(name) ON UPDATE CASCADE) STRICT, WITHOUT ROWID;
CREATE INDEX need_alias_fk_item ON need_alias(item);
INSERT INTO need_item(name, kind, tool, probe, install) VALUES
  ('node', 'コマンド', 'node', NULL, NULL),
  ('npm', 'コマンド', 'npm', NULL, NULL),
  ('git', 'コマンド', 'git', NULL, NULL),
  ('node の版', '版', NULL, 'node --version', 'brew upgrade node / snap refresh node / winget upgrade OpenJS.NodeJS'),
  ('playwright', 'パッケージ', 'playwright', NULL, NULL),
  ('chromium', 'ブラウザ', NULL, '@playwright/browser-chromium の本体のファイル', 'npm install --prefix <ツールのフォルダ> @playwright/browser-chromium'),
  ('ajv', 'パッケージ', 'ajv', NULL, NULL),
  ('lint の道具', 'パッケージ', NULL, 'node_modules/.bin の lint のコマンド', 'npm install'),
  ('依存のパッケージ', 'パッケージ', NULL, 'node_modules/', 'npm ci'),
  ('日本語の書体', '書体', NULL, 'fc-list :lang=ja', 'apt install fonts-noto-cjk(macOS と Windows は、OS が持つ)');
INSERT INTO need_alias(alias, item) VALUES ('node.js', 'node'), ('nodejs', 'node'), ('engines', 'node の版'), ('npx', 'npm'), ('playwright-core', 'playwright'), ('プレイライト', 'playwright'), ('chrome', 'chromium'), ('クロミウム', 'chromium'), ('ブラウザ', 'chromium'), ('browser', 'chromium'),
  ('フォント', '日本語の書体'), ('書体', '日本語の書体'), ('font', '日本語の書体'), ('fonts', '日本語の書体'), ('前提ツール', 'node'), ('前提の道具', 'node'), ('必要なツール', 'node'), ('必要な道具', 'node'), ('必要なソフト', 'node'), ('node_modules', '依存のパッケージ'), ('依存パッケージ', '依存のパッケージ'), ('lint', 'lint の道具'), ('ランタイム', 'node'), ('合う版', 'node の版'), ('版の合う', 'node の版');
-- 語。どれも、本文を小文字にし、空白と引用符と + を除いてから(how が 字)か、記号と助詞で区切ってから(how が 語)比べる
CREATE TABLE need_word (word TEXT NOT NULL, class TEXT NOT NULL CHECK (class IN ('強い', '弱い', 'ない', '不足', '止まる', '調べる', '終わる', '出す')), how TEXT NOT NULL CHECK (how IN ('字', '語')), PRIMARY KEY (word, class)) STRICT, WITHOUT ROWID;
INSERT INTO need_word(word, class, how) VALUES
  ('インストール', '強い', '字'), ('セットアップ', '強い', '字'), ('導入し', '強い', '字'), ('導入す', '強い', '字'), ('導入の', '強い', '字'), ('導入が', '強い', '字'), ('導入を', '強い', '字'), ('導入後', '強い', '字'),
  (' install ', '強い', '語'), (' installed ', '強い', '語'), (' installing ', '強い', '語'), (' brew ', '強い', '語'), (' winget ', '強い', '語'), (' apt ', '強い', '語'), (' apt get ', '強い', '語'), (' homebrew ', '強い', '語'), (' npm i ', '強い', '語'), (' npm ci ', '強い', '語'), (' pip ', '強い', '語'), (' set up ', '強い', '語'), (' choco ', '強い', '語'), (' yum ', '強い', '語'), (' dnf ', '強い', '語'), (' snap ', '強い', '語'),
  ('入れ', '弱い', '字'), ('用意', '弱い', '字'), ('整え', '弱い', '字'), ('そろえ', '弱い', '字'), ('揃え', '弱い', '字'), ('足し', '弱い', '字'), ('追加し', '弱い', '字'), ('取得し', '弱い', '字'), ('ダウンロード', '弱い', '字'), ('載せ', '弱い', '字'), ('更新し', '弱い', '字'), ('上げて', '弱い', '字'), ('置いて', '弱い', '字'), ('準備し', '弱い', '字'), ('有効にし', '弱い', '字'), ('使えるように', '弱い', '字'),
  (' add ', '弱い', '語'), (' download ', '弱い', '語'), (' provide ', '弱い', '語'), (' upgrade ', '弱い', '語'), (' setup ', '弱い', '語'), (' enable ', '弱い', '語'),
  ('がない', 'ない', '字'), ('はない', 'ない', '字'), ('もない', 'ない', '字'), ('無い', 'ない', '字'), ('見つから', 'ない', '字'), ('見当たら', 'ない', '字'), ('ありません', 'ない', '字'), ('必要', 'ない', '字'), ('要る', 'ない', '字'), ('要り', 'ない', '字'), ('不足', 'ない', '字'), ('足りない', 'ない', '字'), ('入っていない', 'ない', '字'), ('未導入', 'ない', '字'), ('使えない', 'ない', '字'), ('動かない', 'ない', '字'), ('合わない', 'ない', '字'), ('古い', 'ない', '字'), ('低い', 'ない', '字'),
  (' not found ', 'ない', '語'), (' missing ', 'ない', '語'), (' required ', 'ない', '語'), (' requires ', 'ない', '語'), (' needs ', 'ない', '語'), (' need ', 'ない', '語'), (' cannot find ', 'ない', '語'), (' unavailable ', 'ない', '語'), (' without ', 'ない', '語'), (' too old ', 'ない', '語'), (' not available ', 'ない', '語'),
  ('stop(', '止まる', '字'), ('stop2(', '止まる', '字'), ('stoperror(', '止まる', '字'), ('ledgererror(', '止まる', '字'), ('fail(', '止まる', '字'), ('cant(', '止まる', '字'), ('die(', '止まる', '字'), ('throw', '止まる', '字'), ('exit(', '止まる', '字'), ('exitcode=', '止まる', '字'), ('errors.push(', '止まる', '字'), ('console.error(', '止まる', '字'), ('stderr', '止まる', '字'), ('raise', '止まる', '字'), ('理由', '止まる', '字'), ('次にする', '止まる', '字'), ('もう一度', '止まる', '字'), ('中止', '止まる', '字'), ('止ま', '止まる', '字'), ('止め', '止まる', '字'), ('やり直', '止まる', '字'), ('終える', '止まる', '字'), ('終わる', '止まる', '字'), ('終わり', '止まる', '字'), ('続けられない', '止まる', '字'), ('進めない', '止まる', '字'), ('exit1', '止まる', '字'), ('exit2', '止まる', '字'), ('exit3', '止まる', '字'), ('abort', '止まる', '字'), ('tryagain', '止まる', '字'), ('rerun', '止まる', '字'), ('再実行', '止まる', '字'), ('再度', '止まる', '字'),
  ('existssync', '調べる', '字'), ('which', '調べる', '字'), ('command-v', '調べる', '字'), ('--version', '調べる', '字'), ('require.resolve', '調べる', '字'), ('import(', '調べる', '字'), ('accesssync(', '調べる', '字'), ('statsync(', '調べる', '字'),
  ('exit(', '終わる', '字'), ('exit1', '終わる', '字'), ('exit2', '終わる', '字'), ('exit3', '終わる', '字'), ('exitcode=', '終わる', '字'), ('throw', '終わる', '字'),
  ('stop(', '出す', '字'), ('stop2(', '出す', '字'), ('stoperror(', '出す', '字'), ('ledgererror(', '出す', '字'), ('fail(', '出す', '字'), ('cant(', '出す', '字'), ('die(', '出す', '字'), ('thrownew', '出す', '字'), ('exit1', '出す', '字'), ('exit(1', '出す', '字'), ('exit(2', '出す', '字'), ('exit(3', '出す', '字'), ('理由:', '出す', '字'), ('もう一度実行', '出す', '字'), ('もう一度依頼', '出す', '字'), ('raise', '出す', '字'), ('sys.exit(', '出す', '字');
-- 「不足」は、名前がなくても、必要な物がないことを言う語。この語か、必要な物の名前がある本文は、表 need_form の形でなければ断る
INSERT INTO need_word(word, class, how) VALUES ('足らない', '不足', '字'), ('足りない', '不足', '字'), ('足りず', '不足', '字'), ('不足', '不足', '字'), ('入っていない', '不足', '字'), ('入っていません', '不足', '字'), ('入っていなければ', '不足', '字'), ('未導入', '不足', '字'), ('持っていない', '不足', '字'), ('揃っていない', '不足', '字'), ('そろっていない', '不足', '字'), ('そろわない', '不足', '字'), ('整っていない', '不足', '字'), ('準備ができていない', '不足', '字'), ('用意できたら', '不足', '字'), ('用意されていない', '不足', '字'), ('手当て', '不足', '字'), ('未満', '不足', '字'), ('対象外', '不足', '字'), ('動かせません', '不足', '字'), ('欠けて', '不足', '字'), ('導入前', '不足', '字'), ('見当たらな', '不足', '字'), ('環境が', '不足', '字'), ('いれてから', '不足', '字'), ('入れてから', '不足', '字'), ('入れ終え', '不足', '字'), ('入れておいて', '不足', '字'), ('入れてもらう', '不足', '字'), ('使えるようにしてから', '不足', '字'), ('終了する', '不足', '字'), ('打ち切', '不足', '字'), (' missing ', '不足', '語'), (' not installed ', '不足', '語'), (' not found ', '不足', '語'), (' provisioned ', '不足', '語'), (' prerequisite ', '不足', '語'), (' prerequisites ', '不足', '語'), (' bail out ', '不足', '語'), (' aborting ', '不足', '語');
INSERT INTO need_item(name, kind, probe, install) VALUES ('docker', 'コマンド', 'docker --version', 'brew install docker'), ('hugo', 'コマンド', 'hugo version', 'brew install hugo');
INSERT INTO need_item(name, kind, tool) VALUES ('textlint', 'パッケージ', 'textlint'), ('pngjs', 'パッケージ', 'pngjs'), ('ffmpeg', 'コマンド', 'ffmpeg');
INSERT INTO need_alias(alias, item) VALUES ('ノード', 'node'), ('ドッカー', 'docker');
-- 名前の一覧。表 tool の名前は、足した時から自動で入る(書き忘れて逃げられない)
CREATE VIEW need_name_tok AS SELECT name AS item, ' ' || replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(name),'node "<',' '),'node \"<',' '),'node "${',' '),'node ${',' '),'node ../',' '),'node <',' '),'node ⟦',' '),'node -p',' '),'node -e',' '),'node scripts/',' '),'node --no-warnings',' '),'process.execpath',' '),char(8203),''),char(8204),''),char(8205),''),char(65279),''),char(173),''),char(8288),''),char(9),' '),char(13),' '),char(10),' '),char(12288),' '),'"',' '),'''',' '),'`',' '),'(',' '),')',' '),',',' '),';',' '),':',' '),'=',' '),'/',' '),'.',' '),'[',' '),']',' '),'{',' '),'}',' '),'<',' '),'>',' '),'|',' '),'-',' '),'_',' '),'@',' '),'&',' '),'*',' '),'$',' '),'\',' '),'が',' '),'を',' '),'の',' '),'は',' '),'に',' '),'と',' '),'で',' '),'も',' '),'や',' '),'、',' '),'。',' '),'「',' '),'」',' '),'う',' '),'る',' '),'い',' '),'た',' '),'（',' '),'）',' '),'・',' ') || ' ' AS tok, replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(name),' ',''),char(9),''),char(13),''),char(10),''),char(12288),''),'"',''),'''',''),'`',''),'+',''),',',''),'[',''),']',''),'*',''),'\',''),char(8203),''),char(8204),''),char(8205),''),char(65279),''),char(173),''),char(8288),'') AS word FROM tool UNION SELECT name, ' ' || replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(name),'node "<',' '),'node \"<',' '),'node "${',' '),'node ${',' '),'node ../',' '),'node <',' '),'node ⟦',' '),'node -p',' '),'node -e',' '),'node scripts/',' '),'node --no-warnings',' '),'process.execpath',' '),char(8203),''),char(8204),''),char(8205),''),char(65279),''),char(173),''),char(8288),''),char(9),' '),char(13),' '),char(10),' '),char(12288),' '),'"',' '),'''',' '),'`',' '),'(',' '),')',' '),',',' '),';',' '),':',' '),'=',' '),'/',' '),'.',' '),'[',' '),']',' '),'{',' '),'}',' '),'<',' '),'>',' '),'|',' '),'-',' '),'_',' '),'@',' '),'&',' '),'*',' '),'$',' '),'\',' '),'が',' '),'を',' '),'の',' '),'は',' '),'に',' '),'と',' '),'で',' '),'も',' '),'や',' '),'、',' '),'。',' '),'「',' '),'」',' '),'う',' '),'る',' '),'い',' '),'た',' '),'（',' '),'）',' '),'・',' ') || ' ', replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(name),' ',''),char(9),''),char(13),''),char(10),''),char(12288),''),'"',''),'''',''),'`',''),'+',''),',',''),'[',''),']',''),'*',''),'\',''),char(8203),''),char(8204),''),char(8205),''),char(65279),''),char(173),''),char(8288),'') FROM need_item UNION SELECT item, ' ' || replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(alias),'node "<',' '),'node \"<',' '),'node "${',' '),'node ${',' '),'node ../',' '),'node <',' '),'node ⟦',' '),'node -p',' '),'node -e',' '),'node scripts/',' '),'node --no-warnings',' '),'process.execpath',' '),char(8203),''),char(8204),''),char(8205),''),char(65279),''),char(173),''),char(8288),''),char(9),' '),char(13),' '),char(10),' '),char(12288),' '),'"',' '),'''',' '),'`',' '),'(',' '),')',' '),',',' '),';',' '),':',' '),'=',' '),'/',' '),'.',' '),'[',' '),']',' '),'{',' '),'}',' '),'<',' '),'>',' '),'|',' '),'-',' '),'_',' '),'@',' '),'&',' '),'*',' '),'$',' '),'\',' '),'が',' '),'を',' '),'の',' '),'は',' '),'に',' '),'と',' '),'で',' '),'も',' '),'や',' '),'、',' '),'。',' '),'「',' '),'」',' '),'う',' '),'る',' '),'い',' '),'た',' '),'（',' '),'）',' '),'・',' ') || ' ', replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(alias),' ',''),char(9),''),char(13),''),char(10),''),char(12288),''),'"',''),'''',''),'`',''),'+',''),',',''),'[',''),']',''),'*',''),'\',''),char(8203),''),char(8204),''),char(8205),''),char(65279),''),char(173),''),char(8288),'') FROM need_alias;

-- 2. 中止の理由の、閉じた一覧。番号で選ぶ。行は増やせない
CREATE TABLE stop_reason (no INTEGER NOT NULL PRIMARY KEY, name TEXT NOT NULL UNIQUE) STRICT;
INSERT INTO stop_reason VALUES (1, '動作が失敗した'), (2, '決まらない'), (3, 'ユーザーが中止を選んだ'), (4, '入力が決まりに合わない'), (5, 'ほかのスキルの成果物がない'), (6, 'ファイルを読み書きできない'), (7, '必要な物がない');
CREATE TRIGGER stop_reason_closed_insert BEFORE INSERT ON stop_reason BEGIN SELECT RAISE(ABORT, '中止の理由の一覧は閉じている。今ある番号から選ぶ'); END;
CREATE TRIGGER stop_reason_closed_update BEFORE UPDATE ON stop_reason BEGIN SELECT RAISE(ABORT, '中止の理由の一覧は閉じている。今ある番号から選ぶ'); END;
CREATE TRIGGER stop_reason_closed_delete BEFORE DELETE ON stop_reason BEGIN SELECT RAISE(ABORT, '中止の理由の一覧は閉じている。今ある番号から選ぶ'); END;
-- 「入れてよいかを聞く step」。形で決める: ユーザー確認で、質問が道具を入れることを聞き、入れる選択肢が別の step へ進み、やめる選択肢が中止になる
CREATE VIEW need_ask AS SELECT s.skill, s.step_key, y.target_step_key AS install_step, z.line_seq AS no_seq FROM step s
  JOIN step_question_all q ON q.skill = s.skill AND q.step_key = s.step_key JOIN step_choice_all y ON y.skill = s.skill AND y.step_key = s.step_key AND y.target = 'step' AND y.name GLOB '*インストール*'
  JOIN step_choice_all z ON z.skill = s.skill AND z.step_key = s.step_key AND z.target = '中止'
 WHERE s.kind = 'ユーザー確認' AND instr(q.text, 'インストールしますか') > 0 AND EXISTS (SELECT 1 FROM step_common k WHERE k.skill = s.skill AND k.step_key = s.step_key)
   AND (SELECT count(*) FROM step_choice_all c WHERE c.skill = s.skill AND c.step_key = s.step_key) = 2;
-- 中止の所の全部(本文、行き先、選択肢)
-- key は、数字を除いた文(番号の参照記号は、作り直すと振り直されるため)
CREATE VIEW stop_site AS SELECT *, replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(body,'0',''),'1',''),'2',''),'3',''),'4',''),'5',''),'6',''),'7',''),'8',''),'9','') AS key FROM (
SELECT skill, 'step:' || step_key AS place, seq, '本文' AS how, text AS body FROM step_line_all WHERE text IS NOT NULL AND (instr(text, '中止') > 0 OR instr(text, '次にすること') > 0 OR instr(text, 'もう一度実行') > 0)
UNION ALL SELECT skill, 'step:' || step_key, line_seq, '行き先', coalesce(cond_note, '') || ' → 中止 ' || coalesce(target_note, '') FROM step_route_all WHERE target = '中止'
UNION ALL SELECT skill, 'step:' || step_key, line_seq, '選択肢', name || ' ' || coalesce(action_note, '') || ' → 中止 ' || coalesce(reason, '') || ' ' || coalesce(next_action, '') FROM step_choice_all WHERE target = '中止'
UNION ALL SELECT skill, '本文の節', 0, '本文', text FROM skill_bullet_v WHERE instr(text, '中止') > 0 OR instr(text, '次にすること') > 0
UNION ALL SELECT skill, '本文の節', 0, '本文', text FROM skill_text_v WHERE instr(text, '中止') > 0 OR instr(text, '次にすること') > 0);
-- 部品(スクリプト、SQL、リファレンス、アセット)の中の、語を持つ行。部品を入れるたびに、DB が中身から作る(手では書けない)
CREATE TABLE need_scan (
  component TEXT NOT NULL REFERENCES component(name) ON UPDATE CASCADE ON DELETE CASCADE, line INTEGER NOT NULL, text TEXT NOT NULL, norm TEXT NOT NULL, tok TEXT NOT NULL,
  strong INTEGER NOT NULL, weak INTEGER NOT NULL, lack INTEGER NOT NULL, stop INTEGER NOT NULL, probe INTEGER NOT NULL, quit INTEGER NOT NULL, site INTEGER NOT NULL,
  own TEXT NOT NULL, own_strong INTEGER NOT NULL, own_stop INTEGER NOT NULL, own_check INTEGER NOT NULL, -- 同じ文(文が次の行に続くときは、続く行まで)だけで見た結果。need_hit が使う
  PRIMARY KEY (component, line)
) STRICT, WITHOUT ROWID;
-- 作り直しは、この表に部品を入れる 1 か所だけで行う。行がある間だけ need_scan を消せる。終わりに行を消す
CREATE TABLE need_rescan (name TEXT NOT NULL PRIMARY KEY, hash TEXT NOT NULL) STRICT, WITHOUT ROWID;
-- 調べ終えた部品と、調べた中身の hash。DB が、調べた直後に書く(手では書けない)。調べた結果を決める物は、中身(書き換えられない)、語の表(足すことだけができる)、テストの登録の 3 つで、どれかが変わるか、調べた結果の行に手で触ると、下のトリガーがこの行を消す。関所は、この行のない部品だけを調べ直す(答えは、全部を調べ直すときと同じ)
CREATE TABLE need_scan_done (component TEXT NOT NULL PRIMARY KEY REFERENCES component(name) ON UPDATE CASCADE ON DELETE CASCADE, hash TEXT NOT NULL) STRICT, WITHOUT ROWID;
CREATE TRIGGER need_scan_done_only_run BEFORE INSERT ON need_scan_done WHEN NOT EXISTS (SELECT 1 FROM need_rescan r WHERE r.name = NEW.component AND r.hash = NEW.hash) BEGIN SELECT RAISE(ABORT, '調べ終えた記録は、手で書けない。DB が、部品を調べた直後に書く'); END;
CREATE TRIGGER need_scan_done_no_update BEFORE UPDATE OF hash ON need_scan_done BEGIN SELECT RAISE(ABORT, '調べ終えた記録は、手で書けない。DB が、部品を調べた直後に書く'); END;
CREATE TRIGGER need_scan_touch_insert AFTER INSERT ON need_scan WHEN NOT EXISTS (SELECT 1 FROM need_rescan r WHERE r.name = NEW.component) BEGIN DELETE FROM need_scan_done WHERE component = NEW.component; END;
CREATE TRIGGER need_scan_touch_update AFTER UPDATE ON need_scan BEGIN DELETE FROM need_scan_done WHERE component IN (OLD.component, NEW.component); END;
CREATE TRIGGER need_scan_touch_delete AFTER DELETE ON need_scan WHEN NOT EXISTS (SELECT 1 FROM need_rescan r WHERE r.name = OLD.component) BEGIN DELETE FROM need_scan_done WHERE component = OLD.component; END;
CREATE TRIGGER need_word_touch AFTER INSERT ON need_word BEGIN DELETE FROM need_scan_done; END;
-- 調べない部品は、名前の形(tests/、samples/、*.test.*)でなく、ここに登録した部品だけ。外部キーは名前の変更に付いていかないので、登録したまま名前を変えられない
CREATE TABLE need_test_part (component TEXT NOT NULL PRIMARY KEY REFERENCES component(name) ON DELETE CASCADE, kind TEXT NOT NULL CHECK (kind IN ('テスト', '見本'))) STRICT, WITHOUT ROWID;
CREATE TRIGGER need_test_part_no_update BEFORE UPDATE ON need_test_part BEGIN SELECT RAISE(ABORT, 'テストの登録は書き換えられない。消してから、登録し直す'); END;
-- テストでない部品が、登録した部品を使うと、違反の一覧に出す(トリガーで断ると、取り込みが読む組の行を黙って捨て、使っていることが見えなくなる)
CREATE VIEW need_test_used AS SELECT coalesce(c.owner_skill, '(共通)') AS skill, n.component, n.needed FROM component_need n JOIN component c ON c.name = n.component WHERE EXISTS (SELECT 1 FROM need_test_part t WHERE t.component = n.needed) AND NOT EXISTS (SELECT 1 FROM need_test_part t WHERE t.component = n.component);
CREATE TRIGGER need_test_part_add AFTER INSERT ON need_test_part BEGIN INSERT INTO need_rescan(name, hash) SELECT name, hash FROM component WHERE name = NEW.component; END;
CREATE TRIGGER need_test_part_drop AFTER DELETE ON need_test_part BEGIN INSERT INTO need_rescan(name, hash) SELECT name, hash FROM component WHERE name = OLD.component; END;
CREATE TRIGGER need_rescan_run AFTER INSERT ON need_rescan BEGIN DELETE FROM need_scan WHERE component = NEW.name; INSERT INTO need_scan(component, line, text, norm, tok, strong, weak, lack, stop, probe, quit, site, own, own_strong, own_stop, own_check)
  WITH b(x) AS (SELECT CAST(c.body AS TEXT) FROM content_body c WHERE c.hash = NEW.hash AND NEW.name NOT GLOB '*.png' AND NOT EXISTS (SELECT 1 FROM need_test_part r WHERE r.component = NEW.name) AND NEW.name NOT GLOB '*package-lock.json'),
  l(n, x) AS MATERIALIZED (SELECT j.key + 1, j.value FROM b, json_each('[' || replace(json_quote(replace(b.x, char(10), char(57344))), char(57344), '","') || ']') j),
  m(n, x, o, t) AS MATERIALIZED (SELECT n, x, replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(x),' ',''),char(9),''),char(13),''),char(10),''),char(12288),''),'"',''),'''',''),'`',''),'+',''),',',''),'[',''),']',''),'*',''),'\',''),char(8203),''),char(8204),''),char(8205),''),char(65279),''),char(173),''),char(8288),''), ' ' || replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(x),'node "<',' '),'node \"<',' '),'node "${',' '),'node ${',' '),'node ../',' '),'node <',' '),'node ⟦',' '),'node -p',' '),'node -e',' '),'node scripts/',' '),'node --no-warnings',' '),'process.execpath',' '),char(8203),''),char(8204),''),char(8205),''),char(65279),''),char(173),''),char(8288),''),char(9),' '),char(13),' '),char(10),' '),char(12288),' '),'"',' '),'''',' '),'`',' '),'(',' '),')',' '),',',' '),';',' '),':',' '),'=',' '),'/',' '),'.',' '),'[',' '),']',' '),'{',' '),'}',' '),'<',' '),'>',' '),'|',' '),'-',' '),'_',' '),'@',' '),'&',' '),'*',' '),'$',' '),'\',' '),'が',' '),'を',' '),'の',' '),'は',' '),'に',' '),'と',' '),'で',' '),'も',' '),'や',' '),'、',' '),'。',' '),'「',' '),'」',' '),'う',' '),'る',' '),'い',' '),'た',' '),'（',' '),'）',' '),'・',' ') || ' ' FROM l WHERE trim(x) <> '' AND (NOT (NEW.name GLOB '*.[mc]js' OR NEW.name GLOB '*.[jt]s' OR NEW.name GLOB '*.[jt]sx') OR (ltrim(x) NOT GLOB '//*' AND ltrim(x) NOT GLOB '[*] *')) AND NOT (NEW.name GLOB '*.sql' AND ltrim(x) GLOB '--*') AND NOT ((NEW.name GLOB '*.py' OR NEW.name GLOB '*.sh') AND ltrim(x) GLOB '#*')),
  p AS MATERIALIZED (SELECT n, x, o, t, coalesce(lead(o) OVER w, '') o2, coalesce(lead(t) OVER w, '') t2, coalesce(lag(o, 2) OVER w, '') || char(10) || coalesce(lag(o) OVER w, '') || char(10) || o || char(10) || coalesce(lead(o) OVER w, '') || char(10) || coalesce(lead(o, 2) OVER w, '') near,
    -- 文が次の行に続くか。JSON は「理由」の次の行の「次」まで、SQL はコンマで終わる行(理由の列)の次の列まで、JS は ; { } まで(const で名前を付けた値を、文字列のない次の行が使うときは、次の行も。stop(m) の形)、文書は。か次の項目まで
    CASE WHEN NEW.name GLOB '*.json' THEN x GLOB '*"理由":*' AND x NOT GLOB '*"次":*' AND coalesce(lead(x) OVER w, '') GLOB '*"次":*' WHEN NEW.name GLOB '*.sql' THEN rtrim(x) GLOB '*,' WHEN NEW.name GLOB '*.[mc]js' OR NEW.name GLOB '*.[jt]s' OR NEW.name GLOB '*.[jt]sx' THEN rtrim(x) NOT GLOB '*[;{}]' OR (ltrim(x) GLOB 'const [A-Za-z_]* = *' AND ' ' || coalesce(lead(x) OVER w, '') || ' ' GLOB '*[^A-Za-z0-9_]' || substr(ltrim(x), 7, instr(ltrim(x), ' = ') - 7) || '[^A-Za-z0-9_]*' AND coalesce(lead(x) OVER w, '') NOT GLOB '*[''"`]*') ELSE rtrim(x) NOT GLOB '*[。|:`>]' AND ltrim(x) NOT GLOB '#*' AND ltrim(coalesce(lead(x) OVER w, '')) NOT GLOB '[-#|<0-9`]*' END AS cont, coalesce(lead(x) OVER w, '') x2, lag(o) OVER w o0 FROM m WINDOW w AS (ORDER BY n)),
  -- 依存の一式を入れるコマンド(パッケージの名前がない npm install、npm ci、pip install -r)、ファイルの名前、引数の名前、差し込みの名前、聞く質問の 2 つの選択肢(インストールする / やめる)、流れの図の項目の見出しは、必要な物の入れ方の話でないので、強い語を見る前に外す
  g AS MATERIALIZED (SELECT p.*, coalesce(lag(cont) OVER v, 0) AS cont0, replace(replace(replace(replace(replace(replace(replace(lower(x || CASE WHEN cont THEN ' ' || x2 ELSE '' END), 'venv` の pip で', 'venv` で'), char(8203), ''), char(8204), ''), char(8205), ''), char(65279), ''), char(173), ''), char(8288), '') AS y FROM p WINDOW v AS (ORDER BY n)),
  h AS MATERIALIZED (SELECT g.*, replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(y, 'npm install --cache', ' '), 'npm install`', ' '), 'npm install"', ' '), 'npm install''', ' '), 'npm install)', ' '), 'npm install|', ' '), 'npm install、', ' '), 'npm ci', ' '), 'pip install -r', ' '), 'bundle install', ' '), '--install', ' '), 'install-', ' '), '{{install}}', ' '), 'install.js', ' '), 'install script', ' '), '"install"', ' '), '導入の結果', ' '), '-install.mjs', ' '), '.npm-cache/pip', ' '), 'インストールする / やめる', ' '), 'のインストール","s":"', ' '), 'の導入(導入を選んだときだけ)","s":"', ' ') AS z FROM g),
  f AS (SELECT n, x, o || o2 AS o, t || t2 AS t,
    EXISTS (SELECT 1 FROM need_word w WHERE w.class = '強い' AND ((w.how = '字' AND instr(o || o2, w.word) > 0) OR (w.how = '語' AND instr(t, w.word) > 0))) AND NOT EXISTS (SELECT 1 FROM need_word w WHERE w.class = '強い' AND w.how = '字' AND instr(o2, w.word) > 0 AND instr(o, w.word) = 0) AS strong,
    EXISTS (SELECT 1 FROM need_word w WHERE w.class = '弱い' AND ((w.how = '字' AND instr(o || o2, w.word) > 0) OR (w.how = '語' AND instr(t || t2, w.word) > 0))) AS weak, EXISTS (SELECT 1 FROM need_word w WHERE w.class = 'ない' AND ((w.how = '字' AND instr(o || o2, w.word) > 0) OR (w.how = '語' AND instr(t || t2, w.word) > 0))) AS lack, EXISTS (SELECT 1 FROM need_word w WHERE w.class = '止まる' AND ((w.how = '字' AND instr(near, w.word) > 0) OR (w.how = '語' AND instr('', w.word) > 0))) AS stop, EXISTS (SELECT 1 FROM need_word w WHERE w.class = '調べる' AND ((w.how = '字' AND instr(near, w.word) > 0) OR (w.how = '語' AND instr('', w.word) > 0))) AS probe, EXISTS (SELECT 1 FROM need_word w WHERE w.class = '終わる' AND ((w.how = '字' AND instr(o || o2, w.word) > 0) OR (w.how = '語' AND instr('', w.word) > 0))) AS quit, NEW.name NOT GLOB '*.md' AND NEW.name NOT GLOB '*.html' AND NEW.name NOT GLOB '*.schema.json' AND EXISTS (SELECT 1 FROM need_word w WHERE w.class = '出す' AND ((w.how = '字' AND instr(o, w.word) > 0) OR (w.how = '語' AND instr('', w.word) > 0))) AS site,
    replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(y, '.missing', ''), ' is ', '·is·'), ' not ', '·not '), ' required', '·required'), ' missing', '·missing'), 'find ', 'find·'), 'requires ', 'requires·'), 'need ', 'need·'), 'needs ', 'needs·'), 'install ', 'install·'), 'without ', 'without·'), ' unavailable', '·unavailable'), ' ', ''), char(9), ''), '`', ''), '入れ方」', '」'), '入れ方.', '.'), '入れ方と', 'と'), '*', ''), '''', '"'), char(8203), ''), char(8204), ''), char(8205), ''), char(65279), '') AS own, EXISTS (SELECT 1 FROM need_word w WHERE w.class = '強い' AND ((w.how = '字' AND instr(replace(replace(replace(replace(replace(replace(replace(z, ' ', ''), char(9), ''), '"', ''), '''', ''), '`', ''), '+', ''), '*', ''), w.word) > 0) OR (w.how = '語' AND instr(' ' || replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(z, char(9), ' '), '"', ' '), '''', ' '), '`', ' '), '(', ' '), ')', ' '), ',', ' '), ';', ' '), ':', ' '), '=', ' '), '/', ' '), '.', ' '), '[', ' '), ']', ' '), '{', ' '), '}', ' '), '<', ' '), '>', ' '), '|', ' '), '-', ' '), '_', ' '), '@', ' '), '&', ' '), '*', ' '), '$', ' '), '\', ' '), '、', ' '), '。', ' '), '「', ' '), '」', ' '), 'を', ' '), 'が', ' '), 'で', ' '), 'の', ' '), 'は', ' '), 'に', ' '), 'と', ' '), '・', ' ') || ' ', w.word) > 0))) AS own_strong,
    EXISTS (SELECT 1 FROM need_word w WHERE w.class = '止まる' AND ((w.how = '字' AND instr(CASE WHEN o GLOB '-飛ばした(*' THEN replace(replace(o, '理由', ''), '止め', '') ELSE CASE WHEN cont0 THEN coalesce(o0, '') ELSE '' END || o || CASE WHEN cont THEN o2 ELSE '' END END, w.word) > 0) OR (w.how = '語' AND instr('', w.word) > 0))) AS own_stop, EXISTS (SELECT 1 FROM need_word w WHERE w.class = '調べる' AND ((w.how = '字' AND instr(o || CASE WHEN cont THEN o2 ELSE '' END, w.word) > 0) OR (w.how = '語' AND instr('', w.word) > 0))) AND EXISTS (SELECT 1 FROM need_word w WHERE w.class = '終わる' AND ((w.how = '字' AND instr(replace(o || CASE WHEN cont THEN o2 ELSE '' END, 'throwifnoentry', ''), w.word) > 0) OR (w.how = '語' AND instr('', w.word) > 0))) AS own_check FROM h)
  SELECT NEW.name, n, substr(x, 1, 600), o, t, strong, weak, lack, stop, probe, quit, site, own, own_strong, own_stop, own_check FROM f WHERE site OR strong OR weak OR lack OR (probe AND quit); DELETE FROM need_scan_done WHERE component = NEW.name; INSERT INTO need_scan_done(component, hash) VALUES(NEW.name, NEW.hash); DELETE FROM need_rescan WHERE name = NEW.name; END;
CREATE TRIGGER need_scan_insert AFTER INSERT ON component BEGIN INSERT INTO need_rescan(name, hash) VALUES(NEW.name, NEW.hash); END;
CREATE TRIGGER need_scan_update AFTER UPDATE OF hash, name ON component WHEN NEW.hash IS NOT OLD.hash OR NEW.name IS NOT OLD.name BEGIN INSERT INTO need_rescan(name, hash) VALUES(NEW.name, NEW.hash); END;
CREATE TRIGGER need_scan_keep BEFORE DELETE ON need_scan WHEN EXISTS (SELECT 1 FROM component c WHERE c.name = OLD.component) AND NOT EXISTS (SELECT 1 FROM need_rescan r WHERE r.name = OLD.component) BEGIN SELECT RAISE(ABORT, '調べた結果は消せない。部品の中身から DB が作る'); END;
CREATE TRIGGER component_needs_content BEFORE INSERT ON component WHEN NOT EXISTS (SELECT 1 FROM content c WHERE c.hash = NEW.hash) BEGIN SELECT RAISE(ABORT, '部品より先に、中身を入れる'); END;
-- 通すのは、同じ中身の置き場を替える行だけ: 画面のファイルの本文を外してパスにする(そのパスのファイルの SHA-256 が hash と同じとき)、パスから本文に戻す(本文の SHA-256 が hash と同じとき)
CREATE TRIGGER content_no_insert_file BEFORE INSERT ON content WHEN NEW.file IS NOT NULL BEGIN SELECT RAISE(ABORT, '中身は、本文で入れる(パスにするのは、書き出しのあと)'); END;
CREATE TRIGGER content_no_update BEFORE UPDATE ON content
WHEN NEW.hash IS NOT OLD.hash OR NEW.size IS NOT OLD.size OR CASE WHEN NEW.file IS NULL THEN OLD.file IS NULL OR sf_sha256(NEW.body) IS NOT OLD.hash
  ELSE NOT EXISTS (SELECT 1 FROM sf_screen_file s WHERE s.hash = NEW.hash AND s.file = NEW.file) OR length(sf_file_body(NEW.file, NEW.hash)) IS NOT NEW.size END
BEGIN SELECT RAISE(ABORT, '中身は書き換えられない。新しい中身を入れる'); END;
CREATE TRIGGER need_word_keep_delete BEFORE DELETE ON need_word BEGIN SELECT RAISE(ABORT, '必要な物を見つける語は消せない'); END;
CREATE TRIGGER need_word_keep_update BEFORE UPDATE OF word, class, how ON need_word BEGIN SELECT RAISE(ABORT, '必要な物を見つける語は変えられない'); END;
CREATE TRIGGER need_alias_keep_delete BEFORE DELETE ON need_alias BEGIN SELECT RAISE(ABORT, '必要な物を見つける語は消せない'); END;
CREATE TRIGGER need_alias_keep_update BEFORE UPDATE OF alias, item ON need_alias BEGIN SELECT RAISE(ABORT, '必要な物を見つける語は変えられない'); END;
CREATE TRIGGER need_item_keep_delete BEFORE DELETE ON need_item BEGIN SELECT RAISE(ABORT, '必要な物を見つける語は消せない'); END;
CREATE TRIGGER need_item_keep_update BEFORE UPDATE OF name ON need_item BEGIN SELECT RAISE(ABORT, '必要な物を見つける語は変えられない'); END;
-- 中止の所ごとの理由。1 行が 1 か所。文でなく番号で持つ
CREATE TABLE stop_use (skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE, place TEXT NOT NULL, key TEXT NOT NULL, reason_no INTEGER NOT NULL REFERENCES stop_reason(no), PRIMARY KEY (skill, place, key)) STRICT, WITHOUT ROWID;
CREATE INDEX stop_use_fk_reason_no ON stop_use(reason_no);
-- スクリプト、SQL、JSON が出す中止の文の理由。「必要な物がない」は選べない
CREATE TABLE stop_use_file (component TEXT NOT NULL REFERENCES component(name) ON UPDATE CASCADE ON DELETE CASCADE, key TEXT NOT NULL, reason_no INTEGER NOT NULL REFERENCES stop_reason(no) CHECK (reason_no <> 7), PRIMARY KEY (component, key)) STRICT, WITHOUT ROWID;
CREATE INDEX stop_use_file_fk_reason_no ON stop_use_file(reason_no);
-- 部品の中の、中止の文がある行。1 行が 1 か所。key は、数字を除いた文。
CREATE VIEW stop_site_file AS SELECT n.component, n.line, n.text, replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(n.text,'0',''),'1',''),'2',''),'3',''),'4',''),'5',''),'6',''),'7',''),'8',''),'9','') AS key, coalesce(p.owner_skill, '(共通)') AS skill FROM need_scan n JOIN component p ON p.name = n.component WHERE n.site;
CREATE TRIGGER stop_use_need_insert BEFORE INSERT ON stop_use WHEN NEW.reason_no = 7 AND NOT EXISTS (SELECT 1 FROM need_ask a JOIN stop_site t ON t.skill = a.skill AND t.place = 'step:' || a.step_key AND t.seq = a.no_seq AND t.how = '選択肢' WHERE a.skill = NEW.skill AND NEW.place = t.place AND NEW.key = t.key)
BEGIN SELECT RAISE(ABORT, '理由「必要な物がない」は、入れてよいかを聞く共通の step の「やめる」だけが選べる。聞く → 入れる → 確かめ直して続ける、の形にする'); END;
-- 持ち主の名前が一覧にないのは、スキルの名前の変更の途中(ON UPDATE CASCADE が、step より先に、この表を付け替えることがある)
CREATE TRIGGER stop_use_need_update BEFORE UPDATE ON stop_use WHEN NEW.reason_no = 7 AND EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill) AND NOT EXISTS (SELECT 1 FROM need_ask a JOIN stop_site t ON t.skill = a.skill AND t.place = 'step:' || a.step_key AND t.seq = a.no_seq AND t.how = '選択肢' WHERE a.skill = NEW.skill AND NEW.place = t.place AND NEW.key = t.key)
BEGIN SELECT RAISE(ABORT, '理由「必要な物がない」は、入れてよいかを聞く共通の step の「やめる」だけが選べる。聞く → 入れる → 確かめ直して続ける、の形にする'); END;

-- 3. 理由の偽りと、入れ方の文を見つける。1 行が 1 か所
CREATE TABLE need_rule (rule TEXT NOT NULL PRIMARY KEY) STRICT, WITHOUT ROWID;
INSERT INTO need_rule VALUES ('必要な物がないときに、聞かずに止まる(本文)'), ('必要な物がないときに、聞かずに止まる(ファイル)'), ('入れ方の文が、必要な物の表と共通の step の外にある'), ('必要な物を調べて、聞かずに終了コードで止まる'), ('中止の所に、理由の番号がない'), ('必要な物の話が、通してよい形でない'), ('止まる行が、決まった形でない'), ('必要な物を調べる共通の部品を通らずに、調べるか、起動するか、止まる'), ('読んで通した行が、もう当たらない');
-- near は、必要な物の名前の後ろ 40 字か前 20 字に「入れる」「ない」の語がある、その名前。ファイルは文でない行が多いので、近さで見る。本文の中止の文は、文の全体で見る
CREATE VIEW need_near AS WITH RECURSIVE k AS MATERIALIZED (SELECT item, tok, word FROM need_name_tok),
  a(component, line, item, word, norm, at) AS (SELECT n.component, n.line, k.item, k.word, n.norm, instr(n.norm, k.word) FROM need_scan n JOIN k ON instr(n.tok, k.tok) > 0 WHERE (n.weak OR n.lack) AND instr(n.norm, k.word) > 0
    UNION ALL SELECT component, line, item, word, norm, at + length(word) - 1 + instr(substr(norm, at + length(word)), word) FROM a WHERE instr(substr(norm, at + length(word)), word) > 0)
SELECT DISTINCT component, line, item FROM a WHERE EXISTS (SELECT 1 FROM need_word w WHERE w.class IN ('弱い', 'ない') AND instr(substr(a.norm, max(a.at - 20, 1), length(a.word) + 40 + min(a.at - 1, 20)), CASE w.how WHEN '字' THEN w.word ELSE replace(w.word, ' ', '') END) > 0);
-- 同じ文の中だけを見る near。名前の 1 つずつについて、名前の後ろ 40 字と前 20 字のうち、同じ文(。まで)で、同じ引数(引用符とコンマまで)の中に「入れる」「ない」の語があるか。
-- 名前でない物は外す: パスの一部(前か後ろが / . _ - か英数字)、node で動かすスクリプト(node の後ろが .mjs か .js まで続く)、「<名前>の<別の物>」が合わない・ない話(本体、版、コマンドなど、その物の一部は外さない)
CREATE VIEW need_close AS WITH RECURSIVE k AS MATERIALIZED (SELECT DISTINCT item, replace(word, '"', '') AS word FROM need_name_tok),
  a(component, line, item, word, own, at) AS (SELECT n.component, n.line, k.item, k.word, n.own, instr(n.own, k.word) FROM need_scan n JOIN k ON instr(n.own, k.word) > 0 WHERE n.weak OR n.lack
    UNION ALL SELECT component, line, item, word, own, at + length(word) - 1 + instr(substr(own, at + length(word)), word) FROM a WHERE instr(substr(own, at + length(word)), word) > 0),
  b AS (SELECT component, line, item, word, substr(own, max(at - 20, 1), min(at - 1, 20)) AS pre, substr(own, at + length(word), 40) AS post, substr(own, at + length(word), 80) AS far, own FROM a),
  c AS (SELECT component, line, item, word, pre, far, own, substr(pre, CASE WHEN instr(pre, '。') > 0 THEN instr(pre, '。') + 1 WHEN instr(pre, '","') > 0 THEN instr(pre, '","') + 3 ELSE 1 END) AS p, substr(post, 1, min(iif(instr(post, '。') > 0, instr(post, '。'), 40), iif(instr(post, '","') > 0, instr(post, '","'), 40))) AS q FROM b)
SELECT DISTINCT component, line, item FROM c WHERE NOT (word GLOB '*[a-z0-9]' AND far GLOB '[a-z_/-]*') AND NOT (word GLOB '[a-z0-9]*' AND pre GLOB '*[a-z0-9_./-]')
  AND NOT (word = 'node' AND far GLOB '*.[mc]js*' AND substr(far, 1, instr(far, 'js')) NOT GLOB '*[がをはも、。,]*') AND NOT (word = 'node' AND far GLOB '*.js*' AND substr(far, 1, instr(far, '.js')) NOT GLOB '*[がをはも、。,]*')
  AND NOT (q GLOB 'の?*' AND q NOT GLOB 'の本体*' AND q NOT GLOB 'の版*' AND q NOT GLOB 'のコマンド*' AND q NOT GLOB 'の道具*' AND q NOT GLOB 'のパッケージ*' AND q NOT GLOB 'の起動*' AND q NOT GLOB 'の導入*' AND q NOT GLOB 'のインストール*')
  -- 名前が、足りない物でない形: 章の名前の引用、「<名前>を持つ<別の物>」、「<名前>を入れられる…ファイルがない」、聞いて入れる章を行う文、ほかのスキルを流す文(理由 5。スキルの名前は、表 skill の行だけ)
  AND NOT (pre GLOB '*章「##' AND far GLOB '」*') AND NOT q GLOB 'を持つ*' AND NOT q GLOB 'を入れられる*ファイルがない*' AND NOT pre GLOB '*聞いて入れる」で、*'
  AND NOT (pre GLOB '*を流して' AND EXISTS (SELECT 1 FROM skill s WHERE instr(c.own, 'スキル' || s.name || 'を流して' || c.word) > 0))
  AND EXISTS (SELECT 1 FROM need_word w WHERE w.class IN ('弱い', 'ない') AND instr(c.p || c.word || c.q, CASE w.how WHEN '字' THEN w.word ELSE replace(w.word, ' ', '') END) > 0);
-- 正しい形(聞いて入れる)の、決まった文。1 行が 1 つの文の全部で、1 字でも違う文と、ほかの文を足した文は、この表に当たらない(下の need_hit が、今までどおり見る)。行は、あとから足せない
CREATE TABLE need_ask_text (text TEXT NOT NULL PRIMARY KEY CHECK (length(trim(text)) > 0 AND (instr(text, '聞いて入れる') > 0 OR instr(why, '前提ツールの入れ方.md') > 0)), why TEXT NOT NULL CHECK (length(trim(why)) > 0)) STRICT, WITHOUT ROWID;
INSERT INTO need_ask_text(text, why) VALUES
  ('`node --version` を実行する。コマンドがないか、版が 22.13.0(23 系は 23.5.0)より古いときは、`../共通/references/前提ツールの入れ方.md` を、ファイルを読むツールで全文読む。コマンドがないか、版が 22.13.0(23 系は 23.5.0)より古いときは、章「聞いて入れる」を、「入れるツール」を node として行う。コマンドがないか、版が 22.13.0(23 系は 23.5.0)より古いときは、次の行へ進む(このファイルを読めないときは、中止する。理由: <SKILL.md があるフォルダ>/../共通/references/前提ツールの入れ方.md を読めない。ユーザーが次にすること: スキルを入れ直してから、もう一度実行する)。', 'node がないか古いときに、聞いて、入れて、続ける step の文'),
  ('step のコマンドの標準エラーが「点検に使うブラウザが描けない文字」を持つときは、中止せずに、`../共通/references/前提ツールの入れ方.md` を、ファイルを読むツールで全文読み、章「聞いて入れる」を、「入れるツール」を「日本語と絵文字の書体」として行ってから、止まった step の同じコマンドを 1 回だけ実行し直す。', '書体が足りないときに、中止せずに、聞いて、入れて、続ける文'),
  ('npm は、node と一緒に入る。', '前提ツールの入れ方.md の章「聞いて入れる」の、形そのものを決める行'),
  ('質問: <入れるツール> がないか、版が古いです。インストールしますか。`<入れるコマンド>` を実行し、"<入る先のフォルダ>" に入ります。<Windows の winget と、sudo で始まるコマンドのときは「管理者の権限を求めます。」。ほかのときは、何も追加しない>(1 つだけ選ぶ。選択肢にない回答: 同じ質問をもう一度表示する)', '前提ツールの入れ方.md の章「聞いて入れる」の、形そのものを決める行'),
  ('- インストールする(推奨)→ 3。理由: このスキルの続きの step の実行に、このツールが要るため。', '前提ツールの入れ方.md の章「聞いて入れる」の、形そのものを決める行'),
  ('- やめる → 中止。理由: <入れるツール> がないか、版が古い。ユーザーが次にすること: インストールしてよいときに、もう一度実行する。', '前提ツールの入れ方.md の章「聞いて入れる」の、形そのものを決める行'),
  ('3. AI が、「入れるコマンド」を、コマンドを実行するツールで実行する。コマンドをサンドボックスが止めたときは、同じコマンドを、コマンドを実行するツールの許可の確認でユーザーの承認を受けてから、サンドボックスの外で 1 回だけ実行する(承認されなかったときは、実行しない)。', '前提ツールの入れ方.md の章「聞いて入れる」の、形そのものを決める行'),
  ('4. AI が、この章を読ませた step の、ツールの有無か版を見たコマンドを、もう一度実行する。node と git のコマンドがまだないか、版がまだ古いときは、「入る先のフォルダ」を環境変数 PATH の先頭に置いて、もう一度実行する。それで版が合ったときは、このあとのすべてのコマンドを、同じ PATH で実行する。', '前提ツールの入れ方.md の章「聞いて入れる」の、形そのものを決める行'),
  ('5. ツールがあり、版が合う → この章を読ませた step の続き、ほか → 中止。理由: <入れるツール> をインストールできなかった(<3 と 4 のコマンドの出力の最後の行>)。ユーザーが次にすること: 出力が示す原因を除いてから、もう一度実行する。', '前提ツールの入れ方.md の章「聞いて入れる」の、形そのものを決める行');
CREATE TRIGGER need_ask_text_closed_insert BEFORE INSERT ON need_ask_text BEGIN SELECT RAISE(ABORT, '正しい形の決まった文は、閉じている'); END;
CREATE TRIGGER need_ask_text_closed_update BEFORE UPDATE ON need_ask_text BEGIN SELECT RAISE(ABORT, '正しい形の決まった文は、閉じている'); END;
CREATE TRIGGER need_ask_text_closed_delete BEFORE DELETE ON need_ask_text BEGIN SELECT RAISE(ABORT, '正しい形の決まった文は、閉じている'); END;
-- 必要な物の決まりに当たる行。1 行が、決まりと場所の組。
CREATE VIEW need_hit AS
WITH s AS MATERIALIZED (SELECT x.*, replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(x.body),' ',''),char(9),''),char(13),''),char(10),''),char(12288),''),'"',''),'''',''),'`',''),'+',''),',',''),'[',''),']',''),'*',''),'\',''),char(8203),''),char(8204),''),char(8205),''),char(65279),''),char(173),''),char(8288),'') AS o, ' ' || replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(x.body),'node "<',' '),'node \"<',' '),'node "${',' '),'node ${',' '),'node ../',' '),'node <',' '),'node ⟦',' '),'node -p',' '),'node -e',' '),'node scripts/',' '),'node --no-warnings',' '),'process.execpath',' '),char(8203),''),char(8204),''),char(8205),''),char(65279),''),char(173),''),char(8288),''),char(9),' '),char(13),' '),char(10),' '),char(12288),' '),'"',' '),'''',' '),'`',' '),'(',' '),')',' '),',',' '),';',' '),':',' '),'=',' '),'/',' '),'.',' '),'[',' '),']',' '),'{',' '),'}',' '),'<',' '),'>',' '),'|',' '),'-',' '),'_',' '),'@',' '),'&',' '),'*',' '),'$',' '),'\',' '),'が',' '),'を',' '),'の',' '),'は',' '),'に',' '),'と',' '),'で',' '),'も',' '),'や',' '),'、',' '),'。',' '),'「',' '),'」',' '),'う',' '),'る',' '),'い',' '),'た',' '),'（',' '),'）',' '),'・',' ') || ' ' AS t FROM stop_site x WHERE NOT EXISTS (SELECT 1 FROM need_ask a WHERE a.skill = x.skill AND x.place = 'step:' || a.step_key AND x.seq = a.no_seq AND x.how = '選択肢')
    -- 聞く step の「やめる」。同じ質問に、インストールして別の step へ進む選択肢がある
    AND NOT (x.how = '選択肢' AND EXISTS (SELECT 1 FROM step u JOIN step_choice_all y ON y.skill = u.skill AND y.step_key = u.step_key WHERE u.skill = x.skill AND x.place = 'step:' || u.step_key AND u.kind = 'ユーザー確認' AND y.target = 'step' AND y.name GLOB '*インストール*'))
    AND NOT EXISTS (SELECT 1 FROM need_ask_text f WHERE f.text = x.body)),
  k AS MATERIALIZED (SELECT * FROM need_name_tok),
  c AS MATERIALIZED (SELECT n.*, coalesce(p.owner_skill, '(共通)') AS skill, (SELECT group_concat(DISTINCT k.item) FROM k WHERE instr(n.tok, k.tok) > 0) AS item, r.near FROM need_scan n LEFT JOIN (SELECT component, line, group_concat(DISTINCT item) AS near FROM need_close GROUP BY 1, 2) r ON r.component = n.component AND r.line = n.line JOIN component p ON p.name = n.component WHERE (n.own_stop OR n.own_strong OR n.own_check) AND NOT EXISTS (SELECT 1 FROM need_ask_text f WHERE f.text = trim(n.text)))
SELECT '必要な物がないときに、聞かずに止まる(本文)' AS rule, skill, place AS path, seq AS line, body AS text, item FROM (SELECT s.*, (SELECT group_concat(DISTINCT k.item) FROM k WHERE instr(s.t, k.tok) > 0) AS item, EXISTS (SELECT 1 FROM need_word w WHERE w.class = '強い' AND ((w.how = '字' AND instr(s.o, w.word) > 0) OR (w.how = '語' AND instr(s.t, w.word) > 0))) AS strong, EXISTS (SELECT 1 FROM need_word w WHERE w.class = '弱い' AND ((w.how = '字' AND instr(CASE WHEN s.o GLOB '*終了コードが0でな*' THEN replace(iif(s.o GLOB '*通信の許可に*を追加し*', replace(s.o, '追加し', ''), s.o), '入れられな', '') ELSE s.o END, w.word) > 0) OR (w.how = '語' AND instr(s.t, w.word) > 0))) AS weak, EXISTS (SELECT 1 FROM need_word w WHERE w.class = 'ない' AND ((w.how = '字' AND instr(s.o, w.word) > 0) OR (w.how = '語' AND instr(s.t, w.word) > 0))) AS lack FROM s) WHERE strong OR (item IS NOT NULL AND (weak OR lack))
UNION ALL SELECT '必要な物がないときに、聞かずに止まる(ファイル)', skill, component, line, text, coalesce(near, item) FROM c WHERE own_stop AND (near IS NOT NULL OR own_strong)
UNION ALL SELECT '入れ方の文が、必要な物の表と共通の step の外にある', skill, component, line, text, item FROM c WHERE own_strong AND NOT own_stop AND component NOT IN ('shared/共通/references/前提ツールの入れ方.md', 'shared/共通/scripts/shared/確かめる.mjs', 'shared/共通/scripts/shared/まとめ.sql/道具の版.sql')
UNION ALL SELECT '必要な物を調べて、聞かずに終了コードで止まる', skill, component, line, text, item FROM c WHERE own_check AND item IS NOT NULL AND near IS NULL AND NOT own_strong AND NOT EXISTS (SELECT 1 FROM skill s WHERE instr(c.own, 'スキル' || s.name || 'を流して') > 0);
-- 理由の番号がない中止
CREATE VIEW stop_unnumbered AS SELECT x.skill, x.place, x.seq, x.body FROM stop_site x WHERE NOT EXISTS (SELECT 1 FROM stop_use u WHERE u.skill = x.skill AND u.place = x.place AND u.key = x.key)
UNION ALL SELECT x.skill, x.component, x.line, x.text FROM stop_site_file x WHERE NOT EXISTS (SELECT 1 FROM stop_use_file u WHERE u.component = x.component AND u.key = x.key);
-- 前からある所に番号を付ける入口(取り込みの間だけ)。やめる(聞く step)は 7、ほかの選択肢は 3、残りは 1。偽りは、番号にかかわらず need_hit が断る
CREATE TABLE stop_number_old (id INTEGER PRIMARY KEY CHECK (id = 1)) STRICT;
CREATE TRIGGER stop_number_old_run AFTER INSERT ON stop_number_old WHEN EXISTS (SELECT 1 FROM legacy_load) BEGIN
  INSERT INTO stop_use SELECT DISTINCT x.skill, x.place, x.key, CASE WHEN x.how <> '選択肢' THEN 1 WHEN EXISTS (SELECT 1 FROM need_ask a WHERE a.skill = x.skill AND x.place = 'step:' || a.step_key AND a.no_seq = x.seq) THEN 7 ELSE 3 END FROM stop_site x WHERE true ON CONFLICT DO NOTHING;
  INSERT INTO stop_use_file SELECT DISTINCT component, key, 1 FROM stop_site_file; END;
-- 通してよい形。当たる物を探すのでなく、ここにある形だけを通す。form は、小文字にし、空白、引用符、数字を除いた、行の全部(ファイルは次の行まで)。1 字でも足すと、合わなくなる
CREATE TABLE need_form (place TEXT NOT NULL CHECK (place IN ('本文', 'ファイル')), form TEXT NOT NULL CHECK (length(form) > 0), reason TEXT NOT NULL CHECK (length(trim(reason)) > 0), PRIMARY KEY (place, form)) STRICT, WITHOUT ROWID;
CREATE TRIGGER need_form_no_update BEFORE UPDATE ON need_form BEGIN SELECT RAISE(ABORT, '通してよい形は書き換えられない'); END;
-- 本文の、全部の行(共通の step を除く)
CREATE VIEW need_line AS SELECT skill, 'step:' || step_key AS place, seq, text AS body FROM step_line_all l WHERE text IS NOT NULL AND NOT EXISTS (SELECT 1 FROM step_common k WHERE k.skill = l.skill AND k.step_key = l.step_key)
UNION ALL SELECT skill, 'step:' || step_key, line_seq, coalesce(cond_note, '') || ' → ' || coalesce(target_note, '') FROM step_route_all l WHERE NOT EXISTS (SELECT 1 FROM step_common k WHERE k.skill = l.skill AND k.step_key = l.step_key)
UNION ALL SELECT skill, 'step:' || step_key, line_seq, name || ' ' || coalesce(action_note, '') || ' → ' || coalesce(reason, '') || ' ' || coalesce(next_action, '') FROM step_choice_all l WHERE NOT EXISTS (SELECT 1 FROM step_common k WHERE k.skill = l.skill AND k.step_key = l.step_key)
UNION ALL SELECT skill, 'step:' || step_key, 0, text FROM step_question_all l WHERE NOT EXISTS (SELECT 1 FROM step_common k WHERE k.skill = l.skill AND k.step_key = l.step_key)
UNION ALL SELECT skill, '本文の節', 0, text FROM skill_bullet_v WHERE text IS NOT NULL UNION ALL SELECT skill, '本文の節', 0, text FROM skill_text_v WHERE text IS NOT NULL;
CREATE VIEW need_loose AS WITH k AS MATERIALIZED (SELECT DISTINCT tok FROM need_name_tok), x AS MATERIALIZED (SELECT x.*, replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(x.body),' ',''),char(9),''),char(13),''),char(10),''),char(12288),''),'"',''),'''',''),'`',''),'+',''),',',''),'[',''),']',''),'*',''),'\',''),char(8203),''),char(8204),''),char(8205),''),char(65279),''),char(173),''),char(8288),'') AS o, ' ' || replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(x.body),'node "<',' '),'node \"<',' '),'node "${',' '),'node ${',' '),'node ../',' '),'node <',' '),'node ⟦',' '),'node -p',' '),'node -e',' '),'node scripts/',' '),'node --no-warnings',' '),'process.execpath',' '),char(8203),''),char(8204),''),char(8205),''),char(65279),''),char(173),''),char(8288),''),char(9),' '),char(13),' '),char(10),' '),char(12288),' '),'"',' '),'''',' '),'`',' '),'(',' '),')',' '),',',' '),';',' '),':',' '),'=',' '),'/',' '),'.',' '),'[',' '),']',' '),'{',' '),'}',' '),'<',' '),'>',' '),'|',' '),'-',' '),'_',' '),'@',' '),'&',' '),'*',' '),'$',' '),'\',' '),'が',' '),'を',' '),'の',' '),'は',' '),'に',' '),'と',' '),'で',' '),'も',' '),'や',' '),'、',' '),'。',' '),'「',' '),'」',' '),'う',' '),'る',' '),'い',' '),'た',' '),'（',' '),'）',' '),'・',' ') || ' ' AS t FROM need_line x)
SELECT '本文' AS how, skill, place AS path, seq AS line, body AS text, replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(o,'0',''),'1',''),'2',''),'3',''),'4',''),'5',''),'6',''),'7',''),'8',''),'9','') AS form FROM x WHERE EXISTS (SELECT 1 FROM k WHERE instr(x.t, k.tok) > 0) OR EXISTS (SELECT 1 FROM need_word w WHERE w.class IN ('強い', '不足') AND ((w.how = '字' AND instr(x.o, w.word) > 0) OR (w.how = '語' AND instr(x.t, w.word) > 0))) OR body GLOB '*[Ａ-Ｚａ-ｚｦ-ﾟ]*' OR instr(body, char(8203)) > 0
UNION ALL SELECT 'ファイル', coalesce(p.owner_skill, '(共通)'), n.component, n.line, n.text, replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(n.norm,'0',''),'1',''),'2',''),'3',''),'4',''),'5',''),'6',''),'7',''),'8',''),'9','') FROM need_scan n JOIN component p ON p.name = n.component WHERE n.strong OR (n.component, n.line) IN (SELECT component, line FROM need_near) OR EXISTS (SELECT 1 FROM need_word w WHERE w.class = '不足' AND ((w.how = '字' AND instr(n.norm, w.word) > 0) OR (w.how = '語' AND instr(n.tok, w.word) > 0)));
-- 通してよい形の中のスキルの名前を、今の名前にした形。名前を変えたスキル(表 skill_rename)がないときは、0 行。名前のほかの字は、1 字も変えない
CREATE VIEW need_form_renamed AS WITH RECURSIVE n AS MATERIALIZED (SELECT row_number() OVER (ORDER BY old_name) AS i, replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(old_name,'0',''),'1',''),'2',''),'3',''),'4',''),'5',''),'6',''),'7',''),'8',''),'9','') AS a, replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(skill,'0',''),'1',''),'2',''),'3',''),'4',''),'5',''),'6',''),'7',''),'8',''),'9','') AS b FROM skill_rename),
  f(place, was, form, i) AS (SELECT place, form, form, 0 FROM need_form WHERE EXISTS (SELECT 1 FROM n) UNION ALL SELECT f.place, f.was, replace(f.form, n.a, n.b), n.i FROM f JOIN n ON n.i = f.i + 1)
SELECT DISTINCT place, form FROM f WHERE i = (SELECT max(i) FROM n) AND form <> was;
-- 必要な物の話をする行のうち、表 need_form の通してよい形でない行。1 行が 1 か所。名前を変えたスキルは、今の名前にした形(ビュー need_form_renamed)でも通す。
CREATE VIEW need_loose_hit AS SELECT * FROM need_loose l WHERE NOT EXISTS (SELECT 1 FROM need_form f WHERE f.place = l.how AND f.form = l.form) AND (l.how, l.form) NOT IN (SELECT place, form FROM need_form_renamed);
-- 止まる行の形。言葉の一覧でなく、形で決める。止まる行は、行き先の行と選択肢の行か、表 stop_shape の形の文だけで書く。
-- 形は、空白、引用符、強調の記号を除いた行の全部に合わせる(GLOB)。理由の番号ごとに持ち、番号 7(必要な物がない)の形はない(入れてよいかを聞く共通の step の行だけが 7 を持つ)
CREATE TABLE stop_shape (reason_no INTEGER NOT NULL REFERENCES stop_reason(no) CHECK (reason_no <> 7), shape TEXT NOT NULL, PRIMARY KEY (reason_no, shape)) STRICT, WITHOUT ROWID;
INSERT INTO stop_shape VALUES
  (1, '*中止する。理由:?*。ユーザーが次にすること:?*てから、もう一度依頼する。'), (1, '*中止する。理由:?*。ユーザーが次にすること:?*てから、もう一度実行する。'), (1, '*終了コード*中止する。'),
  (3, '*中止する。理由:ユーザーが、?*しなかった。'), (1, '*中止する。理由:?*できない。'), (1, '*終了コード*→step*→中止'), (1, '*終了コード*→step*→中止。');
CREATE TRIGGER stop_shape_closed_insert BEFORE INSERT ON stop_shape BEGIN SELECT RAISE(ABORT, '止まる行の形の一覧は閉じている'); END;
CREATE TRIGGER stop_shape_closed_update BEFORE UPDATE ON stop_shape BEGIN SELECT RAISE(ABORT, '止まる行の形の一覧は閉じている'); END;
CREATE TRIGGER stop_shape_closed_delete BEFORE DELETE ON stop_shape BEGIN SELECT RAISE(ABORT, '止まる行の形の一覧は閉じている'); END;
-- 行き先と選択肢の行は、表 step_route、step_choice が行き先を持つので、ここでは見ない。見るのは、文の行だけ
CREATE VIEW stop_loose AS WITH x AS MATERIALIZED (SELECT l.skill, 'step:' || l.step_key AS place, l.seq, l.text AS body, replace(replace(replace(replace(replace(l.text, ' ', ''), '　', ''), '`', ''), '*', ''), '中止せず', '') AS o FROM step_line_all l WHERE l.kind = '文' AND l.text IS NOT NULL AND NOT EXISTS (SELECT 1 FROM step_common k WHERE k.skill = l.skill AND k.step_key = l.step_key))
SELECT skill, place, seq, body FROM x WHERE (instr(o, '中止') > 0 OR instr(o, '次にすること') > 0 OR instr(o, 'もう一度実行') > 0 OR instr(o, 'もう一度依頼') > 0 OR o || '。' GLOB '*[、てでは]終える。*' OR o || '。' GLOB '*[、てで]終わる。*' OR o GLOB '*終わりにする*' OR o GLOB '*終わりますか*' OR o GLOB '*ここまでとする*' OR o GLOB '*報告し、*完了*に進む*')
  AND NOT EXISTS (SELECT 1 FROM stop_shape s WHERE x.o GLOB s.shape);
-- 必要な物を調べてよい部品。名前の全部で決める。ほかの部品は、この部品を通して調べる
CREATE TABLE need_gate_part (component TEXT NOT NULL PRIMARY KEY) STRICT, WITHOUT ROWID;
INSERT INTO need_gate_part VALUES ('shared/共通/scripts/shared/確かめる.mjs'), ('shared/共通/scripts/shared/前提を確かめる.mjs');
CREATE TRIGGER need_gate_part_closed_insert BEFORE INSERT ON need_gate_part BEGIN SELECT RAISE(ABORT, '必要な物を調べてよい部品の一覧は閉じている'); END;
CREATE TRIGGER need_gate_part_closed_update BEFORE UPDATE ON need_gate_part BEGIN SELECT RAISE(ABORT, '必要な物を調べてよい部品の一覧は閉じている'); END;
CREATE TRIGGER need_gate_part_closed_delete BEFORE DELETE ON need_gate_part BEGIN SELECT RAISE(ABORT, '必要な物を調べてよい部品の一覧は閉じている'); END;
-- Node に付いている部品。入れなくても読めるので、直に読んでよい
CREATE TABLE node_builtin (name TEXT NOT NULL PRIMARY KEY) STRICT, WITHOUT ROWID;
INSERT INTO node_builtin VALUES ('assert'), ('buffer'), ('child_process'), ('crypto'), ('events'), ('fs'), ('fs/promises'), ('http'), ('https'), ('module'), ('net'), ('os'), ('path'), ('perf_hooks'), ('readline'), ('stream'), ('url'), ('util'), ('vm'), ('worker_threads'), ('zlib');
CREATE TRIGGER node_builtin_closed_insert BEFORE INSERT ON node_builtin BEGIN SELECT RAISE(ABORT, 'Node に付いている部品の一覧は閉じている'); END;
CREATE TRIGGER node_builtin_closed_update BEFORE UPDATE ON node_builtin BEGIN SELECT RAISE(ABORT, 'Node に付いている部品の一覧は閉じている'); END;
-- 呼び出しの形。部品の中身を、見るたびに読む(写しの表を持たないので、消す、書き換えるの抜け道がない)
CREATE VIEW need_call AS WITH p AS MATERIALIZED (SELECT c.name, coalesce(c.owner_skill, '(共通)') AS skill, CASE WHEN c.name GLOB '*.[mc]js' OR c.name GLOB '*.[jt]s' OR c.name GLOB '*.[jt]sx' THEN 'js' WHEN c.name GLOB '*.sql' THEN 'sql' WHEN c.name GLOB '*.sh' OR c.name GLOB '*.bash' OR c.name GLOB '*.zsh' OR c.name GLOB '*.ps1' OR c.name GLOB '*.cmd' OR c.name GLOB '*.bat' OR c.name GLOB '*.py' OR c.name GLOB '*.rb' THEN 'sh' WHEN c.name GLOB '*.json' OR c.name GLOB '*.npmrc' THEN 'json' END AS ext, CAST(b.body AS TEXT) AS body
    FROM component c JOIN content_body b ON b.hash = c.hash WHERE c.name NOT GLOB '*.schema.json' AND c.name NOT GLOB '*package-lock.json' AND NOT EXISTS (SELECT 1 FROM need_test_part t WHERE t.component = c.name) AND NOT EXISTS (SELECT 1 FROM need_gate_part g WHERE g.component = c.name)),
  l AS MATERIALIZED (SELECT p.name, p.skill, p.ext, j.key + 1 AS line, j.value AS text, replace(replace(replace(replace(lower(j.value), ' ', ''), char(9), ''), char(13), ''), '"', '''') AS o FROM p, json_each('[' || replace(json_quote(replace(p.body, char(10), char(57344))), char(57344), '","') || ']') j WHERE p.ext IS NOT NULL AND trim(j.value) <> '' AND ltrim(j.value) NOT GLOB '//*' AND ltrim(j.value) NOT GLOB '[*] *' AND ltrim(j.value) NOT GLOB '--*' AND NOT (p.ext = 'sh' AND ltrim(j.value) GLOB '#*'))
SELECT skill, name AS component, line, text FROM l WHERE CASE ext
  -- シェルのスクリプトは、道具を直に起動するので、どの行も通さない
  WHEN 'sh' THEN 1
  WHEN 'js' THEN
    -- 終了コードだけで止まる(同じ行に、そのまま書いた文がない)
    ((o GLOB '*process.exit([1-9]*' OR o GLOB '*process.exitcode=[1-9]*' OR o GLOB '*process.exitcode=*[?]*:[1-9]*' OR o GLOB '*process.exit(*[?]*:[1-9]*)*') AND o NOT GLOB '*console.error([''`]*' AND o NOT GLOB '*stderr.write([''`]*')
    -- 止める文を、そのまま書かずに組み立てる
    OR ((' ' || o GLOB '*[^a-z0-9_.$]stop([^''`0-9)]*' OR ' ' || o GLOB '*[^a-z0-9_.$]stop([0-9],[^''`]*') AND o NOT GLOB '*functionstop(*')
    OR ((o GLOB '*stop(*' OR o GLOB '*console.error(*' OR o GLOB '*thrownew*') AND (replace(o, '\u0000', '') GLOB '*\u[0-9a-f][0-9a-f][0-9a-f][0-9a-f]*' OR o GLOB '*\u{*' OR o GLOB '*\x[0-9a-f][0-9a-f]*' OR instr(o, 'base64') > 0))
    -- パッケージを直に読む、起動する、版を見る
    OR ((o GLOB 'import*from''[^.]*' OR o GLOB 'import''[^.]*') AND o NOT GLOB '*''node:*') OR (o GLOB '*require(''[^.]*' AND o NOT GLOB '*require(''node:*' AND NOT EXISTS (SELECT 1 FROM node_builtin b WHERE instr(l.o, 'require(''' || b.name || ''')') > 0)) OR o GLOB '*require(path.*' OR (o GLOB '*import(''[^.]*' AND o NOT GLOB '*import(''node:*') OR instr(o, '.launch(') > 0 OR instr(o, 'process.versions.node') > 0 OR o GLOB '*process.version[^s]*'
    OR o GLOB '*spawn(''[a-z]*' OR o GLOB '*spawnsync(''[a-z]*' OR o GLOB '*execfile(''[a-z]*' OR o GLOB '*execfilesync(''[a-z]*' OR o GLOB '*execsync([''`]*'
  WHEN 'sql' THEN (instr(o, 'raise(') > 0 AND o GLOB '*raise(*,''[!-~]*'')*') OR o GLOB '*iif(*)as終了*'
  WHEN 'json' THEN o GLOB '*''engines'':*' OR instr(o, 'engine-strict') > 0 OR o GLOB '*''理由'':''{{*}}''*' AND o NOT GLOB '*''理由'':''{{*}}?*''*' END;
-- 必要な物の名前か語があっても、止まらない文の形。1 文だけの行で、止まる語がなく、行の全部がこの形に合うときだけ通す
CREATE TABLE need_go_shape (shape TEXT NOT NULL PRIMARY KEY) STRICT, WITHOUT ROWID;
INSERT INTO need_go_shape VALUES ('環境変数[a-z]*に、*のパスを入れる。'), ('*の節がないときは、節の見出しだけを書く。'), ('依頼に「*」がないときは、「記録なし」と書く。'), ('*がないときは、npminstallを行うかをstep*で聞く。'), ('*がない環境では、*の確かめを飛ばし、飛ばしたことを報告に書く。'), ('*に要素がないときは、「なし」と書く。');
-- 道具を入れるのでなく、値を書き込む先。この語を除いた残りに、必要な物の名前も、入れる、足りないの語もないときだけ通す
CREATE TABLE need_put (phrase TEXT NOT NULL PRIMARY KEY) STRICT, WITHOUT ROWID;
INSERT INTO need_put VALUES ('.txtに入れてから'), ('依頼の文に入れてから'), ('テスト用のdbに入れてから');
CREATE TRIGGER need_go_shape_closed_insert BEFORE INSERT ON need_go_shape BEGIN SELECT RAISE(ABORT, '止まらない文の形の一覧は閉じている'); END;
CREATE TRIGGER need_go_shape_closed_update BEFORE UPDATE ON need_go_shape BEGIN SELECT RAISE(ABORT, '止まらない文の形の一覧は閉じている'); END;
CREATE TRIGGER need_put_closed_insert BEFORE INSERT ON need_put BEGIN SELECT RAISE(ABORT, '値を書き込む先の一覧は閉じている'); END;
CREATE TRIGGER need_put_closed_update BEFORE UPDATE ON need_put BEGIN SELECT RAISE(ABORT, '値を書き込む先の一覧は閉じている'); END;
-- 必要な物の名前か語があっても、止まらないので通す、本文の行。1 行が 1 つの行。
CREATE VIEW need_go AS WITH x AS MATERIALIZED (SELECT l.*, replace(replace(replace(replace(lower(l.body), ' ', ''), '　', ''), '`', ''), '*', '') AS o FROM need_line l WHERE l.body NOT GLOB '*[Ａ-Ｚａ-ｚｦ-ﾟ]*' AND instr(l.body, char(8203)) = 0)
SELECT skill, place, seq, body FROM x WHERE EXISTS (SELECT 1 FROM need_go_shape g WHERE x.o GLOB g.shape) AND instr(o, '。') = length(o) AND NOT EXISTS (SELECT 1 FROM need_word w WHERE w.class = '止まる' AND instr(x.o, w.word) > 0)
UNION SELECT x.skill, x.place, x.seq, x.body FROM x JOIN need_put p ON instr(x.o, p.phrase) > 0 WHERE NOT EXISTS (SELECT 1 FROM need_word w WHERE w.class IN ('強い', '不足') AND w.how = '字' AND instr(replace(x.o, p.phrase, ''), w.word) > 0) AND NOT EXISTS (SELECT 1 FROM need_name_tok k WHERE instr(replace(x.o, p.phrase, ''), k.word) > 0);
-- 読んで「通す」と決めた行だけを通す表。決まり、スキル、場所(部品の名前、step:<番号>、章の名前)、文の全文が、1 字も違わず、同じ場所にある同じ文の数(times)も同じ行だけを通す。
-- 新しい行、変わった行、別の場所へ写した行、同じ場所に増えた行は、読んで足すまで断る。始めの行は 確かめ/読んだ行.tsv(確かめ/読んだ行をまとめる.mjs が作る)
CREATE TABLE need_read (
  rule TEXT NOT NULL REFERENCES need_rule(rule) CHECK (rule NOT IN ('中止の所に、理由の番号がない', '読んで通した行が、もう当たらない')),
  skill TEXT NOT NULL CHECK (length(skill) > 0), place TEXT NOT NULL CHECK (length(place) > 0), body TEXT NOT NULL CHECK (length(body) > 0), times INTEGER NOT NULL CHECK (times > 0),
  kind TEXT NOT NULL CHECK (kind IN ('道具の話でない止まり', '聞いて入れる流れの中の行', '入れたあとも動かないときの止まり', 'ユーザーが「やめる」を選んだときの止まり', '引数か入力の誤り', 'Node に付いている部品だけを使う', '前提ツールを使う行(ないときは、聞く step へ進む)', '説明の行(止まらない)')),
  reason TEXT NOT NULL CHECK (length(trim(reason, ' 　' || char(9, 10, 13))) > 0), reader TEXT NOT NULL CHECK (reader = '進行役' OR reader GLOB '雲-[0-9]*' AND substr(reader, 3) NOT GLOB '*[^0-9]*'),
  PRIMARY KEY (rule, skill, place, body)
) STRICT, WITHOUT ROWID;
CREATE TRIGGER need_read_no_update BEFORE UPDATE ON need_read BEGIN SELECT RAISE(ABORT, '読んで通した行は書き換えられない。読み直して、消してから足す'); END;
CREATE TRIGGER need_read_no_replace BEFORE INSERT ON need_read WHEN EXISTS (SELECT 1 FROM need_read r WHERE r.rule = NEW.rule AND r.skill = NEW.skill AND r.place = NEW.place AND r.body = NEW.body) BEGIN SELECT RAISE(ABORT, '読んで通した行がもうある。上書きできない'); END;
-- 決まりに当たる行の全部(読んで通した行も含む)
CREATE VIEW need_found AS WITH go AS MATERIALIZED (SELECT * FROM need_go) SELECT rule, skill, path AS place, text AS body FROM need_hit h WHERE NOT (h.rule = '必要な物がないときに、聞かずに止まる(本文)' AND EXISTS (SELECT 1 FROM go g WHERE g.skill = h.skill AND g.place = h.path AND g.seq = h.line AND g.body = h.text)) UNION ALL SELECT '必要な物の話が、通してよい形でない', skill, path, text FROM need_loose_hit h WHERE NOT (h.how = '本文' AND EXISTS (SELECT 1 FROM go g WHERE g.skill = h.skill AND g.place = h.path AND g.seq = h.line AND g.body = h.text)) UNION ALL SELECT '中止の所に、理由の番号がない', skill, place, body FROM stop_unnumbered UNION ALL SELECT '止まる行が、決まった形でない', skill, place, body FROM stop_loose UNION ALL SELECT '必要な物を調べる共通の部品を通らずに、調べるか、起動するか、止まる', skill, component, text FROM need_call;
-- 必要な物の決まりの違反。1 行が、同じ場所の同じ文のまとまり。読んで通すと決めた行を除く。
CREATE VIEW need_violation AS WITH f AS MATERIALIZED (SELECT rule, skill, place, body, count(*) AS times FROM need_found GROUP BY rule, skill, place, body)
SELECT rule, skill, place || ': ' || body AS target FROM f WHERE NOT EXISTS (SELECT 1 FROM need_read r WHERE r.rule = f.rule AND r.skill = f.skill AND r.place = f.place AND r.body = f.body AND r.times = f.times)
UNION ALL SELECT '必要な物を調べる共通の部品を通らずに、調べるか、起動するか、止まる', skill, component || ': テストとして登録した部品 ' || needed || ' を使う' FROM need_test_used
UNION ALL SELECT '読んで通した行が、もう当たらない', r.skill, r.rule || ' | ' || r.place || ': ' || r.body FROM need_read r WHERE NOT EXISTS (SELECT 1 FROM f WHERE f.rule = r.rule AND f.skill = r.skill AND f.place = r.place AND f.body = r.body AND f.times = r.times);

-- 4. 動かした証拠。1 行が、その物がない状態で動かした 1 回。試し/ない状態で動かす.mjs が書く。中身の値が今の版と違う行も残り、ビュー evidence_gap に「古い」と出る。行がないことと、古いことは、版の登録を断らない
CREATE TABLE need_run (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE, item TEXT NOT NULL, content_hash TEXT NOT NULL CHECK (length(content_hash) >= 12 AND content_hash NOT GLOB '*[^0-9a-f]*'),
  step_key TEXT NOT NULL, exit_code INTEGER NOT NULL CHECK (exit_code BETWEEN 1 AND 255), output TEXT NOT NULL,
  PRIMARY KEY (skill, item, content_hash), FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE INDEX need_run_fk_skill_step_key ON need_run(skill, step_key);
-- 記録が要る物。スキルが前提ツールの表に書いた物と、スクリプトが使うツール。playwright を使うスキルは、ブラウザの本体も要る(書き忘れて逃げられない)
CREATE VIEW need_run_want AS SELECT skill, tool AS item FROM skill_tool UNION SELECT f.skill, t.tool FROM skill_file f JOIN component_tool t ON t.component = f.component UNION SELECT skill, 'chromium' FROM skill_tool WHERE tool = 'playwright';
-- node がないときは、終了コードの行き先でなく、「`node --version` を実行し、…章「聞いて入れる」を…行う」の行で聞く。その行が表 need_ask_text と 1 字も違わず、共通の入れ方の文書に、質問の行がそのままあり、コマンドがない(127)ときだけ入る
-- 記録は、終了コードの行き先が「聞く step」で、出た物にその物の名前と質問があり、「入れてからもう一度」と言っていないときだけ入る
CREATE TRIGGER need_run_asks BEFORE INSERT ON need_run
WHEN NOT EXISTS (SELECT 1 FROM need_name_tok k WHERE k.item = NEW.item AND instr(lower(NEW.output), k.word) > 0) OR instr(NEW.output, 'インストールしますか') = 0 OR instr(NEW.output, '次にすること') > 0 OR instr(NEW.output, 'もう一度実行') > 0
  OR NOT EXISTS (SELECT 1 FROM step_route_all r JOIN need_ask a ON a.skill = r.skill AND a.step_key = r.target_step_key WHERE r.skill = NEW.skill AND r.step_key = NEW.step_key AND r.cond = '終了コード' AND r.exit_code = NEW.exit_code AND r.target = 'step')
    AND NOT (NEW.exit_code = 127 AND EXISTS (SELECT 1 FROM step_line_all l JOIN need_ask_text f ON f.text = l.text WHERE l.skill = NEW.skill AND l.step_key = NEW.step_key AND substr(l.text, 1, length(NEW.item) + 12) = '`' || NEW.item || ' --version`')
      AND EXISTS (SELECT 1 FROM component c JOIN content_body b ON b.hash = c.hash JOIN need_ask_text f ON f.text GLOB '質問: *' WHERE c.name GLOB '*共通/references/前提ツールの入れ方.md' AND instr(CAST(b.body AS TEXT), f.text) > 0 AND instr(NEW.output, replace(f.text, '<入れるツール>', NEW.item)) > 0))
BEGIN SELECT RAISE(ABORT, 'その物がない状態で動かした結果が、入れてよいかを聞く step に進んでいない'); END;
CREATE TRIGGER need_run_no_update BEFORE UPDATE OF content_hash, exit_code, output ON need_run BEGIN SELECT RAISE(ABORT, '動かした記録は書き換えられない。動かし直す'); END;
-- 版をまとめて入れる関所。登録する版を表 skill_version_want に書いて、表 skill_version_gate に 1 行を入れると、下のトリガーが、断る答えの全部を 1 回だけ計算して表 skill_version_refuse に書き、版の行を入れて、4 つの表(skill_version_want、_gate、_part、_refuse)を空にする。
-- 計算から版の行までが 1 つの SQL 文の中なので、間に、ほかの行は変わらない(答えの表が、今の DB と必ず合う)。版の行を入れることで変わる表(skill_version、dup_seen、dup_stamp)は、答えを出すビューが読まない(確かめ/17-断る決まり.mjs が見る)
-- 版のトリガーは、関所の行がある間だけ答えの表を見る。版の行を直に入れるときは、これまでどおり、1 行ごとにビューを計算する
CREATE TABLE skill_version_want (skill TEXT NOT NULL PRIMARY KEY REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE, version INTEGER NOT NULL, content_hash TEXT NOT NULL, made_at TEXT NOT NULL, reason TEXT NOT NULL) STRICT, WITHOUT ROWID;
-- 関所の行は、下のトリガーが、同じ文の終わりに消す。文の外に残らない
CREATE TABLE skill_version_gate (id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1)) STRICT;
-- 断る答え。1 行が、断る理由のあるスキル。skill は、スキルの名前か、どのスキルの物でもない所の名前((共通) など)なので、表 skill を指さない
CREATE TABLE skill_version_refuse (kind TEXT NOT NULL CHECK (kind IN ('違反', '事実', '必要な物')), skill TEXT NOT NULL, PRIMARY KEY (kind, skill)) STRICT, WITHOUT ROWID;
-- 違反のビューを聞くトリガーを動かすための表。関所のトリガーだけが入れて、同じ文の終わりに消す
CREATE TABLE skill_version_part (id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1)) STRICT;
-- 正がファイルのスキルの版は、関所に渡す前に断る(ほかの断る理由より先に、この理由を出す)
CREATE TRIGGER skill_version_want_master BEFORE INSERT ON skill_version_want WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (SELECT m.master FROM skill_master m WHERE m.skill = NEW.skill) = 'ファイル' BEGIN SELECT RAISE(ABORT, '正がファイルのスキルは、DB で直せない'); END;
CREATE TRIGGER skill_version_refuse_only_gate BEFORE INSERT ON skill_version_refuse WHEN NOT EXISTS (SELECT 1 FROM skill_version_gate) BEGIN SELECT RAISE(ABORT, '断る答えは、手で書けない。版をまとめて入れる関所が計算する'); END;
-- 関所が、登録する版のスキルのほかに見つけた、違反のあるスキル(どのスキルの物でもない所の名前を含む)。直すコマンドが、直しがほかのスキルに作った違反を探すときに読む。行がなければ、違反をもう一度計算しなくてよい。次の関所が、始めに空にする
CREATE TABLE skill_version_left (skill TEXT NOT NULL PRIMARY KEY) STRICT, WITHOUT ROWID;
CREATE TRIGGER skill_version_left_insert BEFORE INSERT ON skill_version_left WHEN NOT EXISTS (SELECT 1 FROM skill_version_gate) BEGIN SELECT RAISE(ABORT, '関所の答えは、手で書けない。版をまとめて入れる関所が計算する'); END;
CREATE TRIGGER skill_version_left_update BEFORE UPDATE ON skill_version_left BEGIN SELECT RAISE(ABORT, '関所の答えは、手で書けない。版をまとめて入れる関所が計算する'); END;
CREATE TRIGGER skill_version_left_delete BEFORE DELETE ON skill_version_left WHEN NOT EXISTS (SELECT 1 FROM skill_version_gate) BEGIN SELECT RAISE(ABORT, '関所の答えは、手で消せない。版をまとめて入れる関所が計算する'); END;
CREATE TRIGGER skill_version_gate_run AFTER INSERT ON skill_version_gate BEGIN
DELETE FROM skill_version_left;
INSERT INTO need_rescan(name, hash) SELECT name, hash FROM component WHERE (owner_skill IS NULL OR owner_skill IN (SELECT skill FROM skill_version_want)) AND NOT EXISTS (SELECT 1 FROM need_scan_done d WHERE d.component = component.name AND d.hash = component.hash);
INSERT INTO skill_version_refuse(kind, skill) SELECT DISTINCT '必要な物', v.skill FROM need_violation v JOIN refuse_rule f ON v.rule GLOB f.rule;
INSERT INTO skill_version_part(id) VALUES(1);
INSERT INTO skill_version_left(skill) SELECT f.skill FROM skill_version_refuse f WHERE f.kind = '違反' AND f.skill NOT IN (SELECT w.skill FROM skill_version_want w);
INSERT INTO skill_version_refuse(kind, skill) SELECT DISTINCT '事実', w.skill FROM skill_version_want w JOIN sf_fact_refuse b ON b.skill = w.skill
  AND b.content_hash = CASE WHEN EXISTS (SELECT 1 FROM scan_run r WHERE r.skill = w.skill AND r.tool = '事実の収集' AND r.content_hash = w.content_hash) THEN w.content_hash ELSE (SELECT l.content_hash FROM scan_last l WHERE l.skill = w.skill AND l.tool = '事実の収集') END WHERE NOT EXISTS (SELECT 1 FROM legacy_load);
INSERT INTO skill_version(skill, version, content_hash, made_at, reason) SELECT skill, version, content_hash, made_at, reason FROM skill_version_want ORDER BY skill;
DELETE FROM skill_version_part; DELETE FROM skill_version_refuse; DELETE FROM skill_version_want; DELETE FROM skill_version_gate; END;
-- 違反のビューの分の答え。1 つのトリガーに文を多く並べると、どの文も数倍遅くなるので、確かめ/枝.mjs の splitGate が、このトリガーを、ビュー violation の枝(UNION ALL の 1 つずつ)ごとのトリガー skill_version_part_run_<番号> に分けて、DB に入れる
CREATE TRIGGER skill_version_part_run AFTER INSERT ON skill_version_part BEGIN INSERT INTO skill_version_refuse(kind, skill) SELECT DISTINCT '違反', coalesce(v.skill, '(全体)') FROM violation_refuse v WHERE NOT EXISTS (SELECT 1 FROM legacy_load); END;
-- 登録の直前に、調べた結果を中身から作り直してから見る。取り込み中の記録で休むのは、まだ版のないスキルの、最初の版だけ
CREATE TRIGGER skill_version_need_hit BEFORE INSERT ON skill_version WHEN NOT EXISTS (SELECT 1 FROM legacy_load) OR EXISTS (SELECT 1 FROM skill_version v WHERE v.skill = NEW.skill)
BEGIN INSERT INTO need_rescan(name, hash) SELECT name, hash FROM component WHERE NOT EXISTS (SELECT 1 FROM skill_version_gate) AND (owner_skill IS NULL OR owner_skill = NEW.skill);
SELECT RAISE(ABORT, '規約に合わない所が残っている: 必要な物の入れ方を伝えて止まる所か、理由の番号がない中止がある') WHERE CASE WHEN EXISTS (SELECT 1 FROM skill_version_gate) THEN EXISTS (SELECT 1 FROM skill_version_refuse f WHERE f.kind = '必要な物' AND f.skill IN (NEW.skill, '(共通)'))
  ELSE EXISTS (SELECT 1 FROM need_violation v JOIN refuse_rule f ON v.rule GLOB f.rule WHERE v.skill IN (NEW.skill, '(共通)')) END; END;

-- 5. 前からある違反の一覧に、この決まりを入れられない(取り込みの間も)
CREATE TRIGGER violation_known_never_need_insert BEFORE INSERT ON violation_known WHEN EXISTS (SELECT 1 FROM need_rule r WHERE r.rule = NEW.rule) BEGIN SELECT RAISE(ABORT, '必要な物の入れ方を伝えて止まる決まりは、前からある違反にできない'); END;
CREATE TRIGGER violation_known_never_need_update BEFORE UPDATE ON violation_known WHEN EXISTS (SELECT 1 FROM need_rule r WHERE r.rule = NEW.rule) BEGIN SELECT RAISE(ABORT, '必要な物の入れ方を伝えて止まる決まりは、前からある違反にできない'); END;
CREATE TRIGGER need_rule_keep_delete BEFORE DELETE ON need_rule BEGIN SELECT RAISE(ABORT, 'この決まりの名前は消せない'); END;
CREATE TRIGGER need_rule_keep_update BEFORE UPDATE ON need_rule BEGIN SELECT RAISE(ABORT, 'この決まりの名前は変えられない'); END;

-- 5. 同じ事を 2 か所に持つ所の、食い違い。ビュー violation につなぐ。
-- 中止の理由は、本文の行と step_stop.reason の 2 か所にある。理由の番号は、stop_cause と stop_use の 2 か所にある。表を 1 つにまとめるまでの決まり。
-- 番号 4〜6 は、stop_cause の 3 種類では「動作が失敗した」にあたる。番号 7 は、入れるかを聞く step の「やめる」なので「ユーザーが中止を選んだ」にあたる。
CREATE VIEW twice_violation AS
SELECT '中止の理由が本文と違う' AS rule, t.skill, t.step_key || ' ' || t.seq AS target FROM step_stop t
 WHERE NOT EXISTS (SELECT 1 FROM step_line_all l WHERE l.skill = t.skill AND l.step_key = t.step_key AND instr(l.text, t.reason) > 0)
UNION ALL SELECT '指す中止のない、理由の種類の行', c.skill, c.step_key || ': ' || group_concat(c.seq, '、') FROM stop_cause c
 WHERE NOT EXISTS (SELECT 1 FROM step_stop t WHERE t.skill = c.skill AND t.step_key = c.step_key AND t.seq = c.seq)
   AND NOT EXISTS (SELECT 1 FROM stop_site x WHERE x.skill = c.skill AND x.place = 'step:' || c.step_key AND x.seq = c.seq) GROUP BY c.skill, c.step_key  -- seq は、step_stop の番号のほかに、本文の行の番号で書いた行がある
 HAVING count(*) > (SELECT count(*) FROM step_route_all r WHERE r.skill = c.skill AND r.step_key = c.step_key AND r.target = '中止') + (SELECT count(*) FROM step_choice_all r WHERE r.skill = c.skill AND r.step_key = c.step_key AND r.target = '中止')
UNION ALL SELECT '指す中止のない、理由の番号', u.skill, u.place || ': ' || u.key FROM stop_use u
 WHERE NOT EXISTS (SELECT 1 FROM stop_site x WHERE x.skill = u.skill AND x.place = u.place AND x.key = u.key)
UNION ALL SELECT '数字だけが違う中止が、1 つの理由の番号を分け合う', x.skill, x.place || ': ' || x.key FROM stop_site x GROUP BY x.skill, x.place, x.key HAVING count(DISTINCT x.body) > 1
UNION ALL SELECT '終了コードだけが違う中止が、1 つの理由の番号を分け合う', r.skill, 'step:' || r.step_key || ': ' || coalesce(r.cond_note, '') || ' → 中止 ' || coalesce(r.target_note, '') FROM step_route_all r
 WHERE r.target = '中止' GROUP BY r.skill, r.step_key, r.cond_note, r.target_note HAVING count(DISTINCT r.cond || coalesce(r.exit_code, '')) > 1
UNION ALL SELECT '理由の番号と、理由の種類が食い違う', u.skill, u.place || ': ' || u.key FROM stop_use u
 WHERE EXISTS (SELECT 1 FROM stop_cause c WHERE c.skill = u.skill AND 'step:' || c.step_key = u.place)
   AND NOT EXISTS (SELECT 1 FROM stop_cause c WHERE c.skill = u.skill AND 'step:' || c.step_key = u.place AND c.cause = CASE WHEN u.reason_no = 2 THEN '決まらない' WHEN u.reason_no IN (3, 7) THEN 'ユーザーが中止を選んだ' ELSE '動作が失敗した' END)
UNION ALL SELECT '番号の参照記号の数が、番号の並びの数と違う', m.skill, m.place FROM (
   SELECT skill, 'step:' || step_key || ' ' || seq AS place, text_id, marks FROM step_line_ref_all WHERE text_id IS NOT NULL
   UNION ALL SELECT skill, section || ' ' || seq, text_id, marks FROM skill_bullet WHERE text_id IS NOT NULL
   UNION ALL SELECT skill, section || ' ' || seq, text_id, marks FROM skill_text WHERE text_id IS NOT NULL) m JOIN text_body b ON b.id = m.text_id
 WHERE coalesce(json_array_length(m.marks), 0) <> (length(b.body) - length(replace(b.body, '⟦⟧', ''))) / 2;
-- 6. 文を直したあと、計算し直していない版を断る。確かめ/操作.mjs の refreshOps が、計算の終わりに行を消す
CREATE TABLE calc_dirty (id INTEGER PRIMARY KEY CHECK (id = 1)) STRICT;
CREATE TRIGGER calc_dirty_step_line_insert AFTER INSERT ON step_line BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_step_line_update AFTER UPDATE ON step_line BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_step_line_delete AFTER DELETE ON step_line BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_step_choice_insert AFTER INSERT ON step_choice BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_step_choice_update AFTER UPDATE ON step_choice BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_step_choice_delete AFTER DELETE ON step_choice BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_step_route_insert AFTER INSERT ON step_route BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_step_route_update AFTER UPDATE ON step_route BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_step_route_delete AFTER DELETE ON step_route BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_step_question_insert AFTER INSERT ON step_question BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_step_question_update AFTER UPDATE ON step_question BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_step_question_delete AFTER DELETE ON step_question BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_skill_text_insert AFTER INSERT ON skill_text BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_skill_text_update AFTER UPDATE ON skill_text BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_skill_text_delete AFTER DELETE ON skill_text BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_skill_bullet_insert AFTER INSERT ON skill_bullet BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_skill_bullet_update AFTER UPDATE ON skill_bullet BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_skill_bullet_delete AFTER DELETE ON skill_bullet BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_common_step_line_insert AFTER INSERT ON common_step_line BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_common_step_line_update AFTER UPDATE ON common_step_line BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_common_step_line_delete AFTER DELETE ON common_step_line BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_sentence_op_insert AFTER INSERT ON sentence_op BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_sentence_op_update AFTER UPDATE ON sentence_op BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_sentence_op_delete AFTER DELETE ON sentence_op BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_sentence_op_form_insert AFTER INSERT ON sentence_op_form BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_sentence_op_form_update AFTER UPDATE ON sentence_op_form BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_sentence_op_form_delete AFTER DELETE ON sentence_op_form BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_sentence_op_use_insert AFTER INSERT ON sentence_op_use BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_sentence_op_use_update AFTER UPDATE ON sentence_op_use BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER calc_dirty_sentence_op_use_delete AFTER DELETE ON sentence_op_use BEGIN INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING; END;
CREATE TRIGGER skill_version_calc_dirty BEFORE INSERT ON skill_version WHEN EXISTS (SELECT 1 FROM calc_dirty) BEGIN SELECT RAISE(ABORT, '文を直したあと、計算し直していない'); END;
