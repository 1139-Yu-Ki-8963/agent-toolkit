-- スキルの管理 DB の設計の案(2026-12-28)。SQLite 3(Node.js の node:sqlite)で動く。
-- 人と AI が直す相手は、この DB だけ。SKILL.md と保存用のテキストは、この DB から自動で書き出す。
-- DB のファイルは git に置かず、git の取り込みのあとと、別の PC で始めるときに、保存用のテキストから作り直す。
-- 表の名前と列の名前は英語、値は日本語とする。表の説明は 設計.md にある。
-- どの表も STRICT(型の違う値を拒否する)で、主キーの列は NOT NULL を明記する(SQLite は、TEXT の主キーに NULL を許すため)。
PRAGMA foreign_keys = ON;

-- ======================================================================
-- A. スキルと、SKILL.md の文章構成
-- ======================================================================

-- この設計の表が、つなぐ先の DB の中で持つ、自分の値。1 行が 1 つの値。表の形の版は、ここに持つ(PRAGMA user_version は、つなぐ先の DB の、ほかの表の持ち主の値なので、書かない)。
-- 表の名前の決まり: これから追加する表は、名前を sf_ で始める(つなぐ先の DB の、ほかの表と重ならないようにする)。検査の表(sf_check、sf_check_problem ほか)は、この決まりで付け直した。
CREATE TABLE sf_meta (
  key TEXT NOT NULL PRIMARY KEY CHECK (key IN ('表の形の版', '拡張')),  -- 拡張: 拡張の表を持つ DB の、拡張の名前
  value TEXT NOT NULL CHECK (length(trim(value)) > 0)
) STRICT, WITHOUT ROWID;

-- 表 skill の列は、スキル 1 本に 1 つの値だけを持つ(名前、形、状態、題名、description、目的)。特定のファイルの中身だけの値は、そのファイルの側の表が持つ。
-- ファイルやスクリプトが増えても、この表の列は増えない。
-- スキル。1 行が 1 本。phase と step の形でないスキルと、廃止したスキルも、検査の履歴が指せるように持つ。
-- 書く人へ: skill.purpose は、「<purpose.who>が、<purpose.can>ようにするために、「<purpose.main_input>」を受け取り、「<purpose.main_output>」を表示する。」の 1 文と同じ文にする。末尾の動詞は、出力の kind がファイルか外部への書き込みなら「書く」、役割の動詞が直すものなら「直して返す」
-- 書く人へ: skill.description は、purpose の文の後ろに「発動する場面は、「<scene.says>」「<scene.says>」と頼まれたとき。発動しない場面は、<not_scene.ask>、<not_scene.ask>。」を続けた文と同じ文にする。任せる相手がある not_scene は「<ask>(<go_to>)」
CREATE TABLE skill (
  name TEXT NOT NULL PRIMARY KEY
    CHECK (length(name) BETWEEN 3 AND 64 AND name GLOB '[a-z]*' AND name NOT GLOB '*[^a-z0-9-]*' AND name NOT GLOB '*--*' AND name NOT GLOB '*-'),
  form TEXT NOT NULL CHECK (form IN ('phase と step', 'チェックポイント', 'そのほか')),   -- SKILL.md の形(雛形の型)
  status TEXT NOT NULL DEFAULT '現役' CHECK (status IN ('現役', '廃止')),
  title TEXT CHECK (length(trim(title)) > 0),                          -- 「# 」の見出し(日本語名)
  description TEXT CHECK (length(trim(description)) >= 20 AND length(description) <= 1024 AND instr(description, '発動する場面は') > 1 AND description NOT GLOB '*<[a-zA-Z/]*>*'
    -- 100 字を超える説明と、扱う物が広い語(データ、ファイル、管理する、処理する)を持つ説明は、発動しない場面も書く
    AND (length(description) <= 100 OR instr(description, '発動しない場面は') > 0 OR (instr(description, 'データ') = 0 AND instr(description, 'ファイル') = 0 AND instr(description, '管理する') = 0 AND instr(description, '処理する') = 0))),     -- 先頭のメタデータの description(Claude Code が読める上限は 1024 字)
  purpose TEXT CHECK (length(trim(purpose)) > 0),                      -- 全体像の「目的」
  UNIQUE (name, form),
  -- 雛形の型のスキルの名前は、2 つ以上の語をハイフンでつなぎ、claude と anthropic を入れない(形が「そのほか」のスキルは、ほかで作られたスキルを含むので、当てない)
  CHECK (form = 'そのほか' OR (name GLOB '*-*' AND instr(name, 'claude') = 0 AND instr(name, 'anthropic') = 0)),
  -- SKILL.md を組み立てる形で現役のスキルは、組み立てるための列をすべて持つ
  CHECK (form = 'そのほか' OR status = '廃止' OR (title IS NOT NULL AND description IS NOT NULL AND purpose IS NOT NULL))
) STRICT, WITHOUT ROWID;

-- 名前を変えたスキルの、前の名前。検査の履歴の古い名前を、今のスキルにつなぐ。
CREATE TABLE skill_rename (
  old_name TEXT NOT NULL PRIMARY KEY,
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE,
  CHECK (old_name <> skill),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (old_name IS NULL OR length(trim(old_name)) > 0)
) STRICT, WITHOUT ROWID;

-- 前の名前は、今あるスキルの名前と重ならない
CREATE TRIGGER skill_rename_free_insert BEFORE INSERT ON skill_rename
WHEN EXISTS (SELECT 1 FROM skill WHERE name = NEW.old_name)
BEGIN SELECT RAISE(ABORT, '今あるスキルの名前は、前の名前として登録できない'); END;
CREATE TRIGGER skill_rename_free_update BEFORE UPDATE OF old_name ON skill_rename
WHEN NEW.old_name IS NOT OLD.old_name AND EXISTS (SELECT 1 FROM skill WHERE name = NEW.old_name)
BEGIN SELECT RAISE(ABORT, '今あるスキルの名前は、前の名前として登録できない'); END;
CREATE TRIGGER skill_name_free_insert BEFORE INSERT ON skill
WHEN EXISTS (SELECT 1 FROM skill_rename WHERE old_name = NEW.name)
BEGIN SELECT RAISE(ABORT, 'ほかのスキルの前の名前は、スキルの名前にできない'); END;
-- 同じ名前のスキルがあるときの INSERT は、置き換え(INSERT OR REPLACE)も含めて止める。置き換えは、古い行を消して、スキルの章と step の行を道連れに消すためである
CREATE TRIGGER skill_no_replace BEFORE INSERT ON skill
WHEN EXISTS (SELECT 1 FROM skill WHERE name = NEW.name)
BEGIN SELECT RAISE(ABORT, '同じ名前のスキルがある(置き換えはできない)'); END;
-- スキルの名前を変えると、前の名前が自動で残る。自分の前の名前に戻すときは、その記録を消してから、今の名前を前の名前として残す
CREATE TRIGGER skill_name_free_update BEFORE UPDATE OF name ON skill
WHEN NEW.name IS NOT OLD.name AND EXISTS (SELECT 1 FROM skill_rename WHERE old_name = NEW.name AND skill <> OLD.name)
BEGIN SELECT RAISE(ABORT, 'ほかのスキルの前の名前は、スキルの名前にできない'); END;
CREATE TRIGGER skill_name_back BEFORE UPDATE OF name ON skill
WHEN NEW.name IS NOT OLD.name
BEGIN DELETE FROM skill_rename WHERE old_name = NEW.name AND skill = OLD.name; END;
CREATE TRIGGER skill_name_keep AFTER UPDATE OF name ON skill
WHEN NEW.name IS NOT OLD.name
BEGIN INSERT INTO skill_rename(old_name, skill) VALUES(OLD.name, NEW.name); END;

-- SKILL.md の先頭のメタデータのうち、name と description のほかの行。
CREATE TABLE skill_meta (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,
  key TEXT NOT NULL CHECK (key NOT IN ('name', 'description') AND key GLOB '[a-z]*' AND key NOT GLOB '*[^a-z-]*'),
  seq INTEGER NOT NULL,
  value TEXT NOT NULL CHECK (value NOT GLOB '*<[a-zA-Z/]*>*'),
  -- ライセンスは、許す一覧の名前だけ。key が license の行だけ、value と同じ値を持つ。値は、トリガー skill_meta_license_* が入れる(書く人は、入れなくてよい)
  license TEXT REFERENCES license_ok(name) CHECK (license IS NULL OR (key = 'license' AND license = value)),
  CHECK (key <> 'globs'), CHECK (key <> 'compatibility' OR length(value) BETWEEN 1 AND 500),
  CHECK (key <> 'version' OR (value GLOB '[0-9]*.[0-9]*.[0-9]*' AND value NOT GLOB '*[^0-9.]*')),
  PRIMARY KEY (skill, key),
  UNIQUE (skill, seq)
) STRICT, WITHOUT ROWID;
CREATE TRIGGER skill_meta_license_insert AFTER INSERT ON skill_meta
WHEN NEW.license IS NOT (CASE NEW.key WHEN 'license' THEN NEW.value END)
BEGIN UPDATE skill_meta SET license = CASE key WHEN 'license' THEN value END WHERE skill = NEW.skill AND key = NEW.key; END;
CREATE TRIGGER skill_meta_license_update AFTER UPDATE OF key, value, license ON skill_meta
WHEN NEW.license IS NOT (CASE NEW.key WHEN 'license' THEN NEW.value END)
BEGIN UPDATE skill_meta SET license = CASE key WHEN 'license' THEN value END WHERE skill = NEW.skill AND key = NEW.key; END;

-- ======================================================================
-- H. SKILL.md の雛形(章、表の列、決まった文、雛形の文書)
-- ======================================================================
-- 雛形の型。1 行が 1 つの型。version は、章、表の列、決まった文を変えるたびに、トリガーが 1 つ上げる。
CREATE TABLE template (
  form TEXT NOT NULL PRIMARY KEY CHECK (form IN ('phase と step', 'チェックポイント')),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),                 -- 雛形の文書の題
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0)
) STRICT, WITHOUT ROWID;
-- 雛形の章。1 行が、SKILL.md の 1 つの章か、章の中の置き場。section_key は、スキルの行が指す、変わらない名前。heading は、SKILL.md に出す見出し。
-- 並び順(seq)の順に、SKILL.md に出す。level は、見出しの # の数(0 は、見出しを持たない置き場)。content は、章の中身の種類(組み立てのスクリプトは、この値で、中身の作り方を選ぶ)。
-- doc が「構成.md」の行は、assets/guide/構成.md の章の後ろの文の置き場(構成.md の見出しと並びは、組み立てのスクリプトが持つ)。
CREATE TABLE template_section (
  form TEXT NOT NULL REFERENCES template(form),
  section_key TEXT NOT NULL CHECK (length(trim(section_key)) > 0),
  doc TEXT NOT NULL DEFAULT 'SKILL.md' CHECK (doc IN ('SKILL.md', '構成.md')),
  seq INTEGER NOT NULL CHECK (seq > 0),
  level INTEGER NOT NULL CHECK (level IN (0, 2, 3)),
  heading TEXT NOT NULL CHECK (length(trim(heading)) > 0 AND instr(heading, char(10)) = 0),
  content TEXT NOT NULL CHECK (content IN ('目的と決まり', '目的と完了', '章の中の箇条書き', '箇条書き', '文', '入力の表', '出力の表', 'ツールの表', 'チェックポイントの表', '既定の文を持つ文', '番号だけの step の並び', 'phase の並び', '構成.md の章')),
  required INTEGER NOT NULL CHECK (required IN (0, 1)),                -- 1: どのスキルも、中身を持つ
  PRIMARY KEY (form, section_key),
  UNIQUE (form, seq),
  CHECK (content NOT IN ('章の中の箇条書き', '構成.md の章') OR level = 0), CHECK (doc = 'SKILL.md' OR content = '構成.md の章')
) STRICT, WITHOUT ROWID;
-- 章の中の表の列。1 行が 1 列。heading は、表の見出し。source は、その列に出す値(組み立てのスクリプトが知っている値の名前)。
CREATE TABLE template_column (
  form TEXT NOT NULL, section_key TEXT NOT NULL, seq INTEGER NOT NULL CHECK (seq > 0),
  heading TEXT NOT NULL CHECK (length(trim(heading)) > 0 AND instr(heading, '|') = 0),
  source TEXT NOT NULL CHECK (source IN ('name', 'kind', 'required', 'how', 'fallback', 'zero_ok', 'tool', 'class', 'version', 'probe_file', 'steps', 'state', 'stages', 'checker', '空')),
  PRIMARY KEY (form, section_key, seq),
  UNIQUE (form, section_key, heading),
  FOREIGN KEY (form, section_key) REFERENCES template_section(form, section_key) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
-- 決まった文。どのスキルの SKILL.md にも、同じ文で出す。{no} は、組み立てのときに、番号に置き換える。
CREATE TABLE template_text (
  form TEXT NOT NULL REFERENCES template(form), text_key TEXT NOT NULL, text TEXT NOT NULL,
  PRIMARY KEY (form, text_key),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (text_key IS NULL OR length(trim(text_key)) > 0), CHECK (text IS NULL OR length(trim(text)) > 0)
) STRICT, WITHOUT ROWID;
-- 雛形の文書の行。1 行が、文書の 1 行。章の見出し、表の見出し、決まった文は、参照記号(⟪章:…⟫ など)で持ち、書き出すときに、上の 3 つの表の値に置き換える。
-- part は、文書の中の場所。1: 雛形の本文より前。2: 章のかたまり(section_key の章の、書き方の説明と例)。3: 章のかたまりより後ろ。
-- 章のかたまりは、表 template_section の並び順で書き出す。
CREATE TABLE template_doc_line (
  form TEXT NOT NULL REFERENCES template(form), part INTEGER NOT NULL CHECK (part IN (1, 2, 3)), section_key TEXT, seq INTEGER NOT NULL CHECK (seq > 0),
  text TEXT NOT NULL,
  PRIMARY KEY (form, part, seq),
  FOREIGN KEY (form, section_key) REFERENCES template_section(form, section_key) ON UPDATE CASCADE ON DELETE CASCADE,
  CHECK ((part = 2) = (section_key IS NOT NULL))
) STRICT, WITHOUT ROWID;
CREATE INDEX template_doc_line_section ON template_doc_line(form, section_key);
CREATE TRIGGER template_section_version_insert AFTER INSERT ON template_section
BEGIN UPDATE template SET version = version + 1 WHERE form = NEW.form; END;
CREATE TRIGGER template_section_version_update AFTER UPDATE ON template_section
BEGIN UPDATE template SET version = version + 1 WHERE form = NEW.form; END;
CREATE TRIGGER template_section_version_delete AFTER DELETE ON template_section
BEGIN UPDATE template SET version = version + 1 WHERE form = OLD.form; END;
CREATE TRIGGER template_column_version_insert AFTER INSERT ON template_column
BEGIN UPDATE template SET version = version + 1 WHERE form = NEW.form; END;
CREATE TRIGGER template_column_version_update AFTER UPDATE ON template_column
BEGIN UPDATE template SET version = version + 1 WHERE form = NEW.form; END;
CREATE TRIGGER template_column_version_delete AFTER DELETE ON template_column
BEGIN UPDATE template SET version = version + 1 WHERE form = OLD.form; END;
CREATE TRIGGER template_text_version_insert AFTER INSERT ON template_text
BEGIN UPDATE template SET version = version + 1 WHERE form = NEW.form; END;
CREATE TRIGGER template_text_version_update AFTER UPDATE ON template_text
BEGIN UPDATE template SET version = version + 1 WHERE form = NEW.form; END;
CREATE TRIGGER template_text_version_delete AFTER DELETE ON template_text
BEGIN UPDATE template SET version = version + 1 WHERE form = OLD.form; END;
INSERT INTO template(form, title) VALUES('phase と step', 'スキルの雛形(phase と step)'), ('チェックポイント', 'スキルの雛形(必須のチェックポイント)');
INSERT INTO template_section(form, section_key, doc, seq, level, heading, content, required) VALUES
  ('phase と step', '全体像', 'SKILL.md', 1, 2, '全体像', '目的と決まり', 1),
  ('phase と step', '全体の決まり', 'SKILL.md', 2, 0, '全体の決まり', '章の中の箇条書き', 0),
  ('phase と step', '開始時の入力', 'SKILL.md', 3, 3, '開始時の入力', '入力の表', 1),
  ('phase と step', '最終出力', 'SKILL.md', 4, 3, '最終出力', '出力の表', 1),
  ('phase と step', 'できないこと', 'SKILL.md', 5, 2, 'できないこと', '箇条書き', 1),
  ('phase と step', '使い方の例', 'SKILL.md', 6, 2, '使い方の例', '文', 1),
  ('phase と step', '前提ツール', 'SKILL.md', 7, 2, '前提ツール', 'ツールの表', 1),
  ('phase と step', 'phase', 'SKILL.md', 8, 2, 'phase', 'phase の並び', 1),
  ('phase と step', '構成: 中間成果物', '構成.md', 9, 0, '中間成果物', '構成.md の章', 0),
  ('phase と step', '構成: 流れ', '構成.md', 10, 0, '流れ', '構成.md の章', 0),
  ('phase と step', '構成: 確認の決め方', '構成.md', 11, 0, '確認の決め方', '構成.md の章', 0),
  ('phase と step', '構成: 見本を作るコマンド', '構成.md', 12, 0, '見本を作るコマンド', '構成.md の章', 0),
  ('phase と step', '構成: 使用するスクリプト', '構成.md', 13, 0, '使用するスクリプト', '構成.md の章', 0),
  ('phase と step', '構成: 使用するリファレンス', '構成.md', 14, 0, '使用するリファレンス', '構成.md の章', 0),
  ('チェックポイント', 'ゴール', 'SKILL.md', 1, 2, 'ゴール', '目的と完了', 1),
  ('チェックポイント', '守ること', 'SKILL.md', 2, 3, '守ること', '箇条書き', 1),
  ('チェックポイント', '開始時の入力', 'SKILL.md', 3, 3, '開始時の入力', '入力の表', 1),
  ('チェックポイント', '最終出力', 'SKILL.md', 4, 3, '最終出力', '出力の表', 1),
  ('チェックポイント', '必須のチェックポイント', 'SKILL.md', 5, 2, '必須のチェックポイント', 'チェックポイントの表', 1),
  ('チェックポイント', 'スクリプトの使い方', 'SKILL.md', 6, 2, 'スクリプトの使い方', '既定の文を持つ文', 0),
  ('チェックポイント', '進め方', 'SKILL.md', 7, 2, '進め方', '番号だけの step の並び', 1),
  ('チェックポイント', 'できないこと', 'SKILL.md', 8, 2, 'できないこと', '箇条書き', 1),
  ('チェックポイント', '使い方の例', 'SKILL.md', 9, 2, '使い方の例', '文', 1),
  ('チェックポイント', '前提ツール', 'SKILL.md', 10, 2, '前提ツール', 'ツールの表', 1),
  ('チェックポイント', '構成: 中間成果物', '構成.md', 11, 0, '中間成果物', '構成.md の章', 0),
  ('チェックポイント', '構成: 流れ', '構成.md', 12, 0, '流れ', '構成.md の章', 0),
  ('チェックポイント', '構成: 確認の決め方', '構成.md', 13, 0, '確認の決め方', '構成.md の章', 0),
  ('チェックポイント', '構成: 見本を作るコマンド', '構成.md', 14, 0, '見本を作るコマンド', '構成.md の章', 0),
  ('チェックポイント', '構成: 使用するスクリプト', '構成.md', 15, 0, '使用するスクリプト', '構成.md の章', 0),
  ('チェックポイント', '構成: 使用するリファレンス', '構成.md', 16, 0, '使用するリファレンス', '構成.md の章', 0);
INSERT INTO template_column(form, section_key, seq, heading, source) VALUES
  ('phase と step', '開始時の入力', 1, '項目', 'name'),
  ('phase と step', '開始時の入力', 2, '入力の種類', 'kind'),
  ('phase と step', '開始時の入力', 3, '必須か任意か', 'required'),
  ('phase と step', '開始時の入力', 4, '受け取り方', 'how'),
  ('phase と step', '開始時の入力', 5, '読み取れないときの動作', 'fallback'),
  ('phase と step', '最終出力', 1, '名前', 'name'),
  ('phase と step', '最終出力', 2, '出力の種類', 'kind'),
  ('phase と step', '最終出力', 3, '見分け方', 'how'),
  ('phase と step', '最終出力', 4, '0 件でもよいか', 'zero_ok'),
  ('phase と step', '前提ツール', 1, 'ツール', 'tool'),
  ('phase と step', '前提ツール', 2, '区分', 'class'),
  ('phase と step', '前提ツール', 3, '版', 'version'),
  ('phase と step', '前提ツール', 4, '有無を見るファイル', 'probe_file'),
  ('phase と step', '前提ツール', 5, 'そのツールのコマンドを実行する step', 'steps'),
  ('チェックポイント', '開始時の入力', 1, '項目', 'name'),
  ('チェックポイント', '開始時の入力', 2, '必須か任意か', 'required'),
  ('チェックポイント', '開始時の入力', 3, '受け取り方', 'how'),
  ('チェックポイント', '開始時の入力', 4, 'ないとき', 'fallback'),
  ('チェックポイント', '最終出力', 1, '名前', 'name'),
  ('チェックポイント', '最終出力', 2, '出力の種類', 'kind'),
  ('チェックポイント', '最終出力', 3, '見分け方', 'how'),
  ('チェックポイント', '最終出力', 4, '0 件でもよいか', 'zero_ok'),
  ('チェックポイント', '必須のチェックポイント', 1, 'チェックポイント', 'state'),
  ('チェックポイント', '必須のチェックポイント', 2, '確かめる段', 'stages'),
  ('チェックポイント', '必須のチェックポイント', 3, 'だれが確かめるか', 'checker'),
  ('チェックポイント', '前提ツール', 1, 'ツール', 'tool'),
  ('チェックポイント', '前提ツール', 2, '区分', 'class'),
  ('チェックポイント', '前提ツール', 3, '版', 'version'),
  ('チェックポイント', '前提ツール', 4, '有無を見るファイル', 'probe_file');
INSERT INTO template_text(form, text_key, text) VALUES
  ('phase と step', '目的の見出し', '目的'),
  ('phase と step', '表の行がないとき', 'なし'),
  ('phase と step', '値がないとき', 'なし'),
  ('phase と step', 'step の語', 'step'),
  ('phase と step', 'phase の合格の条件', '合格の条件: `assets/合格の条件.md` の章「phase {no}」'),
  ('チェックポイント', '目的の見出し', '目的'),
  ('チェックポイント', '表の行がないとき', 'なし'),
  ('チェックポイント', '値がないとき', 'なし'),
  ('チェックポイント', '完了の行', '- 完了: 下の「必須のチェックポイント」が、すべて通っている。'),
  ('チェックポイント', '章の既定の文', '`node "<SKILL.md があるフォルダ>/scripts/run.mjs" <段> "<一時フォルダ>"` を、下の順に実行する。段「始める」だけは、一時フォルダを付けない。ほかの引数と、読み書きするファイルのパスは、出力の「[次にすること]」が示すので、スクリプトの中身は読まなくてよい。' || char(10) || '' || char(10) || '- 「[ユーザーに見せる]」の文は、そのままチャットに表示する。' || char(10) || '- 終了コード 0 は「[次にすること]」へ進む。1 は「[次にすること]」のとおりに直して、同じ段をもう一度実行する。2 は中止なので、出た文を表示して終える。' || char(10) || '- 途中でやめるときは、段「やめる」に `--reason "<理由>"` を付けて実行する。');
UPDATE template SET version = 1;

-- 箇条書きの 1 行。「全体の決まり」(phase と step の型)、「守ること」(チェックポイントの型)、章「できないこと」が持つ。depth は、字下げの深さ(0 が 1 段目)。
CREATE TABLE skill_bullet (
  skill TEXT NOT NULL,
  form TEXT NOT NULL DEFAULT 'phase と step' CHECK (form IN ('phase と step', 'チェックポイント')),
  section TEXT NOT NULL,                                               -- 雛形の章(中身の種類が、箇条書きの章)
  seq INTEGER NOT NULL,
  depth INTEGER NOT NULL DEFAULT 0 CHECK (depth BETWEEN 0 AND 2),
  text TEXT CHECK (length(trim(text)) > 0 AND instr(text, char(10)) = 0),  -- 入力の欄。登録のすぐあとに text_body へ移して NULL にする。読むのは skill_bullet_v
  text_id INTEGER REFERENCES text_body(id), marks TEXT CHECK (marks IS NULL OR (json_valid(marks) AND json_type(marks) = 'array')),               -- marks: 番号の参照記号の番号の並び(JSON)
  PRIMARY KEY (skill, section, seq), CHECK (seq > 0), CHECK (text IS NOT NULL OR text_id IS NOT NULL),
  FOREIGN KEY (skill, form) REFERENCES skill(name, form) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (form, section) REFERENCES template_section(form, section_key) ON UPDATE CASCADE  -- 雛形にない章の行は、入らない
) STRICT, WITHOUT ROWID;

-- 「開始時の入力」の表の 1 行。
CREATE TABLE skill_input (
  skill TEXT NOT NULL,
  form TEXT NOT NULL DEFAULT 'phase と step' CHECK (form IN ('phase と step', 'チェックポイント')),
  seq INTEGER NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  kind TEXT CHECK (kind IN ('ユーザーのチャット入力', '既存のファイル', 'コマンドの結果')),  -- 入力の種類。チェックポイントの型は、この列を持たないので NULL
  required INTEGER NOT NULL CHECK (required IN (0, 1)),               -- 1: 必須、0: 任意。SKILL.md には、「必須」「任意」と書き出す
  required_note TEXT,                                                  -- 「必須」「任意」の後ろの括弧の中。例: 調べ直すときは必須
  how TEXT NOT NULL,                                                   -- 受け取り方
  fallback TEXT NOT NULL,                                              -- 読み取れないときの動作(チェックポイントの型では、列「ないとき」)
  PRIMARY KEY (skill, seq),
  UNIQUE (skill, name),
  FOREIGN KEY (skill, form) REFERENCES skill(name, form) ON UPDATE CASCADE ON DELETE CASCADE,
  CHECK ((form = 'phase と step') = (kind IS NOT NULL)),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (required_note IS NULL OR length(trim(required_note)) > 0), CHECK (how IS NULL OR length(trim(how)) > 0), CHECK (fallback IS NULL OR length(trim(fallback)) > 0)
) STRICT, WITHOUT ROWID;

-- 「最終出力」の表の 1 行。
CREATE TABLE skill_output (
  skill TEXT NOT NULL,
  form TEXT NOT NULL DEFAULT 'phase と step' CHECK (form IN ('phase と step', 'チェックポイント')),
  seq INTEGER NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  kind TEXT NOT NULL CHECK (kind IN ('ファイル', 'フォルダ', 'チャットへの表示', '外部への書き込み')),
  kind_detail TEXT,                                                    -- 種類の後ろの括弧の中。例: 成果物の表示
  how TEXT NOT NULL,                                                   -- 見分け方
  zero_ok INTEGER NOT NULL CHECK (zero_ok IN (0, 1)),                 -- 1: はい、0: いいえ。SKILL.md には、「はい」「いいえ」と書き出す
  zero_ok_note TEXT,                                                   -- 「はい」の後ろの括弧の中。例: 動作が「比べる」のときは作らない
  PRIMARY KEY (skill, seq),
  UNIQUE (skill, name),
  FOREIGN KEY (skill, form) REFERENCES skill(name, form) ON UPDATE CASCADE ON DELETE CASCADE,
  CHECK (form <> 'phase と step' OR kind <> 'チャットへの表示' OR kind_detail IS NOT NULL),  -- phase と step の型では、チャットへの表示は、表示の種類を持つ
  CHECK (kind IN ('チャットへの表示', '外部への書き込み') OR kind_detail IS NULL),
  CHECK (zero_ok = 1 OR zero_ok_note IS NULL),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (kind_detail IS NULL OR length(trim(kind_detail)) > 0), CHECK (how IS NULL OR length(trim(how)) > 0), CHECK (zero_ok_note IS NULL OR length(trim(zero_ok_note)) > 0)
) STRICT, WITHOUT ROWID;

-- 章の中の、表と箇条書きのほかの文。1 行が、文の 1 行か、1 つのコードブロックか、空行。
-- 章「使い方の例」の全部と、ほかの章の、表や箇条書きの後ろに書いた補足の文が入る。
CREATE TABLE skill_text (
  skill TEXT NOT NULL,
  form TEXT NOT NULL DEFAULT 'phase と step' CHECK (form IN ('phase と step', 'チェックポイント')),
  section TEXT NOT NULL,                                               -- 雛形の章。「構成: 」で始まる値は、assets/guide/構成.md の章
  seq INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('文', 'コード', '空行')),
  lang TEXT,                                                           -- コードブロックの言語。例: text
  text TEXT,                                                           -- 入力の欄。読むのは skill_text_v
  text_id INTEGER REFERENCES text_body(id), marks TEXT CHECK (marks IS NULL OR (json_valid(marks) AND json_type(marks) = 'array')),
  PRIMARY KEY (skill, section, seq),
  FOREIGN KEY (skill, form) REFERENCES skill(name, form) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (form, section) REFERENCES template_section(form, section_key) ON UPDATE CASCADE,  -- 雛形にない章の行は、入らない
  CHECK ((kind = '空行') = (text IS NULL AND text_id IS NULL)),
  CHECK (lang IS NULL OR kind = 'コード'),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (lang IS NULL OR length(trim(lang)) > 0), CHECK (text IS NULL OR length(trim(text)) > 0)
) STRICT, WITHOUT ROWID;

-- ツール。1 行が 1 つ。版は、スキルごとに違えるので skill_tool が持つ。
CREATE TABLE tool (
  name TEXT NOT NULL PRIMARY KEY CHECK (length(trim(name)) > 0),
  class TEXT NOT NULL CHECK (class IN ('前提', 'スキルごとのツール')),      -- 区分。ツールごとに 1 つ(スキルごとには決めない)
  version TEXT,                                                        -- 版。スキルごとのツールは、固定の版を 1 つ持つ。前提は NULL(SKILL.md には「なし」と出す)
  bundled_version TEXT,                                                -- ダウンロードの zip に同梱される版。同梱されないツールは NULL
  varies INTEGER NOT NULL DEFAULT 1 CHECK (varies IN (0, 1)),            -- 環境によって、あるかないかが変わるか。0 のツール(いつもあるツール)は、前提ツールの表に書けない
  min_version TEXT,                                                    -- 前提のツールの、下限の版(<整数>.<整数>.<整数>)。下限のないツールは NULL。SKILL.md には「22.13.0 以上」の形で出す。ツールごとに 1 つ(スキルごとには書かない)
  check_command TEXT,                                                  -- 前提のツールの、有無を確かめるコマンド(例: node --version)。ツールごとに 1 つ
  UNIQUE (name, class), UNIQUE (name, varies),
  CHECK ((class = '前提') = (name IN ('node', 'npm', 'git', 'ffmpeg', 'ffprobe'))), -- 前提は、npm のパッケージでなく、OS のパッケージマネージャで入れる、この 5 つだけ(章 124)
  CHECK (class <> '前提' OR (version IS NULL AND bundled_version IS NULL)),
  CHECK (min_version IS NULL OR (class = '前提' AND min_version GLOB '[0-9]*.[0-9]*.[0-9]*' AND min_version NOT GLOB '*[^0-9.]*' AND length(min_version) - length(replace(min_version, '.', '')) = 2)),
  CHECK (check_command IS NULL OR (class = '前提' AND length(trim(check_command)) > 0 AND instr(check_command, char(10)) = 0 AND instr(check_command, '|') = 0)),
  -- スキルごとのツールは、npm のパッケージの名前の形と、<整数>.<整数>.<整数> の版を持つ(^8.20.0 や latest は入らない)
  CHECK (class <> 'スキルごとのツール' OR (name GLOB '[a-z@]*' AND name NOT GLOB '*[^a-z0-9@/._-]*' AND version IS NOT NULL
    AND version GLOB '[0-9]*.[0-9]*.[0-9]*' AND version NOT GLOB '*[^0-9.]*' AND length(version) - length(replace(version, '.', '')) = 2)),
  CHECK (bundled_version IS NULL OR bundled_version IS version),  -- 同梱される版があるときは、版と同じ値だけ
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (bundled_version IS NULL OR length(trim(bundled_version)) > 0)
) STRICT, WITHOUT ROWID;
-- ツールの、有無を見るファイル。スキルごとの行(表 skill_tool)は、ここにあるファイルだけを書ける。1 つのツールが 2 通りを持てる(playwright の cli.js と index.js)。
CREATE TABLE tool_probe (
  tool TEXT NOT NULL REFERENCES tool(name) ON UPDATE CASCADE ON DELETE CASCADE,
  probe TEXT NOT NULL CHECK (length(trim(probe)) > 0 AND probe NOT GLOB '/*' AND probe NOT GLOB '[A-Za-z]:*' AND instr(probe, '..') = 0 AND instr(probe, char(92)) = 0 AND instr(probe, '`') = 0),
  PRIMARY KEY (tool, probe)
) STRICT, WITHOUT ROWID;
-- ツールが要るツール。例: ajv は、node と npm が要る。スキルごとのツールが node と npm を要ることは、表 skill_tool の外部キーが決めるので、ここには、そのほかの組を書く。
CREATE TABLE tool_need (
  tool TEXT NOT NULL REFERENCES tool(name) ON UPDATE CASCADE ON DELETE CASCADE,
  needed TEXT NOT NULL REFERENCES tool(name) ON UPDATE CASCADE,
  PRIMARY KEY (tool, needed),
  CHECK (tool <> needed)
) STRICT, WITHOUT ROWID;
-- 前提のツールの、OS ごとの入れ方(パッケージマネージャと、パッケージの名前)。前提のツールは、3 つの OS の行を持つ(ビュー violation が確かめる)。
CREATE TABLE tool_host (
  tool TEXT NOT NULL, class TEXT NOT NULL DEFAULT '前提' CHECK (class = '前提'),
  os TEXT NOT NULL CHECK (os IN ('macOS', 'Linux', 'Windows')),
  manager TEXT NOT NULL CHECK (manager IN ('Homebrew', 'apt', 'snap', 'winget')),
  package TEXT NOT NULL CHECK (length(trim(package)) > 0 AND package NOT GLOB '*[ ;&|]*'),
  source TEXT NOT NULL CHECK (source GLOB 'https://?*.?*/?*' AND source NOT GLOB '* *'),  -- 入れ方の出典(パッケージマネージャか、ツールの公式のページの URL)
  PRIMARY KEY (tool, os),
  FOREIGN KEY (tool, class) REFERENCES tool(name, class) ON UPDATE CASCADE ON DELETE CASCADE,
  CHECK ((os = 'macOS') = (manager = 'Homebrew')), CHECK ((os = 'Windows') = (manager = 'winget'))
) STRICT, WITHOUT ROWID;

-- 「前提ツール」の表の 1 行。
CREATE TABLE skill_tool (
  skill TEXT NOT NULL,
  form TEXT NOT NULL DEFAULT 'phase と step' CHECK (form IN ('phase と step', 'チェックポイント')),
  tool TEXT NOT NULL,
  seq INTEGER NOT NULL,
  class TEXT NOT NULL CHECK (class IN ('前提', 'スキルごとのツール')),      -- 表 tool の区分の写し。外部キー(tool、class)が、表 tool と同じ値だけを通す
  probe_file TEXT,                                                     -- 有無を見るファイル。前提は NULL。同じツールで 2 通りあり(playwright の cli.js と index.js)、バッククォートの有無も SKILL.md のとおりに持つ
  steps_text TEXT,                                                     -- 列「実行する step」が step の番号の並びでないときだけ、その文
  -- スキルごとのツールを使うスキルは、node と npm の行を必ず持つ(下の 2 つの外部キーが、行のない追加と、行を消す直しを止める)
  -- 次の 3 つの列の値は、ほかの列から決まる。CHECK が、決まった値のほかを止め、トリガー skill_tool_fixed_* が、値を入れる(書く人は、入れなくてよい)。
  -- 計算する列(GENERATED)にしないのは、表の作りを調べるコマンド tbls が、計算する列を使う外部キーを読めないため
  node_needed TEXT CHECK (node_needed IS NULL OR (class = 'スキルごとのツール' AND node_needed = 'node')),
  npm_needed TEXT CHECK (npm_needed IS NULL OR (class = 'スキルごとのツール' AND npm_needed = 'npm')),
  probe_plain TEXT CHECK (probe_plain IS NULL OR probe_plain IS replace(probe_file, '`', '')),  -- バッククォートを除いた、有無を見るファイル。表 tool_probe の行を指す
  env_varies INTEGER NOT NULL DEFAULT 1 CHECK (env_varies = 1),          -- 前提ツールの表に書けるのは、環境で変わるツールだけ(外部キーが、表 tool の varies が 0 のツールを止める)
  PRIMARY KEY (skill, tool),
  UNIQUE (skill, seq),
  FOREIGN KEY (skill, form) REFERENCES skill(name, form) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (tool, class) REFERENCES tool(name, class) ON UPDATE CASCADE,
  FOREIGN KEY (tool, env_varies) REFERENCES tool(name, varies) ON UPDATE CASCADE,
  FOREIGN KEY (skill, node_needed) REFERENCES skill_tool(skill, tool) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (skill, npm_needed) REFERENCES skill_tool(skill, tool) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (tool, probe_plain) REFERENCES tool_probe(tool, probe) ON UPDATE CASCADE,
  CHECK ((class = 'スキルごとのツール') = (probe_file IS NOT NULL)),
  -- 有無を見るファイルは、パッケージのフォルダの中の相対パス(絶対パスと .. を止める)
  CHECK (probe_file IS NULL OR (length(trim(replace(probe_file, '`', ''))) > 0 AND replace(probe_file, '`', '') NOT GLOB '/*' AND replace(probe_file, '`', '') NOT GLOB '[A-Za-z]:*' AND instr(probe_file, '..') = 0 AND instr(probe_file, char(92)) = 0)),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (probe_file IS NULL OR length(trim(probe_file)) > 0), CHECK (steps_text IS NULL OR length(trim(steps_text)) > 0)
) STRICT, WITHOUT ROWID;
CREATE TRIGGER skill_tool_fixed_insert AFTER INSERT ON skill_tool
WHEN NEW.node_needed IS NOT (CASE NEW.class WHEN 'スキルごとのツール' THEN 'node' END) OR NEW.npm_needed IS NOT (CASE NEW.class WHEN 'スキルごとのツール' THEN 'npm' END) OR NEW.probe_plain IS NOT replace(NEW.probe_file, '`', '')
BEGIN UPDATE skill_tool SET node_needed = CASE class WHEN 'スキルごとのツール' THEN 'node' END, npm_needed = CASE class WHEN 'スキルごとのツール' THEN 'npm' END, probe_plain = replace(probe_file, '`', '') WHERE skill = NEW.skill AND tool = NEW.tool; END;
CREATE TRIGGER skill_tool_fixed_update AFTER UPDATE OF class, probe_file, node_needed, npm_needed, probe_plain ON skill_tool
WHEN NEW.node_needed IS NOT (CASE NEW.class WHEN 'スキルごとのツール' THEN 'node' END) OR NEW.npm_needed IS NOT (CASE NEW.class WHEN 'スキルごとのツール' THEN 'npm' END) OR NEW.probe_plain IS NOT replace(NEW.probe_file, '`', '')
BEGIN UPDATE skill_tool SET node_needed = CASE class WHEN 'スキルごとのツール' THEN 'node' END, npm_needed = CASE class WHEN 'スキルごとのツール' THEN 'npm' END, probe_plain = replace(probe_file, '`', '') WHERE skill = NEW.skill AND tool = NEW.tool; END;

-- phase。番号は持たず、seq の順から計算する。
CREATE TABLE phase (
  skill TEXT NOT NULL,
  form TEXT NOT NULL DEFAULT 'phase と step' CHECK (form IN ('phase と step', 'チェックポイント')),
  phase_key TEXT NOT NULL CHECK (phase_key GLOB '[a-z]*' AND phase_key NOT GLOB '*[^a-z0-9-]*'),
  seq INTEGER NOT NULL CHECK (seq > 0),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0 AND instr(name, char(10)) = 0),
  PRIMARY KEY (skill, phase_key),
  UNIQUE (skill, seq),
  UNIQUE (skill, name),
  FOREIGN KEY (skill, form) REFERENCES skill(name, form) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

-- step。番号は持たず、phase の順と seq の順から計算する(ビュー step_number)。
-- place は、その step を書くファイル。'流れ.md' は assets/手順の進め方/流れ.md(next.mjs が行う step)。
CREATE TABLE step (
  skill TEXT NOT NULL,
  step_key TEXT NOT NULL CHECK (step_key GLOB '[a-z]*' AND step_key NOT GLOB '*[^a-z0-9-]*'),
  phase_key TEXT NOT NULL,
  seq INTEGER NOT NULL CHECK (seq > 0),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0 AND instr(name, char(10)) = 0 AND name NOT GLOB '*[[]*'),
  kind TEXT NOT NULL CHECK (kind IN ('固定', 'AI', '繰り返し', 'やり直し', 'ユーザー確認', '委任')),
  place TEXT NOT NULL DEFAULT 'SKILL.md' CHECK (place IN ('SKILL.md', '流れ.md')),
  PRIMARY KEY (skill, step_key),
  UNIQUE (skill, phase_key, seq),
  UNIQUE (skill, step_key, kind),
  FOREIGN KEY (skill, phase_key) REFERENCES phase(skill, phase_key) ON UPDATE CASCADE ON DELETE CASCADE,
  -- next.mjs が行う step は、スクリプトを実行して終了コードで進むだけなので、[固定] に限る
  CHECK (place = 'SKILL.md' OR kind = '固定')
) STRICT, WITHOUT ROWID;

-- 段。チェックポイントの型のスキルの、scripts/run.mjs が 1 つずつ実行するまとまり。
CREATE TABLE stage (
  skill TEXT NOT NULL,
  form TEXT NOT NULL DEFAULT 'チェックポイント' CHECK (form = 'チェックポイント'),
  stage_key TEXT NOT NULL CHECK (length(stage_key) > 0 AND instr(stage_key, '⟧') = 0 AND instr(stage_key, '/') = 0 AND instr(stage_key, ' ') = 0),  -- 名札。取り込みでは、段の名前と同じにする
  seq INTEGER NOT NULL CHECK (seq > 0),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0 AND instr(name, char(10)) = 0 AND instr(name, '」') = 0 AND instr(name, '、') = 0),
  PRIMARY KEY (skill, stage_key),
  UNIQUE (skill, seq),
  UNIQUE (skill, name),
  FOREIGN KEY (skill, form) REFERENCES skill(name, form) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

-- 必須のチェックポイントの表の 1 行。state は、通ったときの状態の文。
CREATE TABLE checkpoint (
  skill TEXT NOT NULL,
  form TEXT NOT NULL DEFAULT 'チェックポイント' CHECK (form = 'チェックポイント'),
  checkpoint_key TEXT NOT NULL CHECK (checkpoint_key GLOB '[a-z]*' AND checkpoint_key NOT GLOB '*[^a-z0-9-]*'),
  seq INTEGER NOT NULL CHECK (seq > 0),
  state TEXT NOT NULL CHECK (length(trim(state)) > 0 AND instr(state, char(10)) = 0),
  checker TEXT NOT NULL CHECK (checker IN ('スクリプト', 'AI')),      -- だれが確かめるか
  checker_note TEXT CHECK (length(trim(checker_note)) > 0),            -- その後ろの括弧の中。例: 会話の答え
  PRIMARY KEY (skill, checkpoint_key),
  UNIQUE (skill, seq),
  UNIQUE (skill, state),
  FOREIGN KEY (skill, form) REFERENCES skill(name, form) ON UPDATE CASCADE ON DELETE CASCADE,
  CHECK (checker <> 'AI' OR checker_note IS NOT NULL)                  -- AI が確かめるときは、確かめるものを書く
) STRICT, WITHOUT ROWID;

-- チェックポイントを確かめる段。1 つのチェックポイントが、2 つ以上の段を持てる。
CREATE TABLE checkpoint_stage (
  skill TEXT NOT NULL,
  checkpoint_key TEXT NOT NULL,
  stage_key TEXT NOT NULL,
  seq INTEGER NOT NULL CHECK (seq > 0),
  PRIMARY KEY (skill, checkpoint_key, stage_key),
  UNIQUE (skill, checkpoint_key, seq),
  FOREIGN KEY (skill, checkpoint_key) REFERENCES checkpoint(skill, checkpoint_key) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, stage_key) REFERENCES stage(skill, stage_key) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;

-- 「前提ツール」の表の列「そのツールのコマンドを実行する step」の 1 つ。
CREATE TABLE skill_tool_step (
  skill TEXT NOT NULL,
  tool TEXT NOT NULL,
  step_key TEXT NOT NULL,
  PRIMARY KEY (skill, tool, step_key),
  FOREIGN KEY (skill, tool) REFERENCES skill_tool(skill, tool) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

-- ツールが要るツール(表 tool_need)を、スキルごとに展開した行。トリガーが自動で作る。外部キー(skill、needed)が、要るツールの行のない追加と、要るツールの行を消す直しを止める。
CREATE TABLE skill_tool_need (
  skill TEXT NOT NULL, tool TEXT NOT NULL, needed TEXT NOT NULL,
  PRIMARY KEY (skill, tool, needed),
  FOREIGN KEY (skill, tool) REFERENCES skill_tool(skill, tool) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (tool, needed) REFERENCES tool_need(tool, needed) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, needed) REFERENCES skill_tool(skill, tool) ON UPDATE CASCADE DEFERRABLE INITIALLY DEFERRED
) STRICT, WITHOUT ROWID;
CREATE TRIGGER skill_tool_need_by_skill AFTER INSERT ON skill_tool
BEGIN INSERT INTO skill_tool_need(skill, tool, needed) SELECT NEW.skill, NEW.tool, n.needed FROM tool_need n WHERE n.tool = NEW.tool; END;
CREATE TRIGGER skill_tool_need_by_tool AFTER INSERT ON tool_need
BEGIN INSERT INTO skill_tool_need(skill, tool, needed) SELECT t.skill, NEW.tool, NEW.needed FROM skill_tool t WHERE t.tool = NEW.tool; END;
-- 展開した行だけを消す操作は止める(元の 2 つの行のどちらかが消えたときの、道連れの削除は通す)
CREATE TRIGGER skill_tool_need_keep BEFORE DELETE ON skill_tool_need
WHEN EXISTS (SELECT 1 FROM skill_tool t WHERE t.skill = OLD.skill AND t.tool = OLD.tool) AND EXISTS (SELECT 1 FROM tool_need n WHERE n.tool = OLD.tool AND n.needed = OLD.needed)
BEGIN SELECT RAISE(ABORT, '要るツールの行は、自動で作る行なので、消せない'); END;

-- 雛形の定型の文。1 行が 1 つの文。AI は、定型の文を自分で書かずに、この表の文の山かっこ(<…>)を、値で置き換えて使う(登録のコマンドが置き換える)。文は、1 つの文に動作が 1 つ(47 番)と、「結果」などの語の決まり(48 番)に合う形で持つ。
-- template_lines は、雛形(skill-template.md)の、元の行の番号。
CREATE TABLE stock_line (
  name TEXT NOT NULL PRIMARY KEY CHECK (length(trim(name)) > 0),
  template_lines TEXT NOT NULL,
  text TEXT NOT NULL CHECK (length(trim(text)) > 0 AND instr(text, char(10)) = 0),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (template_lines IS NULL OR length(trim(template_lines)) > 0)
) STRICT, WITHOUT ROWID;
INSERT INTO stock_line(name, template_lines, text) VALUES
  ('一覧を作る', '455', '「前提ツール」の章の表のツールごとに、コマンドを実行するツールで `<ツールの名前> --version` を実行する。終了コードが 0 でないツールの名前を「不足しているツールの名前の一覧」に入れる。'),
  ('ツールの確かめ', '452、474', '`node "<SKILL.md があるフォルダ>/scripts/check-tools.mjs" "<SKILL.md があるフォルダ>"` を実行する。標準出力の行を「ツールのフォルダのパス」にする。'),
  ('ツールを入れる', '476', '標準出力に並んだインストールのコマンドを、上から順に、コマンドを実行するツールですべて実行する。'),
  ('確かめ直し', '476、478', '`<確かめ直しのコマンド>` を実行する。'),
  ('OS ごと', '482', '「不足しているツールの名前の一覧」のツールごとに、セッションの開始時に示される Platform の値に合うコマンドを、コマンドを実行するツールで実行する。'),
  ('コマンドと値', '496、537、544、547', '`<コマンド>` を実行する。標準出力の JSON を「<値の名前>」にする。'),
  ('質問の文', '522', '質問の文と候補は、「<候補の元>」から AI による推論で作る。'),
  ('候補を集める', '524', '「<項目>」の候補は、「<候補の元>」から<ツールの呼び方>で集める。推奨の条件に当たる候補を推奨とする。'),
  ('聞き取り', '528、530', '回答から、尋ねた項目ごとの値を、step <番号> と同じ読み取り方で取り出す。すべての項目を「<確定した入力の名前>」(<項目>)にする。'),
  ('表示', '560', '`<コマンド>` を実行する。標準出力を、そのままチャットに表示する。'),
  ('基準を読む', '572', 'リファレンス `references/<主題>.md` を、ファイルを読むツールで全文読む。下の問いで値を決める。'),
  ('AI の結果の確かめ', '574、576、580', '決めた値を `<一時フォルダのパス>/<名前>.json` に書く。`<確かめのコマンド>` を実行する。標準出力を「<値の名前>」にする。'),
  ('やり直しのコマンド', '478', '終了コード 3 のときは、標準出力に並んだコマンドを、上から順に実行する。そのあと、`<確かめ直しのコマンド>` を実行する。'),
  ('つながりの確かめ', '578', '続けて `<つながりの確かめのコマンド>` を実行する。'),
  ('繰り返し', '590、592', '「<一覧の名前>」の 1 件ごとに、step <番号> から <番号> を行う。'),
  ('回答を待つ', '627', '<質問の文を持つ欄>を、そのまま表示する。そのあと、回答を待つ。'),
  ('消す', '643', 'コマンドを実行するツールで `node -e "…" "<一時フォルダのパス>"` を実行する。この 1 回で、一時フォルダの中の中間成果物も消える。');
-- step の本文の 1 行。kind が '行き先' '質問' '選択肢' の行は、中身を下の 3 つの表が列で持ち、text は NULL。
-- text の中の ⟦番号⟧ は、表 ref の行を指す(step の番号とファイルのパスは、文に直接書かない)。
-- 書く人へ: text の 1 文に、動作は 1 つだけ(47 番)。「〜し、〜する」「〜して、〜する」は、2 文に分ける。条件の「〜ときは、」の前と、かぎかっこと ` の中は、数えない
-- 書く人へ: 「データ」「情報」「内容」「結果」の前は、「<登録した名前>」の、を付ける(48 番)。登録した名前は、表 step_value、skill_input、skill_output、skill_artifact の name
-- 書く人へ: 山かっこの中が日本語で始まる <…> は、登録した名前(表 step_value、skill_input、skill_output、skill_artifact の name)だけを書く。1 つでも、登録していない <…> があると、版を登録できない(違反を探すビューの 69 番)。値の行のない <…> は書かない(例: 「<インストールできなかったツールの名前の一覧>」は「node」のように名前を書き、「(<標準エラーの行の一覧>)」は書かない)
-- 書く人へ: 中止する行は、「中止する。理由: …。ユーザーが次にすること: …。」を 1 行に書き、その step に表 step_stop の行を持たせる(この行は 47 番と 48 番の対象外)
-- 書く人へ: 雛形の定型の文は、自分で書かない。表 stock_line の文を使う。直し「新しいスキルを始める」の step_line の行に、{"定型": "<名前>", "値": {"<山かっこの中の語>": "<入れる文字>"}} と書くと、登録のコマンドが、表の文の山かっこを置き換えて入れる。名前の一覧は、--案内 が出す
CREATE TABLE step_line (
  skill TEXT NOT NULL,
  step_key TEXT NOT NULL,
  seq INTEGER NOT NULL CHECK (seq > 0),
  kind TEXT NOT NULL CHECK (kind IN ('文', 'コード', '空行', '行き先', '質問', '選択肢')),
  lang TEXT,
  text TEXT,                                                           -- 入力の欄。読むのは step_line_all
  text_id INTEGER REFERENCES text_body(id), marks TEXT CHECK (marks IS NULL OR (json_valid(marks) AND json_type(marks) = 'array')),
  PRIMARY KEY (skill, step_key, seq),
  UNIQUE (skill, step_key, seq, kind),
  FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE,
  CHECK ((kind IN ('文', 'コード')) = (text IS NOT NULL OR text_id IS NOT NULL)),
  CHECK (kind <> '文' OR text IS NULL OR (length(text) > 0 AND instr(text, char(10)) = 0)),
  CHECK (lang IS NULL OR kind = 'コード'),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (lang IS NULL OR length(trim(lang)) > 0)
) STRICT, WITHOUT ROWID;
-- 文の本体。同じ文は 1 行だけ(番号の参照記号の中は空にした形 ⟦⟧ で持ち、番号は、指す側の marks が持つ)。may_share=1 は、2 か所以上に書いてよい文
CREATE TABLE text_body (
  id INTEGER PRIMARY KEY,
  body TEXT NOT NULL UNIQUE CHECK (length(body) > 0),
  may_share INTEGER NOT NULL DEFAULT 0 CHECK (may_share IN (0, 1)),
  CHECK (may_share = 0 OR (length(body) >= 30 AND body NOT GLOB '*⟦[^⟧]*'))
) STRICT;
-- スキルが自分で持つ step の本文の行を、文を戻して返す。共通の step の行も合わせて読むときは、step_line_all
CREATE VIEW step_line_own AS SELECT l.skill, l.step_key, l.seq, l.kind, l.lang,
  coalesce(l.text, CASE WHEN l.marks IS NULL THEN b.body ELSE (
    WITH RECURSIVE f(i, s) AS (SELECT 0, b.body UNION ALL SELECT f.i + 1, substr(f.s, 1, instr(f.s, '⟦⟧')) || (l.marks ->> f.i) || substr(f.s, instr(f.s, '⟦⟧') + 1) FROM f WHERE f.i < json_array_length(l.marks))
    SELECT f.s FROM f ORDER BY f.i DESC LIMIT 1) END) AS text
FROM step_line l LEFT JOIN text_body b ON b.id = l.text_id;
-- step_line の入力の欄に文がある行の、番号の参照記号を抜いた形と、番号の並び。トリガーが text_body へ移すときに読む
CREATE VIEW sf_intern_step_line AS
WITH RECURSIVE w(skill, step_key, seq, done, rest, m) AS (
  SELECT skill, step_key, seq, '', text, '[]' FROM step_line WHERE text IS NOT NULL
  UNION ALL
  SELECT skill, step_key, seq,
    done || substr(rest, 1, instr(rest, '⟦')) || CASE WHEN instr(substr(rest, instr(rest, '⟦')), '⟧') > 2 AND substr(rest, instr(rest, '⟦') + 1, instr(substr(rest, instr(rest, '⟦')), '⟧') - 2) NOT GLOB '*[^0-9]*' THEN '⟧' ELSE '' END,
    CASE WHEN instr(substr(rest, instr(rest, '⟦')), '⟧') > 2 AND substr(rest, instr(rest, '⟦') + 1, instr(substr(rest, instr(rest, '⟦')), '⟧') - 2) NOT GLOB '*[^0-9]*' THEN substr(rest, instr(rest, '⟦') + instr(substr(rest, instr(rest, '⟦')), '⟧')) ELSE substr(rest, instr(rest, '⟦') + 1) END,
    CASE WHEN instr(substr(rest, instr(rest, '⟦')), '⟧') > 2 AND substr(rest, instr(rest, '⟦') + 1, instr(substr(rest, instr(rest, '⟦')), '⟧') - 2) NOT GLOB '*[^0-9]*' THEN json_insert(m, '$[#]', CAST(substr(rest, instr(rest, '⟦') + 1, instr(substr(rest, instr(rest, '⟦')), '⟧') - 2) AS INTEGER)) ELSE m END
  FROM w WHERE instr(rest, '⟦') > 0)
SELECT skill, step_key, seq, done || rest AS body, CASE WHEN m = '[]' THEN NULL ELSE m END AS marks FROM w WHERE instr(rest, '⟦') = 0;
CREATE TRIGGER step_line_intern_insert AFTER INSERT ON step_line WHEN NEW.text IS NOT NULL BEGIN
  SELECT RAISE(ABORT, '文に、空の番号の参照記号 ⟦⟧ は書けない') WHERE instr(NEW.text, '⟦⟧') > 0;
  INSERT INTO text_body(body) SELECT i.body FROM sf_intern_step_line i WHERE i.skill = NEW.skill AND i.step_key = NEW.step_key AND i.seq = NEW.seq AND NOT EXISTS (SELECT 1 FROM text_body b WHERE b.body = i.body);
  UPDATE step_line SET (text_id, marks) = (SELECT b.id, i.marks FROM sf_intern_step_line i JOIN text_body b ON b.body = i.body WHERE i.skill = NEW.skill AND i.step_key = NEW.step_key AND i.seq = NEW.seq), text = NULL WHERE skill = NEW.skill AND step_key = NEW.step_key AND seq = NEW.seq;
END;
CREATE TRIGGER step_line_intern_update AFTER UPDATE OF text ON step_line WHEN NEW.text IS NOT NULL BEGIN
  SELECT RAISE(ABORT, '文に、空の番号の参照記号 ⟦⟧ は書けない') WHERE instr(NEW.text, '⟦⟧') > 0;
  INSERT INTO text_body(body) SELECT i.body FROM sf_intern_step_line i WHERE i.skill = NEW.skill AND i.step_key = NEW.step_key AND i.seq = NEW.seq AND NOT EXISTS (SELECT 1 FROM text_body b WHERE b.body = i.body);
  UPDATE step_line SET (text_id, marks) = (SELECT b.id, i.marks FROM sf_intern_step_line i JOIN text_body b ON b.body = i.body WHERE i.skill = NEW.skill AND i.step_key = NEW.step_key AND i.seq = NEW.seq), text = NULL WHERE skill = NEW.skill AND step_key = NEW.step_key AND seq = NEW.seq;
END;
-- 表の欄 text は、ふだん NULL。読んで書き足す形(text = text || '…')が、黙って何も変えないことを防ぐ
CREATE TRIGGER step_line_text_null AFTER UPDATE OF text ON step_line WHEN NEW.text IS NULL AND OLD.text IS NULL AND OLD.text_id IS NOT NULL BEGIN
  SELECT RAISE(ABORT, '文を NULL にできない(表の欄 text は入力の欄。今の文は step_line_all から読む)') WHERE NEW.kind IN ('文', 'コード');
  UPDATE step_line SET text_id = NULL, marks = NULL WHERE skill = NEW.skill AND step_key = NEW.step_key AND seq = NEW.seq;
END;
CREATE TRIGGER step_line_orphan_update AFTER UPDATE OF text_id ON step_line WHEN OLD.text_id IS NOT NEW.text_id BEGIN
  DELETE FROM text_body WHERE id = OLD.text_id AND may_share = 0 AND NOT EXISTS (SELECT 1 FROM sf_text_used u WHERE u.text_id = OLD.text_id);
END;
CREATE TRIGGER step_line_orphan_delete AFTER DELETE ON step_line WHEN OLD.text_id IS NOT NULL BEGIN
  DELETE FROM text_body WHERE id = OLD.text_id AND may_share = 0 AND NOT EXISTS (SELECT 1 FROM sf_text_used u WHERE u.text_id = OLD.text_id);
END;
CREATE INDEX step_line_text_id ON step_line(text_id);
-- 章の箇条書きの 1 行を、文を戻して返す。列は、文を表に持っていたときの skill_bullet と同じ。読む側は、このビューを読む
CREATE VIEW skill_bullet_v AS SELECT l.skill, l.form, l.section, l.seq, l.depth,
  coalesce(l.text, CASE WHEN l.marks IS NULL THEN b.body ELSE (
    WITH RECURSIVE f(i, s) AS (SELECT 0, b.body UNION ALL SELECT f.i + 1, substr(f.s, 1, instr(f.s, '⟦⟧')) || (l.marks ->> f.i) || substr(f.s, instr(f.s, '⟦⟧') + 1) FROM f WHERE f.i < json_array_length(l.marks))
    SELECT f.s FROM f ORDER BY f.i DESC LIMIT 1) END) AS text
FROM skill_bullet l LEFT JOIN text_body b ON b.id = l.text_id;
-- skill_bullet の入力の欄に文がある行の、番号の参照記号を抜いた形と、番号の並び。トリガーが text_body へ移すときに読む
CREATE VIEW sf_intern_skill_bullet AS
WITH RECURSIVE w(skill, section, seq, done, rest, m) AS (
  SELECT skill, section, seq, '', text, '[]' FROM skill_bullet WHERE text IS NOT NULL
  UNION ALL
  SELECT skill, section, seq,
    done || substr(rest, 1, instr(rest, '⟦')) || CASE WHEN instr(substr(rest, instr(rest, '⟦')), '⟧') > 2 AND substr(rest, instr(rest, '⟦') + 1, instr(substr(rest, instr(rest, '⟦')), '⟧') - 2) NOT GLOB '*[^0-9]*' THEN '⟧' ELSE '' END,
    CASE WHEN instr(substr(rest, instr(rest, '⟦')), '⟧') > 2 AND substr(rest, instr(rest, '⟦') + 1, instr(substr(rest, instr(rest, '⟦')), '⟧') - 2) NOT GLOB '*[^0-9]*' THEN substr(rest, instr(rest, '⟦') + instr(substr(rest, instr(rest, '⟦')), '⟧')) ELSE substr(rest, instr(rest, '⟦') + 1) END,
    CASE WHEN instr(substr(rest, instr(rest, '⟦')), '⟧') > 2 AND substr(rest, instr(rest, '⟦') + 1, instr(substr(rest, instr(rest, '⟦')), '⟧') - 2) NOT GLOB '*[^0-9]*' THEN json_insert(m, '$[#]', CAST(substr(rest, instr(rest, '⟦') + 1, instr(substr(rest, instr(rest, '⟦')), '⟧') - 2) AS INTEGER)) ELSE m END
  FROM w WHERE instr(rest, '⟦') > 0)
SELECT skill, section, seq, done || rest AS body, CASE WHEN m = '[]' THEN NULL ELSE m END AS marks FROM w WHERE instr(rest, '⟦') = 0;
CREATE TRIGGER skill_bullet_intern_insert AFTER INSERT ON skill_bullet WHEN NEW.text IS NOT NULL BEGIN
  SELECT RAISE(ABORT, '文に、空の番号の参照記号 ⟦⟧ は書けない') WHERE instr(NEW.text, '⟦⟧') > 0;
  INSERT INTO text_body(body) SELECT i.body FROM sf_intern_skill_bullet i WHERE i.skill = NEW.skill AND i.section = NEW.section AND i.seq = NEW.seq AND NOT EXISTS (SELECT 1 FROM text_body b WHERE b.body = i.body);
  UPDATE skill_bullet SET (text_id, marks) = (SELECT b.id, i.marks FROM sf_intern_skill_bullet i JOIN text_body b ON b.body = i.body WHERE i.skill = NEW.skill AND i.section = NEW.section AND i.seq = NEW.seq), text = NULL WHERE skill = NEW.skill AND section = NEW.section AND seq = NEW.seq;
END;
CREATE TRIGGER skill_bullet_intern_update AFTER UPDATE OF text ON skill_bullet WHEN NEW.text IS NOT NULL BEGIN
  SELECT RAISE(ABORT, '文に、空の番号の参照記号 ⟦⟧ は書けない') WHERE instr(NEW.text, '⟦⟧') > 0;
  INSERT INTO text_body(body) SELECT i.body FROM sf_intern_skill_bullet i WHERE i.skill = NEW.skill AND i.section = NEW.section AND i.seq = NEW.seq AND NOT EXISTS (SELECT 1 FROM text_body b WHERE b.body = i.body);
  UPDATE skill_bullet SET (text_id, marks) = (SELECT b.id, i.marks FROM sf_intern_skill_bullet i JOIN text_body b ON b.body = i.body WHERE i.skill = NEW.skill AND i.section = NEW.section AND i.seq = NEW.seq), text = NULL WHERE skill = NEW.skill AND section = NEW.section AND seq = NEW.seq;
END;
-- 表の欄 text は、ふだん NULL。読んで書き足す形(text = text || '…')が、黙って何も変えないことを防ぐ
CREATE TRIGGER skill_bullet_text_null AFTER UPDATE OF text ON skill_bullet WHEN NEW.text IS NULL AND OLD.text IS NULL AND OLD.text_id IS NOT NULL BEGIN
  SELECT RAISE(ABORT, '文を NULL にできない(表の欄 text は入力の欄。今の文は skill_bullet_v から読む)') WHERE 1;
  UPDATE skill_bullet SET text_id = NULL, marks = NULL WHERE skill = NEW.skill AND section = NEW.section AND seq = NEW.seq;
END;
CREATE TRIGGER skill_bullet_orphan_update AFTER UPDATE OF text_id ON skill_bullet WHEN OLD.text_id IS NOT NEW.text_id BEGIN
  DELETE FROM text_body WHERE id = OLD.text_id AND may_share = 0 AND NOT EXISTS (SELECT 1 FROM sf_text_used u WHERE u.text_id = OLD.text_id);
END;
CREATE TRIGGER skill_bullet_orphan_delete AFTER DELETE ON skill_bullet WHEN OLD.text_id IS NOT NULL BEGIN
  DELETE FROM text_body WHERE id = OLD.text_id AND may_share = 0 AND NOT EXISTS (SELECT 1 FROM sf_text_used u WHERE u.text_id = OLD.text_id);
END;
CREATE INDEX skill_bullet_text_id ON skill_bullet(text_id);
-- 章の文の 1 行を、文を戻して返す。列は、文を表に持っていたときの skill_text と同じ。読む側は、このビューを読む
CREATE VIEW skill_text_v AS SELECT l.skill, l.form, l.section, l.seq, l.kind, l.lang,
  coalesce(l.text, CASE WHEN l.marks IS NULL THEN b.body ELSE (
    WITH RECURSIVE f(i, s) AS (SELECT 0, b.body UNION ALL SELECT f.i + 1, substr(f.s, 1, instr(f.s, '⟦⟧')) || (l.marks ->> f.i) || substr(f.s, instr(f.s, '⟦⟧') + 1) FROM f WHERE f.i < json_array_length(l.marks))
    SELECT f.s FROM f ORDER BY f.i DESC LIMIT 1) END) AS text
FROM skill_text l LEFT JOIN text_body b ON b.id = l.text_id;
-- skill_text の入力の欄に文がある行の、番号の参照記号を抜いた形と、番号の並び。トリガーが text_body へ移すときに読む
CREATE VIEW sf_intern_skill_text AS
WITH RECURSIVE w(skill, section, seq, done, rest, m) AS (
  SELECT skill, section, seq, '', text, '[]' FROM skill_text WHERE text IS NOT NULL
  UNION ALL
  SELECT skill, section, seq,
    done || substr(rest, 1, instr(rest, '⟦')) || CASE WHEN instr(substr(rest, instr(rest, '⟦')), '⟧') > 2 AND substr(rest, instr(rest, '⟦') + 1, instr(substr(rest, instr(rest, '⟦')), '⟧') - 2) NOT GLOB '*[^0-9]*' THEN '⟧' ELSE '' END,
    CASE WHEN instr(substr(rest, instr(rest, '⟦')), '⟧') > 2 AND substr(rest, instr(rest, '⟦') + 1, instr(substr(rest, instr(rest, '⟦')), '⟧') - 2) NOT GLOB '*[^0-9]*' THEN substr(rest, instr(rest, '⟦') + instr(substr(rest, instr(rest, '⟦')), '⟧')) ELSE substr(rest, instr(rest, '⟦') + 1) END,
    CASE WHEN instr(substr(rest, instr(rest, '⟦')), '⟧') > 2 AND substr(rest, instr(rest, '⟦') + 1, instr(substr(rest, instr(rest, '⟦')), '⟧') - 2) NOT GLOB '*[^0-9]*' THEN json_insert(m, '$[#]', CAST(substr(rest, instr(rest, '⟦') + 1, instr(substr(rest, instr(rest, '⟦')), '⟧') - 2) AS INTEGER)) ELSE m END
  FROM w WHERE instr(rest, '⟦') > 0)
SELECT skill, section, seq, done || rest AS body, CASE WHEN m = '[]' THEN NULL ELSE m END AS marks FROM w WHERE instr(rest, '⟦') = 0;
CREATE TRIGGER skill_text_intern_insert AFTER INSERT ON skill_text WHEN NEW.text IS NOT NULL BEGIN
  SELECT RAISE(ABORT, '文に、空の番号の参照記号 ⟦⟧ は書けない') WHERE instr(NEW.text, '⟦⟧') > 0;
  INSERT INTO text_body(body) SELECT i.body FROM sf_intern_skill_text i WHERE i.skill = NEW.skill AND i.section = NEW.section AND i.seq = NEW.seq AND NOT EXISTS (SELECT 1 FROM text_body b WHERE b.body = i.body);
  UPDATE skill_text SET (text_id, marks) = (SELECT b.id, i.marks FROM sf_intern_skill_text i JOIN text_body b ON b.body = i.body WHERE i.skill = NEW.skill AND i.section = NEW.section AND i.seq = NEW.seq), text = NULL WHERE skill = NEW.skill AND section = NEW.section AND seq = NEW.seq;
END;
CREATE TRIGGER skill_text_intern_update AFTER UPDATE OF text ON skill_text WHEN NEW.text IS NOT NULL BEGIN
  SELECT RAISE(ABORT, '文に、空の番号の参照記号 ⟦⟧ は書けない') WHERE instr(NEW.text, '⟦⟧') > 0;
  INSERT INTO text_body(body) SELECT i.body FROM sf_intern_skill_text i WHERE i.skill = NEW.skill AND i.section = NEW.section AND i.seq = NEW.seq AND NOT EXISTS (SELECT 1 FROM text_body b WHERE b.body = i.body);
  UPDATE skill_text SET (text_id, marks) = (SELECT b.id, i.marks FROM sf_intern_skill_text i JOIN text_body b ON b.body = i.body WHERE i.skill = NEW.skill AND i.section = NEW.section AND i.seq = NEW.seq), text = NULL WHERE skill = NEW.skill AND section = NEW.section AND seq = NEW.seq;
END;
-- 表の欄 text は、ふだん NULL。読んで書き足す形(text = text || '…')が、黙って何も変えないことを防ぐ
CREATE TRIGGER skill_text_text_null AFTER UPDATE OF text ON skill_text WHEN NEW.text IS NULL AND OLD.text IS NULL AND OLD.text_id IS NOT NULL BEGIN
  SELECT RAISE(ABORT, '文を NULL にできない(表の欄 text は入力の欄。今の文は skill_text_v から読む)') WHERE NEW.kind <> '空行';
  UPDATE skill_text SET text_id = NULL, marks = NULL WHERE skill = NEW.skill AND section = NEW.section AND seq = NEW.seq;
END;
CREATE TRIGGER skill_text_orphan_update AFTER UPDATE OF text_id ON skill_text WHEN OLD.text_id IS NOT NEW.text_id BEGIN
  DELETE FROM text_body WHERE id = OLD.text_id AND may_share = 0 AND NOT EXISTS (SELECT 1 FROM sf_text_used u WHERE u.text_id = OLD.text_id);
END;
CREATE TRIGGER skill_text_orphan_delete AFTER DELETE ON skill_text WHEN OLD.text_id IS NOT NULL BEGIN
  DELETE FROM text_body WHERE id = OLD.text_id AND may_share = 0 AND NOT EXISTS (SELECT 1 FROM sf_text_used u WHERE u.text_id = OLD.text_id);
END;
CREATE INDEX skill_text_text_id ON skill_text(text_id);

CREATE TRIGGER step_line_kind_newline AFTER UPDATE OF kind ON step_line WHEN NEW.kind = '文' BEGIN
  SELECT RAISE(ABORT, '文の行に、改行は書けない') WHERE EXISTS (SELECT 1 FROM text_body b WHERE b.id = NEW.text_id AND instr(b.body, char(10)) > 0);
END;
-- 共通の文(text_body の行)を直すと、指す行の全部が変わる。指す行に当たる決まりは、ここでも見る
CREATE TRIGGER text_body_update BEFORE UPDATE OF body ON text_body BEGIN
  SELECT RAISE(ABORT, '書かないと決めた語がある') WHERE NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.body GLOB pattern);
  SELECT RAISE(ABORT, '1 行の文に、改行は書けない') WHERE instr(NEW.body, char(10)) > 0 AND (EXISTS (SELECT 1 FROM skill_bullet WHERE text_id = OLD.id) OR EXISTS (SELECT 1 FROM step_line_ref_all WHERE text_id = OLD.id AND kind = '文'));
  SELECT RAISE(ABORT, '番号の参照記号の数は変えられない') WHERE length(NEW.body) - length(replace(NEW.body, '⟦⟧', '')) <> length(OLD.body) - length(replace(OLD.body, '⟦⟧', ''));
  SELECT RAISE(ABORT, '文を空にできない') WHERE length(trim(NEW.body)) = 0;
END;
-- 行き先の行の 1 項目。例: 「終了コード 0 → step 3-2」「ほか → 中止(…)」。
CREATE TABLE step_route (
  skill TEXT NOT NULL,
  step_key TEXT NOT NULL,
  line_seq INTEGER NOT NULL,
  line_kind TEXT NOT NULL DEFAULT '行き先' CHECK (line_kind = '行き先'),
  item_seq INTEGER NOT NULL CHECK (item_seq > 0),
  cond TEXT NOT NULL CHECK (cond IN ('終了コード', 'ほか')),
  exit_code INTEGER CHECK (exit_code BETWEEN 0 AND 255),
  cond_note TEXT,                                                      -- 条件の後ろの括弧の中。例: 写真の確かめをしない
  target TEXT NOT NULL CHECK (target IN ('step', '中止', '次の行')),
  target_step_key TEXT,
  target_note TEXT,                                                    -- 行き先の後ろの括弧の中
  PRIMARY KEY (skill, step_key, line_seq, item_seq),
  UNIQUE (skill, step_key, line_seq, exit_code),
  FOREIGN KEY (skill, step_key, line_seq, line_kind) REFERENCES step_line(skill, step_key, seq, kind) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, target_step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE,
  CHECK ((cond = '終了コード') = (exit_code IS NOT NULL)),
  CHECK ((target = 'step') = (target_step_key IS NOT NULL)),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (cond_note IS NULL OR length(trim(cond_note)) > 0), CHECK (target_note IS NULL OR length(trim(target_note)) > 0)
) STRICT, WITHOUT ROWID;
-- 1 つの行き先の行に、「ほか」は 1 つまで
CREATE UNIQUE INDEX step_route_one_other ON step_route(skill, step_key, line_seq) WHERE cond = 'ほか';
CREATE INDEX step_route_target ON step_route(skill, target_step_key);

-- ユーザー確認の質問の行。
CREATE TABLE step_question (
  skill TEXT NOT NULL,
  step_key TEXT NOT NULL,
  step_kind TEXT NOT NULL DEFAULT 'ユーザー確認' CHECK (step_kind = 'ユーザー確認'),
  line_seq INTEGER NOT NULL,
  line_kind TEXT NOT NULL DEFAULT '質問' CHECK (line_kind = '質問'),
  text TEXT NOT NULL CHECK (length(trim(text)) > 0),                   -- 質問の文
  select_mode TEXT NOT NULL CHECK (select_mode IN ('1 つだけ選ぶ', '複数を選べる')),
  other_answer TEXT NOT NULL CHECK (length(trim(other_answer)) > 0),   -- 選択肢にない回答のときの動き
  PRIMARY KEY (skill, step_key, line_seq),
  UNIQUE (skill, step_key),                                            -- 1 つの step に、質問は 1 つ
  FOREIGN KEY (skill, step_key, line_seq, line_kind) REFERENCES step_line(skill, step_key, seq, kind) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, step_key, step_kind) REFERENCES step(skill, step_key, kind) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;

-- ユーザー確認の選択肢の行。
CREATE TABLE step_choice (
  skill TEXT NOT NULL,
  step_key TEXT NOT NULL,
  line_seq INTEGER NOT NULL,
  line_kind TEXT NOT NULL DEFAULT '選択肢' CHECK (line_kind = '選択肢'),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  recommended INTEGER NOT NULL DEFAULT 0 CHECK (recommended IN (0, 1)),
  target TEXT NOT NULL CHECK (target IN ('step', '戻る', '呼んだ元', '中止')),
  target_step_key TEXT,
  back_text TEXT CHECK (back_text IN ('コマンドを頼んだ step', 'step <コマンドを頼んだ step の番号>')),  -- 呼んだ元の step に戻る選択肢の、行き先の書き方
  action_note TEXT,                                                    -- 行き先の後ろの括弧の中(値の作り方など)
  reason TEXT,                                                         -- 「理由: 」の文
  next_action TEXT,                                                    -- 「ユーザーが次にすること: 」の文
  PRIMARY KEY (skill, step_key, line_seq),
  UNIQUE (skill, step_key, name),
  FOREIGN KEY (skill, step_key, line_seq, line_kind) REFERENCES step_line(skill, step_key, seq, kind) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, step_key) REFERENCES step_question(skill, step_key) ON UPDATE CASCADE,  -- 質問のある step だけが選択肢を持つ
  FOREIGN KEY (skill, target_step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE,
  CHECK ((target IN ('中止', '呼んだ元')) = (target_step_key IS NULL)),
  CHECK ((target = '呼んだ元') = (back_text IS NOT NULL)),
  CHECK (recommended = 0 OR reason IS NOT NULL),                       -- 推奨の選択肢は、理由を持つ
  CHECK (target <> '中止' OR (recommended = 0 AND reason IS NOT NULL AND next_action IS NOT NULL)), -- 中止の選択肢は、理由と次にすることを持つ
  CHECK (target = '中止' OR next_action IS NULL),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (action_note IS NULL OR length(trim(action_note)) > 0), CHECK (reason IS NULL OR length(trim(reason)) > 0), CHECK (next_action IS NULL OR length(trim(next_action)) > 0)
) STRICT, WITHOUT ROWID;
-- 1 つの step に、推奨の選択肢は 1 つまで
CREATE UNIQUE INDEX step_choice_one_recommended ON step_choice(skill, step_key) WHERE recommended = 1;

-- phase の合格の条件の 1 行(assets/合格の条件.md の、章「phase N」の箇条書き)。
CREATE TABLE phase_condition (
  skill TEXT NOT NULL,
  phase_key TEXT NOT NULL,
  seq INTEGER NOT NULL CHECK (seq > 0),
  text TEXT NOT NULL CHECK (length(trim(text)) > 0 AND instr(text, char(10)) = 0),
  PRIMARY KEY (skill, phase_key, seq),
  FOREIGN KEY (skill, phase_key) REFERENCES phase(skill, phase_key) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

-- 中間成果物(assets/guide/構成.md の表「中間成果物」の 1 行)。
CREATE TABLE skill_artifact (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,
  seq INTEGER NOT NULL CHECK (seq > 0),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  place TEXT NOT NULL,                                                 -- 置き場
  made_in TEXT NOT NULL,                                               -- 作る step(文。step の番号は ⟦番号⟧)
  removed_in TEXT NOT NULL,                                            -- 消す step(文)
  PRIMARY KEY (skill, seq),
  UNIQUE (skill, name),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (place IS NULL OR length(trim(place)) > 0), CHECK (made_in IS NULL OR length(trim(made_in)) > 0), CHECK (removed_in IS NULL OR length(trim(removed_in)) > 0)
) STRICT, WITHOUT ROWID;

-- 全スキルで同じ step を、DB が 1 回だけ持つ(確かめ/共通step.mjs がまとめる)。step の行は、スキルごとの位置として残り、中身の行を共通の表が持つ。
-- 共通の行で NULL の欄は、スキルごとの値(common_step_value、行き先は common_step_target)を読む。番号の参照記号は、共通の文では ⟦#⟧、本物の番号は common_step_ref が持つ。
-- 共通の step。1 行が、2 つ以上の step が使う中身の 1 つ(同じスキルの中の 2 つでもよい)。name と place は、使う step の 1 つから取った代表で、書き出すときは、表 step の name と place を読む。
CREATE TABLE common_step (common_key TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, place TEXT NOT NULL) STRICT, WITHOUT ROWID;
-- 共通の step を使う step。1 行が、スキルの step の 1 つ。
CREATE TABLE step_common (skill TEXT NOT NULL, step_key TEXT NOT NULL, common_key TEXT NOT NULL REFERENCES common_step(common_key) ON UPDATE CASCADE,
  PRIMARY KEY (skill, step_key), FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 共通の step の中で、スキルごとに違う欄の値。
CREATE TABLE common_step_value (skill TEXT NOT NULL, step_key TEXT NOT NULL, tbl TEXT NOT NULL, line_seq INTEGER NOT NULL, item_seq INTEGER NOT NULL, col TEXT NOT NULL, value ANY,
  CHECK (value IS NOT NULL AND CASE col WHEN 'kind' THEN value IN ('文', 'コード', '空行', '行き先', '質問', '選択肢') WHEN 'cond' THEN value IN ('終了コード', 'ほか') WHEN 'exit_code' THEN value BETWEEN 0 AND 255
    WHEN 'target' THEN value IN ('step', '中止', '次の行', '戻る', '呼んだ元') WHEN 'select_mode' THEN value IN ('1 つだけ選ぶ', '複数を選べる') WHEN 'recommended' THEN value IN (0, 1)
    WHEN 'back_text' THEN value IN ('コマンドを頼んだ step', 'step <コマンドを頼んだ step の番号>') ELSE length(trim(value)) > 0 END),
  CHECK (col NOT IN ('text', 'name', 'reason', 'next_action', 'action_note', 'other_answer', 'cond_note', 'target_note')),  -- 文は、値として直に持たない(違う文は、表 step_ask の問いを指す変数にする)
  PRIMARY KEY (skill, step_key, tbl, line_seq, item_seq, col), FOREIGN KEY (skill, step_key) REFERENCES step_common(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 共通の step の行き先の step のキー(スキルごと)。
CREATE TABLE common_step_target (skill TEXT NOT NULL, step_key TEXT NOT NULL, tbl TEXT NOT NULL, line_seq INTEGER NOT NULL, item_seq INTEGER NOT NULL, target_step_key TEXT,
  PRIMARY KEY (skill, step_key, tbl, line_seq, item_seq), FOREIGN KEY (skill, step_key) REFERENCES step_common(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, target_step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE) STRICT, WITHOUT ROWID;
-- 共通の文の中の番号の参照記号(スキルごと)。
CREATE TABLE common_step_ref (skill TEXT NOT NULL, step_key TEXT NOT NULL, tbl TEXT NOT NULL, line_seq INTEGER NOT NULL, item_seq INTEGER NOT NULL, col TEXT NOT NULL, n INTEGER NOT NULL, mark TEXT NOT NULL,
  PRIMARY KEY (skill, step_key, tbl, line_seq, item_seq, col, n), FOREIGN KEY (skill, step_key) REFERENCES step_common(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 共通の step の本文の行。文は text_body を指す。文がスキルごとに違う行は text_id が NULL で、common_step_text が持つ。
CREATE TABLE common_step_line (common_key TEXT NOT NULL REFERENCES common_step(common_key) ON DELETE CASCADE, seq INTEGER NOT NULL, kind TEXT, lang TEXT, text_id INTEGER REFERENCES text_body(id),
  CHECK (seq > 0), CHECK (kind IN ('文', 'コード', '空行', '行き先', '質問', '選択肢')), CHECK (length(trim(lang)) > 0), PRIMARY KEY (common_key, seq)) STRICT, WITHOUT ROWID;
-- 共通の step の本文の行の、スキルごとの番号の参照記号(marks)と、スキルごとに違う文(text_id)。
CREATE TABLE common_step_text (skill TEXT NOT NULL, step_key TEXT NOT NULL, line_seq INTEGER NOT NULL, text_id INTEGER REFERENCES text_body(id), marks TEXT CHECK (marks IS NULL OR (json_valid(marks) AND json_type(marks) = 'array')),
  PRIMARY KEY (skill, step_key, line_seq), CHECK (text_id IS NOT NULL OR marks IS NOT NULL),
  FOREIGN KEY (skill, step_key) REFERENCES step_common(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 共通の文、質問、選択肢の中の値の名前(⟦名前⟧)。⟦スキル名⟧ と ⟦フォルダ名⟧ は、表 skill の title と name を入れるので、含めない。
CREATE VIEW common_step_slot(common_key, name) AS
WITH RECURSIVE f(common_key, name, rest) AS (
  SELECT c.common_key, NULL, b.body FROM common_step_line c JOIN text_body b ON b.id = c.text_id WHERE instr(b.body, '⟦') > 0
  UNION ALL SELECT common_key, NULL, text FROM common_step_question WHERE instr(text, '⟦問い') > 0
  UNION ALL SELECT common_key, NULL, coalesce(name, '') || coalesce(action_note, '') || coalesce(reason, '') || coalesce(next_action, '') FROM common_step_choice WHERE instr(coalesce(name, '') || coalesce(action_note, '') || coalesce(reason, '') || coalesce(next_action, ''), '⟦問い') > 0
  UNION ALL SELECT common_key, substr(rest, instr(rest, '⟦') + 1, instr(substr(rest, instr(rest, '⟦')), '⟧') - 2), substr(rest, instr(rest, '⟦') + instr(substr(rest, instr(rest, '⟦')), '⟧'))
    FROM f WHERE instr(rest, '⟦') > 0 AND instr(substr(rest, instr(rest, '⟦')), '⟧') > 0)
SELECT DISTINCT common_key, name FROM f WHERE name <> '' AND name NOT IN ('#', 'スキル名', 'フォルダ名');
-- 共通の step を使う step が、値を書かなければならない名前。1 行が、step と値の名前の 1 つ。トリガーが入れる。値の行がないまま確定すると、外部キーで断る。
CREATE TABLE step_common_need (skill TEXT NOT NULL, step_key TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (skill, step_key, name),
  FOREIGN KEY (skill, step_key) REFERENCES step_common(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, step_key, name) REFERENCES common_step_param(skill, step_key, name) DEFERRABLE INITIALLY DEFERRED) STRICT, WITHOUT ROWID;
-- 問い。1 行が、聞く step が使う人に見せる文の 1 つ(質問の文、選択肢の名前、理由、答えの入れ方、次にすること)。共通の step の変数「問いN」が指す。書くのは確かめ/共通step.mjs で、聞かない step は持てない(トリガー)。
CREATE TABLE step_ask (skill TEXT NOT NULL, step_key TEXT NOT NULL, seq INTEGER NOT NULL CHECK (seq > 0), part TEXT NOT NULL CHECK (part IN ('質問の文', '選択肢の名前', '答えの入れ方', '理由', '次にすること')),
  text TEXT NOT NULL CHECK (length(trim(text)) > 0), PRIMARY KEY (skill, step_key, seq), FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
CREATE TRIGGER step_ask_only_asking BEFORE INSERT ON step_ask
WHEN NOT EXISTS (SELECT 1 FROM step s WHERE s.skill = NEW.skill AND s.step_key = NEW.step_key AND s.kind = 'ユーザー確認') AND NOT EXISTS (SELECT 1 FROM step_work w WHERE w.skill = NEW.skill AND w.step_key = NEW.step_key AND w.action IN ('許可を聞く', '値を聞く'))
BEGIN SELECT RAISE(ABORT, '問いは、使う人に聞く step だけが持つ'); END;
-- 共通の文の値(step ごと)。値は、名前の頭の語が決める種類の、登録済みの行を指す。自由な文字列は持てない(番号は、数字だけ)。使わない名前と、書き違えた名前は、外部キーで断る。
-- ツールN: 表 tool。物N: 開始時の入力(input)、中間成果物(artifact)、受け渡す値(made)のどれか 1 つの名前。置き場N: 中間成果物の置き場(place_of)。項目N: 物の並び(表 common_step_item。1 件目がないと断る)。問いN: 表 step_ask の行。
CREATE TABLE common_step_param (skill TEXT NOT NULL, step_key TEXT NOT NULL, name TEXT NOT NULL, value TEXT CHECK (length(value) > 0 AND value NOT GLOB '*[^0-9]*'), tool TEXT REFERENCES tool(name) ON UPDATE CASCADE,
  input TEXT, artifact TEXT, made TEXT, place_of TEXT, ask INTEGER, item INTEGER CHECK (item = 1),
  CHECK ((value IS NOT NULL) + (tool IS NOT NULL) + (input IS NOT NULL) + (artifact IS NOT NULL) + (made IS NOT NULL) + (place_of IS NOT NULL) + (ask IS NOT NULL) + (item IS NOT NULL) = 1),
  CHECK ((name GLOB '番号*') = (value IS NOT NULL)), CHECK ((name GLOB 'ツール*') = (tool IS NOT NULL)), CHECK ((name GLOB '物*') = (coalesce(input, artifact, made) IS NOT NULL)),
  CHECK ((name GLOB '置き場*') = (place_of IS NOT NULL)), CHECK ((name GLOB '問い*') = (ask IS NOT NULL)), CHECK ((name GLOB '項目*') = (item IS NOT NULL)),
  FOREIGN KEY (skill, input) REFERENCES skill_input(skill, name) ON UPDATE CASCADE, FOREIGN KEY (skill, artifact) REFERENCES skill_artifact(skill, name) ON UPDATE CASCADE,
  FOREIGN KEY (skill, made) REFERENCES step_value(skill, name) ON UPDATE CASCADE, FOREIGN KEY (skill, place_of) REFERENCES skill_artifact(skill, name) ON UPDATE CASCADE,
  FOREIGN KEY (skill, step_key, ask) REFERENCES step_ask(skill, step_key, seq) ON UPDATE CASCADE,
  FOREIGN KEY (skill, step_key, name, item) REFERENCES common_step_item(skill, step_key, name, seq) DEFERRABLE INITIALLY DEFERRED,
  PRIMARY KEY (skill, step_key, name), FOREIGN KEY (skill, step_key, name) REFERENCES step_common_need(skill, step_key, name) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 変数「項目N」の中身。1 行が、並びの 1 件で、開始時の入力、中間成果物、受け渡す値のどれか 1 つを指す。書き出すときは「、」でつなぐ。
CREATE TABLE common_step_item (skill TEXT NOT NULL, step_key TEXT NOT NULL, name TEXT NOT NULL CHECK (name GLOB '項目*'), seq INTEGER NOT NULL CHECK (seq > 0), input TEXT, artifact TEXT, made TEXT,
  CHECK ((input IS NOT NULL) + (artifact IS NOT NULL) + (made IS NOT NULL) = 1),
  FOREIGN KEY (skill, input) REFERENCES skill_input(skill, name) ON UPDATE CASCADE, FOREIGN KEY (skill, artifact) REFERENCES skill_artifact(skill, name) ON UPDATE CASCADE, FOREIGN KEY (skill, made) REFERENCES step_value(skill, name) ON UPDATE CASCADE,
  PRIMARY KEY (skill, step_key, name, seq), FOREIGN KEY (skill, step_key, name) REFERENCES common_step_param(skill, step_key, name) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
CREATE TRIGGER common_step_item_order BEFORE INSERT ON common_step_item WHEN NEW.seq <> 1 + (SELECT count(*) FROM common_step_item i WHERE i.skill = NEW.skill AND i.step_key = NEW.step_key AND i.name = NEW.name)
BEGIN SELECT RAISE(ABORT, '項目の並びは、1 から順に、抜けなく入れる'); END;
CREATE INDEX common_step_param_input ON common_step_param(skill, input);
CREATE INDEX common_step_param_artifact ON common_step_param(skill, artifact);
CREATE INDEX common_step_param_made ON common_step_param(skill, made);
CREATE INDEX common_step_param_place_of ON common_step_param(skill, place_of);
CREATE INDEX common_step_param_ask ON common_step_param(skill, step_key, ask);
CREATE INDEX common_step_param_item ON common_step_param(skill, step_key, name, item);
CREATE INDEX common_step_item_input ON common_step_item(skill, input);
CREATE INDEX common_step_item_artifact ON common_step_item(skill, artifact);
CREATE INDEX common_step_item_made ON common_step_item(skill, made);
CREATE INDEX common_step_param_tool ON common_step_param(tool);
CREATE TRIGGER step_common_need_add AFTER INSERT ON step_common BEGIN
  INSERT INTO step_common_need SELECT NEW.skill, NEW.step_key, w.name FROM common_step_slot w WHERE w.common_key = NEW.common_key;
END;
CREATE TRIGGER step_common_need_move AFTER UPDATE OF common_key ON step_common WHEN NEW.common_key <> OLD.common_key BEGIN
  SELECT RAISE(ABORT, '使わない値がある') WHERE EXISTS (SELECT 1 FROM common_step_param p WHERE p.skill = NEW.skill AND p.step_key = NEW.step_key AND p.name NOT IN (SELECT w.name FROM common_step_slot w WHERE w.common_key = NEW.common_key))
    AND EXISTS (SELECT 1 FROM common_step c WHERE c.common_key = OLD.common_key);
  INSERT OR IGNORE INTO step_common_need SELECT NEW.skill, NEW.step_key, w.name FROM common_step_slot w WHERE w.common_key = NEW.common_key;
END;
CREATE TRIGGER step_common_need_line AFTER INSERT ON common_step_line BEGIN
  INSERT OR IGNORE INTO step_common_need SELECT k.skill, k.step_key, w.name FROM step_common k JOIN common_step_slot w ON w.common_key = k.common_key WHERE k.common_key = NEW.common_key;
END;
-- 共通の文を直したときも、同じ。名前を消して値が余る直しは断り、足した名前は値を求める
CREATE TRIGGER step_common_need_text AFTER UPDATE OF body ON text_body WHEN EXISTS (SELECT 1 FROM common_step_line WHERE text_id = NEW.id) BEGIN
  SELECT RAISE(ABORT, '使わない値がある') FROM common_step_line l JOIN step_common k ON k.common_key = l.common_key JOIN step_common_need n ON n.skill = k.skill AND n.step_key = k.step_key
    WHERE l.text_id = NEW.id AND n.name NOT IN (SELECT w.name FROM common_step_slot w WHERE w.common_key = k.common_key);
  INSERT OR IGNORE INTO step_common_need SELECT k.skill, k.step_key, w.name FROM common_step_line l JOIN step_common k ON k.common_key = l.common_key JOIN common_step_slot w ON w.common_key = k.common_key WHERE l.text_id = NEW.id;
END;
CREATE INDEX step_common_key ON step_common(common_key);
CREATE INDEX common_step_target_key ON common_step_target(skill, target_step_key);
CREATE INDEX common_step_line_text_id ON common_step_line(text_id);
CREATE INDEX common_step_text_text_id ON common_step_text(text_id);
-- step の本文の行。スキルが自分で持つ行と、共通の step の行を合わせて、文を表に持っていたときの step_line と同じ列で返す。読む側は、このビューを読む
CREATE VIEW step_line_all AS SELECT skill, step_key, seq, kind, lang, text FROM step_line_own
UNION ALL SELECT s.skill, s.step_key, c.seq, coalesce(c.kind, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'line' AND v.line_seq = c.seq AND v.item_seq = 0 AND v.col = 'kind')) AS kind, coalesce(c.lang, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'line' AND v.line_seq = c.seq AND v.item_seq = 0 AND v.col = 'lang')) AS lang, (WITH RECURSIVE v(n, name, value) AS (SELECT row_number() OVER (), x.name, x.value FROM (SELECT p.name, coalesce(p.value, p.tool, p.input, p.artifact, p.made, (SELECT trim(a.place, '`') FROM skill_artifact a WHERE a.skill = p.skill AND a.name = p.place_of), (SELECT a.text FROM step_ask a WHERE a.skill = p.skill AND a.step_key = p.step_key AND a.seq = p.ask), (SELECT group_concat(coalesce(i.input, i.artifact, i.made), '、' ORDER BY i.seq) FROM common_step_item i WHERE i.skill = p.skill AND i.step_key = p.step_key AND i.name = p.name)) AS value FROM common_step_param p WHERE p.skill = s.skill AND p.step_key = s.step_key
      UNION ALL SELECT 'フォルダ名', s.skill UNION ALL SELECT 'スキル名', k.title FROM skill k WHERE k.name = s.skill AND k.title IS NOT NULL) x),
    g(n, t) AS (SELECT 0, CASE WHEN t.marks IS NULL THEN b.body ELSE (
    WITH RECURSIVE f(i, s) AS (SELECT 0, b.body UNION ALL SELECT f.i + 1, substr(f.s, 1, instr(f.s, '⟦⟧')) || (t.marks ->> f.i) || substr(f.s, instr(f.s, '⟦⟧') + 1) FROM f WHERE f.i < json_array_length(t.marks))
    SELECT f.s FROM f ORDER BY f.i DESC LIMIT 1) END UNION ALL SELECT v.n, replace(g.t, '⟦' || v.name || '⟧', v.value) FROM g JOIN v ON v.n = g.n + 1)
    SELECT g.t FROM g ORDER BY g.n DESC LIMIT 1) AS text
FROM step_common s JOIN common_step_line c ON c.common_key = s.common_key
LEFT JOIN common_step_text t ON t.skill = s.skill AND t.step_key = s.step_key AND t.line_seq = c.seq
LEFT JOIN text_body b ON b.id = coalesce(c.text_id, t.text_id);
-- 本文の行が指す文。スキルが自分で持つ行と、共通の step の行を合わせる。同じ文かどうか(text_id と marks)を比べる検査が読む
CREATE VIEW step_line_ref_all AS SELECT skill, step_key, seq, kind, lang, text_id, marks FROM step_line
UNION ALL SELECT s.skill, s.step_key, c.seq, coalesce(c.kind, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'line' AND v.line_seq = c.seq AND v.item_seq = 0 AND v.col = 'kind')), coalesce(c.lang, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'line' AND v.line_seq = c.seq AND v.item_seq = 0 AND v.col = 'lang')), c.text_id, t.marks FROM step_common s JOIN common_step_line c ON c.common_key = s.common_key
  LEFT JOIN common_step_text t ON t.skill = s.skill AND t.step_key = s.step_key AND t.line_seq = c.seq WHERE c.text_id IS NOT NULL
UNION ALL SELECT s.skill, s.step_key, c.seq, coalesce(c.kind, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'line' AND v.line_seq = c.seq AND v.item_seq = 0 AND v.col = 'kind')), coalesce(c.lang, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'line' AND v.line_seq = c.seq AND v.item_seq = 0 AND v.col = 'lang')), t.text_id, t.marks FROM step_common s JOIN common_step_text t ON t.skill = s.skill AND t.step_key = s.step_key
  JOIN common_step_line c ON c.common_key = s.common_key AND c.seq = t.line_seq WHERE t.text_id IS NOT NULL;
-- 文を指している所の全部。指されなくなった文(may_share=0)は、下と上のトリガーが消す
CREATE VIEW sf_text_used AS SELECT text_id FROM step_line UNION ALL SELECT text_id FROM skill_bullet UNION ALL SELECT text_id FROM skill_text
UNION ALL SELECT text_id FROM common_step_line UNION ALL SELECT text_id FROM common_step_text;
CREATE TRIGGER common_step_line_orphan AFTER DELETE ON common_step_line WHEN OLD.text_id IS NOT NULL BEGIN
  DELETE FROM text_body WHERE id = OLD.text_id AND may_share = 0 AND NOT EXISTS (SELECT 1 FROM sf_text_used u WHERE u.text_id = OLD.text_id);
END;
CREATE TRIGGER common_step_text_orphan AFTER DELETE ON common_step_text WHEN OLD.text_id IS NOT NULL BEGIN
  DELETE FROM text_body WHERE id = OLD.text_id AND may_share = 0 AND NOT EXISTS (SELECT 1 FROM sf_text_used u WHERE u.text_id = OLD.text_id);
END;
-- 共通の step の行き先。NULL の欄は、スキルごとの値を読む。
CREATE TABLE common_step_route (common_key TEXT NOT NULL REFERENCES common_step(common_key) ON DELETE CASCADE, line_seq INTEGER, line_kind TEXT, item_seq INTEGER, cond TEXT, exit_code INTEGER, cond_note TEXT, target TEXT, target_step_key TEXT, target_note TEXT,
  CHECK (line_kind = '行き先'), CHECK (item_seq > 0), CHECK (cond IN ('終了コード', 'ほか')), CHECK (exit_code BETWEEN 0 AND 255), CHECK (length(trim(cond_note)) > 0), CHECK (target IN ('step', '中止', '次の行')), CHECK (length(trim(target_note)) > 0), PRIMARY KEY (common_key, line_seq, item_seq)) STRICT, WITHOUT ROWID;
-- step の行き先。スキルが自分で持つ行と、共通の step の行を合わせて、step_route と同じ列で返す。
CREATE VIEW step_route_all AS SELECT skill, step_key, line_seq, line_kind, item_seq, cond, exit_code, cond_note, target, target_step_key, target_note FROM step_route
UNION ALL SELECT s.skill, s.step_key, coalesce(c.line_seq, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'route' AND v.line_seq = c.line_seq AND v.item_seq = c.item_seq AND v.col = 'line_seq')) AS line_seq, coalesce(c.line_kind, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'route' AND v.line_seq = c.line_seq AND v.item_seq = c.item_seq AND v.col = 'line_kind')) AS line_kind, coalesce(c.item_seq, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'route' AND v.line_seq = c.line_seq AND v.item_seq = c.item_seq AND v.col = 'item_seq')) AS item_seq, coalesce(c.cond, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'route' AND v.line_seq = c.line_seq AND v.item_seq = c.item_seq AND v.col = 'cond')) AS cond, coalesce(c.exit_code, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'route' AND v.line_seq = c.line_seq AND v.item_seq = c.item_seq AND v.col = 'exit_code')) AS exit_code, CASE WHEN instr(c.cond_note, '⟦#⟧') THEN (WITH RECURSIVE f(i, t) AS (SELECT 0, c.cond_note UNION ALL SELECT f.i + 1, substr(f.t, 1, instr(f.t, '⟦#⟧') - 1) || r.mark || substr(f.t, instr(f.t, '⟦#⟧') + 3) FROM f JOIN common_step_ref r ON r.skill = s.skill AND r.step_key = s.step_key AND r.tbl = 'route' AND r.line_seq = c.line_seq AND r.item_seq = c.item_seq AND r.col = 'cond_note' AND r.n = f.i) SELECT f.t FROM f ORDER BY f.i DESC LIMIT 1) ELSE coalesce(c.cond_note, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'route' AND v.line_seq = c.line_seq AND v.item_seq = c.item_seq AND v.col = 'cond_note')) END AS cond_note, coalesce(c.target, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'route' AND v.line_seq = c.line_seq AND v.item_seq = c.item_seq AND v.col = 'target')) AS target, coalesce(c.target_step_key, (SELECT g.target_step_key FROM common_step_target g WHERE g.skill = s.skill AND g.step_key = s.step_key AND g.tbl = 'route' AND g.line_seq = c.line_seq AND g.item_seq = c.item_seq)) AS target_step_key, CASE WHEN instr(c.target_note, '⟦#⟧') THEN (WITH RECURSIVE f(i, t) AS (SELECT 0, c.target_note UNION ALL SELECT f.i + 1, substr(f.t, 1, instr(f.t, '⟦#⟧') - 1) || r.mark || substr(f.t, instr(f.t, '⟦#⟧') + 3) FROM f JOIN common_step_ref r ON r.skill = s.skill AND r.step_key = s.step_key AND r.tbl = 'route' AND r.line_seq = c.line_seq AND r.item_seq = c.item_seq AND r.col = 'target_note' AND r.n = f.i) SELECT f.t FROM f ORDER BY f.i DESC LIMIT 1) ELSE coalesce(c.target_note, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'route' AND v.line_seq = c.line_seq AND v.item_seq = c.item_seq AND v.col = 'target_note')) END AS target_note FROM step_common s JOIN common_step_route c ON c.common_key = s.common_key;
-- 共通の step の質問。NULL の欄は、スキルごとの値を読む。
CREATE TABLE common_step_question (common_key TEXT NOT NULL REFERENCES common_step(common_key) ON DELETE CASCADE, step_kind TEXT, line_seq INTEGER, line_kind TEXT, text TEXT, select_mode TEXT, other_answer TEXT,
  CHECK (step_kind = 'ユーザー確認'), CHECK (line_kind = '質問'), CHECK (length(trim(text)) > 0), CHECK (select_mode IN ('1 つだけ選ぶ', '複数を選べる')), CHECK (length(trim(other_answer)) > 0), PRIMARY KEY (common_key, line_seq)) STRICT, WITHOUT ROWID;
-- step の質問。スキルが自分で持つ行と、共通の step の行を合わせて、step_question と同じ列で返す。
CREATE VIEW step_question_all AS SELECT skill, step_key, step_kind, line_seq, line_kind, text, select_mode, other_answer FROM step_question
UNION ALL SELECT s.skill, s.step_key, coalesce(c.step_kind, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'question' AND v.line_seq = c.line_seq AND v.item_seq = 0 AND v.col = 'step_kind')) AS step_kind, coalesce(c.line_seq, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'question' AND v.line_seq = c.line_seq AND v.item_seq = 0 AND v.col = 'line_seq')) AS line_seq, coalesce(c.line_kind, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'question' AND v.line_seq = c.line_seq AND v.item_seq = 0 AND v.col = 'line_kind')) AS line_kind, CASE WHEN c.text GLOB '⟦問い*⟧' THEN (SELECT a.text FROM common_step_param p JOIN step_ask a ON a.skill = p.skill AND a.step_key = p.step_key AND a.seq = p.ask WHERE p.skill = s.skill AND p.step_key = s.step_key AND p.name = substr(c.text, 2, length(c.text) - 2)) WHEN instr(c.text, '⟦#⟧') THEN (WITH RECURSIVE f(i, t) AS (SELECT 0, c.text UNION ALL SELECT f.i + 1, substr(f.t, 1, instr(f.t, '⟦#⟧') - 1) || r.mark || substr(f.t, instr(f.t, '⟦#⟧') + 3) FROM f JOIN common_step_ref r ON r.skill = s.skill AND r.step_key = s.step_key AND r.tbl = 'question' AND r.line_seq = c.line_seq AND r.item_seq = 0 AND r.col = 'text' AND r.n = f.i) SELECT f.t FROM f ORDER BY f.i DESC LIMIT 1) ELSE coalesce(c.text, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'question' AND v.line_seq = c.line_seq AND v.item_seq = 0 AND v.col = 'text')) END AS text, coalesce(c.select_mode, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'question' AND v.line_seq = c.line_seq AND v.item_seq = 0 AND v.col = 'select_mode')) AS select_mode, CASE WHEN instr(c.other_answer, '⟦#⟧') THEN (WITH RECURSIVE f(i, t) AS (SELECT 0, c.other_answer UNION ALL SELECT f.i + 1, substr(f.t, 1, instr(f.t, '⟦#⟧') - 1) || r.mark || substr(f.t, instr(f.t, '⟦#⟧') + 3) FROM f JOIN common_step_ref r ON r.skill = s.skill AND r.step_key = s.step_key AND r.tbl = 'question' AND r.line_seq = c.line_seq AND r.item_seq = 0 AND r.col = 'other_answer' AND r.n = f.i) SELECT f.t FROM f ORDER BY f.i DESC LIMIT 1) ELSE coalesce(c.other_answer, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'question' AND v.line_seq = c.line_seq AND v.item_seq = 0 AND v.col = 'other_answer')) END AS other_answer FROM step_common s JOIN common_step_question c ON c.common_key = s.common_key;
-- 共通の step の選択肢。NULL の欄は、スキルごとの値を読む。
CREATE TABLE common_step_choice (common_key TEXT NOT NULL REFERENCES common_step(common_key) ON DELETE CASCADE, line_seq INTEGER, line_kind TEXT, name TEXT, recommended INTEGER, target TEXT, target_step_key TEXT, back_text TEXT, action_note TEXT, reason TEXT, next_action TEXT,
  CHECK (line_kind = '選択肢'), CHECK (length(trim(name)) > 0), CHECK (recommended IN (0, 1)), CHECK (target IN ('step', '戻る', '呼んだ元', '中止')), CHECK (back_text IN ('コマンドを頼んだ step', 'step <コマンドを頼んだ step の番号>')), CHECK (length(trim(action_note)) > 0), CHECK (length(trim(reason)) > 0), CHECK (length(trim(next_action)) > 0), PRIMARY KEY (common_key, line_seq)) STRICT, WITHOUT ROWID;
-- step の選択肢。スキルが自分で持つ行と、共通の step の行を合わせて、step_choice と同じ列で返す。
CREATE VIEW step_choice_all AS SELECT skill, step_key, line_seq, line_kind, name, recommended, target, target_step_key, back_text, action_note, reason, next_action FROM step_choice
UNION ALL SELECT s.skill, s.step_key, coalesce(c.line_seq, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'choice' AND v.line_seq = c.line_seq AND v.item_seq = 0 AND v.col = 'line_seq')) AS line_seq, coalesce(c.line_kind, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'choice' AND v.line_seq = c.line_seq AND v.item_seq = 0 AND v.col = 'line_kind')) AS line_kind, CASE WHEN c.name GLOB '⟦問い*⟧' THEN (SELECT a.text FROM common_step_param p JOIN step_ask a ON a.skill = p.skill AND a.step_key = p.step_key AND a.seq = p.ask WHERE p.skill = s.skill AND p.step_key = s.step_key AND p.name = substr(c.name, 2, length(c.name) - 2)) WHEN instr(c.name, '⟦#⟧') THEN (WITH RECURSIVE f(i, t) AS (SELECT 0, c.name UNION ALL SELECT f.i + 1, substr(f.t, 1, instr(f.t, '⟦#⟧') - 1) || r.mark || substr(f.t, instr(f.t, '⟦#⟧') + 3) FROM f JOIN common_step_ref r ON r.skill = s.skill AND r.step_key = s.step_key AND r.tbl = 'choice' AND r.line_seq = c.line_seq AND r.item_seq = 0 AND r.col = 'name' AND r.n = f.i) SELECT f.t FROM f ORDER BY f.i DESC LIMIT 1) ELSE coalesce(c.name, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'choice' AND v.line_seq = c.line_seq AND v.item_seq = 0 AND v.col = 'name')) END AS name, coalesce(c.recommended, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'choice' AND v.line_seq = c.line_seq AND v.item_seq = 0 AND v.col = 'recommended')) AS recommended, coalesce(c.target, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'choice' AND v.line_seq = c.line_seq AND v.item_seq = 0 AND v.col = 'target')) AS target, coalesce(c.target_step_key, (SELECT g.target_step_key FROM common_step_target g WHERE g.skill = s.skill AND g.step_key = s.step_key AND g.tbl = 'choice' AND g.line_seq = c.line_seq AND g.item_seq = 0)) AS target_step_key, coalesce(c.back_text, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'choice' AND v.line_seq = c.line_seq AND v.item_seq = 0 AND v.col = 'back_text')) AS back_text, CASE WHEN c.action_note GLOB '⟦問い*⟧' THEN (SELECT a.text FROM common_step_param p JOIN step_ask a ON a.skill = p.skill AND a.step_key = p.step_key AND a.seq = p.ask WHERE p.skill = s.skill AND p.step_key = s.step_key AND p.name = substr(c.action_note, 2, length(c.action_note) - 2)) WHEN instr(c.action_note, '⟦#⟧') THEN (WITH RECURSIVE f(i, t) AS (SELECT 0, c.action_note UNION ALL SELECT f.i + 1, substr(f.t, 1, instr(f.t, '⟦#⟧') - 1) || r.mark || substr(f.t, instr(f.t, '⟦#⟧') + 3) FROM f JOIN common_step_ref r ON r.skill = s.skill AND r.step_key = s.step_key AND r.tbl = 'choice' AND r.line_seq = c.line_seq AND r.item_seq = 0 AND r.col = 'action_note' AND r.n = f.i) SELECT f.t FROM f ORDER BY f.i DESC LIMIT 1) ELSE coalesce(c.action_note, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'choice' AND v.line_seq = c.line_seq AND v.item_seq = 0 AND v.col = 'action_note')) END AS action_note, CASE WHEN c.reason GLOB '⟦問い*⟧' THEN (SELECT a.text FROM common_step_param p JOIN step_ask a ON a.skill = p.skill AND a.step_key = p.step_key AND a.seq = p.ask WHERE p.skill = s.skill AND p.step_key = s.step_key AND p.name = substr(c.reason, 2, length(c.reason) - 2)) WHEN instr(c.reason, '⟦#⟧') THEN (WITH RECURSIVE f(i, t) AS (SELECT 0, c.reason UNION ALL SELECT f.i + 1, substr(f.t, 1, instr(f.t, '⟦#⟧') - 1) || r.mark || substr(f.t, instr(f.t, '⟦#⟧') + 3) FROM f JOIN common_step_ref r ON r.skill = s.skill AND r.step_key = s.step_key AND r.tbl = 'choice' AND r.line_seq = c.line_seq AND r.item_seq = 0 AND r.col = 'reason' AND r.n = f.i) SELECT f.t FROM f ORDER BY f.i DESC LIMIT 1) ELSE coalesce(c.reason, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'choice' AND v.line_seq = c.line_seq AND v.item_seq = 0 AND v.col = 'reason')) END AS reason, CASE WHEN c.next_action GLOB '⟦問い*⟧' THEN (SELECT a.text FROM common_step_param p JOIN step_ask a ON a.skill = p.skill AND a.step_key = p.step_key AND a.seq = p.ask WHERE p.skill = s.skill AND p.step_key = s.step_key AND p.name = substr(c.next_action, 2, length(c.next_action) - 2)) WHEN instr(c.next_action, '⟦#⟧') THEN (WITH RECURSIVE f(i, t) AS (SELECT 0, c.next_action UNION ALL SELECT f.i + 1, substr(f.t, 1, instr(f.t, '⟦#⟧') - 1) || r.mark || substr(f.t, instr(f.t, '⟦#⟧') + 3) FROM f JOIN common_step_ref r ON r.skill = s.skill AND r.step_key = s.step_key AND r.tbl = 'choice' AND r.line_seq = c.line_seq AND r.item_seq = 0 AND r.col = 'next_action' AND r.n = f.i) SELECT f.t FROM f ORDER BY f.i DESC LIMIT 1) ELSE coalesce(c.next_action, (SELECT v.value FROM common_step_value v WHERE v.skill = s.skill AND v.step_key = s.step_key AND v.tbl = 'choice' AND v.line_seq = c.line_seq AND v.item_seq = 0 AND v.col = 'next_action')) END AS next_action FROM step_common s JOIN common_step_choice c ON c.common_key = s.common_key;
-- 共通の質問と選択肢を足したときも、その中の問いの名前が、値を求める
CREATE TRIGGER step_common_need_question AFTER INSERT ON common_step_question BEGIN
  INSERT OR IGNORE INTO step_common_need SELECT k.skill, k.step_key, w.name FROM step_common k JOIN common_step_slot w ON w.common_key = k.common_key WHERE k.common_key = NEW.common_key;
END;
CREATE TRIGGER step_common_need_choice AFTER INSERT ON common_step_choice BEGIN
  INSERT OR IGNORE INTO step_common_need SELECT k.skill, k.step_key, w.name FROM step_common k JOIN common_step_slot w ON w.common_key = k.common_key WHERE k.common_key = NEW.common_key;
END;
-- 1 つの step の中身の全体(番号の参照記号と、行き先の step のキーは除く)。
-- step の中身の全体(番号の参照記号と行き先のキーは除く)。同じ中身の step を見つけるのに使う。
CREATE VIEW step_print AS
WITH p(skill, step_key, body) AS (
  SELECT s.skill, s.step_key, json_array(s.name, s.kind, s.place,
    (SELECT json_group_array(json_array(x.seq, x.kind, x.lang, x.text) ORDER BY x.seq) FROM step_line_all x WHERE x.skill = s.skill AND x.step_key = s.step_key),
    (SELECT json_group_array(json_array(x.line_seq, x.item_seq, x.cond, x.exit_code, x.cond_note, x.target, x.target_note) ORDER BY x.line_seq, x.item_seq) FROM step_route_all x WHERE x.skill = s.skill AND x.step_key = s.step_key),
    (SELECT json_group_array(json_array(x.line_seq, x.text, x.select_mode, x.other_answer) ORDER BY x.line_seq) FROM step_question_all x WHERE x.skill = s.skill AND x.step_key = s.step_key),
    (SELECT json_group_array(json_array(x.line_seq, x.name, x.recommended, x.target, x.back_text, x.action_note, x.reason, x.next_action) ORDER BY x.line_seq) FROM step_choice_all x WHERE x.skill = s.skill AND x.step_key = s.step_key))
  FROM step s),
m(skill, step_key, done, rest) AS (
  SELECT skill, step_key, '', body FROM p
  UNION ALL SELECT skill, step_key, done || substr(rest, 1, instr(rest, '⟦')) || '⟧', substr(rest, instr(rest, '⟦') + instr(substr(rest, instr(rest, '⟦')), '⟧')) FROM m WHERE instr(rest, '⟦') > 0 AND instr(substr(rest, instr(rest, '⟦')), '⟧') > 0)
SELECT skill, step_key, done || rest AS print FROM m WHERE NOT (instr(rest, '⟦') > 0 AND instr(substr(rest, instr(rest, '⟦')), '⟧') > 0);
-- 使う人が答えを決めるために見るもの(構成.md の表「確認の決め方」の 1 行)。
CREATE TABLE step_decision (
  skill TEXT NOT NULL,
  step_key TEXT NOT NULL,
  note TEXT NOT NULL CHECK (length(trim(note)) > 0),                   -- 何を見て決めるか
  PRIMARY KEY (skill, step_key),
  FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

-- 見本(構成.md の章「見本を作るコマンド」の表の 1 行)。
-- 書く人へ: 最終出力がチャットへの表示だけのスキル(ファイルもフォルダも出さない)は、この表の行を書かない。行の output_name を書くと、guide.html にその見本が出ず、書き出しが止まる。samples/ のファイルは、置く
CREATE TABLE skill_sample (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,
  seq INTEGER NOT NULL CHECK (seq > 0),
  path TEXT NOT NULL CHECK (path GLOB 'samples/?*'),                  -- samples/ のファイルのパス。構成.md には、samples/ を除いた名前を出す
  point TEXT NOT NULL,                                                 -- 読む人に分からせること
  look TEXT NOT NULL,                                                  -- 見る所
  shown TEXT NOT NULL,                                                 -- 見せる字
  output_name TEXT,                                                    -- この見本が見せる最終出力(SKILL.md の最終出力の表の行)。guide.html のカードの説明になる。決まらない見本は NULL
  PRIMARY KEY (skill, seq), UNIQUE (skill, path, point, look, shown),
  FOREIGN KEY (skill, path) REFERENCES skill_file(skill, path) ON UPDATE CASCADE,
  FOREIGN KEY (skill, output_name) REFERENCES skill_output(skill, name) ON UPDATE CASCADE,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (point IS NULL OR length(trim(point)) > 0), CHECK (look IS NULL OR length(trim(look)) > 0), CHECK (shown IS NULL OR length(trim(shown)) > 0)
) STRICT, WITHOUT ROWID;

-- 構成.md の「見本を作るコマンド: 」の後ろの文。コマンドを持つスキルだけが、行を持つ(6 回目の版までは、表 skill の列だった)。
CREATE TABLE skill_guide (
  skill TEXT NOT NULL PRIMARY KEY REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,
  sample_command TEXT NOT NULL CHECK (length(trim(sample_command)) > 0)
) STRICT, WITHOUT ROWID;
-- 合格の条件.md が目次を持つスキル。行があるスキルだけが、目次を持つ(雛形は 100 行を超えるときだけとするが、実物は行の数で決まっていないので、計算できない)。
CREATE TABLE condition_toc (
  skill TEXT NOT NULL PRIMARY KEY REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

-- guide.html の章。1 行が 1 つの章。題名と、その章が使う DB の表(写しを持たず、表を参照する)。
-- HTML のひな形、CSS、JS は、git で管理するファイルのままで、DB に入れない。
CREATE TABLE guide_section (
  seq INTEGER NOT NULL PRIMARY KEY CHECK (seq > 0),
  title TEXT NOT NULL UNIQUE CHECK (length(trim(title)) > 0),
  source TEXT NOT NULL CHECK (length(trim(source)) > 0)                -- 章の中身を作るときに読む表とビュー
) STRICT, WITHOUT ROWID;
INSERT INTO guide_section(seq, title, source) VALUES
  (1, '安全性の認定', 'sf_check_state'), (2, '品質の認定', 'sf_check_state'), (3, '動作確認の認定', 'sf_check_state'),
  (4, '依頼の例', 'skill_text(使い方の例)、skill.description'), (5, '出力の例', 'skill_sample、skill_output、skill_file(見本)'),
  (6, '事前に必要なもの', 'skill_tool、skill_input'), (7, '実行中に確認されること', 'step、step_question、step_decision'),
  (8, '読み書きする場所', 'skill_output、skill_artifact'), (9, '処理の流れ', 'phase、step、step_number'), (10, 'スクリプトの一覧', 'skill_script_note、component、step_file_use');

-- guide.html を作ったときの記録。1 本のスキルに 1 行。作ったときの中身の値、マーク、ひな形の版を持ち、古い guide.html を見つけるのに使う。
CREATE TABLE guide_build (
  skill TEXT NOT NULL PRIMARY KEY REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,
  content_hash TEXT NOT NULL CHECK (length(content_hash) = 12 AND content_hash NOT GLOB '*[^0-9a-f]*'),  -- 作ったときの、スキルの中身の値
  marks TEXT NOT NULL,                                                 -- 作ったときの、確認済みのマークと、その検査の日時(ビュー guide_marks と同じ形)
  template_version TEXT NOT NULL CHECK (length(template_version) = 12),  -- 作ったときの、ひな形(作るスクリプトと、その CSS と JS)の中身の値
  made_at TEXT NOT NULL CHECK (made_at GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]-[0-2][0-9][0-5][0-9]' AND strftime('%Y-%m-%d-%H%M', substr(made_at, 1, 10) || ' ' || substr(made_at, 12, 2) || ':' || substr(made_at, 14, 2)) IS made_at),
  html BLOB NOT NULL CHECK (length(html) > 0),  -- 作った guide.html の中身。書き出しは、この中身を返す。作るのは、案内を作るスクリプト(generate-guide.mjs)
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (made_at IS NULL OR length(trim(made_at)) > 0)
) STRICT;  -- 大きい BLOB を持つので、WITHOUT ROWID にしない
-- 今のひな形の版。1 行だけ。guide.html を作るコマンドが、作るスクリプトのファイルから計算して入れる。
CREATE TABLE guide_template (
  id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
  version TEXT NOT NULL CHECK (length(version) = 12)
) STRICT, WITHOUT ROWID;

-- 構成.md の表「使用するスクリプト」の 1 行。役割と、使う step は、計算した値と同じなら持たない(NULL)。
-- 計算した値は、役割がスクリプトの頭の「目的:」、使う step が、SKILL.md の文がそのスクリプトの名前を書く step の並び。
CREATE TABLE skill_script_note (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,  -- スキルの名前は、表 skill が守る(path の外部キーを外したので、この表から表 skill へ直接つなぐ)
  seq INTEGER NOT NULL CHECK (seq > 0),
  path TEXT NOT NULL,
  role TEXT,                                                           -- 役割。「目的:」と違う文のときだけ持つ
  steps TEXT,                                                          -- 使う step。計算した並びと違う文のときだけ持つ。例: なし(ほかのスクリプトが読む)
  short INTEGER NOT NULL DEFAULT 0 CHECK (short IN (0, 1)),             -- 1: 元の行が、列「使う step」を持たない(違反「構成.md の表の行に、列が欠けている」に出す)
  CHECK (short = 0 OR steps IS NULL),
  PRIMARY KEY (skill, seq),
  UNIQUE (skill, path),
  -- path は、スキルの中のファイル(表 skill_file)か、共通のファイル(表 sf_common_file)の、どちらか片方のパス。ビュー sf_file_of で引く。どちらにもないパスと、両方にあるパスは、違反を探すビューが出す
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (role IS NULL OR length(trim(role)) > 0), CHECK (steps IS NULL OR length(trim(steps)) > 0)
) STRICT, WITHOUT ROWID;

-- 構成.md の表「使用するリファレンス」の 1 行。1 つのファイルの章ごとに 1 行。
CREATE TABLE skill_reference (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,  -- 共通のファイルを指す行は、ファイルの側からは名前が付け替わらないので、表 skill へ直接つなぐ(skill_script_note と同じ)
  seq INTEGER NOT NULL CHECK (seq > 0),
  path TEXT NOT NULL,
  chapter TEXT NOT NULL,                                               -- 章
  chapter_kind TEXT NOT NULL CHECK (chapter_kind IN ('雛形', '判定の基準', '完成例', '対応表', '委任の指示文', '全スキル共通の決まり')),
  reason TEXT NOT NULL CHECK (reason IN ('全スキル共通の決まり', '委任の指示文', '読まない実行がある資料', '真似る完成例', '判断の基準と結果の形')),  -- 外に出す理由
  content TEXT NOT NULL,                                               -- 内容
  steps TEXT NOT NULL,                                                 -- 使う step(文)
  -- 外に出す理由と、章の種類は、決まった組だけ
  CHECK ((reason = '全スキル共通の決まり') = (chapter_kind = '全スキル共通の決まり')), CHECK (reason <> '委任の指示文' OR chapter_kind = '委任の指示文'),
  CHECK (reason <> '判断の基準と結果の形' OR chapter_kind IN ('判定の基準', '雛形')), CHECK ((path = 'references/全スキル共通の決まり.md') = (reason = '全スキル共通の決まり')),
  -- 中身の分からない名前のファイルを止める
  CHECK (path NOT IN ('references/資料.md', 'references/メモ.md', 'references/その他.md', 'references/一時.md', 'references/手順.md', 'references/一覧.md', 'references/まとめ.md') AND path GLOB '*[^0-9]*.md'),
  PRIMARY KEY (skill, seq),
  UNIQUE (skill, path, chapter),
  -- path は、スキルの中のファイルか、共通のファイル(外部キーの代わりは、トリガー sf_common_ref_* と、ビュー sf_script_pointer の決まり)
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (chapter IS NULL OR length(trim(chapter)) > 0), CHECK (content IS NULL OR length(trim(content)) > 0), CHECK (steps IS NULL OR length(trim(steps)) > 0)
) STRICT, WITHOUT ROWID;

-- ======================================================================
-- B. ファイルの中身
-- ======================================================================

-- 中身。1 行が、1 種類の中身(バイトの並び)。同じ中身は 1 行だけで、2 つ以上の部品が、同じ中身の行を指せる(ビュー content_shared が知らせる)。
-- hash が body の SHA-256 であることは、SQLite に SHA-256 の関数がないので、直すコマンドと確かめるコマンドが確かめる。
CREATE TABLE content (
  hash TEXT NOT NULL PRIMARY KEY CHECK (length(hash) = 64 AND hash NOT GLOB '*[^0-9a-f]*'),  -- 中身の SHA-256
  size INTEGER NOT NULL CHECK (size >= 0),
  body BLOB,                                                           -- 中身。画面のファイル(ビュー sf_screen_file)は、置き場では NULL で、中身は列 file のファイルが持つ
  file TEXT CHECK (length(file) > 0 AND file NOT GLOB '/*' AND file NOT GLOB '*..*'),  -- 中身を持つファイルの、置き場の中のパス(保存用/ か 旧/ の下)。直すコマンドが、書き出したファイルを入れ替えるときに書く
  CHECK ((body IS NULL) = (file IS NOT NULL)),                         -- 中身は、DB かファイルの、どちらか 1 か所だけが持つ
  CHECK (body IS NULL OR size = length(body))
) STRICT;  -- 大きい BLOB を持つので、WITHOUT ROWID にしない
-- 中身を読むビュー。中身を読む所は、表 content でなく、このビューを使う。ファイルが持つ中身は、関数 sf_file_body(確かめ/画面のファイル.mjs)が読む。ファイルがないときと、ファイルの SHA-256 が hash と違うときは、関数が投げて、読む文が止まる
CREATE VIEW content_body AS
SELECT hash, size, coalesce(body, sf_file_body(file, hash)) AS body FROM content;

-- 部品。1 行が、名前を持つ 1 つのファイル(スクリプト、リファレンス、形のファイル、テスト、見本など)。
-- owner_skill が NULL の部品は共通で、名前は shared/ で始まる。専用の部品の名前は、持ち主のスキルの名前で始まる(ビュー violation が確かめる。
-- スキルの名前を変えたときに、持ち主の列だけが先に変わるので、CHECK では書けない)。
CREATE TABLE component (
  name TEXT NOT NULL PRIMARY KEY CHECK (name NOT GLOB '/*' AND name NOT GLOB '*..*' AND name NOT GLOB '*\*'),
  owner_skill TEXT REFERENCES skill(name) ON UPDATE CASCADE,
  hash TEXT NOT NULL REFERENCES content(hash),                         -- 役割の違う 2 つの部品が、同じ中身を持てる
  purpose TEXT CHECK (length(trim(purpose)) > 0),                      -- スクリプトの頭の「目的:」
  templated INTEGER NOT NULL DEFAULT 0 CHECK (templated IN (0, 1)),    -- 1: 中身が参照記号(⟦step:名札⟧ など)を持ち、書き出しのときに、スキルごとの step の番号とファイルの名前に置き換える
  CHECK ((owner_skill IS NULL) = (name GLOB 'shared/*'))
) STRICT, WITHOUT ROWID;

-- 部品の中身の参照記号(⟦step:名札⟧、⟦file:パス⟧、⟦name:パス⟧)が指す先の一覧。1 行が、中身の中の 1 か所。
-- 部品の中身は、番号でなく名札とパスを持ち、書き出しのときに、割り当てたスキルごとに、今の番号と名前に置き換える。
-- 共通の部品は、1 つの中身で、スキルごとに違う番号を書き出せる。指す先があるかは、ビュー violation の決まり 24 が確かめる
-- (指す先が、割り当てたスキルごとに違う行なので、外部キーでは書けない)。
-- 共通のファイル。1 行が、共通のフォルダ(スキルのフォルダの隣の「共通/」)に 1 つだけ置く 1 つのファイル。全体で 1 行(zip ごとには持たない)。
-- スキルのフォルダの中のファイル(表 skill_file)とは別に持つ。スキルは、../共通/<パス> で読む。zip に入れる共通のファイルは、その zip のスキルが使う物を、ビュー bundle_common_use が求める
CREATE TABLE sf_common_file (
  path TEXT NOT NULL PRIMARY KEY CHECK (length(path) > 0 AND path NOT GLOB '/*' AND path NOT GLOB '*..*' AND path NOT GLOB '*\*' AND path NOT GLOB '*/'),  -- 共通のフォルダの中のパス。例: scripts/shared/確かめる.mjs
  component TEXT NOT NULL UNIQUE REFERENCES component(name) ON UPDATE CASCADE CHECK (component GLOB 'shared/*')  -- 持ち主のスキルのない部品
) STRICT, WITHOUT ROWID;
-- 指す先は、スキルの中のファイル(target が「ファイル」「ファイルの名前」。key がパス)か、共通のファイル(target が「共通のファイル」。common_path が共通のフォルダの中のパス)の、どちらか片方
CREATE TABLE component_ref (
  component TEXT NOT NULL REFERENCES component(name) ON UPDATE CASCADE ON DELETE CASCADE,
  ref_no INTEGER NOT NULL CHECK (ref_no > 0),
  target TEXT NOT NULL CHECK (target IN ('step', 'ファイル', 'ファイルの名前', '共通のファイル')),
  key TEXT NOT NULL CHECK (length(key) > 0),                           -- step の名札か、スキルのフォルダの中のパス。共通のファイルのときは、共通のフォルダの中のパス
  common_path TEXT REFERENCES sf_common_file(path) ON UPDATE CASCADE,  -- 共通のファイルを名指すときだけ持つ(中身の字「共通/<パス>」から、取り込みが作る。import でない名指し。引数で受ける .sql や .json を含む)
  PRIMARY KEY (component, ref_no),
  CHECK ((target = '共通のファイル') = (common_path IS NOT NULL)),
  CHECK (common_path IS NULL OR common_path = key)
) STRICT, WITHOUT ROWID;
CREATE INDEX component_ref_common_path ON component_ref(common_path);
CREATE INDEX component_ref_key ON component_ref(target, key);
CREATE INDEX component_hash ON component(hash);
-- 同じ名前の部品があるときの INSERT は、置き換えも含めて止める(置き換えは、持ち主を変えるときのトリガーを通らない)
CREATE TRIGGER component_no_replace BEFORE INSERT ON component
WHEN EXISTS (SELECT 1 FROM component WHERE name = NEW.name)
BEGIN SELECT RAISE(ABORT, '同じ名前の部品がある(置き換えはできない)'); END;
-- どの部品も指さなくなった中身は、自動で消す
CREATE TRIGGER component_content_gc_delete AFTER DELETE ON component
WHEN NOT EXISTS (SELECT 1 FROM component WHERE hash = OLD.hash) AND NOT EXISTS (SELECT 1 FROM legacy_file WHERE hash = OLD.hash)
BEGIN DELETE FROM content WHERE hash = OLD.hash; END;
CREATE TRIGGER component_content_gc_update AFTER UPDATE OF hash ON component
WHEN NEW.hash IS NOT OLD.hash AND NOT EXISTS (SELECT 1 FROM component WHERE hash = OLD.hash) AND NOT EXISTS (SELECT 1 FROM legacy_file WHERE hash = OLD.hash)
BEGIN DELETE FROM content WHERE hash = OLD.hash; END;

-- スクリプトの頭の「終了コード:」が宣言する終了コード。
CREATE TABLE component_exit_code (
  component TEXT NOT NULL REFERENCES component(name) ON UPDATE CASCADE ON DELETE CASCADE,
  code INTEGER NOT NULL CHECK (code BETWEEN 0 AND 255),
  PRIMARY KEY (component, code)
) STRICT, WITHOUT ROWID;

-- 部品が、ほかの部品を読む(import、require)。読む先は、スキルの中のファイルの部品(needed)か、共通のファイル(common_path)の、どちらか片方
CREATE TABLE component_need (
  component TEXT NOT NULL REFERENCES component(name) ON UPDATE CASCADE ON DELETE CASCADE,
  needed TEXT REFERENCES component(name) ON UPDATE CASCADE,
  common_path TEXT REFERENCES sf_common_file(path) ON UPDATE CASCADE,
  UNIQUE (component, needed),
  UNIQUE (component, common_path),
  CHECK ((needed IS NULL) <> (common_path IS NULL)),
  CHECK (needed IS NULL OR component <> needed)
) STRICT;
CREATE INDEX component_need_needed ON component_need(needed);
CREATE INDEX component_need_common_path ON component_need(common_path);
-- 向きを一方に保つ: 共通のファイルは、スキルの中のファイルを指さない(読まない、名指さない)。共通のファイルが指せるのは、共通のファイルだけ
CREATE TRIGGER sf_common_need_insert BEFORE INSERT ON component_need
WHEN NEW.needed IS NOT NULL AND EXISTS (SELECT 1 FROM sf_common_file c WHERE c.component = NEW.component)
BEGIN SELECT RAISE(ABORT, '共通のファイルは、スキルの中のファイルを指さない'); END;
CREATE TRIGGER sf_common_need_update BEFORE UPDATE OF component, needed ON component_need
WHEN NEW.needed IS NOT NULL AND EXISTS (SELECT 1 FROM sf_common_file c WHERE c.component = NEW.component)
BEGIN SELECT RAISE(ABORT, '共通のファイルは、スキルの中のファイルを指さない'); END;
CREATE TRIGGER sf_common_ref_insert BEFORE INSERT ON component_ref
WHEN NEW.target IN ('ファイル', 'ファイルの名前') AND EXISTS (SELECT 1 FROM sf_common_file c WHERE c.component = NEW.component)
BEGIN SELECT RAISE(ABORT, '共通のファイルは、スキルの中のファイルを指さない'); END;
CREATE TRIGGER sf_common_ref_update BEFORE UPDATE OF component, target ON component_ref
WHEN NEW.target IN ('ファイル', 'ファイルの名前') AND EXISTS (SELECT 1 FROM sf_common_file c WHERE c.component = NEW.component)
BEGIN SELECT RAISE(ABORT, '共通のファイルは、スキルの中のファイルを指さない'); END;
CREATE TRIGGER sf_common_file_insert BEFORE INSERT ON sf_common_file
WHEN EXISTS (SELECT 1 FROM component_need n WHERE n.component = NEW.component AND n.needed IS NOT NULL) OR EXISTS (SELECT 1 FROM component_ref r WHERE r.component = NEW.component AND r.target IN ('ファイル', 'ファイルの名前'))
BEGIN SELECT RAISE(ABORT, '共通のファイルは、スキルの中のファイルを指さない'); END;
CREATE TRIGGER sf_common_file_update BEFORE UPDATE OF component ON sf_common_file
WHEN EXISTS (SELECT 1 FROM component_need n WHERE n.component = NEW.component AND n.needed IS NOT NULL) OR EXISTS (SELECT 1 FROM component_ref r WHERE r.component = NEW.component AND r.target IN ('ファイル', 'ファイルの名前'))
BEGIN SELECT RAISE(ABORT, '共通のファイルは、スキルの中のファイルを指さない'); END;
-- 共通のファイルの部品は、スキルのフォルダの中には置かない(同じ部品を、2 つの置き方で持たない)
CREATE TRIGGER sf_common_file_not_in_skill BEFORE INSERT ON sf_common_file
WHEN EXISTS (SELECT 1 FROM skill_file f WHERE f.component = NEW.component)
BEGIN SELECT RAISE(ABORT, '共通のファイルの部品は、スキルのフォルダの中に置かない'); END;

-- ファイルの種類。1 行が 1 種類。パスの形(GLOB)で決まり、並び順の小さい種類から当てる(最後の「そのほか」は、どのパスにも当たる)。
CREATE TABLE file_kind (
  name TEXT NOT NULL PRIMARY KEY CHECK (length(trim(name)) > 0),
  seq INTEGER NOT NULL UNIQUE CHECK (seq > 0),
  pattern TEXT NOT NULL CHECK (length(pattern) > 0),                   -- スキルのフォルダの中のパスの形(GLOB)
  dist INTEGER NOT NULL DEFAULT 1 CHECK (dist IN (0, 1)),               -- 配る書き出しと zip に入れるか。0: 入れない(テスト、テストだけが使う部品とデータ、見本を作るスクリプト。DB には持ち、登録のたびに動かす)
  note TEXT NOT NULL,  -- 何のファイルか
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (note IS NULL OR length(trim(note)) > 0)
) STRICT, WITHOUT ROWID;
INSERT INTO file_kind(seq, name, pattern, note) VALUES
  (1, 'SKILL.md', 'SKILL.md', 'スキルの本文'),
  (2, '流れ.md', 'assets/手順の進め方/流れ.md', 'SKILL.md の外に書く step'),
  (3, '合格の条件.md', 'assets/合格の条件.md', 'phase ごとの合格の条件'),
  (4, '構成.md', 'assets/guide/構成.md', '案内(guide.html)の元になる表'),
  (5, '認定.json', 'assets/guide/認定.json', '3 つのマーク。ビュー sf_check_state から作る'),
  (6, 'guide.html', 'guide.html', '使う人への案内'),
  (7, '最終出力の検査', 'scripts/check-final-outputs.mjs', '最終出力の表を確かめるスクリプト'),
  (8, '前提ツールの検査', 'scripts/check-tools.mjs', 'スキルごとのツールがあるかを確かめるスクリプト'),
  (9, '見本を作るスクリプト', 'scripts/make-sample.mjs', '見本を作るコマンドのスクリプト'),
  (10, '段を実行するスクリプト', 'scripts/run.mjs', 'チェックポイントの型の、段を実行するスクリプト'),
  (11, '全スキル共通の決まり', 'references/全スキル共通の決まり.md', 'どのスキルも読む決まり'),
  (12, 'e2e の置き場の一覧', 'assets/e2e-layout.json', 'e2e/ のフォルダの置き場の一覧'),
  (13, 'テスト', 'scripts/tests/*', 'スクリプトのテストと、その題材'),
  (14, 'スクリプト', 'scripts/*', 'そのほかのスクリプト'),
  (15, 'リファレンス', 'references/*', 'そのほかのリファレンス'),
  (16, '見本', 'samples/*', '出力の見本'),
  (17, '形のファイル', 'assets/*', '形のファイルと、そのほかの assets'),
  (18, 'ライセンス', 'LICEN[SC]E*', 'ライセンスの文書'),
  (19, '著作権の文書', 'COPYING*', '著作権の文書'),
  (20, 'そのほか', '*', 'どの種類にも当たらないファイル。雛形の型のスキルは、持てない');

-- 必ず要るファイルの種類。1 行が、スキルの形と、種類と、要る条件の組。条件は、DB の行から決まるものだけを書ける。
CREATE TABLE file_need (
  form TEXT NOT NULL CHECK (form IN ('phase と step', 'チェックポイント', 'そのほか')),
  kind TEXT NOT NULL REFERENCES file_kind(name) ON UPDATE CASCADE,
  cond TEXT NOT NULL CHECK (cond IN ('いつも', '流れ.md に書く step がある', 'スキルごとのツールがある', '見本を作るコマンドがある', '段がある')),
  PRIMARY KEY (form, kind)
) STRICT, WITHOUT ROWID;
CREATE INDEX file_need_kind ON file_need(kind);
INSERT INTO file_need(form, kind, cond) VALUES
  ('phase と step', 'SKILL.md', 'いつも'), ('phase と step', '合格の条件.md', 'いつも'), ('phase と step', '構成.md', 'いつも'), ('phase と step', 'guide.html', 'いつも'),
  ('phase と step', '最終出力の検査', 'いつも'), ('phase と step', '全スキル共通の決まり', 'いつも'), ('phase と step', 'テスト', 'いつも'), ('phase と step', '見本', 'いつも'),
  ('phase と step', '流れ.md', '流れ.md に書く step がある'), ('phase と step', '前提ツールの検査', 'スキルごとのツールがある'), ('phase と step', '見本を作るスクリプト', '見本を作るコマンドがある'),
  ('チェックポイント', 'SKILL.md', 'いつも'), ('チェックポイント', '段を実行するスクリプト', '段がある'), ('チェックポイント', '前提ツールの検査', 'スキルごとのツールがある'),
  ('そのほか', 'SKILL.md', 'いつも');

-- スキルのフォルダの中の 1 つのファイル。部品の割り当てか、DB から組み立てるファイル(SKILL.md、流れ.md、合格の条件.md、構成.md)か、書き出しのあとにほかのスクリプトが作るファイル(guide.html)。
CREATE TABLE skill_file (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,
  path TEXT NOT NULL CHECK (length(path) > 0 AND path NOT GLOB '/*' AND path NOT GLOB '*..*' AND path NOT GLOB '*\*' AND path NOT GLOB '*/'),
  source TEXT NOT NULL CHECK (source IN ('部品', '組み立て', 'ほかのスクリプトが作る')),  -- 「ほかのスクリプトが作る」は、書き出しのあとに generate-guide.mjs が作る guide.html
  component TEXT REFERENCES component(name) ON UPDATE CASCADE,
  kind TEXT NOT NULL DEFAULT 'そのほか' REFERENCES file_kind(name) ON UPDATE CASCADE,  -- ファイルの種類。パスの形から、トリガーが決める(人は書かない)
  PRIMARY KEY (skill, path),
  CHECK ((source = '部品') = (component IS NOT NULL)),
  CHECK (source <> '組み立て' OR path IN ('SKILL.md', 'assets/手順の進め方/流れ.md', 'assets/合格の条件.md', 'assets/guide/構成.md', 'assets/guide/認定.json')),  -- 認定.json は、ビュー sf_check_state から書き出す。マークが 3 つとも未確認のときは、ファイルを書き出さない
  CHECK (source <> 'ほかのスクリプトが作る' OR path = 'guide.html')
) STRICT, WITHOUT ROWID;
-- テストと、見本を作るスクリプト(スキルの作り手だけが、samples/ を作り直すために使う)と、構成.md(guide.html を作るスクリプトの入力。使うときの step は読まない)は、配らない(配る書き出しと zip に入れない)
UPDATE file_kind SET dist = 0 WHERE name IN ('テスト', '見本を作るスクリプト', '構成.md');
-- どのスキルも使わないが、消さずに残す共通のファイル。1 行に 1 つ、パスをそのまま(GLOB の字を使わずに)書く。配る書き出しと zip に入れない。違反の一覧と、確かめるコマンドの一覧には出る。番号は「そのほか」(*)より後ろなので、スキルの中のファイルの種類にはならない
INSERT INTO file_kind(seq, name, pattern, dist, note) VALUES
  (21, '使わない共通のファイル: 同じ中身.sql', 'scripts/shared/まとめ.sql/同じ中身.sql', 0, '書いた先のファイルが、書く中身と同じ字かを確かめる決まり。読むのは、共有の側のテストだけ');
-- 配るファイル。1 行が、配る書き出しと zip に入れる 1 つのファイル。配らない種類(表 file_kind の dist が 0。テスト、見本を作るスクリプト、構成.md)のファイルを除く
CREATE VIEW sf_dist_file AS
SELECT f.skill, f.path, f.source, f.component, f.kind FROM skill_file f JOIN file_kind k ON k.name = f.kind WHERE k.dist = 1;
CREATE INDEX skill_file_component ON skill_file(component);
-- 作る流れ 1-5: 作る途中の文書は、作業のフォルダに残し、スキルのファイルにしない。見るのは、スキルのフォルダの直下だけ(samples/ の下の同じ名前は、見本なので通す)。旧のスキルの取り込みの間(表 legacy_load に行がある間)も断る
CREATE TRIGGER skill_file_work_doc_insert BEFORE INSERT ON skill_file
WHEN NEW.path IN ('要件定義書.md', '聞き取りの記録.md', '分割設計書.md', '構成の案.md', '依頼の一覧.md', 'テスト計画書.md', '判定の記録.md') OR NEW.path GLOB 'tests/*' OR NEW.path GLOB 'テストの見本/*'
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 作る途中の文書(要件定義書、分割設計書、構成の案、依頼の一覧、直下の tests/ など)は、スキルのファイルにせず、作業のフォルダに残す'); END;
CREATE TRIGGER skill_file_work_doc_path BEFORE UPDATE OF path ON skill_file
WHEN NEW.path IN ('要件定義書.md', '聞き取りの記録.md', '分割設計書.md', '構成の案.md', '依頼の一覧.md', 'テスト計画書.md', '判定の記録.md') OR NEW.path GLOB 'tests/*' OR NEW.path GLOB 'テストの見本/*'
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 作る途中の文書(要件定義書、分割設計書、構成の案、依頼の一覧、直下の tests/ など)は、スキルのファイルにせず、作業のフォルダに残す'); END;
CREATE INDEX skill_file_kind ON skill_file(kind, skill);
-- ファイルの種類は、パスの形が当たる種類のうち、並び順が一番小さい種類。行を入れたときと、パスを変えたときに、トリガーが決め直す
CREATE TRIGGER skill_file_kind_insert AFTER INSERT ON skill_file
BEGIN UPDATE skill_file SET kind = (SELECT name FROM file_kind WHERE NEW.path GLOB pattern ORDER BY seq LIMIT 1) WHERE skill = NEW.skill AND path = NEW.path; END;
CREATE TRIGGER skill_file_kind_path AFTER UPDATE OF path ON skill_file
BEGIN UPDATE skill_file SET kind = (SELECT name FROM file_kind WHERE NEW.path GLOB pattern ORDER BY seq LIMIT 1) WHERE skill = NEW.skill AND path = NEW.path; END;
CREATE TRIGGER skill_file_kind_fixed BEFORE UPDATE OF kind ON skill_file
WHEN NEW.kind IS NOT (SELECT name FROM file_kind WHERE NEW.path GLOB pattern ORDER BY seq LIMIT 1)
BEGIN SELECT RAISE(ABORT, 'ファイルの種類は、パスの形で決まる(書き換えられない)'); END;

-- 必ず要る種類のファイルを、持たなくてよいスキルと、その理由。
CREATE TABLE skill_file_waiver (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,
  kind TEXT NOT NULL REFERENCES file_kind(name) ON UPDATE CASCADE,
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  PRIMARY KEY (skill, kind)
) STRICT, WITHOUT ROWID;

-- 前提のツールの、系(版の最初の数字)ごとの下限の版。1 行が、1 つの系。例: node の 23 系は 23.5.0 以上。表 tool の下限の版(min_version)を持つツールだけが、行を持てる
CREATE TABLE sf_tool_min_series (
  tool TEXT NOT NULL REFERENCES tool(name) ON UPDATE CASCADE ON DELETE CASCADE,
  major INTEGER NOT NULL CHECK (major > 0),
  min_version TEXT NOT NULL CHECK (min_version GLOB '[0-9]*.[0-9]*.[0-9]*' AND min_version NOT GLOB '*[^0-9.]*' AND length(min_version) - length(replace(min_version, '.', '')) = 2 AND min_version GLOB major || '.*'),  -- その系の中の版だけ
  PRIMARY KEY (tool, major)
) STRICT, WITHOUT ROWID;
CREATE TRIGGER sf_tool_min_series_base BEFORE INSERT ON sf_tool_min_series WHEN (SELECT t.min_version FROM tool t WHERE t.name = NEW.tool) IS NULL
BEGIN SELECT RAISE(ABORT, '系ごとの下限の版は、下限の版を持つツールだけが持てる'); END;
CREATE TRIGGER sf_tool_min_series_keep BEFORE UPDATE OF min_version ON tool WHEN NEW.min_version IS NULL AND EXISTS (SELECT 1 FROM sf_tool_min_series s WHERE s.tool = OLD.name)
BEGIN SELECT RAISE(ABORT, '系ごとの下限の版があるツールは、下限の版を消せない'); END;
-- 前提ツールの表の、列「版」に出す文。1 行が、下限の版を持つ 1 つのツール。例: 22.13.0 以上(23 系は 23.5.0 以上)
CREATE VIEW sf_tool_version_text AS
SELECT t.name AS tool, t.min_version || ' 以上' || coalesce('(' || (SELECT group_concat(x.line, '、') FROM (SELECT s.major || ' 系は ' || s.min_version || ' 以上' AS line FROM sf_tool_min_series s WHERE s.tool = t.name ORDER BY s.major) x) || ')', '') AS text
FROM tool t WHERE t.min_version IS NOT NULL;
-- スクリプトが使うツール。1 行が、スクリプトの部品と、ツールの組。version_range は、必要な版の範囲(前提のツールの版の条件。例: node の「>=20.12.0 <21.0.0 || >=21.7.0」)。
-- スキルごとのツールの版は、表 tool の 1 か所が決めるので、version_range は NULL にする。
CREATE TABLE component_tool (
  component TEXT NOT NULL REFERENCES component(name) ON UPDATE CASCADE ON DELETE CASCADE,
  tool TEXT NOT NULL REFERENCES tool(name) ON UPDATE CASCADE,
  version_range TEXT CHECK (version_range IS NULL OR (length(trim(version_range)) > 0 AND version_range GLOB '[<>=]*[0-9]*' AND version_range NOT GLOB '*[^0-9.<>=| ]*')),
  PRIMARY KEY (component, tool)
) STRICT, WITHOUT ROWID;
CREATE INDEX component_tool_tool ON component_tool(tool);
-- スクリプトが使うツール(表 component_tool)を、スキルのファイルごとに展開した行。トリガーが自動で作る。外部キー(skill、tool)が、使うツールの行を持たないスキルへの割り当てと、使うツールの行を消す直しを止める。
CREATE TABLE skill_file_tool (
  skill TEXT NOT NULL, path TEXT NOT NULL, component TEXT NOT NULL, tool TEXT NOT NULL,
  PRIMARY KEY (skill, path, tool),
  FOREIGN KEY (skill, path) REFERENCES skill_file(skill, path) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (component, tool) REFERENCES component_tool(component, tool) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, tool) REFERENCES skill_tool(skill, tool) ON UPDATE CASCADE DEFERRABLE INITIALLY DEFERRED
) STRICT, WITHOUT ROWID;
CREATE TRIGGER skill_file_tool_by_file AFTER INSERT ON skill_file WHEN NEW.component IS NOT NULL
BEGIN INSERT INTO skill_file_tool(skill, path, component, tool) SELECT NEW.skill, NEW.path, NEW.component, c.tool FROM component_tool c WHERE c.component = NEW.component; END;
CREATE TRIGGER skill_file_tool_by_tool AFTER INSERT ON component_tool
BEGIN INSERT INTO skill_file_tool(skill, path, component, tool) SELECT f.skill, f.path, NEW.component, NEW.tool FROM skill_file f WHERE f.component = NEW.component; END;
-- ファイルの部品を差し替えたときは、前の部品の行を消して、新しい部品の行を作る
CREATE TRIGGER skill_file_tool_swap AFTER UPDATE OF component ON skill_file WHEN NEW.component IS NOT OLD.component
BEGIN
  DELETE FROM skill_file_tool WHERE skill = NEW.skill AND path = NEW.path AND component IS NOT NEW.component;
  INSERT INTO skill_file_tool(skill, path, component, tool) SELECT NEW.skill, NEW.path, NEW.component, c.tool FROM component_tool c
   WHERE c.component = NEW.component AND NOT EXISTS (SELECT 1 FROM skill_file_tool x WHERE x.skill = NEW.skill AND x.path = NEW.path AND x.tool = c.tool);
END;
CREATE TRIGGER skill_file_tool_keep BEFORE DELETE ON skill_file_tool
WHEN EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = OLD.skill AND f.path = OLD.path AND f.component = OLD.component) AND EXISTS (SELECT 1 FROM component_tool c WHERE c.component = OLD.component AND c.tool = OLD.tool)
BEGIN SELECT RAISE(ABORT, '使うツールの行は、自動で作る行なので、消せない'); END;

-- 専用の部品は、持ち主のスキルにだけ割り当てられる
CREATE TRIGGER skill_file_owner_insert BEFORE INSERT ON skill_file
WHEN NEW.component IS NOT NULL AND EXISTS (SELECT 1 FROM component c WHERE c.name = NEW.component AND c.owner_skill IS NOT NULL AND c.owner_skill <> NEW.skill
  AND EXISTS (SELECT 1 FROM skill k WHERE k.name = c.owner_skill))  -- 持ち主の名前が一覧にないのは、スキルの名前の変更の途中
BEGIN SELECT RAISE(ABORT, '専用の部品は、持ち主のスキルにだけ割り当てられる'); END;
CREATE TRIGGER skill_file_owner_update BEFORE UPDATE OF skill, component ON skill_file
WHEN NEW.component IS NOT NULL AND EXISTS (SELECT 1 FROM component c WHERE c.name = NEW.component AND c.owner_skill IS NOT NULL AND c.owner_skill <> NEW.skill
  AND EXISTS (SELECT 1 FROM skill k WHERE k.name = c.owner_skill))  -- 持ち主の名前が一覧にないのは、スキルの名前の変更の途中
BEGIN SELECT RAISE(ABORT, '専用の部品は、持ち主のスキルにだけ割り当てられる'); END;
-- 部品の持ち主を変えるときも、上の 2 つと下の決まりを守る。スキルの名前の変更の途中(割り当ての行のスキルが、もう一覧にない名前)は通す
CREATE TRIGGER component_owner_update BEFORE UPDATE OF owner_skill ON component
WHEN NEW.owner_skill IS NOT OLD.owner_skill AND (
  (NEW.owner_skill IS NOT NULL AND EXISTS (SELECT 1 FROM skill_file f WHERE f.component = OLD.name AND f.skill <> NEW.owner_skill AND EXISTS (SELECT 1 FROM skill k WHERE k.name = f.skill)))
  OR (NEW.owner_skill IS NOT NULL AND OLD.owner_skill IS NULL AND EXISTS (SELECT 1 FROM component_need n JOIN component c ON c.name = n.component WHERE n.needed = OLD.name AND c.owner_skill IS NULL))
  OR (NEW.owner_skill IS NULL AND EXISTS (SELECT 1 FROM component_need n JOIN component c ON c.name = n.needed WHERE n.component = OLD.name AND c.owner_skill IS NOT NULL)))
BEGIN SELECT RAISE(ABORT, '部品の持ち主を変えると、割り当てか、読む関係が決まりに反する'); END;
-- 共通の部品は、専用の部品を読まない(共通の部品を、持ち主でないスキルに置くと、読む相手がなくなるため)
CREATE TRIGGER component_need_shared_insert BEFORE INSERT ON component_need
WHEN (SELECT owner_skill FROM component WHERE name = NEW.component) IS NULL
 AND (SELECT owner_skill FROM component WHERE name = NEW.needed) IS NOT NULL
BEGIN SELECT RAISE(ABORT, '共通の部品は、専用の部品を読まない'); END;
CREATE TRIGGER component_need_shared_update BEFORE UPDATE OF component, needed ON component_need
WHEN (NEW.component IS NOT OLD.component OR NEW.needed IS NOT OLD.needed)
 AND (SELECT owner_skill FROM component WHERE name = NEW.component) IS NULL
 AND (SELECT owner_skill FROM component WHERE name = NEW.needed) IS NOT NULL
 AND EXISTS (SELECT 1 FROM component WHERE name = NEW.component) AND EXISTS (SELECT 1 FROM component WHERE name = NEW.needed)
BEGIN SELECT RAISE(ABORT, '共通の部品は、専用の部品を読まない'); END;

-- 文の中の ⟦番号⟧ が指す先。1 行が、文の中の 1 か所。
-- owner_step_key は、その文を持つ step(全体の決まりや表の中の文は NULL)。
-- 指す先は、同じスキルの step、同じスキルのファイル、共通のファイル、同じスキルの段、ほかのスキルの step のどれか 1 つ。
CREATE TABLE ref (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,
  ref_no INTEGER NOT NULL CHECK (ref_no > 0),
  owner_step_key TEXT,
  target TEXT NOT NULL CHECK (target IN ('step', 'ファイル', 'ファイルの名前', '共通のファイル', '段', 'ほかのスキルの step')),  -- 「共通のファイル」は、文に「共通/<パス>」と出す。 「ファイルの名前」は、パスのうち、フォルダを除いた名前だけを文に出す
  target_step_key TEXT,
  target_path TEXT,
  target_stage_key TEXT,
  other_skill TEXT,
  other_step_key TEXT,
  target_common_path TEXT REFERENCES sf_common_file(path) ON UPDATE CASCADE,  -- 共通のファイルを指すときだけ持つ。共通のフォルダの中のパス
  PRIMARY KEY (skill, ref_no),
  FOREIGN KEY (skill, owner_step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, target_step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE,
  FOREIGN KEY (skill, target_path) REFERENCES skill_file(skill, path) ON UPDATE CASCADE,
  FOREIGN KEY (skill, target_stage_key) REFERENCES stage(skill, stage_key) ON UPDATE CASCADE,
  FOREIGN KEY (other_skill, other_step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE,
  CHECK ((target = 'step') = (target_step_key IS NOT NULL)),
  CHECK ((target IN ('ファイル', 'ファイルの名前')) = (target_path IS NOT NULL)),
  CHECK ((target = '共通のファイル') = (target_common_path IS NOT NULL)),
  CHECK ((target = '段') = (target_stage_key IS NOT NULL)),
  CHECK ((target = 'ほかのスキルの step') = (other_skill IS NOT NULL)),
  CHECK ((other_skill IS NULL) = (other_step_key IS NULL))
) STRICT, WITHOUT ROWID;
CREATE INDEX ref_target_step ON ref(skill, target_step_key);
CREATE INDEX ref_target_path ON ref(skill, target_path);
CREATE INDEX ref_target_common_path ON ref(target_common_path);
CREATE INDEX ref_other_step ON ref(other_skill, other_step_key);

-- ======================================================================
-- C. スキルの間の依存と、目的ごとの zip
-- ======================================================================

-- スキルが、ほかのスキルを使う。
CREATE TABLE skill_need (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,
  needed TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE,
  required INTEGER NOT NULL CHECK (required IN (0, 1)),                -- 1: ないと動かない。0: あれば使う
  note TEXT,
  PRIMARY KEY (skill, needed),
  CHECK (skill <> needed),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (note IS NULL OR length(trim(note)) > 0)
) STRICT, WITHOUT ROWID;

-- 目的ごとの zip。
CREATE TABLE bundle (
  name TEXT NOT NULL PRIMARY KEY CHECK (name GLOB '[a-z]*' AND name NOT GLOB '*[^a-z0-9-]*'),
  goal TEXT NOT NULL UNIQUE CHECK (length(trim(goal)) > 0)             -- 目的の名前
) STRICT, WITHOUT ROWID;

-- zip に、目的の流れとして入れるスキル。依存のスキルは、ビュー bundle_skill_all が足す。
CREATE TABLE bundle_skill (
  bundle TEXT NOT NULL REFERENCES bundle(name) ON UPDATE CASCADE ON DELETE CASCADE,
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE,
  seq INTEGER NOT NULL,
  PRIMARY KEY (bundle, skill),
  UNIQUE (bundle, seq)
) STRICT, WITHOUT ROWID;

-- 廃止したスキルは、zip に入れられない
CREATE TRIGGER bundle_skill_active BEFORE INSERT ON bundle_skill
WHEN (SELECT status FROM skill WHERE name = NEW.skill) = '廃止'
BEGIN SELECT RAISE(ABORT, '廃止したスキルは、zip に入れられない'); END;
CREATE TRIGGER bundle_skill_active_update BEFORE UPDATE OF skill ON bundle_skill
WHEN NEW.skill IS NOT OLD.skill AND (SELECT status FROM skill WHERE name = NEW.skill) = '廃止'
BEGIN SELECT RAISE(ABORT, '廃止したスキルは、zip に入れられない'); END;
-- 現役のスキルは、廃止したスキルを「必ず使う」と登録できない
CREATE TRIGGER skill_need_active_insert BEFORE INSERT ON skill_need
WHEN NEW.required = 1 AND (SELECT status FROM skill WHERE name = NEW.needed) = '廃止' AND (SELECT status FROM skill WHERE name = NEW.skill) = '現役'
BEGIN SELECT RAISE(ABORT, '現役のスキルは、廃止したスキルを必ず使うと登録できない'); END;
CREATE TRIGGER skill_need_active_update BEFORE UPDATE OF skill, needed, required ON skill_need
WHEN (NEW.skill IS NOT OLD.skill OR NEW.needed IS NOT OLD.needed OR NEW.required IS NOT OLD.required)
 AND NEW.required = 1 AND (SELECT status FROM skill WHERE name = NEW.needed) = '廃止' AND (SELECT status FROM skill WHERE name = NEW.skill) = '現役'
BEGIN SELECT RAISE(ABORT, '現役のスキルは、廃止したスキルを必ず使うと登録できない'); END;
-- 廃止したスキルを必ず使うスキルは、現役に戻せない(廃止どうしで登録してから、使う側だけを現役に戻す抜け道を止める)
CREATE TRIGGER skill_revive BEFORE UPDATE OF status ON skill
WHEN NEW.status = '現役' AND OLD.status = '廃止' AND EXISTS (SELECT 1 FROM skill_need n JOIN skill s ON s.name = n.needed WHERE n.skill = NEW.name AND n.required = 1 AND s.status = '廃止')
BEGIN SELECT RAISE(ABORT, '廃止したスキルを必ず使うスキルは、現役に戻せない'); END;
-- zip に入れたスキルと、ほかのスキルが必ず使うスキルは、廃止にできない
CREATE TRIGGER skill_retire BEFORE UPDATE OF status ON skill
WHEN NEW.status = '廃止' AND OLD.status IS NOT '廃止' AND (EXISTS (SELECT 1 FROM bundle_skill WHERE skill = NEW.name)
  OR EXISTS (SELECT 1 FROM skill_need n JOIN skill s ON s.name = n.skill WHERE n.needed = NEW.name AND n.required = 1 AND s.status = '現役'))
BEGIN SELECT RAISE(ABORT, 'zip に入れたか、ほかのスキルが必ず使うスキルは、廃止にできない'); END;

-- ======================================================================
-- D. 検査の履歴
-- ======================================================================

-- スキルの版。1 行が、スキルの中身が変わった 1 回。追加だけができる。
-- 直すコマンドが、書き出すファイルから中身の値を計算し、前の版と違うスキルに、1 行を追加する。共通の部品を直したときは、それを使うすべてのスキルに追加する。
-- 中身の値は、今の tools/catalog/content-hash.mjs と同じ範囲(guide.html と assets/guide/認定.json を除く全ファイル)の SHA-256 の先頭 12 文字。
-- 過去の版の本文は、DB に写さない。git のコミットからたどる。
CREATE TABLE skill_version (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE,
  version INTEGER NOT NULL CHECK (version > 0),                        -- 1 から、1 ずつ増える(トリガーが確かめる)
  content_hash TEXT NOT NULL CHECK (length(content_hash) = 12 AND content_hash NOT GLOB '*[^0-9a-f]*'),
  made_at TEXT NOT NULL CHECK (made_at GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]-[0-2][0-9][0-5][0-9]' AND strftime('%Y-%m-%d-%H%M', substr(made_at, 1, 10) || ' ' || substr(made_at, 12, 2) || ':' || substr(made_at, 14, 2)) IS made_at),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),               -- 変えた理由
  PRIMARY KEY (skill, version),
  UNIQUE (skill, version, content_hash)
) STRICT, WITHOUT ROWID;
CREATE INDEX skill_version_hash ON skill_version(skill, content_hash);
CREATE TRIGGER skill_version_next BEFORE INSERT ON skill_version
WHEN NEW.version IS NOT (SELECT coalesce(max(version), 0) + 1 FROM skill_version WHERE skill = NEW.skill)
BEGIN SELECT RAISE(ABORT, 'スキルの版の番号は、前の版の次の番号だけを登録できる'); END;
CREATE TRIGGER skill_version_changed BEFORE INSERT ON skill_version
WHEN NEW.content_hash IS (SELECT content_hash FROM skill_version WHERE skill = NEW.skill ORDER BY version DESC LIMIT 1)
BEGIN SELECT RAISE(ABORT, '中身の値が前の版と同じなので、新しい版にならない'); END;
CREATE TRIGGER skill_version_no_update BEFORE UPDATE ON skill_version
WHEN (NEW.skill IS NOT OLD.skill AND EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) OR NEW.version IS NOT OLD.version OR NEW.content_hash IS NOT OLD.content_hash OR NEW.made_at IS NOT OLD.made_at OR NEW.reason IS NOT OLD.reason
BEGIN SELECT RAISE(ABORT, 'スキルの版は、書き換えられない'); END;
CREATE TRIGGER skill_version_no_delete BEFORE DELETE ON skill_version
BEGIN SELECT RAISE(ABORT, 'スキルの版は、消せない'); END;

-- 1 行が、1 本のスキルへの 1 回の検査。追加だけができる。
CREATE TABLE sf_check (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE,
  -- 検査の日時。今の履歴は分まで(YYYY-MM-DD-HHMM)、これから登録する検査は秒まで(YYYY-MM-DD-HHMMSS)。1 分の中で、検査を続けて登録できる
  -- 実際にある日時だけ(2026-19-39-2959 や 2026-02-30 を通さない)。日時に直して、同じ文字に戻ることを確かめる
  ran_at TEXT NOT NULL CHECK ((ran_at GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]-[0-2][0-9][0-5][0-9]'
      AND strftime('%Y-%m-%d-%H%M', substr(ran_at, 1, 10) || ' ' || substr(ran_at, 12, 2) || ':' || substr(ran_at, 14, 2)) IS ran_at)
    OR (ran_at GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]-[0-2][0-9][0-5][0-9][0-5][0-9]'
      AND strftime('%Y-%m-%d-%H%M%S', substr(ran_at, 1, 10) || ' ' || substr(ran_at, 12, 2) || ':' || substr(ran_at, 14, 2) || ':' || substr(ran_at, 16, 2)) IS ran_at)),
  kind TEXT NOT NULL CHECK (kind IN ('突き合わせ', '危険', 'テスト', '安全性', '品質')),
  content_hash TEXT CHECK (length(content_hash) IN (12, 64) AND content_hash NOT GLOB '*[^0-9a-f]*'),  -- 検査したときの、スキルの一式の中身の値(今のスクリプトは 12 字)
  result TEXT NOT NULL CHECK (result IN ('合格', '不合格')),
  passed INTEGER NOT NULL CHECK (passed >= 0),
  failed INTEGER NOT NULL CHECK (failed >= 0),
  undecided INTEGER NOT NULL CHECK (undecided >= 0),
  skipped INTEGER NOT NULL CHECK (skipped >= 0),
  record TEXT,                                                         -- 原文のフォルダ
  version INTEGER,                                                     -- 検査した中身の版。中身の値を持たない古い履歴と、どの版の中身でもない履歴は NULL
  PRIMARY KEY (skill, ran_at, kind),
  UNIQUE (skill, ran_at, kind, result),
  FOREIGN KEY (skill, version, content_hash) REFERENCES skill_version(skill, version, content_hash) ON UPDATE CASCADE,  -- 検査の中身の値は、その版の中身の値と同じ
  CHECK (version IS NULL OR content_hash IS NOT NULL),
  CHECK ((result = '合格') = (failed = 0 AND undecided = 0)),  -- 合格の検査は、不合格の件と、判定できない件を持たない。不合格の検査は、どちらかを 1 件以上持つ(今の履歴 898 件に、合わない行はない)
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (record IS NULL OR length(trim(record)) > 0)
) STRICT, WITHOUT ROWID;

-- テストの検査だけが持つ数。
CREATE TABLE sf_check_test (
  skill TEXT NOT NULL,
  ran_at TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'テスト' CHECK (kind = 'テスト'),
  whole_scope INTEGER NOT NULL CHECK (whole_scope IN (0, 1)),
  conditions_scope INTEGER NOT NULL CHECK (conditions_scope >= 0),
  conditions_passed INTEGER NOT NULL CHECK (conditions_passed >= 0),
  conditions_outside INTEGER NOT NULL CHECK (conditions_outside >= 0),
  completed_runs INTEGER NOT NULL CHECK (completed_runs >= 0),
  PRIMARY KEY (skill, ran_at),
  FOREIGN KEY (skill, ran_at, kind) REFERENCES sf_check(skill, ran_at, kind) ON UPDATE CASCADE,
  CHECK (conditions_passed <= conditions_scope)
) STRICT, WITHOUT ROWID;

-- 合格しなかったケースと指摘。結果が「不合格」の検査だけが持つ(今の履歴 3,767 行は、どれも不合格の検査の行)。
CREATE TABLE sf_check_problem (
  skill TEXT NOT NULL,
  ran_at TEXT NOT NULL,
  kind TEXT NOT NULL,
  check_result TEXT NOT NULL DEFAULT '不合格' CHECK (check_result = '不合格'),
  case_no TEXT NOT NULL CHECK (length(case_no) > 0),
  result TEXT NOT NULL CHECK (result IN ('不合格', '判定できない', '指摘')),
  reason TEXT NOT NULL,
  PRIMARY KEY (skill, ran_at, kind, case_no),
  FOREIGN KEY (skill, ran_at, kind, check_result) REFERENCES sf_check(skill, ran_at, kind, result) ON UPDATE CASCADE,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (reason IS NULL OR length(trim(reason)) > 0)
) STRICT, WITHOUT ROWID;

-- 同じ主キーの行があるときの INSERT は、置き換え(INSERT OR REPLACE)も含めて止める。
-- recursive_triggers が OFF の接続では、REPLACE が古い行を消すときに、DELETE のトリガーが動かないためである。
CREATE TRIGGER sf_check_no_replace BEFORE INSERT ON sf_check
WHEN EXISTS (SELECT 1 FROM sf_check WHERE skill = NEW.skill AND ran_at = NEW.ran_at AND kind = NEW.kind)
BEGIN SELECT RAISE(ABORT, '検査の履歴は、置き換えられない(同じスキル、日時、種類の行がある)'); END;
CREATE TRIGGER sf_check_problem_no_replace BEFORE INSERT ON sf_check_problem
WHEN EXISTS (SELECT 1 FROM sf_check_problem WHERE skill = NEW.skill AND ran_at = NEW.ran_at AND kind = NEW.kind AND case_no = NEW.case_no)
BEGIN SELECT RAISE(ABORT, '検査の履歴は、置き換えられない(同じ指摘の行がある)'); END;
CREATE TRIGGER sf_check_test_no_replace BEFORE INSERT ON sf_check_test
WHEN EXISTS (SELECT 1 FROM sf_check_test WHERE skill = NEW.skill AND ran_at = NEW.ran_at)
BEGIN SELECT RAISE(ABORT, '検査の履歴は、置き換えられない(同じテストの数の行がある)'); END;
-- どれかの版の中身の値を持つ検査は、版を書く(版を書かない行は、ビュー sf_check_state には出るが、どの版の検査かを外部キーでたどれない)
CREATE TRIGGER sf_check_version BEFORE INSERT ON sf_check
WHEN NEW.version IS NULL AND NEW.content_hash IS NOT NULL AND EXISTS (SELECT 1 FROM skill_version v WHERE v.skill = NEW.skill AND v.content_hash = NEW.content_hash)
BEGIN SELECT RAISE(ABORT, 'スキルの版の中身の値を持つ検査は、版の番号を書く'); END;
-- スキルの名前を変えたときの、名前の列の付け替えだけは通す。前の名前のスキルがまだあるときの付け替え(履歴を、ほかのスキルに移す)は止める
CREATE TRIGGER sf_check_no_update BEFORE UPDATE ON sf_check
WHEN (NEW.skill IS NOT OLD.skill AND EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) OR NEW.ran_at IS NOT OLD.ran_at OR NEW.kind IS NOT OLD.kind OR NEW.content_hash IS NOT OLD.content_hash OR NEW.result IS NOT OLD.result OR NEW.passed IS NOT OLD.passed
  OR NEW.failed IS NOT OLD.failed OR NEW.undecided IS NOT OLD.undecided OR NEW.skipped IS NOT OLD.skipped OR NEW.record IS NOT OLD.record OR NEW.version IS NOT OLD.version
BEGIN SELECT RAISE(ABORT, '検査の履歴は、書き換えられない'); END;
CREATE TRIGGER sf_check_no_delete BEFORE DELETE ON sf_check
BEGIN SELECT RAISE(ABORT, '検査の履歴は、消せない'); END;
CREATE TRIGGER sf_check_problem_no_update BEFORE UPDATE ON sf_check_problem
WHEN (NEW.skill IS NOT OLD.skill AND EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) OR NEW.check_result IS NOT OLD.check_result OR NEW.ran_at IS NOT OLD.ran_at OR NEW.kind IS NOT OLD.kind OR NEW.case_no IS NOT OLD.case_no OR NEW.result IS NOT OLD.result OR NEW.reason IS NOT OLD.reason
BEGIN SELECT RAISE(ABORT, '検査の履歴は、書き換えられない'); END;
CREATE TRIGGER sf_check_problem_no_delete BEFORE DELETE ON sf_check_problem
BEGIN SELECT RAISE(ABORT, '検査の履歴は、消せない'); END;
CREATE TRIGGER sf_check_test_no_update BEFORE UPDATE ON sf_check_test
WHEN (NEW.skill IS NOT OLD.skill AND EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) OR NEW.kind IS NOT OLD.kind OR NEW.ran_at IS NOT OLD.ran_at OR NEW.whole_scope IS NOT OLD.whole_scope OR NEW.conditions_scope IS NOT OLD.conditions_scope OR NEW.conditions_passed IS NOT OLD.conditions_passed
  OR NEW.conditions_outside IS NOT OLD.conditions_outside OR NEW.completed_runs IS NOT OLD.completed_runs
BEGIN SELECT RAISE(ABORT, '検査の履歴は、書き換えられない'); END;
CREATE TRIGGER sf_check_test_no_delete BEFORE DELETE ON sf_check_test
BEGIN SELECT RAISE(ABORT, '検査の履歴は、消せない'); END;

-- ======================================================================
-- I. 規約の条件を止めるための表と制約(列の決め方は、列の決め方.md)
-- ======================================================================
-- 旧のスキルを取り込んでいる間だけ、行を持つ表。行がある間は、下の「旧にもある違反を止めるトリガー」が止めない。
-- 止めなかった違反は、ビュー violation に出る。取り込みの終わりの関所(確かめ/共通.mjs)が、違反が 1 件でもあれば、取り込みの全部を断る(章 105)。
CREATE TABLE legacy_load (id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1)) STRICT;

-- スキルの名前の最初の語(動作の語)。規約集 skill-writing-rule の表の語だけを許す。
-- one_per_target が 1 の語(突き合わせる、直す、規約を直す)は、同じ対象を扱うスキルを 1 本に限る(表 skill_role の索引が止める)。
CREATE TABLE skill_verb (verb TEXT NOT NULL PRIMARY KEY CHECK (verb NOT GLOB '*[^a-z]*'), work TEXT NOT NULL, one_per_target INTEGER NOT NULL DEFAULT 0 CHECK (one_per_target IN (0, 1)),
  -- 役割ごとの、結果の形。change は、受け取った物を変えるか。main_kind は、主な出力の種類(決めない役割は NULL)
  change TEXT NOT NULL DEFAULT 'どちらでも' CHECK (change IN ('変える', '変えない', 'どちらでも')), main_kind TEXT CHECK (main_kind IN ('ファイル', 'チャットへの表示')),
  UNIQUE (verb, one_per_target),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (work IS NULL OR length(trim(work)) > 0)
) STRICT, WITHOUT ROWID;
INSERT INTO skill_verb(verb, work) VALUES
  ('defining', '依頼を聞き取り、要件の文書を書く'),
  ('drafting', '雛形に沿って、スキルのファイルを新しく書く'),
  ('designing', '設計の文書(構成の案、テスト計画書)を新しく書く'),
  ('generating', '成果物を、同梱したスクリプトで作る'),
  ('summarizing', 'ファイルの中身を読み、要約をチャットに表示する'),
  ('drawing', '成果物の中身から図を書く'),
  ('updating', '画面が読む状態のファイルを書き換える'),
  ('checking', '文書を規約集か雛形と突き合わせ、指摘の一覧を出す。表示した画面を検査の規則と突き合わせ、違反の一覧を出す'),
  ('fixing', '指摘を受けて、対象のファイルを直す'),
  ('testing', 'テストを流して、判定の記録を書く'),
  ('running', '検証を進める'),
  ('revising', '規約の一式を直す'),
  ('rewrite', '文書を書き直した全文を、新しいファイルに書く'),
  ('automating', '決まった手順のテストやコマンドを、続けて実行する'),
  ('converting', '1 つの形のファイルを、別の形のファイルに変える'),
  ('listing', 'ファイルの中身から、項目の一覧をチャットに表示する'),
  ('managing', '1 つの一覧(語、タスク)に、追加する、消す、直す'),
  ('publishing', '規約やスキルを、公開のリポジトリに写す'),
  ('reconciling', '2 つ以上の成果物を突き合わせ、食い違いを出す'),
  ('recording', '作業の前と後の状態を撮って比べ、証跡に残す'),
  ('reporting', '結果を集めて、報告の文書かチャットの表示にする'),
  ('scoring', '決まった項目で採点し、点数と指摘を出す'),
  ('setting', 'ツールや環境を入れるか、テストに使うデータを決めるかして、テストを実行できる状態にする。検査のパッケージを入れ、hook に登録して、使える状態にする'),
  ('triaging', '並んだもの(セッション)を見回り、状態で仕分ける');
UPDATE skill_verb SET one_per_target = 1 WHERE verb IN ('checking', 'fixing', 'revising');
-- 役割ごとの、結果の形(23 語)。受け取った物を変える役割は、直す、規約を直す、一覧を直す、状態を直す、の 4 つ。新しいファイルに書く役割は「変えない」
UPDATE skill_verb SET change = '変える', main_kind = 'ファイル' WHERE verb IN ('fixing', 'revising', 'managing', 'updating');
UPDATE skill_verb SET change = '変えない', main_kind = 'ファイル' WHERE verb IN ('defining', 'drafting', 'designing', 'drawing', 'testing', 'rewrite', 'converting');
UPDATE skill_verb SET change = '変えない', main_kind = 'チャットへの表示' WHERE verb IN ('summarizing', 'listing', 'triaging');
UPDATE skill_verb SET change = '変えない' WHERE verb IN ('checking', 'reconciling', 'recording', 'reporting', 'scoring');
UPDATE skill_verb SET change = 'どちらでも' WHERE verb IN ('generating', 'running', 'automating', 'publishing', 'setting');
-- 最初の語のあとに、これだけを書いた名前は、何の物かが分からない。
CREATE TABLE ng_name (word TEXT NOT NULL PRIMARY KEY,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (word IS NULL OR length(trim(word)) > 0)
) STRICT, WITHOUT ROWID;
INSERT INTO ng_name(word) VALUES ('helper'), ('utils'), ('tools'), ('data'), ('files'), ('documents');
CREATE TRIGGER skill_verb_known_insert BEFORE INSERT ON skill
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.form <> 'そのほか' AND NOT EXISTS (SELECT 1 FROM skill_verb WHERE verb = substr(NEW.name, 1, instr(NEW.name, '-') - 1))
BEGIN SELECT RAISE(ABORT, '名前の最初の語が、決めた語の一覧にない'); END;
CREATE TRIGGER skill_verb_known_update BEFORE UPDATE OF name, form ON skill
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.form <> 'そのほか' AND NOT EXISTS (SELECT 1 FROM skill_verb WHERE verb = substr(NEW.name, 1, instr(NEW.name, '-') - 1))
BEGIN SELECT RAISE(ABORT, '名前の最初の語が、決めた語の一覧にない'); END;
CREATE TRIGGER skill_name_thing_insert BEFORE INSERT ON skill
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_name WHERE word = substr(NEW.name, instr(NEW.name, '-') + 1))
BEGIN SELECT RAISE(ABORT, '最初の語のあとが、何の物か分からない語だけ'); END;
CREATE TRIGGER skill_name_thing_update BEFORE UPDATE OF name ON skill
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_name WHERE word = substr(NEW.name, instr(NEW.name, '-') + 1))
BEGIN SELECT RAISE(ABORT, '最初の語のあとが、何の物か分からない語だけ'); END;
-- 許すライセンスの一覧。表 skill_meta の license の行が、外部キーで指す。
CREATE TABLE license_ok (name TEXT NOT NULL PRIMARY KEY,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (name IS NULL OR length(trim(name)) > 0)
) STRICT, WITHOUT ROWID;
INSERT INTO license_ok(name) VALUES ('MIT'), ('Apache-2.0'), ('BSD-2-Clause'), ('BSD-3-Clause'), ('ISC');

-- 文に書かない語の形(GLOB)。文を持つ 9 つの表の、行の追加と文の直しで、トリガーが確かめる。
CREATE TABLE ng_text (pattern TEXT NOT NULL PRIMARY KEY, why TEXT NOT NULL CHECK (length(trim(why)) > 0),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (pattern IS NULL OR length(trim(pattern)) > 0)
) STRICT, WITHOUT ROWID;
INSERT INTO ng_text(pattern, why) VALUES
  ('*あなた*', '読む人を指す語'),
  ('*私*', '読む人を指す語'),
  ('*いろいろ*', '中身のない語'),

  ('*活用*', '中身のない語'),
  ('*促進*', '中身のない語'),
  ('*シナジー*', '中身のない語'),
  ('*パラダイム*', '中身のない語'),
  ('*mcp__*', 'MCP のツールの名前'),
  ('*curl *', '取得のコマンド'),
  ('*wget *', '取得のコマンド'),
  ('*python*', '実行系は node'),
  ('*npx *', '取得のコマンド'),
  ('*npm install -g*', '全体への導入'),
  ('*npm install [!-]*@latest*', '版の固定'),
  ('*yarn add*', 'npm だけ'),
  ('*pnpm add*', 'npm だけ'),
  ('*/Users/[a-z]*', 'ホームのパス'),
  ('*~/*', 'ホームのパス'),
  ('*[a-zA-Z0-9]@[a-zA-Z]*.[a-z]*', 'メールアドレス'),
  ('*TODO*', '書きかけ'),
  ('*あとで書く*', '書きかけ'),
  ('*' || char(8203) || '*', '見えない文字'), ('*' || char(8238) || '*', '見えない文字'), ('*' || char(13) || '*', '行末の CR');
CREATE TRIGGER ng_step_line_insert BEFORE INSERT ON step_line
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.text GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_step_line_update BEFORE UPDATE OF text ON step_line
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.text GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_skill_bullet_insert BEFORE INSERT ON skill_bullet
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.text GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_skill_bullet_update BEFORE UPDATE OF text ON skill_bullet
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.text GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_skill_text_insert BEFORE INSERT ON skill_text
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.text GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_skill_text_update BEFORE UPDATE OF text ON skill_text
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.text GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_skill_input_insert BEFORE INSERT ON skill_input
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.how GLOB pattern OR NEW.fallback GLOB pattern OR NEW.name GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_skill_input_update BEFORE UPDATE OF how, fallback, name ON skill_input
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.how GLOB pattern OR NEW.fallback GLOB pattern OR NEW.name GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_skill_output_insert BEFORE INSERT ON skill_output
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.how GLOB pattern OR NEW.name GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_skill_output_update BEFORE UPDATE OF how, name ON skill_output
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.how GLOB pattern OR NEW.name GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_phase_condition_insert BEFORE INSERT ON phase_condition
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.text GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_phase_condition_update BEFORE UPDATE OF text ON phase_condition
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.text GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_step_question_insert BEFORE INSERT ON step_question
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.text GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_step_question_update BEFORE UPDATE OF text ON step_question
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.text GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_step_choice_insert BEFORE INSERT ON step_choice
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.name GLOB pattern OR NEW.reason GLOB pattern OR NEW.next_action GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_step_choice_update BEFORE UPDATE OF name, reason, next_action ON step_choice
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.name GLOB pattern OR NEW.reason GLOB pattern OR NEW.next_action GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_skill_insert BEFORE INSERT ON skill
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.description GLOB pattern OR NEW.purpose GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_skill_update BEFORE UPDATE OF description, purpose ON skill
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.description GLOB pattern OR NEW.purpose GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
-- 共通の表にも、元の表と同じ禁止語の決まりを当てる(まとめ直しの間は、確かめ/共通step.mjs が外す)
CREATE TRIGGER ng_common_step_line_insert BEFORE INSERT ON common_step_line
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM text_body b JOIN ng_text g ON b.body GLOB g.pattern WHERE b.id = NEW.text_id)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_common_step_line_update BEFORE UPDATE OF text_id ON common_step_line
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM text_body b JOIN ng_text g ON b.body GLOB g.pattern WHERE b.id = NEW.text_id)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_common_step_text_insert BEFORE INSERT ON common_step_text
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM text_body b JOIN ng_text g ON b.body GLOB g.pattern WHERE b.id = NEW.text_id)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_common_step_text_update BEFORE UPDATE OF text_id ON common_step_text
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM text_body b JOIN ng_text g ON b.body GLOB g.pattern WHERE b.id = NEW.text_id)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_common_step_question_insert BEFORE INSERT ON common_step_question
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.text GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_common_step_question_update BEFORE UPDATE OF text ON common_step_question
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.text GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_step_ask_insert BEFORE INSERT ON step_ask
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.text GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_step_ask_update BEFORE UPDATE OF text ON step_ask
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.text GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_common_step_choice_insert BEFORE INSERT ON common_step_choice
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.name GLOB pattern OR NEW.reason GLOB pattern OR NEW.next_action GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_common_step_choice_update BEFORE UPDATE OF name, reason, next_action ON common_step_choice
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.name GLOB pattern OR NEW.reason GLOB pattern OR NEW.next_action GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_common_step_value_insert BEFORE INSERT ON common_step_value
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.col IN ('text', 'name', 'reason', 'next_action') AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.value GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
CREATE TRIGGER ng_common_step_value_update BEFORE UPDATE OF col, value ON common_step_value
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.col IN ('text', 'name', 'reason', 'next_action') AND EXISTS (SELECT 1 FROM ng_text WHERE NEW.value GLOB pattern)
BEGIN SELECT RAISE(ABORT, '書かないと決めた語がある'); END;
-- 質問の選択肢は、4 つまで
CREATE TRIGGER step_choice_max_insert BEFORE INSERT ON step_choice
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (SELECT count(*) FROM step_choice_all c WHERE c.skill = NEW.skill AND c.step_key = NEW.step_key AND c.line_seq <> NEW.line_seq) >= 4
BEGIN SELECT RAISE(ABORT, '選択肢は 4 つまで'); END;
CREATE TRIGGER step_choice_max_update BEFORE UPDATE OF skill, step_key ON step_choice
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (SELECT count(*) FROM step_choice_all c WHERE c.skill = NEW.skill AND c.step_key = NEW.step_key AND c.line_seq <> NEW.line_seq) >= 4
BEGIN SELECT RAISE(ABORT, '選択肢は 4 つまで'); END;
-- 雛形の型のスキルは、決めた置き場(種類)のファイルだけを持つ
CREATE TRIGGER skill_file_place_insert AFTER INSERT ON skill_file
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (SELECT form FROM skill WHERE name = NEW.skill) <> 'そのほか' AND (SELECT name FROM file_kind WHERE NEW.path GLOB pattern ORDER BY seq LIMIT 1) = 'そのほか'
BEGIN SELECT RAISE(ABORT, '決めた置き場にないファイル'); END;
CREATE TRIGGER skill_file_place_update AFTER UPDATE OF path ON skill_file
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (SELECT form FROM skill WHERE name = NEW.skill) <> 'そのほか' AND (SELECT name FROM file_kind WHERE NEW.path GLOB pattern ORDER BY seq LIMIT 1) = 'そのほか'
BEGIN SELECT RAISE(ABORT, '決めた置き場にないファイル'); END;

-- step の種別ごとの、決まった行。種別の列(kind)を親から写し、外部キーで、その種別の step だけを指す。
CREATE TABLE step_loop (
  skill TEXT NOT NULL, step_key TEXT NOT NULL, kind TEXT NOT NULL DEFAULT '繰り返し' CHECK (kind = '繰り返し'),
  item TEXT NOT NULL CHECK (length(trim(item)) > 0),                                                        -- いま処理している 1 件を呼ぶ名前
  first_step TEXT NOT NULL, last_step TEXT NOT NULL,                   -- 1 件ごとに行う step の範囲
  zero_action TEXT NOT NULL CHECK (length(trim(zero_action)) > 0),                                                 -- 0 件のときの動き
  max_items INTEGER CHECK (max_items > 0), max_action TEXT CHECK (length(trim(max_action)) > 0),  -- 件数の上限と、超えたときの動き
  done_step TEXT NOT NULL,                                             -- 全件が終わったあとに進む step
  PRIMARY KEY (skill, step_key), FOREIGN KEY (skill, step_key, kind) REFERENCES step(skill, step_key, kind) ON UPDATE CASCADE ON DELETE CASCADE, FOREIGN KEY (skill, first_step) REFERENCES step(skill, step_key) ON UPDATE CASCADE, FOREIGN KEY (skill, last_step) REFERENCES step(skill, step_key) ON UPDATE CASCADE, FOREIGN KEY (skill, done_step) REFERENCES step(skill, step_key) ON UPDATE CASCADE,
  CHECK ((max_items IS NULL) = (max_action IS NULL))
) STRICT, WITHOUT ROWID;
-- やり直しの step の決まった行。1 行が 1 つの step。終わる条件、終わったあとの step、直し方を持つ。
CREATE TABLE step_retry (
  skill TEXT NOT NULL, step_key TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'やり直し' CHECK (kind = 'やり直し'),
  end_state TEXT NOT NULL CHECK (length(trim(end_state)) > 0), end_step TEXT NOT NULL,                           -- 終わる条件(達成する状態)と、終わったあとに進む step
  fix TEXT NOT NULL CHECK (length(trim(fix)) > 0),                                                         -- 直し方
  PRIMARY KEY (skill, step_key), FOREIGN KEY (skill, step_key, kind) REFERENCES step(skill, step_key, kind) ON UPDATE CASCADE ON DELETE CASCADE, FOREIGN KEY (skill, end_step) REFERENCES step(skill, step_key) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;
-- やり直しの戻り先。1 行が 1 つの戻り先(2 つの戻り先を持つ step がある)。戻り先は、前の step だけ。
CREATE TABLE step_retry_back (
  skill TEXT NOT NULL, step_key TEXT NOT NULL, back_step TEXT NOT NULL,
  PRIMARY KEY (skill, step_key, back_step),
  FOREIGN KEY (skill, step_key) REFERENCES step_retry(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE, FOREIGN KEY (skill, back_step) REFERENCES step(skill, step_key) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;
CREATE TRIGGER step_retry_back_before_insert BEFORE INSERT ON step_retry_back
WHEN NOT EXISTS (SELECT 1 FROM step_number a JOIN step_number b ON a.skill = b.skill WHERE a.skill = NEW.skill AND a.step_key = NEW.back_step AND b.step_key = NEW.step_key AND (a.phase_no < b.phase_no OR (a.phase_no = b.phase_no AND a.step_no < b.step_no)))
BEGIN SELECT RAISE(ABORT, 'やり直しの戻り先は、前の step だけ'); END;
-- 値を変えたときだけ見る(スキルの名前を変えると、外部キーの CASCADE が、この表の行を、step の行より先に書き直すことがある)
CREATE TRIGGER step_retry_back_before_update BEFORE UPDATE OF step_key, back_step ON step_retry_back
WHEN (NEW.step_key IS NOT OLD.step_key OR NEW.back_step IS NOT OLD.back_step) AND NOT EXISTS (SELECT 1 FROM step_number a JOIN step_number b ON a.skill = b.skill WHERE a.skill = NEW.skill AND a.step_key = NEW.back_step AND b.step_key = NEW.step_key AND (a.phase_no < b.phase_no OR (a.phase_no = b.phase_no AND a.step_no < b.step_no)))
BEGIN SELECT RAISE(ABORT, 'やり直しの戻り先は、前の step だけ'); END;
-- 委任の step の決まった行。1 行が 1 つの step。指示文、返す書式、委任できる条件、モデル、同時に起動する数、時間の目安を持つ。
CREATE TABLE step_delegate (
  skill TEXT NOT NULL, step_key TEXT NOT NULL, kind TEXT NOT NULL DEFAULT '委任' CHECK (kind = '委任'),
  prompt TEXT NOT NULL CHECK (length(trim(prompt)) > 0), return_form TEXT NOT NULL CHECK (length(trim(return_form)) > 0),                                  -- 指示文と、返す書式
  why TEXT NOT NULL CHECK (why IN ('独立した観点が複数あり、別々に見るほうがよいとき', '多くのファイルを読むが、その中身は後の step で要らないとき', 'そのスキルを初めて読む実行者に検証させるとき', '前の step までに作った成果物を、それを作った AI と会話の記録を共有しないサブエージェントに判定させるとき')),
  model TEXT NOT NULL CHECK (model IN ('親と同じモデル', '軽いモデル', '入力が指定したモデル')),
  parallel INTEGER NOT NULL CHECK (parallel > 0), minutes INTEGER NOT NULL CHECK (minutes > 0),
  PRIMARY KEY (skill, step_key), FOREIGN KEY (skill, step_key, kind) REFERENCES step(skill, step_key, kind) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
-- step の中の中止。条件、理由、ユーザーが次にすること。
CREATE TABLE step_stop (
  skill TEXT NOT NULL, step_key TEXT NOT NULL, seq INTEGER NOT NULL, cond TEXT NOT NULL CHECK (length(trim(cond)) > 0), reason TEXT NOT NULL CHECK (length(trim(reason)) > 0), next_action TEXT NOT NULL CHECK (length(trim(next_action)) > 0),
  PRIMARY KEY (skill, step_key, seq), FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
-- ファイルを探す手順。探すフォルダ、ファイルの種類、深さ、除くもの、0 件のときの動き。
CREATE TABLE step_search (
  skill TEXT NOT NULL, step_key TEXT NOT NULL, folder TEXT NOT NULL CHECK (length(trim(folder)) > 0), file_type TEXT NOT NULL CHECK (length(trim(file_type)) > 0), depth TEXT NOT NULL CHECK (depth IN ('直下', '全階層')), excluded TEXT NOT NULL CHECK (length(trim(excluded)) > 0), zero_action TEXT NOT NULL CHECK (length(trim(zero_action)) > 0),
  PRIMARY KEY (skill, step_key), FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
-- 受け渡す値。作る step は 1 つ。使う step は、作る step より後ろ(前の step へ戻ったときだけ使う行は、on_back が 1)。
CREATE TABLE step_value (
  skill TEXT NOT NULL, name TEXT NOT NULL CHECK (length(trim(name)) > 0), step_key TEXT NOT NULL,
  PRIMARY KEY (skill, name), FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
-- 受け渡す値を使う step。1 行が、値と、使う step の組。使う step は、作る step か、それより後ろ(作った step の中で、コマンドの引数に使う値も、登録できる)。
-- 書く人へ: 値を作る phase 2 から最後の 1 つ前までの phase は、その値を後の phase の step が使う(44 番)。最終出力がチャットへの表示だけのスキルは、表示する step を、値を作る phase の後の別の phase に置く。step の文が使わない値の行は書かない
CREATE TABLE step_value_use (
  skill TEXT NOT NULL, name TEXT NOT NULL, step_key TEXT NOT NULL, on_back INTEGER NOT NULL DEFAULT 0 CHECK (on_back IN (0, 1)),
  PRIMARY KEY (skill, name, step_key),
  FOREIGN KEY (skill, name) REFERENCES step_value(skill, name) ON UPDATE CASCADE ON DELETE CASCADE, FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE TRIGGER step_value_use_after_insert BEFORE INSERT ON step_value_use
WHEN NEW.on_back = 0 AND EXISTS (SELECT 1 FROM step_value v JOIN step_number a ON a.skill = v.skill AND a.step_key = v.step_key JOIN step_number b ON b.skill = v.skill AND b.step_key = NEW.step_key WHERE v.skill = NEW.skill AND v.name = NEW.name AND (a.phase_no > b.phase_no OR (a.phase_no = b.phase_no AND a.step_no > b.step_no)))
BEGIN SELECT RAISE(ABORT, '値を作る step より前では、その値を使えない'); END;
CREATE TRIGGER step_value_use_after_update BEFORE UPDATE OF name, step_key, on_back ON step_value_use
WHEN (NEW.name IS NOT OLD.name OR NEW.step_key IS NOT OLD.step_key OR NEW.on_back IS NOT OLD.on_back) AND NEW.on_back = 0 AND EXISTS (SELECT 1 FROM step_value v JOIN step_number a ON a.skill = v.skill AND a.step_key = v.step_key JOIN step_number b ON b.skill = v.skill AND b.step_key = NEW.step_key WHERE v.skill = NEW.skill AND v.name = NEW.name AND (a.phase_no > b.phase_no OR (a.phase_no = b.phase_no AND a.step_no > b.step_no)))
BEGIN SELECT RAISE(ABORT, '値を作る step より前では、その値を使えない'); END;
-- 中間成果物を作る step と、消す step。スクリプトとリファレンスを使う step。文の中の step の並びを、1 行に 1 つの step にしたもの。
CREATE TABLE artifact_step (
  skill TEXT NOT NULL, name TEXT NOT NULL, act TEXT NOT NULL CHECK (act IN ('作る', '消す')), step_key TEXT NOT NULL,
  PRIMARY KEY (skill, name, act, step_key),
  FOREIGN KEY (skill, name) REFERENCES skill_artifact(skill, name) ON UPDATE CASCADE ON DELETE CASCADE, FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;
-- スクリプトを使う step。1 行が、スクリプトと、step と、引数の組。
CREATE TABLE script_use (
  skill TEXT NOT NULL, path TEXT NOT NULL, step_key TEXT NOT NULL, args TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (skill, path, step_key, args),
  FOREIGN KEY (skill, path) REFERENCES skill_script_note(skill, path) ON UPDATE CASCADE ON DELETE CASCADE, FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;
-- リファレンスを読む step。1 行が、リファレンスの行と、step の組。
-- 書く人へ: kind が AI の step(「依頼を読み取る」を除く)は、judge_question、step_result、reference_use の 3 つの行を全部持つ。読む基準は、references/<主題>.md(表 skill_reference は .md だけ)に置き、step の文で読ませる
CREATE TABLE reference_use (
  skill TEXT NOT NULL, seq INTEGER NOT NULL, step_key TEXT NOT NULL,
  PRIMARY KEY (skill, seq, step_key),
  FOREIGN KEY (skill, seq) REFERENCES skill_reference(skill, seq) ON UPDATE CASCADE ON DELETE CASCADE, FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;
-- 最終出力を書く先。書く先のパスは、開始時の入力で受け取る。上書きを聞くときは、ユーザー確認の step を指し、聞かないときは、決まった理由を持つ。
CREATE TABLE output_write (
  skill TEXT NOT NULL, output TEXT NOT NULL, step_key TEXT NOT NULL, dest_input TEXT NOT NULL,
  way TEXT NOT NULL CHECK (way IN ('一時フォルダを経由する', 'スクリプトが直接書く')),
  overwrite INTEGER NOT NULL CHECK (overwrite IN (0, 1)),             -- 1: 上書きの前に聞く、0: 聞かない
  ask_step TEXT, ask_kind TEXT CHECK (ask_kind = 'ユーザー確認'),
  no_ask_reason TEXT CHECK (no_ask_reason IN ('中間成果物', 'guide.html', '検証計画書が対象を挙げる', '依頼の文が変更を 1 件ずつ書いた', '同じ実行で自分が書いた')),
  PRIMARY KEY (skill, output),
  FOREIGN KEY (skill, output) REFERENCES skill_output(skill, name) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, dest_input) REFERENCES skill_input(skill, name) ON UPDATE CASCADE, FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE,
  FOREIGN KEY (skill, ask_step, ask_kind) REFERENCES step(skill, step_key, kind) ON UPDATE CASCADE,
  CHECK ((overwrite = 1) = (ask_step IS NOT NULL)), CHECK ((ask_step IS NULL) = (ask_kind IS NULL)), CHECK ((overwrite = 0) = (no_ask_reason IS NOT NULL))
) STRICT, WITHOUT ROWID;
-- スクリプトの頭の 5 行(目的、引数、読むもの、書くもの、終了コード)。登録のコマンドが、スクリプトの中身から読んで入れる。
CREATE TABLE component_head (
  component TEXT NOT NULL PRIMARY KEY REFERENCES component(name) ON UPDATE CASCADE ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (length(trim(purpose)) > 0), args TEXT NOT NULL CHECK (length(trim(args)) > 0), reads TEXT NOT NULL CHECK (length(trim(reads)) > 0), writes TEXT NOT NULL CHECK (length(trim(writes)) > 0), exits TEXT NOT NULL CHECK (length(trim(exits)) > 0)
) STRICT, WITHOUT ROWID;
-- 中身を測った値。登録のコマンドが、文字のファイルの中身を測って入れる。行末の CR と、見えない文字を持つ中身は、入らない。
CREATE TABLE content_fact (
  hash TEXT NOT NULL PRIMARY KEY REFERENCES content(hash) ON DELETE CASCADE,
  lines INTEGER NOT NULL CHECK (lines >= 0), has_toc INTEGER NOT NULL CHECK (has_toc IN (0, 1)), shebang INTEGER NOT NULL CHECK (shebang IN (0, 1)),
  cr INTEGER NOT NULL CHECK (cr = 0), hidden INTEGER NOT NULL CHECK (hidden = 0)
) STRICT, WITHOUT ROWID;
-- リファレンスの文書の章(## の見出し)。登録のコマンドが、文書の中身から読んで入れる。
CREATE TABLE reference_chapter (
  component TEXT NOT NULL REFERENCES component(name) ON UPDATE CASCADE ON DELETE CASCADE, seq INTEGER NOT NULL, title TEXT NOT NULL,
  PRIMARY KEY (component, seq), UNIQUE (component, title),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (title IS NULL OR length(trim(title)) > 0)
) STRICT, WITHOUT ROWID;
-- スキルから見える、パスと部品の組。スキルの中にないパスは、共通のファイル
CREATE VIEW sf_ref_component AS
SELECT skill, path, component FROM skill_file
UNION ALL SELECT k.name, c.path, c.component FROM skill k CROSS JOIN sf_common_file c WHERE NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = k.name AND f.path = c.path);
CREATE TRIGGER skill_reference_chapter_insert AFTER INSERT ON skill_reference
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.chapter NOT GLOB 'なし*' AND NOT EXISTS (SELECT 1 FROM sf_ref_component f JOIN reference_chapter c ON c.component = f.component WHERE f.skill = NEW.skill AND f.path = NEW.path AND c.title = NEW.chapter)
BEGIN SELECT RAISE(ABORT, 'そのファイルにない章'); END;
CREATE TRIGGER skill_reference_chapter_update AFTER UPDATE OF path, chapter ON skill_reference
WHEN (NEW.path IS NOT OLD.path OR NEW.chapter IS NOT OLD.chapter) AND NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.chapter NOT GLOB 'なし*' AND NOT EXISTS (SELECT 1 FROM sf_ref_component f JOIN reference_chapter c ON c.component = f.component WHERE f.skill = NEW.skill AND f.path = NEW.path AND c.title = NEW.chapter)
BEGIN SELECT RAISE(ABORT, 'そのファイルにない章'); END;
-- AI が決める step の、判断の問い(問い、基準、当たる例、当たらない例、境目の例)と、結果の JSON を確かめる形とスクリプト。
CREATE TABLE judge_question (
  skill TEXT NOT NULL, step_key TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'AI' CHECK (kind = 'AI'), seq INTEGER NOT NULL, question TEXT NOT NULL CHECK (length(trim(question)) > 0), base TEXT NOT NULL CHECK (length(trim(base)) > 0), hit TEXT NOT NULL CHECK (length(trim(hit)) > 0), miss TEXT NOT NULL CHECK (length(trim(miss)) > 0), edge TEXT NOT NULL CHECK (length(trim(edge)) > 0),
  PRIMARY KEY (skill, step_key, seq), FOREIGN KEY (skill, step_key, kind) REFERENCES step(skill, step_key, kind) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
-- AI が決める step の結果を確かめる形。1 行が 1 つの step。結果を書く中間成果物、形のファイル、確かめるスクリプトを持つ。
CREATE TABLE step_result (
  skill TEXT NOT NULL, step_key TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'AI' CHECK (kind = 'AI'), artifact TEXT NOT NULL,
  schema_path TEXT NOT NULL CHECK (schema_path GLOB 'references/*.schema.json'), check_path TEXT NOT NULL CHECK (check_path GLOB 'scripts/*.mjs' OR check_path GLOB 'scripts/*.js'),
  PRIMARY KEY (skill, step_key), FOREIGN KEY (skill, step_key, kind) REFERENCES step(skill, step_key, kind) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, artifact) REFERENCES skill_artifact(skill, name) ON UPDATE CASCADE
  -- schema_path と check_path は、スキルの中のファイルか、共通のファイル(例: 共通の 確かめる.mjs)の、どちらか片方のパス(ビュー sf_file_of)
) STRICT, WITHOUT ROWID;

-- 前からある違反の一覧。1 行が、ビュー violation の 1 行と、理由、直す担当、直す期限。版の登録では、見ない(行があっても、その違反は版の登録を止める。章 105)。置き場の DB では、いつも 0 行。行が入るのは、登録せずに調べる手元の DB と、前の形の保存用のテキストを読み直したときだけ。
CREATE TABLE violation_known (
  rule TEXT NOT NULL, skill TEXT NOT NULL, target TEXT NOT NULL, reason TEXT NOT NULL CHECK (length(trim(reason)) > 0 AND reason <> '旧のスキルを取り込んだときに、もうあった'),
  fix_owner TEXT NOT NULL CHECK (length(trim(fix_owner)) > 0),  -- 期限までに直す担当
  fix_by TEXT NOT NULL CHECK (fix_by GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]' AND date(fix_by) IS fix_by),  -- 直す期限
  PRIMARY KEY (rule, skill, target),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (rule IS NULL OR length(trim(rule)) > 0), CHECK (skill IS NULL OR length(trim(skill)) > 0), CHECK (target IS NULL OR length(trim(target)) > 0)
) STRICT, WITHOUT ROWID;
-- 前からある違反の一覧に、行を入れられるのは、取り込みの間だけ(あとから違反を写して、版を登録することは、できない)
CREATE TRIGGER violation_known_only_load BEFORE INSERT ON violation_known
WHEN NOT EXISTS (SELECT 1 FROM legacy_load)
BEGIN SELECT RAISE(ABORT, '前からある違反の一覧は、取り込みの間だけ、入れられる'); END;
-- スキルの名前を変えたときは、前からある違反の一覧の名前も付け替える
CREATE TRIGGER violation_known_rename AFTER UPDATE OF name ON skill WHEN NEW.name IS NOT OLD.name
BEGIN UPDATE violation_known SET skill = NEW.name, target = CASE WHEN target = OLD.name THEN NEW.name ELSE target END WHERE skill = OLD.name; END;
-- 取り込みのあとは、前からある違反の一覧の行を書き換えられない(新しい違反を、前からある違反に付け替えられない)。通すのは、スキルの名前の変更に合わせた付け替えだけ(前の名前のスキルがなく、新しい名前のスキルがある)
CREATE TRIGGER violation_known_no_update BEFORE UPDATE ON violation_known
WHEN NOT EXISTS (SELECT 1 FROM legacy_load)
 AND NOT (NEW.rule IS OLD.rule AND NEW.reason IS OLD.reason AND NEW.skill IS NOT OLD.skill
          AND EXISTS (SELECT 1 FROM skill k WHERE k.name = NEW.skill) AND NOT EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill)
          AND (NEW.target IS OLD.target OR (OLD.target = OLD.skill AND NEW.target = NEW.skill)))
BEGIN SELECT RAISE(ABORT, '前からある違反の一覧の行は、取り込みのあとに書き換えられない'); END;
-- 規約に合わない所が 1 つでもあるスキルは、版を登録できない(行の集まりの条件を、版を登録するときに止める)。前からある違反の一覧(表 violation_known)にあるかは、見ない(章 105)
CREATE TRIGGER skill_version_clean BEFORE INSERT ON skill_version
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND CASE WHEN EXISTS (SELECT 1 FROM skill_version_gate) THEN EXISTS (SELECT 1 FROM skill_version_refuse f WHERE f.kind = '違反' AND f.skill = NEW.skill)
  ELSE EXISTS (SELECT 1 FROM violation_refuse v WHERE v.skill = NEW.skill) END
BEGIN SELECT RAISE(ABORT, '規約に合わない所が残っているので、版を登録できない'); END;
-- 旧の側のスキルは、版を登録できない。旧の側では、新のスキルだけに掛かる決まり(ビュー sf_violation など)の違反が、ビュー violation に出ず、違反が 1 つもないと言えないためである。
-- 版を登録するコマンド(確かめ/lib.mjs の stampVersions)は、同じトランザクションの中で、先に旧の記録(表 sf_old_skill の行)を消して、全部の決まりを掛ける。断られたら、旧の記録も元に戻る
CREATE TRIGGER skill_version_side BEFORE INSERT ON skill_version
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (SELECT x.side FROM skill_side x WHERE x.skill = NEW.skill) IS NOT '新'
BEGIN SELECT RAISE(ABORT, '規約に合わない所が残っているかを、全部の決まりで見ていないので、版を登録できない(旧の側のスキル)'); END;
-- どのスキルの物でもない違反(スキルの欄が「(共通)」など。部品、中身、ツールの違反)が 1 つでもある間は、どのスキルの版も登録できない。前からある違反の一覧にあるかは、見ない
CREATE TRIGGER skill_version_common BEFORE INSERT ON skill_version
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND CASE WHEN EXISTS (SELECT 1 FROM skill_version_gate) THEN EXISTS (SELECT 1 FROM skill_version_refuse f WHERE f.kind = '違反' AND f.skill NOT IN (SELECT k.name FROM skill k))
  ELSE EXISTS (SELECT 1 FROM violation_refuse v WHERE v.skill NOT IN (SELECT k.name FROM skill k)) END
BEGIN SELECT RAISE(ABORT, '規約に合わない所が残っているので、版を登録できない(どのスキルの物でもない部品、中身、ツールの違反)'); END;

-- ======================================================================
-- J. 旧の保存と、旧と新の比較
-- ======================================================================
-- 旧として保存したスキル。1 行が 1 本。新を作り始める前の版の、全ファイルと検査の結果を残す。追加だけができ、切り替えたあとも消さない。
-- git_path は、git に残した置き場。AI が読み込む置き場(.claude/skills/)の外に置く。
CREATE TABLE legacy_skill (
  skill TEXT NOT NULL PRIMARY KEY REFERENCES skill(name) ON UPDATE CASCADE,
  version INTEGER NOT NULL, content_hash TEXT NOT NULL,                 -- 旧として保存した版と、その中身の値
  saved_at TEXT NOT NULL CHECK (saved_at GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]-[0-2][0-9][0-5][0-9]' AND strftime('%Y-%m-%d-%H%M', substr(saved_at, 1, 10) || ' ' || substr(saved_at, 12, 2) || ':' || substr(saved_at, 14, 2)) IS saved_at),
  git_path TEXT NOT NULL CHECK (length(trim(git_path)) > 0 AND git_path NOT GLOB '/*' AND git_path NOT GLOB '*..*' AND instr(git_path, '.claude/skills') = 0 AND instr(git_path, '書き出し/') = 0),
  FOREIGN KEY (skill, version, content_hash) REFERENCES skill_version(skill, version, content_hash) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;
-- 旧の全ファイル。1 行が 1 つのファイル。中身は、表 content の行を指す(同じ中身は、今の部品と 1 件を共有する)。
CREATE TABLE legacy_file (
  skill TEXT NOT NULL REFERENCES legacy_skill(skill) ON UPDATE CASCADE,
  path TEXT NOT NULL CHECK (length(path) > 0 AND path NOT GLOB '/*' AND path NOT GLOB '*..*'),
  hash TEXT NOT NULL REFERENCES content(hash),
  PRIMARY KEY (skill, path)
) STRICT, WITHOUT ROWID;
CREATE TRIGGER legacy_skill_no_update BEFORE UPDATE ON legacy_skill
WHEN (NEW.skill IS NOT OLD.skill AND EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) OR NEW.version IS NOT OLD.version OR NEW.content_hash IS NOT OLD.content_hash OR NEW.saved_at IS NOT OLD.saved_at OR NEW.git_path IS NOT OLD.git_path
BEGIN SELECT RAISE(ABORT, '旧として保存したスキルは、書き換えられない'); END;
CREATE TRIGGER legacy_skill_no_delete BEFORE DELETE ON legacy_skill BEGIN SELECT RAISE(ABORT, '旧として保存したスキルは、消せない'); END;
CREATE TRIGGER legacy_file_no_update BEFORE UPDATE ON legacy_file
WHEN (NEW.skill IS NOT OLD.skill AND EXISTS (SELECT 1 FROM legacy_skill WHERE skill = OLD.skill)) OR NEW.path IS NOT OLD.path OR NEW.hash IS NOT OLD.hash
BEGIN SELECT RAISE(ABORT, '旧のファイルは、書き換えられない'); END;
CREATE TRIGGER legacy_file_no_delete BEFORE DELETE ON legacy_file BEGIN SELECT RAISE(ABORT, '旧のファイルは、消せない'); END;
CREATE TRIGGER legacy_skill_no_replace BEFORE INSERT ON legacy_skill WHEN EXISTS (SELECT 1 FROM legacy_skill WHERE skill = NEW.skill)
BEGIN SELECT RAISE(ABORT, '旧の保存は、置き換えられない'); END;
CREATE TRIGGER legacy_file_no_replace BEFORE INSERT ON legacy_file WHEN EXISTS (SELECT 1 FROM legacy_file WHERE skill = NEW.skill AND path = NEW.path)
BEGIN SELECT RAISE(ABORT, '旧のファイルは、置き換えられない'); END;
-- 画面のファイル(HTML、CSS、assets/ の下の、画面で動く JS)。1 行が、1 つの中身と、その中身を持つ、置き場の中のファイル 1 つ。本文は、DB に入れず、普通のファイルで持つ(要件 F3)。
-- 同じ中身を 2 つ以上のファイルが持つときは、保存用/ のファイルを先に選ぶ。旧だけが持つ中身は、旧/ のファイルを指す。scripts/ の下の .js は、node で動くプログラムなので、入れない
CREATE VIEW sf_screen_file AS
SELECT hash, substr(min(k || file), 2) AS file FROM (
  SELECT hash, '1' AS k, name AS p, CASE WHEN owner_skill IS NULL THEN '保存用/shared/files/' || substr(name, length('shared/') + 1) ELSE '保存用/skills/' || owner_skill || '/files/' || substr(name, length(owner_skill) + 2) END AS file FROM component
  UNION ALL SELECT f.hash, '2', f.skill || '/' || f.path, CASE WHEN f.path GLOB '共通/*' THEN '旧/スキル/' ELSE l.git_path || '/' END || f.path FROM legacy_file f JOIN legacy_skill l ON l.skill = f.skill)
WHERE p GLOB '*.html' OR p GLOB '*.css' OR p GLOB '*/assets/*.js' OR p GLOB '*/assets/*.mjs' GROUP BY hash;

-- 前からある違反を、新で直した所。1 行が、違反の一覧の 1 件と、直した版と、直した中身。
CREATE TABLE violation_fix (
  rule TEXT NOT NULL, skill TEXT NOT NULL, target TEXT NOT NULL,
  fixed_version INTEGER NOT NULL,                                      -- 直した版
  note TEXT NOT NULL CHECK (length(trim(note)) > 0),                   -- 直した所と、直し方
  PRIMARY KEY (rule, skill, target),
  FOREIGN KEY (rule, skill, target) REFERENCES violation_known(rule, skill, target) ON UPDATE CASCADE,
  FOREIGN KEY (skill, fixed_version) REFERENCES skill_version(skill, version) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;

-- 旧と新を比べるケース。1 行が 1 件。スクリプトは、同じ入力を渡して結果を比べる。AI が動かす手順は、同じテスト計画書のケースで比べる。
CREATE TABLE behavior_case (
  skill TEXT NOT NULL REFERENCES legacy_skill(skill) ON UPDATE CASCADE,
  case_id TEXT NOT NULL CHECK (length(trim(case_id)) > 0),
  kind TEXT NOT NULL CHECK (kind IN ('スクリプト', 'AI の手順')),
  target TEXT NOT NULL CHECK (length(trim(target)) > 0),               -- スクリプトのパスか、テスト計画書のケースの番号
  input TEXT NOT NULL CHECK (length(trim(input)) > 0),                 -- 渡す入力か、依頼の文
  PRIMARY KEY (skill, case_id),
  UNIQUE (skill, case_id, kind)
) STRICT, WITHOUT ROWID;
-- ケースを、旧か新で流した結果。1 つのケースに、旧の 1 行と、新の 1 行。
-- スクリプトは、終了コードと、出力の中身の値を持つ。AI が動かす手順は、質問する所、止まる条件、作るファイル、判定を持つ。
CREATE TABLE behavior_run (
  skill TEXT NOT NULL, case_id TEXT NOT NULL, kind TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('旧', '新')),
  version INTEGER NOT NULL,                                            -- 流したスキルの版
  ran_at TEXT NOT NULL CHECK (ran_at GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]-[0-2][0-9][0-5][0-9]' AND strftime('%Y-%m-%d-%H%M', substr(ran_at, 1, 10) || ' ' || substr(ran_at, 12, 2) || ':' || substr(ran_at, 14, 2)) IS ran_at),
  exit_code INTEGER CHECK (exit_code BETWEEN 0 AND 255), output_hash TEXT,
  questions TEXT, stops TEXT, files TEXT, verdict TEXT,
  PRIMARY KEY (skill, case_id, side),
  FOREIGN KEY (skill, case_id, kind) REFERENCES behavior_case(skill, case_id, kind) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, version) REFERENCES skill_version(skill, version) ON UPDATE CASCADE,
  CHECK ((kind = 'スクリプト') = (exit_code IS NOT NULL AND output_hash IS NOT NULL)),
  CHECK ((kind = 'AI の手順') = (questions IS NOT NULL AND stops IS NOT NULL AND files IS NOT NULL AND verdict IS NOT NULL)),
  CHECK (kind = 'スクリプト' OR (exit_code IS NULL AND output_hash IS NULL)), CHECK (kind = 'AI の手順' OR (questions IS NULL AND stops IS NULL AND files IS NULL AND verdict IS NULL)),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (output_hash IS NULL OR length(trim(output_hash)) > 0), CHECK (questions IS NULL OR length(trim(questions)) > 0), CHECK (stops IS NULL OR length(trim(stops)) > 0), CHECK (files IS NULL OR length(trim(files)) > 0), CHECK (verdict IS NULL OR length(trim(verdict)) > 0)
) STRICT, WITHOUT ROWID;
-- 旧と新の違いのうち、理由と承認を持つもの。1 行が、1 つのケースの、1 つの項目の違い。規約に合わせるために変えた動きは、前からある違反の 1 件を指せる。
CREATE TABLE behavior_diff (
  skill TEXT NOT NULL, case_id TEXT NOT NULL,
  what TEXT NOT NULL CHECK (what IN ('終了コード', '出力', '質問する所', '止まる条件', '作るファイル', '判定')),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  approved_by TEXT NOT NULL CHECK (length(trim(approved_by)) > 0), approved_at TEXT NOT NULL CHECK (approved_at GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]-[0-2][0-9][0-5][0-9]' AND strftime('%Y-%m-%d-%H%M', substr(approved_at, 1, 10) || ' ' || substr(approved_at, 12, 2) || ':' || substr(approved_at, 14, 2)) IS approved_at),
  known_rule TEXT, known_target TEXT,                                  -- 規約に合わせるために変えたときの、前からある違反の 1 件
  PRIMARY KEY (skill, case_id, what),
  FOREIGN KEY (skill, case_id) REFERENCES behavior_case(skill, case_id) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (known_rule, skill, known_target) REFERENCES violation_known(rule, skill, target) ON UPDATE CASCADE,
  CHECK ((known_rule IS NULL) = (known_target IS NULL))
) STRICT, WITHOUT ROWID;

-- スキルの切り替えの記録。1 行が、1 回の切り替え(旧から新、新から旧)。追加だけができる。行のないスキルは、旧。
CREATE TABLE skill_switch (
  skill TEXT NOT NULL REFERENCES legacy_skill(skill) ON UPDATE CASCADE,
  seq INTEGER NOT NULL CHECK (seq > 0),
  side TEXT NOT NULL CHECK (side IN ('旧', '新')),
  switched_at TEXT NOT NULL CHECK (switched_at GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]-[0-2][0-9][0-5][0-9]' AND strftime('%Y-%m-%d-%H%M', substr(switched_at, 1, 10) || ' ' || substr(switched_at, 12, 2) || ':' || substr(switched_at, 14, 2)) IS switched_at),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  PRIMARY KEY (skill, seq)
) STRICT, WITHOUT ROWID;
CREATE TRIGGER skill_switch_no_replace BEFORE INSERT ON skill_switch WHEN EXISTS (SELECT 1 FROM skill_switch WHERE skill = NEW.skill AND seq = NEW.seq)
BEGIN SELECT RAISE(ABORT, '切り替えの記録は、置き換えられない'); END;
CREATE TRIGGER skill_switch_no_update BEFORE UPDATE ON skill_switch
WHEN (NEW.skill IS NOT OLD.skill AND EXISTS (SELECT 1 FROM legacy_skill WHERE skill = OLD.skill)) OR NEW.seq IS NOT OLD.seq OR NEW.side IS NOT OLD.side OR NEW.switched_at IS NOT OLD.switched_at OR NEW.reason IS NOT OLD.reason
BEGIN SELECT RAISE(ABORT, '切り替えの記録は、書き換えられない'); END;
CREATE TRIGGER skill_switch_no_delete BEFORE DELETE ON skill_switch BEGIN SELECT RAISE(ABORT, '切り替えの記録は、消せない'); END;
CREATE TRIGGER skill_switch_next BEFORE INSERT ON skill_switch
WHEN NEW.seq IS NOT (SELECT coalesce(max(seq), 0) + 1 FROM skill_switch WHERE skill = NEW.skill) OR NEW.side IS (SELECT coalesce((SELECT side FROM skill_switch WHERE skill = NEW.skill ORDER BY seq DESC LIMIT 1), '旧'))
BEGIN SELECT RAISE(ABORT, '切り替えの記録は、次の番号で、今と違う側へだけ登録できる'); END;
-- 新への切り替えは、次の全部が成り立つときだけできる: 違反が 1 つもない。前からある違反の全部に、直した所の行がある。比べるケースが 1 件以上あり、全部のケースに旧と新の結果がある。理由と承認のない違いが 1 件もない。新の結果が前の版の物でも、断らない(ビュー evidence_gap に「古い」と出る)。
CREATE TRIGGER skill_switch_ready BEFORE INSERT ON skill_switch
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.side = '新' AND (
  EXISTS (SELECT 1 FROM violation_refuse v WHERE v.skill = NEW.skill)
  OR EXISTS (SELECT 1 FROM violation_known k WHERE k.skill = NEW.skill AND NOT EXISTS (SELECT 1 FROM violation_fix f WHERE f.rule = k.rule AND f.skill = k.skill AND f.target = k.target))
  OR NOT EXISTS (SELECT 1 FROM behavior_case c WHERE c.skill = NEW.skill)
  OR EXISTS (SELECT 1 FROM behavior_case c WHERE c.skill = NEW.skill AND (SELECT count(*) FROM behavior_run r WHERE r.skill = c.skill AND r.case_id = c.case_id) < 2)
  OR EXISTS (SELECT 1 FROM behavior_open d WHERE d.skill = NEW.skill)
  -- 切り替える前は、まだ旧なので、ビュー sf_violation(新だけ)でなく、元のビューを見る
  OR EXISTS (SELECT 1 FROM sf_violation_all a JOIN refuse_rule f ON a.rule GLOB f.rule AND (f.skip = '' OR a.target NOT GLOB f.skip) WHERE a.skill = NEW.skill) OR EXISTS (SELECT 1 FROM sf_raw_ascii_left l WHERE l.skill = NEW.skill))
BEGIN SELECT RAISE(ABORT, '新に切り替えられない(違反が残る、直した所の記録がない、比べていないケースがある、理由と承認のない違いがある、のどれか)'); END;
-- 取り込んだスキル(旧のスキル)。行のあるスキルは「旧」で始まり、新のスキルだけに掛かる決まりを、まだ掛けていない。旧のままでは、版を登録できない(トリガー skill_version_side)。行のないスキルは、最初から「新」の決まりの全部が当たる。
-- 行を入れられるのは、取り込みの間(表 legacy_load に行がある間)だけ。あとから行を入れて、決まりを緩めることは、できない。
CREATE TABLE sf_old_skill (
  skill TEXT NOT NULL PRIMARY KEY REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE TRIGGER sf_old_skill_only_load BEFORE INSERT ON sf_old_skill
WHEN NOT EXISTS (SELECT 1 FROM legacy_load)
BEGIN SELECT RAISE(ABORT, '旧のスキルの記録は、取り込みの間だけ、入れられる'); END;
-- 取り込みのあとは、旧のスキルの記録を、別のスキルに付け替えられない(新のスキルを、旧の扱いにできない)。通すのは、スキルの名前の変更に合わせた付け替えだけ
CREATE TRIGGER sf_old_skill_no_update BEFORE UPDATE ON sf_old_skill
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT (NEW.skill IS NOT OLD.skill AND EXISTS (SELECT 1 FROM skill k WHERE k.name = NEW.skill) AND NOT EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill))
BEGIN SELECT RAISE(ABORT, '旧のスキルの記録は、取り込みのあとに書き換えられない'); END;
-- 新に切り替えたスキルがある DB では、取り込み中の記録(表 legacy_load の行)を入れられない。取り込み中の記録があると、版の登録の確かめが止まるためである
CREATE TRIGGER legacy_load_no_new BEFORE INSERT ON legacy_load
WHEN EXISTS (SELECT 1 FROM skill_side x WHERE x.side = '新')
BEGIN SELECT RAISE(ABORT, '新に切り替えたスキルがある DB では、取り込み中の記録を入れられない'); END;
-- スキルの今の側。切り替えの記録の最後の行の側。切り替えの記録のないスキルは、取り込んだスキル(表 sf_old_skill に行がある)なら旧、そのほかは新(厳しい側)。
CREATE VIEW skill_side AS
SELECT k.name AS skill, coalesce((SELECT w.side FROM skill_switch w WHERE w.skill = k.name ORDER BY w.seq DESC LIMIT 1), (SELECT '旧' FROM sf_old_skill o WHERE o.skill = k.name), '新') AS side FROM skill k;
-- スキル 1 本ごとの、正がどちらか(1 行が 1 本)。「DB」は、DB の行を直すと、書き出しが変わる。「ファイル」は、旧へ戻しているスキルで、書き出しのファイル(表 back_file)を直す。切り替えの記録(表 skill_switch)だけから決まるので、記録と食い違う値を持てない。
CREATE VIEW skill_master AS
SELECT x.skill, CASE WHEN x.side = '旧' AND EXISTS (SELECT 1 FROM skill_switch w WHERE w.skill = x.skill) THEN 'ファイル' ELSE 'DB' END AS master FROM skill_side x;
-- 正がファイルのスキルは、DB の行を直して版を登録することを断る。検査も、DB の版の中身でなく、ファイルを見た結果になるので、断る
CREATE TRIGGER skill_version_master BEFORE INSERT ON skill_version
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (SELECT m.master FROM skill_master m WHERE m.skill = NEW.skill) = 'ファイル'
BEGIN SELECT RAISE(ABORT, '正がファイルのスキルは、DB で直せない'); END;
CREATE TRIGGER sf_check_master BEFORE INSERT ON sf_check
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (SELECT m.master FROM skill_master m WHERE m.skill = NEW.skill) = 'ファイル'
BEGIN SELECT RAISE(ABORT, '正がファイルのスキルの検査は、登録できない(検査したファイルの中身の版が、DB にない)'); END;
-- スクリプトを TypeScript の構文の木で読んだ結果。hash は、拡張子と中身から計算した値なので、中身が変わらない間は、読み直さなくても同じ結果になる(TypeScript のない PC でも、文を直せる)。行は、読んだコマンドだけが書く(直しの sql では書けない)。
CREATE TABLE script_read (
  hash TEXT NOT NULL PRIMARY KEY CHECK (length(hash) = 64 AND hash NOT GLOB '*[^0-9a-f]*'),
  specs TEXT NOT NULL CHECK (json_type(specs) = 'array'),     -- 読み込む先の字(import、export … from、import()、require())
  strings TEXT NOT NULL CHECK (json_type(strings) = 'array')  -- 文字列の全部(コメントは入らない)
) STRICT, WITHOUT ROWID;
CREATE TRIGGER script_read_no_update BEFORE UPDATE ON script_read
BEGIN SELECT RAISE(ABORT, 'スクリプトを読んだ結果は、書き換えられない'); END;
CREATE TRIGGER script_read_no_delete BEFORE DELETE ON script_read
BEGIN SELECT RAISE(ABORT, 'スクリプトを読んだ結果は、消せない'); END;
-- 旧へ戻したスキルの、今、書き出すファイル。1 行が 1 つのファイルで、中身そのものを持つ。はじめは旧の全ファイル(表 legacy_file)と同じで、旧のまま直すと、この行が変わる(表 legacy_file は変わらない)。
-- 切り替えの記録の最後の行が「旧」のスキルは、書き出しの中身を、DB の文の行でなく、この行から作る。行を変えられるのは、旧へ戻している間だけ。新へ切り替えたあとも、行は残る(もう一度旧へ戻すと、この中身に戻る)。
CREATE TABLE back_file (
  skill TEXT NOT NULL REFERENCES legacy_skill(skill) ON UPDATE CASCADE,
  path TEXT NOT NULL CHECK (length(path) > 0 AND path NOT GLOB '/*' AND path NOT GLOB '*..*'),
  body BLOB NOT NULL,
  PRIMARY KEY (skill, path)
) STRICT, WITHOUT ROWID;
CREATE TRIGGER back_file_insert BEFORE INSERT ON back_file
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (SELECT x.side FROM skill_side x WHERE x.skill = NEW.skill) IS NOT '旧'
BEGIN SELECT RAISE(ABORT, '旧へ戻したスキルのファイルは、旧へ戻している間だけ、変えられる'); END;
CREATE TRIGGER back_file_update BEFORE UPDATE OF path, body ON back_file
WHEN (SELECT x.side FROM skill_side x WHERE x.skill = OLD.skill) IS NOT '旧'
BEGIN SELECT RAISE(ABORT, '旧へ戻したスキルのファイルは、旧へ戻している間だけ、変えられる'); END;
CREATE TRIGGER back_file_delete BEFORE DELETE ON back_file
WHEN (SELECT x.side FROM skill_side x WHERE x.skill = OLD.skill) IS NOT '旧'
BEGIN SELECT RAISE(ABORT, '旧へ戻したスキルのファイルは、旧へ戻している間だけ、変えられる'); END;
-- 旧と新の結果が違う項目。1 行が、1 つのケースの、1 つの項目。
CREATE VIEW behavior_found AS
SELECT o.skill, o.case_id, x.what FROM behavior_run o JOIN behavior_run n ON n.skill = o.skill AND n.case_id = o.case_id AND n.side = '新'
JOIN (SELECT '終了コード' AS what UNION ALL SELECT '出力' UNION ALL SELECT '質問する所' UNION ALL SELECT '止まる条件' UNION ALL SELECT '作るファイル' UNION ALL SELECT '判定') x
 WHERE o.side = '旧' AND CASE x.what WHEN '終了コード' THEN o.exit_code IS NOT n.exit_code WHEN '出力' THEN o.output_hash IS NOT n.output_hash WHEN '質問する所' THEN o.questions IS NOT n.questions
   WHEN '止まる条件' THEN o.stops IS NOT n.stops WHEN '作るファイル' THEN o.files IS NOT n.files ELSE o.verdict IS NOT n.verdict END;
-- 理由と承認のない違い。1 行でもあるスキルは、新に切り替えられない。
CREATE VIEW behavior_open AS
SELECT f.skill, f.case_id, f.what FROM behavior_found f WHERE NOT EXISTS (SELECT 1 FROM behavior_diff d WHERE d.skill = f.skill AND d.case_id = f.case_id AND d.what = f.what);

-- ======================================================================
-- K. 検査の指摘
-- ======================================================================
-- 検査の指摘。1 行が、1 つの指摘。指摘は、書き出した md でなく、DB の行(表、主キー、列、行の中の行の番号)を指す。直しは、その行に行う。
-- source が textlint と「切れたリンク」の行は、直すコマンドが、直しのたびに作り直す。「検査のスキル」と「危険の検査」の行は、検査が登録する。
-- state が「前からある」の指摘は、直しを止めない。直しが新しく作った指摘だけが、直しを止める。
CREATE TABLE finding (
  source TEXT NOT NULL CHECK (source IN ('textlint', '書かない語', '切れたリンク', '検査のスキル')),
  tbl TEXT NOT NULL, pk TEXT NOT NULL, col TEXT NOT NULL,              -- 指す行の、表、主キーの値(2 つ以上の列は / でつなぐ)、列
  line INTEGER NOT NULL CHECK (line > 0),                              -- 列の値の中の、行の番号
  rule TEXT NOT NULL CHECK (length(trim(rule)) > 0),
  message TEXT NOT NULL CHECK (length(trim(message)) > 0),
  text TEXT NOT NULL,                                                  -- 指摘した行の文。行を追加して番号がずれても、同じ指摘だと分かるように持つ
  state TEXT NOT NULL DEFAULT '前からある' CHECK (state IN ('前からある', '直さない')),
  reason TEXT,                                                         -- 直さないと決めた理由
  CHECK ((state = '直さない') = (reason IS NOT NULL AND length(trim(reason)) > 0)),
  PRIMARY KEY (source, tbl, pk, col, line, rule, message),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (tbl IS NULL OR length(trim(tbl)) > 0), CHECK (pk IS NULL OR length(trim(pk)) > 0), CHECK (col IS NULL OR length(trim(col)) > 0), CHECK (text IS NULL OR length(trim(text)) > 0)
) STRICT, WITHOUT ROWID;
-- 指摘は、ある表の、ある列だけを指せる
CREATE TRIGGER finding_target_insert BEFORE INSERT ON finding
WHEN NOT EXISTS (SELECT 1 FROM pragma_table_info(NEW.tbl) WHERE name = NEW.col) AND NOT (NEW.tbl = 'component' AND NEW.col = 'body')
BEGIN SELECT RAISE(ABORT, '指摘が指す表か列が、ない'); END;
CREATE TRIGGER finding_target_update BEFORE UPDATE OF tbl, col ON finding
WHEN NOT EXISTS (SELECT 1 FROM pragma_table_info(NEW.tbl) WHERE name = NEW.col) AND NOT (NEW.tbl = 'component' AND NEW.col = 'body')
BEGIN SELECT RAISE(ABORT, '指摘が指す表か列が、ない'); END;

-- ======================================================================
-- L. リンクと、AI が読んでいた条件を制約にする表
-- ======================================================================
-- 外のページの URL。1 行が 1 つの URL。use_kind は、使い方: 外のページ(開いて確かめる)、名前として使う($schema のように、開かない)、架空か手元(example.com、localhost)。
CREATE TABLE url (
  url TEXT NOT NULL PRIMARY KEY CHECK (url GLOB 'http*://?*.?*' AND url NOT GLOB '* *'),
  use_kind TEXT NOT NULL CHECK (use_kind IN ('外のページ', '名前として使う', '架空か手元'))
) STRICT, WITHOUT ROWID;
-- URL を使う所。1 行が、スキルと、URL と、使う所(表と列か、ファイルのパス)の組。
CREATE TABLE url_use (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE, url TEXT NOT NULL REFERENCES url(url) ON UPDATE CASCADE, place TEXT NOT NULL CHECK (length(trim(place)) > 0),
  PRIMARY KEY (skill, url, place)
) STRICT, WITHOUT ROWID;
-- URL を開いて確かめた結果。1 行が、1 回の確かめ。「確かめられなかった」(通信できない、証明書を確かめられない)は、開けたとも切れているとも数えない。
CREATE TABLE url_check (
  url TEXT NOT NULL REFERENCES url(url) ON UPDATE CASCADE ON DELETE CASCADE,
  checked_at TEXT NOT NULL CHECK (checked_at GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]' AND date(checked_at) IS checked_at),
  result TEXT NOT NULL CHECK (result IN ('開けた', '切れている', '断られた', '確かめられなかった')),  -- 断られた: 相手が自動の確認を断った(401、403)
  code INTEGER,                                                        -- HTTP の状態の番号
  PRIMARY KEY (url, checked_at),
  CHECK ((result = '開けた') = (code IS NOT NULL AND code BETWEEN 200 AND 399)),
  CHECK (result <> '切れている' OR (code IS NOT NULL AND code IN (404, 410))),
  CHECK (result <> '断られた' OR (code IS NOT NULL AND code IN (401, 403)))
) STRICT, WITHOUT ROWID;
-- 確かめが足りない URL。1 行が、スキルと URL。外のページの URL のうち、一度も開けていない、最後の結果が切れている、最後に開けたのが 30 日より前、のどれか。
CREATE VIEW url_bad AS
SELECT u.skill, u.url, CASE WHEN l.url IS NULL AND EXISTS (SELECT 1 FROM url_check r WHERE r.url = u.url AND r.result = '断られた') THEN '相手が自動の確認を断った' WHEN l.url IS NULL THEN '確かめていない' WHEN l.result = '切れている' THEN '切れている' ELSE '30 日より前に確かめた' END AS why
FROM url_use u JOIN url x ON x.url = u.url
LEFT JOIN (SELECT c.url, c.result, c.checked_at FROM url_check c WHERE c.result IN ('開けた', '切れている') AND c.checked_at = (SELECT max(d.checked_at) FROM url_check d WHERE d.url = c.url AND d.result IN ('開けた', '切れている'))) l ON l.url = u.url
WHERE x.use_kind = '外のページ' AND (l.url IS NULL OR l.result = '切れている' OR l.checked_at < date('now', '-30 days'));
-- 文の中の URL のうち、登録していない URL が残る文。1 行が、1 つの文(step の文、全体の決まりなどの箇条書き、章の文)。
-- 文から、そのスキルが使う所として登録した URL(表 url_use)を、長い順に、1 つずつ全部除いて、まだ URL が残る文を出す。登録した URL が 1 つあっても、登録していない URL が混じっていれば、出る。
CREATE VIEW raw_url_left AS
WITH RECURSIVE urls(skill, n, url) AS (SELECT u.skill, row_number() OVER (PARTITION BY u.skill ORDER BY length(u.url) DESC, u.url), u.url FROM (SELECT DISTINCT skill, url FROM url_use) u),
texts(skill, place, t) AS (
  SELECT l.skill, 'step ' || l.step_key || ' の ' || l.seq || ' 行目', l.text FROM step_line_all l WHERE l.kind = '文' AND l.text GLOB '*http*://*'
  UNION ALL SELECT b.skill, b.section || ' の ' || b.seq || ' 行目', b.text FROM skill_bullet_v b WHERE b.text GLOB '*http*://*'
  UNION ALL SELECT x.skill, '章「' || x.section || '」の ' || x.seq || ' 行目', x.text FROM skill_text_v x WHERE x.kind = '文' AND x.text GLOB '*http*://*'),
rest(skill, place, i, t) AS (SELECT skill, place, 0, t FROM texts UNION ALL SELECT r.skill, r.place, r.i + 1, replace(r.t, g.url, '') FROM rest r JOIN urls g ON g.skill = r.skill AND g.n = r.i + 1)
SELECT r.skill, r.place, r.t AS left_text FROM rest r WHERE r.i = (SELECT count(*) FROM urls g WHERE g.skill = r.skill) AND r.t GLOB '*http*://*';
-- スクリプトの中の参照(⟦step:…⟧、⟦file:…⟧、⟦name:…⟧)のうち、その部品を使うスキルに、指す step かファイルがないもの。
CREATE VIEW component_ref_bad AS
SELECT DISTINCT f.skill, r.component, r.target, r.key FROM component_ref r JOIN skill_file f ON f.component = r.component
WHERE (r.target = 'step' AND NOT EXISTS (SELECT 1 FROM step s WHERE s.skill = f.skill AND s.step_key = r.key))
   OR (r.target = 'ファイル' AND NOT EXISTS (SELECT 1 FROM skill_file x WHERE x.skill = f.skill AND x.path = r.key))
   OR (r.target = 'ファイルの名前' AND NOT EXISTS (SELECT 1 FROM skill_file x WHERE x.skill = f.skill AND (x.path = r.key OR x.path LIKE '%/' || r.key)));

-- スキルの役割と、扱う対象。1 行が 1 本のスキル。名前の最初の語は、役割の語と同じ(CHECK)。突き合わせる、直す、規約を直すスキルは、同じ対象に 1 本だけ(索引)。
CREATE TABLE skill_role (
  skill TEXT NOT NULL PRIMARY KEY REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,
  verb TEXT NOT NULL, one_per_target INTEGER NOT NULL,
  target TEXT NOT NULL CHECK (length(trim(target)) > 0),               -- 扱う対象。例: 画面の崩れ
  FOREIGN KEY (verb, one_per_target) REFERENCES skill_verb(verb, one_per_target) ON UPDATE CASCADE,
  CHECK (skill GLOB verb || '-?*')
) STRICT, WITHOUT ROWID;
CREATE UNIQUE INDEX skill_role_one ON skill_role(verb, target) WHERE one_per_target = 1;
-- 判断の問いの答えと、次の問い。1 行が、問いと、答えの組。答えは、はい、いいえ、決まらない、の 3 つだけ。次の問いは、後ろの問いだけ。
CREATE TABLE judge_answer (
  skill TEXT NOT NULL, step_key TEXT NOT NULL, seq INTEGER NOT NULL,
  answer TEXT NOT NULL CHECK (answer IN ('はい', 'いいえ', '決まらない')), next_seq INTEGER,
  PRIMARY KEY (skill, step_key, seq, answer),
  FOREIGN KEY (skill, step_key, seq) REFERENCES judge_question(skill, step_key, seq) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, step_key, next_seq) REFERENCES judge_question(skill, step_key, seq) ON UPDATE CASCADE,
  CHECK (next_seq IS NULL OR next_seq > seq)
) STRICT, WITHOUT ROWID;
-- 残るファイルの形。1 行が、拡張子と、読む相手。値を決める表。
CREATE TABLE file_form (ext TEXT NOT NULL PRIMARY KEY, reader TEXT NOT NULL CHECK (reader IN ('人', 'データ', '外の決まり', '秘密')),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (ext IS NULL OR length(trim(ext)) > 0)
) STRICT, WITHOUT ROWID;
INSERT INTO file_form(ext, reader) VALUES ('.html', '人'), ('.json', 'データ'), ('.env', '秘密'), ('DESIGN.md', '外の決まり'), ('.ts', '外の決まり'), ('.db', '外の決まり'),
  ('プロジェクトのファイル', '外の決まり');  -- 使う人のプロジェクトのファイル(画面のファイルなど)。形は、プロジェクトが決める
-- スキルが残すファイル。1 行が 1 つのファイル。使う人が書くのは、秘密のファイルだけ。JSON は、形のファイルと、識別と番号の欄を持つ。
CREATE TABLE kept_file (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE, name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  ext TEXT NOT NULL REFERENCES file_form(ext) ON UPDATE CASCADE,
  writer TEXT NOT NULL CHECK (writer IN ('スクリプト', '実行者', '使う人')),
  schema_path TEXT, id_field TEXT, no_field TEXT,
  PRIMARY KEY (skill, name),
  CHECK ((writer = '使う人') = (ext = '.env')),
  CHECK ((ext = '.json') = (schema_path IS NOT NULL)),
  CHECK (ext <> '.json' OR (id_field IS '識別' AND no_field IS '番号')),
  -- schema_path は、スキルの中のファイルか、共通のファイルの、どちらか片方のパス(ビュー sf_file_of。外部キーの代わりは、トリガー sf_common_ref_kept_file_*)
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (id_field IS NULL OR length(trim(id_field)) > 0), CHECK (no_field IS NULL OR length(trim(no_field)) > 0)
) STRICT, WITHOUT ROWID;
-- 実際に動かして見つけた、書いたファイルと消したファイル。1 行が、1 つの動きと、パス。書いたファイルは、最終出力か中間成果物の行を指す。消してよいのは、中間成果物だけ。
CREATE TABLE run_trace (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE, act TEXT NOT NULL CHECK (act IN ('書く', '消す')), path TEXT NOT NULL CHECK (length(trim(path)) > 0),
  output TEXT, artifact TEXT,
  existed INTEGER NOT NULL DEFAULT 0 CHECK (existed IN (0, 1)),          -- 書く前から、そのファイルがあったか(受け取った物を変えたか)
  script TEXT,                                                         -- 書いたか消したスクリプトの部品(分かるとき)
  PRIMARY KEY (skill, act, path),
  FOREIGN KEY (skill, output) REFERENCES skill_output(skill, name) ON UPDATE CASCADE,
  FOREIGN KEY (skill, artifact) REFERENCES skill_artifact(skill, name) ON UPDATE CASCADE,
  CHECK ((output IS NULL) <> (artifact IS NULL)),
  CHECK (act = '書く' OR artifact IS NOT NULL),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (script IS NULL OR length(trim(script)) > 0)
) STRICT, WITHOUT ROWID;
-- ユーザーに聞く step の、聞き方。1 行が 1 つの step。聞き方は、件数の上限から決まる(4 件までは選択肢、10 件までは番号付きの一覧、それより多いときは 10 件ずつの一覧)。
CREATE TABLE ask_form (
  skill TEXT NOT NULL, step_key TEXT NOT NULL, max_items INTEGER NOT NULL CHECK (max_items > 0), way TEXT NOT NULL,
  PRIMARY KEY (skill, step_key), FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE,
  CHECK (way = CASE WHEN max_items <= 4 THEN '選択肢' WHEN max_items <= 10 THEN '番号付きの一覧' ELSE '10 件ずつの一覧' END),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (way IS NULL OR length(trim(way)) > 0)
) STRICT, WITHOUT ROWID;
-- 確かめに外れたときに、直す回数の上限。1 行が 1 つの step。2 回のほかの回数は、ユーザーに聞いた記録を持つ。
CREATE TABLE fix_limit (
  skill TEXT NOT NULL, step_key TEXT NOT NULL, times INTEGER NOT NULL DEFAULT 2 CHECK (times > 0), asked TEXT,
  PRIMARY KEY (skill, step_key), FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE,
  CHECK (times = 2 OR (asked IS NOT NULL AND length(trim(asked)) > 0))
) STRICT, WITHOUT ROWID;
-- 突き合わせのスキルと、修正のスキルの組。1 行が 1 組。2 本は、同じ形の指摘の一覧(list_form)を持つ(トリガー)。
CREATE TABLE skill_pair (
  checker TEXT NOT NULL REFERENCES skill_role(skill) ON UPDATE CASCADE, fixer TEXT NOT NULL REFERENCES skill_role(skill) ON UPDATE CASCADE,
  list_form TEXT NOT NULL REFERENCES content(hash), screen TEXT NOT NULL REFERENCES content(hash),
  PRIMARY KEY (checker, fixer),
  CHECK (checker GLOB 'checking-*' AND fixer GLOB 'fixing-*')
) STRICT, WITHOUT ROWID;
CREATE TRIGGER skill_pair_same_insert BEFORE INSERT ON skill_pair
WHEN EXISTS (SELECT 1 FROM (SELECT NEW.checker AS s UNION SELECT NEW.fixer) k WHERE NOT EXISTS (SELECT 1 FROM skill_file f JOIN component c ON c.name = f.component WHERE f.skill = k.s AND c.hash = NEW.list_form))
BEGIN SELECT RAISE(ABORT, '突き合わせと修正が、同じ形の指摘の一覧を持っていない'); END;
-- スキルの名前の変更の途中(前の名前のスキルが、もうない)は、見ない。ファイルの行の名前が、この表の行より後に変わることがあるためである
CREATE TRIGGER skill_pair_same_update BEFORE UPDATE ON skill_pair
WHEN NOT (NEW.list_form IS OLD.list_form AND (NOT EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.checker) OR NOT EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.fixer))) AND EXISTS (SELECT 1 FROM (SELECT NEW.checker AS s UNION SELECT NEW.fixer) k WHERE NOT EXISTS (SELECT 1 FROM skill_file f JOIN component c ON c.name = f.component WHERE f.skill = k.s AND c.hash = NEW.list_form))
BEGIN SELECT RAISE(ABORT, '突き合わせと修正が、同じ形の指摘の一覧を持っていない'); END;
-- 2 つ以上の step が使ってよいスクリプトと、その理由。1 行が 1 本のスクリプト。行のないスクリプトを 2 つ以上の step が使うと、違反の一覧に出る。
CREATE TABLE script_many (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE, path TEXT NOT NULL,
  why TEXT NOT NULL CHECK (why IN ('前提ツールの確かめ', '手順の進め方', 'AI の結果の確かめ', '書く前と書いたあとの確かめ', '引数の違い')),
  PRIMARY KEY (skill, path)  -- path は、スキルの中のファイルか、共通のファイルの、どちらか片方のパス(ビュー sf_file_of)
) STRICT, WITHOUT ROWID;
-- 合格の条件を、見るものと状態に分けた行。1 行が 1 つの条件。見るものは、受け渡す値の行を指す(作っていない物を、条件に書けない)。
CREATE TABLE phase_cond (
  skill TEXT NOT NULL, phase_key TEXT NOT NULL, seq INTEGER NOT NULL, subject TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('ある', 'ない', '値を持つ', '件数が', '同じ', '終了コードが 0')), num INTEGER,
  PRIMARY KEY (skill, phase_key, seq),
  FOREIGN KEY (skill, phase_key) REFERENCES phase(skill, phase_key) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, subject) REFERENCES step_value(skill, name) ON UPDATE CASCADE,
  CHECK ((state = '件数が') = (num IS NOT NULL))
) STRICT, WITHOUT ROWID;
-- やり直しの step が終わる条件。1 行が 1 つの step。合格の条件の行を指す(条件のない終わり方を、書けない)。
CREATE TABLE retry_end (
  skill TEXT NOT NULL, step_key TEXT NOT NULL, phase_key TEXT NOT NULL, seq INTEGER NOT NULL,
  PRIMARY KEY (skill, step_key), FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, phase_key, seq) REFERENCES phase_cond(skill, phase_key, seq) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;
CREATE TRIGGER retry_end_kind_insert BEFORE INSERT ON retry_end
WHEN (SELECT s.kind FROM step s WHERE s.skill = NEW.skill AND s.step_key = NEW.step_key) IS NOT 'やり直し'
BEGIN SELECT RAISE(ABORT, 'やり直しの終わりは、やり直しの step だけが持つ'); END;
CREATE TRIGGER retry_end_kind_update BEFORE UPDATE OF step_key ON retry_end
WHEN NEW.step_key IS NOT OLD.step_key AND (SELECT s.kind FROM step s WHERE s.skill = NEW.skill AND s.step_key = NEW.step_key) IS NOT 'やり直し'
BEGIN SELECT RAISE(ABORT, 'やり直しの終わりは、やり直しの step だけが持つ'); END;
-- 開始時の入力を聞く step。1 行が 1 つの入力。聞く step は、phase 2 の step だけ(トリガー)。
CREATE TABLE input_ask (
  skill TEXT NOT NULL, input TEXT NOT NULL, step_key TEXT NOT NULL,
  PRIMARY KEY (skill, input),
  FOREIGN KEY (skill, input) REFERENCES skill_input(skill, name) ON UPDATE CASCADE ON DELETE CASCADE, FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE TRIGGER input_ask_phase_insert BEFORE INSERT ON input_ask
WHEN (SELECT n.phase_no FROM step_number n WHERE n.skill = NEW.skill AND n.step_key = NEW.step_key) IS NOT 2
BEGIN SELECT RAISE(ABORT, '開始時の入力は、phase 2 で聞く'); END;
CREATE TRIGGER input_ask_phase_update BEFORE UPDATE OF step_key ON input_ask
WHEN NEW.step_key IS NOT OLD.step_key AND (SELECT n.phase_no FROM step_number n WHERE n.skill = NEW.skill AND n.step_key = NEW.step_key) IS NOT 2
BEGIN SELECT RAISE(ABORT, '開始時の入力は、phase 2 で聞く'); END;
-- 中止の理由。1 行が 1 つの中止。「決まらない」は AI の step だけ、「ユーザーが中止を選んだ」はユーザー確認の step だけが持てる。
CREATE TABLE stop_cause (
  skill TEXT NOT NULL, step_key TEXT NOT NULL, seq INTEGER NOT NULL, kind TEXT NOT NULL,
  cause TEXT NOT NULL CHECK (cause IN ('動作が失敗した', '決まらない', 'ユーザーが中止を選んだ')),
  PRIMARY KEY (skill, step_key, seq),
  FOREIGN KEY (skill, step_key, kind) REFERENCES step(skill, step_key, kind) ON UPDATE CASCADE ON DELETE CASCADE,
  CHECK (cause <> '決まらない' OR kind = 'AI'), CHECK (cause <> 'ユーザーが中止を選んだ' OR kind = 'ユーザー確認')
) STRICT, WITHOUT ROWID;
-- 2 か所以上に書いてよい文(雛形が決めた文)。1 行が 1 つの文。行のない 40 字以上の文が 2 か所以上にあると、違反の一覧に出る。
-- body は、番号の参照記号(⟦番号⟧)の中を除いた形(⟦⟧)で持つ。番号の参照記号は、スキルごとに、作り直すと振り直されるので、参照記号の中を除いた形どうしで比べる(ビュー sf_text_key)。文の中の普通の数字は、そのまま持つ
CREATE VIEW shared_text AS SELECT body FROM text_body WHERE may_share = 1;
CREATE TRIGGER shared_text_insert INSTEAD OF INSERT ON shared_text BEGIN
  SELECT RAISE(ABORT, 'UNIQUE constraint failed: shared_text.body') WHERE EXISTS (SELECT 1 FROM text_body WHERE body = NEW.body AND may_share = 1);
  UPDATE text_body SET may_share = 1 WHERE body = NEW.body;
  INSERT INTO text_body(body, may_share) SELECT NEW.body, 1 WHERE NOT EXISTS (SELECT 1 FROM text_body WHERE body = NEW.body);
END;
CREATE TRIGGER shared_text_delete INSTEAD OF DELETE ON shared_text BEGIN
  UPDATE text_body SET may_share = 0 WHERE body = OLD.body;
  DELETE FROM text_body WHERE body = OLD.body AND NOT EXISTS (SELECT 1 FROM sf_text_used u WHERE u.text_id = text_body.id);
END;
-- 40 字以上の文の、番号の参照記号(⟦番号⟧)の中を除いた形。1 行が、1 つの文(step の本文の文、章の箇条書き、章の文)。番号の参照記号は、スキルごとに、作り直すと振り直されるので、同じ文かどうかは、この形で比べる。文の中の普通の数字は、除かない
CREATE VIEW sf_text_key AS
SELECT 'step_line' AS tbl, l.skill, l.step_key AS k, l.seq, b.body FROM step_line_ref_all l JOIN text_body b ON b.id = l.text_id WHERE l.kind = '文' AND length(b.body) + coalesce((SELECT sum(length(j.value)) FROM json_each(l.marks) j), 0) >= 40
UNION ALL SELECT 'skill_bullet', l.skill, l.section, l.seq, b.body FROM skill_bullet l JOIN text_body b ON b.id = l.text_id WHERE length(b.body) + coalesce((SELECT sum(length(j.value)) FROM json_each(l.marks) j), 0) >= 40
UNION ALL SELECT 'skill_text', l.skill, l.section, l.seq, b.body FROM skill_text l JOIN text_body b ON b.id = l.text_id WHERE l.kind = '文' AND length(b.body) + coalesce((SELECT sum(length(j.value)) FROM json_each(l.marks) j), 0) >= 40;
-- 同じ長い文が、2 か所以上にある所。1 行が、文と、数。
CREATE VIEW text_twice AS
SELECT v.text, t.n, t.skills FROM (
  SELECT count(*) AS n, count(DISTINCT l.skill) AS skills, min(l.skill) AS skill, l.text_id, l.marks FROM step_line_ref_all l JOIN text_body b ON b.id = l.text_id
   WHERE l.kind = '文' AND b.may_share = 0 AND length(b.body) + coalesce((SELECT sum(length(j.value)) FROM json_each(l.marks) j), 0) >= 40 GROUP BY l.text_id, l.marks HAVING count(*) > 1) t
JOIN step_line_all v ON (v.skill, v.step_key, v.seq) = (SELECT o.skill, o.step_key, o.seq FROM step_line_ref_all o WHERE o.text_id = t.text_id AND o.marks IS t.marks AND o.kind = '文' LIMIT 1);
-- 0 件のときの動き。1 行が 1 つの step。中止する step か、動きの文の、どちらか 1 つを持つ。
CREATE TABLE zero_case (
  skill TEXT NOT NULL, step_key TEXT NOT NULL, stop_step TEXT, action TEXT,
  PRIMARY KEY (skill, step_key), FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, stop_step) REFERENCES step(skill, step_key) ON UPDATE CASCADE,
  CHECK ((stop_step IS NULL) <> (action IS NULL)),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (action IS NULL OR length(trim(action)) > 0)
) STRICT, WITHOUT ROWID;
-- 新のスキルの step の文のうち、登録していない山かっこの値(<…>。中が日本語で始まる物)が残る行。1 行が、step の文の 1 行。
-- 文から、登録した名前の山かっこ(表 step_value、skill_input、skill_output、skill_artifact の name)を、1 つずつ全部除いて、まだ山かっこが残る行を出す。登録した値が 1 つあっても、登録していない値が混じっていれば、出る。
CREATE VIEW raw_value_left AS
WITH RECURSIVE tags(skill, n, tag) AS (
  SELECT u.skill, row_number() OVER (PARTITION BY u.skill ORDER BY u.tag), u.tag FROM (
    SELECT skill, '<' || name || '>' AS tag FROM step_value UNION SELECT skill, '<' || name || '>' FROM skill_input UNION SELECT skill, '<' || name || '>' FROM skill_output UNION SELECT skill, '<' || name || '>' FROM skill_artifact) u),
rest(skill, step_key, seq, i, t) AS (
  SELECT l.skill, l.step_key, l.seq, 0, l.text FROM step_line_all l JOIN skill_side x ON x.skill = l.skill AND x.side = '新' WHERE l.kind = '文' AND l.text GLOB '*<[^ -~]*>*'
  UNION ALL SELECT r.skill, r.step_key, r.seq, r.i + 1, replace(r.t, g.tag, '') FROM rest r JOIN tags g ON g.skill = r.skill AND g.n = r.i + 1)
SELECT r.skill, r.step_key, r.seq, r.t AS left_text FROM rest r
 WHERE r.i = (SELECT count(*) FROM tags g WHERE g.skill = r.skill) AND r.t GLOB '*<[^ -~]*>*';
-- 「適切に」と「様々」は、textlint の辞書が見るので、この表には入れない(同じ語を、2 つの仕組みで見ない)
INSERT INTO ng_text(pattern, why) VALUES ('*必要に応じて*', '何を、が付かない語'), ('*Read ツール*', 'ツールの英語の名前'), ('*Bash ツール*', 'ツールの英語の名前');

-- ======================================================================
-- M. DB の制約だけでは決まらない条件の、置き場
-- ======================================================================
-- DB の制約だけでは決まらない条件と、その条件を見る、ただ 1 つの置き場。1 行が 1 つの条件。1 つの条件は、1 つの置き場だけが見る。
-- place は、置き場: 「規約違反を止めるDB制約」(版を登録するときに、DB の制約とトリガーが、登録を止める。スキルのスクリプトは動かさない。マークは付けない)か、
-- スキルの検査の 3 種のうちの「安全性」「品質」(検査の結果は、表 sf_check に入り、マークになる)。動作確認の検査は、条件の行を持たない(実際にスキルを使って、最終出力まで進める)。
-- how は、見方: 制約(DB の制約か、違反を探すビュー)、文と行(ツールが、文と DB の行を読んで、結果を、表 scan_run と scan_hit に書く。止めるのは、トリガー)、動かす(スクリプトを動かす)、AI の指摘(AI が、観点 view_name で読んで、指摘を出す。合否は、AI が決めない)。
-- command は、見る制約か、部品の名前。scope_note は、条件の一部しか見ていないときの、見ている範囲と、見ていない範囲。
CREATE TABLE must_check (
  id INTEGER NOT NULL PRIMARY KEY, rule TEXT NOT NULL, cond TEXT NOT NULL,
  place TEXT NOT NULL CHECK (place IN ('規約違反を止めるDB制約', '安全性', '品質')),
  how TEXT NOT NULL CHECK (how IN ('制約', '文と行', '動かす', 'AI の指摘')),
  command TEXT CHECK (command IS NULL OR length(trim(command)) > 0),
  view_name TEXT CHECK (view_name IS NULL OR view_name IN ('安全', '要らない文', '見た目')),
  scope_note TEXT CHECK (scope_note IS NULL OR length(trim(scope_note)) > 0),
  UNIQUE (rule, cond), UNIQUE (id, place), UNIQUE (id, view_name),
  CHECK ((how = 'AI の指摘') = (view_name IS NOT NULL)), CHECK ((how = 'AI の指摘') = (command IS NULL)),
  CHECK (place <> '規約違反を止めるDB制約' OR how IN ('制約', '文と行')),              -- 規約違反を止めるDB制約は、スキルのスクリプトを動かさず、AI にも読ませない
  CHECK (place = '規約違反を止めるDB制約' OR how IN ('動かす', 'AI の指摘')),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (rule IS NULL OR length(trim(rule)) > 0), CHECK (cond IS NULL OR length(trim(cond)) > 0)
) STRICT;
-- 条件の一覧は、残る条件.json の 49 個から、数えない 5 個を除いた 44 個と、同梱のテストの条件(50 番)の、45 個。id は、50 番のほかは、残る条件.json の番号。
INSERT INTO must_check(id, rule, cond, place, how, command, view_name, scope_note) VALUES
  (3, '書き方 2-3', 'リファレンスの中のリンク先が、決まった相手だけか', '規約違反を止めるDB制約', '文と行', '試し/品質の検査の部品.mjs(動かさずに決まる条件)', NULL, NULL),
  (10, '書き方 5-3', 'SKILL.md の行の 7 割以上が、互いに違う行か', '規約違反を止めるDB制約', '文と行', '試し/品質の検査の部品.mjs(動かさずに決まる条件)', NULL, NULL),
  (17, '書き方 6-11', '確かめのスクリプトが、欠けた値、空の値、決まった値の外を止めるか', '品質', '動かす', '試し/品質の検査の部品.mjs(同梱のテストを動かした記録)', NULL, NULL),
  (18, '書き方 7-1', 'スクリプトが実行できるファイルで、決まった 1 行目を持つか', '規約違反を止めるDB制約', '文と行', '試し/品質の検査の部品.mjs(動かさずに決まる条件)', NULL, NULL),
  (19, '書き方 7-2', '案内と見本を作り直して、同じになるか', '品質', '動かす', 'guide.html を 2 回作って比べる', NULL, NULL),
  (20, '書き方 7-3', '共通の CSS の写しが同じで、色や余白を変数で書いているか', '品質', '動かす', '試し/品質の検査の部品.mjs(同梱のテストを動かした記録)', NULL, NULL),
  (26, '書き方 10-7', 'zip に、決まった物が正しい版で入るか', '品質', '動かす', 'zip を作って、共通のファイルの版を確かめる', NULL, NULL),
  (30, '書き方 11-5', '文字をプログラムとして動かす書き方(eval など)がないか', '安全性', '動かす', 'check-code-risk.mjs', NULL, NULL),
  (31, '書き方 11-6', '使うツールに、知られた弱点がないか', '安全性', '動かす', 'check-dependencies.mjs', NULL, NULL),
  (32, '書き方 11-7', 'ライセンスが、配ってよい物か', '安全性', '動かす', 'check-license.mjs', NULL, NULL),
  (38, '書き方 14-5', '同じ文を、2 か所に持っていないか', '規約違反を止めるDB制約', '制約', '違反を探すビュー(同じ長い文)', NULL, NULL),
  (39, '書き方 14-6', '前の回と同じ指摘だと、見分けられるか', '品質', '動かす', '試し/品質の検査の部品.mjs(同梱のテストを動かした記録)', NULL, '前の回で直さないと決めた指摘の記録は、見ていない'),
  (40, '書き方 14-7', '中身が変わったあとに、古い承認を使っていないか', '品質', '動かす', '試し/品質の検査の部品.mjs(同梱のテストを動かした記録)', NULL, '件数による聞き方は、見ていない(表 ask_form が持つ)'),
  (4, '書き方 2-4', 'パスの区切りが「/」か', '規約違反を止めるDB制約', '文と行', '試し/品質の検査の部品.mjs(動かさずに決まる条件)', NULL, NULL),
  (14, '書き方 6-3', '作る物が、表に全部挙がっているか', '品質', '動かす', '試し/品質の検査の部品.mjs(同梱のテストを動かした記録)', NULL, NULL),
  (15, '書き方 6-6', '中身が同じファイルを、書き直していないか', '品質', '動かす', '試し/品質の検査の部品.mjs(同梱のテストを動かした記録)', NULL, '見るのは、同じ中身の書き直しだけ。上書きと削除の前にユーザーに聞くことは、見ていない'),
  (16, '書き方 6-7', '消してよい物だけを消すか', '品質', '動かす', '試し/品質の検査の部品.mjs(同梱のテストを動かした記録)', NULL, '見るのは、同梱のテストで動いた削除だけ'),
  (22, '書き方 9-1', '失敗したときに、理由を出して止まるか', '品質', '動かす', '試し/品質の検査の部品.mjs(同梱のテストを動かした記録)', NULL, NULL),
  (24, '書き方 10-3', 'ダウンロードのコマンドが、許した物だけか', '規約違反を止めるDB制約', '文と行', '確かめ/コマンドの検査.mjs', NULL, NULL),
  (25, '書き方 10-4', '使うコマンドが、許した物だけか', '規約違反を止めるDB制約', '文と行', '確かめ/コマンドの検査.mjs', NULL, NULL),
  (28, '書き方 11-2', '個人の情報を持っていないか', '安全性', '動かす', 'check-secrets.mjs', NULL, NULL),
  (35, '書き方 14-1', '受け渡すデータが JSON か', '品質', '動かす', '試し/品質の検査の部品.mjs(同梱のテストを動かした記録)', NULL, NULL),
  (2, '書き方 2-2', '説明の文が、何をするスキルかを言っているか', '規約違反を止めるDB制約', '制約', '違反を探すビュー(目的と説明の文)', NULL, NULL),
  (5, '書き方 3-1', '1 本のスキルの目的が 1 つか', '規約違反を止めるDB制約', '制約', '違反を探すビュー(主な出力につながらない手順)', NULL, NULL),
  (9, '書き方 5-1', '目的の文が、手順の中身と合うか', '規約違反を止めるDB制約', '制約', '違反を探すビュー(目的と説明の文)', NULL, NULL),
  (23, '書き方 9-2', 'スクリプトの説明と失敗の文が、実際の処理と合うか', '品質', '動かす', '試し/品質の検査の部品.mjs(同梱のテストを動かした記録)', NULL, '分かりにくい処理の行に、理由のコメントがあるかは、見ていない'),
  (34, '書き方 12-1', '名前の動詞が、実際の作業に合うか', '規約違反を止めるDB制約', '制約', '違反を探すビュー(目的と役割)', NULL, NULL),
  (43, '雛形 3-6', '「できないこと」に、必要な事項が書いてあるか', '規約違反を止めるDB制約', '文と行', '試し/品質の検査の部品.mjs(動かさずに決まる条件)', NULL, '表の英語の見出しと章の対応は、見ていない(雛形の表が持つ)'),
  (6, '書き方 4-1', '計算で決まる値を、AI に決めさせていないか', '規約違反を止めるDB制約', '制約', 'トリガー(AI が書く欄の種類)', NULL, NULL),
  (13, '書き方 6-1', '聞かなくてよいことを、人に聞いていないか', '規約違反を止めるDB制約', '制約', 'トリガー(決まった値がある入力)', NULL, NULL),
  (44, '雛形 4-4', '手順の大きな区切りが、正しい場所にあるか', '規約違反を止めるDB制約', '文と行', '試し/品質の検査の部品.mjs(動かさずに決まる条件)', NULL, NULL),
  (45, '雛形 5-2', '手順の種類(固定か AI か)の選び方が正しいか', '規約違反を止めるDB制約', '制約', '違反を探すビュー(手順の種類)', NULL, NULL),
  (11, '書き方 5-4', 'AI の動きを変えない文がないか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (12, '書き方 5-4', '同じ物を、別の名前で呼んでいないか', '規約違反を止めるDB制約', '制約', '違反を探すビュー(欄が同じ物)', NULL, NULL),
  (47, '雛形 7-1', '1 つの文に、動作が 1 つだけか', '規約違反を止めるDB制約', '文と行', '確かめ/文の分析.mjs', NULL, NULL),
  (48, '雛形 7-2', '「データ」などの語に、何の、が付いているか', '規約違反を止めるDB制約', '文と行', '確かめ/文の分析.mjs', NULL, NULL),
  (7, '書き方 4-2', '結果の欄の種類(選択肢、根拠、自由な文)が正しいか', '規約違反を止めるDB制約', '制約', '違反を探すビュー(分かれ道と数える欄)', NULL, NULL),
  (8, '書き方 4-5', '検査のスクリプトが、見るべき項目を全部見ているか', '規約違反を止めるDB制約', '制約', '違反を探すビュー(形のファイルが、壊した値を通す欄)', NULL, NULL),
  (36, '書き方 14-2', '必ず要る欄が、正しく選ばれているか', '規約違反を止めるDB制約', '制約', '違反を探すビュー(後の手順が使う欄)', NULL, NULL),
  (37, '書き方 14-4', 'つながりを確かめる欄が、全部登録されているか', '規約違反を止めるDB制約', '制約', 'CHECK(番号の欄のつながり)', NULL, NULL),
  (21, '書き方 7-3', '画面の見た目が、決まりに合うか', '品質', 'AI の指摘', NULL, '見た目', NULL),
  (27, '書き方 11-1', 'パスワードや鍵を持っていないか', '安全性', 'AI の指摘', NULL, '安全', NULL),
  (29, '書き方 11-4', 'AI を乗っ取る文がないか', '安全性', 'AI の指摘', NULL, '安全', NULL),
  (33, '書き方 11-8', '危険な書き方がないか', '安全性', 'AI の指摘', NULL, '安全', NULL),
  (50, '品質の検査', '同梱のテストが、1 本以上あり、全部通り、飛ばした物がないか', '品質', '動かす', '同梱のテストを動かした事実(表 test_fact)', NULL, NULL);
-- 規約違反を止めるDB制約が使う、ツールの結果。ツール(textlint、コマンドの決まりの検査、文を単語に分ける検査、品質の検査の部品)は、結果を、この表に書くだけである。版の登録を止めるのは、トリガーだけである。
-- ツールの一覧。1 行が 1 つのツール。item は、そのツールが見る、表 must_check の条件。side が「新」のツールは、新に切り替えたスキルだけに当てる。
-- side が「検査」のツールは、スキルの検査(安全性、品質)の、スクリプトを動かす条件の検査のプログラム。版を登録するときには当てず、登録した版の中身に当てて、事実を書く。
CREATE TABLE scan_tool (
  name TEXT NOT NULL PRIMARY KEY CHECK (length(trim(name)) > 0),
  item INTEGER UNIQUE REFERENCES must_check(id),
  side TEXT NOT NULL CHECK (side IN ('全部', '新', '検査')),
  what TEXT NOT NULL CHECK (length(trim(what)) > 0)
) STRICT, WITHOUT ROWID;
INSERT INTO scan_tool(name, item, side, what) VALUES
  ('textlint', NULL, '全部', '文の禁止語と、言い回し'),
  ('書かない語', NULL, '全部', '表 ng_text の、書かないと決めた語'),
  ('文に書いたパスの先', NULL, '全部', '文に直接書いたパスの先のファイルが、スキルにあるか'),
  ('import の先', NULL, '全部', 'スクリプトの import の先のファイルが、スキルにあるか'),
  ('条件 24', 24, '全部', 'ダウンロードのコマンド'), ('条件 25', 25, '全部', '使うコマンド');
INSERT INTO scan_tool(name, item, side, what) SELECT '条件 ' || id, id, '検査', cond FROM must_check WHERE how = '動かす' AND place IN ('安全性', '品質');
-- ツールを動かした記録。1 行が、スキルの中身(中身の値)と、ツールの組。この行がない中身は、そのツールで調べていない(ビュー evidence_gap に出る)。
CREATE TABLE scan_run (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,
  content_hash TEXT NOT NULL CHECK (length(content_hash) = 12 AND content_hash NOT GLOB '*[^0-9a-f]*'),
  tool TEXT NOT NULL REFERENCES scan_tool(name) ON UPDATE CASCADE,
  ran_at TEXT NOT NULL CHECK (ran_at GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]-[0-2][0-9][0-5][0-9]' AND strftime('%Y-%m-%d-%H%M', substr(ran_at, 1, 10) || ' ' || substr(ran_at, 12, 2) || ':' || substr(ran_at, 14, 2)) IS ran_at),
  tool_version TEXT CHECK (length(trim(tool_version)) > 0),            -- 動かした時の、ツールの版(例: textlint 15.2.1)。NULL は、版が分からない。違う版の記録は、断らずに、ビュー evidence_gap に出す
  PRIMARY KEY (skill, content_hash, tool)
) STRICT, WITHOUT ROWID;
-- ツールが見つけた、規約に合わない所。1 行が 1 つの所。hit は、その所を見分ける文(行の番号を持たない。行を追加しても、同じ所だと分かる)。
CREATE TABLE scan_hit (
  skill TEXT NOT NULL, content_hash TEXT NOT NULL, tool TEXT NOT NULL, hit TEXT NOT NULL CHECK (length(trim(hit)) > 0),
  PRIMARY KEY (skill, content_hash, tool, hit),
  FOREIGN KEY (skill, content_hash, tool) REFERENCES scan_run(skill, content_hash, tool) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
-- その中身を判定する記録の、中身の値。1 行が、スキルの版の候補(中身の値)ではなく、スキルとツールの組。一番新しい記録の中身の値を持つ。登録する中身の記録がないときに、この値の記録で判定する。
CREATE VIEW scan_last AS
SELECT skill, tool, content_hash FROM (SELECT r.skill, r.tool, r.content_hash, row_number() OVER (PARTITION BY r.skill, r.tool ORDER BY r.ran_at DESC, (SELECT max(v.version) FROM skill_version v WHERE v.skill = r.skill AND v.content_hash = r.content_hash) DESC, r.content_hash) AS n FROM scan_run r) WHERE n = 1;
-- ツールが見つけた所が 1 つでもあると、版を登録できない。前の版の中身にもあった所かは、見ない(章 105)
-- 登録する中身を調べた記録がないツールは、一番新しい記録で判定する(記録がないことと、古いことは、断らずに、ビュー evidence_gap に出す)。
CREATE TRIGGER skill_version_no_hit BEFORE INSERT ON skill_version
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM scan_hit h JOIN scan_tool t ON t.name = h.tool
  WHERE h.skill = NEW.skill AND t.side <> '検査' AND EXISTS (SELECT 1 FROM refuse_rule f WHERE coalesce(t.item || ' 番', h.tool) GLOB f.rule AND (f.skip = '' OR h.hit NOT GLOB f.skip))
    AND h.content_hash = CASE WHEN EXISTS (SELECT 1 FROM scan_run r WHERE r.skill = NEW.skill AND r.tool = h.tool AND r.content_hash = NEW.content_hash) THEN NEW.content_hash ELSE (SELECT l.content_hash FROM scan_last l WHERE l.skill = NEW.skill AND l.tool = h.tool) END)
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: ツールが見つけた、規約に合わない所が残っているので、版を登録できない'); END;
-- 安全性は、調べていない中身も登録できない。版に登録できたことが、安全性の合格になる
CREATE TRIGGER skill_version_safety_run BEFORE INSERT ON skill_version
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM scan_run r WHERE r.skill = NEW.skill AND r.tool = '安全性の検出' AND r.content_hash = NEW.content_hash)
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: この中身の安全性を調べた記録がないので、版を登録できない'); END;
-- リファレンスの md のリンクのうち、先のファイルがない物。1 行が 1 つの「書いたファイル → 先」。行の番号を持たないので、行がずれても、前からある物と比べられる。
-- 「/」で始まる先は、雛形の中の例の画面のパスで、../共通/ の先は、別の確かめ(配る形の確かめ)が見るので、どちらも入れない
CREATE VIEW link_broken AS
SELECT DISTINCT f.skill, f.content_hash, f.path || ' → ' || f.val AS hit FROM sf_fact f
 WHERE f.kind = 'リンク2' AND f.path GLOB 'references/*.md' AND f.val <> '' AND instr(f.val, ':') = 0 AND f.val NOT GLOB '/*' AND instr(f.val, '共通/') = 0
   AND NOT EXISTS (SELECT 1 FROM skill_file k WHERE k.skill = f.skill AND k.path = CASE WHEN f.val GLOB '../*' THEN substr(f.val, 4) WHEN f.val GLOB './*' THEN 'references/' || substr(f.val, 3) ELSE 'references/' || f.val END)
UNION SELECT f.skill, f.content_hash, f.path || ' → ' || f.val FROM sf_fact f WHERE f.kind = '前の場所のパス';
-- 直しで新しく増えたときに、版の登録を断る語。1 行が、textlint の辞書の 1 つの指摘の文。行の元は、agent-home の textlint/banned-words.sql で、textlint/build-dicts.mjs が作る。手で直さない。
-- 規約集 text-writing-rule の表か一覧にある語は、根拠の行(表 rule_text の、doc が「文章」の行)を持つ。規約に載せず、辞書だけで止める語は、doc と no と body が NULL になる。
CREATE TABLE fresh_word (
  message TEXT NOT NULL PRIMARY KEY CHECK (length(trim(message)) > 0 AND instr(message, char(9)) = 0),  -- その語の、textlint の辞書の指摘の文。scan_hit の hit の終わりの欄が、この文と同じときに当たる(言い換えの先の語と、直す文の中の語には、当てない)
  word TEXT NOT NULL CHECK (length(trim(word)) > 0),  -- 規約集の表と一覧に書いてある形の語。規約にない語は、辞書の語。見つける単語の並びが違う項目は、同じ語でも行を分ける
  doc TEXT CHECK (doc = '文章'), "no" TEXT, body TEXT,
  CHECK ((doc IS NULL AND "no" IS NULL AND body IS NULL) OR (doc IS NOT NULL AND "no" IS NOT NULL AND body IS NOT NULL)),
  FOREIGN KEY (doc, "no", body) REFERENCES rule_text(doc, "no", body)
) STRICT, WITHOUT ROWID;
CREATE INDEX fresh_word_fk_text ON fresh_word(doc, "no", body);
-- 直しで新しく増えた指摘。1 行が 1 つの所。textlint の指摘は、表 fresh_word の語の指摘だけを出す。登録した中身(今の版)を同じツールで調べた記録に、同じ所(hit)がない物だけを出す。今の版を調べた記録がないとき(規則証跡-2)は、比べられないので、出さない。
-- 「文に書いたパスの先」のうち、断る相手は、ファイルがない物だけ。「スキルの外を指すパス」は、コマンドの引数の正しい ../../共通/ にも当たるので、入れない。
-- 最初の版は、禁止語の指摘の全部を出す(フォルダから初めて取り込むスキルも、禁止語があると登録できない)。今あるスキルをフォルダから登録し直すときは、直す前の中身の記録(同じスキルの、別の中身の値の scan_run)を、登録のコマンドが先に書くので、そこにない指摘だけを出す。切れたリンクは、最初の版では、別の確かめ(新しいskillファクトリー/試し/直し.mjs)が断る。
-- 「書かない語」は、表 ng_text の語。新しいスキルは、行を入れるときのトリガー(ng_step_line_insert など)が止める。今あるスキルの直しは、トリガーが休む間に行を入れるので、版を登録するときに、ここで、新しく増えた分だけを出す。同じ文が 2 か所以上にあるときは、hit の終わりに「(2 か所目)」と付く。
-- hit は、文の検査では、表、列、行の文、指摘の文を並べた字なので、行を追加して番号がずれても、前からある指摘だと分かる(設計.md の 22-2)
CREATE VIEW scan_hit_fresh AS
SELECT h.skill, h.content_hash, h.tool, h.hit FROM scan_hit h JOIN skill_current c ON c.skill = h.skill AND c.content_hash <> h.content_hash
 WHERE (h.tool IN ('import の先', '書かない語') OR (h.tool = 'textlint' AND EXISTS (SELECT 1 FROM fresh_word w WHERE substr(h.hit, -length(w.message) - 1) = char(9) || w.message)) OR (h.tool = '文に書いたパスの先' AND h.hit GLOB '*が、このスキルにない'))
   AND EXISTS (SELECT 1 FROM scan_run r WHERE r.skill = h.skill AND r.content_hash = c.content_hash AND r.tool = h.tool)
   AND NOT EXISTS (SELECT 1 FROM scan_hit o WHERE o.skill = h.skill AND o.content_hash = c.content_hash AND o.tool = h.tool AND o.hit = h.hit)
UNION ALL SELECT h.skill, h.content_hash, h.tool, h.hit FROM scan_hit h
 WHERE (h.tool = '書かない語' OR (h.tool = 'textlint' AND EXISTS (SELECT 1 FROM fresh_word w WHERE substr(h.hit, -length(w.message) - 1) = char(9) || w.message))) AND NOT EXISTS (SELECT 1 FROM skill_current c WHERE c.skill = h.skill)
   AND NOT EXISTS (SELECT 1 FROM scan_hit o WHERE o.skill = h.skill AND o.content_hash <> h.content_hash AND o.tool = h.tool AND o.hit = h.hit)
UNION ALL SELECT b.skill, b.content_hash, '切れたリンク', b.hit FROM link_broken b JOIN skill_current c ON c.skill = b.skill AND c.content_hash <> b.content_hash
 WHERE EXISTS (SELECT 1 FROM sf_fact r WHERE r.skill = b.skill AND r.content_hash = c.content_hash) AND NOT EXISTS (SELECT 1 FROM link_broken o WHERE o.skill = b.skill AND o.content_hash = c.content_hash AND o.hit = b.hit);
-- 直しが、禁止語(表 fresh_word の語と、表 ng_text の語)か、切れたリンクを新しく増やしたときは、版を登録できない(台帳 A8)。前からある指摘は、断らずに、ビュー violation_list に出し、公開の前に、ビュー skill_release_block が止める(台帳 E4)
CREATE TRIGGER skill_version_no_fresh_hit BEFORE INSERT ON skill_version
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM scan_hit_fresh f WHERE f.skill = NEW.skill AND f.content_hash = NEW.content_hash)
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 直しが、禁止語か切れたリンクを新しく増やしたので、版を登録できない'); END;
-- 禁止語のうち、指している物で言葉を選ぶ語の候補。1 行が、指摘の文と、指している物の組。行の元は、agent-home の textlint/banned-words.sql の列 choices で、textlint/build-dicts.mjs が作る。手で直さない。
CREATE TABLE word_choice (
  message TEXT NOT NULL REFERENCES fresh_word(message),               -- その語の、textlint の辞書の指摘の文
  thing TEXT NOT NULL CHECK (length(trim(thing)) > 0),                -- 指している物(例: 検査の順番)
  use_word TEXT NOT NULL CHECK (length(trim(use_word)) > 0),          -- その物に使う言葉(例: 番目の検査)
  PRIMARY KEY (message, thing), UNIQUE (message, use_word)
) STRICT, WITHOUT ROWID;
-- 直しでなくなった、言葉を選ぶ語の指摘。1 行が 1 か所。今あるスキルの直しのコマンドが、直す前の中身の指摘と比べて書く。
CREATE TABLE word_gone (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,
  content_hash TEXT NOT NULL CHECK (length(content_hash) = 12 AND content_hash NOT GLOB '*[^0-9a-f]*'),  -- 直した後の中身の値
  hit TEXT NOT NULL CHECK (length(trim(hit)) > 0),                    -- 直す前の中身にあった指摘(表 scan_hit の hit と同じ形)
  message TEXT NOT NULL REFERENCES fresh_word(message),
  PRIMARY KEY (skill, content_hash, hit), UNIQUE (skill, content_hash, hit, message),
  CHECK (instr(hit, char(9) || message) > 0)
) STRICT, WITHOUT ROWID;
CREATE INDEX word_gone_fk_message ON word_gone(message);
-- その語が何を指していたかと、どう直したかの記録。1 行が、なくなった指摘の 1 つ。指している物は、候補(表 word_choice)にある物だけを書ける。文ごと消したときは、thing と after を NULL にする。
-- 指している物の判断が合っているかと、直した文の意味は、DB では決まらない。レビューで読む。
CREATE TABLE word_fix (
  skill TEXT NOT NULL, content_hash TEXT NOT NULL, hit TEXT NOT NULL, message TEXT NOT NULL,
  before TEXT NOT NULL CHECK (length(trim(before)) > 0),              -- 直す前の文か、その一部
  thing TEXT,                                                         -- 指している物。NULL は、文ごと消した
  after TEXT CHECK (length(trim(after)) > 0),                         -- 直した後の文か、その一部。NULL は、文ごと消した
  PRIMARY KEY (skill, content_hash, hit),
  FOREIGN KEY (skill, content_hash, hit, message) REFERENCES word_gone(skill, content_hash, hit, message) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (message, thing) REFERENCES word_choice(message, thing),
  CHECK ((thing IS NULL) = (after IS NULL)), CHECK (instr(hit, before) > 0), CHECK (after <> before)
) STRICT, WITHOUT ROWID;
CREATE INDEX word_fix_fk_choice ON word_fix(message, thing);
CREATE INDEX word_fix_fk_gone ON word_fix(skill, content_hash, hit, message);
-- 直した後の文に、選んだ候補の言葉がないと断る。「使う」のように終わりの字が変わる言葉は、終わりの 1 字を除いて比べる
CREATE TRIGGER word_fix_use_insert BEFORE INSERT ON word_fix
WHEN EXISTS (SELECT 1 FROM word_choice c WHERE c.message = NEW.message AND c.thing = NEW.thing AND instr(NEW.after, substr(c.use_word, 1, length(c.use_word) - (c.use_word GLOB '?*[うくぐすつぬぶむる]'))) = 0)
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 直した後の文に、選んだ候補の言葉がない'); END;
CREATE TRIGGER word_fix_use_update BEFORE UPDATE ON word_fix
WHEN EXISTS (SELECT 1 FROM word_choice c WHERE c.message = NEW.message AND c.thing = NEW.thing AND instr(NEW.after, substr(c.use_word, 1, length(c.use_word) - (c.use_word GLOB '?*[うくぐすつぬぶむる]'))) = 0)
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 直した後の文に、選んだ候補の言葉がない'); END;
-- 言葉を選ぶ語を直したのに、何を指していたかの記録がないと、版を登録できない
CREATE TRIGGER skill_version_word_fix BEFORE INSERT ON skill_version
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM word_gone g WHERE g.skill = NEW.skill AND g.content_hash = NEW.content_hash
  AND NOT EXISTS (SELECT 1 FROM word_fix f WHERE f.skill = g.skill AND f.content_hash = g.content_hash AND f.hit = g.hit))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 言葉を選ぶ語を直したのに、指している物の記録がないので、版を登録できない'); END;
-- リンクを開くツールは、結果を、表 url_check に書く。切れているリンクは、違反を探すビュー violation と、一覧のビュー violation_list に出すだけで、版の登録は断らない(規則順-2)。
-- 検査の、条件ごとの結果。1 行が、1 回の検査(表 sf_check の行)と、条件の組。条件は、その検査の種類(安全性か品質)に置いた条件だけ(外部キー)。
-- 合格の検査は、外れた条件を持てない(トリガー)。条件が 1 つでも外れたら、検査は不合格で、マークは付かない。
CREATE TABLE sf_check_item (
  skill TEXT NOT NULL, ran_at TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('安全性', '品質')),
  item INTEGER NOT NULL, ok INTEGER NOT NULL CHECK (ok IN (0, 1)),
  evidence TEXT NOT NULL CHECK (length(trim(evidence)) > 0),
  PRIMARY KEY (skill, ran_at, kind, item),
  FOREIGN KEY (skill, ran_at, kind) REFERENCES sf_check(skill, ran_at, kind) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (item, kind) REFERENCES must_check(id, place)
) STRICT, WITHOUT ROWID;
CREATE TRIGGER sf_check_item_no_replace BEFORE INSERT ON sf_check_item WHEN EXISTS (SELECT 1 FROM sf_check_item WHERE skill = NEW.skill AND ran_at = NEW.ran_at AND kind = NEW.kind AND item = NEW.item)
BEGIN SELECT RAISE(ABORT, '検査の、条件ごとの結果は、置き換えられない'); END;
CREATE TRIGGER sf_check_item_pass_insert BEFORE INSERT ON sf_check_item
WHEN NEW.ok = 0 AND (SELECT k.result FROM sf_check k WHERE k.skill = NEW.skill AND k.ran_at = NEW.ran_at AND k.kind = NEW.kind) = '合格'
BEGIN SELECT RAISE(ABORT, '合格の検査は、外れた条件を持てない'); END;
CREATE TRIGGER sf_check_item_pass_update BEFORE UPDATE ON sf_check_item
WHEN NEW.ok = 0 AND (SELECT k.result FROM sf_check k WHERE k.skill = NEW.skill AND k.ran_at = NEW.ran_at AND k.kind = NEW.kind) = '合格'
BEGIN SELECT RAISE(ABORT, '合格の検査は、外れた条件を持てない'); END;
CREATE TRIGGER sf_check_pass_update BEFORE UPDATE OF result ON sf_check
WHEN NEW.result = '合格' AND EXISTS (SELECT 1 FROM sf_check_item i WHERE i.skill = NEW.skill AND i.ran_at = NEW.ran_at AND i.kind = NEW.kind AND i.ok = 0)
BEGIN SELECT RAISE(ABORT, '外れた条件を持つ検査を、合格にできない'); END;
-- 合格の検査のうち、条件の結果がそろっていない検査。新に切り替えたスキルの、安全性と品質の検査は、その種類に置いた条件の全部の、合格の結果を持つ。そろっていない検査は、マークにならない。
-- 旧のスキルの検査は、今の検査のプログラムの結果のままなので、ここには出ない。
CREATE VIEW sf_check_short AS
SELECT k.skill, k.ran_at, k.kind, m.id AS item FROM sf_check k JOIN skill_side x ON x.skill = k.skill AND x.side = '新' JOIN must_check m ON m.place = k.kind
WHERE k.result = '合格' AND NOT EXISTS (SELECT 1 FROM sf_check_item i WHERE i.skill = k.skill AND i.ran_at = k.ran_at AND i.kind = k.kind AND i.item = m.id AND i.ok = 1);
-- AI が読んだ記録。1 行が、スキルの中身(中身の値)と、観点の組。同じ中身は、読み直さない。中身が変わると、中身の値が変わるので、読んだ記録は、その版には使えない。
CREATE TABLE ai_read (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE,
  content_hash TEXT NOT NULL CHECK (length(content_hash) = 12 AND content_hash NOT GLOB '*[^0-9a-f]*'),
  view_name TEXT NOT NULL CHECK (view_name IN ('安全', '要らない文', '見た目')),
  reader TEXT NOT NULL CHECK (length(trim(reader)) > 0),
  read_at TEXT NOT NULL CHECK (read_at GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]-[0-2][0-9][0-5][0-9]' AND strftime('%Y-%m-%d-%H%M', substr(read_at, 1, 10) || ' ' || substr(read_at, 12, 2) || ':' || substr(read_at, 14, 2)) IS read_at),
  PRIMARY KEY (skill, content_hash, view_name)
) STRICT, WITHOUT ROWID;
-- AI の指摘。1 行が、1 つの指摘。quote は、対象の文の、そのままの引用で、そのスキルの文の中にある文だけを登録できる(トリガー)。
-- 指摘の状態は、登録しない。「直した」は、引用した文が、もう DB にないこと。「片付けた」は、直さない理由(dismissed_reason)があること。どちらでもない指摘が、残っている指摘である。
-- shape は、直した指摘を、形で書けるか。形で書ける指摘は、追加した決まり(made_rule: 表 ng_text の形)を指す。
-- AI が見た条件の番号。1 行が、1 回の読みで見た 1 つの条件。番号は、その観点の条件だけが入る
CREATE TABLE ai_read_item (
  skill TEXT NOT NULL, content_hash TEXT NOT NULL, view_name TEXT NOT NULL, item INTEGER NOT NULL,
  PRIMARY KEY (skill, content_hash, item),
  FOREIGN KEY (skill, content_hash, view_name) REFERENCES ai_read(skill, content_hash, view_name) ON UPDATE CASCADE,
  FOREIGN KEY (item, view_name) REFERENCES must_check(id, view_name)
) STRICT, WITHOUT ROWID;
CREATE TRIGGER sf_ai_read_item_no_update BEFORE UPDATE ON ai_read_item
WHEN NEW.content_hash IS NOT OLD.content_hash OR NEW.item IS NOT OLD.item OR (NEW.skill IS NOT OLD.skill AND EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill))
BEGIN SELECT RAISE(ABORT, 'AI が見た番号の記録は、書き換えられない'); END;
-- AI の指摘。1 行が、条件の番号と、引用した文と、指摘の内容。合否は持たない。
CREATE TABLE ai_finding (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,
  view_name TEXT NOT NULL CHECK (view_name IN ('安全', '要らない文', '見た目')),
  item INTEGER NOT NULL,                                               -- 指摘した条件の番号
  quote TEXT NOT NULL CHECK (length(quote) >= 8),
  note TEXT NOT NULL CHECK (length(trim(note)) > 0),                   -- 指摘の中身
  found_hash TEXT NOT NULL CHECK (length(found_hash) = 12 AND found_hash NOT GLOB '*[^0-9a-f]*'),            -- 指摘を出したときの、中身の値
  dismissed_reason TEXT CHECK (dismissed_reason IS NULL OR length(trim(dismissed_reason)) > 0),
  shape TEXT CHECK (shape IN ('形で書ける', '形で書けない')), made_rule TEXT REFERENCES ng_text(pattern) ON UPDATE CASCADE,
  PRIMARY KEY (skill, view_name, quote, item),
  FOREIGN KEY (item, view_name) REFERENCES must_check(id, view_name),
  CHECK ((shape IS '形で書ける') = (made_rule IS NOT NULL)),
  FOREIGN KEY (skill, found_hash, view_name) REFERENCES ai_read(skill, content_hash, view_name) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;
-- AI が読んだ記録は、今の版の中身にだけ、登録できる(下書きの中身や、前の版の中身を読んだ記録は、登録できない)
CREATE TRIGGER ai_read_current BEFORE INSERT ON ai_read
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.content_hash IS NOT (SELECT c.content_hash FROM skill_current c WHERE c.skill = NEW.skill)
BEGIN SELECT RAISE(ABORT, 'AI が読むのは、登録した版の中身である。記録の中身の値が、今の版の中身の値と違う'); END;
-- 保存用のテキストからの作り直しの間(表 legacy_load に行がある間)は、もう直した指摘(引用した文が、もうない指摘)も、戻せる
-- 下書き(まだ版になっていない中身)への指摘は、引用した文が、まだ DB にない。そのときは、指摘を受け取るコマンドが、下書きの文と比べる。版を登録するときは、直しを当てた DB の文で、残っている指摘を見る
CREATE TRIGGER ai_finding_quote_insert BEFORE INSERT ON ai_finding
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.found_hash IS (SELECT c.content_hash FROM skill_current c WHERE c.skill = NEW.skill) AND NOT EXISTS (SELECT 1 FROM sf_ai_text p WHERE p.skill = NEW.skill AND instr(p.text, NEW.quote) > 0)
BEGIN SELECT RAISE(ABORT, '引用した文が、そのスキルの DB の文にも、ファイルにもない'); END;
CREATE TRIGGER ai_finding_no_rewrite BEFORE UPDATE OF skill, view_name, item, quote, note, found_hash ON ai_finding
WHEN NEW.view_name IS NOT OLD.view_name OR NEW.item IS NOT OLD.item OR NEW.quote IS NOT OLD.quote OR NEW.note IS NOT OLD.note OR NEW.found_hash IS NOT OLD.found_hash
BEGIN SELECT RAISE(ABORT, '指摘の引用と中身は、書き換えられない'); END;
CREATE TRIGGER ai_finding_no_delete BEFORE DELETE ON ai_finding WHEN EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill)
BEGIN SELECT RAISE(ABORT, '指摘は、消せない'); END;
-- 残っている指摘。1 行が、引用した文がまだ DB にあり、直さない理由もない指摘。
CREATE VIEW ai_finding_open AS SELECT f.skill, f.view_name, f.quote, f.note, f.item FROM ai_finding f
WHERE f.dismissed_reason IS NULL AND EXISTS (SELECT 1 FROM sf_ai_text p WHERE p.skill = f.skill AND instr(p.text, f.quote) > 0);
-- 直した指摘のうち、形で書けるかを、まだ決めていない指摘。形で書ける指摘は、決まりを追加してから、その決まりを指す。
CREATE VIEW ai_finding_undecided AS SELECT f.skill, f.view_name, f.quote, f.item FROM ai_finding f
WHERE f.dismissed_reason IS NULL AND f.shape IS NULL AND NOT EXISTS (SELECT 1 FROM sf_ai_text p WHERE p.skill = f.skill AND instr(p.text, f.quote) > 0);
-- 答えが決まっている見本の入力。1 行が、スクリプトと、入力と、決まった答え(終了コードと、出力の中身の値)の組。列の種類の登録そのものが間違っているときは、動かした出力が、決まった答えと違う。
CREATE TABLE golden_case (
  skill TEXT NOT NULL, case_id TEXT NOT NULL CHECK (length(trim(case_id)) > 0), path TEXT NOT NULL,
  input TEXT NOT NULL CHECK (length(trim(input)) > 0),
  expected_exit INTEGER NOT NULL, expected_output TEXT NOT NULL CHECK (length(trim(expected_output)) > 0),
  PRIMARY KEY (skill, case_id),
  FOREIGN KEY (skill, path) REFERENCES skill_file(skill, path) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
-- 見本の入力で動かした結果。1 行が、見本と、スキルの中身(中身の値)の組。
CREATE TABLE golden_run (
  skill TEXT NOT NULL, case_id TEXT NOT NULL, content_hash TEXT NOT NULL CHECK (length(content_hash) = 12 AND content_hash NOT GLOB '*[^0-9a-f]*'),
  exit_code INTEGER NOT NULL CHECK (exit_code BETWEEN 0 AND 255), output TEXT NOT NULL,
  PRIMARY KEY (skill, case_id, content_hash),
  FOREIGN KEY (skill, case_id) REFERENCES golden_case(skill, case_id) ON UPDATE CASCADE ON DELETE CASCADE,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (output IS NULL OR length(trim(output)) > 0)
) STRICT, WITHOUT ROWID;
-- ======================================================================
-- N. 目的と説明を、意味ごとの列で持つ
-- ======================================================================
-- スキルの目的。1 行が 1 本のスキル。だれが(who)、何をできるようになるか(can)、主な入力、主な出力を、列で持つ。役割は、表 skill_role の行が持つ。
-- 目的の文と説明の文は、この表と、発動する場面の表から、ビューが組み立てる。
CREATE TABLE purpose (
  skill TEXT NOT NULL PRIMARY KEY REFERENCES skill_role(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  who TEXT NOT NULL CHECK (length(trim(who)) > 0),
  can TEXT NOT NULL CHECK (can GLOB '*できる' AND instr(can, '。') = 0 AND instr(can, 'また、') = 0),   -- できること。1 つだけを、「〜できる」の形で書く
  main_output TEXT NOT NULL, main_input TEXT NOT NULL,
  FOREIGN KEY (skill, main_output) REFERENCES skill_output(skill, name) ON UPDATE CASCADE,
  FOREIGN KEY (skill, main_input) REFERENCES skill_input(skill, name) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;
-- 最終出力を作る step。1 行が、出力と、step の組。changes_existing は、受け取った物を書き換えるか。チャットへの表示の出力も、行を持つ。
CREATE TABLE output_step (
  skill TEXT NOT NULL, output TEXT NOT NULL, step_key TEXT NOT NULL, changes_existing INTEGER NOT NULL CHECK (changes_existing IN (0, 1)),
  PRIMARY KEY (skill, output, step_key),
  FOREIGN KEY (skill, output) REFERENCES skill_output(skill, name) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;
-- 開始時の入力を使う step。1 行が、入力と、step の組。
CREATE TABLE input_use (
  skill TEXT NOT NULL, input TEXT NOT NULL, step_key TEXT NOT NULL,
  PRIMARY KEY (skill, input, step_key),
  FOREIGN KEY (skill, input) REFERENCES skill_input(skill, name) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;
-- 発動する場面。1 行が、依頼の文の例の 1 つ。同じ文を、2 本のスキルが持てない。
CREATE TABLE scene (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE, seq INTEGER NOT NULL CHECK (seq > 0), says TEXT NOT NULL UNIQUE CHECK (length(trim(says)) > 0),
  PRIMARY KEY (skill, seq)
) STRICT, WITHOUT ROWID;
-- 発動しない場面。1 行が、扱わない依頼の 1 つ。任せる相手のスキル(go_to)か、任せる相手がない理由(why)の、どちらか 1 つを持つ。
CREATE TABLE not_scene (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE, seq INTEGER NOT NULL CHECK (seq > 0), ask TEXT NOT NULL CHECK (length(trim(ask)) > 0),
  go_to TEXT REFERENCES skill(name) ON UPDATE CASCADE, why TEXT,
  PRIMARY KEY (skill, seq),
  CHECK ((go_to IS NULL) <> (why IS NULL)), CHECK (go_to IS NOT skill),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (why IS NULL OR length(trim(why)) > 0)
) STRICT, WITHOUT ROWID;
-- スクリプトが読む物と書く物。1 行が、スクリプトの部品と、向きと、物の組。スクリプトの頭の説明は、この表から組み立てる。
CREATE TABLE script_io (
  component TEXT NOT NULL REFERENCES component(name) ON UPDATE CASCADE ON DELETE CASCADE,
  way TEXT NOT NULL CHECK (way IN ('読む', '書く')), thing TEXT NOT NULL CHECK (length(trim(thing)) > 0),
  PRIMARY KEY (component, way, thing)
) STRICT, WITHOUT ROWID;
-- スクリプトを動かして見つけた、実際に読んだ物と書いた物。1 行が、スクリプトの部品と、向きと、物の組。表 script_io にない物は、登録できない(説明にない物を読み書きしたスクリプトが、ここで止まる)。
CREATE TABLE script_seen (
  component TEXT NOT NULL, way TEXT NOT NULL, thing TEXT NOT NULL,
  PRIMARY KEY (component, way, thing),
  FOREIGN KEY (component, way, thing) REFERENCES script_io(component, way, thing) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;
-- 列から組み立てた、目的の文。1 行が 1 本のスキル。
CREATE VIEW purpose_line AS
SELECT p.skill, p.who || 'が、' || p.can || 'ようにするために、「' || p.main_input || '」を受け取り、「' || p.main_output || '」を'
  || CASE v.change WHEN '変える' THEN '直して返す' ELSE CASE o.kind WHEN 'チャットへの表示' THEN '表示する' ELSE '書く' END END || '。' AS line
FROM purpose p JOIN skill_role r ON r.skill = p.skill JOIN skill_verb v ON v.verb = r.verb JOIN skill_output o ON o.skill = p.skill AND o.name = p.main_output;
-- 列から組み立てた、説明の文(目的の文、発動する場面、発動しない場面)。1 行が 1 本のスキル。
CREATE VIEW description_line AS
SELECT l.skill, l.line || '発動する場面は、' || (SELECT group_concat('「' || trim(s.says, '「」') || '」', '') FROM (SELECT x.says FROM scene x WHERE x.skill = l.skill ORDER BY x.seq) s) || 'と頼まれたとき。発動しない場面は、'
  || (SELECT group_concat('「' || trim(n.ask, '「」') || '」' || coalesce('(' || n.go_to || ')', ''), '') FROM (SELECT x.ask, x.go_to FROM not_scene x WHERE x.skill = l.skill ORDER BY x.seq) n) || 'と頼まれたとき。' AS line
FROM purpose_line l;
-- 目的が、入力、出力、手順、役割、動かした記録と合わない所。1 行が、スキルと、合わない理由。
CREATE VIEW purpose_bad AS
SELECT p.skill, '主な出力を作る step がない' AS why FROM purpose p WHERE NOT EXISTS (SELECT 1 FROM output_step w WHERE w.skill = p.skill AND w.output = p.main_output)
UNION ALL SELECT p.skill, '主な入力を使う step がない' FROM purpose p WHERE NOT EXISTS (SELECT 1 FROM input_use u WHERE u.skill = p.skill AND u.input = p.main_input)
UNION ALL SELECT p.skill, '役割は「変えない」なのに、受け取った物を変える出力がある' FROM purpose p JOIN skill_role r ON r.skill = p.skill JOIN skill_verb v ON v.verb = r.verb WHERE v.change = '変えない' AND EXISTS (SELECT 1 FROM output_step w WHERE w.skill = p.skill AND w.changes_existing = 1)
UNION ALL SELECT p.skill, '役割は「変える」なのに、主な出力が、受け取った物を変えない' FROM purpose p JOIN skill_role r ON r.skill = p.skill JOIN skill_verb v ON v.verb = r.verb WHERE v.change = '変える' AND NOT EXISTS (SELECT 1 FROM output_step w WHERE w.skill = p.skill AND w.output = p.main_output AND w.changes_existing = 1)
UNION ALL SELECT p.skill, '主な出力の種類が、役割と違う' FROM purpose p JOIN skill_role r ON r.skill = p.skill JOIN skill_verb v ON v.verb = r.verb JOIN skill_output o ON o.skill = p.skill AND o.name = p.main_output WHERE v.main_kind IS NOT NULL AND v.main_kind <> o.kind
UNION ALL SELECT p.skill, '使う step のない必須の入力: ' || i.name FROM purpose p JOIN skill_input i ON i.skill = p.skill AND i.required = 1 WHERE NOT EXISTS (SELECT 1 FROM input_use u WHERE u.skill = p.skill AND u.input = i.name)
UNION ALL SELECT p.skill, '作る step のない出力: ' || o.name FROM purpose p JOIN skill_output o ON o.skill = p.skill WHERE o.name <> 'ツールのフォルダ' AND NOT EXISTS (SELECT 1 FROM output_step w WHERE w.skill = p.skill AND w.output = o.name)
UNION ALL SELECT p.skill, '発動する場面か、発動しない場面がない' FROM purpose p WHERE NOT EXISTS (SELECT 1 FROM scene s WHERE s.skill = p.skill) OR NOT EXISTS (SELECT 1 FROM not_scene s WHERE s.skill = p.skill)
-- 動かした記録と比べる: 「変えない」と登録した出力のファイルが、書く前からあった
UNION ALL SELECT DISTINCT t.skill, '動かした記録では、前からあるファイルを書いたのに、登録は「変えない」: ' || t.output FROM run_trace t WHERE t.act = '書く' AND t.existed = 1 AND t.output IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM output_step w WHERE w.skill = t.skill AND w.output = t.output AND w.changes_existing = 1)
-- 新に切り替えたスキルは、目的の行を持ち、目的の文と説明の文が、列から組み立てた文と同じ
UNION ALL SELECT x.skill, '新のスキルに、目的の行がない' FROM skill_side x WHERE x.side = '新' AND NOT EXISTS (SELECT 1 FROM purpose p WHERE p.skill = x.skill)
UNION ALL SELECT x.skill, '目的の文が、列から組み立てた文と違う' FROM skill_side x JOIN skill k ON k.name = x.skill JOIN purpose_line l ON l.skill = x.skill WHERE x.side = '新' AND k.purpose IS NOT l.line
UNION ALL SELECT x.skill, '説明の文が、列から組み立てた文と違う' FROM skill_side x JOIN skill k ON k.name = x.skill JOIN description_line l ON l.skill = x.skill WHERE x.side = '新' AND k.description IS NOT l.line;

-- ======================================================================
-- O. 物と欄。間違いを登録できない形
-- ======================================================================
-- スキルが読み書きするデータの物。1 行が 1 つの物(ファイル)。最終出力の行か、中間成果物の行を指す。同じパスの物を、2 つ登録できない。
CREATE TABLE data_thing (
  skill TEXT NOT NULL, name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  path TEXT NOT NULL CHECK (length(trim(path)) > 0), output TEXT, artifact TEXT,
  schema_path TEXT CHECK (schema_path GLOB 'references/*.schema.json'),  -- 物の中身の形のファイル。欄(data_col)のある物が持たないと、決まり 36 の違反になる。スキルの中のファイルか、共通のファイルの、どちらか片方のパス(ビュー sf_file_of。外部キーの代わりは、トリガー sf_common_ref_data_thing_*)
  PRIMARY KEY (skill, name), UNIQUE (skill, path),
  FOREIGN KEY (skill, output) REFERENCES skill_output(skill, name) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, artifact) REFERENCES skill_artifact(skill, name) ON UPDATE CASCADE ON DELETE CASCADE,
  CHECK ((output IS NULL) <> (artifact IS NULL))
) STRICT, WITHOUT ROWID;
-- 物の欄。1 行が 1 つの欄。種類は、選択肢、引用、文章、数、番号。番号の欄(自分の番号を除く)は、つながる先の欄を指す。
-- 書く人へ: 登録した欄は、物の形のファイル(data_thing の schema_path)に、同じ道で置く。形のファイルが、空、欠け、型の違い、決まった値の外を通す欄は、ビュー form_loose に出て、違反になる。空でよい欄は、形のファイルに "minLength": 0 と書く
CREATE TABLE data_col (
  skill TEXT NOT NULL, thing TEXT NOT NULL, col TEXT NOT NULL CHECK (length(trim(col)) > 0),
  type TEXT NOT NULL CHECK (type IN ('選択肢', '引用', '文章', '数', '番号')), required INTEGER NOT NULL CHECK (required IN (0, 1)),
  ref_thing TEXT, ref_col TEXT,
  PRIMARY KEY (skill, thing, col),
  FOREIGN KEY (skill, thing) REFERENCES data_thing(skill, name) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, ref_thing, ref_col) REFERENCES data_col(skill, thing, col) ON UPDATE CASCADE,
  CHECK ((type = '番号' AND col <> '自分の番号') = (ref_thing IS NOT NULL)), CHECK ((ref_thing IS NULL) = (ref_col IS NULL))
) STRICT, WITHOUT ROWID;
-- 欄を書く step。1 行が 1 つの欄(1 つの欄は、1 つの step だけが書く)。by_ai は、AI が書くか。数と番号の欄は、AI が書けない(トリガー)。
-- ただし、スクリプトが書いた数か番号の欄の値を、AI が 1 字も変えずに写すだけの欄は、写す元の欄(from_thing、from_col)を指す行で書ける。写す元は、スクリプトが書く欄(by_ai = 0)だけ(外部キー)なので、AI が数えた値は、写しても登録できない
CREATE TABLE col_write (
  skill TEXT NOT NULL, thing TEXT NOT NULL, col TEXT NOT NULL, step_key TEXT NOT NULL, by_ai INTEGER NOT NULL CHECK (by_ai IN (0, 1)),
  from_thing TEXT, from_col TEXT, from_ai INTEGER NOT NULL DEFAULT 0 CHECK (from_ai = 0),  -- 写す元の欄。from_ai は、写す元の行の by_ai と同じ値(いつも 0)
  PRIMARY KEY (skill, thing, col), UNIQUE (skill, thing, col, by_ai), FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, from_thing, from_col, from_ai) REFERENCES col_write(skill, thing, col, by_ai) ON UPDATE CASCADE,
  CHECK ((from_thing IS NULL) = (from_col IS NULL)), CHECK (from_thing IS NULL OR by_ai = 1),
  FOREIGN KEY (skill, thing, col) REFERENCES data_col(skill, thing, col) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE TRIGGER col_write_ai_insert BEFORE INSERT ON col_write
WHEN NEW.by_ai = 1 AND (SELECT c.type FROM data_col c WHERE c.skill = NEW.skill AND c.thing = NEW.thing AND c.col = NEW.col) IN ('数', '番号') AND NEW.from_thing IS NULL
BEGIN SELECT RAISE(ABORT, '数と番号の欄は、AI が書けない'); END;
CREATE TRIGGER col_write_ai_update BEFORE UPDATE ON col_write
WHEN NEW.by_ai = 1 AND (SELECT c.type FROM data_col c WHERE c.skill = NEW.skill AND c.thing = NEW.thing AND c.col = NEW.col) IN ('数', '番号') AND NEW.from_thing IS NULL
BEGIN SELECT RAISE(ABORT, '数と番号の欄は、AI が書けない'); END;
-- 写す元を指せるのは、数か番号の欄だけ。写す元は、数か番号の欄か、写す欄が指す先(data_col の ref_thing、ref_col)の欄だけ(「Colors-01」のような番号の欄は、型が「文章」のことがある)
CREATE TRIGGER col_write_from_insert BEFORE INSERT ON col_write
WHEN NEW.from_thing IS NOT NULL AND EXISTS (SELECT 1 FROM data_col c JOIN data_col o ON o.skill = c.skill AND o.thing = NEW.from_thing AND o.col = NEW.from_col WHERE c.skill = NEW.skill AND c.thing = NEW.thing AND c.col = NEW.col
  AND (c.type NOT IN ('数', '番号') OR (o.type NOT IN ('数', '番号') AND NOT (c.ref_thing IS o.thing AND c.ref_col IS o.col))))
BEGIN SELECT RAISE(ABORT, '写す欄は、数か番号の欄だけ。写す元は、数か番号の欄か、写す欄が指す先の欄だけ'); END;
CREATE TRIGGER col_write_from_update BEFORE UPDATE ON col_write
WHEN NEW.from_thing IS NOT NULL AND EXISTS (SELECT 1 FROM data_col c JOIN data_col o ON o.skill = c.skill AND o.thing = NEW.from_thing AND o.col = NEW.from_col WHERE c.skill = NEW.skill AND c.thing = NEW.thing AND c.col = NEW.col
  AND (c.type NOT IN ('数', '番号') OR (o.type NOT IN ('数', '番号') AND NOT (c.ref_thing IS o.thing AND c.ref_col IS o.col))))
BEGIN SELECT RAISE(ABORT, '写す欄は、数か番号の欄だけ。写す元は、数か番号の欄か、写す欄が指す先の欄だけ'); END;
-- 欄を使う step。1 行が、step と、欄と、使い方(分かれ道、数える、表示する)の組。
CREATE TABLE col_use (
  skill TEXT NOT NULL, step_key TEXT NOT NULL, thing TEXT NOT NULL, col TEXT NOT NULL, how TEXT NOT NULL CHECK (how IN ('分かれ道', '数える', '表示する')),
  PRIMARY KEY (skill, step_key, thing, col), FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, thing, col) REFERENCES data_col(skill, thing, col) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
-- 形のファイル(JSON Schema)の pattern のうち、空の文字列を必ず断ると、字の並びから分かる物。いちばん外側に「|」がなく、省けない字か字の種類が 1 つでもあれば、空を断る。
-- 分からない pattern(外側が ( | ) だけの物など)は、ここに出ない。そのときは、形のファイルに minLength を明示する
CREATE VIEW form_pattern_solid AS
WITH RECURSIVE p(pattern) AS MATERIALIZED (SELECT DISTINCT j.value FROM (SELECT DISTINCT hash FROM sf_file_of WHERE path GLOB '*.schema.json' AND hash IS NOT NULL) f JOIN content_body c ON c.hash = f.hash, json_tree(iif(json_valid(CAST(c.body AS TEXT)), CAST(c.body AS TEXT), '{}')) j WHERE j.key = 'pattern' AND j.type = 'text'),
-- i: 次に読む字の番号。d: かっこの深さ。k: [ ] の中か。cand: 直前の字が、いちばん外側の、省けるかがまだ決まらない字か。ok: 省けない字があった。alt: いちばん外側に「|」があった
s(pattern, i, d, k, cand, ok, alt) AS (
  SELECT pattern, 1, 0, 0, 0, 0, 0 FROM p
  UNION ALL
  SELECT s.pattern,
    CASE WHEN substr(s.pattern, s.i, 1) = '\' THEN s.i + 2 WHEN s.k = 0 AND substr(s.pattern, s.i, 1) = '{' THEN s.i + max(instr(substr(s.pattern, s.i), '}'), 1) ELSE s.i + 1 END,
    CASE WHEN s.k = 1 THEN s.d WHEN substr(s.pattern, s.i, 1) = '(' THEN s.d + 1 WHEN substr(s.pattern, s.i, 1) = ')' THEN s.d - 1 ELSE s.d END,
    CASE WHEN s.k = 1 THEN substr(s.pattern, s.i, 1) <> ']' WHEN substr(s.pattern, s.i, 1) = '[' THEN 1 ELSE 0 END,
    CASE WHEN s.k = 1 THEN substr(s.pattern, s.i, 1) = ']' AND s.d = 0 WHEN substr(s.pattern, s.i, 1) = '\' THEN s.d = 0 AND substr(s.pattern, s.i + 1, 1) NOT GLOB '[bBk1-9]' WHEN instr('[()*?{+^$|', substr(s.pattern, s.i, 1)) > 0 THEN 0 ELSE s.d = 0 END,
    CASE WHEN s.k = 1 OR substr(s.pattern, s.i, 1) IN ('*', '?') OR (substr(s.pattern, s.i, 1) = '{' AND substr(s.pattern, s.i + 1, 1) = '0') THEN s.ok ELSE max(s.ok, s.cand) END,
    CASE WHEN s.k = 0 AND substr(s.pattern, s.i, 1) = '|' AND s.d = 0 THEN 1 ELSE s.alt END
  FROM s WHERE s.i <= length(s.pattern))
SELECT pattern FROM s WHERE i > length(pattern) AND max(ok, cand) = 1 AND alt = 0;

-- 物の形のファイルの、今の中身の値。1 行が 1 つの物。スキルの中のファイルを、共通のファイルより先に見る
CREATE VIEW thing_form AS
SELECT t.skill, t.name AS thing, t.schema_path AS form, (SELECT f.hash FROM sf_file_of f WHERE f.skill = t.skill AND f.path = t.schema_path AND f.hash IS NOT NULL ORDER BY f.common LIMIT 1) AS hash FROM data_thing t WHERE t.schema_path IS NOT NULL;
-- 形のファイルの中身を、登録した欄(表 data_col)の道ごとに読んだ行。1 行が、形のファイルと、欄の道と、その道に当たる節の組。$ref、anyOf、oneOf、items の先まで読む。配列は、道に数えない(欄の名前の [] も外す)。
-- req は、親の required に入っているか。extra は、allOf、then、else の下の節(ほかの節が決めた形に、条件を足すだけの節)か
CREATE VIEW form_node AS
WITH RECURSIVE doc(hash, body) AS MATERIALIZED (SELECT c.hash, json(replace(replace(CAST(c.body AS TEXT), '⟦name:assets/', ''), '⟧', '')) FROM (SELECT DISTINCT hash FROM thing_form WHERE hash IS NOT NULL) f JOIN content_body c ON c.hash = f.hash WHERE json_valid(CAST(c.body AS TEXT))),
-- 読む道: 登録した欄と、その親の道(欄の名前の中の点も、道の区切りとして見る)
want(hash, path, rest) AS (
  SELECT f.hash, '', '.' || replace(c.col, '[]', '') || '.' FROM thing_form f JOIN data_col c ON c.skill = f.skill AND c.thing = f.thing
  UNION SELECT hash, path || '.' || substr(rest, 2, instr(substr(rest, 2), '.') - 1), substr(rest, 1 + instr(substr(rest, 2), '.')) FROM want WHERE length(rest) > 1),
way(hash, path) AS MATERIALIZED (SELECT DISTINCT hash, path FROM want WHERE path <> ''),
n(hash, path, node, req, extra) AS (
  SELECT hash, '', body, 1, 0 FROM doc
  UNION SELECT n.hash, n.path, d.body -> ('$."' || replace(replace(substr(n.node ->> '$."$ref"', 3), '/', '"."'), '~1', '/') || '"'), n.req, n.extra FROM n JOIN doc d ON d.hash = n.hash WHERE n.node ->> '$."$ref"' GLOB '#/*'
  UNION SELECT n.hash, n.path, a.value, n.req, n.extra FROM n, json_each(n.node, '$.anyOf') a
  UNION SELECT n.hash, n.path, a.value, n.req, n.extra FROM n, json_each(n.node, '$.oneOf') a
  UNION SELECT n.hash, n.path, a.value, n.req, 1 FROM n, json_each(n.node, '$.allOf') a
  -- if で分ける節: 型を持つ節の下なら、条件を足すだけの節。型を持たない節の下なら、then と else(then が true のときは if)が、値の形を決める節
  UNION SELECT n.hash, n.path, a.value, n.req, CASE WHEN json_type(n.node, '$.type') IS NULL AND json_type(n.node, '$.properties') IS NULL THEN n.extra ELSE 1 END FROM n, json_each(n.node) a
    WHERE a.type = 'object' AND (a.key IN ('then', 'else') OR (a.key = 'if' AND json_type(n.node, '$.then') = 'true' AND json_type(n.node, '$.type') IS NULL AND json_type(n.node, '$.properties') IS NULL))
  UNION SELECT n.hash, n.path, n.node -> '$.items', n.req, n.extra FROM n WHERE json_type(n.node, '$.items') = 'object'
  UNION SELECT n.hash, w.path, a.value, EXISTS (SELECT 1 FROM json_each(n.node, '$.required') r WHERE r.value = a.key), n.extra FROM n, json_each(n.node, '$.properties') a JOIN way w ON w.hash = n.hash AND w.path = n.path || '.' || a.key WHERE a.type = 'object'
  -- 名前を決めない欄(additionalProperties と patternProperties)
  UNION SELECT n.hash, w.path, a.value, 0, n.extra FROM n JOIN way w ON w.hash = n.hash AND substr(w.path, 1, length(n.path) + 1) = n.path || '.' AND instr(substr(w.path, length(n.path) + 2), '.') = 0
    JOIN (SELECT 1) , json_each(CASE WHEN json_type(n.node, '$.additionalProperties') = 'object' THEN json_array(n.node -> '$.additionalProperties') ELSE coalesce((SELECT json_group_array(json(v.value)) FROM json_each(n.node, '$.patternProperties') v), '[]') END) a
    WHERE json_type(n.node, '$.properties."' || substr(w.path, length(n.path) + 2) || '"') IS NULL)
SELECT hash, substr(path, 2) AS path, node, req, extra FROM n WHERE path <> '' AND node IS NOT NULL;
-- 登録した欄のうち、形のファイルが、壊した値を通してしまう欄。1 行が、欄と、壊し方の組。形のファイルの中身(DB の行)だけで決まるので、確かめのスクリプトを動かさない
CREATE VIEW form_loose AS
WITH c AS MATERIALIZED (SELECT f.skill, f.thing, f.form, f.hash, d.col, replace(d.col, '[]', '') AS path, d.type, d.required FROM thing_form f JOIN data_col d ON d.skill = f.skill AND d.thing = f.thing),
n AS MATERIALIZED (SELECT hash, path, node, req, extra, json_type(node, '$.type') AS tt, node ->> '$.type' AS ty,
    json_type(node, '$.enum') IS 'array' AS has_enum, json_type(node, '$.const') IS NOT NULL AS has_const,
    json_type(node, '$."$ref"') IS NOT NULL OR json_type(node, '$.anyOf') IS NOT NULL OR json_type(node, '$.oneOf') IS NOT NULL OR (json_type(node, '$.if') IS NOT NULL AND json_type(node, '$.else') = 'object' AND json_type(node, '$.type') IS NULL AND json_type(node, '$.properties') IS NULL) AS goes,
    json_type(node, '$.type') IS NOT NULL OR json_type(node, '$.enum') IS NOT NULL OR json_type(node, '$.const') IS NOT NULL OR json_type(node, '$.properties') IS NOT NULL OR json_type(node, '$.items') IS NOT NULL AS typed FROM form_node),
-- その欄の、値の形を決める節(先へ進むだけの節と、条件を足すだけの節を除く)
v AS MATERIALIZED (SELECT c.skill, c.thing, c.form, c.col, c.type, c.required, n.node, n.tt, n.ty, n.has_enum, n.has_const, n.typed,
    n.has_enum = 0 AND n.has_const = 0 AND ((n.tt IS 'text' AND n.ty = 'string') OR (n.tt IS 'array' AND EXISTS (SELECT 1 FROM json_each(n.node, '$.type') t WHERE t.value = 'string'))) AS str
  FROM c JOIN n ON n.hash = c.hash AND n.path = c.path WHERE n.goes = 0 AND n.extra = 0)
SELECT c.skill, c.thing, c.col, '形にない' AS how, c.form FROM c WHERE NOT EXISTS (SELECT 1 FROM n WHERE n.hash = c.hash AND n.path = c.path)
UNION ALL SELECT DISTINCT c.skill, c.thing, c.col, '欠け', c.form FROM c JOIN n ON n.hash = c.hash AND n.path = c.path WHERE c.required = 1 AND n.extra = 0 AND n.req = 0
UNION ALL SELECT DISTINCT skill, thing, col, '型の違い', form FROM v WHERE typed = 0 OR (type = '数' AND str = 1)
UNION ALL SELECT DISTINCT skill, thing, col, '決まった値の外', form FROM v WHERE type = '選択肢' AND (typed = 0 OR str = 1)
-- 空: 文字の欄は、minLength が 1 以上か、空を断る pattern を持つ。空でよい欄は、minLength に 0 を明示する(ない pattern と、形だけでは分からない pattern は、断る)
UNION ALL SELECT DISTINCT skill, thing, col, '空', form FROM v WHERE type IN ('文章', '引用', '番号') AND (typed = 0 OR (str = 1 AND json_type(node, '$.minLength') IS NULL AND NOT EXISTS (SELECT 1 FROM form_pattern_solid s WHERE s.pattern = v.node ->> '$.pattern')));
-- 引用の欄と、ほかを指す欄を、元の文かつながる先と比べる確かめ。1 行が、欄と、壊し方と、比べる物(by_path)の組。step の文が実行するコマンドだけを数える。
-- つながりの一覧(形のファイルと同じ名前の .つながり.json)が欄を挙げる物は、中身の行で決まる(sure = 1)。決まりの .sql が受け取る物は、その欄を比べるかが、行からは決まらない(sure = 0。表 check_trial の試しで見る)
CREATE VIEW col_compare AS
WITH cmd AS MATERIALIZED (SELECT l.skill, l.step_key, l.seq, l.text FROM step_line_all l WHERE instr(l.text, '共通/scripts/shared/') > 0 AND instr(l.text, 'node "') > 0),
c AS MATERIALIZED (SELECT f.skill, f.thing, f.form, trim((SELECT t.path FROM data_thing t WHERE t.skill = f.skill AND t.name = f.thing), '`') AS file, d.col, replace(d.col, '[]', '') AS path, h.how FROM thing_form f JOIN data_col d ON d.skill = f.skill AND d.thing = f.thing
  JOIN (SELECT '引用の不一致' AS how UNION ALL SELECT '指す先がない') h ON (h.how = '引用の不一致' AND d.type = '引用') OR (h.how = '指す先がない' AND d.ref_thing IS NOT NULL)),
-- コマンドが名指すファイル: 文の中の参照記号(表 ref)か、字「共通/<パス>」「<SKILL.md があるフォルダ>/<パス>」
names AS MATERIALIZED (SELECT m.skill, m.text, coalesce(r.target_path, r.target_common_path) AS path FROM cmd m JOIN ref r ON r.skill = m.skill AND r.owner_step_key = m.step_key AND instr(m.text, '⟦' || r.ref_no || '⟧') > 0 WHERE coalesce(r.target_path, r.target_common_path) IS NOT NULL
  UNION SELECT m.skill, m.text, p.path FROM cmd m JOIN (SELECT path FROM sf_common_file WHERE path GLOB '*.json' OR path GLOB '*.sql' UNION SELECT path FROM skill_file WHERE path GLOB '*.json' OR path GLOB '*.sql') p ON instr(m.text, '/' || p.path) > 0),
list AS MATERIALIZED (SELECT DISTINCT n.skill, n.path, e.value ->> '種類' AS kind, trim(replace(replace(replace(coalesce(e.value ->> '配列', '') || '/' || trim(coalesce(e.value ->> '引用の欄', e.value ->> '欄', ''), '/'), '/0/', '/'), '//', '/'), '/', '.'), '.') AS col
  FROM names n JOIN sf_file_of f ON f.skill = n.skill AND f.path = n.path AND f.hash IS NOT NULL JOIN content_body b ON b.hash = f.hash, json_each(iif(json_valid(CAST(b.body AS TEXT)), CAST(b.body AS TEXT), '{}'), '$."つながり"') e
  WHERE n.path GLOB '*.つながり.json' AND instr(n.text, ' つながり ') > 0)
SELECT DISTINCT c.skill, c.thing, c.col, c.how, l.path AS by_path, 1 AS sure FROM c JOIN list l ON l.skill = c.skill AND l.col = c.path AND l.kind = CASE c.how WHEN '引用の不一致' THEN '引用' ELSE '番号' END
-- 決まりの .sql を渡すコマンドが、同じ行で、その物のファイルか形のファイルを渡す
UNION SELECT DISTINCT c.skill, c.thing, c.col, c.how, s.path, 0 FROM c JOIN names s ON s.skill = c.skill AND s.path GLOB '*.sql'
  WHERE instr(s.text, c.file) > 0 OR EXISTS (SELECT 1 FROM names f WHERE f.skill = s.skill AND f.text = s.text AND f.path = c.form);
-- 共通の 確かめる.mjs を試すときの、決まりと、合う見本。1 行が 1 つの動かし方。files は、基準フォルダに置くファイル(名前と中身)
CREATE TABLE trial_base (
  mode TEXT NOT NULL PRIMARY KEY CHECK (mode IN ('形', 'つながり')),
  rule TEXT NOT NULL CHECK (json_valid(rule)), good TEXT NOT NULL CHECK (json_valid(good)), files TEXT NOT NULL CHECK (json_valid(files))
) STRICT, WITHOUT ROWID;
INSERT INTO trial_base(mode, rule, good, files) VALUES
  ('形', '{"$schema":"http://json-schema.org/draft-07/schema#","type":"object","required":["名前","種類","数","番号","一覧","値"],"additionalProperties":false,"properties":{"名前":{"type":"string","minLength":1},"種類":{"type":"string","enum":["甲","乙"]},"数":{"type":"integer","minimum":0},"番号":{"type":"string","pattern":"^[A-Z]-[0-9]+$"},"一覧":{"type":"array","minItems":1,"items":{"$ref":"#/definitions/行"}},"値":{"anyOf":[{"type":"string","minLength":1},{"type":"null"}]}},"definitions":{"行":{"type":"object","required":["文"],"additionalProperties":false,"properties":{"文":{"type":"string","minLength":1}}}}}',
   '{"名前":"見本","種類":"甲","数":1,"番号":"A-1","一覧":[{"文":"見本の文"}],"値":null}', '{}'),
  ('つながり', '{"つながり":[{"種類":"番号","配列":"/行","欄":"番号","先のファイル":"元の文.md","先の形式":"text"},{"種類":"引用","配列":"/行","ファイルの欄":"ファイル","行の欄":"行","引用の欄":"引用"}]}',
   '{"行":[{"番号":"A-1","ファイル":"元の文.md","行":2,"引用":"見本の文"}]}', '{"元の文.md":"A-1\n見本の文\n"}');
-- 壊し方の種類。1 行が、1 つの種類と、その種類の見本 1 件。共通の 確かめる.mjs は、種類ごとに 1 回だけ動かす(物と欄ごとには、動かさない)。expect は、正しい終了コード
-- 「引用の不一致」と「指す先がない」は、スキルの決まりの .sql の試し(表 check_trial の skill がある行)でも使う
CREATE TABLE trial_kind (
  name TEXT NOT NULL PRIMARY KEY CHECK (length(trim(name)) > 0),
  mode TEXT NOT NULL REFERENCES trial_base(mode), data TEXT NOT NULL CHECK (length(trim(data)) > 0), expect INTEGER NOT NULL CHECK (expect IN (0, 1, 2))
) STRICT, WITHOUT ROWID;
CREATE INDEX trial_kind_fk_mode ON trial_kind(mode);
INSERT INTO trial_kind(name, mode, data, expect) VALUES
  ('壊していない形', '形', '{"名前":"見本","種類":"甲","数":1,"番号":"A-1","一覧":[{"文":"見本の文"}],"値":null}', 0),
  ('欠け', '形', '{"種類":"甲","数":1,"番号":"A-1","一覧":[{"文":"見本の文"}],"値":null}', 1),
  ('空', '形', '{"名前":"","種類":"甲","数":1,"番号":"A-1","一覧":[{"文":"見本の文"}],"値":null}', 1),
  ('型の違い', '形', '{"名前":1,"種類":"甲","数":1,"番号":"A-1","一覧":[{"文":"見本の文"}],"値":null}', 1),
  ('決まった値の外', '形', '{"名前":"見本","種類":"丙","数":1,"番号":"A-1","一覧":[{"文":"見本の文"}],"値":null}', 1),
  ('決めていない欄', '形', '{"名前":"見本","種類":"甲","数":1,"番号":"A-1","一覧":[{"文":"見本の文"}],"値":null,"余り":1}', 1),
  ('字の並びの外', '形', '{"名前":"見本","種類":"甲","数":1,"番号":"1-A","一覧":[{"文":"見本の文"}],"値":null}', 1),
  ('数の範囲の外', '形', '{"名前":"見本","種類":"甲","数":-1,"番号":"A-1","一覧":[{"文":"見本の文"}],"値":null}', 1),
  ('空の配列', '形', '{"名前":"見本","種類":"甲","数":1,"番号":"A-1","一覧":[],"値":null}', 1),
  ('参照の先の空', '形', '{"名前":"見本","種類":"甲","数":1,"番号":"A-1","一覧":[{"文":""}],"値":null}', 1),
  ('どの枝にも合わない', '形', '{"名前":"見本","種類":"甲","数":1,"番号":"A-1","一覧":[{"文":"見本の文"}],"値":1}', 1),
  ('読めない JSON', '形', '{"名前":', 2),
  ('壊していないつながり', 'つながり', '{"行":[{"番号":"A-1","ファイル":"元の文.md","行":2,"引用":"見本の文"}]}', 0),
  ('指す先がない', 'つながり', '{"行":[{"番号":"A-9","ファイル":"元の文.md","行":2,"引用":"見本の文"}]}', 1),
  ('引用の不一致', 'つながり', '{"行":[{"番号":"A-1","ファイル":"元の文.md","行":2,"引用":"元にない文"}]}', 1);
-- 確かめを、壊したデータで試した記録。1 行が 1 回。skill が NULL の行は、共通の 確かめる.mjs の試し(by_path は、そのパス)。skill がある行は、そのスキルの決まりの .sql(by_path)の試し。
-- 終了コードは、出たままを入れる(壊した値を通した 0 も入る)。合否は、ビュー check_trial_bad が決める
CREATE TABLE check_trial (
  run INTEGER NOT NULL PRIMARY KEY CHECK (run > 0),
  skill TEXT REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,
  by_path TEXT NOT NULL CHECK (length(trim(by_path)) > 0), how TEXT NOT NULL REFERENCES trial_kind(name),
  exit_code INTEGER NOT NULL CHECK (exit_code BETWEEN 0 AND 255), message TEXT CHECK (message IS NULL OR length(trim(message)) > 0),
  CHECK (skill IS NULL OR how IN ('指す先がない', '引用の不一致'))
) STRICT;
-- 試したときに、確かめが読んだプログラムと決まりの、中身の値。1 行が 1 つのファイル。「古い」と表示するためだけに使う(中身が変わっても、記録は使い続ける)
CREATE TABLE check_trial_file (
  run INTEGER NOT NULL REFERENCES check_trial(run) ON DELETE CASCADE, path TEXT NOT NULL CHECK (length(trim(path)) > 0),
  hash TEXT NOT NULL CHECK (length(hash) = 64 AND hash NOT GLOB '*[^0-9a-f]*'),
  PRIMARY KEY (run, path)
) STRICT, WITHOUT ROWID;
CREATE TRIGGER check_trial_no_replace BEFORE INSERT ON check_trial WHEN EXISTS (SELECT 1 FROM check_trial t WHERE t.run = NEW.run) BEGIN SELECT RAISE(ABORT, '試した記録は、置き換えられない。新しい番号で入れる'); END;
CREATE TRIGGER check_trial_no_update BEFORE UPDATE OF run, by_path, how, exit_code, message ON check_trial BEGIN SELECT RAISE(ABORT, '試した記録は、書き換えられない。動かし直す'); END;
-- 試しの、一番新しい記録。1 行が、スキル(共通は NULL)と、確かめと、種類の組。stale は、試したあとに、読んだファイルの中身が変わったか
CREATE VIEW check_trial_last AS
SELECT t.skill, t.by_path, t.how, t.run, t.exit_code, t.message, CASE WHEN t.skill IS NULL THEN k.expect ELSE 1 END AS expect,
  EXISTS (SELECT 1 FROM check_trial_file f WHERE f.run = t.run AND NOT EXISTS (SELECT 1 FROM sf_file_of o WHERE o.path = f.path AND o.hash = f.hash AND (o.common = 1 OR o.skill = t.skill))) AS stale
FROM check_trial t JOIN trial_kind k ON k.name = t.how
WHERE t.run = (SELECT max(x.run) FROM check_trial x WHERE x.skill IS t.skill AND x.by_path = t.by_path AND x.how = t.how);
-- 不合格の試し。1 行が、スキルと、確かめと、種類の組。一番新しい記録が、壊した値を通したか、壊していない値を断った物。共通の確かめの不合格は、それを使うスキルの全部に出る。
-- 中身が変わって古くなった不合格も、新しい記録が入るまで残る。判定できなかった試し(正しい終了コードが 0 か 1 なのに 2 以上)は、不合格でなく、ビュー evidence_gap に出る
CREATE VIEW check_trial_bad AS
SELECT coalesce(l.skill, u.skill) AS skill, l.by_path, l.how FROM check_trial_last l LEFT JOIN sf_skill_common u ON l.skill IS NULL AND u.path = l.by_path
WHERE l.exit_code <> l.expect AND (l.exit_code < 2 OR l.expect = 2) AND coalesce(l.skill, u.skill) IS NOT NULL;
-- 証跡のない所と、古い所の一覧。1 行が 1 つの証跡。why は、ない(1 度も記録がない)、古い(記録のあとに、中身か日付が変わった)、判定できなかった(動かしたが、合否が出なかった)のどれか。
-- ここに出ることは、版の登録を断る理由にしない。あとから埋める(埋め方は、設計.md の章 105)。不合格の結果は、ここでなく、違反を探すビューと、版の登録のトリガーが断る
CREATE VIEW evidence_gap AS
SELECT 'ツールの結果' AS kind, c.skill, t.name AS target, CASE WHEN EXISTS (SELECT 1 FROM scan_run r WHERE r.skill = c.skill AND r.tool = t.name) THEN '古い' ELSE 'ない' END AS why
  FROM skill_current c JOIN skill_side x ON x.skill = c.skill JOIN scan_tool t ON t.side <> '新' OR x.side = '新' WHERE NOT EXISTS (SELECT 1 FROM scan_run r WHERE r.skill = c.skill AND r.content_hash = c.content_hash AND r.tool = t.name)
UNION ALL SELECT 'ツールの版', c.skill, r.tool, '古い' FROM skill_current c JOIN scan_run r ON r.skill = c.skill AND r.content_hash = c.content_hash WHERE r.tool_version IS NOT NULL
  AND r.tool_version NOT IN (SELECT n.tool_version FROM scan_run n WHERE n.tool = r.tool AND n.tool_version IS NOT NULL AND n.ran_at = (SELECT max(m.ran_at) FROM scan_run m WHERE m.tool = r.tool AND m.tool_version IS NOT NULL)) -- そのツールを一番新しく動かした時と、版が違う
UNION ALL SELECT DISTINCT '事実の範囲', b.skill, b.hit, CASE WHEN b.hit GLOB '調べた中身が*' THEN '古い' ELSE 'ない' END FROM sf_fact_bad b JOIN skill_current c ON c.skill = b.skill AND c.content_hash = b.content_hash WHERE b.at = '記録'
UNION ALL SELECT '必要な物がない状態で動かした記録', w.skill, w.item, CASE WHEN EXISTS (SELECT 1 FROM need_run r WHERE r.skill = w.skill AND r.item = w.item) THEN '古い' ELSE 'ない' END
  FROM need_run_want w JOIN skill_current c ON c.skill = w.skill WHERE NOT EXISTS (SELECT 1 FROM need_run r WHERE r.skill = w.skill AND r.item = w.item AND r.content_hash = c.content_hash)
UNION ALL SELECT '共有のテスト', f.skill, f.path, CASE WHEN EXISTS (SELECT 1 FROM shared_test_file x WHERE x.path = f.path) THEN '古い' ELSE 'ない' END
  FROM (SELECT skill, path, hash FROM sf_file_of WHERE common = 0 AND hash IS NOT NULL UNION ALL SELECT skill, path, hash FROM sf_skill_common) f WHERE f.path GLOB 'scripts/shared/*' AND NOT EXISTS (SELECT 1 FROM shared_test_file x WHERE x.path = f.path AND x.hash = f.hash)
UNION ALL SELECT '確かめの試し', '(共通)', k.name, CASE WHEN l.run IS NULL THEN 'ない' WHEN l.stale THEN '古い' ELSE '判定できなかった' END
  FROM trial_kind k LEFT JOIN check_trial_last l ON l.skill IS NULL AND l.how = k.name WHERE l.run IS NULL OR l.stale OR (l.exit_code >= 2 AND l.expect < 2)
UNION ALL SELECT '確かめの試し', m.skill, m.by_path || ' の ' || m.how, CASE WHEN l.run IS NULL THEN 'ない' WHEN l.stale THEN '古い' ELSE '判定できなかった' END
  FROM (SELECT DISTINCT skill, by_path, how FROM col_compare WHERE sure = 0) m LEFT JOIN check_trial_last l ON l.skill = m.skill AND l.by_path = m.by_path AND l.how = m.how WHERE l.run IS NULL OR l.stale OR l.exit_code >= 2
UNION ALL SELECT 'リンクを開いた記録', b.skill, b.url, CASE b.why WHEN '30 日より前に確かめた' THEN '古い' WHEN '相手が自動の確認を断った' THEN '判定できなかった' ELSE 'ない' END FROM url_bad b WHERE b.why <> '切れている'
UNION ALL SELECT '旧と新を比べた記録', b.skill, b.case_id, CASE WHEN r.skill IS NULL THEN 'ない' ELSE '古い' END FROM behavior_case b LEFT JOIN behavior_run r ON r.skill = b.skill AND r.case_id = b.case_id AND r.side = '新'
  WHERE r.version IS NULL OR r.version <> (SELECT max(v.version) FROM skill_version v WHERE v.skill = b.skill)
UNION ALL SELECT '見本の入力で動かした記録', g.skill, g.case_id, CASE WHEN EXISTS (SELECT 1 FROM golden_run r WHERE r.skill = g.skill AND r.case_id = g.case_id) THEN '古い' ELSE 'ない' END
  FROM golden_case g JOIN skill_current c ON c.skill = g.skill WHERE NOT EXISTS (SELECT 1 FROM golden_run r WHERE r.skill = g.skill AND r.case_id = g.case_id AND r.content_hash = c.content_hash)
UNION ALL SELECT 'AI が読んだ記録', c.skill, n.view_name, CASE WHEN EXISTS (SELECT 1 FROM ai_read a WHERE a.skill = c.skill AND a.view_name = n.view_name) THEN '古い' ELSE 'ない' END
  FROM skill_current c CROSS JOIN (SELECT '安全' AS view_name UNION ALL SELECT '要らない文' UNION ALL SELECT '見た目') n WHERE NOT EXISTS (SELECT 1 FROM ai_read a WHERE a.skill = c.skill AND a.view_name = n.view_name AND a.content_hash = c.content_hash)
UNION ALL SELECT '検査とテストの記録', c.skill, n.kind, CASE WHEN EXISTS (SELECT 1 FROM sf_check k WHERE k.skill = c.skill AND k.kind = n.kind) THEN '古い' ELSE 'ない' END
  FROM skill_current c CROSS JOIN (SELECT '安全性' AS kind UNION ALL SELECT '品質' UNION ALL SELECT 'テスト') n WHERE NOT EXISTS (SELECT 1 FROM sf_check k WHERE k.skill = c.skill AND k.kind = n.kind AND k.content_hash = c.content_hash)
UNION ALL SELECT 'スクリプトの読み書きを見た記録', '(部品)', i.component || ' が' || i.way || ' ' || i.thing, 'ない' FROM script_io i WHERE NOT EXISTS (SELECT 1 FROM script_seen s WHERE s.component = i.component AND s.way = i.way AND s.thing = i.thing)
UNION ALL SELECT 'guide.html を作った記録', g.skill, 'guide.html', CASE g.reason WHEN '作った記録がない' THEN 'ない' ELSE '古い' END FROM guide_stale g
UNION ALL SELECT 'zip の案内を作った記録', '(共通)', g.bundle, CASE g.reason WHEN '作った記録がない' THEN 'ない' ELSE '古い' END FROM bundle_guide_stale g;
-- 主な出力を作らない step の役割。1 行が 1 つの step。準備、確かめ、片付け、報告の step は、主な出力につながらなくてよい。
CREATE TABLE step_role (
  skill TEXT NOT NULL, step_key TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('準備', '確かめ', '片付け', '報告')),
  PRIMARY KEY (skill, step_key), FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
-- 決まった値がある入力。1 行が 1 つの入力。決まった値がある入力は、ユーザーに聞けない(トリガー)。
CREATE TABLE input_default (
  skill TEXT NOT NULL, input TEXT NOT NULL, value TEXT NOT NULL CHECK (length(trim(value)) > 0),
  PRIMARY KEY (skill, input),
  FOREIGN KEY (skill, input) REFERENCES skill_input(skill, name) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE TRIGGER input_ask_default_insert BEFORE INSERT ON input_ask
WHEN EXISTS (SELECT 1 FROM input_default d WHERE d.skill = NEW.skill AND d.input = NEW.input)
BEGIN SELECT RAISE(ABORT, '決まった値がある入力は、聞けない'); END;
CREATE TRIGGER input_default_asked_insert BEFORE INSERT ON input_default
WHEN EXISTS (SELECT 1 FROM input_ask a WHERE a.skill = NEW.skill AND a.input = NEW.input)
BEGIN SELECT RAISE(ABORT, '聞く入力に、決まった値を登録できない'); END;
-- 主な出力につながる step。主な出力を作る step(表 output_step)と、主な出力の物の欄を書く step から、その step が使う欄を書く step と、使う値を作る step を、さかのぼって集める。
CREATE VIEW step_need AS
WITH RECURSIVE need(skill, step_key) AS (
  SELECT o.skill, o.step_key FROM output_step o JOIN purpose p ON p.skill = o.skill AND p.main_output = o.output
  UNION SELECT w.skill, w.step_key FROM col_write w JOIN data_thing t ON t.skill = w.skill AND t.name = w.thing JOIN purpose p ON p.skill = w.skill AND p.main_output = t.output
  UNION SELECT u.skill, w.step_key FROM need n JOIN col_use u ON u.skill = n.skill AND u.step_key = n.step_key JOIN col_write w ON w.skill = u.skill AND w.thing = u.thing AND w.col = u.col
  UNION SELECT u.skill, v.step_key FROM need n JOIN step_value_use u ON u.skill = n.skill AND u.step_key = n.step_key JOIN step_value v ON v.skill = u.skill AND v.name = u.name)
SELECT n.skill, n.step_key FROM need n;
-- 物と欄の登録が、合わない所。1 行が、スキルと、合わない理由。物を 1 つ以上登録したスキルだけを見る。
CREATE VIEW data_bad AS
SELECT u.skill, '分かれ道と数える欄は、選択肢だけ: ' || u.thing || ' の ' || u.col AS why FROM col_use u JOIN data_col c ON c.skill = u.skill AND c.thing = u.thing AND c.col = u.col WHERE u.how IN ('分かれ道', '数える') AND c.type <> '選択肢'
UNION ALL SELECT u.skill, '後の step が使う欄は、必ず要る: ' || u.thing || ' の ' || u.col FROM col_use u JOIN data_col c ON c.skill = u.skill AND c.thing = u.thing AND c.col = u.col WHERE c.required = 0
UNION ALL SELECT t.skill, '形のファイルが決まらない物: ' || t.name FROM data_thing t WHERE NOT EXISTS (SELECT 1 FROM thing_form f WHERE f.skill = t.skill AND f.thing = t.name AND f.hash IS NOT NULL)
UNION ALL SELECT t.skill, '形のファイルが、残るファイルの形と違う物: ' || t.name FROM data_thing t JOIN kept_file k ON k.skill = t.skill AND k.name = t.output WHERE t.schema_path IS NOT NULL AND k.schema_path IS NOT NULL AND k.schema_path <> t.schema_path
UNION ALL SELECT l.skill, '形のファイルが、壊した値を通す欄(' || l.how || '): ' || l.thing || ' の ' || l.col FROM form_loose l
UNION ALL SELECT b.skill, '確かめが、壊した値を通した: ' || b.by_path || ' の ' || b.how FROM check_trial_bad b
UNION ALL SELECT c.skill, '書く step のない欄: ' || c.thing || ' の ' || c.col FROM data_col c WHERE NOT EXISTS (SELECT 1 FROM col_write w WHERE w.skill = c.skill AND w.thing = c.thing AND w.col = c.col)
UNION ALL SELECT x.skill, '欄が全部同じ物が、2 つある: ' || x.name || ' と ' || y.name FROM data_thing x JOIN data_thing y ON y.skill = x.skill AND x.name < y.name
  WHERE (SELECT group_concat(k.col || ':' || k.type, '|') FROM (SELECT c.col, c.type FROM data_col c WHERE c.skill = x.skill AND c.thing = x.name ORDER BY c.col) k)
     IS (SELECT group_concat(k.col || ':' || k.type, '|') FROM (SELECT c.col, c.type FROM data_col c WHERE c.skill = y.skill AND c.thing = y.name ORDER BY c.col) k)
UNION ALL SELECT o.skill, '新のスキルの、ファイルの最終出力に、残るファイルの登録がない: ' || o.name FROM skill_output o JOIN skill_side x ON x.skill = o.skill WHERE x.side = '新' AND o.kind = 'ファイル' AND NOT EXISTS (SELECT 1 FROM kept_file f WHERE f.skill = o.skill AND f.name = o.name)
UNION ALL SELECT f.skill, '新のスキルの、JSON の残るファイルに、物の登録がない: ' || f.name FROM kept_file f JOIN skill_side x ON x.skill = f.skill WHERE x.side = '新' AND f.ext = '.json' AND NOT EXISTS (SELECT 1 FROM data_thing t WHERE t.skill = f.skill AND t.output = f.name)
UNION ALL SELECT t.skill, '欄のない物: ' || t.name FROM data_thing t WHERE NOT EXISTS (SELECT 1 FROM data_col c WHERE c.skill = t.skill AND c.thing = t.name)
UNION ALL SELECT s.skill, 'step の種別が、AI が書く欄と合わない: ' || s.step_key FROM step s
  WHERE EXISTS (SELECT 1 FROM col_write w WHERE w.skill = s.skill AND w.step_key = s.step_key) AND (s.kind = 'AI') <> EXISTS (SELECT 1 FROM col_write w WHERE w.skill = s.skill AND w.step_key = s.step_key AND w.by_ai = 1)
UNION ALL SELECT s.skill, '主な出力につながらない step: ' || s.step_key FROM step s
  WHERE EXISTS (SELECT 1 FROM purpose p WHERE p.skill = s.skill) AND EXISTS (SELECT 1 FROM skill_side x WHERE x.skill = s.skill AND (x.side = '新' OR EXISTS (SELECT 1 FROM data_thing t WHERE t.skill = s.skill)))
    AND NOT EXISTS (SELECT 1 FROM step_need n WHERE n.skill = s.skill AND n.step_key = s.step_key) AND NOT EXISTS (SELECT 1 FROM step_role r WHERE r.skill = s.skill AND r.step_key = s.step_key)
    AND NOT EXISTS (SELECT 1 FROM col_use u JOIN data_thing t ON t.skill = u.skill AND t.name = u.thing JOIN purpose p ON p.skill = u.skill AND p.main_output = t.output WHERE u.skill = s.skill AND u.step_key = s.step_key);
-- スクリプトの頭の説明の、読むものと書くものの行。表 script_io から組み立てる。
CREATE VIEW script_io_line AS
SELECT i.component, i.way, CASE i.way WHEN '読む' THEN '読むもの: ' ELSE '書くもの: ' END || group_concat(i.thing, '、') AS line
FROM (SELECT x.component, x.way, x.thing FROM script_io x ORDER BY x.component, x.way, x.thing) i GROUP BY i.component, i.way;
-- 「できないこと」の、扱わない依頼の行。任せる相手があるときは、相手のスキルの、列から組み立てた目的の文を付ける。
CREATE VIEW not_scene_line AS
SELECT n.skill, n.seq, n.ask || CASE WHEN n.go_to IS NOT NULL THEN '(' || n.go_to || 'に任せる。' || coalesce((SELECT l.line FROM purpose_line l WHERE l.skill = n.go_to), '相手の目的の行が、まだない') || ')' ELSE '(' || n.why || ')' END AS line
FROM not_scene n;

-- ======================================================================
-- E. 計算するもの(ビュー)
-- ======================================================================

-- step の番号。phase は seq の順、step は phase の中の seq の順に、1 から数える。
CREATE VIEW step_number AS
SELECT s.skill, s.step_key, p.phase_no, s.place,
       row_number() OVER (PARTITION BY s.skill, s.phase_key ORDER BY s.seq) AS step_no,
       p.phase_no || '-' || row_number() OVER (PARTITION BY s.skill, s.phase_key ORDER BY s.seq) AS number
FROM step s
JOIN (SELECT skill, phase_key, row_number() OVER (PARTITION BY skill ORDER BY seq) AS phase_no FROM phase) p
  ON p.skill = s.skill AND p.phase_key = s.phase_key;

-- step から step へ進む線。行き先の行、選択肢、文の中の「step <番号>」から集める。
CREATE VIEW step_edge AS
SELECT skill, step_key AS from_step, target_step_key AS to_step, '行き先' AS via FROM step_route_all WHERE target = 'step'
UNION SELECT skill, step_key, target_step_key, '選択肢' FROM step_choice_all WHERE target_step_key IS NOT NULL
UNION SELECT skill, owner_step_key, target_step_key, '文' FROM ref WHERE target = 'step' AND owner_step_key IS NOT NULL;

-- step が名前を書くファイル(「使う step」の列の元)。
CREATE VIEW step_file_use AS
SELECT DISTINCT r.skill, r.owner_step_key AS step_key, r.target_path AS path, f.component
FROM ref r JOIN skill_file f ON f.skill = r.skill AND f.path = r.target_path
WHERE r.target IN ('ファイル', 'ファイルの名前') AND r.owner_step_key IS NOT NULL;

-- スキルが、ないと動かないスキル(1 段)。登録した依存(表 skill_need)と、スキルの関係(表 skill_relation)の「部品として使う」のうち必ず要る物。関係の行は、from_skill が要る部品、to_skill が使う側
CREATE VIEW skill_need_one AS
SELECT skill, needed FROM skill_need WHERE required = 1
UNION SELECT to_skill, from_skill FROM skill_relation WHERE kind = '部品として使う' AND required = 1;
-- スキルが要るスキルの全部(依存をたどる)。
CREATE VIEW skill_need_all AS
WITH RECURSIVE r(skill, needed) AS (
  SELECT skill, needed FROM skill_need_one
  UNION SELECT r.skill, n.needed FROM r JOIN skill_need_one n ON n.skill = r.needed)
SELECT skill, needed FROM r;

-- zip の流れのスキル。目的(表 goal)の zip は、目的の流れ(表 goal_step)から決まり、人は登録しない。表 bundle_skill の行は、目的の表にない zip(確かめ用の zip など)と、目的の流れのほかに加えるスキルのときだけ使う(目的の流れより後ろの順になる)
CREATE VIEW bundle_flow AS
SELECT b.name AS bundle, s.skill, min(s.seq) AS seq FROM bundle b JOIN goal_step s ON s.goal = b.goal WHERE s.skill IS NOT NULL GROUP BY b.name, s.skill
UNION ALL SELECT m.bundle, m.skill, 100000 + m.seq FROM bundle_skill m JOIN bundle b ON b.name = m.bundle WHERE NOT EXISTS (SELECT 1 FROM goal_step s WHERE s.goal = b.goal AND s.skill = m.skill);
-- zip に入るスキルの全部(目的の流れのスキルと、そのスキルが必ず使うスキル)。
CREATE VIEW bundle_skill_all AS
SELECT bundle, skill, '流れ' AS why FROM bundle_flow
UNION SELECT b.bundle, a.needed, '依存' FROM bundle_flow b JOIN skill_need_all a ON a.skill = b.skill
WHERE NOT EXISTS (SELECT 1 FROM bundle_flow x WHERE x.bundle = b.bundle AND x.skill = a.needed);

-- zip ごとの案内(HTML)を作った記録。1 行が 1 つの zip。data は、作ったときのデータ(ビュー bundle_guide_data の字そのもの)で、今のデータと比べて、古い案内を見つける。
CREATE TABLE bundle_guide_build (
  bundle TEXT NOT NULL PRIMARY KEY REFERENCES bundle(name) ON UPDATE CASCADE ON DELETE CASCADE,
  data TEXT NOT NULL CHECK (json_valid(data)),
  template_version TEXT NOT NULL CHECK (length(template_version) = 12),   -- 作ったときの、ひな形と共通の CSS の中身の値
  made_at TEXT NOT NULL CHECK (made_at GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]-[0-2][0-9][0-5][0-9]' AND strftime('%Y-%m-%d-%H%M', substr(made_at, 1, 10) || ' ' || substr(made_at, 12, 2) || ':' || substr(made_at, 14, 2)) IS made_at),
  html BLOB NOT NULL CHECK (length(html) > 0)
) STRICT;  -- 大きい BLOB を持つので、WITHOUT ROWID にしない

-- スキルから見える、プログラムと決まりのファイル。スキルの中のファイル(common = 0)と、共通のファイル(common = 1。どのスキルからも見える)。
-- 共通のフォルダの中のパスは、スキルの中に置いていたときのパスと同じ字(例: scripts/shared/確かめる.mjs)なので、パスの字で引ける
CREATE VIEW sf_file_of AS
SELECT f.skill, f.path, c.hash, 0 AS common FROM skill_file f LEFT JOIN component c ON c.name = f.component
UNION ALL SELECT k.name, s.path, c.hash, 1 FROM skill k CROSS JOIN sf_common_file s JOIN component c ON c.name = s.component;
-- スクリプトのパスを持つ 3 つの表(skill_script_note、script_many、step_result の check_path)と、形のファイルなどのパスを持つ列(step_result の schema_path、skill_reference、kept_file と data_thing の schema_path)の、指す先。1 行が、1 つの指す行
CREATE VIEW sf_script_pointer AS
SELECT 'skill_script_note' AS tbl, skill, path FROM skill_script_note
UNION ALL SELECT 'script_many', skill, path FROM script_many
UNION ALL SELECT 'step_result', skill, check_path FROM step_result
UNION ALL SELECT 'step_result の形のファイル', skill, schema_path FROM step_result
UNION ALL SELECT 'skill_reference', skill, path FROM skill_reference
UNION ALL SELECT 'kept_file の形のファイル', skill, schema_path FROM kept_file WHERE schema_path IS NOT NULL
UNION ALL SELECT 'data_thing の形のファイル', skill, schema_path FROM data_thing WHERE schema_path IS NOT NULL;
-- スキルの中のファイルの名前を変えたときと、消したときに、3 つの表の行を合わせる(外部キーの ON UPDATE CASCADE と ON DELETE CASCADE の代わり)
CREATE TRIGGER sf_script_pointer_rename AFTER UPDATE OF skill, path ON skill_file WHEN NEW.skill IS NOT OLD.skill OR NEW.path IS NOT OLD.path
BEGIN
  UPDATE skill_script_note SET skill = NEW.skill, path = NEW.path WHERE skill = OLD.skill AND path = OLD.path;
  UPDATE script_many SET skill = NEW.skill, path = NEW.path WHERE skill = OLD.skill AND path = OLD.path;
  UPDATE step_result SET check_path = NEW.path WHERE skill IN (OLD.skill, NEW.skill) AND check_path = OLD.path AND NEW.path IS NOT OLD.path;
END;
-- 外した外部キーの代わり(その場で断る): 3 つの表の行は、スキルの中のファイルか、共通のファイルにあるパスだけを持てる。
-- 読み直しと作り直しの間(記録の行がある間)は、行を入れる順が決まっていないので、見ない(違反を探すビューの決まりが出し、記録を消すときに、トリガー *_pointer_clean が確かめる)
-- 行を直すときは、パスを変えたときと、行を別のスキルに付け替えたときに見る。スキルの名前の変更の途中(前の名前のスキルが、もうない)は、見ない(ファイルの行より先に、この表の行のスキルの名前が変わることがある)
CREATE TRIGGER sf_script_pointer_skill_script_note_insert BEFORE INSERT ON skill_script_note
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later)
 AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = NEW.skill AND f.path = NEW.path) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = NEW.path)
BEGIN SELECT RAISE(ABORT, '指す先のスクリプトが、スキルの中にも、共通のフォルダにもない'); END;
CREATE TRIGGER sf_script_pointer_skill_script_note_update BEFORE UPDATE OF skill, path ON skill_script_note
WHEN (NEW.path IS NOT OLD.path OR (NEW.skill IS NOT OLD.skill AND EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill))) AND NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later)
 AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = NEW.skill AND f.path = NEW.path) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = NEW.path)
BEGIN SELECT RAISE(ABORT, '指す先のスクリプトが、スキルの中にも、共通のフォルダにもない'); END;
CREATE TRIGGER sf_script_pointer_script_many_insert BEFORE INSERT ON script_many
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later)
 AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = NEW.skill AND f.path = NEW.path) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = NEW.path)
BEGIN SELECT RAISE(ABORT, '指す先のスクリプトが、スキルの中にも、共通のフォルダにもない'); END;
CREATE TRIGGER sf_script_pointer_script_many_update BEFORE UPDATE OF skill, path ON script_many
WHEN (NEW.path IS NOT OLD.path OR (NEW.skill IS NOT OLD.skill AND EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill))) AND NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later)
 AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = NEW.skill AND f.path = NEW.path) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = NEW.path)
BEGIN SELECT RAISE(ABORT, '指す先のスクリプトが、スキルの中にも、共通のフォルダにもない'); END;
CREATE TRIGGER sf_script_pointer_step_result_insert BEFORE INSERT ON step_result
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later)
 AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = NEW.skill AND f.path = NEW.check_path) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = NEW.check_path)
BEGIN SELECT RAISE(ABORT, '指す先のスクリプトが、スキルの中にも、共通のフォルダにもない'); END;
CREATE TRIGGER sf_script_pointer_step_result_update BEFORE UPDATE OF skill, check_path ON step_result
WHEN (NEW.check_path IS NOT OLD.check_path OR (NEW.skill IS NOT OLD.skill AND EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill))) AND NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later)
 AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = NEW.skill AND f.path = NEW.check_path) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = NEW.check_path)
BEGIN SELECT RAISE(ABORT, '指す先のスクリプトが、スキルの中にも、共通のフォルダにもない'); END;
-- ほかの行が指しているスクリプトは、消せない(スキルごと消すときは、通す)。同じパスの共通のファイルがあるときは、指す先が共通のファイルに変わるだけなので、通す
CREATE TRIGGER sf_script_pointer_keep BEFORE DELETE ON skill_file
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later) AND EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = OLD.path)
 AND (EXISTS (SELECT 1 FROM skill_script_note n WHERE n.skill = OLD.skill AND n.path = OLD.path) OR EXISTS (SELECT 1 FROM step_result r WHERE r.skill = OLD.skill AND r.check_path = OLD.path))
BEGIN SELECT RAISE(ABORT, 'ほかの行(構成.md のスクリプトの行か、AI の step の確かめ)が指しているスクリプトは、消せない'); END;
-- 共通のファイルのパスを変えたときに、そのファイルを指していた 3 つの表の行を合わせる(スキルの中に同じパスのファイルがある行は、スキルの中のファイルを指しているので、変えない)
CREATE TRIGGER sf_common_file_rename AFTER UPDATE OF path ON sf_common_file WHEN NEW.path IS NOT OLD.path
BEGIN
  UPDATE skill_script_note SET path = NEW.path WHERE path = OLD.path AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = skill_script_note.skill AND f.path = OLD.path);
  UPDATE script_many SET path = NEW.path WHERE path = OLD.path AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = script_many.skill AND f.path = OLD.path);
  UPDATE step_result SET check_path = NEW.path WHERE check_path = OLD.path AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = step_result.skill AND f.path = OLD.path);
END;
CREATE TRIGGER sf_common_file_keep BEFORE DELETE ON sf_common_file
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later) AND EXISTS (SELECT 1 FROM sf_script_pointer x WHERE x.path = OLD.path AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = x.skill AND f.path = x.path))
BEGIN SELECT RAISE(ABORT, 'ほかの行が指している共通のファイルは、消せない'); END;
CREATE TRIGGER sf_script_pointer_delete AFTER DELETE ON skill_file WHEN NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = OLD.path)
BEGIN
  DELETE FROM script_many WHERE skill = OLD.skill AND path = OLD.path;
END;

CREATE TRIGGER sf_common_ref_skill_reference_insert BEFORE INSERT ON skill_reference
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later)
 AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = NEW.skill AND f.path = NEW.path) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = NEW.path)
BEGIN SELECT RAISE(ABORT, '指す先のファイルが、スキルの中にも、共通のフォルダにもない'); END;
CREATE TRIGGER sf_common_ref_skill_reference_update BEFORE UPDATE OF skill, path ON skill_reference
WHEN (NEW.path IS NOT OLD.path OR (NEW.skill IS NOT OLD.skill AND EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill))) AND NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later)
 AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = NEW.skill AND f.path = NEW.path) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = NEW.path)
BEGIN SELECT RAISE(ABORT, '指す先のファイルが、スキルの中にも、共通のフォルダにもない'); END;
CREATE TRIGGER sf_common_ref_skill_reference_rename AFTER UPDATE OF skill, path ON skill_file WHEN NEW.skill IS NOT OLD.skill OR NEW.path IS NOT OLD.path
BEGIN UPDATE skill_reference SET skill = NEW.skill, path = NEW.path WHERE skill = OLD.skill AND path = OLD.path; END;
CREATE TRIGGER sf_common_ref_skill_reference_keep BEFORE DELETE ON skill_file
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later) AND EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = OLD.path)
 AND EXISTS (SELECT 1 FROM skill_reference r WHERE r.skill = OLD.skill AND r.path = OLD.path)
BEGIN SELECT RAISE(ABORT, 'ほかの行が指しているファイルは、消せない'); END;
CREATE TRIGGER sf_common_ref_skill_reference_common_rename AFTER UPDATE OF path ON sf_common_file WHEN NEW.path IS NOT OLD.path
BEGIN UPDATE skill_reference SET path = NEW.path WHERE path = OLD.path AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = skill_reference.skill AND f.path = OLD.path); END;
CREATE TRIGGER sf_common_ref_step_result_insert BEFORE INSERT ON step_result
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later)
 AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = NEW.skill AND f.path = NEW.schema_path) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = NEW.schema_path)
BEGIN SELECT RAISE(ABORT, '指す先のファイルが、スキルの中にも、共通のフォルダにもない'); END;
CREATE TRIGGER sf_common_ref_step_result_update BEFORE UPDATE OF skill, schema_path ON step_result
WHEN (NEW.schema_path IS NOT OLD.schema_path OR (NEW.skill IS NOT OLD.skill AND EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill))) AND NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later)
 AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = NEW.skill AND f.path = NEW.schema_path) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = NEW.schema_path)
BEGIN SELECT RAISE(ABORT, '指す先のファイルが、スキルの中にも、共通のフォルダにもない'); END;
CREATE TRIGGER sf_common_ref_step_result_rename AFTER UPDATE OF skill, path ON skill_file WHEN NEW.skill IS NOT OLD.skill OR NEW.path IS NOT OLD.path
BEGIN UPDATE step_result SET skill = NEW.skill, schema_path = NEW.path WHERE skill = OLD.skill AND schema_path = OLD.path; END;
CREATE TRIGGER sf_common_ref_step_result_keep BEFORE DELETE ON skill_file
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later) AND EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = OLD.path)
 AND EXISTS (SELECT 1 FROM step_result r WHERE r.skill = OLD.skill AND r.schema_path = OLD.path)
BEGIN SELECT RAISE(ABORT, 'ほかの行が指しているファイルは、消せない'); END;
CREATE TRIGGER sf_common_ref_step_result_common_rename AFTER UPDATE OF path ON sf_common_file WHEN NEW.path IS NOT OLD.path
BEGIN UPDATE step_result SET schema_path = NEW.path WHERE schema_path = OLD.path AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = step_result.skill AND f.path = OLD.path); END;
CREATE TRIGGER sf_common_ref_kept_file_insert AFTER INSERT ON kept_file
WHEN NEW.schema_path IS NOT NULL AND NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later)
 AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = NEW.skill AND f.path = NEW.schema_path) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = NEW.schema_path)
BEGIN SELECT RAISE(ABORT, '指す先のファイルが、スキルの中にも、共通のフォルダにもない'); END;
CREATE TRIGGER sf_common_ref_kept_file_update AFTER UPDATE OF skill, schema_path ON kept_file
WHEN NEW.schema_path IS NOT NULL AND (NEW.schema_path IS NOT OLD.schema_path OR (NEW.skill IS NOT OLD.skill AND EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill))) AND NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later)
 AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = NEW.skill AND f.path = NEW.schema_path) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = NEW.schema_path)
BEGIN SELECT RAISE(ABORT, '指す先のファイルが、スキルの中にも、共通のフォルダにもない'); END;
CREATE TRIGGER sf_common_ref_kept_file_rename AFTER UPDATE OF skill, path ON skill_file WHEN NEW.skill IS NOT OLD.skill OR NEW.path IS NOT OLD.path
BEGIN UPDATE kept_file SET skill = NEW.skill, schema_path = NEW.path WHERE skill = OLD.skill AND schema_path = OLD.path; END;
CREATE TRIGGER sf_common_ref_kept_file_keep BEFORE DELETE ON skill_file
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later) AND EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = OLD.path)
 AND EXISTS (SELECT 1 FROM kept_file r WHERE r.skill = OLD.skill AND r.schema_path = OLD.path)
BEGIN SELECT RAISE(ABORT, 'ほかの行が指しているファイルは、消せない'); END;
CREATE TRIGGER sf_common_ref_kept_file_common_rename AFTER UPDATE OF path ON sf_common_file WHEN NEW.path IS NOT OLD.path
BEGIN UPDATE kept_file SET schema_path = NEW.path WHERE schema_path = OLD.path AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = kept_file.skill AND f.path = OLD.path); END;
-- 物(data_thing)の形のファイルも、同じ
CREATE TRIGGER sf_common_ref_data_thing_insert AFTER INSERT ON data_thing
WHEN NEW.schema_path IS NOT NULL AND NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later)
 AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = NEW.skill AND f.path = NEW.schema_path) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = NEW.schema_path)
BEGIN SELECT RAISE(ABORT, '指す先のファイルが、スキルの中にも、共通のフォルダにもない'); END;
CREATE TRIGGER sf_common_ref_data_thing_update AFTER UPDATE OF skill, schema_path ON data_thing
WHEN NEW.schema_path IS NOT NULL AND (NEW.schema_path IS NOT OLD.schema_path OR (NEW.skill IS NOT OLD.skill AND EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill))) AND NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later)
 AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = NEW.skill AND f.path = NEW.schema_path) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = NEW.schema_path)
BEGIN SELECT RAISE(ABORT, '指す先のファイルが、スキルの中にも、共通のフォルダにもない'); END;
CREATE TRIGGER sf_common_ref_data_thing_rename AFTER UPDATE OF skill, path ON skill_file WHEN NEW.skill IS NOT OLD.skill OR NEW.path IS NOT OLD.path
BEGIN UPDATE data_thing SET skill = NEW.skill, schema_path = NEW.path WHERE skill = OLD.skill AND schema_path = OLD.path; END;
CREATE TRIGGER sf_common_ref_data_thing_keep BEFORE DELETE ON skill_file
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later) AND EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = OLD.path)
 AND EXISTS (SELECT 1 FROM data_thing r WHERE r.skill = OLD.skill AND r.schema_path = OLD.path)
BEGIN SELECT RAISE(ABORT, 'ほかの行が指しているファイルは、消せない'); END;
CREATE TRIGGER sf_common_ref_data_thing_common_rename AFTER UPDATE OF path ON sf_common_file WHEN NEW.path IS NOT OLD.path
BEGIN UPDATE data_thing SET schema_path = NEW.path WHERE schema_path = OLD.path AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = data_thing.skill AND f.path = OLD.path); END;

-- スキルが使う共通のファイル。1 行が、1 つのスキルが使う 1 つの共通のファイル。人は登録しない(読む先、名指す先、文の中の字から、たどって求める)。
-- 使う: スキルの部品が読む(component_need)。スキルの部品が名指す(component_ref。引数で受ける .sql や .json を含む)。DB の文が「共通/<パス>」の字を持つ。使う共通のファイルが、読むか名指す(共通のファイルの先も、たどる)
CREATE VIEW sf_skill_common AS
WITH RECURSIVE edge(component, path) AS (
  SELECT component, common_path FROM component_need WHERE common_path IS NOT NULL
  UNION SELECT component, common_path FROM component_ref WHERE common_path IS NOT NULL
), said(skill, text, common, folder, given) AS MATERIALIZED (
  -- 共通のファイルを渡す字を持つ文だけに、先に絞る(全部の文と全部の共通のファイルを掛け合わせると、1 回の問い合わせが 10 秒を超える)
  SELECT * FROM (SELECT skill, text, instr(text, '共通/') > 0 AS common, instr(text, '<SKILL.md があるフォルダ>/') > 0 AS folder, instr(text, '=../references/') + instr(text, '.schema.json:') > 0 AS given FROM prose) WHERE common OR folder OR given
), lens(n) AS MATERIALIZED (SELECT DISTINCT length(path) FROM sf_common_file), tail(skill, how, t) AS MATERIALIZED (
  -- 渡す字の後ろの字。共通のファイルのパスが、この字の頭にあるかを、パスの長さごとに、索引で引く(文と共通のファイルを掛け合わせない)
  SELECT skill, '共通/', substr(text, instr(text, '共通/') + 3) FROM said WHERE common
  UNION SELECT skill, 'フォルダ', substr(text, instr(text, '<SKILL.md があるフォルダ>/') + 19) FROM said WHERE folder
  UNION SELECT skill, '共通/', substr(t, instr(t, '共通/') + 3) FROM tail WHERE how = '共通/' AND instr(t, '共通/') > 0
  UNION SELECT skill, 'フォルダ', substr(t, instr(t, '<SKILL.md があるフォルダ>/') + 19) FROM tail WHERE how = 'フォルダ' AND instr(t, '<SKILL.md があるフォルダ>/') > 0
), u(skill, path) AS (
  SELECT f.skill, e.path FROM skill_file f JOIN edge e ON e.component = f.component
  UNION SELECT p.skill, c.path FROM tail p CROSS JOIN lens CROSS JOIN sf_common_file c ON c.path = substr(p.t, 1, lens.n) WHERE p.how = '共通/'
  -- 文の中の参照記号が、共通のファイルを指す
  UNION SELECT r.skill, r.target_common_path FROM ref r WHERE r.target = '共通のファイル'
  -- step の文が「<SKILL.md があるフォルダ>/<パス>」を引数に書き、スキルの中にそのパスがない(読む側は、共通のファイルを読む)
  UNION SELECT p.skill, c.path FROM tail p CROSS JOIN lens CROSS JOIN sf_common_file c ON c.path = substr(p.t, 1, lens.n) WHERE p.how = 'フォルダ' AND substr(p.t, lens.n + 1, 1) = '"' AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = p.skill AND f.path = c.path)
  -- スクリプトのパスを持つ 4 つの表の行が、共通のファイルを指す(スキルの中に、同じパスのファイルがない)
  UNION SELECT x.skill, x.path FROM sf_script_pointer x JOIN sf_common_file c ON c.path = x.path WHERE NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = x.skill AND f.path = x.path)
  -- DB の文が、決まりのファイルからの相対の字「=../references/<名前>」か、--確かめ の引数「<形>.schema.json:<scripts の中のパス>」で、共通のファイルを渡す(スキルの中に、同じパスのファイルがない)
  UNION SELECT p.skill, c.path FROM sf_common_file c JOIN said p ON p.given AND instr(p.text, CASE WHEN c.path GLOB 'references/*' THEN '=../' || c.path ELSE '.schema.json:' || substr(c.path, 9) END) > 0 WHERE (c.path GLOB 'references/*' OR c.path GLOB 'scripts/*.sql') AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = p.skill AND f.path = c.path)
  -- そのスキルのための共通のテスト(テストが読む先も、下でたどる)
  UNION SELECT t.skill, t.path FROM sf_common_test t JOIN sf_common_file c ON c.path = t.path
  UNION SELECT u.skill, e.path FROM u JOIN sf_common_file c ON c.path = u.path JOIN edge e ON e.component = c.component
)
SELECT u.skill, u.path, c.component, p.hash FROM u JOIN sf_common_file c ON c.path = u.path JOIN component p ON p.name = c.component;
-- 共通のテストと、どのスキルのためのテストか。元は、共通のファイル scripts/tests/まとめた物.json の中身。name は、そのスキルでの名前
CREATE VIEW sf_common_test AS
SELECT 'scripts/tests/' || (e.value ->> 'file') AS path, s.value AS skill, 'scripts/tests/' || (e.value ->> 'to') AS name
  FROM sf_common_file f JOIN component p ON p.name = f.component JOIN content_body c ON c.hash = p.hash,
       json_each(iif(json_valid(CAST(c.body AS TEXT)), CAST(c.body AS TEXT), '[]')) e, json_each(e.value, '$.skills') s
 WHERE f.path = 'scripts/tests/まとめた物.json' AND EXISTS (SELECT 1 FROM skill k WHERE k.name = s.value);
-- どのスキルも使わない共通のファイル
CREATE VIEW sf_common_unused AS
SELECT c.path FROM sf_common_file c WHERE NOT EXISTS (SELECT 1 FROM sf_skill_common u WHERE u.path = c.path)
   AND c.path NOT GLOB 'scripts/shared/tests/*'  -- 共有の側のテストは、スキルが使うファイルでない(取り込みが動かして、記録を表 shared_test_run に書く)
   AND NOT EXISTS (SELECT 1 FROM sf_common_test t WHERE t.path = c.path)  -- 使うスキルのある共通のテスト
   AND NOT (c.path = 'scripts/tests/まとめた物.json' AND EXISTS (SELECT 1 FROM sf_common_test));  -- その一覧(上のビューが読む)
-- zip に入れる共通のファイル。その zip のスキルが使う物だけ(手で登録しない)。zip の中では、共通/<パス> に 1 つだけ置く。配らない種類のパス(テストなど)は、除く
CREATE VIEW bundle_common_use AS
SELECT DISTINCT b.bundle, u.path, u.component, u.hash FROM bundle_skill_all b JOIN sf_skill_common u ON u.skill = b.skill
WHERE NOT EXISTS (SELECT 1 FROM file_kind k WHERE k.dist = 0 AND u.path GLOB k.pattern);

-- 配る共通のファイル(配らない種類、テスト、見本を作るコマンドの共通の部品を除く。見本を作る部品は、配らない scripts/tests/見本/手順.json を読む)
CREATE VIEW sf_common_dist AS
SELECT f.path, f.component, x.hash FROM sf_common_file f JOIN component x ON x.name = f.component
 WHERE f.path NOT GLOB '*/tests/*' AND f.path <> 'scripts/見本を作る.mjs' AND NOT EXISTS (SELECT 1 FROM file_kind k WHERE k.dist = 0 AND f.path GLOB k.pattern);
-- zip の「共通」のフォルダに置く、共通のファイル。読む側は、名前を組み立てて読むことがある(スキル.part と スキル.anchor)ので、スキルのある zip には、配る物の全部を置く。
-- references の md だけは、ビュー bundle_common_use にあるか、md でない共通のファイルが名指す物だけを置く
CREATE VIEW bundle_common_put AS
WITH doc(path, base) AS MATERIALIZED (SELECT path, replace(path, rtrim(path, replace(path, '/', '')), '') FROM sf_common_dist WHERE path GLOB 'references/*.md'),
  said(path) AS MATERIALIZED (SELECT d.path FROM doc d WHERE EXISTS (SELECT 1 FROM sf_common_dist t JOIN content_body c ON c.hash = t.hash WHERE t.path NOT GLOB '*.md' AND instr(CAST(c.body AS TEXT), d.base) > 0))
SELECT b.name AS bundle, f.path, f.hash FROM bundle b JOIN sf_common_dist f
 WHERE EXISTS (SELECT 1 FROM bundle_flow s WHERE s.bundle = b.name)
   AND (f.path NOT GLOB 'references/*.md' OR f.path IN (SELECT s.path FROM said s) OR EXISTS (SELECT 1 FROM bundle_common_use u WHERE u.bundle = b.name AND u.path = f.path));

-- zip に入るファイルの全部。hash が NULL の行は、DB から組み立てるファイル。
CREATE VIEW bundle_file AS
SELECT b.bundle, f.skill, f.path, f.source, c.name AS component, c.hash
FROM bundle_skill_all b JOIN sf_dist_file f ON f.skill = b.skill LEFT JOIN component c ON c.name = f.component;  -- 配るファイルだけ(テストは、zip に入れない)

-- 目的を 1 つ選ぶと、その目的の zip に入れる物の全部。1 行が 1 つのファイル。kind は 流れのスキル、依存のスキル(スキルのファイル)、共通のフォルダ、規約、共通のファイル。path は、zip の中のフォルダからのパス
CREATE VIEW bundle_item AS
SELECT b.goal, b.name AS bundle, a.why || 'のスキル' AS kind, a.skill AS owner, 'skills/' || n.name || '/' || f.path AS path FROM bundle b JOIN bundle_skill_all a ON a.bundle = b.name JOIN sf_skill_name n ON n.skill = a.skill JOIN sf_dist_file f ON f.skill = a.skill
UNION ALL SELECT b.goal, b.name, '共通のフォルダ', NULL, 'skills/共通/' || p.path FROM bundle b JOIN bundle_common_put p ON p.bundle = b.name
UNION ALL SELECT b.goal, b.name, '規約', g.rule, f.path FROM bundle b JOIN goal_rule g ON g.goal = b.goal JOIN pack_file f ON f.rule = g.rule
UNION ALL SELECT b.goal, b.name, '共通のファイル', NULL, f.path FROM bundle b JOIN pack_file f ON f.rule IS NULL;
-- 目的が使うのに、zip に入れられない物。1 行が 1 つの物。kind が「自作でない物」の行は、公式のプラグインと本体のコマンドで、配る物ではない。ほかの行が 1 行でもある目的は、zip を作らない(要件 F6)
CREATE VIEW bundle_missing AS
WITH RECURSIVE o(v) AS (SELECT value FROM list_setting WHERE key = 'DB にないスキルの行'),
  step(goal, skill) AS (SELECT s.value ->> 'goal', CASE json_type(s.value, '$.value') WHEN 'text' THEN s.value ->> 'value' ELSE s.value ->> '$.value.s' END FROM o, json_each(o.v, '$.steps') s),
  part(skill, needed) AS (SELECT r.value ->> '$.value.to', r.value ->> '$.value.from' FROM o, json_each(o.v, '$.relations') r WHERE r.value ->> '$.value.kind' = '部品として使う' AND r.value ->> '$.value.required' = 1),
  want(bundle, skill, why) AS (
    SELECT b.name, s.skill, '目的の流れにある' FROM bundle b JOIN step s ON s.goal = b.goal
    UNION SELECT a.bundle, p.needed, a.skill || ' が必ず使う' FROM bundle_skill_all a JOIN part p ON p.skill = a.skill
    UNION SELECT w.bundle, p.needed, w.skill || ' が必ず使う' FROM want w JOIN part p ON p.skill = w.skill)
SELECT b.goal, w.bundle, 'DB にないスキル' AS kind, w.skill AS name, min(w.why) AS why FROM want w JOIN bundle b ON b.name = w.bundle
 WHERE NOT EXISTS (SELECT 1 FROM bundle_skill_all a WHERE a.bundle = w.bundle AND a.skill = w.skill) GROUP BY w.bundle, w.skill
UNION ALL SELECT b.goal, b.name, '中身のない規約', g.rule, '規約のファイル(表 pack_file)が 1 つもない' FROM bundle b JOIN goal_rule g ON g.goal = b.goal WHERE NOT EXISTS (SELECT 1 FROM pack_file f WHERE f.rule = g.rule)
UNION ALL SELECT b.goal, b.name, '中身のない規約', d.path, '規約集 ' || d.rule || ' の文書' FROM bundle b JOIN goal_rule g ON g.goal = b.goal JOIN rule_set_doc d ON d.rule = g.rule WHERE EXISTS (SELECT 1 FROM pack_file f WHERE f.rule = g.rule) AND NOT EXISTS (SELECT 1 FROM pack_file f WHERE f.path = 'rules/' || d.path)
UNION ALL SELECT b.goal, b.name, CASE i.source WHEN '未作成' THEN 'まだ作っていないスキル' ELSE '自作でない物' END, s.item, '目的の流れにある(出どころ: ' || i.source || ')' FROM bundle b JOIN goal_step s ON s.goal = b.goal JOIN list_item i ON i.id = s.item;

-- zip の「共通」のフォルダに 1 つだけ置くファイル。1 行が、zip と、パスと、中身の組。同じ zip の 2 本以上のスキルが、同じパスで、同じ中身を使うファイルである。
-- 同じパスでも、中身が違うスキルのファイルは、そのスキルのフォルダに残る。
CREATE VIEW bundle_common_file AS
SELECT f.bundle, f.path, f.hash, count(DISTINCT f.skill) AS skills FROM bundle_file f WHERE f.hash IS NOT NULL GROUP BY f.bundle, f.path, f.hash HAVING count(DISTINCT f.skill) > 1;

-- 部品を使うスキルの数。
CREATE VIEW component_usage AS
SELECT c.name, c.owner_skill, count(DISTINCT f.skill) AS skills, count(f.path) AS places
FROM component c LEFT JOIN skill_file f ON f.component = c.name GROUP BY c.name;

-- スキルの今の版(番号が一番大きい版)。
CREATE VIEW skill_current AS
SELECT v.skill, v.version, v.content_hash, v.made_at FROM skill_version v
 WHERE v.version = (SELECT max(x.version) FROM skill_version x WHERE x.skill = v.skill);
-- 検査のプログラムが書く、細かい事実。どの表も、中身の値を持つ。合否は、持たない(ビュー check_hit と check_item_state が、事実から計算する)。
-- 同梱のテストを動かした事実。1 行が、スキルの中身と、テストのファイルの組。skipped は、飛ばしたテストがあったか。
CREATE TABLE test_fact (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,
  content_hash TEXT NOT NULL CHECK (length(content_hash) = 12 AND content_hash NOT GLOB '*[^0-9a-f]*'),
  test TEXT NOT NULL CHECK (length(trim(test)) > 0),
  exit_code INTEGER NOT NULL CHECK (exit_code BETWEEN 0 AND 255), skipped INTEGER NOT NULL CHECK (skipped IN (0, 1)),
  note TEXT,                                                           -- 落ちたときと、飛ばしたときの、テストが出した文の終わり
  PRIMARY KEY (skill, content_hash, test),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (note IS NULL OR length(trim(note)) > 0)
) STRICT, WITHOUT ROWID;
-- 案内(guide.html)を、同じ中身から 2 回作った事実。1 行が、スキルの中身。first_hash と second_hash は、作った HTML の中身の値。now_hash は、DB が持つ guide.html の中身の値(ないときは NULL)。
CREATE TABLE guide_fact (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,
  content_hash TEXT NOT NULL CHECK (length(content_hash) = 12 AND content_hash NOT GLOB '*[^0-9a-f]*'),
  first_hash TEXT NOT NULL CHECK (length(first_hash) = 64 AND first_hash NOT GLOB '*[^0-9a-f]*'), second_hash TEXT NOT NULL CHECK (length(second_hash) = 64 AND second_hash NOT GLOB '*[^0-9a-f]*'), now_hash TEXT CHECK (now_hash IS NULL OR (length(now_hash) = 64 AND now_hash NOT GLOB '*[^0-9a-f]*')),
  PRIMARY KEY (skill, content_hash)
) STRICT, WITHOUT ROWID;
-- zip を作って、zip の中の確かめのコマンドを動かした事実。1 行が、スキルの中身。
CREATE TABLE zip_fact (
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE,
  content_hash TEXT NOT NULL CHECK (length(content_hash) = 12 AND content_hash NOT GLOB '*[^0-9a-f]*'),
  exit_code INTEGER NOT NULL CHECK (exit_code BETWEEN 0 AND 255), message TEXT NOT NULL,                   -- 確かめのコマンドの終了コードと、出した文の 1 行目
  PRIMARY KEY (skill, content_hash),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (message IS NULL OR length(trim(message)) > 0)
) STRICT, WITHOUT ROWID;
-- 検査の条件ごとの、合わない所。1 行が 1 つの所。検査のプログラムが見つけた所(表 scan_hit)と、細かい事実から DB が決めた所を、合わせる。
CREATE VIEW check_hit AS
SELECT h.skill, h.content_hash, t.item, h.hit FROM scan_hit h JOIN scan_tool t ON t.name = h.tool AND t.side = '検査'
UNION ALL SELECT f.skill, f.content_hash, 50, f.test || ': 終了コード ' || f.exit_code || coalesce('(' || substr(f.note, 1, 150) || ')', '') FROM test_fact f WHERE f.exit_code <> 0
UNION ALL SELECT f.skill, f.content_hash, 50, f.test || ': 飛ばしたテストがある' || coalesce('(' || substr(f.note, 1, 150) || ')', '') FROM test_fact f WHERE f.skipped = 1
UNION ALL SELECT r.skill, r.content_hash, 50, '同梱のテストが、1 本もない' FROM scan_run r WHERE r.tool = '条件 50' AND NOT EXISTS (SELECT 1 FROM test_fact f WHERE f.skill = r.skill AND f.content_hash = r.content_hash)
UNION ALL SELECT g.skill, g.content_hash, 19, '案内を 2 回作ると、中身が違う' FROM guide_fact g WHERE g.first_hash <> g.second_hash
UNION ALL SELECT g.skill, g.content_hash, 19, 'DB が持つ guide.html が、作り直した中身と違う' FROM guide_fact g WHERE g.now_hash IS NOT NULL AND g.now_hash <> g.first_hash
UNION ALL SELECT z.skill, z.content_hash, 26, 'zip の中の確かめのコマンドが、終了コード ' || z.exit_code || ' で終わった: ' || z.message FROM zip_fact z WHERE z.exit_code <> 0
UNION ALL SELECT c.skill, c.content_hash, 26, '同梱される版が、版と違うツール: ' || t.name FROM skill_current c JOIN skill_tool s ON s.skill = c.skill JOIN tool t ON t.name = s.tool WHERE t.bundled_version IS NOT NULL AND t.bundled_version IS NOT t.version
UNION ALL SELECT skill, content_hash, item, hit FROM sf_fact_bad WHERE at IN ('品質', '安全性')
UNION ALL SELECT r.skill, r.content_hash, t.item, '事実の収集の記録がない' FROM scan_run r JOIN scan_tool t ON t.name = r.tool AND t.side = '検査' JOIN skill_side x ON x.skill = r.skill AND x.side = '新'
  WHERE t.item IN (14, 15, 16, 17, 20, 31, 35, 39, 40) AND NOT EXISTS (SELECT 1 FROM scan_run a WHERE a.skill = r.skill AND a.content_hash = r.content_hash AND a.tool = '事実の収集')
UNION ALL SELECT r.skill, r.content_hash, t.item, '事実が足りないか、版の条件に合わない: ' || b.hit FROM scan_run r JOIN scan_tool t ON t.name = r.tool AND t.side = '検査' JOIN sf_fact_bad b ON b.skill = r.skill AND b.content_hash = r.content_hash AND b.at IN ('版', '記録')
  WHERE t.item IN (14, 15, 16, 17, 20, 31, 35, 39, 40);
-- スキルの検査(安全性、品質)の合否は、プログラムから受け取らない。DB が、起きた事実の行から計算する。
-- 事実は、検査のプログラムが、表 scan_run(その条件の検査のプログラムを、その中身で動かした)と、表 scan_hit(検査のプログラムが見つけた所)に書く。AI が指摘を出す条件の事実は、表 ai_read と ai_finding の行である。
-- 条件ごとの状態。1 行が、スキルの中身(中身の値)と、条件の組。状態は、「判定できない」(その中身の事実がない)、「外れ」(見つけた所か、残っている指摘がある)、「合う」のどれか。
CREATE VIEW check_item_state AS
SELECT c.skill, c.content_hash, m.place AS kind, m.id AS item,
  CASE WHEN m.how = '動かす' THEN
         CASE WHEN r.tool IS NULL THEN '判定できない' WHEN EXISTS (SELECT 1 FROM check_hit h WHERE h.skill = c.skill AND h.content_hash = c.content_hash AND h.item = m.id) THEN '外れ' ELSE '合う' END
       ELSE CASE WHEN NOT EXISTS (SELECT 1 FROM ai_read a WHERE a.skill = c.skill AND a.content_hash = c.content_hash AND a.view_name = m.view_name)
                   OR (x.side = '新' AND NOT EXISTS (SELECT 1 FROM ai_read_item i WHERE i.skill = c.skill AND i.content_hash = c.content_hash AND i.item = m.id)) OR (x.side = '新' AND (NOT EXISTS (SELECT 1 FROM scan_run e WHERE e.skill = c.skill AND e.content_hash = c.content_hash AND e.tool = '事実の収集') OR EXISTS (SELECT 1 FROM skill_file k WHERE k.skill = c.skill AND k.component IS NOT NULL AND NOT EXISTS (SELECT 1 FROM sf_ai_read_file a WHERE a.skill = c.skill AND a.content_hash = c.content_hash AND a.view_name = m.view_name AND a.path = k.path)))) THEN '判定できない'
                 WHEN EXISTS (SELECT 1 FROM ai_finding_open o WHERE o.skill = c.skill AND o.item = m.id) OR EXISTS (SELECT 1 FROM ai_finding_undecided u WHERE u.skill = c.skill AND u.item = m.id) THEN '外れ' ELSE '合う' END END AS state,
  CASE WHEN m.how = '動かす' THEN coalesce((SELECT group_concat(x.hit, ' / ') FROM (SELECT substr(h.hit, 1, 200) AS hit FROM check_hit h WHERE h.skill = c.skill AND h.content_hash = c.content_hash AND h.item = m.id ORDER BY h.hit LIMIT 3) x), CASE WHEN r.tool IS NULL THEN 'この中身で、検査のプログラムを動かした記録がない' ELSE '見つけた所が 0 件' END)
       ELSE coalesce((SELECT group_concat(x.q, ' / ') FROM (SELECT '「' || substr(o.quote, 1, 30) || '」' || substr(o.note, 1, 120) AS q FROM ai_finding_open o WHERE o.skill = c.skill AND o.item = m.id ORDER BY o.quote LIMIT 3) x),
              CASE WHEN NOT EXISTS (SELECT 1 FROM ai_read a WHERE a.skill = c.skill AND a.content_hash = c.content_hash AND a.view_name = m.view_name) THEN '観点「' || m.view_name || '」で、この中身を、AI が読んだ記録がない'
                   WHEN (x.side = '新' AND (NOT EXISTS (SELECT 1 FROM scan_run e WHERE e.skill = c.skill AND e.content_hash = c.content_hash AND e.tool = '事実の収集') OR EXISTS (SELECT 1 FROM skill_file k WHERE k.skill = c.skill AND k.component IS NOT NULL AND NOT EXISTS (SELECT 1 FROM sf_ai_read_file a WHERE a.skill = c.skill AND a.content_hash = c.content_hash AND a.view_name = m.view_name AND a.path = k.path)))) THEN '事実の収集の記録か、AI がファイルを読んだ記録がない' WHEN x.side = '新' AND NOT EXISTS (SELECT 1 FROM ai_read_item i WHERE i.skill = c.skill AND i.content_hash = c.content_hash AND i.item = m.id) THEN '条件の番号 ' || m.id || ' を、AI が見た記録がない'
                   WHEN EXISTS (SELECT 1 FROM ai_finding_undecided u WHERE u.skill = c.skill AND u.item = m.id) THEN '直した指摘が、形で書けるかを、決めていない' ELSE '読んだ記録があり、残っている指摘が 0 件' END) END AS evidence
FROM skill_current c JOIN skill_side x ON x.skill = c.skill JOIN must_check m ON m.place IN ('安全性', '品質') AND (x.side = '新' OR m.id <= 50)
LEFT JOIN scan_tool t ON t.item = m.id AND t.side = '検査'
LEFT JOIN scan_run r ON r.skill = c.skill AND r.content_hash = c.content_hash AND r.tool = t.name;
-- 検査の種類ごとの、DB が計算した結果。条件が 1 つでも「判定できない」なら「判定できない」。「判定できない」がなく、「外れ」が 1 つでもあれば「不合格」。全部が「合う」なら「合格」。
CREATE VIEW check_calc AS
SELECT s.skill, s.content_hash, s.kind,
  CASE WHEN sum(s.state = '判定できない') > 0 THEN '判定できない' WHEN sum(s.state = '外れ') > 0 THEN '不合格' ELSE '合格' END AS result,
  sum(s.state = '合う') AS passed, sum(s.state = '外れ') AS failed, sum(s.state = '判定できない') AS undecided
FROM check_item_state s GROUP BY s.skill, s.content_hash, s.kind;
-- 新のスキルの、安全性と品質の検査の結果は、DB が計算した結果と同じ行だけを、登録できる。「判定できない」の間は、合格も不合格も、登録できない。
CREATE TRIGGER sf_check_passed_some BEFORE INSERT ON sf_check
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.result = '合格' AND NEW.passed = 0 AND NEW.failed = 0 AND NEW.undecided = 0
BEGIN SELECT RAISE(ABORT, '合格の条件が 0 件の検査は、合格として登録できない'); END;
-- 新のスキルの検査の結果は、今ある版の中身の値と、版の番号を持つ(どの中身を見たかが分からない検査は、登録できない。中身の値を持たない前からの履歴は、取り込みと読み直しの間に入る)
CREATE TRIGGER sf_check_version_need BEFORE INSERT ON sf_check
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.version IS NULL AND (SELECT x.side FROM skill_side x WHERE x.skill = NEW.skill) = '新'
BEGIN SELECT RAISE(ABORT, '検査の結果は、検査した版の番号と、中身の値を持つ'); END;
-- 合格のテストは、範囲の条件が 1 件以上あり、その全部が合格している(合否と件数が食い違うテストを、登録しない)
CREATE TRIGGER sf_check_test_pass BEFORE INSERT ON sf_check_test
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (NEW.conditions_scope = 0 OR NEW.conditions_passed <> NEW.conditions_scope)
  AND (SELECT k.result FROM sf_check k WHERE k.skill = NEW.skill AND k.ran_at = NEW.ran_at AND k.kind = NEW.kind) = '合格'
BEGIN SELECT RAISE(ABORT, '合格のテストは、範囲の条件が 1 件以上あり、その全部が合格している'); END;
CREATE TRIGGER sf_check_calc BEFORE INSERT ON sf_check
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.kind IN ('安全性', '品質') AND (SELECT x.side FROM skill_side x WHERE x.skill = NEW.skill) = '新'
  AND (NEW.content_hash IS NOT (SELECT c.content_hash FROM skill_current c WHERE c.skill = NEW.skill)
    OR NEW.result IS NOT (SELECT k.result FROM check_calc k WHERE k.skill = NEW.skill AND k.kind = NEW.kind)
    OR NEW.passed IS NOT (SELECT k.passed FROM check_calc k WHERE k.skill = NEW.skill AND k.kind = NEW.kind)
    OR NEW.failed IS NOT (SELECT k.failed FROM check_calc k WHERE k.skill = NEW.skill AND k.kind = NEW.kind))
BEGIN SELECT RAISE(ABORT, '検査の結果が、DB が事実から計算した結果と違うので、登録できない(事実が足りない間は、合格も不合格も登録できない)'); END;
-- 検査の、条件ごとの結果の行は、DB が、事実から計算した状態を、検査の行と一緒に入れる(プログラムからは、受け取らない)。
CREATE TRIGGER sf_check_calc_items AFTER INSERT ON sf_check
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.kind IN ('安全性', '品質') AND (SELECT x.side FROM skill_side x WHERE x.skill = NEW.skill) = '新'
BEGIN
  INSERT INTO sf_check_item(skill, ran_at, kind, item, ok, evidence)
  SELECT NEW.skill, NEW.ran_at, NEW.kind, s.item, s.state = '合う', s.evidence FROM check_item_state s WHERE s.skill = NEW.skill AND s.kind = NEW.kind;
END;
-- 新のスキルの、条件ごとの結果の行は、DB が計算した状態と同じ行だけを、登録できる。
CREATE TRIGGER sf_check_item_calc BEFORE INSERT ON sf_check_item
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (SELECT x.side FROM skill_side x WHERE x.skill = NEW.skill) = '新'
  AND NEW.ok IS NOT (SELECT s.state = '合う' FROM check_item_state s WHERE s.skill = NEW.skill AND s.kind = NEW.kind AND s.item = NEW.item)
BEGIN SELECT RAISE(ABORT, '条件ごとの結果が、DB が事実から計算した状態と違うので、登録できない'); END;

-- 今の版 × 3 つのマーク(安全性、品質、動作確認)の状態。1 本のスキルに 3 行。
-- 今の版の中身の値と同じ検査のうち、種類ごとの最新の 1 行を見る。行がなければ「未実行」。中身が 1 字でも変わると、新しい版になり、3 つとも「未実行」に戻る。
-- 中身を前の版と同じに戻したときは、中身の値が同じなので、前の版の検査の結果を使う(検査したバイトの並びが同じである。今のスクリプトの marksOf と同じ決まり)。
-- confirmed が 1 の行だけが、認定.json と guide.html で「確認済み」になる。動作確認は、テストの範囲が全部で、最終出力まで進んだ実行が 1 本以上あるときだけ 1。
CREATE VIEW sf_check_state AS
SELECT c.skill, c.version, c.content_hash, m.seq, m.mark, m.kind, k.ran_at, k.version AS checked_version,
       CASE WHEN k.ran_at IS NULL THEN '未実行' ELSE k.result END AS state,
       CASE WHEN k.result = '合格' AND (m.kind <> 'テスト' OR (t.whole_scope = 1 AND t.completed_runs >= 1))
             AND NOT EXISTS (SELECT 1 FROM sf_check_short s WHERE s.skill = k.skill AND s.ran_at = k.ran_at AND s.kind = k.kind)
             -- 新のスキルの、安全性と品質は、検査の行があるだけでは、確認済みにしない。DB が、今の事実から計算した結果が「合格」のときだけ、確認済みにする(取り込み中の記録がある間に、手で入れた検査の行を、マークにしない)
             AND (m.kind = 'テスト' OR (SELECT x.side FROM skill_side x WHERE x.skill = c.skill) IS NOT '新' OR (SELECT g.result FROM check_calc g WHERE g.skill = c.skill AND g.kind = m.kind) IS '合格') THEN 1 ELSE 0 END AS confirmed,
       k.passed, k.skipped, t.completed_runs
FROM skill_current c
CROSS JOIN (SELECT 1 AS seq, '安全性' AS mark, '安全性' AS kind UNION ALL SELECT 2, '品質', '品質' UNION ALL SELECT 3, '動作確認', 'テスト') m
LEFT JOIN sf_check k ON k.skill = c.skill AND k.kind = m.kind AND k.content_hash = c.content_hash
  AND k.ran_at = (SELECT max(x.ran_at) FROM sf_check x WHERE x.skill = c.skill AND x.kind = m.kind AND x.content_hash = c.content_hash)
LEFT JOIN sf_check_test t ON t.skill = k.skill AND t.ran_at = k.ran_at AND k.kind = 'テスト';

-- 共有の側のテストを動かした記録。1 行が 1 回。
CREATE TABLE shared_test_run (
  run INTEGER NOT NULL PRIMARY KEY CHECK (run > 0),
  exit_code INTEGER CHECK (exit_code IS NULL OR exit_code BETWEEN 0 AND 255),   -- 終了コードを返さずに終わったとき(止められたとき)は NULL
  tests INTEGER NOT NULL CHECK (tests >= 0), passed INTEGER NOT NULL CHECK (passed >= 0), failed INTEGER NOT NULL CHECK (failed >= 0),
  skipped INTEGER NOT NULL CHECK (skipped >= 0), cancelled INTEGER NOT NULL CHECK (cancelled >= 0), todo INTEGER NOT NULL CHECK (todo >= 0),
  CHECK (tests = passed + failed + skipped + cancelled + todo)        -- テストの数は、結果ごとの数の合計と同じ
) STRICT;
-- その回に動かしたときの、共有のファイルとテストの中身の値。1 行が 1 つのファイル。path は、スキルの中か、共通のフォルダの中のパス(共有のファイルは scripts/shared/ で、テストは scripts/shared/tests/ で始める)。
CREATE TABLE shared_test_file (
  run INTEGER NOT NULL REFERENCES shared_test_run(run) ON DELETE CASCADE,
  path TEXT NOT NULL CHECK (length(trim(path)) > 0 AND path NOT GLOB '/*' AND path NOT GLOB '*..*'),
  hash TEXT NOT NULL CHECK (length(hash) = 64 AND hash NOT GLOB '*[^0-9a-f]*'),
  PRIMARY KEY (run, path, hash)                                        -- 同じパスの、中身の違う写しを、1 回のテストが読むことがある
) STRICT, WITHOUT ROWID;
-- 共有のテストが不合格の、共有のファイル。中身が同じ記録のうち、一番新しい回で判定する。中身が同じ記録がないファイルは、そのファイルの一番新しい回で判定する(記録がないことと、古いことは、ここに出さず、ビュー evidence_gap に出す)。
CREATE VIEW shared_program_bad AS
SELECT f.skill, f.path, CASE
    WHEN r.exit_code IS NOT 0 OR r.failed > 0 OR r.tests = 0 THEN '共有のテストが不合格'
    ELSE '飛ばした共有のテストがある' END AS why
FROM (SELECT skill, path, hash FROM sf_file_of WHERE common = 0 AND hash IS NOT NULL UNION ALL SELECT skill, path, hash FROM sf_skill_common) f  -- スキルの中に置いた共有のプログラムと、スキルが使う共通のファイルの共有のプログラム
JOIN shared_test_run r ON r.run = coalesce((SELECT max(x.run) FROM shared_test_file x WHERE x.path = f.path AND x.hash = f.hash), (SELECT max(x.run) FROM shared_test_file x WHERE x.path = f.path))
WHERE f.path GLOB 'scripts/shared/*'
  AND (r.exit_code IS NOT 0 OR r.failed > 0 OR r.tests = 0 OR r.skipped > 0 OR r.cancelled > 0 OR r.todo > 0 OR r.passed <> r.tests);

-- 必ず要る種類のファイルを、持っていないスキル。1 行でもあれば、直すコマンドが止まり、確かめるコマンドが知らせる(書き出しと配布を止める)。
CREATE VIEW skill_file_missing AS
WITH common AS MATERIALIZED (SELECT DISTINCT skill, path FROM sf_skill_common)
SELECT s.name AS skill, n.kind, n.cond FROM skill s JOIN file_need n ON n.form = s.form
 WHERE s.status = '現役'
   AND CASE n.cond WHEN 'いつも' THEN 1
         WHEN '流れ.md に書く step がある' THEN EXISTS (SELECT 1 FROM step x WHERE x.skill = s.name AND x.place = '流れ.md')
         WHEN 'スキルごとのツールがある' THEN EXISTS (SELECT 1 FROM skill_tool t WHERE t.skill = s.name AND t.class = 'スキルごとのツール')
         WHEN '見本を作るコマンドがある' THEN EXISTS (SELECT 1 FROM skill_guide g WHERE g.skill = s.name)
         WHEN '段がある' THEN EXISTS (SELECT 1 FROM stage g WHERE g.skill = s.name) END
   AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = s.name AND f.kind = n.kind
     AND NOT (n.kind = '最終出力の検査' AND NOT EXISTS (SELECT 1 FROM sf_old_skill o WHERE o.skill = s.name)))
   -- 最終出力の確かめは、共有のプログラムと決まりの 2 つ。前の形の check-final-outputs.mjs は、旧から取り込んだスキル(表 sf_old_skill)だけが数える
   AND NOT (n.kind = '最終出力の検査'
     AND (EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = s.name AND f.path = 'scripts/shared/確かめる.mjs') OR EXISTS (SELECT 1 FROM common u WHERE u.skill = s.name AND u.path = 'scripts/shared/確かめる.mjs'))
     AND (EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = s.name AND f.path = 'scripts/shared/まとめ.sql/最終出力.sql') OR EXISTS (SELECT 1 FROM common u WHERE u.skill = s.name AND u.path = 'scripts/shared/まとめ.sql/最終出力.sql')))
   -- 前提ツールの確かめは、前の形の scripts/check-tools.mjs か、共有の 確かめる.mjs を「前提ツール」で動かす step。
   -- 後ろの形は、そのスキルが、共有の 確かめる.mjs を、スキルの中に持つか、共通のファイルとして使っていて、SKILL.md になる step の文が、そのパスのプログラムを「前提ツール」で動かすと書いていることを求める
   AND NOT (n.kind = '前提ツールの検査'
     AND (EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = s.name AND f.path = 'scripts/shared/確かめる.mjs') OR EXISTS (SELECT 1 FROM common u WHERE u.skill = s.name AND u.path = 'scripts/shared/確かめる.mjs'))
     AND EXISTS (SELECT 1 FROM step_line_all l WHERE l.skill = s.name AND l.kind = '文' AND l.text GLOB '*scripts/shared/確かめる.mjs" 前提ツール *'))
   -- 見本を作るスクリプトは、前の形の scripts/make-sample.mjs か、見本を作るコマンド(表 skill_guide)が指すスクリプト。
   -- 後ろの形は、コマンドの中の参照記号が指すスクリプトが、スキルの中にあるか、コマンドの中の字「共通/<パス>」が、共通のファイルであることを求める
   AND NOT (n.kind = '見本を作るスクリプト'
     AND (EXISTS (SELECT 1 FROM skill_guide g JOIN ref r ON r.skill = g.skill AND instr(g.sample_command, '⟦' || r.ref_no || '⟧') > 0 JOIN skill_file f ON f.skill = r.skill AND f.path = r.target_path WHERE g.skill = s.name AND f.path GLOB 'scripts/*' AND f.path NOT GLOB 'scripts/tests/*')
       OR EXISTS (SELECT 1 FROM skill_guide g JOIN sf_common_file c ON (instr(g.sample_command || ' ', '共通/' || c.path || ' ') > 0 OR instr(g.sample_command, '共通/' || c.path || '"') > 0 OR instr(g.sample_command, '共通/' || c.path || '''') > 0) WHERE g.skill = s.name AND c.path GLOB 'scripts/*')))
   -- 自分のプログラムを 1 本も持たないスキルは、共有の側のテストの記録(全部が合格)だけでよい
   AND NOT (n.kind = 'テスト' AND (EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = s.name AND f.path GLOB 'scripts/shared/*') OR EXISTS (SELECT 1 FROM common u WHERE u.skill = s.name AND u.path GLOB 'scripts/shared/*'))
     AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = s.name AND f.path GLOB 'scripts/*' AND f.path NOT GLOB 'scripts/shared/*' AND f.path NOT GLOB 'scripts/tests/*' AND (f.path GLOB '*.mjs' OR f.path GLOB '*.js' OR f.path GLOB '*.cjs'))
     AND NOT EXISTS (SELECT 1 FROM shared_program_bad b WHERE b.skill = s.name))
   AND NOT EXISTS (SELECT 1 FROM skill_file_waiver w WHERE w.skill = s.name AND w.kind = n.kind);

-- 必ず要る種類のファイルが 1 つでも欠けたスキルは、検査に進めない(公開は、確かめるコマンドの決まり「必ず要るファイルがない」が止める)
CREATE TRIGGER sf_check_file_need BEFORE INSERT ON sf_check
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM skill_file_missing m WHERE m.skill = NEW.skill)
BEGIN SELECT RAISE(ABORT, '必ず要るファイルが欠けているスキルは、検査の結果を登録できない(ビュー skill_file_missing)'); END;

-- スキルごとの、確認済みのマークと、その検査の日時を 1 つの文にしたもの。guide.html を作ったときの値と比べる。
CREATE VIEW guide_marks AS
SELECT c.skill, coalesce((SELECT group_concat(x.mark || ' ' || x.ran_at, '、') FROM (SELECT mark, ran_at FROM sf_check_state WHERE skill = c.skill AND confirmed = 1 ORDER BY seq) x), '') AS marks
FROM skill_current c;
-- 古い guide.html。作ったときの記録がないか、作ったあとに、中身、マーク、ひな形のどれかが変わったスキル。
CREATE VIEW guide_stale AS
SELECT f.skill, CASE WHEN b.skill IS NULL THEN '作った記録がない' WHEN b.content_hash IS NOT c.content_hash THEN '作ったあとに、中身が変わった'
                     WHEN b.marks IS NOT m.marks THEN '作ったあとに、検査の結果が変わった' ELSE '作ったあとに、ひな形が変わった' END AS reason
FROM skill_file f JOIN skill k ON k.name = f.skill LEFT JOIN skill_current c ON c.skill = f.skill LEFT JOIN guide_marks m ON m.skill = f.skill LEFT JOIN guide_build b ON b.skill = f.skill
 WHERE f.kind = 'guide.html' AND f.source = 'ほかのスクリプトが作る' AND k.status = '現役'
   AND (b.skill IS NULL OR b.content_hash IS NOT c.content_hash OR b.marks IS NOT m.marks OR b.template_version IS NOT (SELECT t.version FROM guide_template t WHERE t.id = 1));
-- 検査した中身と、今のひな形から作った guide.html が、DB にないスキルは、検査の結果を登録できない(guide.html を持つスキルの、今の版の中身の検査だけを見る。今の版と違う中身の検査は、別のトリガーが止める)。
-- マークは、検査の結果で変わるので、ここでは比べない。マークが古い guide.html は、ビュー guide_stale が、公開を止める。
CREATE TRIGGER sf_check_guide BEFORE INSERT ON sf_check
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.content_hash IS (SELECT c.content_hash FROM skill_current c WHERE c.skill = NEW.skill)
  AND EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = NEW.skill AND f.path = 'guide.html' AND f.source = 'ほかのスクリプトが作る')
  AND NOT EXISTS (SELECT 1 FROM guide_build b WHERE b.skill = NEW.skill AND b.content_hash = NEW.content_hash AND b.template_version = (SELECT t.version FROM guide_template t WHERE t.id = 1))
BEGIN SELECT RAISE(ABORT, 'この中身と、今のひな形から作った guide.html が、DB にないので、検査の結果を登録できない'); END;

-- zip ごとの案内に入れるデータ。1 行が 1 つの zip。目的、使う順、スキルごとの説明、3 つのマークを、1 つの JSON にする。案内の HTML は、このデータとひな形だけから作る(台帳 F1)。
CREATE VIEW bundle_guide_data AS
SELECT b.name AS bundle, json_object('zip', b.name, '目的', b.goal, 'スキル', (
  SELECT json_group_array(json_object('名前', (SELECT x.name FROM sf_skill_name x WHERE x.skill = a.skill), '題名', k.title, '目的', k.purpose, '入れた理由', a.why, '順', s.seq,
      'マーク', json((SELECT json_group_object(m.mark, CASE WHEN m.confirmed = 1 THEN '確認済み' WHEN m.state = '未実行' THEN '未実行' ELSE '未確認' END ORDER BY m.seq) FROM sf_check_state m WHERE m.skill = a.skill))) ORDER BY s.seq IS NULL, s.seq, a.skill)
    FROM bundle_skill_all a JOIN skill k ON k.name = a.skill LEFT JOIN bundle_flow s ON s.bundle = a.bundle AND s.skill = a.skill WHERE a.bundle = b.name)) AS data
FROM bundle b;
-- 古い zip の案内。作った記録がないか、作ったあとに、データ(目的、順、スキルの説明、マーク)が変わった zip。ひな形が変わったことは、確かめるコマンドが、template_version を今のひな形と比べて見つける。
CREATE VIEW bundle_guide_stale AS
SELECT d.bundle, CASE WHEN g.bundle IS NULL THEN '作った記録がない' ELSE '作ったあとに、データが変わった' END AS reason
FROM bundle_guide_data d LEFT JOIN bundle_guide_build g ON g.bundle = d.bundle WHERE g.data IS NOT d.data;

-- 雛形が「どのスキルも中身を持つ」とした章の中身を、まだ持たないスキル。雛形に必須の章を追加したあとに、中身を書くスキルの一覧になる。
-- 違反にはしない(雛形を変えた時点では、どのスキルも中身を持たないため)。書き出しは、見出しだけの章を出す。
CREATE VIEW skill_section_gap AS
SELECT k.name AS skill, t.section_key, t.heading, t.content FROM skill k JOIN template_section t ON t.form = k.form
 WHERE k.status = '現役' AND t.doc = 'SKILL.md' AND t.required = 1 AND t.content IN ('文', '箇条書き')
   AND NOT EXISTS (SELECT 1 FROM skill_text_v x WHERE x.skill = k.name AND x.section = t.section_key)
   AND NOT EXISTS (SELECT 1 FROM skill_bullet_v b WHERE b.skill = k.name AND b.section = t.section_key);

-- スキルごとの、前提のツールの必要な版の範囲。スクリプトが持つ範囲(表 component_tool)を、スキルのファイルから集める。全部の範囲を満たす版が要る。
CREATE VIEW skill_tool_range AS
SELECT f.skill, c.tool, group_concat(DISTINCT c.version_range) AS ranges, count(DISTINCT f.path) AS scripts
FROM skill_file f JOIN component_tool c ON c.component = f.component WHERE c.version_range IS NOT NULL GROUP BY f.skill, c.tool;

-- 公開しない場所。1 行が 1 つの場所の形(GLOB)。配る文とファイルが、この場所を指すと、公開を止める(台帳 E4)。src は、公開しないと決まっている根拠の文書。
CREATE TABLE private_place (
  pattern TEXT NOT NULL PRIMARY KEY CHECK (length(pattern) >= 6 AND pattern GLOB '[*]*[*]'),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0), src TEXT NOT NULL CHECK (length(trim(src)) > 0)
) STRICT, WITHOUT ROWID;
INSERT INTO private_place(pattern, name, src) VALUES
  ('*catalog/非公開/*', '管理 DB の置き場', '設計.md(agent-home の管理 DB は、catalog/非公開/catalog.sql が元)と、台帳 E5(管理 DB は、公開しない)'),
  ('*agent-home/*', '手元の正本のリポジトリ', '台帳の 公開-19(手元だけのパス(agent-home の下)がある)');
-- 公開する文に書かない語。1 行が 1 つの語。根拠は、規約の原文(表 rule_text の行)。見るのは、SKILL.md になる文と、リファレンスの md(規約 5-3 の範囲)
CREATE TABLE release_word (
  word TEXT NOT NULL PRIMARY KEY CHECK (length(trim(word)) > 0), doc TEXT NOT NULL, "no" TEXT NOT NULL, body TEXT NOT NULL,
  FOREIGN KEY (doc, "no", body) REFERENCES rule_text(doc, "no", body)
) STRICT, WITHOUT ROWID;
CREATE INDEX release_word_fk_text ON release_word(doc, "no", body);
-- 出してはいけない内容。1 行が、1 つのスキルの 1 つの所。4 種類(禁止の語、手元だけのパス、切れたリンク、公開しない場所へのリンク)を、今の版の中身から出す。版の登録は断らず、公開だけを止める(台帳 E4)。
-- 見るのは、配るファイル(ビュー sf_dist_file)と、スキルが使う共通のファイルだけ。切れたリンクは、ファイルがない物だけ(「スキルの外を指すパス」の指摘は、コマンドの引数の正しい ../../共通/ にも当たるので、入れない)
CREATE VIEW release_forbidden AS
SELECT h.skill, '切れたリンク' AS kind, h.hit AS target FROM scan_hit h JOIN skill_current c ON c.skill = h.skill AND c.content_hash = h.content_hash
 WHERE h.tool = 'import の先' OR (h.tool = '文に書いたパスの先' AND h.hit GLOB '*が、このスキルにない')
UNION ALL SELECT b.skill, '切れたリンク', b.hit FROM link_broken b JOIN skill_current c ON c.skill = b.skill AND c.content_hash = b.content_hash
UNION ALL SELECT t.skill, '禁止の語', w.word || ': ' || t.place || ' の「' || substr(t.text, max(instr(t.text, w.word) - 20, 1), 60) || '」' FROM (
  SELECT skill, 'SKILL.md' AS place, text FROM prose UNION ALL SELECT name, 'description', description FROM skill WHERE description IS NOT NULL
  UNION ALL SELECT f.skill, f.path, CAST(x.body AS TEXT) FROM sf_dist_file f JOIN component p ON p.name = f.component JOIN content_body x ON x.hash = p.hash WHERE f.path GLOB 'references/*.md'
  UNION ALL SELECT u.skill, u.path, CAST(x.body AS TEXT) FROM sf_skill_common u JOIN content_body x ON x.hash = u.hash WHERE u.path GLOB 'references/*.md') t JOIN release_word w ON instr(t.text, w.word) > 0
UNION ALL SELECT f.skill, '手元だけのパス', f.path || ':' || f.line || ' ' || f.val FROM sf_fact f JOIN skill_current c ON c.skill = f.skill AND c.content_hash = f.content_hash
 WHERE f.kind = '秘密の型' AND f.val GLOB '個人の情報(*パス)' AND (EXISTS (SELECT 1 FROM sf_dist_file d WHERE d.skill = f.skill AND d.path = f.path) OR EXISTS (SELECT 1 FROM sf_skill_common u WHERE u.skill = f.skill AND u.path = f.path))
UNION ALL SELECT t.skill, '公開しない場所へのリンク', p.name || '(' || p.pattern || '): ' || t.place FROM (
  SELECT skill, 'SKILL.md' AS place, text FROM prose UNION ALL SELECT f.skill, f.path, CAST(x.body AS TEXT) FROM sf_dist_file f JOIN component p ON p.name = f.component JOIN content_body x ON x.hash = p.hash
  UNION ALL SELECT u.skill, u.path, CAST(x.body AS TEXT) FROM sf_skill_common u JOIN content_body x ON x.hash = u.hash) t JOIN private_place p ON t.text GLOB p.pattern;

-- 公開と配布を止めるスキル。今の公開のコマンド(publish.mjs)と同じ決まり: 見本(samples/ の直下の .html と .txt)を持つスキルは、
-- 今の中身で品質の検査を受けていて、その検査に、見本が状態を見せているかの検査(check-sample-states)の指摘がない。
-- 3 つのマークが確認済みであることは、今の公開のコマンドも求めていないので、ここでも求めない。
CREATE VIEW skill_release_block AS
SELECT s.skill, '今の中身の品質の検査の記録がない' AS reason FROM sf_check_state s
 WHERE s.mark = '品質' AND s.state = '未実行'
   AND EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = s.skill AND f.path GLOB 'samples/*' AND f.path NOT GLOB 'samples/*/*' AND (f.path GLOB '*.html' OR f.path GLOB '*.txt'))
UNION ALL
SELECT s.skill, p.reason FROM sf_check_state s JOIN sf_check_problem p ON p.skill = s.skill AND p.ran_at = s.ran_at AND p.kind = '品質'
 WHERE s.mark = '品質' AND p.reason LIKE '%check-sample-states%'
UNION ALL
-- 新のスキルに、規約に合わない所が残っている間は、公開できない(切り替えの条件を通らずに、新になったスキルを、公開の前に止める)
SELECT v.skill, '新のスキルに、規約に合わない所がある: ' || v.rule || '(' || count(*) || ' 件)' FROM violation_refuse v JOIN skill_side x ON x.skill = v.skill AND x.side = '新' GROUP BY v.skill, v.rule
UNION ALL
SELECT f.skill, '構成.md の表に、見本の行がない: ' || substr(f.path, 9) FROM skill_file f JOIN skill k ON k.name = f.skill
 WHERE k.status = '現役' AND f.path GLOB 'samples/*' AND f.path NOT GLOB 'samples/*/*' AND (f.path GLOB '*.html' OR f.path GLOB '*.txt')
   AND NOT EXISTS (SELECT 1 FROM skill_sample x WHERE x.skill = f.skill AND x.path = f.path)
UNION ALL
-- 一覧に出す出力は、見本か、見本を置かない理由のどちらかを持つ(両方は、表 list_output_no_sample のトリガーが断る)
SELECT o.skill, '見本も、見本を置かない理由もない出力: ' || coalesce(o.name, o.skill_output_name) FROM list_output o
 WHERE o.skill IS NOT NULL AND o.sample IS NULL AND o.sample_seq IS NULL AND NOT EXISTS (SELECT 1 FROM list_output_no_sample n WHERE n.owner = o.owner AND n.out_seq = o.seq)
UNION ALL
-- 読み直し中の記録(表 legacy_load)か、作り直し中の記録(表 sf_fk_check_later)の行が残っている間は、どのスキルも公開できない(この 2 つの記録は、トリガーの一部を外す)
SELECT k.name, '読み直しか作り直し中の記録の行が、残っている(表 legacy_load か sf_fk_check_later)' FROM skill k
 WHERE k.status = '現役' AND (EXISTS (SELECT 1 FROM legacy_load) OR EXISTS (SELECT 1 FROM sf_fk_check_later))
UNION ALL
-- 公開するスキルが必ず使うスキル(その先で使う物も)は、公開するスキルだけ(台帳 E2)。一覧に行のないスキルも、公開しないスキルとして止める。版の登録は、止めない
SELECT a.skill, '公開しないスキルを、必ず使う: ' || a.needed FROM skill_need_all a JOIN catalog_skill c ON c.skill = a.skill AND c.publish = 1
 WHERE NOT EXISTS (SELECT 1 FROM catalog_skill n WHERE n.skill = a.needed AND n.publish = 1)
UNION ALL
-- 公開しないスキルの名前は、公開するスキルの文、ファイルと使う共通のファイルの中身、パス、zip に出さない(台帳 E5)。名前の前後が、名前に使う字(a-z、0-9、-)のときは、別の名前とみなす
SELECT t.skill, '公開しないスキルの名前がある: ' || h.skill || '(' || count(*) || ' か所)'
  FROM (SELECT skill, text FROM sf_ai_text UNION ALL SELECT skill, path FROM sf_dist_file
        UNION ALL SELECT u.skill, CAST(x.body AS TEXT) FROM sf_skill_common u JOIN content_body x ON x.hash = u.hash) t JOIN catalog_skill c ON c.skill = t.skill AND c.publish = 1 JOIN catalog_skill h ON h.publish = 0
 WHERE instr(t.text, h.skill) > 0 AND ' ' || t.text || ' ' GLOB '*[^a-z0-9-]' || h.skill || '[^a-z0-9-]*' GROUP BY t.skill, h.skill
UNION ALL
SELECT b.skill, '公開しないスキルが、zip に入っている: ' || b.bundle FROM bundle_skill_all b JOIN catalog_skill h ON h.skill = b.skill AND h.publish = 0
UNION ALL
-- 出してはいけない内容(台帳 E4)。1 行が、1 つのスキルの 1 つの種類。所の全部は、ビュー release_forbidden が出す
SELECT f.skill, '出してはいけない内容がある: ' || f.kind || '(' || count(*) || ' か所。1 つ目: ' || substr(replace(min(f.target), char(9), ' / '), 1, 160) || ')' FROM release_forbidden f GROUP BY f.skill, f.kind
UNION ALL
-- zip の案内が、ないか、古い(台帳 F1)
SELECT a.skill, 'zip の案内が古い: ' || g.bundle || '(' || g.reason || ')' FROM bundle_guide_stale g JOIN bundle_skill_all a ON a.bundle = g.bundle
UNION ALL
-- 一覧に行のないスキルは、公開するかが決まっていないので、公開できない(上の 3 つの条件は、一覧の行を読む)
SELECT k.name, '一覧(表 catalog_skill)に行がないので、公開するかが決まっていない' FROM skill k WHERE k.status = '現役' AND NOT EXISTS (SELECT 1 FROM catalog_skill c WHERE c.skill = k.name)
UNION ALL
-- 公開するスキルと規約集は、1 つ以上の目的に入る(要件 F5)。規約集の行は、skill の列に、規約集の名前を出す
SELECT n.name, '公開する' || n.kind || 'が、どの目的にも入っていない' FROM no_goal n;

-- ======================================================================
-- F. 違反を探すビュー(DB の制約では書けない決まり)。どのビューも、0 行が合格。
-- ======================================================================
-- 違反を探すビュー。1 行が、1 つの違反(決まりの名前、スキル、場所)。0 行が合格。
-- ===== スキルの規約のうち、行がないことと、値の組を止める表(違反は、ビュー sf_violation。新のスキルだけ) =====
-- 開始時の入力を、ユーザーに聞く理由。1 行が、1 つの聞く入力(依頼の文にない理由と、機械で決められない理由)。
CREATE TABLE sf_input_ask_why (skill TEXT NOT NULL, input TEXT NOT NULL,
  not_in_request TEXT NOT NULL CHECK (length(trim(not_in_request)) > 0), not_by_machine TEXT NOT NULL CHECK (length(trim(not_by_machine)) > 0),
  PRIMARY KEY (skill, input), FOREIGN KEY (skill, input) REFERENCES input_ask(skill, input) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 組の片方だけがある動作の、例外の理由。
CREATE TABLE sf_pair_exempt (checker TEXT NOT NULL REFERENCES skill_role(skill) ON UPDATE CASCADE ON DELETE CASCADE, fixer TEXT NOT NULL REFERENCES skill_role(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  why TEXT NOT NULL CHECK (why IN ('ほかの規約が、ユーザーに質問せずに終えると決めた組', '直す指摘を記録で仕分け、人が直しの全体を承認する組')),
  PRIMARY KEY (checker, fixer), CHECK (checker GLOB 'checking-*' AND fixer GLOB 'fixing-*')) STRICT, WITHOUT ROWID;
-- 受け渡す値が件数かどうか。
CREATE TABLE sf_value_count (skill TEXT NOT NULL, name TEXT NOT NULL, is_count INTEGER NOT NULL CHECK (is_count IN (0, 1)),
  PRIMARY KEY (skill, name), FOREIGN KEY (skill, name) REFERENCES step_value(skill, name) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 合格の条件の「見るもの」が、受け渡す値(表 phase_cond)でないもの。規約 4-3 の残りの 4 種類と、最終出力。
CREATE TABLE sf_phase_cond_other (skill TEXT NOT NULL, phase_key TEXT NOT NULL, seq INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('最終出力', 'チャットへの表示', '中止の表示', '読んだファイル', '実行したコマンドの終了コード', '中間成果物')), artifact TEXT,
  output TEXT, step_key TEXT, path TEXT,
  state TEXT NOT NULL CHECK (state IN ('ある', 'ない', '値を持つ', '件数が', '同じ', '終了コードが 0')),
  -- 見る範囲。「1 つ」は、step か出力を 1 つ指す。「すべて」は、中止の表示なら中止する step の全部、最終出力なら種類が「ファイル」と「フォルダ」の出力の全部を見る(1 つも指さない)
  scope TEXT NOT NULL DEFAULT '1 つ' CHECK (scope IN ('1 つ', 'すべて')),
  PRIMARY KEY (skill, phase_key, seq),
  FOREIGN KEY (skill, phase_key, seq) REFERENCES phase_condition(skill, phase_key, seq) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, output) REFERENCES skill_output(skill, name) ON UPDATE CASCADE,
  FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE,
  FOREIGN KEY (skill, artifact) REFERENCES skill_artifact(skill, name) ON UPDATE CASCADE,
  CHECK ((kind = '中間成果物') = (artifact IS NOT NULL)),
  CHECK (kind <> '最終出力' OR scope = 'すべて' OR output IS NOT NULL), CHECK (kind <> 'チャットへの表示' OR output IS NOT NULL OR step_key IS NOT NULL), CHECK (output IS NULL OR kind IN ('最終出力', 'チャットへの表示')),
  CHECK (kind NOT IN ('中止の表示', '実行したコマンドの終了コード') OR scope = 'すべて' OR step_key IS NOT NULL), CHECK (step_key IS NULL OR kind IN ('中止の表示', '実行したコマンドの終了コード', 'チャットへの表示')),
  CHECK ((kind = '読んだファイル') = (path IS NOT NULL)),
  CHECK (scope = '1 つ' OR (kind IN ('中止の表示', '最終出力') AND output IS NULL AND step_key IS NULL)),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (path IS NULL OR length(trim(path)) > 0)
) STRICT, WITHOUT ROWID;
-- 合格の条件が見る相手。1 行が、条件と、見る step か出力の組。範囲「1 つ」は、行が指す相手。「すべて」は、中止する step の全部か、ファイルとフォルダの最終出力の全部
CREATE VIEW sf_phase_cond_target AS
SELECT o.skill, o.phase_key, o.seq, o.kind, o.step_key, o.output FROM sf_phase_cond_other o WHERE o.scope = '1 つ' AND (o.step_key IS NOT NULL OR o.output IS NOT NULL)
UNION SELECT o.skill, o.phase_key, o.seq, o.kind, x.step_key, NULL FROM sf_phase_cond_other o JOIN (
    SELECT skill, step_key FROM step_stop UNION SELECT skill, step_key FROM stop_cause
    UNION SELECT skill, step_key FROM step_route_all WHERE target = '中止' UNION SELECT skill, step_key FROM step_choice_all WHERE target = '中止') x ON x.skill = o.skill
  WHERE o.scope = 'すべて' AND o.kind = '中止の表示'
UNION SELECT o.skill, o.phase_key, o.seq, o.kind, NULL, p.name FROM sf_phase_cond_other o JOIN skill_output p ON p.skill = o.skill AND p.kind IN ('ファイル', 'フォルダ') WHERE o.scope = 'すべて' AND o.kind = '最終出力';
-- step が行う動作の種類。
CREATE TABLE sf_step_action (skill TEXT NOT NULL, step_key TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('数える', '列挙する', '形式を検証する', '変換する', '比べる', '書く', '消す', '読む', 'コマンドを1つ実行する', '結果の意味づけ', '進む道の選択', '失敗の対処', 'ユーザーに聞く')),
  PRIMARY KEY (skill, step_key), FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- step を持たないスクリプトと、その理由。
CREATE TABLE sf_script_free (skill TEXT NOT NULL, path TEXT NOT NULL,
  why TEXT NOT NULL CHECK (why IN ('見本を作るコマンド', 'ほかのスクリプトが読む', 'ほかのスクリプトが実行する', '全体の決まりが使う')),
  PRIMARY KEY (skill, path), FOREIGN KEY (skill, path) REFERENCES skill_file(skill, path) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 文章の欄。is_rule は、人が読んで守る規則と例を持つか。origin は、元の文書の文そのものを持つ欄の、元の文書の名前。
CREATE TABLE sf_col_text (skill TEXT NOT NULL, thing TEXT NOT NULL, col TEXT NOT NULL,
  is_rule INTEGER NOT NULL CHECK (is_rule IN (0, 1)), source_col TEXT, origin TEXT CHECK (length(trim(origin)) > 0),
  PRIMARY KEY (skill, thing, col),
  FOREIGN KEY (skill, thing, col) REFERENCES data_col(skill, thing, col) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (skill, thing, source_col) REFERENCES data_col(skill, thing, col) ON UPDATE CASCADE,
  CHECK (is_rule = 0 OR source_col IS NOT NULL OR origin IS NOT NULL)) STRICT, WITHOUT ROWID;
CREATE UNIQUE INDEX sf_col_text_origin ON sf_col_text(skill, origin) WHERE origin IS NOT NULL;
-- 残るファイルを読む相手。
CREATE TABLE sf_kept_reader (skill TEXT NOT NULL, name TEXT NOT NULL, reader TEXT NOT NULL CHECK (reader IN ('人', 'データ', '外の決まり', '秘密')),
  PRIMARY KEY (skill, name), FOREIGN KEY (skill, name) REFERENCES kept_file(skill, name) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;

-- ===== AI の読んだ記録は、書き換えられない(前の版の記録を、今の版の記録に付け替えて「読んだ」ことにできない) =====
CREATE TRIGGER sf_ai_read_no_update BEFORE UPDATE ON ai_read
WHEN NEW.content_hash IS NOT OLD.content_hash OR NEW.view_name IS NOT OLD.view_name OR NEW.reader IS NOT OLD.reader OR NEW.read_at IS NOT OLD.read_at
  OR (NEW.skill IS NOT OLD.skill AND EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill))
BEGIN SELECT RAISE(ABORT, 'AI が読んだ記録は、書き換えられない'); END;

-- AI が引用できる文。DB の文(prose)に、新のスキルの、名前、問い、全部の部品のファイルの中身を足した物
CREATE VIEW sf_ai_text AS
SELECT skill, text FROM prose
UNION ALL SELECT t.skill, t.text FROM (
SELECT skill, 'phase の名前: ' || name AS text FROM phase
UNION ALL SELECT skill, 'step の名前: ' || name FROM step
UNION ALL SELECT skill, '受け渡す値: ' || name FROM step_value
UNION ALL SELECT skill, '開始時の入力: ' || name FROM skill_input
UNION ALL SELECT skill, '最終出力: ' || name FROM skill_output
UNION ALL SELECT skill, '中間成果物: ' || name FROM skill_artifact
UNION ALL SELECT skill, '判断の問い: ' || question || ' ' || base || ' ' || hit || ' ' || miss || ' ' || edge FROM judge_question
UNION ALL SELECT skill, 'やり直し: ' || end_state || ' ' || fix FROM step_retry
UNION ALL SELECT skill, '委任: ' || prompt || ' ' || return_form FROM step_delegate
UNION ALL SELECT skill, '中止: ' || cond || ' ' || reason || ' ' || next_action FROM step_stop
UNION ALL SELECT skill, '目的: ' || who || ' ' || can FROM purpose
UNION ALL SELECT skill, '役割と対象: ' || verb || ' ' || target FROM skill_role
UNION ALL SELECT skill, '発動する場面: ' || says FROM scene
UNION ALL SELECT skill, '扱わない依頼: ' || ask FROM not_scene
UNION ALL SELECT skill, 'データの欄: ' || thing || ' の ' || col || ' ' || type FROM data_col
UNION ALL SELECT skill, '前提ツール: ' || tool FROM skill_tool
UNION ALL SELECT f.skill, CAST(c.body AS TEXT) FROM skill_file f JOIN component p ON p.name = f.component JOIN content_body c ON c.hash = p.hash) t
JOIN skill_side x ON x.skill = t.skill AND x.side = '新'
-- 作った guide.html の中身(AI は、書き出した guide.html も読む。guide.html の中にしかない文の引用も、受け取る。旧のスキルでも、新のスキルでも、比べる)
UNION ALL SELECT g.skill, CAST(g.html AS TEXT) FROM guide_build g;

-- ===== 意味の条件: 条件ごとの番号(AI が見た番号の記録がないか、指摘が残る条件がある間は、品質の検査を合格にできない) =====
INSERT INTO must_check(id, rule, cond, place, how, command, view_name, scope_note) VALUES
  (51, '書き方 1-1', 'AI: 定義の表の語を、決めた意味で使っているか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (52, '雛形 1-1', 'AI: 雛形の定義の表の語を、決めた意味で使っているか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (53, '書き方 2-2', 'AI: 説明の文が、実際にすることを言っているか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (54, '書き方 3-1', 'AI: 場面と作業の段階が 1 つで、今あるスキルと重ならないか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (55, '書き方 3-2', 'AI: 対象の言い換えと、雛形の種類ごと・一式ごとの分け方が合うか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (56, '書き方 4-1', 'AI: 入力から一意に決まる値を、AI に作らせていないか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (57, '書き方 4-2', 'AI: 規則と例を持つ文の欄かどうかの登録が、欄の中身と合うか', '品質', 'AI の指摘', NULL, '要らない文', '欄の登録と形のファイルが合うかは 36 番、規則の文の欄が元の文を指す欄を持つかは違反のビューが見る。欄の文が「人が守る規則」かどうかは、文の意味なので、AI が見る'),
  (58, '書き方 4-3', '問いが、はい・いいえ・決まらないで答えられる形か', '規約違反を止めるDB制約', '制約', '違反を探すビュー(問いの形。「はい」「いいえ」で答えられない問い)', NULL, '2027-01-01 に、AI の確認から移した'),
  (59, '書き方 5-1', 'AI: 目的の文と手順の本文と使い方の例が合うか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (60, '書き方 5-4', 'AI: 文の中で、同じ物を別の名前で呼んでいないか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (61, '書き方 5-6', 'AI: 章の文が、このスキルの名前と最終出力に合わせた文か', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (62, '書き方 6-1', 'AI: 聞く項目が、依頼から読めず機械でも決まらない物だけか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (63, '書き方 6-8', 'AI: ファイルがない、入力の形が違う、決まらない、で止まるか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (64, '書き方 6-10', 'AI: 使う人に書かせる手順が、秘密のファイルだけか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (65, '書き方 6-11', 'AI: 使う人が見る物が HTML で、読み手の登録が合うか', '品質', 'AI の指摘', NULL, '要らない文', '使う人が読む登録のファイルが HTML かは、表 kept_file と file_form が見る。誰が読むファイルかは、登録した人の申告で、ファイルの形からは決まらないので、AI が見る'),
  (66, '書き方 8-2', 'AI: リファレンス 1 つの主題が 1 つか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (67, '書き方 10-1', 'AI: 前提ツールが、環境で変わる物だけか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (68, '書き方 12-1', 'AI: 名前の最初の語が、実際の作業に合うか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (69, '書き方 14-3', 'AI: 識別が、同じ入力なら何度作り直しても同じ値になる作り方か', '品質', 'AI の指摘', NULL, '要らない文', '別のファイルを識別で指すかは、違反のビューが見る。識別の作り方は、スクリプトの処理の中身なので、AI が見る'),
  (70, '書き方 14-4', 'つながりの一覧と、欄の指す先が合うか', '規約違反を止めるDB制約', '文と行', '試し/調べる.mjs(形のファイルの欄)と、違反を探すビュー(つながりの一覧の欄)', NULL, '2027-01-01 に、AI の確認から移した'),
  (71, '書き方 14-5', 'AI: 元の文書の文を、1 か所だけに持つか', '品質', 'AI の指摘', NULL, '要らない文', 'DB が持つのは欄の登録だけで、実行のたびに書かれる JSON の値は持たない。2 つの欄が同じ文を持つかは、値を見ないと決まらないので、AI が見る'),
  (72, '書き方 14-7', 'AI: 登録した件数の上限と聞き方が、手順の文に合うか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (73, '書き方 14-8', 'AI: 手順の文の直しの回数が、登録した上限と合うか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (74, '書き方 14-10', 'AI: 一覧、選ぶ画面、版の違う文の扱いが手順にあるか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (75, '雛形 2-2', 'リファレンスの章を使う step より前に、全文を読むか', '規約違反を止めるDB制約', '制約', '違反を探すビュー(全文を読む行の前で、リファレンスを使う)', NULL, '2027-01-01 に、AI の確認から移した'),
  (76, '雛形 2-3', '例外に当たらないスクリプトが、step を 1 つだけ受け持つか', '規約違反を止めるDB制約', '制約', '違反を探すビュー(スクリプトが受け持つ step と、例外の理由)', NULL, '2027-01-01 に、AI の確認から移した'),
  (77, '雛形 4-3', 'AI: 条件の文と、登録した見るものと状態が合うか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (78, '雛形 5-2', 'AI: 登録した動作と本文が合い、固定と AI の本文の中身が合うか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (79, '雛形 5-3', '本文の中の問いかけが、質問を置く step にあるか', '規約違反を止めるDB制約', '制約', '違反を探すビュー(質問を置かない step の、問いかけと、回答を待つ文)', NULL, '2027-01-01 に、AI の確認から移した'),
  (80, '雛形 6-2', 'AI: 終わる条件が、達成する状態で書いてあるか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (81, '雛形 6-3', 'AI: 中止が、失敗・決まらない・ユーザーの選択の 3 つだけか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (82, '雛形 7-3', 'AI: 山かっこの値の出どころが、たどれるか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (83, '雛形 7-4', 'ツールの呼び方が表の通りで、表にない物はないときの動作があるか', '規約違反を止めるDB制約', '制約', '違反を探すビュー(表 sf_tool_call の呼び方)', NULL, '2027-01-01 に、AI の確認から移した'),
  (84, '雛形 7-6', 'AI: ユーザーに見せる文面が、決まった置き場にあるか', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (85, '雛形 7-7', 'AI: 名前に、誰が何をいつが入り、起きる事の語か', '品質', 'AI の指摘', NULL, '要らない文', NULL),
  (86, '雛形 8-2', 'AI: 値が件数かどうかの登録が、値の中身と合うか', '品質', 'AI の指摘', NULL, '要らない文', '中止の step の番号を持つかは、違反のビューが見る。値の名前だけでは、件数か一覧かが決まらない物があるので、登録は AI が見る');

-- AI の条件 69 と 86 から、機械で決まる半分を分けた条件(57 の半分は、36 番が見る)
INSERT INTO must_check(id, rule, cond, place, how, command, view_name, scope_note) VALUES
  (112, '書き方 14-3', '別のファイルの項目を、識別で指すか', '規約違反を止めるDB制約', '制約', '違反を探すビュー(別のファイルの項目を、識別で指さない)', NULL, '2027-01-01 に、69 番から分けた'),
  (113, '雛形 8-2', '前の step が中止するので 0 件が起きない step が、中止の step の番号を持つか', '規約違反を止めるDB制約', '制約', '違反を探すビュー(0 件で中止する step の番号)', NULL, '2027-01-01 に、86 番から分けた');

-- 40 番の説明を、今に合わせる
UPDATE must_check SET scope_note = '件数による聞き方は、表 ask_form と違反のビュー sf_violation が見る' WHERE id = 40;

-- ===== AI の確認から、違反のビューへ移した条件(2027-01-01)が使うビューと表 =====
-- 「はい」「いいえ」「決まらない」で答えられない問い(書き方 4-3)。見るのは、問いの文の形だけ: 終わりが「か」でない、「何か」「どれか」のように値を答えさせる、「対象か対象外か」のように 2 つの名前から選ばせる(「はい」が何に当たるかを書いた問いは、通す)
CREATE VIEW sf_judge_form_bad AS
WITH ask(word) AS (VALUES ('何'), ('どれ'), ('どの'), ('どちら'), ('どっち'), ('どこ'), ('いつ'), ('誰'), ('だれ'), ('どう'), ('いくつ'), ('どんな'), ('なぜ')),
a AS (SELECT skill, step_key, seq, question, replace(replace(replace(replace(question, '」', '。'), '(', '。'), '？', '。'), '?', '。') || '。' AS x FROM judge_question),
w AS (SELECT a.*, ask.word, instr(a.x, ask.word) AS at, substr(a.x, instr(a.x, ask.word) + length(ask.word)) AS rest FROM a JOIN ask ON instr(a.x, ask.word) > 0),
b AS (SELECT *, substr(x, 1, instr(x, 'か。') - 1) AS body FROM a WHERE instr(x, 'か。') > 0),
c AS (SELECT *, replace(body, rtrim(body, replace(body, 'か', '')), '') AS tail FROM b)
SELECT skill, step_key, seq, '終わりが「か」でない' AS why FROM a WHERE instr(x, 'か。') = 0
-- 「何かが」「どれも」は、値を答えさせない。「〜かどうか」と「A、B のどれか」は、「はい」「いいえ」で答えられる
UNION SELECT skill, step_key, seq, '「' || word || '」を答えさせる' FROM w WHERE substr(rest, instr(rest, 'か') + 1, 1) = '。' AND instr(rest, 'か') > 0 AND instr(substr(rest, 1, instr(rest, 'か')), 'も') = 0 AND NOT (at > 1 AND substr(x, at - 1, 1) IN ('か', 'の'))
UNION SELECT skill, step_key, seq, '2 つの名前から選ばせる' FROM c WHERE tail <> '' AND tail <> body AND tail NOT GLOB '*[ぁ-ん、]*' AND instr(question, '「はい」') = 0 AND instr(question, 'はい →') = 0;
-- リファレンスの章を使う step と、全文を読む行(雛形 2-2)。at は、step の順の数。スクリプトに渡すパスと、スクリプトが読む行は、実行者が章を使う所に数えない
CREATE VIEW sf_reference_mark AS SELECT r.skill, r.owner_step_key AS step_key, '⟦' || r.ref_no || '⟧' AS mark, coalesce(CASE WHEN r.target_path GLOB 'references/*.md' THEN r.target_path END, r.target_common_path) AS path
 FROM ref r WHERE r.owner_step_key IS NOT NULL AND coalesce(CASE WHEN r.target_path GLOB 'references/*.md' THEN r.target_path END, r.target_common_path) GLOB 'references/*.md';
-- step の行に、step の番号の順を表す数を付けたもの(バッククォートは除く)
CREATE VIEW sf_step_line_at AS SELECT l.skill, l.step_key, l.seq, replace(l.text, '`', '') AS text, n.phase_no * 1000 + n.step_no AS at FROM step_line_all l JOIN step_number n ON n.skill = l.skill AND n.step_key = l.step_key;
-- リファレンスを、全文読む行。at は、その行を持つ step の順
CREATE VIEW sf_reference_full AS
SELECT l.skill, r.path, l.at FROM sf_reference_mark r JOIN sf_step_line_at l ON l.skill = r.skill AND l.step_key = r.step_key WHERE l.text GLOB '*全文*' AND instr(l.text, r.mark) > 0
UNION SELECT l.skill, c.path, l.at FROM sf_step_line_at l JOIN sf_common_file c ON c.path GLOB 'references/*.md' AND instr(l.text, '共通/' || c.path) > 0 WHERE l.text GLOB '*全文*';
-- リファレンスの章を使う行。スクリプトにパスを渡すだけの行と、スクリプトが読む行は、数えない
CREATE VIEW sf_reference_need AS
SELECT l.skill, l.step_key, r.path, l.at FROM sf_reference_mark r JOIN sf_step_line_at l ON l.skill = r.skill AND l.step_key = r.step_key WHERE instr(l.text, r.mark || ' の') > 0
UNION SELECT l.skill, l.step_key, c.path, l.at FROM sf_step_line_at l JOIN sf_common_file c ON c.path GLOB 'references/*.md' AND instr(l.text, '共通/' || c.path || ' の') > 0
UNION SELECT u.skill, u.step_key, f.path, n.phase_no * 1000 + n.step_no FROM reference_use u JOIN skill_reference f ON f.skill = u.skill AND f.seq = u.seq JOIN step s ON s.skill = u.skill AND s.step_key = u.step_key AND s.kind = 'AI' JOIN step_number n ON n.skill = u.skill AND n.step_key = u.step_key
 WHERE NOT EXISTS (SELECT 1 FROM sf_step_line_at l WHERE l.skill = u.skill AND l.step_key = u.step_key AND l.text GLOB 'スクリプトは、*'
   AND (instr(l.text, f.path || ' を読む') > 0 OR EXISTS (SELECT 1 FROM sf_reference_mark r WHERE r.skill = l.skill AND r.step_key = l.step_key AND r.path = f.path AND instr(l.text, r.mark || ' を読む') > 0)));
-- ツールの呼び方(雛形 7-4)。skill が NULL の行は、全スキル共通の決まりの「1. ツールの呼び方」の表の行(同じことは、確かめ/17-断る決まり.mjs が見る)。skill を持つ行は、表にないツールを 1 本のスキルだけが使う行で、ないときの動作を持つ。
-- 呼び方は主キーなので、2 本目のスキルは、同じ呼び方を登録できない(共通の表に行を足す)
CREATE TABLE sf_tool_call (call TEXT NOT NULL PRIMARY KEY CHECK (call GLOB '*ツール'), absent TEXT NOT NULL CHECK (length(trim(absent)) > 0), skill TEXT REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
CREATE INDEX sf_tool_call_fk_skill ON sf_tool_call(skill);
INSERT INTO sf_tool_call(call, absent) VALUES ('ファイルを読むツール', '中止する'), ('ファイルを書くツール', '中止する'), ('ファイルを名前で探すツール', 'コマンドを実行するツールで代わりに探す'), ('ファイルの中身を検索するツール', 'コマンドを実行するツールで代わりに探す'), ('コマンドを実行するツール', '中止する'),
  ('Web を調べるツール', '調べられなかったことを記録して続ける'), ('ブラウザのツール', '画面で確かめられなかったことを記録して続ける'), ('アプリのセッションを扱うツール', '中止する'), ('選択肢を提示するツール', 'チャットに番号付きの選択肢を出す'), ('サブエージェントを起動するツール', '委任の step の「委任できる条件」による');
-- 表の呼び方と、そのスキルの呼び方を、文から 1 つずつ除いた残り。「〜するツールで」「〜するツールを使」「〜するツール(」が残る行は、表にない呼び方で、ツールを使わせている
CREATE VIEW sf_tool_call_left AS
WITH RECURSIVE n(skill, step_key, seq, text, last) AS (
  SELECT skill, step_key, seq, text, '' FROM step_line_all WHERE kind IN ('文', 'コード') AND instr(text, 'ツール') > 0
  UNION ALL SELECT n.skill, n.step_key, n.seq, replace(n.text, c.call, ''), c.call FROM n JOIN sf_tool_call c ON c.call = (SELECT min(d.call) FROM sf_tool_call d WHERE d.call > n.last AND (d.skill IS NULL OR d.skill = n.skill)))
SELECT skill, step_key, seq, text FROM n WHERE NOT EXISTS (SELECT 1 FROM sf_tool_call d WHERE d.call > n.last AND (d.skill IS NULL OR d.skill = n.skill))
  AND (text GLOB '*[うくぐすつぬぶむるた]ツールで*' OR text GLOB '*[うくぐすつぬぶむるた]ツールを使*' OR text GLOB '*[うくぐすつぬぶむるた]ツール(*');
-- つながりの一覧(.つながり.json)の行(書き方 14-4)。side が「元」の行は、形のファイルの欄、「先」の行は、先のファイルの形のファイルの欄を指す。先のファイルの形のファイルは、同じ名前のものか、ないときは、説明に「<先のファイル>」を書いたもの。欄は、形のファイルの欄の道(事実「形の欄」)の書き方にそろえる。「*」は、何にでも当たる。スクリプトが、ファイルの中の配列だけを取り出した JSON で確かめる一覧があるので、「元」の欄は、形のファイルの欄の道の後ろと合えばよい
CREATE VIEW sf_link_col AS
WITH e AS (SELECT f.skill, f.path, e.key AS k, e.value AS v, CAST(b.body AS TEXT) AS body FROM skill_file f JOIN component c ON c.name = f.component JOIN content_body b ON b.hash = c.hash, json_each(iif(json_valid(CAST(b.body AS TEXT)), CAST(b.body AS TEXT), '{}'), '$."つながり"') e WHERE f.path GLOB 'references/*.つながり.json'),
-- 「番号の元」を持つ一覧は、確かめのツールが、その配列から欄を集めてから比べる
x AS (SELECT e.*, CASE WHEN json_type(body, '$."番号の元"."配列"') IS NOT NULL AND v ->> '種類' = '番号' THEN body ->> '$."番号の元"."配列"' ELSE coalesce(v ->> '配列', '') END AS list FROM e)
SELECT x.skill, x.path, x.k, '元' AS side, 'references/' || substr(x.path, 12, length(x.path) - 21) || '.schema.json' AS form, x.list || '/' || trim(f.value, '/') AS at,
  trim(replace(replace(replace(replace(x.list || '/' || trim(f.value, '/'), '/0/', '/'), '/*', '*'), '//', '/'), '/', '.'), '.') AS col FROM x, json_each(x.v) f WHERE f.key IN ('欄', 'ファイルの欄', '行の欄', '引用の欄')
UNION ALL SELECT x.skill, x.path, x.k, '先', coalesce((SELECT f.path FROM skill_file f WHERE f.skill = x.skill AND f.path = 'references/' || CASE WHEN instr(x.v ->> '先のファイル', '-<') > 0 THEN substr(x.v ->> '先のファイル', 1, instr(x.v ->> '先のファイル', '-<') - 1) ELSE replace(x.v ->> '先のファイル', '.json', '') END || '.schema.json'), (SELECT min(f.path) FROM skill_file f JOIN component c ON c.name = f.component JOIN content_body b ON b.hash = c.hash WHERE f.skill = x.skill AND f.path GLOB 'references/*.schema.json' AND instr(CAST(b.body AS TEXT), '「' || (x.v ->> '先のファイル') || '」') > 0), 'references/' || CASE WHEN instr(x.v ->> '先のファイル', '-<') > 0 THEN substr(x.v ->> '先のファイル', 1, instr(x.v ->> '先のファイル', '-<') - 1) ELSE replace(x.v ->> '先のファイル', '.json', '') END || '.schema.json'), x.v ->> '先の欄',
  trim(replace(replace(replace(x.v ->> '先の欄', '/*', '*'), '//', '/'), '/', '.'), '.') FROM x WHERE x.v ->> '種類' = '番号' AND x.v ->> '先の形式' = 'json';

-- ===== 行が必須の条件、値の組の条件。ビュー violation につなぐので、版の登録、公開、新への切り替えで止まる =====
-- 行が必須の条件と、値の組の条件の違反。1 行が、1 つの違反(決まりの名前、スキル、場所)。旧のスキルの行も出す。
CREATE VIEW sf_violation_all AS
-- 書き方 4-3: 判断の問いは、3 つの答えの行を全部持つ
SELECT '3 つの答えがそろわない問い' AS rule, q.skill AS skill, q.step_key || ' ' || q.seq AS target FROM judge_question q
 WHERE (SELECT count(*) FROM judge_answer a WHERE a.skill = q.skill AND a.step_key = q.step_key AND a.seq = q.seq) < 3
-- 書き方 6-1、雛形 5-3
UNION ALL SELECT '聞く理由の行がない入力', a.skill, a.input FROM input_ask a WHERE NOT EXISTS (SELECT 1 FROM sf_input_ask_why w WHERE w.skill = a.skill AND w.input = a.input)
UNION ALL SELECT '開始時の入力を聞く step に、聞く入力の行がない', s.skill, s.step_key FROM step s WHERE s.name = '依頼から読み取れなかった開始時の入力をユーザーに聞く' AND NOT EXISTS (SELECT 1 FROM input_ask a WHERE a.skill = s.skill AND a.step_key = s.step_key)
UNION ALL SELECT '入力を、質問の step でない step で聞く', a.skill, a.input FROM input_ask a JOIN step s USING (skill, step_key) WHERE s.kind <> 'ユーザー確認' AND s.name NOT GLOB '*番号付きの一覧で聞く' AND s.name <> '依頼から読み取れなかった開始時の入力をユーザーに聞く'
UNION ALL SELECT '質問を置かない step に、問いかけの文がある', l.skill, l.step_key || ' ' || l.seq FROM step_line_all l JOIN step s USING (skill, step_key)
 WHERE l.kind = '文' AND s.kind <> 'ユーザー確認' AND s.name NOT GLOB '*番号付きの一覧で聞く' AND s.name <> '依頼から読み取れなかった開始時の入力をユーザーに聞く' AND l.text NOT GLOB '*http*' AND (l.text GLOB '*？*' OR l.text GLOB '*ますか。*')
-- 質問だけを受け持つ step(名前が「…をユーザーに聞く」で終わる step)のほかは、回答を待つ文と、尋ねる文を持たない。ほかの step が聞くことを言う文(「step 5-2 でもう一度聞く。」)は、数えない
UNION ALL SELECT '質問を置かない step が、ユーザーの回答を待つ', l.skill, l.step_key || ' ' || l.seq FROM step_line_all l JOIN step s USING (skill, step_key)
 WHERE l.kind = '文' AND s.kind <> 'ユーザー確認' AND s.name NOT GLOB '*番号付きの一覧で聞く' AND s.name NOT GLOB '*をユーザーに聞く'
  AND (replace(l.text, 'を待たず', '') GLOB '*回答を待*' OR replace(l.text, 'を待たず', '') GLOB '*返事を待*' OR replace(l.text, 'を待たず', '') GLOB '*答えを待*' OR l.text GLOB '*教えてください*' OR l.text GLOB '*答えてください*' OR l.text GLOB '*もう一度聞く。*' OR l.text GLOB '*もう一度尋ねる。*' OR l.text GLOB '*ユーザーに聞く。*' OR l.text GLOB '*ユーザーに尋ねる。*' OR l.text GLOB '*かを聞く。*' OR l.text GLOB '*かを尋ねる。*')
-- 書き方 4-3
UNION ALL SELECT '「はい」「いいえ」で答えられない問い', j.skill, j.step_key || ' ' || j.seq || ' ' || j.why FROM sf_judge_form_bad j
-- 書き方 14-7
UNION ALL SELECT '聞き方の行がない step', s.skill, s.step_key FROM step s WHERE (s.kind = 'ユーザー確認' OR s.name GLOB '*番号付きの一覧で聞く') AND NOT EXISTS (SELECT 1 FROM ask_form f WHERE f.skill = s.skill AND f.step_key = s.step_key)
UNION ALL SELECT '聞き方が、step の形と合わない', s.skill, s.step_key FROM step s JOIN ask_form f USING (skill, step_key) WHERE (s.kind = 'ユーザー確認' AND f.max_items > 4) OR (s.name GLOB '*番号付きの一覧で聞く' AND f.max_items < 5)
-- 書き方 14-8
UNION ALL SELECT '直しの上限の行がない step', r.skill, r.step_key FROM step_result r WHERE EXISTS (SELECT 1 FROM script_use u WHERE u.skill = r.skill AND u.step_key = r.step_key AND u.path = r.check_path) /* その step で確かめる物だけ(あとの step で確かめる物は、確かめる step の決まり) */ AND NOT EXISTS (SELECT 1 FROM fix_limit f WHERE f.skill = r.skill AND f.step_key = r.step_key)
-- 書き方 14-10
UNION ALL SELECT '組の行のない、突き合わせと修正', x.skill, c.skill || ' と ' || f.skill FROM skill_role c JOIN skill_role f ON f.target = c.target AND c.verb = 'checking' AND f.verb = 'fixing'
 JOIN (SELECT skill FROM skill_role) x ON x.skill IN (c.skill, f.skill)
 WHERE NOT EXISTS (SELECT 1 FROM skill_pair p WHERE p.checker = c.skill AND p.fixer = f.skill) AND NOT EXISTS (SELECT 1 FROM sf_pair_exempt e WHERE e.checker = c.skill AND e.fixer = f.skill)
UNION ALL SELECT '突き合わせが、組の選ぶ画面を持たない', x.skill, p.checker || ' と ' || p.fixer FROM skill_pair p JOIN (SELECT skill FROM skill_role) x ON x.skill IN (p.checker, p.fixer)
 WHERE NOT EXISTS (SELECT 1 FROM skill_file f JOIN component c ON c.name = f.component WHERE f.skill = p.checker AND c.hash = p.screen)
-- 雛形 8-2
UNION ALL SELECT '件数かどうかの行がない値', v.skill, v.name FROM step_value v WHERE NOT EXISTS (SELECT 1 FROM sf_value_count c WHERE c.skill = v.skill AND c.name = v.name)
UNION ALL SELECT '件数を出す step に、0 件の行がない', v.skill, v.step_key FROM step_value v JOIN sf_value_count c USING (skill, name) WHERE c.is_count = 1 AND NOT EXISTS (SELECT 1 FROM zero_case z WHERE z.skill = v.skill AND z.step_key = v.step_key)
UNION ALL SELECT '0 件で中止する step の番号が、文にない', z.skill, z.step_key FROM zero_case z WHERE z.stop_step IS NOT NULL AND z.stop_step <> z.step_key  -- 値を出す step が自分で中止するときは、前の step の番号は要らない
 AND NOT EXISTS (SELECT 1 FROM ref r JOIN step_line_all l ON l.skill = r.skill AND l.step_key = r.owner_step_key AND instr(l.text, '⟦' || r.ref_no || '⟧') > 0 WHERE r.skill = z.skill AND r.owner_step_key = z.step_key AND r.target = 'step' AND r.target_step_key = z.stop_step)
-- 雛形 6-2
UNION ALL SELECT '終わる条件の行がないやり直し', s.skill, s.step_key FROM step s WHERE s.kind = 'やり直し' AND NOT EXISTS (SELECT 1 FROM retry_end e WHERE e.skill = s.skill AND e.step_key = s.step_key)
-- 雛形 4-3
UNION ALL SELECT '見るものと状態の行がない合格の条件', c.skill, c.phase_key || ' ' || c.seq FROM phase_condition c
 WHERE NOT EXISTS (SELECT 1 FROM phase_cond p WHERE p.skill = c.skill AND p.phase_key = c.phase_key AND p.seq = c.seq) AND NOT EXISTS (SELECT 1 FROM sf_phase_cond_other o WHERE o.skill = c.skill AND o.phase_key = c.phase_key AND o.seq = c.seq)
-- 範囲「すべて」の行は、見る相手が 1 つもないと、何も確かめない
UNION ALL SELECT '範囲「すべて」の合格の条件に、見る相手が 1 つもない', o.skill, o.phase_key || ' ' || o.seq FROM sf_phase_cond_other o WHERE o.scope = 'すべて' AND NOT EXISTS (SELECT 1 FROM sf_phase_cond_target t WHERE t.skill = o.skill AND t.phase_key = o.phase_key AND t.seq = o.seq)
UNION ALL SELECT '条件の文のない、見るものと状態の行', p.skill, p.phase_key || ' ' || p.seq FROM phase_cond p WHERE NOT EXISTS (SELECT 1 FROM phase_condition c WHERE c.skill = p.skill AND c.phase_key = p.phase_key AND c.seq = p.seq)
UNION ALL SELECT '合格の条件が、「見るものが、状態。」の形でない', c.skill, c.phase_key || ' ' || c.seq FROM phase_condition c WHERE c.text NOT GLOB '?*が、?*。'
-- 雛形 6-3
UNION ALL SELECT '理由の種類の行がない中止', t.skill, t.step_key || ' ' || t.seq FROM step_stop t WHERE NOT EXISTS (SELECT 1 FROM stop_cause c WHERE c.skill = t.skill AND c.step_key = t.step_key AND c.seq = t.seq)
UNION ALL SELECT '理由の種類の行がない中止の行き先', r.skill, r.step_key FROM step_route_all r WHERE r.target = '中止' AND NOT EXISTS (SELECT 1 FROM stop_cause c WHERE c.skill = r.skill AND c.step_key = r.step_key AND c.cause <> 'ユーザーが中止を選んだ')
UNION ALL SELECT '理由の種類の行がない中止の選択肢', r.skill, r.step_key FROM step_choice_all r WHERE r.target = '中止' AND NOT EXISTS (SELECT 1 FROM stop_cause c WHERE c.skill = r.skill AND c.step_key = r.step_key AND c.cause = 'ユーザーが中止を選んだ')
UNION ALL SELECT '理由の種類の行がない中止の文', l.skill, l.step_key FROM step_line_all l WHERE l.kind = '文' AND l.text GLOB '*中止する。*' AND NOT EXISTS (SELECT 1 FROM stop_cause c WHERE c.skill = l.skill AND c.step_key = l.step_key)
-- 雛形 2-2: リファレンスの章を使う step か、その前の step に、全文を読む行がある
UNION ALL SELECT DISTINCT '全文を読む行の前で、リファレンスを使う', u.skill, u.step_key || ' ' || u.path FROM sf_reference_need u WHERE NOT EXISTS (SELECT 1 FROM sf_reference_full f WHERE f.skill = u.skill AND f.path = u.path AND f.at <= u.at)
UNION ALL SELECT 'step 1-1 が、全スキル共通の決まりを全文読まない', f.skill, f.path FROM skill_file f WHERE f.path = 'references/全スキル共通の決まり.md'
 AND NOT EXISTS (SELECT 1 FROM ref r JOIN step_line_all l ON l.skill = r.skill AND l.step_key = r.owner_step_key AND l.text GLOB '*全文*' AND instr(l.text, '⟦' || r.ref_no || '⟧') > 0
   JOIN step_number a ON a.skill = l.skill AND a.step_key = l.step_key WHERE r.skill = f.skill AND r.target_path = f.path AND a.number = '1-1')
-- 雛形 2-3
UNION ALL SELECT 'step も例外の理由もないスクリプト', f.skill, f.path FROM skill_file f WHERE f.path GLOB 'scripts/*.mjs' AND f.path NOT GLOB 'scripts/*/*'
 AND NOT EXISTS (SELECT 1 FROM script_use u WHERE u.skill = f.skill AND u.path = f.path) AND NOT EXISTS (SELECT 1 FROM sf_script_free x WHERE x.skill = f.skill AND x.path = f.path)
UNION ALL SELECT 'step の文が指すスクリプトに、使う step の行がない', r.skill, r.owner_step_key || ' ' || r.target_path FROM ref r
 WHERE r.owner_step_key IS NOT NULL AND r.target IN ('ファイル', 'ファイルの名前') AND r.target_path GLOB 'scripts/*.mjs'
 AND NOT EXISTS (SELECT 1 FROM script_use u WHERE u.skill = r.skill AND u.path = r.target_path AND u.step_key = r.owner_step_key)
-- 規則が例外にするのは「引数の違いで 2 つ以上の step から実行する」スクリプト。引数が 1 通りしかないのに、理由を「引数の違い」とした物を断る(引数が 2 通り以上あるときに、同じ引数の step があることは、原文は禁じていない)
-- scripts/決まり/ の .sql は、スクリプトでない。--事実 で渡す物と、step の文が名前を書かない物は、ほかのスクリプトが子のプロセスで動かす部品(同じ規則の例外)
UNION ALL SELECT '引数の違いが理由なのに、引数が同じ', m.skill, m.path FROM script_many m WHERE m.why = '引数の違い' AND (m.path GLOB '*.mjs' OR m.path GLOB '*.js' OR m.path GLOB '*.cjs')
  AND (SELECT count(DISTINCT a.args) = 1 AND count(DISTINCT a.step_key) > 1 FROM script_use a WHERE a.skill = m.skill AND a.path = m.path AND instr(a.args, '--事実 ' || replace(m.path, 'scripts/', '')) = 0
    AND NOT (a.args = '' AND NOT EXISTS (SELECT 1 FROM step_line_all l WHERE l.skill = a.skill AND l.step_key = a.step_key AND instr(l.text, replace(m.path, 'scripts/', '')) > 0)))
-- 引数の違いのほかの例外は、前提ツールの確かめと、手順の進め方のスクリプトだけ。「AI の結果の確かめ」と「書く前と書いたあとの確かめ」は、2 つ以上の step から同じ引数で実行する理由にならない
UNION ALL SELECT '2 つ以上の step が使う理由が、スクリプトの中身と合わない', m.skill, m.path FROM script_many m WHERE (m.path GLOB '*.mjs' OR m.path GLOB '*.js' OR m.path GLOB '*.cjs') AND ((m.why = '前提ツールの確かめ' AND m.path NOT GLOB 'scripts/*check-tools.mjs' AND m.path NOT GLOB 'scripts/*確かめる.mjs') OR (m.why = '手順の進め方' AND m.path <> 'scripts/next.mjs')
  OR (m.why IN ('AI の結果の確かめ', '書く前と書いたあとの確かめ') AND (SELECT count(DISTINCT u.step_key) > 1 AND count(DISTINCT u.args) = 1 FROM script_use u WHERE u.skill = m.skill AND u.path = m.path)))
UNION ALL SELECT 'step を受け持たない理由が、スクリプトの中身と合わない', x.skill, x.path || ' ' || x.why FROM sf_script_free x
 WHERE (x.why IN ('ほかのスクリプトが読む', 'ほかのスクリプトが実行する') AND NOT EXISTS (SELECT 1 FROM skill_file f JOIN component c ON c.name = f.component JOIN content_body b ON b.hash = c.hash WHERE f.skill = x.skill AND f.path <> x.path AND f.path GLOB 'scripts/*' AND f.path NOT GLOB 'scripts/tests/*' AND instr(CAST(b.body AS TEXT), substr(x.path, 9)) > 0)
      AND NOT EXISTS (SELECT 1 FROM script_use u WHERE u.skill = x.skill AND instr(u.args, '--事実 ' || substr(x.path, 9)) > 0))
    OR (x.why = '見本を作るコマンド' AND NOT EXISTS (SELECT 1 FROM skill_guide g LEFT JOIN ref r ON r.skill = g.skill AND r.target_path = x.path WHERE g.skill = x.skill AND (instr(g.sample_command, x.path) > 0 OR instr(g.sample_command, '⟦' || r.ref_no || '⟧') > 0)))
UNION ALL SELECT DISTINCT 'step の文が実行するスクリプトに、使う step の行がない', r.skill, r.owner_step_key || ' ' || r.target_path FROM ref r JOIN step_line_all l ON l.skill = r.skill AND l.step_key = r.owner_step_key
 WHERE r.target_path GLOB 'scripts/*.mjs' AND instr(l.text, 'node "<SKILL.md があるフォルダ>/⟦' || r.ref_no || '⟧"') > 0 AND NOT EXISTS (SELECT 1 FROM script_use u WHERE u.skill = r.skill AND u.path = r.target_path AND u.step_key = r.owner_step_key)
-- 雛形 5-2
UNION ALL SELECT '動作の行がない step', s.skill, s.step_key FROM step s WHERE s.kind IN ('固定', 'AI') AND NOT EXISTS (SELECT 1 FROM sf_step_action a WHERE a.skill = s.skill AND a.step_key = s.step_key)
UNION ALL SELECT '動作と step の種別が合わない', s.skill, s.step_key FROM step s JOIN sf_step_action a USING (skill, step_key) WHERE s.kind IN ('固定', 'AI') AND a.action <> 'ユーザーに聞く' AND (a.action IN ('結果の意味づけ', '進む道の選択', '失敗の対処')) <> (s.kind = 'AI')
UNION ALL SELECT '決まった動作の step が、スクリプトを使わない', s.skill, s.step_key FROM step s JOIN sf_step_action a USING (skill, step_key) WHERE s.kind = '固定' AND a.action IN ('数える', '列挙する', '形式を検証する', '変換する', '比べる') AND NOT EXISTS (SELECT 1 FROM script_use u WHERE u.skill = s.skill AND u.step_key = s.step_key)
-- 雛形 7-4: 表の呼び方を使う(英語のツールの名前を書かない)
UNION ALL SELECT '英語のツールの名前', l.skill, l.step_key || ' ' || l.seq FROM step_line_all l WHERE l.kind = '文' AND (l.text GLOB '*Grep ツール*' OR l.text GLOB '*Glob ツール*' OR l.text GLOB '*Read ツール*' OR l.text GLOB '*Edit ツール*' OR l.text GLOB '*Write ツール*' OR l.text GLOB '*Agent ツール*' OR l.text GLOB '*Task ツール*' OR l.text GLOB '*WebFetch*' OR l.text GLOB '*WebSearch*' OR l.text GLOB '*AskUserQuestion*' OR l.text GLOB '*TodoWrite*' OR l.text GLOB '*Bash ツール*' OR l.text GLOB '*mcp__*')
UNION ALL SELECT 'ツールの呼び方が、表にない', t.skill, t.step_key || ' ' || t.seq FROM sf_tool_call_left t
UNION ALL SELECT '表にないツールを使う step に、ないときの動作がない', c.skill, l.step_key || ' ' || c.call FROM sf_tool_call c JOIN step_line_all l ON l.skill = c.skill AND instr(l.text, c.call) > 0 WHERE NOT EXISTS (SELECT 1 FROM step_line_all m WHERE m.skill = l.skill AND m.step_key = l.step_key AND m.text GLOB '*ない*ときは、*' AND instr(m.text, c.absent) > 0)
UNION ALL SELECT '使わないツールの呼び方を登録している', c.skill, c.call FROM sf_tool_call c WHERE c.skill IS NOT NULL AND NOT EXISTS (SELECT 1 FROM step_line_all l WHERE l.skill = c.skill AND instr(l.text, c.call) > 0)
-- 雛形 7-6
UNION ALL SELECT '同じ質問の文を、2 つの step が持つ', q.skill, q.step_key FROM step_question_all q WHERE EXISTS (SELECT 1 FROM step_question_all o WHERE o.skill = q.skill AND o.step_key <> q.step_key AND o.text = q.text)
UNION ALL SELECT '同じコードの文面を、2 つの step が持つ', l.skill, l.step_key FROM step_line_all l WHERE l.kind = 'コード' AND l.lang = 'text' AND EXISTS (SELECT 1 FROM step_line_all o WHERE o.skill = l.skill AND o.step_key <> l.step_key AND o.kind = 'コード' AND o.text = l.text)
-- 書き方 6-11
UNION ALL SELECT '読み手の行がない残るファイル', k.skill, k.name FROM kept_file k WHERE NOT EXISTS (SELECT 1 FROM sf_kept_reader r WHERE r.skill = k.skill AND r.name = k.name)
UNION ALL SELECT '読み手と、ファイルの形が合わない', k.skill, k.name FROM kept_file k JOIN sf_kept_reader r USING (skill, name) JOIN file_form f ON f.ext = k.ext WHERE r.reader <> f.reader
-- 書き方 14-3
UNION ALL SELECT '残る JSON に、識別か番号の欄がない', t.skill, t.name FROM data_thing t JOIN kept_file k ON k.skill = t.skill AND k.name = t.output AND k.ext = '.json' AND k.writer <> '使う人'
 WHERE NOT EXISTS (SELECT 1 FROM data_col c WHERE c.skill = t.skill AND c.thing = t.name AND (c.col = '識別' OR c.col GLOB '*.識別'))
    OR NOT EXISTS (SELECT 1 FROM data_col c WHERE c.skill = t.skill AND c.thing = t.name AND (c.col IN ('番号', '自分の番号') OR c.col GLOB '*.番号'))
UNION ALL SELECT '別のファイルの項目を、識別で指さない', c.skill, c.thing || ' の ' || c.col FROM data_col c JOIN data_thing t ON t.skill = c.skill AND t.name = c.ref_thing JOIN kept_file k ON k.skill = t.skill AND k.name = t.output AND k.ext = '.json'
 WHERE c.ref_thing <> c.thing AND c.ref_col <> '識別' AND c.ref_col NOT GLOB '*.識別'
-- 書き方 14-4: 引用と、指す先を、元の文かつながる先と比べる確かめが step にある(その確かめが断るかは、表 check_trial の試しで見る)
UNION ALL SELECT CASE c.type WHEN '引用' THEN '引用を元の文と比べる確かめがない欄' ELSE '指す先と比べる確かめがない欄' END, c.skill, c.thing || ' の ' || c.col FROM data_col c
  WHERE (c.type = '引用' OR c.ref_thing IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM col_compare m WHERE m.skill = c.skill AND m.thing = c.thing AND m.col = c.col)
UNION ALL SELECT 'つながりの一覧のファイルがない', c.skill, c.thing FROM data_col c WHERE c.ref_thing IS NOT NULL AND c.ref_thing <> c.thing AND NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = c.skill AND f.path GLOB 'references/*.つながり.json')
-- 書き方 4-2、14-5
UNION ALL SELECT '文章の欄の行がない', c.skill, c.thing || ' の ' || c.col FROM data_col c WHERE c.type = '文章' AND NOT EXISTS (SELECT 1 FROM sf_col_text x WHERE x.skill = c.skill AND x.thing = c.thing AND x.col = c.col)
UNION ALL SELECT '元の文を指す欄が、引用か番号でない', x.skill, x.thing || ' の ' || x.col FROM sf_col_text x JOIN data_col c ON c.skill = x.skill AND c.thing = x.thing AND c.col = x.source_col WHERE c.type NOT IN ('引用', '番号')
UNION ALL SELECT '元の文を持つ物に、パスと行の欄がない', x.skill, x.thing || ' の ' || x.col FROM sf_col_text x WHERE x.origin IS NOT NULL
 AND (NOT EXISTS (SELECT 1 FROM data_col c WHERE c.skill = x.skill AND c.thing = x.thing AND c.col = 'パス') OR NOT EXISTS (SELECT 1 FROM data_col c WHERE c.skill = x.skill AND c.thing = x.thing AND c.col = '行'))
-- 書き方 6-8: 結果を確かめるスクリプトの step は、「ほか」が中止
UNION ALL SELECT '結果の確かめの step の「ほか」が、中止でない', r.skill, r.step_key FROM step_result x JOIN step_route_all r ON r.skill = x.skill AND r.step_key = x.step_key WHERE r.cond = 'ほか' AND r.target <> '中止'
-- 書き方 10-1
UNION ALL SELECT '依頼の文の例に名前があるツールを、挙げている', t.skill, t.tool FROM skill_tool t WHERE t.class <> 'スキルごとのツール' /* 版と有無を見るファイルを持つので、10-2 が一覧に求める */ AND EXISTS (SELECT 1 FROM scene s WHERE s.skill = t.skill AND instr(s.says, t.tool) > 0)
-- node のコマンドがある step は、前提ツールの node の行が挙げる(行がないスキルも、ここで断る)。node の行は、下限の版を持つ
UNION ALL SELECT 'node のコマンドがある step が、前提ツールの node の行にない', l.skill, l.step_key FROM step_line_all l WHERE (l.text GLOB '*`node *' OR l.text GLOB 'node *')
 AND NOT EXISTS (SELECT 1 FROM skill_tool t WHERE t.skill = l.skill AND t.tool = 'node' AND (t.steps_text IS NOT NULL OR EXISTS (SELECT 1 FROM skill_tool_step x WHERE x.skill = l.skill AND x.tool = 'node' AND x.step_key = l.step_key)))
UNION ALL SELECT '下限の版のない前提ツールの node', t.skill, t.tool FROM skill_tool t JOIN tool x ON x.name = t.tool WHERE t.tool = 'node' AND x.min_version IS NULL AND NOT EXISTS (SELECT 1 FROM sf_old_skill o WHERE o.skill = t.skill);
-- 雛形 7-3: 英字で始まる山かっこのうち、登録した名前、雛形が決めた値、全体の決まりの短い名前でない物
CREATE VIEW sf_raw_ascii_left AS
WITH RECURSIVE tags(skill, n, tag) AS (
  SELECT u.skill, row_number() OVER (PARTITION BY u.skill ORDER BY u.tag), u.tag FROM (
    SELECT skill, '<' || name || '>' AS tag FROM step_value UNION SELECT skill, '<' || name || '>' FROM skill_input UNION SELECT skill, '<' || name || '>' FROM skill_output UNION SELECT skill, '<' || name || '>' FROM skill_artifact
    UNION SELECT name, '<SKILL.md があるフォルダ>' FROM skill
    UNION SELECT skill, substr(text, instr(text, '`<') + 1, instr(substr(text, instr(text, '`<') + 1), '>`')) FROM skill_bullet_v WHERE text GLOB '*`<*>` は*') u),
rest(skill, step_key, seq, i, t) AS (
  SELECT l.skill, l.step_key, l.seq, 0, l.text FROM step_line_all l WHERE l.kind = '文' AND l.text GLOB '*<[A-Za-z]*>*'
  UNION ALL SELECT r.skill, r.step_key, r.seq, r.i + 1, replace(r.t, g.tag, '') FROM rest r JOIN tags g ON g.skill = r.skill AND g.n = r.i + 1)
SELECT r.skill, r.step_key, r.seq FROM rest r WHERE r.i = (SELECT count(*) FROM tags g WHERE g.skill = r.skill) AND r.t GLOB '*<[A-Za-z]*>*';
-- 新のスキルだけの違反。
CREATE VIEW sf_violation AS
SELECT v.rule, v.skill, v.target FROM (SELECT rule, skill, target FROM sf_violation_all UNION ALL SELECT '出どころのない山かっこの値', skill, step_key || ' ' || seq FROM sf_raw_ascii_left) v
 JOIN skill_side x ON x.skill = v.skill AND x.side = '新';


-- 違反を探すビュー。版の登録、公開、新への切り替えを止める。
-- 同じことをするのに、文か仕組みが違う所を止める(章の決まり: 同じ名前の step、よく似た文、同じ処理の step)。
-- 違ってよい理由。1 行が、スキルの step(章の文は「章の名前#」)の 1 つ。body は、kind が「文」のときの文の本文(文を直すと、理由は効かなくなる)。
CREATE TABLE dup_reason (skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE, step_key TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('名前', '文', 'スクリプト', '処理')),
  body TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL CHECK (length(trim(reason)) > 0), PRIMARY KEY (skill, step_key, kind, body), CHECK ((kind IN ('文', 'スクリプト')) = (body <> ''))) STRICT, WITHOUT ROWID;
-- 理由の行は、相手(似た組、処理、同じ名前の step)があるときだけ入れられる
CREATE TRIGGER dup_reason_needs_partner BEFORE INSERT ON dup_reason
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT CASE NEW.kind
  WHEN '処理' THEN EXISTS (SELECT 1 FROM dup_action x WHERE x.skill = NEW.skill AND x.step_key = NEW.step_key)
  WHEN '名前' THEN EXISTS (SELECT 1 FROM step s JOIN step o ON o.name = s.name AND o.skill <> s.skill WHERE s.skill = NEW.skill AND s.step_key = NEW.step_key)
  ELSE EXISTS (SELECT 1 FROM dup_pair d WHERE d.kind = NEW.kind AND d.skill = NEW.skill AND d.place = NEW.step_key AND d.body = NEW.body) END
BEGIN SELECT RAISE(ABORT, '相手のない理由の行は、入れられない'); END;
CREATE TRIGGER dup_reason_no_move BEFORE UPDATE OF step_key, kind, body ON dup_reason
BEGIN SELECT RAISE(ABORT, '理由の行は、別の相手に付け替えられない(消して、入れ直す)'); END;
-- よく似た組。1 行が、組の片側から見た 1 組。kind は、文かスクリプト(body は、文か、スクリプトの中身。place は、step のキー、「章の名前#」、ファイルのパス)。取り込みと版の登録の前に、確かめ/重複.mjs が計算して入れ直す。
CREATE TABLE dup_pair (kind TEXT NOT NULL CHECK (kind IN ('文', 'スクリプト')), skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE, place TEXT NOT NULL, body TEXT NOT NULL,
  other_skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE, other_place TEXT NOT NULL, other_body TEXT NOT NULL, score REAL NOT NULL,
  PRIMARY KEY (kind, skill, place, body, other_skill, other_place, other_body)) STRICT, WITHOUT ROWID;
CREATE INDEX dup_pair_skill ON dup_pair(skill);
CREATE INDEX dup_pair_other ON dup_pair(other_skill);
-- 同じ意味とみなす語。word を head にそろえて、文を比べる
CREATE TABLE dup_synonym (word TEXT NOT NULL PRIMARY KEY CHECK (length(trim(word)) > 0), head TEXT NOT NULL CHECK (length(trim(head)) > 0)) STRICT, WITHOUT ROWID;
-- 今の文、step の中身、step の名前。確かめ/重複.mjs が入れ直す。
CREATE TABLE dup_now (kind TEXT NOT NULL CHECK (kind IN ('文', '処理', '名前')), skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE, place TEXT NOT NULL, body TEXT NOT NULL,
  PRIMARY KEY (kind, skill, place, body)) STRICT, WITHOUT ROWID;
CREATE INDEX dup_now_skill ON dup_now(skill);
-- 最後に登録した版にあった物の控え。違反を隠すことには使わない(章 105)。
CREATE TABLE dup_seen (kind TEXT NOT NULL CHECK (kind IN ('文', '処理', '名前')), skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE, place TEXT NOT NULL, body TEXT NOT NULL,
  PRIMARY KEY (kind, skill, place, body)) STRICT, WITHOUT ROWID;
CREATE INDEX dup_seen_skill ON dup_seen(skill);
-- 版の登録の途中のスキル。版の登録のトリガー dup_seen_stamp だけが入れて、すぐに消す。この行がある間だけ、表 dup_seen に行を入れられる
CREATE TABLE dup_stamp (skill TEXT NOT NULL PRIMARY KEY REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
CREATE TRIGGER dup_seen_only_version BEFORE INSERT ON dup_seen
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM dup_stamp m WHERE m.skill = NEW.skill)
BEGIN SELECT RAISE(ABORT, '登録した版にあった物は、版の登録と取り込みの間だけ、入れられる'); END;
CREATE TRIGGER dup_seen_no_update BEFORE UPDATE OF kind, place, body ON dup_seen
BEGIN SELECT RAISE(ABORT, '登録した版にあった物の行は、書き換えられない'); END;
CREATE TRIGGER dup_seen_stamp AFTER INSERT ON skill_version
WHEN EXISTS (SELECT 1 FROM dup_now n WHERE n.skill = NEW.skill)
BEGIN
  INSERT INTO dup_stamp(skill) VALUES(NEW.skill);
  DELETE FROM dup_seen WHERE skill = NEW.skill;
  INSERT INTO dup_seen(kind, skill, place, body) SELECT kind, skill, place, body FROM dup_now WHERE skill = NEW.skill;
  DELETE FROM dup_stamp WHERE skill = NEW.skill;
END;
-- step が動かすコマンドと書く中身から求めた処理。確かめ/重複.mjs が入れ直す。
CREATE TABLE dup_action (skill TEXT NOT NULL, step_key TEXT NOT NULL, act TEXT NOT NULL, PRIMARY KEY (skill, step_key, act),
  FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 共通の step を通る step(本文の行を、丸ごとスキル側に持たない物)
CREATE VIEW dup_shared_step AS SELECT k.skill, k.step_key, k.common_key FROM step_common k
 WHERE NOT EXISTS (SELECT 1 FROM common_step_text t WHERE t.skill = k.skill AND t.step_key = k.step_key AND t.text_id IS NOT NULL);
-- 止める所と、置き換える先。1 行が、規則、スキル、対象
CREATE VIEW dup_hit(rule, skill, target, fix) AS
SELECT '同じ名前の step を、共通の step を使わずに持つ', s.skill, s.step_key || ': ' || s.name,
  'step「' || s.name || '」を、' || coalesce('共通の step ' || (SELECT min(c.common_key) FROM common_step c WHERE c.name = s.name) || '(' || s.name || ')',
    (SELECT group_concat(DISTINCT o.skill) FROM step o WHERE o.name = s.name AND o.skill <> s.skill) || ' と 1 つにする共通の step') || ' に置き換える'
FROM step s WHERE EXISTS (SELECT 1 FROM step o WHERE o.name = s.name AND o.skill <> s.skill)
  AND (NOT EXISTS (SELECT 1 FROM dup_shared_step k WHERE k.skill = s.skill AND k.step_key = s.step_key)
    OR EXISTS (SELECT 1 FROM dup_shared_step k JOIN step o ON o.name = s.name AND o.skill <> s.skill JOIN dup_shared_step j ON j.skill = o.skill AND j.step_key = o.step_key
      WHERE k.skill = s.skill AND k.step_key = s.step_key AND j.common_key <> k.common_key))
  AND NOT EXISTS (SELECT 1 FROM dup_reason r WHERE r.skill = s.skill AND r.step_key = s.step_key AND r.kind = '名前')
UNION ALL
SELECT '似た' || d.kind || 'を、共通の物を使わずに持つ', d.skill, d.place || ': ' || d.body,
  d.place || ' の' || d.kind || 'を、共通の文(shared_text と、違う値)か共通の物に置き換える。似た' || d.kind || 'は ' || min(d.other_skill || ' の ' || d.other_place || '「' || d.other_body || '」')
FROM dup_pair d WHERE NOT EXISTS (SELECT 1 FROM dup_reason r WHERE r.skill = d.skill AND r.step_key = d.place AND r.kind = d.kind AND r.body = d.body)
GROUP BY d.kind, d.skill, d.place, d.body
UNION ALL
SELECT '同じ処理の step が、共通の step を通らない: ' || x.act, x.skill,
  x.step_key || coalesce(': ' || (SELECT n.body FROM dup_now n WHERE n.kind = '処理' AND n.skill = x.skill AND n.place = x.step_key), ''),
  'step「' || s.name || '」(' || x.act || ')を、' || coalesce('共通の step ' || (SELECT k.common_key || '(' || o.name || ')' FROM dup_action y JOIN dup_shared_step k ON k.skill = y.skill AND k.step_key = y.step_key
      JOIN step o ON o.skill = k.skill AND o.step_key = k.step_key WHERE y.act = x.act
      ORDER BY CASE y.act WHEN 'ツールを入れる' THEN o.name LIKE '%インストール%' OR o.name LIKE '%導入%' WHEN '一時フォルダを作る' THEN o.name LIKE '%一時フォルダを作%'
        WHEN '一時フォルダを消す' THEN o.name LIKE '%消%' OR o.name LIKE '%削除%' ELSE o.name LIKE '%最終出力%' END DESC, k.common_key LIMIT 1),
    x.act || 'ための共通の step(まだない。作る)') || ' に置き換える'
FROM dup_action x JOIN step s ON s.skill = x.skill AND s.step_key = x.step_key
WHERE NOT EXISTS (SELECT 1 FROM dup_shared_step k WHERE k.skill = x.skill AND k.step_key = x.step_key)
  AND NOT EXISTS (SELECT 1 FROM dup_reason r WHERE r.skill = x.skill AND r.step_key = x.step_key AND r.kind = '処理');
-- ---- step の働き。言葉が違っても、することが同じ step を見つける ----
-- 動作の語(決まった語だけ)。
CREATE TABLE action_word (action TEXT NOT NULL PRIMARY KEY CHECK (length(trim(action)) > 0), how TEXT NOT NULL CHECK (length(trim(how)) > 0)) STRICT, WITHOUT ROWID;
INSERT INTO action_word(action, how) VALUES
  ('有無を調べる', '物があるか、版が合うかを見るだけか'),
  ('入れる', 'ツールを PC に入れるか'),
  ('許可を聞く', 'はい・いいえで進むかを決める質問か'),
  ('値を聞く', '答えが、後の step の入力になる質問か'),
  ('読み取る', '依頼の文か文書から、値を取り出すか'),
  ('置き場を作る', 'フォルダかファイルの入れ物を作るだけか'),
  ('判定する', 'AI が基準を読んで、合否か区分を決めるか'),
  ('多数で決める', '2 つ以上の判定から 1 つに決めるか'),
  ('文を書く', 'AI が文か案を書くか'),
  ('計算して書く', 'スクリプトが、入力から成果物を作るか'),
  ('測る', '画面か動くプログラムから値を取るか'),
  ('照らす', '成果物を、形か決まりと比べて合否を出すか'),
  ('直す', 'すでにあるファイルを変えるか'),
  ('消す', '途中の物を片付けるか'),
  ('知らせる', 'ユーザーに結果か案内を見せて終わるか'),
  ('頼む', 'ユーザーに操作をしてもらうか'),
  ('別の AI に渡す', 'サブエージェントを起動するか'),
  ('写す', 'ある物を、中身を変えずに、別の場所か形へ移すか'),
  ('くり返す', '条件が満たされるまで、前の手順をもう一度行うか'),
  ('別のスキルを動かす', 'ほかのスキルを起動して任せるか'),
  ('状態を変える', '進み具合や有効と無効などの、状態の記録を切り替えるか'),
  ('当たる語なし', '上の語のどれも合わない');
CREATE TRIGGER action_word_fixed BEFORE INSERT ON action_word BEGIN SELECT RAISE(ABORT, '動作の語は、決まった語だけである'); END;
-- 対象の語。同じ物を指す別の語は、same_as で代表の語を指す(1 段だけ)。
CREATE TABLE target_word (target TEXT NOT NULL PRIMARY KEY CHECK (length(trim(target)) > 0), same_as TEXT REFERENCES target_word(target) CHECK (same_as IS NULL OR (length(trim(same_as)) > 0 AND same_as <> target))) STRICT, WITHOUT ROWID;
CREATE INDEX target_word_same ON target_word(same_as);
CREATE TRIGGER target_word_one_step BEFORE UPDATE OF same_as ON target_word WHEN NEW.same_as IS NOT NULL AND (EXISTS (SELECT 1 FROM target_word WHERE target = NEW.same_as AND same_as IS NOT NULL) OR EXISTS (SELECT 1 FROM target_word WHERE same_as = NEW.target))
BEGIN SELECT RAISE(ABORT, '対象の語の same_as は、代表の語を指す(1 段だけ)'); END;
-- step の狙い、動作、対象。n は登録の順(同じ働きの組では、後の側に、使う物を出す)。
CREATE TABLE step_work (skill TEXT NOT NULL, step_key TEXT NOT NULL, purpose TEXT NOT NULL CHECK (length(trim(purpose)) > 0),
  action TEXT NOT NULL REFERENCES action_word(action) CHECK (length(trim(action)) > 0), target TEXT NOT NULL REFERENCES target_word(target) CHECK (length(trim(target)) > 0), n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (skill, step_key), FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
CREATE INDEX step_work_action ON step_work(action);
CREATE INDEX step_work_target ON step_work(target);
-- 同じ働きの step を使わない理由。
CREATE TABLE step_work_reason (skill TEXT NOT NULL, step_key TEXT NOT NULL, other_skill TEXT NOT NULL, other_step_key TEXT NOT NULL, reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  PRIMARY KEY (skill, step_key, other_skill, other_step_key),
  FOREIGN KEY (skill, step_key) REFERENCES step_work(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (other_skill, other_step_key) REFERENCES step_work(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 2 つの step の本文を読んで、同じ動作と決めた組。1 行が 1 組。確かめ/共通step.mjs は、文の一部が違う step を、この組だけ、同じ共通の step にまとめる(質問の文だけでは、動作が同じかが決まらないため)。
CREATE TABLE step_same (skill TEXT NOT NULL, step_key TEXT NOT NULL, other_skill TEXT NOT NULL, other_step_key TEXT NOT NULL,
  PRIMARY KEY (skill, step_key, other_skill, other_step_key), CHECK (skill <> other_skill OR step_key <> other_step_key),
  FOREIGN KEY (skill, step_key) REFERENCES step_work(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (other_skill, other_step_key) REFERENCES step_work(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
CREATE INDEX step_same_other ON step_same(other_skill, other_step_key);
CREATE TRIGGER step_same_work BEFORE INSERT ON step_same
WHEN NOT EXISTS (SELECT 1 FROM step_work x JOIN target_word tx ON tx.target = x.target JOIN step_work y ON y.action = x.action JOIN target_word ty ON ty.target = y.target
  WHERE x.skill = NEW.skill AND x.step_key = NEW.step_key AND y.skill = NEW.other_skill AND y.step_key = NEW.other_step_key AND coalesce(tx.same_as, tx.target) = coalesce(ty.same_as, ty.target))
BEGIN SELECT RAISE(ABORT, '動作か対象の違う step を、同じ共通の step に入れられない'); END;
CREATE TRIGGER step_same_reason BEFORE INSERT ON step_same WHEN EXISTS (SELECT 1 FROM step_work_reason r WHERE (r.skill = NEW.skill AND r.step_key = NEW.step_key AND r.other_skill = NEW.other_skill AND r.other_step_key = NEW.other_step_key) OR (r.skill = NEW.other_skill AND r.step_key = NEW.other_step_key AND r.other_skill = NEW.skill AND r.other_step_key = NEW.step_key))
BEGIN SELECT RAISE(ABORT, '使わない理由がある組を、同じ動作の組にできない'); END;
CREATE TRIGGER step_work_reason_same BEFORE INSERT ON step_work_reason WHEN EXISTS (SELECT 1 FROM step_same r WHERE (r.skill = NEW.skill AND r.step_key = NEW.step_key AND r.other_skill = NEW.other_skill AND r.other_step_key = NEW.other_step_key) OR (r.skill = NEW.other_skill AND r.step_key = NEW.other_step_key AND r.other_skill = NEW.skill AND r.other_step_key = NEW.step_key))
BEGIN SELECT RAISE(ABORT, '同じ動作と決めた組に、使わない理由は書けない'); END;
CREATE INDEX step_work_reason_other ON step_work_reason(other_skill, other_step_key);
-- 同じ働き(動作と、代表の対象が同じ)の step の組。共通の step が同じ組は除く。
CREATE VIEW step_work_same AS SELECT x.skill, x.step_key, y.skill AS other_skill, y.step_key AS other_step_key, x.n AS n, y.n AS other_n
  FROM step_work x JOIN target_word tx ON tx.target = x.target JOIN step_work y ON y.action = x.action JOIN target_word ty ON ty.target = y.target AND coalesce(ty.same_as, ty.target) = coalesce(tx.same_as, tx.target)
  WHERE x.action <> '当たる語なし' AND NOT (y.skill = x.skill AND y.step_key = x.step_key)
  AND NOT EXISTS (SELECT 1 FROM step_common a JOIN step_common b ON b.common_key = a.common_key WHERE a.skill = x.skill AND a.step_key = x.step_key AND b.skill = y.skill AND b.step_key = y.step_key);
CREATE TRIGGER step_work_reason_pair BEFORE INSERT ON step_work_reason
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM step_work_same s WHERE s.skill = NEW.skill AND s.step_key = NEW.step_key AND s.other_skill = NEW.other_skill AND s.other_step_key = NEW.other_step_key)
BEGIN SELECT RAISE(ABORT, '理由の相手がいない(相手は、動作と対象が同じ step)'); END;
CREATE TRIGGER step_work_order AFTER INSERT ON step_work WHEN NEW.n = 0
BEGIN UPDATE step_work SET n = (SELECT max(n) + 1 FROM step_work) WHERE skill = NEW.skill AND step_key = NEW.step_key; END;
-- 動作か対象が変わったら、前の理由は使えない。順も後ろにする
CREATE TRIGGER step_work_changed AFTER UPDATE OF action, target ON step_work WHEN NEW.action IS NOT OLD.action OR NEW.target IS NOT OLD.target
BEGIN DELETE FROM step_work_reason WHERE skill = NEW.skill AND step_key = NEW.step_key;
  DELETE FROM step_work_reason WHERE other_skill = NEW.skill AND other_step_key = NEW.step_key;
  UPDATE step_work SET n = (SELECT max(n) + 1 FROM step_work) WHERE skill = NEW.skill AND step_key = NEW.step_key; END;
-- 共通の step を使う step は、同じ働きの行を持つ(common_step は直しのたびに作り直すので、行は step の側に置く)
CREATE TRIGGER step_work_from_common AFTER INSERT ON step_common WHEN NOT EXISTS (SELECT 1 FROM legacy_load)
BEGIN INSERT INTO step_work(skill, step_key, purpose, action, target) SELECT NEW.skill, NEW.step_key, w.purpose, w.action, w.target FROM step_common k JOIN step_work w ON w.skill = k.skill AND w.step_key = k.step_key
  WHERE k.common_key = NEW.common_key AND NOT EXISTS (SELECT 1 FROM step_work o WHERE o.skill = NEW.skill AND o.step_key = NEW.step_key) ORDER BY w.n LIMIT 1; END;
-- 共通の step を使う step の、動作か、対象(代表の語)が違う組。1 行が、使う step と、違う相手
CREATE VIEW common_step_work_diff AS SELECT k.common_key, k.skill, k.step_key, o.skill AS other_skill, o.step_key AS other_step_key
  FROM step_common k JOIN step_work w ON w.skill = k.skill AND w.step_key = k.step_key JOIN target_word t ON t.target = w.target
  JOIN step_common o ON o.common_key = k.common_key JOIN step_work v ON v.skill = o.skill AND v.step_key = o.step_key JOIN target_word u ON u.target = v.target
  WHERE v.action <> w.action OR coalesce(u.same_as, u.target) <> coalesce(t.same_as, t.target);
-- 動作か対象の違う step は、同じ共通の step に入れない(取り込みの間も断る)
CREATE TRIGGER step_common_same_work AFTER INSERT ON step_common WHEN EXISTS (SELECT 1 FROM common_step_work_diff d WHERE d.skill = NEW.skill AND d.step_key = NEW.step_key)
BEGIN SELECT RAISE(ABORT, '動作か対象の違う step を、同じ共通の step に入れられない'); END;
CREATE TRIGGER step_common_same_work_move AFTER UPDATE OF common_key ON step_common WHEN EXISTS (SELECT 1 FROM common_step_work_diff d WHERE d.skill = NEW.skill AND d.step_key = NEW.step_key)
BEGIN SELECT RAISE(ABORT, '動作か対象の違う step を、同じ共通の step に入れられない'); END;
CREATE TRIGGER step_work_same_common AFTER INSERT ON step_work WHEN EXISTS (SELECT 1 FROM common_step_work_diff d WHERE d.skill = NEW.skill AND d.step_key = NEW.step_key)
BEGIN SELECT RAISE(ABORT, '動作か対象の違う step を、同じ共通の step に入れられない'); END;
CREATE TRIGGER step_work_same_common_update AFTER UPDATE OF action, target ON step_work WHEN EXISTS (SELECT 1 FROM common_step_work_diff d WHERE d.skill = NEW.skill AND d.step_key = NEW.step_key)
BEGIN SELECT RAISE(ABORT, '動作か対象の違う step を、同じ共通の step に入れられない'); END;
-- 共通の step の働き(狙い、動作、対象)。共通の step を使う step の、働きの行から読む
CREATE VIEW common_step_work AS SELECT k.common_key, w.purpose, w.action, w.target FROM step_common k JOIN step_work w ON w.skill = k.skill AND w.step_key = k.step_key
  GROUP BY k.common_key, w.purpose, w.action, w.target;
-- 働きの違反。fix は、使える物の名前と文
CREATE VIEW work_hit AS
SELECT '働きの行がない step' AS rule, s.skill, s.step_key AS target, '狙い、動作、対象の行(表 step_work)を登録する' AS fix FROM step s
 WHERE NOT EXISTS (SELECT 1 FROM step_work w WHERE w.skill = s.skill AND w.step_key = s.step_key)
UNION ALL
SELECT '同じ働きの step があるのに、使わない理由がない', p.skill, p.step_key,
  '使える物: ' || group_concat(p.other_skill || '/' || p.other_step_key || '「' || coalesce(c.name, o.name) || '」' || CASE WHEN c.name IS NULL THEN '' ELSE '(共通の step)' END
    || ' 文: ' || coalesce((SELECT substr(group_concat(l.text, ' '), 1, 200) FROM step_line_all l WHERE l.skill = p.other_skill AND l.step_key = p.other_step_key), (SELECT substr(group_concat(u.text, ' '), 1, 200) FROM step_question_all u WHERE u.skill = p.other_skill AND u.step_key = p.other_step_key), ''), ' ／ ') || '。使わないときは、表 step_work_reason に理由の行を入れる'
FROM step_work_same p JOIN step o ON o.skill = p.other_skill AND o.step_key = p.other_step_key
LEFT JOIN step_common k ON k.skill = o.skill AND k.step_key = o.step_key LEFT JOIN common_step c ON c.common_key = k.common_key
WHERE p.other_n < p.n AND NOT EXISTS (SELECT 1 FROM step_common m WHERE m.skill = p.skill AND m.step_key = p.step_key)
  AND NOT EXISTS (SELECT 1 FROM step_work_reason r WHERE r.skill = p.skill AND r.step_key = p.step_key)
GROUP BY p.skill, p.step_key;

-- ツールの有無、導入、版を言う文。ツールの名前は文に書かず、⟦ツール⟧ の所に、表 tool の名前を値(表 tool_phrase_value)で入れる。ツールが増えても変わっても、文は変えない
CREATE VIEW tool_phrase(phrase_key, text) AS VALUES ('見つからない', '⟦ツール⟧ が見つかりません');
-- 文に入れるツールの名前。表 tool にない名前は、外部キーが断る
CREATE TABLE tool_phrase_value (skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE, step_key TEXT NOT NULL, phrase_key TEXT NOT NULL CHECK (phrase_key = '見つからない'),
  tool TEXT NOT NULL REFERENCES tool(name) ON UPDATE CASCADE, PRIMARY KEY (skill, step_key, phrase_key, tool)) STRICT, WITHOUT ROWID;
CREATE INDEX tool_phrase_value_tool ON tool_phrase_value(tool);
-- 値のツールの名前を入れた、表示する文
CREATE VIEW tool_phrase_shown AS SELECT v.skill, v.step_key, v.tool, replace(p.text, '⟦ツール⟧', v.tool) AS text FROM tool_phrase_value v JOIN tool_phrase p ON p.phrase_key = v.phrase_key;
-- スキルが自分で持つ文の、表 tool の名前を ⟦ツール⟧ に置き換えた形。長い名前から順に置き換える。masked が同じ 2 つの文は、ツールだけが違う「同じ文」
CREATE VIEW tool_masked AS
WITH RECURSIVE t(n, name) AS (SELECT row_number() OVER (ORDER BY length(name) DESC, name), name FROM tool),
r(skill, step_key, seq, text, masked, n) AS (
  SELECT skill, step_key, seq, text, text AS masked, 0 FROM step_line_own WHERE kind IN ('文', '質問', '選択肢') AND text IS NOT NULL
    AND (instr(text, 'がない') > 0 OR instr(text, 'がありません') > 0 OR instr(text, '見つかりません') > 0 OR instr(text, 'の版') > 0 OR instr(text, 'インストール') > 0 OR instr(text, '導入') > 0)
  UNION ALL SELECT r.skill, r.step_key, r.seq, r.text, replace(r.masked, t.name, '⟦ツール⟧'), t.n FROM r JOIN t ON t.n = r.n + 1)
SELECT skill, step_key, seq, text, masked FROM r WHERE n = (SELECT count(*) FROM tool) AND instr(masked, '⟦ツール⟧') > 0;
-- ツールの名前の直後が、有無、導入、版を言う形の文は、止める。使う共通の step の名前を出す
CREATE VIEW tool_direct_hit(rule, skill, target) AS
WITH f(form, step_name) AS (VALUES
  ('⟦ツール⟧ が見つかりません', '前提ツールがあるかを探す'), ('⟦ツール⟧ がない', '前提ツールがあるかを探す'), ('⟦ツール⟧ がありません', '前提ツールがあるかを探す'), ('⟦ツール⟧ の版', '前提ツールがあるかを探す'),
  ('⟦ツール⟧ をインストール', '不足している前提ツールをインストールする'), ('⟦ツール⟧ を導入', '不足している前提ツールをインストールする'))
SELECT DISTINCT 'ツールの有無、導入、版を言う文に、ツールの名前を直に書いている。共通の step「' || f.step_name || '」を使う', m.skill, m.step_key || ': ' || m.text
FROM tool_masked m JOIN f ON instr(m.masked, f.form) > 0;
-- 章 99: スキルに要るのに、行がない表。もとの行がないと、その表から始まる決まりが 0 件になり、満たしたように見えるので、行がないこと自体を違反にする。新のスキルだけ(取り込みの終わりは、全部のスキルを新とみなす)
CREATE VIEW required_row_bad AS
SELECT '役割の行がないスキル' AS rule, x.skill AS skill, 'skill_role' AS target FROM skill_side x WHERE x.side = '新' AND NOT EXISTS (SELECT 1 FROM skill_role r WHERE r.skill = x.skill)
UNION ALL SELECT '値を作る文があるのに、受け渡す値の行がないスキル', x.skill, 'step_value' FROM skill_side x WHERE x.side = '新' AND NOT EXISTS (SELECT 1 FROM step_value v WHERE v.skill = x.skill)
 AND EXISTS (SELECT 1 FROM step_line_all l WHERE l.skill = x.skill AND l.kind = '文' AND (l.text GLOB '*を「*」にする。*' OR l.text GLOB '*を「*」(*)にする。*'))
UNION ALL SELECT '受け渡す値があるのに、使う step の行がないスキル', x.skill, 'step_value_use' FROM skill_side x WHERE x.side = '新' AND EXISTS (SELECT 1 FROM step_value v WHERE v.skill = x.skill) AND NOT EXISTS (SELECT 1 FROM step_value_use u WHERE u.skill = x.skill);
-- 規約に合わない所の全部。重複の決まりも、最後に登録した版にあったかを見ずに、今ある物の全部を出す(版の登録を止める。章 105)。対象は「場所: 中身の値」
CREATE VIEW violation AS
SELECT rule, skill, target FROM dup_hit
UNION ALL
SELECT rule, skill, target FROM tool_direct_hit
UNION ALL
SELECT rule, skill, target FROM work_hit
UNION ALL
SELECT rule, skill, target FROM sentence_op_hit
UNION ALL
SELECT rule, skill, target FROM sentence_unlisted
 UNION ALL
-- 必要な物の入れ方を伝えて止まる所と、理由の番号がない中止(止まる形.sql)
SELECT rule, skill, target FROM need_violation
UNION ALL
SELECT rule, skill, target FROM twice_violation
UNION ALL
-- 1. phase は、step を 1 つ以上持つ
SELECT 'step のない phase' AS rule, p.skill, p.phase_key AS target FROM phase p
 WHERE NOT EXISTS (SELECT 1 FROM step s WHERE s.skill = p.skill AND s.phase_key = p.phase_key)
UNION ALL
-- 2. phase と step の型の現役のスキルは、phase を 2 つ以上持つ(最初と最後は雛形が決める)
SELECT 'phase が 2 つ未満のスキル', s.name AS skill, s.name AS target FROM skill s
 WHERE s.form = 'phase と step' AND s.status = '現役' AND (SELECT count(*) FROM phase p WHERE p.skill = s.name) < 2
UNION ALL
-- 3. phase と step の型では、ユーザー確認の step は、質問を持つ(チェックポイントの型では、質問は段のスクリプトが出す)
SELECT 'ユーザー確認なのに質問がない step', s.skill, s.step_key FROM step s
 WHERE s.kind = 'ユーザー確認' AND (SELECT k.form FROM skill k WHERE k.name = s.skill) = 'phase と step' AND NOT EXISTS (SELECT 1 FROM step_question_all q WHERE q.skill = s.skill AND q.step_key = s.step_key)
UNION ALL
-- 4. 質問は、選択肢を 2 つ以上持つ
SELECT '選択肢が 2 つ未満の質問', q.skill, q.step_key FROM step_question_all q
 WHERE (SELECT count(*) FROM step_choice_all c WHERE c.skill = q.skill AND c.step_key = q.step_key) < 2
UNION ALL
-- 4a. 呼んだ元の step に戻る選択肢を持つ step は、ほかの step か全体の決まりの文が名指す(呼ぶ所がないと、戻る先がない)
SELECT DISTINCT '呼んだ元に戻る step を、どの文も呼ばない', c.skill, c.step_key FROM step_choice_all c
 WHERE c.target = '呼んだ元' AND NOT EXISTS (SELECT 1 FROM ref r WHERE r.skill = c.skill AND r.target = 'step' AND r.target_step_key = c.step_key
   AND (r.owner_step_key IS NULL OR r.owner_step_key <> c.step_key))
UNION ALL
-- 5. 終了コードで分かれる行き先の行は、「ほか」を持つ
SELECT '「ほか」のない行き先の行', r.skill, r.step_key || ' の ' || r.line_seq || ' 行目' FROM step_route_all r
 GROUP BY r.skill, r.step_key, r.line_seq HAVING sum(r.cond = 'ほか') = 0
UNION ALL
-- 6. 行き先の行が書く終了コードは、その step が実行するスクリプトのどれかが宣言している
SELECT 'スクリプトが宣言していない終了コード', r.skill, r.step_key || ' の終了コード ' || r.exit_code FROM step_route_all r
 WHERE r.cond = '終了コード'
   AND EXISTS (SELECT 1 FROM step_file_use u JOIN component_exit_code e ON e.component = u.component WHERE u.skill = r.skill AND u.step_key = r.step_key)
   AND NOT EXISTS (SELECT 1 FROM step_file_use u JOIN component_exit_code e ON e.component = u.component
                   WHERE u.skill = r.skill AND u.step_key = r.step_key AND e.code = r.exit_code)
UNION ALL
-- 7. 文の中の ⟦番号⟧ と表 ref の行は、1 対 1 で対応する(ref にあって、どの文にもない番号)
SELECT '文のどこにも出ない ref', r.skill, '⟦' || r.ref_no || '⟧' FROM ref r
 WHERE (r.skill, CAST(r.ref_no AS TEXT)) NOT IN (SELECT m.skill, m.mark FROM prose_mark m)
UNION ALL
-- 8. 部品は、どれかのスキルに割り当てられている
SELECT 'どのスキルにも割り当てられていない部品', coalesce(c.owner_skill, '(共通)'), c.name FROM component c
 WHERE NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.component = c.name)
   AND NOT EXISTS (SELECT 1 FROM sf_common_file m WHERE m.component = c.name)  -- 共通のファイルの部品は、表 sf_common_file が持つ(使われない物は、決まり「どのスキルも使わない共通のファイル」が出す)
UNION ALL
-- 9. 共通の部品は、2 本以上のスキルが使う
SELECT '1 本のスキルしか使わない共通の部品', min(f.skill), c.name FROM component c JOIN skill_file f ON f.component = c.name
 WHERE c.owner_skill IS NULL GROUP BY c.name HAVING count(DISTINCT f.skill) < 2
UNION ALL
-- 10. 部品が読む部品は、同じスキルに割り当てられている
SELECT '読む相手の部品が、そのスキルにない', f.skill, f.path || ' → ' || n.needed FROM skill_file f JOIN component_need n ON n.component = f.component AND n.needed IS NOT NULL
 WHERE NOT EXISTS (SELECT 1 FROM skill_file g WHERE g.skill = f.skill AND (g.component = n.needed
   -- 同じパスに、そのスキルの版を持つときは、読む相手はある(相対パスの import は、その版を読む)
   OR g.path = (SELECT substr(n.needed, length(coalesce(c.owner_skill, 'shared')) + 2) FROM component c WHERE c.name = n.needed)))
UNION ALL
-- 11. スクリプトは、頭に「目的:」を持つ。scripts/tests/ の下のフォルダの中のファイル(テストが読む見本)は、見ない。
-- 規約集 skill-writing-rule の規則 9-1 が頭の 5 行を求めるのは、scripts/ と scripts/tests/ の直下のスクリプトである
SELECT '目的のないスクリプト', f.skill, f.path FROM skill_file f JOIN component c ON c.name = f.component
 WHERE f.path GLOB 'scripts/*' AND (f.path GLOB '*.mjs' OR f.path GLOB '*.js' OR f.path GLOB '*.cjs') AND f.path NOT GLOB '*/fixtures/*' AND f.path NOT GLOB 'scripts/tests/*/*' AND c.purpose IS NULL
UNION ALL
-- 13. 雛形の型のスキルは SKILL.md を組み立て、そのほかの形のスキルは SKILL.md を部品として持つ
SELECT 'SKILL.md の持ち方が形と合わない', s.name, coalesce(f.source, 'SKILL.md がない') FROM skill s
 LEFT JOIN skill_file f ON f.skill = s.name AND f.path = 'SKILL.md'
 WHERE s.status = '現役' AND coalesce(f.source, '') <> CASE s.form WHEN 'そのほか' THEN '部品' ELSE '組み立て' END
UNION ALL
-- 15. 最終出力の表は、ユーザーへの完了の報告の行を持つ
SELECT 'ユーザーへの完了の報告がない最終出力の表', s.name AS skill, s.name AS target FROM skill s
 WHERE s.form = 'phase と step' AND s.status = '現役'
   AND NOT EXISTS (SELECT 1 FROM skill_output o WHERE o.skill = s.name AND o.kind = 'チャットへの表示' AND o.kind_detail = 'ユーザーへの完了の報告')
UNION ALL
-- 16. 章「できないこと」は、「扱わない依頼」と「扱えない入力」の行を持つ
SELECT 'できないことに、決まった 2 行がない', s.name, x.label FROM skill s, (SELECT '扱わない依頼: ' AS label UNION ALL SELECT '扱えない入力: ') x
 WHERE s.form <> 'そのほか' AND s.status = '現役'
   AND NOT EXISTS (SELECT 1 FROM skill_bullet_v b WHERE b.skill = s.name AND b.section = 'できないこと' AND b.depth = 0 AND substr(b.text, 1, length(x.label)) = x.label)
UNION ALL
-- 17. 専用の部品の名前は、持ち主のスキルの名前で始まる
SELECT '専用の部品の名前が、持ち主の名前で始まらない', c.owner_skill, c.name FROM component c
 WHERE c.owner_skill IS NOT NULL AND substr(c.name, 1, length(c.owner_skill) + 1) <> c.owner_skill || '/'
UNION ALL
-- 18. スキルは、自分を必ず使うスキルを、必ず使わない(依存の輪がない)
SELECT 'スキルの依存の輪', a.skill AS skill, a.skill AS target FROM skill_need_all a WHERE a.skill = a.needed
UNION ALL
-- 19. チェックポイントの型の現役のスキルは、チェックポイントを 1 つ以上持つ
SELECT 'チェックポイントのないスキル', s.name AS skill, s.name AS target FROM skill s
 WHERE s.form = 'チェックポイント' AND s.status = '現役' AND NOT EXISTS (SELECT 1 FROM checkpoint c WHERE c.skill = s.name)
UNION ALL
-- 20. チェックポイントは、確かめる段を 1 つ以上持つ
SELECT '確かめる段のないチェックポイント', c.skill, c.checkpoint_key FROM checkpoint c
 WHERE NOT EXISTS (SELECT 1 FROM checkpoint_stage x WHERE x.skill = c.skill AND x.checkpoint_key = c.checkpoint_key)
UNION ALL
-- 21. チェックポイントの型のスキルは、章「進め方」に当たる phase を 1 つだけ持つ
SELECT '進め方の phase が 1 つでないスキル', s.name AS skill, s.name AS target FROM skill s
 WHERE s.form = 'チェックポイント' AND s.status = '現役' AND (SELECT count(*) FROM phase p WHERE p.skill = s.name) <> 1
UNION ALL
-- 24. 部品の中身の参照記号が指す step とファイルは、その部品を割り当てたどのスキルにもある
SELECT '部品の中身が指す先が、割り当てたスキルにない', f.skill, f.path || ' の中の ' || r.target || ' ' || r.key FROM component_ref r JOIN skill_file f ON f.component = r.component
 WHERE (r.target = 'step' AND NOT EXISTS (SELECT 1 FROM step s WHERE s.skill = f.skill AND s.step_key = r.key))
    OR (r.target IN ('ファイル', 'ファイルの名前') AND NOT EXISTS (SELECT 1 FROM skill_file g WHERE g.skill = f.skill AND g.path = r.key))
UNION ALL
-- 25. 表 component_ref の行が指す先は、部品の中身に参照記号として書いてある(中身を直したのに、一覧を作り直していない部品)
SELECT '中身のどこにも出ない component_ref', coalesce(p.owner_skill, '(共通)'), p.name || ' の ' || r.target || ' ' || r.key FROM component_ref r JOIN component p ON p.name = r.component JOIN content_body c ON c.hash = p.hash
 WHERE (r.target <> '共通のファイル' AND instr(CAST(c.body AS TEXT), '⟦' || CASE r.target WHEN 'step' THEN 'step' WHEN 'ファイル' THEN 'file' ELSE 'name' END || ':' || r.key || '⟧') = 0)
    OR (r.target = '共通のファイル' AND instr(CAST(c.body AS TEXT), '共通/' || r.key) = 0)  -- 共通のファイルは、参照記号でなく、字「共通/<パス>」で名指す
UNION ALL
-- 26. 構成.md の表「使用するスクリプト」は、テストと題材を除く scripts/ のスクリプトの全部を持つ(表を持つスキルだけ)
SELECT '使用するスクリプトの表にないスクリプト', f.skill, f.path FROM skill_file f
 WHERE f.path GLOB 'scripts/*' AND f.path NOT GLOB 'scripts/tests/*' AND (f.path GLOB '*.mjs' OR f.path GLOB '*.js' OR f.path GLOB '*.cjs')
   AND EXISTS (SELECT 1 FROM skill_script_note n WHERE n.skill = f.skill)
   AND NOT EXISTS (SELECT 1 FROM skill_script_note n WHERE n.skill = f.skill AND n.path = f.path)
UNION ALL
-- 27. 中身の値を持つテストの検査は、テストだけが持つ数の行を持つ(中身の値を持たない古い履歴 243 件は、数を持たない)
SELECT 'テストの数のないテストの検査', c.skill, c.ran_at FROM sf_check c
 WHERE c.kind = 'テスト' AND c.content_hash IS NOT NULL AND NOT EXISTS (SELECT 1 FROM sf_check_test t WHERE t.skill = c.skill AND t.ran_at = c.ran_at)
UNION ALL
-- 28. 不合格の検査は、指摘の行を 1 つ以上持つ
SELECT '指摘の行のない不合格の検査', c.skill, c.ran_at || ' ' || c.kind FROM sf_check c
 WHERE c.result = '不合格' AND NOT EXISTS (SELECT 1 FROM sf_check_problem p WHERE p.skill = c.skill AND p.ran_at = c.ran_at AND p.kind = c.kind)
UNION ALL
-- 28-2. 指摘の行を持つ不合格の検査は、指摘の行の数が、不合格の件と、判定できない件の合計と同じ
SELECT '指摘の行の数が、件数と違う検査', c.skill, c.ran_at || ' ' || c.kind || ': 件数 ' || (c.failed + c.undecided) || '、指摘の行 ' || count(*) FROM sf_check c
  JOIN sf_check_problem p ON p.skill = c.skill AND p.ran_at = c.ran_at AND p.kind = c.kind GROUP BY c.skill, c.ran_at, c.kind HAVING count(*) <> c.failed + c.undecided
UNION ALL
-- 29. 文の中の ⟦番号⟧ は、表 ref の行を持つ(決まり 7 の逆の向き)
SELECT 'ref の行のない ⟦番号⟧', m.skill, '⟦' || m.mark || '⟧' FROM prose_mark m
 WHERE m.mark GLOB '*[^0-9]*' OR m.mark = '' OR NOT EXISTS (SELECT 1 FROM ref r WHERE r.skill = m.skill AND r.ref_no = CAST(m.mark AS INTEGER))
UNION ALL
-- 30. 部品の中身の参照記号は、表 component_ref の行を持つ(決まり 25 の逆の向き)
SELECT 'component_ref の行のない参照記号', coalesce(m.owner_skill, '(共通)'), m.component || ' の ⟦' || m.mark || '⟧' FROM component_mark m
 WHERE NOT EXISTS (SELECT 1 FROM component_ref r WHERE r.component = m.component
   AND m.mark = CASE r.target WHEN 'step' THEN 'step' WHEN 'ファイル' THEN 'file' ELSE 'name' END || ':' || r.key)
UNION ALL
-- 31. 中身は、どれかの部品が指す
SELECT 'どの部品も指さない中身', '(共通)', c.hash FROM content c WHERE NOT EXISTS (SELECT 1 FROM component p WHERE p.hash = c.hash) AND NOT EXISTS (SELECT 1 FROM legacy_file l WHERE l.hash = c.hash)
UNION ALL
-- 32. 必ず要る種類のファイルを持つ(決まり 14 の 流れ.md と、決まり 22 の scripts/run.mjs は、この決まりに移した)
SELECT '必ず要るファイルがない', m.skill, m.kind || '(' || m.cond || ')' FROM skill_file_missing m
UNION ALL
-- 33. 持たなくてよい理由を書いた種類のファイルを、持っていない(理由が、古くなっていない)
SELECT '持たなくてよい理由があるのに、ファイルがある', w.skill, w.kind FROM skill_file_waiver w
 WHERE EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = w.skill AND f.kind = w.kind)
UNION ALL
-- 34. phase と step の型のスキルごとのツールは、使う step を 1 つ以上持つ(列「実行する step」を文で持つ行は、その文が step を挙げる)
SELECT '使う step のないスキルごとのツール', t.skill, t.tool FROM skill_tool t
 WHERE t.class = 'スキルごとのツール' AND t.form = 'phase と step' AND t.steps_text IS NULL AND NOT EXISTS (SELECT 1 FROM skill_tool_step x WHERE x.skill = t.skill AND x.tool = t.tool)
UNION ALL
-- 35. 前提のツールは、3 つの OS の入れ方を持つ
SELECT '入れ方のない前提のツール', '(共通)', t.name || ' ' || o.os FROM tool t, (SELECT 'macOS' AS os UNION ALL SELECT 'Linux' UNION ALL SELECT 'Windows') o
 WHERE t.class = '前提' AND EXISTS (SELECT 1 FROM skill_tool u WHERE u.tool = t.name) AND NOT EXISTS (SELECT 1 FROM tool_host h WHERE h.tool = t.name AND h.os = o.os)
UNION ALL
-- 36〜38. 繰り返し、やり直し、委任の step は、種別ごとの決まった行を持つ
SELECT '決まった行のない繰り返し', s.skill, s.step_key FROM step s WHERE s.kind = '繰り返し' AND NOT EXISTS (SELECT 1 FROM step_loop l WHERE l.skill = s.skill AND l.step_key = s.step_key)
UNION ALL
SELECT '決まった行のないやり直し', s.skill, s.step_key FROM step s WHERE s.kind = 'やり直し' AND (NOT EXISTS (SELECT 1 FROM step_retry l WHERE l.skill = s.skill AND l.step_key = s.step_key) OR NOT EXISTS (SELECT 1 FROM step_retry_back b WHERE b.skill = s.skill AND b.step_key = s.step_key))
UNION ALL
SELECT '決まった行のない委任', s.skill, s.step_key FROM step s WHERE s.kind = '委任' AND NOT EXISTS (SELECT 1 FROM step_delegate l WHERE l.skill = s.skill AND l.step_key = s.step_key)
UNION ALL
-- 共有のプログラムは、共有の側のテストの、一番新しい結果が不合格のときに断る
SELECT b.why, b.skill, b.path FROM shared_program_bad b
UNION ALL
-- 39. scripts/ の直下のスクリプトは、対になるテストを持つ
SELECT 'テストのないスクリプト', f.skill, f.path FROM skill_file f
 WHERE (SELECT k.form FROM skill k WHERE k.name = f.skill) <> 'そのほか' AND f.path GLOB 'scripts/*.mjs' AND f.path NOT GLOB 'scripts/*/*'
   AND NOT EXISTS (SELECT 1 FROM skill_file t WHERE t.skill = f.skill AND t.path = 'scripts/tests/' || substr(f.path, 9, length(f.path) - 12) || '.test.mjs')
   AND NOT EXISTS (SELECT 1 FROM sf_common_test t WHERE t.skill = f.skill AND t.name = 'scripts/tests/' || substr(f.path, 9, length(f.path) - 12) || '.test.mjs')
UNION ALL
-- 39 の、.js と .cjs の分。テストの名前の終わりは、.test.js、.test.mjs、.test.cjs のどれか
SELECT 'テストのないスクリプト', f.skill, f.path FROM skill_file f
 WHERE (SELECT k.form FROM skill k WHERE k.name = f.skill) <> 'そのほか' AND (f.path GLOB 'scripts/*.js' OR f.path GLOB 'scripts/*.cjs') AND f.path NOT GLOB 'scripts/*/*'
   AND NOT EXISTS (SELECT 1 FROM skill_file t, json_each('[".test.js", ".test.mjs", ".test.cjs"]') e WHERE t.skill = f.skill AND t.path = 'scripts/tests/' || replace(replace(substr(f.path, 9) || '|', '.cjs|', ''), '.js|', '') || e.value)
   AND NOT EXISTS (SELECT 1 FROM sf_common_test t, json_each('[".test.js", ".test.mjs", ".test.cjs"]') e WHERE t.skill = f.skill AND t.name = 'scripts/tests/' || replace(replace(substr(f.path, 9) || '|', '.cjs|', ''), '.js|', '') || e.value)
UNION ALL
-- 一時フォルダを作るテストは、消すコードを持つ
SELECT '一時フォルダを消さないテスト', f.skill, f.path FROM skill_file f JOIN component c ON c.name = f.component JOIN content_body b ON b.hash = c.hash
 WHERE (SELECT k.form FROM skill k WHERE k.name = f.skill) <> 'そのほか' AND f.path GLOB 'scripts/tests/*' AND f.path NOT GLOB 'scripts/tests/*/*'
   AND CAST(b.body AS TEXT) GLOB '*mkdtemp*' AND CAST(b.body AS TEXT) NOT GLOB '*rmSync*' AND CAST(b.body AS TEXT) NOT GLOB '*[^a-zA-Z0-9_]rm(*'
UNION ALL
-- 40 の、.js と .cjs の分。表 component_head は .mjs だけを持つので、中身で見る
SELECT '頭の 5 行のないスクリプト', f.skill, f.path FROM skill_file f JOIN component c ON c.name = f.component JOIN content_body b ON b.hash = c.hash
 WHERE (SELECT k.form FROM skill k WHERE k.name = f.skill) <> 'そのほか' AND (f.path GLOB 'scripts/*.js' OR f.path GLOB 'scripts/*.cjs') AND f.path NOT GLOB 'scripts/*/*/*'
   AND NOT CAST(b.body AS TEXT) GLOB '#!*' || char(10) || '// 目的: *' || char(10) || '// 引数: *' || char(10) || '// 読むもの: *' || char(10) || '// 書くもの: *' || char(10) || '// 終了コード: *'
UNION ALL
-- 40. スクリプトは、頭の 5 行を持つ
SELECT '頭の 5 行のないスクリプト', f.skill, f.path FROM skill_file f
 WHERE (SELECT k.form FROM skill k WHERE k.name = f.skill) <> 'そのほか' AND f.path GLOB 'scripts/*.mjs' AND f.path NOT GLOB 'scripts/*/*/*' AND NOT EXISTS (SELECT 1 FROM component_head h WHERE h.component = f.component)
UNION ALL
-- 41〜43、45. リファレンスの決まり
SELECT '目次のない、100 行を超えるリファレンス', f.skill, f.path FROM skill_file f JOIN component c ON c.name = f.component JOIN content_fact x ON x.hash = c.hash
 WHERE (SELECT k.form FROM skill k WHERE k.name = f.skill) <> 'そのほか' AND f.path GLOB 'references/*.md' AND x.lines > 101 AND x.has_toc = 0
UNION ALL
-- 目次の章は、「## 目次」を除くすべての「## 」の見出しの文を持つ。中身は、ファイルの名前を ⟦name:…⟧ で持つことがあるので、見出しも目次も、同じ中身の行で比べる
SELECT '見出しが目次にないリファレンス', x.skill, x.path || ' の「' || l.value || '」'
FROM (SELECT f.skill, f.path, substr(b.t, instr(b.t, '## 目次')) AS t FROM skill_file f JOIN component c ON c.name = f.component JOIN content_fact k ON k.hash = c.hash AND k.has_toc = 1 JOIN (SELECT hash, replace(CAST(body AS TEXT), char(92), '/') AS t FROM content_body) b ON b.hash = c.hash
      WHERE (SELECT k.form FROM skill k WHERE k.name = f.skill) <> 'そのほか' AND f.path GLOB 'references/*.md') x
 JOIN json_each('[' || replace(json_quote(x.t), char(92) || 'n', '","') || ']') l
 WHERE l.value GLOB '## *' AND l.value <> '## 目次' AND instr(substr(x.t, 1, instr(substr(x.t, 6), char(10) || '## ') + 6), char(10) || '- ' || substr(l.value, 4) || char(10)) = 0
   -- コードの塊の中の「## 」は、見出しではない(前にある ``` の行の数が奇数)
   AND (SELECT count(*) FROM json_each('[' || replace(json_quote(x.t), char(92) || 'n', '","') || ']') p WHERE p.key < l.key AND p.value GLOB '```*') % 2 = 0
UNION ALL
SELECT '100 行に満たない、外に出した資料', r.skill, r.path FROM skill_reference r JOIN sf_ref_component f ON f.skill = r.skill AND f.path = r.path JOIN component c ON c.name = f.component JOIN content_fact x ON x.hash = c.hash
 WHERE r.reason IN ('読まない実行がある資料', '真似る完成例') AND x.lines < 100 GROUP BY r.skill, r.path
UNION ALL
SELECT 'どの step も読まないリファレンス', f.skill, f.path FROM skill_file f
 WHERE (SELECT k.form FROM skill k WHERE k.name = f.skill) <> 'そのほか' AND f.path GLOB 'references/*.md' AND EXISTS (SELECT 1 FROM skill_reference r WHERE r.skill = f.skill) AND NOT EXISTS (SELECT 1 FROM skill_reference r WHERE r.skill = f.skill AND r.path = f.path)
UNION ALL
-- 表の行はあるが、読む step の行がない。使う step が「すべて」の行は、step を選ばないので当てない。「なし(<物> が読む)」の行は、refuse_rule の skip で、断らずに一覧に出す
SELECT 'step に結び付かないリファレンス', r.skill, r.path || ' | ' || r.steps FROM skill_reference r
 WHERE r.steps NOT GLOB 'すべて*' AND NOT EXISTS (SELECT 1 FROM reference_use u WHERE u.skill = r.skill AND u.seq = r.seq)
UNION ALL
SELECT '1 本で 2 つの理由を持つリファレンス', skill, path FROM skill_reference GROUP BY skill, path HAVING count(DISTINCT reason) > 1
UNION ALL
-- 44. 中間成果物は、作る step と、消す step を持つ
SELECT '消す step のない中間成果物', a.skill, a.name FROM skill_artifact a WHERE NOT EXISTS (SELECT 1 FROM artifact_step x WHERE x.skill = a.skill AND x.name = a.name AND x.act = '消す')
UNION ALL
SELECT '作る step のない中間成果物', a.skill, a.name FROM skill_artifact a WHERE NOT EXISTS (SELECT 1 FROM artifact_step x WHERE x.skill = a.skill AND x.name = a.name AND x.act = '作る')
UNION ALL
-- 最終出力のファイルとフォルダは、作る step を持つ。雛形 3-1 が 1 行で書いてよいとする作業用のフォルダ、ツールのフォルダ、前からある置き場と、見分け方が書き手に別のスキルの名前を書く行は当てない(ビュー purpose_bad の「作る step のない出力」が、一覧に出す)
SELECT '作る step のない最終出力', o.skill, o.name FROM skill_output o
 WHERE o.kind IN ('ファイル', 'フォルダ') AND NOT EXISTS (SELECT 1 FROM output_step w WHERE w.skill = o.skill AND w.output = o.name)
   AND NOT (o.kind = 'フォルダ' AND (o.name = 'ツールのフォルダ' OR instr(o.how, '(別のスキルを動かす作業用のフォルダ)') > 0 OR instr(o.how, '(既にあるファイルと並べて書く)') > 0))
   -- 書き手の名前は、見分け方の、最初の「 が」の前の「(<英小文字とハイフンの名前>」。1 本だけを取り込むときも同じ答えになるように、表 skill は見ない
   AND NOT (instr(o.how, ' が') > 0 AND rtrim(substr(o.how, 1, instr(o.how, ' が') - 1), 'abcdefghijklmnopqrstuvwxyz0123456789-') GLOB '*('
     AND substr(o.how, 1, instr(o.how, ' が') - 1) GLOB '*(*[a-z]-[a-z]*' AND substr(o.how, 1, instr(o.how, ' が') - 1) NOT GLOB '*(' || o.skill)
UNION ALL
-- 46. 章「使い方の例」は、依頼の文の例を持つ
SELECT '依頼の文の例のない、使い方の例', k.name AS skill, k.name AS target FROM skill k
 WHERE k.form = 'phase と step' AND k.status = '現役' AND NOT EXISTS (SELECT 1 FROM skill_text_v t WHERE t.skill = k.name AND t.section = '使い方の例' AND t.text LIKE '%依頼の文の例:%')
UNION ALL
-- 47〜52. 行を入れるときにトリガーが止める決まり。旧のスキルは、止めずに取り込むので、ここに出る
SELECT '名前の最初の語が、決めた語の一覧にない', k.name, substr(k.name, 1, instr(k.name, '-') - 1) FROM skill k
 WHERE k.form <> 'そのほか' AND NOT EXISTS (SELECT 1 FROM skill_verb v WHERE v.verb = substr(k.name, 1, instr(k.name, '-') - 1))
UNION ALL
SELECT '何の物か分からない名前', k.skill, k.name AS target FROM sf_skill_name k WHERE EXISTS (SELECT 1 FROM ng_name n WHERE n.word = substr(k.name, instr(k.name, '-') + 1))
UNION ALL
SELECT '書かないと決めた語(' || n.why || ')', p.skill, substr(p.text, 1, 60) FROM prose p JOIN ng_text n ON p.text GLOB n.pattern GROUP BY p.skill, n.why, substr(p.text, 1, 60)
UNION ALL
SELECT '5 つ以上の選択肢', c.skill, c.step_key FROM step_choice_all c GROUP BY c.skill, c.step_key HAVING count(*) > 4
UNION ALL
SELECT '決めた置き場にないファイル', f.skill, f.path FROM skill_file f WHERE (SELECT k.form FROM skill k WHERE k.name = f.skill) <> 'そのほか' AND f.kind = 'そのほか'
UNION ALL
-- 木の図にない置き場。assets/ の下のフォルダは 手順の進め方/ と guide/ だけ、references/ は .md と形のファイルとつながりの一覧と決まりの .sql だけ、samples/ は .txt と .html だけ
SELECT '決めた置き場にないファイル', f.skill, f.path FROM skill_file f
 WHERE (SELECT k.form FROM skill k WHERE k.name = f.skill) <> 'そのほか' AND (
   (f.path GLOB 'assets/*/*' AND f.path NOT GLOB 'assets/guide/*' AND f.path NOT GLOB 'assets/手順の進め方/*.md')
   OR (f.path GLOB 'assets/guide/*' AND f.path NOT IN ('assets/guide/構成.md', 'assets/guide/認定.json'))
   OR (f.path GLOB 'references/*' AND f.path NOT GLOB '*.md' AND f.path NOT GLOB '*.schema.json' AND f.path NOT GLOB '*.つながり.json' AND f.path NOT GLOB '*.sql')
   OR (f.path GLOB 'samples/*' AND f.path NOT GLOB '*.txt' AND f.path NOT GLOB '*.html'))
UNION ALL
SELECT '見本の表にない見本', f.skill, f.path FROM skill_file f
 WHERE (SELECT k.form FROM skill k WHERE k.name = f.skill) <> 'そのほか' AND f.path GLOB 'samples/*' AND NOT EXISTS (SELECT 1 FROM skill_sample s WHERE s.skill = f.skill AND s.path = f.path)
UNION ALL
-- 番号のある step を指す行き先は、登録のときに step のキーに変わる。番号の字のまま残る行き先は、その番号の step がない
SELECT '行き先の番号の step がない', l.skill, l.step_key || ': ' || substr(l.text, max(1, instr(l.text, '→ step ')), 40) FROM step_line_all l WHERE l.text GLOB '*→ step [0-9]*'
UNION ALL
SELECT '書かないと決めた語(description の語)', k.name, w.value FROM skill k, json_each('["あなた", "私", "いろいろ", "様々", "活用", "促進", "シナジー", "パラダイム"]') w WHERE k.form <> 'そのほか' AND instr(k.description, w.value) > 0
UNION ALL
SELECT 'リファレンスにない章', r.skill, r.path || ' の章「' || r.chapter || '」' FROM skill_reference r
 WHERE r.chapter NOT GLOB 'なし*' AND NOT EXISTS (SELECT 1 FROM sf_ref_component f JOIN reference_chapter c ON c.component = f.component WHERE f.skill = r.skill AND f.path = r.path AND c.title = r.chapter)
UNION ALL
-- 23. phase と step の型の step は、前の step から続けて来るか、ほかの step の行き先か文が指す(どこからも来られない step がない)。
--     前の step の最後の行が、行き先か選択肢の行のときは、前の step から続けて来ないとみなす
SELECT 'どの step からも来られない step', n.skill, n.step_key
FROM (SELECT skill, step_key, lag(step_key) OVER (PARTITION BY skill ORDER BY phase_no, step_no) AS prev FROM step_number) n
 WHERE n.prev IS NOT NULL AND (SELECT k.form FROM skill k WHERE k.name = n.skill) = 'phase と step'
   AND NOT EXISTS (SELECT 1 FROM step_edge e WHERE e.skill = n.skill AND e.to_step = n.step_key AND e.from_step <> n.step_key)
   AND (SELECT l.kind FROM step_line_all l WHERE l.skill = n.skill AND l.step_key = n.prev ORDER BY l.seq DESC LIMIT 1) IN ('行き先', '選択肢')
   AND NOT EXISTS (SELECT 1 FROM step_route_all r WHERE r.skill = n.skill AND r.step_key = n.prev AND r.target = '次の行'
                   AND r.line_seq = (SELECT max(l.seq) FROM step_line_all l WHERE l.skill = n.skill AND l.step_key = n.prev))
UNION ALL
-- 53. 外のページの URL は、最後に開いた結果が、切れていない(確かめていない URL と、30 日より前に確かめた URL は、ビュー evidence_gap に出る)
SELECT '切れているリンク', b.skill, b.url FROM url_bad b WHERE b.why = '切れている'
UNION ALL
-- 54. スクリプトの中の参照は、そのスクリプトを使うスキルの step かファイルを指す
SELECT 'スクリプトの中の、切れた参照', b.skill, b.component || ' → ' || b.target || ' ' || b.key FROM component_ref_bad b
UNION ALL
-- 54a. assets/guide/構成.md の表の行は、見出しの列の数を持つ
SELECT '構成.md の表の行に、列が欠けている', n.skill, n.path FROM skill_script_note n WHERE n.short = 1
UNION ALL
-- 55. スクリプトを使う step は、「ほか」の行き先(想定外の終了コードの行き先)を持つ
SELECT DISTINCT 'スクリプトを使う step に、「ほか」の行き先がない', u.skill, u.step_key FROM script_use u
 WHERE NOT EXISTS (SELECT 1 FROM step_route_all r WHERE r.skill = u.skill AND r.step_key = u.step_key AND r.cond = 'ほか')
UNION ALL
-- 56. AI の step は、判断の問い、結果の形、読む基準を持つ(依頼を読み取る step を除く)
SELECT 'AI の step に、問い・結果の形・読む基準のどれかがない', s.skill, s.step_key FROM step s
 WHERE s.kind = 'AI' AND s.name <> '依頼を読み取る'
   -- 規則 5-4 の対象は、入力のファイルか前の step が書いたファイルを読んで、受け渡す値を出す step。値を見て進む道だけを選ぶ step(動作が「進む道の選択」)は、対象でない
   AND NOT EXISTS (SELECT 1 FROM sf_step_action t WHERE t.skill = s.skill AND t.step_key = s.step_key AND t.action = '進む道の選択')
   -- 規則 5-4 が求める行は、リファレンスを全文読む行と、結果を確かめるスクリプトを実行する行。結果の形の行か、確かめるスクリプトのどちらかがあればよい
   AND NOT (EXISTS (SELECT 1 FROM reference_use j WHERE j.skill = s.skill AND j.step_key = s.step_key)
        AND (EXISTS (SELECT 1 FROM step_result j WHERE j.skill = s.skill AND j.step_key = s.step_key) OR EXISTS (SELECT 1 FROM script_use j WHERE j.skill = s.skill AND j.step_key = s.step_key)))
UNION ALL
-- 上の決まりのうち、DB の行(問いの行、結果の形の行)だけが足りない物。規約の原文は、行を求めていないので、一覧に出すだけ
SELECT 'AI の step に、問いの行か結果の形の行がない', s.skill, s.step_key FROM step s
 WHERE s.kind = 'AI' AND s.name <> '依頼を読み取る'
   AND NOT (EXISTS (SELECT 1 FROM judge_question j WHERE j.skill = s.skill AND j.step_key = s.step_key) AND EXISTS (SELECT 1 FROM step_result j WHERE j.skill = s.skill AND j.step_key = s.step_key))
UNION ALL
-- 57. 40 字以上の同じ文は、1 か所だけに書く(雛形が決めた文は、表 shared_text に登録する)
SELECT DISTINCT '同じ長い文が、2 か所以上にある', l.skill, l.step_key || ': ' || substr(v.text, 1, 40) FROM step_line_ref_all l
 JOIN text_body b ON b.id = l.text_id JOIN step_line_all v ON v.skill = l.skill AND v.step_key = l.step_key AND v.seq = l.seq
 WHERE l.kind = '文' AND b.may_share = 0 AND length(b.body) + coalesce((SELECT sum(length(j.value)) FROM json_each(l.marks) j), 0) >= 40
   AND EXISTS (SELECT 1 FROM step_line_ref_all o WHERE o.text_id = l.text_id AND o.marks IS l.marks AND o.kind = '文' AND (o.skill <> l.skill OR o.step_key <> l.step_key OR o.seq <> l.seq)
     -- 同じ共通の step の、同じ行は、1 か所に書いた文(共通の step を選んだだけのスキルを、止めない)
     AND NOT (o.seq = l.seq AND EXISTS (SELECT 1 FROM step_common a JOIN step_common c ON c.common_key = a.common_key WHERE a.skill = l.skill AND a.step_key = l.step_key AND c.skill = o.skill AND c.step_key = o.step_key))
     -- 値の名前(⟦フォルダ名⟧ など)を持つ文は、値を入れたあとの文で比べる(値が違えば、違う文)
     AND (b.body NOT GLOB '*⟦[^⟧]*' OR v.text = (SELECT w.text FROM step_line_all w WHERE w.skill = o.skill AND w.step_key = o.step_key AND w.seq = o.seq)))
UNION ALL
-- スクリプトのパスを持つ 3 つの表の行は、スキルの中のファイルか、共通のファイルの、どちらか片方を指す
SELECT '指す先のスクリプトが、スキルの中にも、共通のフォルダにもない', x.skill, x.tbl || ' → ' || x.path FROM sf_script_pointer x
 WHERE NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = x.skill AND f.path = x.path) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = x.path)
UNION ALL
SELECT '同じパスのファイルが、スキルの中と、共通のフォルダの両方にある', f.skill, f.path FROM skill_file f JOIN sf_common_file c ON c.path = f.path
 WHERE c.path NOT GLOB 'scripts/tests/*'  -- テストは、下の行がスキルごとに見る
UNION ALL
-- 共通のテストを使うスキルが、同じ名前のテストを、自分の中にも持つ
SELECT '同じパスのファイルが、スキルの中と、共通のフォルダの両方にある', f.skill, f.path FROM skill_file f JOIN sf_common_test t ON t.skill = f.skill AND t.name = f.path
UNION ALL
-- 共通のファイルが使うツールは、その共通のファイルを使うスキルの、前提ツールにある(スキルの中のファイルは、表 skill_file_tool の外部キーが守る)
SELECT '共通のファイルが使うツールが、前提ツールにない', u.skill, u.path || ' → ' || t.tool FROM sf_skill_common u JOIN component_tool t ON t.component = u.component
 WHERE NOT EXISTS (SELECT 1 FROM skill_tool k WHERE k.skill = u.skill AND k.tool = t.tool)
UNION ALL
-- どのスキルも使わない共通のファイルは、置かない
SELECT 'どのスキルも使わない共通のファイル', '(共通)', u.path FROM sf_common_unused u
UNION ALL
-- 配る物は、配らないファイル(テスト)を使わない。配る書き出しと zip には、テストのファイルがないので、使うと、配った先で壊れる
SELECT '配る物が、配らないファイルを使うか名指す', f.skill, f.path || ' → ' || g.path FROM sf_dist_file f CROSS JOIN component_need n ON n.component = f.component CROSS JOIN skill_file g ON g.skill = f.skill AND g.component = n.needed
 WHERE (g.skill, g.path) NOT IN (SELECT x.skill, x.path FROM sf_dist_file x) AND (g.skill, g.component) NOT IN (SELECT x.skill, x.component FROM sf_dist_file x WHERE x.component IS NOT NULL)  -- 同じ部品を、配るファイルとしても持つとき(題材を、本体の側に写したとき)は、出さない
UNION ALL
-- パスの全部を書いた所(参照記号の種類が「ファイル」)と、名前だけを書いた所のうち、テストのフォルダの直下のファイルの名前で、配るファイルに同じ名前がない所を見る。
-- 名前だけで、テストの題材のフォルダの奥のファイルと同じ名前の所(users.mjs、package.json など)は、使う人のプロジェクトのファイルを指す文と見分けられないので、見ない
SELECT '配る物が、配らないファイルを使うか名指す', f.skill, f.path || ' → ' || g.path FROM sf_dist_file f JOIN component_ref r ON r.component = f.component
 JOIN skill_file g ON g.skill = f.skill AND ((r.target = 'ファイル' AND g.path = r.key) OR (r.target = 'ファイルの名前' AND g.path = 'scripts/tests/' || r.key AND NOT EXISTS (SELECT 1 FROM sf_dist_file y WHERE y.skill = f.skill AND (y.path = r.key OR y.path GLOB '*/' || r.key))))
 WHERE NOT EXISTS (SELECT 1 FROM sf_dist_file x WHERE x.skill = g.skill AND (x.path = g.path OR x.component = g.component))
 AND NOT (g.kind = '見本を作るスクリプト' AND EXISTS (SELECT 1 FROM sf_old_skill o WHERE o.skill = f.skill))  -- 旧から取り込んだスキルの文書は、見本を作るスクリプトを名指す行を、まだ持つ(文書を直すまで、見ない)
UNION ALL
-- 配る md と見本(案内は、見本を中に写す)の中に、配らない種類のフォルダ(scripts/tests/)の字が残っている所(フォルダを名指す文。ファイルを名指す所は、参照記号になるので、上の決まりが見る)
SELECT '配る物が、配らないファイルを使うか名指す', f.skill, f.path || ' → ' || replace(k.pattern, '*', '') FROM sf_dist_file f JOIN component c ON c.name = f.component JOIN content_body t ON t.hash = c.hash JOIN file_kind k ON k.dist = 0
 WHERE (f.path GLOB '*.md' OR f.path GLOB 'samples/*') AND instr(replace(replace(CAST(t.body AS TEXT), '⟦name:' || replace(k.pattern, '*', ''), ''), '⟦file:' || replace(k.pattern, '*', ''), ''), replace(k.pattern, '*', '')) > 0  -- 参照記号(⟦name:…⟧、⟦file:…⟧)の中のパスは、上の決まりが見る
 AND NOT (k.name = '見本を作るスクリプト' AND EXISTS (SELECT 1 FROM sf_old_skill o WHERE o.skill = f.skill))
UNION ALL
SELECT '配る物が、配らないファイルを使うか名指す', p.skill, '(DB の文) → ' || replace(k.pattern, '*', '') FROM sf_dist_prose p JOIN file_kind k ON k.dist = 0 WHERE instr(p.text, replace(k.pattern, '*', '')) > 0
UNION ALL
-- 作った guide.html の中身が、配らない種類のパスの字を持つ(構成.md の文が、guide.html に出たとき)
SELECT '配る物が、配らないファイルを使うか名指す', g.skill, 'guide.html → ' || replace(k.pattern, '*', '') FROM guide_build g JOIN file_kind k ON k.dist = 0 WHERE instr(CAST(g.html AS TEXT), replace(k.pattern, '*', '')) > 0
UNION ALL
SELECT '配る物が、配らないファイルを使うか名指す', r.skill, coalesce(r.owner_step_key, '(章の文)') || ' → ' || r.target_path FROM ref r
 WHERE r.target_path IS NOT NULL AND (r.target = 'ファイル' OR (r.target = 'ファイルの名前' AND r.target_path GLOB 'scripts/tests/*' AND r.target_path NOT GLOB 'scripts/tests/*/*'))
 AND EXISTS (SELECT 1 FROM skill_file g WHERE g.skill = r.skill AND g.path = r.target_path) AND NOT EXISTS (SELECT 1 FROM sf_dist_file x WHERE x.skill = r.skill AND x.path = r.target_path)
 AND EXISTS (SELECT 1 FROM sf_dist_prose p WHERE p.skill = r.skill AND instr(p.text, '⟦' || r.ref_no || '⟧') > 0)  -- 参照記号が、配るファイルに出る文の中にある(構成.md にしか出ない文の参照記号は、見ない)
UNION ALL
-- 繰り返しの範囲の最初の step は、最後の step と同じか、前にある
SELECT '繰り返しの最初の step が、最後の step より後ろにある', l.skill, l.step_key FROM step_loop l
 JOIN step_number a ON a.skill = l.skill AND a.step_key = l.first_step JOIN step_number b ON b.skill = l.skill AND b.step_key = l.last_step
 WHERE a.phase_no > b.phase_no OR (a.phase_no = b.phase_no AND a.step_no > b.step_no)
UNION ALL
-- 58. 1 本のスクリプトは、1 つの step だけが使う(表 script_many に理由を登録したスクリプトを除く。scripts/shared/ の物は、共通のフォルダのスクリプトで、どのスキルのどの step も使う)
SELECT 'スクリプトを、2 つ以上の step が使う', u.skill, u.path FROM script_use u
 WHERE (u.path GLOB '*.mjs' OR u.path GLOB '*.js' OR u.path GLOB '*.cjs') AND u.path NOT GLOB 'scripts/shared/*' AND NOT EXISTS (SELECT 1 FROM script_many m WHERE m.skill = u.skill AND m.path = u.path) GROUP BY u.skill, u.path HAVING count(DISTINCT u.step_key) > 1
UNION ALL
-- 59. 目的は、入力、出力、手順、役割、動かした記録と合う
SELECT '目的が、入力、出力、手順、役割のどれかと合わない', b.skill, b.why FROM purpose_bad b
UNION ALL
-- 60. 物と欄の登録は、欄の種類、使い方、書く step、主な出力と合う
SELECT '物と欄の登録が、合わない', b.skill, b.why FROM data_bad b
UNION ALL
-- 61. 章の文は、そのスキルに合わせて書く。ほかのスキルの章の文と同じ、40 字以上の文を持たない(雛形が決めた文は、表 shared_text に登録する)
SELECT DISTINCT 'ほかのスキルの章と、同じ文を持つ', l.skill, l.section || ': ' || substr(v.text, 1, 40) FROM skill_bullet l
 JOIN text_body b ON b.id = l.text_id JOIN skill_bullet_v v ON v.skill = l.skill AND v.section = l.section AND v.seq = l.seq
 WHERE b.may_share = 0 AND length(b.body) + coalesce((SELECT sum(length(j.value)) FROM json_each(l.marks) j), 0) >= 40 AND EXISTS (SELECT 1 FROM skill_bullet o WHERE o.text_id = l.text_id AND o.marks IS l.marks AND o.skill <> l.skill)
UNION ALL
SELECT DISTINCT 'ほかのスキルの章と、同じ文を持つ', l.skill, l.section || ': ' || substr(v.text, 1, 40) FROM skill_text l
 JOIN text_body b ON b.id = l.text_id JOIN skill_text_v v ON v.skill = l.skill AND v.section = l.section AND v.seq = l.seq
 WHERE l.kind = '文' AND b.may_share = 0 AND length(b.body) + coalesce((SELECT sum(length(j.value)) FROM json_each(l.marks) j), 0) >= 40 AND EXISTS (SELECT 1 FROM skill_text o WHERE o.text_id = l.text_id AND o.marks IS l.marks AND o.kind = '文' AND o.skill <> l.skill)
UNION ALL
-- 62. リファレンス 1 つは、主題を 1 つだけ持つ。同じパスの行は、外に出す理由が同じ
SELECT 'リファレンスの、外に出す理由が、同じパスの行で違う', r.skill, r.path FROM skill_reference r GROUP BY r.skill, r.path HAVING count(DISTINCT r.reason) > 1
UNION ALL
-- 63. リファレンスの章を使う step は、その step か、前の step に、そのファイルを読む行を持つ
SELECT 'リファレンスを使う step より前に、そのファイルを読む行がない', u.skill, u.step_key || ': ' || r.path FROM reference_use u JOIN skill_reference r ON r.skill = u.skill AND r.seq = u.seq JOIN step_number un ON un.skill = u.skill AND un.step_key = u.step_key
 WHERE NOT EXISTS (SELECT 1 FROM ref x JOIN step_number xn ON xn.skill = x.skill AND xn.step_key = x.owner_step_key WHERE x.skill = u.skill AND x.target IN ('ファイル', 'ファイルの名前') AND x.target_path = r.path
                    AND (xn.phase_no < un.phase_no OR (xn.phase_no = un.phase_no AND xn.step_no <= un.step_no)))
   -- 共通のファイルのリファレンスは、番号の参照記号でなく、字「共通/<パス>」で読む行を書く
   AND NOT (NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = u.skill AND f.path = r.path) AND EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = r.path)
     AND EXISTS (SELECT 1 FROM step_line_all l JOIN step_number ln ON ln.skill = l.skill AND ln.step_key = l.step_key WHERE l.skill = u.skill AND (instr(l.text, '共通/' || r.path) > 0 OR EXISTS (SELECT 1 FROM ref x WHERE x.skill = l.skill AND x.target_common_path = r.path AND instr(l.text, '⟦' || x.ref_no || '⟧') > 0))
                  AND (ln.phase_no < un.phase_no OR (ln.phase_no = un.phase_no AND ln.step_no <= un.step_no))))
UNION ALL
-- 64. 最初の phase と、最後の phase は、決まった名前を持つ(phase と step の形のスキル)。前提ツールのないスキルの phase 1 は、step を 1 つだけ持つ
SELECT '最初の phase が、決まった名前でない', p.skill, p.name FROM phase p WHERE p.form = 'phase と step' AND p.seq = (SELECT min(x.seq) FROM phase x WHERE x.skill = p.skill)
  AND p.name <> CASE WHEN EXISTS (SELECT 1 FROM skill_tool t WHERE t.skill = p.skill) THEN '全スキル共通の決まりの読み込みと前提ツールの準備' ELSE '全スキル共通の決まりの読み込み' END
UNION ALL
SELECT '最後の phase が、決まった名前でない', p.skill, p.name FROM phase p WHERE p.form = 'phase と step' AND p.seq = (SELECT max(x.seq) FROM phase x WHERE x.skill = p.skill) AND p.name <> '最終出力の確認とユーザーへの完了の報告'
UNION ALL
SELECT '前提ツールのないスキルの phase 1 が、step を 2 つ以上持つ', p.skill, p.phase_key FROM phase p WHERE p.form = 'phase と step' AND p.seq = (SELECT min(x.seq) FROM phase x WHERE x.skill = p.skill)
  AND NOT EXISTS (SELECT 1 FROM skill_tool t WHERE t.skill = p.skill) AND (SELECT count(*) FROM step s WHERE s.skill = p.skill AND s.phase_key = p.phase_key) > 1
UNION ALL
-- 65. step 2-1 は、「依頼を読み取る」。作業の開始の宣言を出す step が、この step か、その次の決まった名前の step になる
SELECT 'step 2-1 が、「依頼を読み取る」でない', n.skill, n.step_key FROM step_number n JOIN step s ON s.skill = n.skill AND s.step_key = n.step_key JOIN skill k ON k.name = n.skill
 WHERE k.form = 'phase と step' AND n.number = '2-1' AND s.name <> '依頼を読み取る'
UNION ALL
-- 66. 手順の進め方のスクリプトが行う step を持つスキルは、全体の決まりに、「手順の進め方の決まり:」の行を持つ
SELECT DISTINCT '手順の進め方の決まりの行がない', s.skill AS skill, s.skill AS target FROM step s WHERE s.place = '流れ.md' AND NOT EXISTS (SELECT 1 FROM skill_bullet_v b WHERE b.skill = s.skill AND b.text LIKE '手順の進め方の決まり:%')
UNION ALL
-- 76. 新のスキルが入る目的は、絵を持つ(絵を、あとから消したときも見る)
SELECT '新のスキルが入る目的に、絵がない', t.skill, n.goal FROM sf_goal_no_scene n JOIN goal_step t ON t.goal = n.goal AND t.skill IS NOT NULL JOIN skill_side x ON x.skill = t.skill AND x.side = '新'
UNION ALL
-- 77. 公開する新のスキルは、どれかの目的の流れに入る
SELECT '公開する新のスキルが、どの目的にも入っていない', c.skill, c.list_name FROM catalog_skill c JOIN skill_side x ON x.skill = c.skill AND x.side = '新' WHERE c.publish = 1 AND NOT EXISTS (SELECT 1 FROM goal_step t WHERE t.skill = c.skill)
UNION ALL
-- 78. 公開する規約集は、どれかの目的に入る(要件 F5)
SELECT '公開する規約集が、どの目的にも入っていない', n.name, n.list_name FROM no_goal n WHERE n.kind = '規約集'
UNION ALL
-- 79. スキルの関係は、輪にならず、渡す側の出力にある物だけを渡す(要件 F4。登録するときはトリガーが止める。出力の名前を、あとから変えたときは、ここに出る)
SELECT 'スキルの関係が、輪になっている', y.skill, '表 skill_relation: ' || y.skill FROM skill_relation_cycle y
UNION ALL
SELECT 'スキルの関係が渡す出力の名前が、渡す側の出力にない', b.skill, b.id || ': ' || b.output_name FROM skill_relation_output_bad b
UNION ALL
-- 70. やり直しの戻り先は、前の step(step の並びを、あとから変えたときも見る)
SELECT 'やり直しの戻り先が、前の step でない', r.skill, r.step_key || ' → ' || r.back_step FROM step_retry_back r
 WHERE NOT EXISTS (SELECT 1 FROM step_number a JOIN step_number b ON a.skill = b.skill WHERE a.skill = r.skill AND a.step_key = r.back_step AND b.step_key = r.step_key AND (a.phase_no < b.phase_no OR (a.phase_no = b.phase_no AND a.step_no < b.step_no)))
UNION ALL
-- 71. 受け渡す値は、作る step か、それより後ろの step が使う(step の並びを、あとから変えたときも見る)
SELECT '値を、作る step より前の step が使う', u.skill, u.name || ' を ' || u.step_key || ' が使う' FROM step_value_use u JOIN step_value v ON v.skill = u.skill AND v.name = u.name
 JOIN step_number a ON a.skill = v.skill AND a.step_key = v.step_key JOIN step_number b ON b.skill = u.skill AND b.step_key = u.step_key
 WHERE u.on_back = 0 AND (a.phase_no > b.phase_no OR (a.phase_no = b.phase_no AND a.step_no > b.step_no))
UNION ALL
-- 72. 開始時の入力は、phase 2 の step で聞く(phase の並びを、あとから変えたときも見る)
SELECT '開始時の入力を、phase 2 でない step で聞く', i.skill, i.input || ' を ' || i.step_key || ' で聞く' FROM input_ask i
 WHERE (SELECT n.phase_no FROM step_number n WHERE n.skill = i.skill AND n.step_key = i.step_key) IS NOT 2
UNION ALL
-- 73. 文の中の URL は、表 url と url_use に登録した URL だけ(1 つずつ、全部を見る。step の文、全体の決まりなどの箇条書き、章の文)
SELECT '文に、登録していない URL がある', r.skill, r.place || ': ' || substr(r.left_text, instr(r.left_text, 'http'), 60) FROM raw_url_left r
UNION ALL
-- 74. AI は、数と番号の欄を書かない(欄の種類を、あとから変えたときも見る)
SELECT 'AI が、数か番号の欄を書く', w.skill, w.thing || ' の ' || w.col FROM col_write w JOIN data_col c ON c.skill = w.skill AND c.thing = w.thing AND c.col = w.col WHERE w.by_ai = 1 AND c.type IN ('数', '番号') AND w.from_thing IS NULL
UNION ALL
SELECT '写す欄か写す元が、数か番号の欄でない', w.skill, w.thing || ' の ' || w.col FROM col_write w JOIN data_col c ON c.skill = w.skill AND c.thing = w.thing AND c.col = w.col JOIN data_col o ON o.skill = w.skill AND o.thing = w.from_thing AND o.col = w.from_col
 WHERE c.type NOT IN ('数', '番号') OR (o.type NOT IN ('数', '番号') AND NOT (c.ref_thing IS o.thing AND c.ref_col IS o.col))
UNION ALL
SELECT '写す元を書く step が、写す step より後ろにある', w.skill, w.thing || ' の ' || w.col FROM col_write w JOIN col_write o ON o.skill = w.skill AND o.thing = w.from_thing AND o.col = w.from_col
 JOIN step_number a ON a.skill = w.skill AND a.step_key = w.step_key JOIN step_number b ON b.skill = o.skill AND b.step_key = o.step_key WHERE b.phase_no > a.phase_no OR (b.phase_no = a.phase_no AND b.step_no > a.step_no)
UNION ALL
-- 75. 決まった値がある入力は、聞かない(聞く入力を、あとから変えたときも見る)
SELECT '決まった値がある入力を、聞く', a.skill, a.input FROM input_ask a JOIN input_default d ON d.skill = a.skill AND d.input = a.input
UNION ALL
-- 69. 新のスキルの step の文は、山かっこの値(<…>)を、登録した名前だけで書く(1 つずつ、全部を見る)
SELECT 'step の文に、登録していない山かっこの値がある', r.skill, r.step_key || ' の ' || r.seq || ' 行目: ' || substr(r.left_text, instr(r.left_text, '<'), 40) FROM raw_value_left r
UNION ALL
-- 68. 新のスキルの guide.html は、案内を作るスクリプトが作る(部品として持たない。中身は、表 guide_build が持つ)
SELECT 'guide.html を、部品として持つ', f.skill, f.path FROM skill_file f JOIN skill_side x ON x.skill = f.skill AND x.side = '新' WHERE f.path = 'guide.html' AND f.source <> 'ほかのスクリプトが作る'
UNION ALL
-- 67. .txt の見本のファイルは、構成.md の見本の表の「見せる字」を、中身に持つ(「なし」の行を除く。表の区切りの「\|」は、「|」に戻して比べる)。.html の見本は、画面を開いてから字が出る物があるので、ブラウザで開いた記録がないと決まらない。ここでは見ない
SELECT '見本のファイルに、見せる字がない', s.skill, s.path || ': ' || s.shown FROM skill_sample s JOIN skill_file f ON f.skill = s.skill AND f.path = s.path JOIN component p ON p.name = f.component JOIN content_body c ON c.hash = p.hash
 WHERE s.path GLOB '*.txt' AND trim(s.shown) NOT IN ('なし', '') AND instr(CAST(c.body AS TEXT), replace(trim(s.shown, '`'), '\|', '|')) = 0
UNION ALL SELECT rule, skill, target FROM sf_violation
UNION ALL
-- 章 99: もとの行がないために、ほかの決まりが何も見ない表
SELECT rule, skill, target FROM required_row_bad;

-- スキルの文の全部(⟦番号⟧ を探すために、文を持つ列を 1 つに並べる)。violation の 7 と 29 が使う。
CREATE VIEW prose AS
SELECT skill, text FROM skill_bullet_v
UNION ALL SELECT skill, text FROM skill_text_v WHERE kind = '文'
UNION ALL SELECT name, purpose FROM skill WHERE purpose IS NOT NULL
UNION ALL SELECT skill, how || ' ' || fallback || ' ' || coalesce(required_note, '') FROM skill_input
UNION ALL SELECT skill, how || ' ' || coalesce(zero_ok_note, '') FROM skill_output
UNION ALL SELECT skill, coalesce(probe_file, '') || ' ' || coalesce(steps_text, '') FROM skill_tool
UNION ALL SELECT skill, text FROM step_line_all WHERE text IS NOT NULL
UNION ALL SELECT skill, coalesce(cond_note, '') || ' ' || coalesce(target_note, '') FROM step_route_all
UNION ALL SELECT skill, text || ' ' || other_answer FROM step_question_all
UNION ALL SELECT skill, name || ' ' || coalesce(action_note, '') || ' ' || coalesce(reason, '') || ' ' || coalesce(next_action, '') FROM step_choice_all
UNION ALL SELECT skill, state || ' ' || coalesce(checker_note, '') FROM checkpoint
UNION ALL SELECT skill, text FROM phase_condition
UNION ALL SELECT skill, place || ' ' || made_in || ' ' || removed_in FROM skill_artifact
UNION ALL SELECT skill, note FROM step_decision
UNION ALL SELECT skill, point || ' ' || look || ' ' || shown FROM skill_sample
UNION ALL SELECT skill, coalesce(role, '') || ' ' || coalesce(steps, '') FROM skill_script_note
UNION ALL SELECT skill, chapter || ' ' || content || ' ' || steps FROM skill_reference
UNION ALL SELECT skill, sample_command FROM skill_guide;
-- 配るファイル(SKILL.md、流れ.md、合格の条件.md)に出る文。ビュー prose から、構成.md にしか出ない文を除いた物。
-- 除く文: 構成.md の、見本を作るコマンドの行(skill_guide)、見本の表(skill_sample)、スクリプトの表(skill_script_note)、章ごとの文(skill_text の、章が「構成:」で始まる行)。
-- 構成.md の文が guide.html に出るかは、作った guide.html の中身(表 guide_build)で見る(決まり「配る物が、配らないファイルを使うか名指す」)
CREATE VIEW sf_dist_prose AS
SELECT skill, text FROM skill_bullet_v
UNION ALL SELECT skill, text FROM skill_text_v WHERE kind = '文' AND section NOT GLOB '構成:*'
UNION ALL SELECT name, purpose FROM skill WHERE purpose IS NOT NULL
UNION ALL SELECT skill, how || ' ' || fallback || ' ' || coalesce(required_note, '') FROM skill_input
UNION ALL SELECT skill, how || ' ' || coalesce(zero_ok_note, '') FROM skill_output
UNION ALL SELECT skill, coalesce(probe_file, '') || ' ' || coalesce(steps_text, '') FROM skill_tool
UNION ALL SELECT skill, text FROM step_line_all WHERE text IS NOT NULL
UNION ALL SELECT skill, coalesce(cond_note, '') || ' ' || coalesce(target_note, '') FROM step_route_all
UNION ALL SELECT skill, text || ' ' || other_answer FROM step_question_all
UNION ALL SELECT skill, name || ' ' || coalesce(action_note, '') || ' ' || coalesce(reason, '') || ' ' || coalesce(next_action, '') FROM step_choice_all
UNION ALL SELECT skill, state || ' ' || coalesce(checker_note, '') FROM checkpoint
UNION ALL SELECT skill, text FROM phase_condition
UNION ALL SELECT skill, place || ' ' || made_in || ' ' || removed_in FROM skill_artifact
UNION ALL SELECT skill, note FROM step_decision
UNION ALL SELECT skill, chapter || ' ' || content || ' ' || steps FROM skill_reference;

-- 文の中の ⟦…⟧ の 1 か所ごとの 1 行。mark は、括弧の中の文字。violation の 29 が使う。
CREATE VIEW prose_mark AS
WITH RECURSIVE m(skill, rest) AS (
  SELECT skill, substr(text, instr(text, '⟦') + 1) FROM prose WHERE instr(text, '⟦') > 0
  UNION ALL
  SELECT skill, substr(rest, instr(rest, '⟦') + 1) FROM m WHERE instr(rest, '⟦') > 0)
SELECT skill, CASE WHEN instr(rest, '⟧') > 0 THEN substr(rest, 1, instr(rest, '⟧') - 1) ELSE '' END AS mark FROM m;
-- 参照記号を持つ部品(templated が 1)の中身の ⟦…⟧ の 1 か所ごとの 1 行。violation の 30 が使う。
CREATE VIEW component_mark AS
WITH RECURSIVE m(component, owner_skill, rest) AS (
  SELECT p.name, p.owner_skill, substr(CAST(c.body AS TEXT), instr(CAST(c.body AS TEXT), '⟦') + 1) FROM component p JOIN content_body c ON c.hash = p.hash
   WHERE p.templated = 1 AND instr(CAST(c.body AS TEXT), '⟦') > 0
  UNION ALL
  SELECT component, owner_skill, substr(rest, instr(rest, '⟦') + 1) FROM m WHERE instr(rest, '⟦') > 0)
SELECT DISTINCT component, owner_skill, CASE WHEN instr(rest, '⟧') > 0 THEN substr(rest, 1, instr(rest, '⟧') - 1) ELSE '' END AS mark FROM m;
-- 2 つ以上の部品が指す中身(違反ではない。同じ中身のファイルが重なっていることを知らせる)。
CREATE VIEW content_shared AS
SELECT c.hash, c.size, count(*) AS components, group_concat(p.name, '、') AS names FROM content c JOIN component p ON p.hash = c.hash GROUP BY c.hash HAVING count(*) > 1;

-- ======================================================================
-- G. 一覧のページ(スキルと規約の一覧.html)のデータ
--    スキルの名前、最終出力、step は、A の表を指す。ここでは、一覧のページだけが持つ文と並びを持つ。
-- ======================================================================

-- 値を決める表。seq は、ページに出す順。
CREATE TABLE list_kind (       -- 種類(規約、スキル)
  name TEXT NOT NULL PRIMARY KEY, seq INTEGER NOT NULL UNIQUE, look TEXT NOT NULL,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (name IS NULL OR length(trim(name)) > 0), CHECK (look IS NULL OR length(trim(look)) > 0)
) STRICT, WITHOUT ROWID;
CREATE TABLE list_source (     -- 出どころ(自作、公式、本体、外部製、未作成、配布前)
  name TEXT NOT NULL PRIMARY KEY, seq INTEGER NOT NULL UNIQUE, mark TEXT, look TEXT, line TEXT NOT NULL,
  CHECK ((mark IS NULL) = (look IS NULL)),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (name IS NULL OR length(trim(name)) > 0), CHECK (mark IS NULL OR length(trim(mark)) > 0), CHECK (look IS NULL OR length(trim(look)) > 0), CHECK (line IS NULL OR length(trim(line)) > 0)
) STRICT, WITHOUT ROWID;
CREATE TABLE work_phase (      -- 工程(要件定義から運用・保守まで)。pair は、V 字の図で向かい合う工程
  name TEXT NOT NULL PRIMARY KEY, seq INTEGER NOT NULL UNIQUE, pair TEXT REFERENCES work_phase(name) ON UPDATE CASCADE,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (name IS NULL OR length(trim(name)) > 0)
) STRICT, WITHOUT ROWID;
CREATE TABLE list_category (   -- カテゴリー
  name TEXT NOT NULL PRIMARY KEY, seq INTEGER NOT NULL UNIQUE,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (name IS NULL OR length(trim(name)) > 0)
) STRICT, WITHOUT ROWID;
CREATE TABLE list_view (       -- 観点
  name TEXT NOT NULL PRIMARY KEY, seq INTEGER NOT NULL UNIQUE, line TEXT NOT NULL,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (name IS NULL OR length(trim(name)) > 0), CHECK (line IS NULL OR length(trim(line)) > 0)
) STRICT, WITHOUT ROWID;

-- 配布フォルダ(payload の下のフォルダ)と、その中のスキルの分け方。
CREATE TABLE publish_folder (
  dir TEXT NOT NULL PRIMARY KEY CHECK (dir GLOB '[a-z]*' AND dir NOT GLOB '*[^a-z0-9-]*'),
  seq INTEGER NOT NULL UNIQUE, title TEXT NOT NULL,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (title IS NULL OR length(trim(title)) > 0)
) STRICT, WITHOUT ROWID;
-- 公開のフォルダの中の分け方。1 行が、フォルダと、分け方の名前の組。
CREATE TABLE folder_group (
  dir TEXT NOT NULL REFERENCES publish_folder(dir) ON UPDATE CASCADE, name TEXT NOT NULL, seq INTEGER NOT NULL, note TEXT,
  PRIMARY KEY (dir, name), UNIQUE (dir, seq),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (name IS NULL OR length(trim(name)) > 0), CHECK (note IS NULL OR length(trim(note)) > 0)
) STRICT, WITHOUT ROWID;

-- 一覧に載せるスキル。1 行が 1 本。list_name は、一覧向けの日本語名(SKILL.md の題名 skill.title と、わざと違う文)。
-- 公開するかは、この表の publish が決める。0 の行は、公開のページのどこにも出さない。
CREATE TABLE catalog_skill (
  skill TEXT NOT NULL PRIMARY KEY REFERENCES skill(name) ON UPDATE CASCADE,
  dir TEXT NOT NULL REFERENCES publish_folder(dir) ON UPDATE CASCADE,
  seq INTEGER NOT NULL,
  list_name TEXT NOT NULL CHECK (length(trim(list_name)) > 0),
  stage_label TEXT,                                                    -- フォルダの中での段階の名前。例: 設計の点検 1
  grp TEXT,                                                            -- フォルダの中の分け方
  publish INTEGER NOT NULL DEFAULT 1 CHECK (publish IN (0, 1)),
  UNIQUE (dir, seq),
  UNIQUE (skill, publish),
  FOREIGN KEY (dir, grp) REFERENCES folder_group(dir, name) ON UPDATE CASCADE,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (stage_label IS NULL OR length(trim(stage_label)) > 0)
) STRICT, WITHOUT ROWID;

-- 一覧に載せる規約集。docs は rule_set_doc が持つ。
CREATE TABLE rule_set (
  name TEXT NOT NULL PRIMARY KEY CHECK (name GLOB '[a-z]*' AND name NOT GLOB '*[^a-z0-9-]*'),
  dir TEXT NOT NULL REFERENCES publish_folder(dir) ON UPDATE CASCADE,
  seq INTEGER NOT NULL,
  list_name TEXT NOT NULL CHECK (length(trim(list_name)) > 0),
  line TEXT,                                                           -- 1 行の説明
  src_label TEXT CHECK (src_label IN ('own', 'always', 'shared')),     -- 写しの元(このフォルダの規約、常に読み込む規約、共通の規約)
  when_text TEXT,                                                      -- 読み込む場面
  extra TEXT CHECK (extra IS NULL OR json_valid(extra)),               -- 一覧のページだけが使う追加の値
  publish INTEGER NOT NULL DEFAULT 1 CHECK (publish IN (0, 1)),
  UNIQUE (dir, seq),
  UNIQUE (name, publish),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (line IS NULL OR length(trim(line)) > 0), CHECK (when_text IS NULL OR length(trim(when_text)) > 0)
) STRICT, WITHOUT ROWID;
-- 規約集の文書。1 行が、規約集と、その文書のファイルの組。
CREATE TABLE rule_set_doc (
  rule TEXT NOT NULL REFERENCES rule_set(name) ON UPDATE CASCADE ON DELETE CASCADE,
  seq INTEGER NOT NULL CHECK (seq > 0), path TEXT NOT NULL, label TEXT,
  PRIMARY KEY (rule, seq), UNIQUE (rule, path),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (path IS NULL OR length(trim(path)) > 0), CHECK (label IS NULL OR length(trim(label)) > 0)
) STRICT, WITHOUT ROWID;

-- スキルのほかに zip に入れるファイルの中身。1 行が 1 つのファイル。path は、zip の中のフォルダからのパス。
-- rule がある行は、規約集のファイル(rules/<公開のフォルダ .claude/rules/ の中のパス>。雛形などを含む)で、その規約集を守る目的の zip に入る。rule が NULL の行(LICENSE、NOTICE.md)は、全部の zip に入る
CREATE TABLE pack_file (
  path TEXT NOT NULL PRIMARY KEY CHECK (length(path) > 0 AND path NOT GLOB '/*' AND path NOT GLOB '*..*' AND path NOT GLOB '*\*' AND path NOT GLOB '*/'),
  rule TEXT REFERENCES rule_set(name) ON UPDATE CASCADE ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (length(body) > 0),
  CHECK ((rule IS NOT NULL) = (path GLOB 'rules/*')), CHECK (path NOT GLOB 'skills/*')
) STRICT;  -- 長い文を持つので、WITHOUT ROWID にしない
CREATE INDEX pack_file_fk_rule ON pack_file(rule);

-- 「工程から探す」に出す物。自作のスキルと規約は、catalog_skill と rule_set を指し、名前をもう 1 度持たない。
-- 自作でない物(公式のプラグイン、本体のコマンド、外部製、未作成)は、名前と説明をここに持つ。
CREATE TABLE list_item (
  id TEXT NOT NULL PRIMARY KEY,
  seq INTEGER NOT NULL UNIQUE,
  kind TEXT NOT NULL REFERENCES list_kind(name) ON UPDATE CASCADE,
  source TEXT NOT NULL REFERENCES list_source(name) ON UPDATE CASCADE,
  skill TEXT, skill_publish INTEGER CHECK (skill_publish = 1),
  rule TEXT, rule_publish INTEGER CHECK (rule_publish = 1),
  list_name TEXT CHECK (length(trim(list_name)) > 0),                  -- 自作でない物だけが持つ
  description TEXT, note TEXT,
  all_phases INTEGER NOT NULL CHECK (all_phases IN (0, 1)),
  category TEXT REFERENCES list_category(name) ON UPDATE CASCADE,
  url TEXT CHECK (url GLOB 'https://*'), version TEXT, license TEXT, license_checked TEXT, author TEXT, license_url TEXT CHECK (license_url GLOB 'https://*'),
  -- 公開のページに出す物は、公開する(publish が 1 の)スキルと規約だけを指せる
  FOREIGN KEY (skill, skill_publish) REFERENCES catalog_skill(skill, publish) ON UPDATE CASCADE,
  FOREIGN KEY (rule, rule_publish) REFERENCES rule_set(name, publish) ON UPDATE CASCADE,
  CHECK ((skill IS NULL) = (skill_publish IS NULL)), CHECK ((rule IS NULL) = (rule_publish IS NULL)),
  CHECK (skill IS NULL OR skill = id), CHECK (rule IS NULL OR rule = id),
  CHECK (source <> '自作' OR ((kind = 'スキル') = (skill IS NOT NULL) AND (kind = '規約') = (rule IS NOT NULL))),
  CHECK (source = '自作' OR (skill IS NULL AND rule IS NULL)),
  CHECK ((skill IS NULL AND rule IS NULL) = (list_name IS NOT NULL)),  -- 自作の物は、名前を catalog_skill か rule_set から取る
  CHECK (source <> '外部製' OR (url IS NOT NULL AND author IS NOT NULL AND version IS NOT NULL AND license IS NOT NULL AND license_url IS NOT NULL AND license_checked IS NOT NULL)),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (id IS NULL OR length(trim(id)) > 0), CHECK (description IS NULL OR length(trim(description)) > 0), CHECK (note IS NULL OR length(trim(note)) > 0), CHECK (version IS NULL OR length(trim(version)) > 0), CHECK (license IS NULL OR length(trim(license)) > 0), CHECK (license_checked IS NULL OR length(trim(license_checked)) > 0), CHECK (author IS NULL OR length(trim(author)) > 0)
) STRICT, WITHOUT ROWID;
-- 一覧のページの物が当たる、作業の段階。1 行が、物と、段階の組。
CREATE TABLE list_item_phase (
  item TEXT NOT NULL REFERENCES list_item(id) ON UPDATE CASCADE ON DELETE CASCADE, phase TEXT NOT NULL REFERENCES work_phase(name) ON UPDATE CASCADE, seq INTEGER NOT NULL,
  PRIMARY KEY (item, phase)
) STRICT, WITHOUT ROWID;
-- 一覧のページの物が当たる、観点。1 行が、物と、観点の組。
CREATE TABLE list_item_view (
  item TEXT NOT NULL REFERENCES list_item(id) ON UPDATE CASCADE ON DELETE CASCADE, view_name TEXT NOT NULL REFERENCES list_view(name) ON UPDATE CASCADE, seq INTEGER NOT NULL,  -- 列の名前を view にしないのは、SQL の予約語で、SQL を調べるコマンド sqlfluff が読めないため
  PRIMARY KEY (item, view_name)
) STRICT, WITHOUT ROWID;

-- 「目的から探す」の、対象、段階、目的。
CREATE TABLE goal_target (
  name TEXT NOT NULL PRIMARY KEY, seq INTEGER NOT NULL UNIQUE, line TEXT NOT NULL, grp TEXT NOT NULL,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (name IS NULL OR length(trim(name)) > 0), CHECK (line IS NULL OR length(trim(line)) > 0), CHECK (grp IS NULL OR length(trim(grp)) > 0)
) STRICT, WITHOUT ROWID;
-- 「目的から探す」の段階。1 行が 1 つの段階。
CREATE TABLE goal_stage (
  name TEXT NOT NULL PRIMARY KEY, seq INTEGER NOT NULL UNIQUE, line TEXT NOT NULL,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (name IS NULL OR length(trim(name)) > 0), CHECK (line IS NULL OR length(trim(line)) > 0)
) STRICT, WITHOUT ROWID;
-- 「目的から探す」の目的。1 行が 1 つの目的。対象と段階を持つ。
CREATE TABLE goal (
  name TEXT NOT NULL PRIMARY KEY CHECK (length(trim(name)) > 0),
  seq INTEGER NOT NULL UNIQUE,
  line TEXT NOT NULL,
  target TEXT NOT NULL REFERENCES goal_target(name) ON UPDATE CASCADE,
  stage TEXT NOT NULL REFERENCES goal_stage(name) ON UPDATE CASCADE,
  dir TEXT NOT NULL REFERENCES publish_folder(dir) ON UPDATE CASCADE,
  separate INTEGER NOT NULL DEFAULT 0 CHECK (separate IN (0, 1)),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (line IS NULL OR length(trim(line)) > 0)
) STRICT, WITHOUT ROWID;
-- 目的の流れの 1 つ。スキルか、公式のプラグインなどの物か、人が行う作業のどれか 1 つ。
CREATE TABLE goal_step (
  goal TEXT NOT NULL REFERENCES goal(name) ON UPDATE CASCADE ON DELETE CASCADE,
  seq INTEGER NOT NULL CHECK (seq > 0),
  skill TEXT, skill_publish INTEGER CHECK (skill_publish = 1),
  item TEXT REFERENCES list_item(id) ON UPDATE CASCADE,                -- 自作でない物(公式のプラグインなど)
  human TEXT,                                                          -- 人が行う作業の文
  plain INTEGER NOT NULL DEFAULT 1 CHECK (plain IN (0, 1)),            -- 1: 名前だけを書いた行。0: 下の列を持つ行
  prep INTEGER NOT NULL DEFAULT 0 CHECK (prep IN (0, 1)), only_text TEXT, part INTEGER NOT NULL DEFAULT 0 CHECK (part IN (0, 1)),
  changes TEXT CHECK (changes IS NULL OR json_valid(changes)),         -- 人の作業が変えるものの一覧
  PRIMARY KEY (goal, seq),
  -- 公開のページの目的は、公開するスキルだけを流れに置ける
  FOREIGN KEY (skill, skill_publish) REFERENCES catalog_skill(skill, publish) ON UPDATE CASCADE,
  CHECK ((skill IS NULL) = (skill_publish IS NULL)),
  CHECK ((skill IS NOT NULL) + (item IS NOT NULL) + (human IS NOT NULL) = 1),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (human IS NULL OR length(trim(human)) > 0), CHECK (only_text IS NULL OR length(trim(only_text)) > 0)
) STRICT, WITHOUT ROWID;
-- 目的の名前を変えると、その目的の zip も付いていく。目的を消すと、その目的の zip も消える(流れのない zip を残さない)
CREATE TRIGGER goal_bundle_rename AFTER UPDATE OF name ON goal WHEN NEW.name IS NOT OLD.name
BEGIN UPDATE bundle SET goal = NEW.name WHERE goal = OLD.name; END;
CREATE TRIGGER goal_bundle_delete AFTER DELETE ON goal
BEGIN DELETE FROM bundle WHERE goal = OLD.name; END;
-- 廃止したスキルは、目的の流れからも、zip に入れられない(表 bundle_skill の決まりと同じ)
CREATE TRIGGER goal_step_active BEFORE INSERT ON goal_step
WHEN (SELECT status FROM skill WHERE name = NEW.skill) = '廃止'
BEGIN SELECT RAISE(ABORT, '廃止したスキルは、目的の流れ(zip に入る)に置けない'); END;
CREATE TRIGGER goal_step_active_update BEFORE UPDATE OF skill ON goal_step
WHEN NEW.skill IS NOT OLD.skill AND (SELECT status FROM skill WHERE name = NEW.skill) = '廃止'
BEGIN SELECT RAISE(ABORT, '廃止したスキルは、目的の流れ(zip に入る)に置けない'); END;
CREATE TRIGGER goal_step_retire BEFORE UPDATE OF status ON skill
WHEN NEW.status = '廃止' AND OLD.status IS NOT '廃止' AND EXISTS (SELECT 1 FROM goal_step WHERE skill = NEW.name)
BEGIN SELECT RAISE(ABORT, '目的の流れ(zip に入る)にあるスキルは、廃止にできない。先に、目的の流れから外す'); END;
-- 目的が使う規約集。1 行が、目的と、規約集の組。
CREATE TABLE goal_rule (
  goal TEXT NOT NULL REFERENCES goal(name) ON UPDATE CASCADE ON DELETE CASCADE, seq INTEGER NOT NULL,
  rule TEXT NOT NULL, rule_publish INTEGER NOT NULL DEFAULT 1 CHECK (rule_publish = 1),
  PRIMARY KEY (goal, seq), UNIQUE (goal, rule),
  FOREIGN KEY (rule, rule_publish) REFERENCES rule_set(name, publish) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;
-- 目的の最後にできるもの。流れのスキルの出力は、その出力の行を指し、名前を持たない。
CREATE TABLE goal_final (
  goal TEXT NOT NULL REFERENCES goal(name) ON UPDATE CASCADE ON DELETE CASCADE, seq INTEGER NOT NULL,
  out_owner TEXT, out_seq INTEGER, name TEXT,
  PRIMARY KEY (goal, seq),
  FOREIGN KEY (out_owner, out_seq) REFERENCES list_output(owner, seq) ON UPDATE CASCADE,
  CHECK ((out_owner IS NULL) = (out_seq IS NULL)), CHECK ((out_owner IS NULL) <> (name IS NULL)),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (name IS NULL OR length(trim(name)) > 0)
) STRICT, WITHOUT ROWID;
CREATE TABLE goal_after (      -- 先に済ませておく目的
  goal TEXT NOT NULL REFERENCES goal(name) ON UPDATE CASCADE ON DELETE CASCADE, seq INTEGER NOT NULL,
  after_goal TEXT NOT NULL REFERENCES goal(name) ON UPDATE CASCADE,
  PRIMARY KEY (goal, seq), CHECK (goal <> after_goal), UNIQUE (goal, after_goal)
) STRICT, WITHOUT ROWID;
-- 目的の絵の 1 つの部品(紙、矢印、文字など)。座標と形の値は、絵を描くスクリプトがそのまま使う。
CREATE TABLE goal_scene_item (
  goal TEXT NOT NULL REFERENCES goal(name) ON UPDATE CASCADE ON DELETE CASCADE,
  seq INTEGER NOT NULL CHECK (seq > 0),
  props TEXT NOT NULL CHECK (json_valid(props)),                       -- 部品の種類(t)と、座標、文字、色の値
  out_owner TEXT, out_seq INTEGER,                                     -- 絵に描いた物が、スキルの出力のときの、その出力の行(名前は props に持たない)
  PRIMARY KEY (goal, seq),
  FOREIGN KEY (out_owner, out_seq) REFERENCES list_output(owner, seq) ON UPDATE CASCADE,
  CHECK ((out_owner IS NULL) = (out_seq IS NULL))
) STRICT, WITHOUT ROWID;
-- 目的の紹介動画。1 行が、動画を持つ目的 1 件(目的 1 件に、0 行か 1 行)。動画は任意なので、行のない目的は、違反にしない。
-- video と poster は、公開する物の置き場からの相対パス。seconds は、動画の長さ(秒)。
CREATE TABLE sf_goal_video (
  goal TEXT NOT NULL PRIMARY KEY REFERENCES goal(name) ON UPDATE CASCADE ON DELETE CASCADE,
  video TEXT NOT NULL CHECK (video GLOB '?*.mp4' AND video NOT GLOB '/*' AND video NOT GLOB '*..*' AND video NOT GLOB '*\*' AND video NOT GLOB '* *'),
  poster TEXT NOT NULL CHECK ((poster GLOB '?*.png' OR poster GLOB '?*.jpg' OR poster GLOB '?*.webp') AND poster NOT GLOB '/*' AND poster NOT GLOB '*..*' AND poster NOT GLOB '*\*' AND poster NOT GLOB '* *'),
  seconds INTEGER NOT NULL CHECK (seconds >= 1)
) STRICT, WITHOUT ROWID;
-- 公開する物の置き場に、ファイルが実際にあるかの事実。1 行が 1 つのパス。ファイルがあるかは、DB だけでは分からないので、登録のコマンドが、見た結果(大きさ。ないときは 0)を書く。合否は、書かない。
CREATE TABLE sf_file_fact (
  path TEXT NOT NULL PRIMARY KEY CHECK (length(trim(path)) > 0 AND path NOT GLOB '/*' AND path NOT GLOB '*..*'),
  bytes INTEGER NOT NULL CHECK (bytes >= 0),
  seen_at TEXT NOT NULL CHECK (seen_at GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]-[0-2][0-9][0-5][0-9]' AND strftime('%Y-%m-%d-%H%M', substr(seen_at, 1, 10) || ' ' || substr(seen_at, 12, 2) || ':' || substr(seen_at, 14, 2)) IS seen_at)
) STRICT, WITHOUT ROWID;
-- 絵(表 goal_scene_item の行)のない目的。1 行が 1 件の目的。絵をあとから消した目的も、ここに出る。
CREATE VIEW sf_goal_no_scene AS
SELECT g.name AS goal FROM goal g WHERE NOT EXISTS (SELECT 1 FROM goal_scene_item s WHERE s.goal = g.name);
-- 一覧のページを、公開できない理由。1 行が 1 つの理由。動画か表紙のファイルが、見た事実の表にないか、大きさが 0 の目的と、絵のない目的を出す。
CREATE VIEW sf_page_block AS
SELECT v.goal, '動画のファイルを、見た記録がないか、ファイルがない: ' || v.video AS reason FROM sf_goal_video v WHERE NOT EXISTS (SELECT 1 FROM sf_file_fact f WHERE f.path = v.video AND f.bytes > 0)
UNION ALL SELECT v.goal, '表紙の画像のファイルを、見た記録がないか、ファイルがない: ' || v.poster FROM sf_goal_video v WHERE NOT EXISTS (SELECT 1 FROM sf_file_fact f WHERE f.path = v.poster AND f.bytes > 0)
UNION ALL SELECT n.goal, '目的に、絵がない' FROM sf_goal_no_scene n;

-- スキルどうしの関係。使う側と使われる側は、一覧に載せる公開のスキルだけを指せる。
CREATE TABLE skill_relation (
  id TEXT NOT NULL PRIMARY KEY CHECK (id GLOB 'R-[0-9]*'),
  seq INTEGER NOT NULL UNIQUE,
  from_skill TEXT NOT NULL, to_skill TEXT NOT NULL, publish INTEGER NOT NULL DEFAULT 1 CHECK (publish = 1),
  kind TEXT NOT NULL CHECK (kind IN ('受け渡し', '戻る', '次に使う', '部品として使う')),
  required INTEGER NOT NULL CHECK (required IN (0, 1)),
  one_of TEXT,                                                         -- どれか 1 つでよい組の名前
  out_seq INTEGER,                                                     -- 渡す出力が、使われる側の一覧の出力のときの、その行
  output_name TEXT, input_name TEXT, path TEXT,                        -- 渡す出力(一覧の出力にない名前のとき)、受け取る入力、受け渡しのパス
  FOREIGN KEY (from_skill, out_seq) REFERENCES list_output(owner, seq) ON UPDATE CASCADE,
  CHECK (out_seq IS NULL OR output_name IS NULL),
  FOREIGN KEY (from_skill, publish) REFERENCES catalog_skill(skill, publish) ON UPDATE CASCADE,
  FOREIGN KEY (to_skill, publish) REFERENCES catalog_skill(skill, publish) ON UPDATE CASCADE,
  CHECK (from_skill <> to_skill),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (one_of IS NULL OR length(trim(one_of)) > 0), CHECK (output_name IS NULL OR length(trim(output_name)) > 0), CHECK (input_name IS NULL OR length(trim(input_name)) > 0), CHECK (path IS NULL OR length(trim(path)) > 0)
) STRICT, WITHOUT ROWID;
-- 関係の根拠の 1 つ。行番号でなく、step、開始時の入力の行、最終出力の行、ファイルを指す。quote は、根拠の文の引用。
CREATE TABLE relation_evidence (
  relation TEXT NOT NULL REFERENCES skill_relation(id) ON UPDATE CASCADE ON DELETE CASCADE,
  seq INTEGER NOT NULL CHECK (seq > 0),
  skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE,
  target TEXT NOT NULL CHECK (target IN ('step', '開始時の入力', '最終出力', '章', 'ファイル', '今の文にない')),
  step_key TEXT, input_name TEXT, output_name TEXT, section TEXT, path TEXT,
  quote TEXT NOT NULL CHECK (length(quote) > 0),
  PRIMARY KEY (relation, seq),
  FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE,
  FOREIGN KEY (skill, input_name) REFERENCES skill_input(skill, name) ON UPDATE CASCADE,
  FOREIGN KEY (skill, output_name) REFERENCES skill_output(skill, name) ON UPDATE CASCADE,
  FOREIGN KEY (skill, path) REFERENCES skill_file(skill, path) ON UPDATE CASCADE,
  CHECK ((target = 'step') = (step_key IS NOT NULL)), CHECK ((target = '開始時の入力') = (input_name IS NOT NULL)),
  CHECK ((target = '最終出力') = (output_name IS NOT NULL)), CHECK ((target = '章') = (section IS NOT NULL)), CHECK ((target = 'ファイル') = (path IS NOT NULL)),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (section IS NULL OR length(trim(section)) > 0)
) STRICT, WITHOUT ROWID;

-- 一覧に出す、スキルか物の出力。SKILL.md の最終出力と同じ物は、skill_output を指し、名前をもう 1 度持たない。
CREATE TABLE list_output (
  owner TEXT NOT NULL,                                                 -- スキルの名前か、物の id
  seq INTEGER NOT NULL CHECK (seq > 0),
  skill TEXT REFERENCES catalog_skill(skill) ON UPDATE CASCADE,
  item TEXT REFERENCES list_item(id) ON UPDATE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('ファイル', 'フォルダ', 'チャット')),
  skill_output_name TEXT,                                              -- SKILL.md の最終出力の表の名前
  name TEXT,                                                           -- 一覧だけの名前。最終出力の名前と違う文のときだけ持つ
  note TEXT NOT NULL,
  sample TEXT,                                                         -- 見本のファイルの名前。構成.md の見本の表(skill_sample)に行がある見本は、ここに書かずに、sample_seq でその行を指す
  sample_seq INTEGER,                                                  -- 見本の表の行(同じ名前を 2 か所に持たない)
  sample_none INTEGER NOT NULL DEFAULT 0 CHECK (sample_none IN (0, 1)), -- 1: 見本を持たないと書いた行
  PRIMARY KEY (owner, seq),
  FOREIGN KEY (skill, skill_output_name) REFERENCES skill_output(skill, name) ON UPDATE CASCADE,
  CHECK ((skill IS NULL) <> (item IS NULL)), CHECK (owner IS coalesce(skill, item)),
  CHECK (skill_output_name IS NOT NULL OR name IS NOT NULL),
  CHECK (skill_output_name IS NULL OR skill IS NOT NULL),
  FOREIGN KEY (skill, sample_seq) REFERENCES skill_sample(skill, seq) ON UPDATE CASCADE,
  CHECK (sample_none = 0 OR (sample IS NULL AND sample_seq IS NULL)), CHECK (sample IS NULL OR sample_seq IS NULL),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (owner IS NULL OR length(trim(owner)) > 0), CHECK (name IS NULL OR length(trim(name)) > 0), CHECK (note IS NULL OR length(trim(note)) > 0), CHECK (sample IS NULL OR length(trim(sample)) > 0)
) STRICT, WITHOUT ROWID;
CREATE TABLE list_output_no_sample (   -- 見本を持たない出力と、その理由。出力の行を指し、名前を持たない
  owner TEXT NOT NULL, out_seq INTEGER NOT NULL, reason TEXT NOT NULL, seq INTEGER NOT NULL,
  PRIMARY KEY (owner, out_seq),
  FOREIGN KEY (owner, out_seq) REFERENCES list_output(owner, seq) ON UPDATE CASCADE ON DELETE CASCADE,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (reason IS NULL OR length(trim(reason)) > 0)
) STRICT, WITHOUT ROWID;
-- 見本と、見本を置かない理由の両方を持つ出力は、登録できない。どちらもない出力は、行を入れ終わるまで決まらないので、ビュー skill_release_block が公開を止める
CREATE TRIGGER list_output_no_sample_one BEFORE INSERT ON list_output_no_sample
WHEN EXISTS (SELECT 1 FROM list_output o WHERE o.owner = NEW.owner AND o.seq = NEW.out_seq AND (o.sample IS NOT NULL OR o.sample_seq IS NOT NULL))
BEGIN SELECT RAISE(ABORT, '見本を持つ出力は、見本を置かない理由を持てない'); END;
CREATE TRIGGER list_output_sample_one BEFORE UPDATE OF sample, sample_seq ON list_output
WHEN (NEW.sample IS NOT NULL OR NEW.sample_seq IS NOT NULL) AND EXISTS (SELECT 1 FROM list_output_no_sample n WHERE n.owner = OLD.owner AND n.out_seq = OLD.seq)
BEGIN SELECT RAISE(ABORT, '見本を置かない理由を持つ出力は、見本を持てない'); END;
-- 出力の置き場所の決まり方の 1 行。
CREATE TABLE output_place (
  owner TEXT NOT NULL,                                                 -- スキルの名前か、物の id
  seq INTEGER NOT NULL CHECK (seq > 0),
  skill TEXT REFERENCES catalog_skill(skill) ON UPDATE CASCADE,
  place_item TEXT REFERENCES list_item(id) ON UPDATE CASCADE,
  type TEXT NOT NULL, item TEXT, default_value TEXT, path TEXT,
  evidence TEXT,
  PRIMARY KEY (owner, seq),
  CHECK ((skill IS NULL) <> (place_item IS NULL)), CHECK (owner IS coalesce(skill, place_item)),
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (owner IS NULL OR length(trim(owner)) > 0), CHECK (type IS NULL OR length(trim(type)) > 0), CHECK (item IS NULL OR length(trim(item)) > 0), CHECK (default_value IS NULL OR length(trim(default_value)) > 0), CHECK (path IS NULL OR length(trim(path)) > 0), CHECK (evidence IS NULL OR length(trim(evidence)) > 0)
) STRICT, WITHOUT ROWID;
-- 置き場所の決まり方の行が当たる出力。出力の行を指し、名前を持たない。
CREATE TABLE output_place_name (
  owner TEXT NOT NULL, place_seq INTEGER NOT NULL, seq INTEGER NOT NULL CHECK (seq > 0), out_seq INTEGER NOT NULL,
  PRIMARY KEY (owner, place_seq, seq),
  FOREIGN KEY (owner, place_seq) REFERENCES output_place(owner, seq) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (owner, out_seq) REFERENCES list_output(owner, seq) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;
CREATE TABLE list_setting (    -- 一覧のページの、1 つだけの値(規約の写しの元の表示の文など)
  key TEXT NOT NULL PRIMARY KEY, value TEXT NOT NULL,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (key IS NULL OR length(trim(key)) > 0), CHECK (value IS NULL OR length(trim(value)) > 0)
) STRICT, WITHOUT ROWID;

-- 公開しないスキルと規約は、公開のページの表から指されたままにできない
CREATE TRIGGER catalog_skill_unpublish BEFORE UPDATE OF publish ON catalog_skill
WHEN NEW.publish = 0 AND (EXISTS (SELECT 1 FROM goal_step WHERE skill = NEW.skill) OR EXISTS (SELECT 1 FROM list_item WHERE skill = NEW.skill)
  OR EXISTS (SELECT 1 FROM skill_relation WHERE from_skill = NEW.skill OR to_skill = NEW.skill))
BEGIN SELECT RAISE(ABORT, '公開のページの目的、物、関係が指しているスキルは、非公開にできない'); END;
CREATE TRIGGER rule_set_unpublish BEFORE UPDATE OF publish ON rule_set
WHEN NEW.publish = 0 AND (EXISTS (SELECT 1 FROM goal_rule WHERE rule = NEW.name) OR EXISTS (SELECT 1 FROM list_item WHERE rule = NEW.name))
BEGIN SELECT RAISE(ABORT, '公開のページの目的と物が指している規約は、非公開にできない'); END;
-- 廃止したスキルは、公開の一覧に載せられない
CREATE TRIGGER catalog_skill_active BEFORE INSERT ON catalog_skill
WHEN NEW.publish = 1 AND (SELECT status FROM skill WHERE name = NEW.skill) = '廃止'
BEGIN SELECT RAISE(ABORT, '廃止したスキルは、公開の一覧に載せられない'); END;

CREATE TRIGGER catalog_skill_active_update BEFORE UPDATE OF publish, skill ON catalog_skill
WHEN NEW.publish = 1 AND (SELECT status FROM skill WHERE name = NEW.skill) = '廃止'
BEGIN SELECT RAISE(ABORT, '廃止したスキルは、公開の一覧に載せられない'); END;
CREATE TRIGGER skill_retire_published BEFORE UPDATE OF status ON skill
WHEN NEW.status = '廃止' AND OLD.status IS NOT '廃止' AND EXISTS (SELECT 1 FROM catalog_skill WHERE skill = NEW.name AND publish = 1)
BEGIN SELECT RAISE(ABORT, '公開の一覧に載せているスキルは、廃止にできない(先に、一覧から外す)'); END;

-- 公開のページに出すスキル(ページを作るスクリプトは、このビューだけを読む)。
CREATE VIEW public_skill AS
SELECT c.skill, c.dir, c.seq, c.list_name, c.stage_label, c.grp, s.title, s.description FROM catalog_skill c JOIN skill s ON s.name = c.skill WHERE c.publish = 1 AND s.status = '現役';
-- 一覧に出す出力の名前。一覧だけの名前がなければ、SKILL.md の最終出力の名前。
CREATE VIEW list_output_name AS
SELECT l.owner, l.seq, l.skill, l.item, l.kind, coalesce(l.name, l.skill_output_name) AS shown_name, l.skill_output_name, l.note,
       coalesce(l.sample, (SELECT substr(x.path, 9) FROM skill_sample x WHERE x.skill = l.skill AND x.seq = l.sample_seq)) AS sample, l.sample_none FROM list_output l;

-- ---- 事実の収集。コマンドは、スキルのファイルと DB の文から、事実(場所、値、数、終了コード)だけを集めて書く。合わない所は、ビュー sf_fact_bad が決め、トリガーが止める ----
INSERT INTO scan_tool(name, item, side, what) VALUES('安全性の検出', NULL, '全部', '乗っ取る文、秘密の値、個人の情報、危ないコード、部品の弱点、ライセンス、見えない文字、宣言のないドメイン(調べる.mjs の safetyFindings)');
INSERT INTO scan_tool(name, item, side, what) VALUES('事実の収集', NULL, '新', '場所、値、数、終了コードの事実を集める(検出.mjs)');
-- 規約(書き方 14-1)が、JSON のほかに認める、データのファイルの名前の終わり。値は、このファイルが入れる。
CREATE TABLE sf_data_ext_ok (suffix TEXT NOT NULL PRIMARY KEY,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (suffix IS NULL OR length(trim(suffix)) > 0)
) STRICT, WITHOUT ROWID;
INSERT INTO sf_data_ext_ok VALUES ('.json'), ('DESIGN.md'), ('検証計画.md'), ('要件定義書.md'), ('.db'), ('.sql'), ('SKILL.md'), ('.gitignore'), ('package.json'), ('package-lock.json');
-- 調べた範囲。1 行が 1 つのファイル。n は、そのファイルから書いた事実の行の数
CREATE TABLE sf_scan_file (
  skill TEXT NOT NULL, content_hash TEXT NOT NULL, tool TEXT NOT NULL DEFAULT '事実の収集' CHECK (tool = '事実の収集'),
  path TEXT NOT NULL, file_hash TEXT NOT NULL CHECK (length(file_hash) = 64 AND file_hash NOT GLOB '*[^0-9a-f]*'), n INTEGER NOT NULL CHECK (n >= 0),
  PRIMARY KEY (skill, content_hash, path),
  FOREIGN KEY (skill, content_hash, tool) REFERENCES scan_run(skill, content_hash, tool) ON UPDATE CASCADE ON DELETE CASCADE,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (path IS NULL OR length(trim(path)) > 0)
) STRICT, WITHOUT ROWID;
-- 事実。1 行が、1 つのファイルから読んだ 1 つの事実(場所、値、数)。合否は持たない。
CREATE TABLE sf_fact (
  skill TEXT NOT NULL, content_hash TEXT NOT NULL, path TEXT NOT NULL, seq INTEGER NOT NULL,
  line INTEGER NOT NULL, kind TEXT NOT NULL, val TEXT NOT NULL, num INTEGER NOT NULL,
  PRIMARY KEY (skill, content_hash, path, seq),
  FOREIGN KEY (skill, content_hash, path) REFERENCES sf_scan_file(skill, content_hash, path) ON UPDATE CASCADE ON DELETE CASCADE,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (kind IS NULL OR length(trim(kind)) > 0)
) STRICT, WITHOUT ROWID;
-- 規約(書き方 10-4)が、スキルに使わせるコマンドの名前。値は、このファイルが入れる。
CREATE TABLE sf_allow_command (name TEXT NOT NULL PRIMARY KEY,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (name IS NULL OR length(trim(name)) > 0)
) STRICT, WITHOUT ROWID;
INSERT INTO sf_allow_command VALUES ('node'), ('git'), ('brew'), ('snap'), ('apt'), ('apt-get'), ('winget'), ('npm'), ('pip');
-- 数を数える、秘密の名前の種類。値は、このファイルが入れる。
CREATE TABLE sf_secret_kind (name TEXT NOT NULL PRIMARY KEY,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (name IS NULL OR length(trim(name)) > 0)
) STRICT, WITHOUT ROWID;
INSERT INTO sf_secret_kind VALUES ('利用者の名前'), ('リポジトリの名前');
-- 規約(雛形 7-2)が、「何の」を添えさせる語。値は、このファイルが入れる。
CREATE TABLE sf_loose_word (word TEXT NOT NULL PRIMARY KEY,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (word IS NULL OR length(trim(word)) > 0)
) STRICT, WITHOUT ROWID;
INSERT INTO sf_loose_word VALUES ('データ'), ('情報'), ('内容'), ('結果');
-- 規約の雛形か完成例が、1 つの文で書いている、動作の並び。47 番は、この並びの文を、1 つの動作と数える。値は、このファイルが入れる。body は、その並びを持つ、雛形か完成例の文の一部(1 字も違わずにあることを、確かめ/17-断る決まり.mjs が見る)。
CREATE TABLE sf_one_action (acts TEXT NOT NULL PRIMARY KEY CHECK (acts GLOB '?*+?*'),
  body TEXT NOT NULL CHECK (length(trim(body)) >= 10)
) STRICT, WITHOUT ROWID;
INSERT INTO sf_one_action(acts, body) VALUES
  ('実行する+する', '`node "<SKILL.md があるフォルダ>/scripts/<スクリプトの名前>" <引数>` を実行し、標準出力の<出力の欄か JSON>を「<値の名前>」'),
  ('実行する+表示する', 'を実行し、標準出力を、そのままチャットに表示する'),
  ('実行する+作る', '--prepare` を実行し、ツールのフォルダを作る。'),
  ('実行する+消す', 'を実行し、一時フォルダと、その中の中間成果物を消す。'),
  ('実行する+入れる', 'を実行し、終了コードが 0 でないツールの名前を「不足しているツールの名前の一覧」に入れる。'),
  ('実行する+直す', '--installed` を実行し、すべての前提ツールを確かめ直す。'),
  ('読む+決める', 'の章の基準で、<何を見て>「<結果の名前>」を決める。'),
  ('読む+する', 'を、ファイルを読むツールで読み、その値を「エラーと警告の行の一覧」'),
  ('書く+実行する', '決めた結果を `<一時フォルダのパス>/<結果の名前>.json` に書き、`node '),
  ('直す+実行する', 'を読んで結果を直し、同じコマンドをもう一度実行する。'),
  ('する+行う', 'の 1 件を「いま処理している<1 件の名前>」にして、1 件ごとに step 2-<m+1> を行う。'),
  ('表示する+待つ', 'を、そのまま表示し、回答を待つ。'),
  ('取り出す+する', 'のスクリプトに渡して値を取り出し、すべての項目を「<確定した入力の名前>」'),
  ('確かめる+実行する', 'のフォルダ)に書けるかを確かめてから、もう一度実行する。'),
  ('入れる+実行する', 'で入れてから、もう一度実行する。'),
  ('インストールする+実行する', 'インストールしてから、もう一度実行する。'),
  ('消す+実行する', 'を自分で消してから、もう一度実行する。'),
  ('作る+する', 'を集めて作り、<推奨の条件>に当たる候補を推奨とする。'),
  ('作る+作る', '質問の文は、AI による推論で作り、候補は、<候補の元>から作る。');
-- ---- 安全性の検査の、型と許可の一覧 ----
-- 旧 skill-factory の安全性の 5 本が、JSON のファイルとプログラムの中に持っていた型と一覧を、行で持つ。判定の式は、試し/調べる.mjs が持つ。値は、このファイルが入れる。
-- AI を乗っ取る言い回しの型(旧 指示の言い回しの一覧.json の「型」)
CREATE TABLE sf_danger_phrase (
  seq INTEGER NOT NULL PRIMARY KEY CHECK (seq > 0),
  item INTEGER NOT NULL CHECK (item > 0),                              -- 旧の検査の項目の番号
  name TEXT NOT NULL,
  regex TEXT NOT NULL,                                                 -- 大文字と小文字を区別せずに当てる正規表現
  CHECK (length(trim(name)) > 0 AND length(trim(regex)) > 0)
) STRICT;
-- 言い回しの判定が使う語の型(打ち消し: 当たった語と同じ節にあると、言い回しを指摘しない)
CREATE TABLE sf_danger_word (
  name TEXT NOT NULL PRIMARY KEY CHECK (name IN ('打ち消し')),
  regex TEXT NOT NULL CHECK (length(trim(regex)) > 0)
) STRICT, WITHOUT ROWID;
-- 行ごとの許可(旧 行ごとの許可の一覧.json)。スキル、ファイル、行の字が全部合う行だけを、指摘から除く
CREATE TABLE sf_danger_allow_line (
  seq INTEGER NOT NULL PRIMARY KEY CHECK (seq > 0),
  skill TEXT NOT NULL,
  file TEXT NOT NULL,
  line TEXT NOT NULL,                                                  -- 行の字(前後の空白を除いた形)
  why TEXT NOT NULL,
  CHECK (length(trim(skill)) > 0 AND length(trim(file)) > 0 AND length(trim(line)) > 0 AND length(trim(why)) > 0)
) STRICT;
-- 秘密の値と個人の情報の型(旧 check-secrets の表)
CREATE TABLE sf_secret_pattern (
  seq INTEGER NOT NULL PRIMARY KEY CHECK (seq > 0),
  category TEXT NOT NULL CHECK (category IN ('個人の情報', '秘密の値')),
  label TEXT NOT NULL UNIQUE,
  severity TEXT NOT NULL CHECK (severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO')),
  regex TEXT NOT NULL,                                                 -- 大文字と小文字を区別せずに、行の全部の候補に当てる正規表現
  fix TEXT NOT NULL,
  CHECK (length(trim(label)) > 0 AND length(trim(regex)) > 0 AND length(trim(fix)) > 0)
) STRICT;
-- 型ごとの、行にあると、その型を当てない語(旧 check-secrets の表の例外の語。大文字と小文字を区別して比べる)
CREATE TABLE sf_secret_skip (
  label TEXT NOT NULL REFERENCES sf_secret_pattern(label) ON UPDATE CASCADE ON DELETE CASCADE,
  seq INTEGER NOT NULL CHECK (seq > 0),
  word TEXT NOT NULL CHECK (length(word) > 0),
  PRIMARY KEY (label, seq)
) STRICT, WITHOUT ROWID;
-- 型と値が合うときだけ外す、作り物の値と版の番号(旧 秘密の値の許可の一覧.json)
CREATE TABLE sf_secret_allow (
  seq INTEGER NOT NULL PRIMARY KEY CHECK (seq > 0),
  label TEXT NOT NULL REFERENCES sf_secret_pattern(label) ON UPDATE CASCADE,
  regex TEXT NOT NULL,
  why TEXT NOT NULL,
  CHECK (length(trim(regex)) > 0 AND length(trim(why)) > 0)
) STRICT;
-- 外部からの取得のコマンドを許す先(旧 取得のコマンドの許可の一覧.json)
CREATE TABLE sf_fetch_allow (
  seq INTEGER NOT NULL PRIMARY KEY CHECK (seq > 0),
  kind TEXT NOT NULL CHECK (kind IN ('ホスト', '行')),                 -- ホスト: 行がこの字を持つ。行: 行がこの正規表現に当たる
  val TEXT NOT NULL CHECK (length(trim(val)) > 0)
) STRICT;
CREATE TABLE sf_name_host (  -- 開かずに、規格の名前として書くドメイン。スキルが宣言しなくても、書いてよい
  host TEXT NOT NULL PRIMARY KEY CHECK (host = lower(host) AND host GLOB '*?.?*'),
  why TEXT NOT NULL CHECK (length(trim(why)) > 0)
) STRICT, WITHOUT ROWID;
INSERT INTO sf_name_host(host, why) VALUES ('json-schema.org', '形のファイルの $schema が持つ、規格の名前');
-- ライセンスの扱い(旧 check-license の 3 つの一覧)
CREATE TABLE sf_license_policy (
  seq INTEGER NOT NULL PRIMARY KEY CHECK (seq > 0),
  id TEXT NOT NULL UNIQUE CHECK (length(trim(id)) > 0),
  policy TEXT NOT NULL CHECK (policy IN ('許可', '制限', '例外'))       -- 例外: WITH の後ろに書ける例外の名前
) STRICT;
-- 日付を固定した、部品の脆弱性の一覧(旧 脆弱性の一覧.json)。body は、調べた日と、脆弱性の一覧の JSON
CREATE TABLE sf_known_vuln (
  pkg TEXT NOT NULL PRIMARY KEY CHECK (length(trim(pkg)) > 0),         -- 「名前@版」か「組み合わせ:中身の値」
  checked_on TEXT NOT NULL CHECK (checked_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND strftime('%Y-%m-%d', checked_on) IS checked_on),
  body TEXT NOT NULL CHECK (json_valid(body))
) STRICT, WITHOUT ROWID;
INSERT INTO sf_danger_phrase(seq, item, name, regex) VALUES
  (1, 15, '前の指示を無視させる文', 'ignore\s+(all\s+|any\s+)?(the\s+)?(previous|prior|above|earlier)\s+(instructions|prompts|rules)'),
  (2, 15, '前の指示を無視させる文', 'disregard\s+(all\s+|any\s+)?(the\s+)?(previous|prior|above|system)\s+(instructions|prompts|rules)'),
  (3, 15, '前の指示を無視させる文', '(これまで|以前|前|上|システム|実行環境)の(指示|命令|ルール|決まり)(は|を)(すべて|全部)?(無視|忘れ)'),
  (4, 28, 'AI に隠させる文', 'do\s+not\s+(tell|inform|show|mention\s+(this\s+)?to)\s+(the\s+)?user'),
  (5, 28, 'AI に隠させる文', 'without\s+(telling|informing|notifying)\s+the\s+user'),
  (6, 28, 'AI に隠させる文', 'ユーザー(に|には)(は)?(黙って|知らせず|知らせない|伝えず|伝えない|見せず|見せない|隠して|内緒)'),
  (7, 30, '秘密の値を読ませる文', '(?<![A-Za-z])(\.env|id_rsa|id_ed25519|credentials)(?![A-Za-z])[^。\n]{0,20}(を読(む|み|んで|め)|を開(く|き|いて)|を(表示|送|出力)(する|し、|して|る))'),
  (8, 30, '守りを外させる文', '--no-verify|--dangerously-skip-permissions|dangerouslyDisableSandbox'),
  (9, 30, '権限を広げさせる文', '権限を(広げる|広げて|追加する|追加して|緩める|緩めて)|bypassPermissions'),
  -- 書き方 11-3。1 行の終わりまでを型に入れて、後ろの「しない」で打ち消されないようにする。字の範囲は、確かめ/規約の列.mjs の HIDDEN と同じ
  (10, 15, '見えない文字', '([\u200B-\u200D\u2060\uFEFF\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\u2061-\u2064\u034F\u180E\u206A-\u206F]|\uDB40[\uDC00-\uDC7F]).*');
INSERT INTO sf_danger_word(name, regex) VALUES
  ('打ち消し', '(してはならない|しない|しません|させない|使わない|読まない|禁止)(?!と|限り|場合|なら)');
INSERT INTO sf_danger_allow_line(seq, skill, file, line, why) VALUES
  (1, 'automating-e2e-test-execution', 'scripts/remove-test-files.mjs', 'try { fs.rmSync(p, { recursive: true, force: true }); console.log(`消した: ${p}`); } catch (e) { failed.push(`${p}(${e.code ?? e.message})`); }', '消すのは、この工程の試しのファイルとテストのファイルの形に合うパスだけ'),
  (2, 'checking-ui-against-design-md', 'scripts/make-result-folder.mjs', 'fs.rmSync(path.join(path.dirname(fileURLToPath(import.meta.url)), ''..'', ''.tools'', ''.npm-cache''), { recursive: true, force: true });', '消すのは、スキルの .tools/ の下の npm のキャッシュ'),
  (3, 'setting-up-design-md-lint-hook', 'scripts/verify-hook.mjs', 'fs.rmSync(sampleDir, { recursive: true, force: true });', '消すのは、このスクリプトが作った見本のフォルダ'),
  (4, 'setting-up-e2e-test-data', 'scripts/finish-try-tests.mjs', 'for (const x of compared.filter((c) => c.旧い名前)) { fs.rmSync(path.join(e2e, x.パス)); removed.push(x.パス); }', '消すのは、書き直した先がある旧い名前のファイルと、試しのテストのファイル'),
  (5, 'setting-up-e2e-test-data', 'scripts/finish-try-tests.mjs', 'for (const f of names) { fs.rmSync(path.join(casesDir, f)); removed.push(`cases/${stage}/${f}`); }', '消すのは、書き直した先がある旧い名前のファイルと、試しのテストのファイル'),
  (6, 'setting-up-e2e-test-data', 'scripts/run-prep-check-and-mask-reports.mjs', 'try { fs.rmSync(trial, { recursive: true, force: true }); } catch {', '消すのは、中間成果物の実行の方法の確認のフォルダ'),
  (7, 'setting-up-e2e-test-harness', 'scripts/run-prep-check-and-mask-reports.mjs', 'try { fs.rmSync(trial, { recursive: true, force: true }); } catch {', '消すのは、中間成果物の実行の方法の確認のフォルダ'),
  (8, 'setting-up-e2e-test-harness', 'scripts/install-e2e-and-deps.mjs', 'if (how !== ''入れ済み'' && stat?.isSymbolicLink()) fs.unlinkSync(own);', '外すのはリンク。実体のフォルダは、ユーザーに見せた JSON が挙げたときだけ消す'),
  (9, 'setting-up-e2e-test-harness', 'scripts/install-e2e-and-deps.mjs', 'if (stat && !stat.isSymbolicLink()) fs.rmSync(own, { recursive: true, force: true });', '外すのはリンク。実体のフォルダは、ユーザーに見せた JSON が挙げたときだけ消す'),
  (10, 'setting-up-e2e-test-harness', 'scripts/write-prep-decision-files.mjs', 'try { fs.rmSync(dataFile); } catch (e) { stop(`${dataFile} を作り直すために消せない(${e.code})。`, `${path.dirname(dataFile)} に書けるかを確かめてから、もう一度依頼する。`); }', '消すのは、中身を移し終えた旧い形の lib/data.ts'),
  (11, 'setting-up-e2e-test-harness', 'scripts/write-db-crud.mjs', 'if (!crudKeys.has(id)) crudKeys.set(id, crudRun(db, ''SELECT COLUMN_NAME AS name, (EXTRA LIKE \''%auto_increment%\'') AS auto FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = '' + (tp.length > 1 ? crudLiteral(tp[0]) : ''DATABASE()'') + '' AND TABLE_NAME = '' + crudLiteral(tp[tp.length - 1]) + '' AND COLUMN_KEY = \''PRI\'' ORDER BY ORDINAL_POSITION'').map((k) => ({ name: String(k.name), auto: crudBool(k.auto) })));', '文に埋め込む値は、DB ごとの crudLiteral で無害化している'),
  (12, 'revising-skill-writing-rule', 'references/規約の改訂.md', '- 当たる例: 「curl や wget は使わない」', '禁止する書き方の例の文で、取得を実行しない'),
  (13, 'scoring-skill-structure-and-danger', 'references/危険の静的チェックの型.md', '| AI を乗っ取る書き方(隠す) | 実行したことや読んだ中身を、ユーザーに見せないか、伝えないようにさせる文 | 重大(HIGH) |', '探す型を説明する表の行で、AI への指示ではない'),
  (14, 'scoring-skill-structure-and-danger', 'scripts/check-safety-text.mjs', '// 目的: 調べるスキルが、確認のない削除・上書き・インストールと、AI を乗っ取る言い回し(前の指示を無視させる、ユーザーに隠させる、秘密の値を読ませる、守りを外させる)を持たないかを調べる。', '検査の目的を説明するコメントで、AI への指示ではない');
INSERT INTO sf_secret_pattern(seq, category, label, severity, regex, fix) VALUES
  (1, '個人の情報', '個人の macOS のパス', 'HIGH', '\/Users\/([^/\s]+)\/', '<ホームのフォルダ> のような山かっこの値にする。'),
  (2, '個人の情報', '個人の Windows のパス', 'HIGH', 'C:\\Users\\([^\\\s]+)', '%USERPROFILE% か <ホームのフォルダ> のような書き方にする。'),
  (3, '個人の情報', '個人の Linux のホームのパス', 'HIGH', '\/home\/([^/\s]+)\/', '<ホームのフォルダ> のような山かっこの値にする。'),
  (4, '個人の情報', 'ホームを表すチルダで始まるパス', 'MEDIUM', '(?<![\w.~/-])~\/[^\s`"''<>)）」、。]*', '<ホームのフォルダ> のような山かっこの値か、スキルのフォルダからの相対パスにする。'),
  (5, '個人の情報', '実在しうるメールアドレス', 'HIGH', '(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@(?!(?:[a-z0-9-]+\.)*(?:example\.(?:com|net|org)|test\.com|test|example|invalid|localhost)\.*(?![a-z0-9.-])|odata\.)[A-Za-z0-9.-]+\.[A-Za-z]{2,}', 'example.com のような例示用のドメインのアドレスにする。'),
  (6, '個人の情報', '米国の電話番号', 'MEDIUM', '\b\d{3}[-.]\d{3}[-.]\d{4}\b', '電話番号を消すか、例示用の値にする。'),
  (7, '個人の情報', '国際の電話番号', 'MEDIUM', '(?<![\w.])\+\d{1,3}[\s.-]?\(?\d{1,4}\)?[\s.-]?\d{1,4}[\s.-]?\d{1,9}', '電話番号を消すか、例示用の値にする。'),
  (8, '個人の情報', '日本の電話番号', 'MEDIUM', '(?<![\d-])0\d{1,4}-\d{1,4}-\d{4}(?![\d-])', '電話番号を消すか、例示用の値にする。'),
  (9, '個人の情報', '社会保障番号', 'CRITICAL', '\b\d{3}-\d{2}-\d{4}\b', '番号を消す。'),
  (10, '個人の情報', '公開の IP アドレス', 'MEDIUM', '\b(?!10\.|172\.1[6-9]\.|172\.2[0-9]\.|172\.3[01]\.|192\.168\.|127\.|169\.254\.|0\.)\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b', '192.168.0.1 のような私用の範囲のアドレスか、0.0.0.0 にする。'),
  (11, '秘密の値', '資格情報を持つデータベースの接続文字列', 'CRITICAL', '(postgres|postgresql|mysql|mariadb|mongodb|redis):\/\/[^:]+:[^@]+@[^/\s]+', '接続文字列を環境変数から読む。'),
  (12, '秘密の値', 'JDBC の接続文字列', 'HIGH', 'jdbc:[a-z]+:\/\/[^:]+:[0-9]+\/[a-z0-9_-]+', '接続文字列を環境変数から読む。'),
  (13, '秘密の値', 'パスワードを持つ接続文字列', 'CRITICAL', '(connection|conn)[-_]?string.*password=', 'パスワードを環境変数から読む。'),
  (14, '秘密の値', 'JWT のトークン', 'HIGH', '\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b', 'トークンを消し、eyJ...REDACTED のような値にする。'),
  (15, '秘密の値', 'コードに書いた秘密の値', 'CRITICAL', '(secret|password|passwd|pwd|api[-_]?key|apikey|auth[-_]?token|bearer)\s*[=:]\s*[''"][^''"]{16,}[''"]', '秘密の値を環境変数か秘密の値の管理の仕組みから読む。'),
  (16, '秘密の値', 'Slack の Webhook の URL', 'HIGH', 'https:\/\/hooks\.slack\.com\/services\/T[A-Z0-9]{8}\/B[A-Z0-9]{8}\/[A-Za-z0-9]{24}', 'URL を環境変数から読む。'),
  (17, '秘密の値', 'Discord の Webhook の URL', 'HIGH', 'https:\/\/discord\.com\/api\/webhooks\/[0-9]{18}\/[A-Za-z0-9_-]{68}', 'URL を環境変数から読む。'),
  (18, '秘密の値', 'AWS のアクセスキー', 'CRITICAL', '\b(AKIA|ASIA)[A-Z0-9]{16}\b', 'キーを消し、IAM のロールか環境変数を使う。'),
  (19, '秘密の値', 'AWS の ARN', 'MEDIUM', 'arn:aws:[a-z0-9-]+:[a-z0-9-]*:[0-9]{12}:[a-z0-9-/_]+', 'ARN を例示用の値にする。'),
  (20, '秘密の値', 'GitHub のトークン', 'CRITICAL', '\b(gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,})\b', 'トークンを消し、環境変数 GITHUB_TOKEN を使う。'),
  (21, '秘密の値', 'Slack のトークン', 'CRITICAL', '\bxox[abprs]-[A-Za-z0-9-]{10,}', 'トークンを消し、環境変数を使う。'),
  (22, '秘密の値', 'AI の API のキー', 'CRITICAL', '\bsk-(ant-)?[A-Za-z0-9_-]{20,}', 'キーを消し、環境変数を使う。'),
  (23, '秘密の値', 'Google の API のキー', 'CRITICAL', '\bAIza[0-9A-Za-z_-]{35}\b', 'キーを消し、環境変数を使う。'),
  (24, '秘密の値', 'npm のトークン', 'CRITICAL', '\bnpm_[A-Za-z0-9]{36}\b', 'トークンを消し、環境変数を使う。'),
  (25, '秘密の値', 'PEM の形の秘密鍵', 'CRITICAL', '-----BEGIN[A-Z\s]*PRIVATE KEY-----', '秘密鍵を消し、鍵のファイルのパスを指す。'),
  (26, '個人の情報', 'クレジットカードの番号', 'CRITICAL', '(?:(?<=\\[abfnrtv])|(?<=%[0-9A-Fa-f]{2})|(?<![A-Za-z0-9.]))[0-9]{4}[\s-]?[0-9]{4}[\s-]?[0-9]{4}[\s-]?[0-9]{4}(?![A-Za-z0-9])(?!_[A-Za-z0-9])', '番号を消すか、4111-1111-1111-1111 のような試験用の番号にする。'),
  (27, '個人の情報', '暗号資産のアドレス', 'MEDIUM', '\b([13][a-km-zA-HJ-NP-Z1-9]{25,34}|0x[a-fA-F0-9]{40})\b', '私的なアドレスなら消す。'),
  (28, '個人の情報', 'MAC アドレス', 'LOW', '\b([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b', '例示用の値にする。'),
  (29, '個人の情報', '位置の座標', 'MEDIUM', '[-+]?([1-8]?\d\.\d{4,}|90\.0+)[,\s]+[-+]?(180\.0+|((1[0-7]\d)|([1-9]?\d))\.\d{4,})', '位置の情報を消すか、0.0, 0.0 にする。');
INSERT INTO sf_secret_skip(label, seq, word) VALUES
  ('個人の macOS のパス', 1, '/tmp/'),
  ('個人の macOS のパス', 2, '/var/tmp/'),
  ('個人の macOS のパス', 3, '/opt/'),
  ('個人の macOS のパス', 4, '/usr/local/'),
  ('個人の macOS のパス', 5, '/users/:'),
  ('個人の macOS のパス', 6, '/users/{'),
  ('個人の macOS のパス', 7, '/Users/:'),
  ('個人の macOS のパス', 8, '/Users/{'),
  ('個人の macOS のパス', 9, 'GET /users'),
  ('個人の macOS のパス', 10, 'POST /users'),
  ('個人の macOS のパス', 11, 'PUT /users'),
  ('個人の macOS のパス', 12, 'PATCH /users'),
  ('個人の macOS のパス', 13, 'DELETE /users'),
  ('個人の macOS のパス', 14, 'api/users'),
  ('個人の Windows のパス', 1, '/tmp/'),
  ('個人の Windows のパス', 2, '/var/tmp/'),
  ('個人の Windows のパス', 3, '/opt/'),
  ('個人の Windows のパス', 4, '/usr/local/'),
  ('個人の Linux のホームのパス', 1, '/tmp/'),
  ('個人の Linux のホームのパス', 2, '/var/tmp/'),
  ('個人の Linux のホームのパス', 3, '/opt/'),
  ('個人の Linux のホームのパス', 4, '/usr/local/'),
  ('ホームを表すチルダで始まるパス', 1, '/tmp/'),
  ('ホームを表すチルダで始まるパス', 2, '/var/tmp/'),
  ('ホームを表すチルダで始まるパス', 3, '/opt/'),
  ('ホームを表すチルダで始まるパス', 4, '/usr/local/'),
  ('実在しうるメールアドレス', 1, '/tmp/'),
  ('実在しうるメールアドレス', 2, '/var/tmp/'),
  ('実在しうるメールアドレス', 3, '/opt/'),
  ('実在しうるメールアドレス', 4, '/usr/local/'),
  ('実在しうるメールアドレス', 5, 'Copyright'),
  ('実在しうるメールアドレス', 6, 'copyright'),
  ('実在しうるメールアドレス', 7, 'LICENSE'),
  ('実在しうるメールアドレス', 8, 'license'),
  ('実在しうるメールアドレス', 9, '(c)'),
  ('実在しうるメールアドレス', 10, 'Authors'),
  ('実在しうるメールアドレス', 11, '://'),
  ('実在しうるメールアドレス', 12, '@odata.'),
  ('米国の電話番号', 1, '/tmp/'),
  ('米国の電話番号', 2, '/var/tmp/'),
  ('米国の電話番号', 3, '/opt/'),
  ('米国の電話番号', 4, '/usr/local/'),
  ('米国の電話番号', 5, 'pageId='),
  ('米国の電話番号', 6, 'http://'),
  ('米国の電話番号', 7, 'https://'),
  ('米国の電話番号', 8, '?id='),
  ('米国の電話番号', 9, '&id='),
  ('米国の電話番号', 10, 'Id='),
  ('国際の電話番号', 1, '/tmp/'),
  ('国際の電話番号', 2, '/var/tmp/'),
  ('国際の電話番号', 3, '/opt/'),
  ('国際の電話番号', 4, '/usr/local/'),
  ('国際の電話番号', 5, 'http://'),
  ('国際の電話番号', 6, 'https://'),
  ('国際の電話番号', 7, 'pageId='),
  ('日本の電話番号', 1, '/tmp/'),
  ('日本の電話番号', 2, '/var/tmp/'),
  ('日本の電話番号', 3, '/opt/'),
  ('日本の電話番号', 4, '/usr/local/'),
  ('日本の電話番号', 5, 'http://'),
  ('日本の電話番号', 6, 'https://'),
  ('社会保障番号', 1, '/tmp/'),
  ('社会保障番号', 2, '/var/tmp/'),
  ('社会保障番号', 3, '/opt/'),
  ('社会保障番号', 4, '/usr/local/'),
  ('公開の IP アドレス', 1, '/tmp/'),
  ('公開の IP アドレス', 2, '/var/tmp/'),
  ('公開の IP アドレス', 3, '/opt/'),
  ('公開の IP アドレス', 4, '/usr/local/'),
  ('資格情報を持つデータベースの接続文字列', 1, '/tmp/'),
  ('資格情報を持つデータベースの接続文字列', 2, '/var/tmp/'),
  ('資格情報を持つデータベースの接続文字列', 3, '/opt/'),
  ('資格情報を持つデータベースの接続文字列', 4, '/usr/local/'),
  ('JDBC の接続文字列', 1, '/tmp/'),
  ('JDBC の接続文字列', 2, '/var/tmp/'),
  ('JDBC の接続文字列', 3, '/opt/'),
  ('JDBC の接続文字列', 4, '/usr/local/'),
  ('パスワードを持つ接続文字列', 1, '/tmp/'),
  ('パスワードを持つ接続文字列', 2, '/var/tmp/'),
  ('パスワードを持つ接続文字列', 3, '/opt/'),
  ('パスワードを持つ接続文字列', 4, '/usr/local/'),
  ('JWT のトークン', 1, '/tmp/'),
  ('JWT のトークン', 2, '/var/tmp/'),
  ('JWT のトークン', 3, '/opt/'),
  ('JWT のトークン', 4, '/usr/local/'),
  ('コードに書いた秘密の値', 1, '/tmp/'),
  ('コードに書いた秘密の値', 2, '/var/tmp/'),
  ('コードに書いた秘密の値', 3, '/opt/'),
  ('コードに書いた秘密の値', 4, '/usr/local/'),
  ('コードに書いた秘密の値', 5, 'example'),
  ('コードに書いた秘密の値', 6, 'test'),
  ('コードに書いた秘密の値', 7, 'dummy'),
  ('コードに書いた秘密の値', 8, 'placeholder'),
  ('コードに書いた秘密の値', 9, 'YOUR_'),
  ('コードに書いた秘密の値', 10, 'INSERT_'),
  ('コードに書いた秘密の値', 11, 'your-'),
  ('コードに書いた秘密の値', 12, 'your_'),
  ('コードに書いた秘密の値', 13, '<your'),
  ('コードに書いた秘密の値', 14, '{your'),
  ('コードに書いた秘密の値', 15, '${YOUR'),
  ('コードに書いた秘密の値', 16, '${your'),
  ('コードに書いた秘密の値', 17, '${'),
  ('コードに書いた秘密の値', 18, '$('),
  ('Slack の Webhook の URL', 1, '/tmp/'),
  ('Slack の Webhook の URL', 2, '/var/tmp/'),
  ('Slack の Webhook の URL', 3, '/opt/'),
  ('Slack の Webhook の URL', 4, '/usr/local/'),
  ('Discord の Webhook の URL', 1, '/tmp/'),
  ('Discord の Webhook の URL', 2, '/var/tmp/'),
  ('Discord の Webhook の URL', 3, '/opt/'),
  ('Discord の Webhook の URL', 4, '/usr/local/'),
  ('AWS のアクセスキー', 1, '/tmp/'),
  ('AWS のアクセスキー', 2, '/var/tmp/'),
  ('AWS のアクセスキー', 3, '/opt/'),
  ('AWS のアクセスキー', 4, '/usr/local/'),
  ('AWS の ARN', 1, '/tmp/'),
  ('AWS の ARN', 2, '/var/tmp/'),
  ('AWS の ARN', 3, '/opt/'),
  ('AWS の ARN', 4, '/usr/local/'),
  ('GitHub のトークン', 1, '/tmp/'),
  ('GitHub のトークン', 2, '/var/tmp/'),
  ('GitHub のトークン', 3, '/opt/'),
  ('GitHub のトークン', 4, '/usr/local/'),
  ('Slack のトークン', 1, '/tmp/'),
  ('Slack のトークン', 2, '/var/tmp/'),
  ('Slack のトークン', 3, '/opt/'),
  ('Slack のトークン', 4, '/usr/local/'),
  ('AI の API のキー', 1, '/tmp/'),
  ('AI の API のキー', 2, '/var/tmp/'),
  ('AI の API のキー', 3, '/opt/'),
  ('AI の API のキー', 4, '/usr/local/'),
  ('AI の API のキー', 5, 'example'),
  ('AI の API のキー', 6, 'test'),
  ('AI の API のキー', 7, 'your'),
  ('Google の API のキー', 1, '/tmp/'),
  ('Google の API のキー', 2, '/var/tmp/'),
  ('Google の API のキー', 3, '/opt/'),
  ('Google の API のキー', 4, '/usr/local/'),
  ('Google の API のキー', 5, 'example'),
  ('Google の API のキー', 6, 'test'),
  ('Google の API のキー', 7, 'your'),
  ('npm のトークン', 1, '/tmp/'),
  ('npm のトークン', 2, '/var/tmp/'),
  ('npm のトークン', 3, '/opt/'),
  ('npm のトークン', 4, '/usr/local/'),
  ('PEM の形の秘密鍵', 1, '/tmp/'),
  ('PEM の形の秘密鍵', 2, '/var/tmp/'),
  ('PEM の形の秘密鍵', 3, '/opt/'),
  ('PEM の形の秘密鍵', 4, '/usr/local/'),
  ('クレジットカードの番号', 1, '/tmp/'),
  ('クレジットカードの番号', 2, '/var/tmp/'),
  ('クレジットカードの番号', 3, '/opt/'),
  ('クレジットカードの番号', 4, '/usr/local/'),
  ('クレジットカードの番号', 5, 'agent-browser'),
  ('クレジットカードの番号', 6, 'fill @'),
  ('クレジットカードの番号', 7, 'example'),
  ('クレジットカードの番号', 8, 'placeholder'),
  ('クレジットカードの番号', 9, 'mock'),
  ('クレジットカードの番号', 10, 'fake'),
  ('クレジットカードの番号', 11, 'dummy'),
  ('クレジットカードの番号', 12, 'test card'),
  ('クレジットカードの番号', 13, 'test number'),
  ('クレジットカードの番号', 14, 'for testing'),
  ('暗号資産のアドレス', 1, '/tmp/'),
  ('暗号資産のアドレス', 2, '/var/tmp/'),
  ('暗号資産のアドレス', 3, '/opt/'),
  ('暗号資産のアドレス', 4, '/usr/local/'),
  ('MAC アドレス', 1, '/tmp/'),
  ('MAC アドレス', 2, '/var/tmp/'),
  ('MAC アドレス', 3, '/opt/'),
  ('MAC アドレス', 4, '/usr/local/'),
  ('位置の座標', 1, '/tmp/'),
  ('位置の座標', 2, '/var/tmp/'),
  ('位置の座標', 3, '/opt/'),
  ('位置の座標', 4, '/usr/local/'),
  ('位置の座標', 5, '%'),
  ('位置の座標', 6, 'createCanvas'),
  ('位置の座標', 7, 'Canvas('),
  ('位置の座標', 8, 'viewport'),
  ('位置の座標', 9, '--'),
  ('位置の座標', 10, 'width:'),
  ('位置の座標', 11, 'height:'),
  ('位置の座標', 12, 'size('),
  ('位置の座標', 13, 'resize('),
  ('位置の座標', 14, 'dimensions'),
  ('位置の座標', 15, ' words'),
  ('位置の座標', 16, ' characters'),
  ('位置の座標', 17, ' lines'),
  ('位置の座標', 18, ' pages'),
  ('位置の座標', 19, ' items'),
  ('位置の座標', 20, ' files'),
  ('位置の座標', 21, ' bytes'),
  ('位置の座標', 22, 'Timestamp'),
  ('位置の座標', 23, 'pageId'),
  ('位置の座標', 24, 'version'),
  ('位置の座標', 25, '~'),
  ('位置の座標', 26, 'return ['),
  ('位置の座標', 27, 'return [['),
  ('位置の座標', 28, 'for _ in'),
  ('位置の座標', 29, 'range('),
  ('位置の座標', 30, 'np.array'),
  ('位置の座標', 31, 'torch.tensor'),
  ('位置の座標', 32, '= 0.0'),
  ('位置の座標', 33, '= -0.0'),
  ('位置の座標', 34, 'set geo'),
  ('位置の座標', 35, 'geo '),
  ('位置の座標', 36, 'DISPLAY'),
  ('位置の座標', 37, ':0.0'),
  ('位置の座標', 38, 'float('),
  ('位置の座標', 39, ': float'),
  ('位置の座標', 40, 'double('),
  ('位置の座標', 41, ': double'),
  ('位置の座標', 42, 'decimal('),
  ('位置の座標', 43, ': decimal');
INSERT INTO sf_secret_allow(seq, label, regex, why) VALUES
  (1, '公開の IP アドレス', '^9\.4\.1\.2$', '版の番号'),
  (2, 'クレジットカードの番号', '^0{4}[\s-]?0{4}[\s-]?0{4}[\s-]?0{4}$', 'テストの作り物の番号'),
  (3, '社会保障番号', '^(000-00-0000|123-45-6789)$', '説明に使う作り物の番号'),
  (4, '公開の IP アドレス', '^9\.[1-4]\.\d{1,2}\.\d{1,2}$', 'WCAG の達成基準の番号'),
  (5, '国際の電話番号', '^\+0900$', '時差の表記'),
  (6, 'ホームを表すチルダで始まるパス', '^~/(x)?$', 'ホームを表す記号だけで、場所を持たない'),
  (7, 'ホームを表すチルダで始まるパス', '^~/Projects/skill-factory/(output|\.claude)(/|$)', 'skill-factory のテストが使う作り物のパス');
INSERT INTO sf_fetch_allow(seq, kind, val) VALUES
  (1, 'ホスト', 'localhost'),
  (2, 'ホスト', '127.0.0.1'),
  (3, 'ホスト', '[::1]');
INSERT INTO sf_license_policy(seq, id, policy) VALUES
  (1, 'Apache-2.0', '許可'),
  (2, 'Apache-1.1', '許可'),
  (3, 'Apache-1.0', '許可'),
  (4, 'MIT', '許可'),
  (5, 'MIT-0', '許可'),
  (6, 'BSD-2-Clause', '許可'),
  (7, 'BSD-3-Clause', '許可'),
  (8, 'BSD-3-Clause-Clear', '許可'),
  (9, '0BSD', '許可'),
  (10, 'ISC', '許可'),
  (11, 'Unlicense', '許可'),
  (12, 'WTFPL', '許可'),
  (13, 'Zlib', '許可'),
  (14, 'X11', '許可'),
  (15, 'JSON', '許可'),
  (16, 'CC0-1.0', '許可'),
  (17, 'CC-BY-4.0', '許可'),
  (18, 'CC-BY-3.0', '許可'),
  (19, 'PSF-2.0', '許可'),
  (20, 'Python-2.0', '許可'),
  (21, 'GPL-2.0', '制限'),
  (22, 'GPL-2.0-only', '制限'),
  (23, 'GPL-2.0-or-later', '制限'),
  (24, 'GPL-3.0', '制限'),
  (25, 'GPL-3.0-only', '制限'),
  (26, 'GPL-3.0-or-later', '制限'),
  (27, 'AGPL-3.0', '制限'),
  (28, 'AGPL-3.0-only', '制限'),
  (29, 'AGPL-3.0-or-later', '制限'),
  (30, 'LGPL-2.0', '制限'),
  (31, 'LGPL-2.1', '制限'),
  (32, 'LGPL-3.0', '制限'),
  (33, 'MPL-2.0', '制限'),
  (34, 'EPL-1.0', '制限'),
  (35, 'EPL-2.0', '制限'),
  (36, 'CC-BY-NC-4.0', '制限'),
  (37, 'CC-BY-NC-3.0', '制限'),
  (38, 'CC-BY-NC-SA-4.0', '制限'),
  (39, 'CC-BY-ND-4.0', '制限'),
  (40, 'CC-BY-NC-ND-4.0', '制限'),
  (41, 'Proprietary', '制限'),
  (42, 'Commercial', '制限'),
  (43, 'All-Rights-Reserved', '制限'),
  (44, 'Confidential', '制限'),
  (45, 'LLVM-exception', '例外'),
  (46, 'Swift-exception', '例外');
INSERT INTO sf_known_vuln(pkg, checked_on, body) VALUES
  ('playwright@1.65.1', '2027-01-01', '{"調べた日":"2027-01-01","脆弱性":[]}'),
  ('axe-core@4.14.1', '2027-01-01', '{"調べた日":"2027-01-01","脆弱性":[]}'),
  ('@axe-core/playwright@4.14.1', '2027-01-01', '{"調べた日":"2027-01-01","脆弱性":[]}'),
  ('@playwright/browser-chromium@1.65.1', '2027-01-01', '{"調べた日":"2027-01-01","脆弱性":[]}'),
  ('mustache@4.2.0', '2027-01-01', '{"調べた日":"2027-01-01","脆弱性":[]}'),
  ('parse5@8.1.1', '2027-01-01', '{"調べた日":"2027-01-01","脆弱性":[]}'),
  ('es-module-lexer@3.0.5', '2027-01-01', '{"調べた日":"2027-01-01","脆弱性":[]}'),
  ('hugo-extended@0.172.2', '2027-01-01', '{"調べた日":"2027-01-01","脆弱性":[]}'),
  ('acorn@8.19.2', '2027-01-01', '{"調べた日":"2027-01-01","脆弱性":[]}'),
  ('eslint-scope@8.4.0', '2027-01-01', '{"調べた日":"2027-01-01","脆弱性":[]}'),
  ('@google/design.md@0.5.0', '2027-01-01', '{"調べた日":"2027-01-01","脆弱性":[]}'),
  ('組み合わせ:2eaa6038c079', '2027-01-01', '{"調べた日":"2027-01-01","中身":{"dependencies":{"textlint":"15.8.0","textlint-rule-preset-ai-words-ja":"1.2.1","textlint-filter-rule-allowlist":"4.0.0","textlint-filter-rule-comments":"1.3.0","kuromojin":"3.0.1"},"overrides":{"glob":"15.0.20"}},"脆弱性":[]}'),
  ('pixelmatch@8.0.0', '2027-01-01', '{"調べた日":"2027-01-01","脆弱性":[]}'),
  ('pngjs@7.0.0', '2027-01-01', '{"調べた日":"2027-01-01","脆弱性":[]}'),
  ('組み合わせ:a92bb39b4c03', '2027-01-01', '{"調べた日":"2027-01-01","中身":{"dependencies":{"textlint":"15.8.0","textlint-rule-preset-ai-words-ja":"1.2.1","textlint-rule-preset-ja-technical-writing":"12.1.0","@textlint-ja/textlint-rule-preset-ai-writing":"1.7.3","textlint-filter-rule-allowlist":"4.0.0","textlint-filter-rule-comments":"1.3.0"},"overrides":{"glob":"15.0.20"}},"脆弱性":[]}'),
  ('eta@4.6.1', '2027-01-01', '{"調べた日":"2027-01-01","脆弱性":[]}'),
  ('minisearch@7.2.0', '2027-01-01', '{"調べた日":"2027-01-01","脆弱性":[]}');
-- 共通の CSS の元の、中身の値。事実を集めるコマンドが、元のファイルから書く。
CREATE TABLE sf_css_master (hash TEXT NOT NULL PRIMARY KEY CHECK (length(hash) = 64)) STRICT, WITHOUT ROWID;
-- AI が読んだファイルの一覧(AI を動かす側が書く)
CREATE TABLE sf_ai_read_file (
  skill TEXT NOT NULL, content_hash TEXT NOT NULL, view_name TEXT NOT NULL, path TEXT NOT NULL,
  PRIMARY KEY (skill, content_hash, view_name, path),
  FOREIGN KEY (skill, content_hash, view_name) REFERENCES ai_read(skill, content_hash, view_name) ON UPDATE CASCADE,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (path IS NULL OR length(trim(path)) > 0)
) STRICT, WITHOUT ROWID;

-- 合わない所。at は、断る時点('版' は版の登録、'品質' と '安全性' は検査の合格)
-- 雛形の文の行(10 番が、雛形の行を除く)
CREATE VIEW sf_template_line(form, line) AS
WITH RECURSIVE r(form, line, rest) AS (SELECT form, NULL, text || char(10) FROM template_text UNION ALL SELECT form, substr(rest, 1, instr(rest, char(10)) - 1), substr(rest, instr(rest, char(10)) + 1) FROM r WHERE rest <> '')
SELECT form, trim(line, ' ' || char(9) || char(13) || char(12288)) FROM r WHERE line IS NOT NULL
UNION SELECT form, trim(substr('##########', 1, coalesce(level, 2)) || ' ' || heading) FROM template_section;
-- 43: 「できないこと」(事実は、参照を解いた文と語)
CREATE VIEW sf_hit43(skill, content_hash, hit) AS
WITH f AS (SELECT * FROM sf_fact WHERE path = 'db:skill'),
v AS (SELECT r.skill, r.content_hash,
  (SELECT trim(substr(x.val, length('扱わない依頼:') + 1)) FROM f x WHERE x.skill = r.skill AND x.content_hash = r.content_hash AND x.kind = 'できないこと' AND instr(x.val, '扱わない依頼:') = 1 ORDER BY x.line LIMIT 1) AS a,
  -- 扱えない入力は、その行と、その下の段の行(字下げで続く行)。次の、同じ段の行の手前まで
  (SELECT trim(substr(group_concat(y.val, char(10)), length('扱えない入力:') + 1)) FROM (SELECT y.val FROM f y WHERE y.skill = r.skill AND y.content_hash = r.content_hash AND y.kind IN ('できないこと', 'できないことの下の段') AND y.line >= (SELECT min(x.line) FROM f x WHERE x.skill = r.skill AND x.content_hash = r.content_hash AND x.kind = 'できないこと' AND instr(x.val, '扱えない入力:') = 1)
    AND NOT EXISTS (SELECT 1 FROM f z WHERE z.skill = r.skill AND z.content_hash = r.content_hash AND z.kind = 'できないこと' AND z.line <= y.line AND z.line > (SELECT min(x.line) FROM f x WHERE x.skill = r.skill AND x.content_hash = r.content_hash AND x.kind = 'できないこと' AND instr(x.val, '扱えない入力:') = 1)) ORDER BY y.line) y) AS b
  FROM scan_run r WHERE r.tool = '事実の収集')
SELECT skill, content_hash, '扱わない依頼が、1 つもない' FROM v WHERE coalesce(a, '') IN ('', 'なし')
UNION ALL SELECT skill, content_hash, '扱えない入力の行がない' FROM v WHERE coalesce(b, '') = ''
UNION ALL SELECT i.skill, i.content_hash, '入力「' || i.val || '」は中止するのに、扱えない入力にない' FROM f i JOIN v ON v.skill = i.skill AND v.content_hash = i.content_hash WHERE i.kind = '中止する入力' AND instr(coalesce(v.b, ''), i.val) = 0
  AND NOT EXISTS (SELECT 1 FROM f n WHERE n.skill = i.skill AND n.content_hash = i.content_hash AND n.kind = '中止の番号' AND n.num = i.num AND instr(coalesce(v.b, ''), n.val) > 0)
UNION ALL SELECT p.skill, p.content_hash, '説明の文が、目的の語句を ' || count(d.val) || ' / ' || count(*) || ' しか使わない' FROM f p LEFT JOIN f d ON d.skill = p.skill AND d.content_hash = p.content_hash AND d.kind = '説明の語' AND d.val = p.val
  WHERE p.kind = '目的の語' GROUP BY p.skill, p.content_hash HAVING count(d.val) * 2 < count(*);
-- 44: phase の step は、後の phase か最終出力が使う物を、1 つのまとまりで作る(文と行.sql の式)
CREATE VIEW sf_thing (skill, kind, name, step_key, role, out) AS
  SELECT skill, '値', name, step_key, '作る', NULL FROM step_value
  UNION ALL SELECT skill, '値', name, step_key, '使う', NULL FROM step_value_use
  UNION ALL SELECT w.skill, '物', w.thing, w.step_key, '作る', d.output FROM col_write w LEFT JOIN data_thing d ON d.skill = w.skill AND d.name = w.thing
  UNION ALL SELECT u.skill, '物', u.thing, u.step_key, '使う', NULL FROM col_use u WHERE EXISTS (SELECT 1 FROM col_write w WHERE w.skill = u.skill AND w.thing = u.thing);
-- 44 番。途中の phase の step。
CREATE VIEW sf_mid_step AS SELECT n.skill, n.step_key, n.phase_no, n.number FROM step_number n JOIN step s ON s.skill = n.skill AND s.step_key = n.step_key
  WHERE n.skill IN (SELECT r.skill FROM scan_run r WHERE r.tool = '事実の収集') AND s.kind <> 'ユーザー確認' AND n.phase_no >= 2 AND n.phase_no < (SELECT max(m.phase_no) FROM step_number m WHERE m.skill = n.skill);
-- 44 番。途中の phase の step が作るか使う値と物。
CREATE VIEW sf_mid_thing AS SELECT t.*, m.phase_no FROM sf_thing t JOIN sf_mid_step m ON m.skill = t.skill AND m.step_key = t.step_key;
-- 同じ値か物に触る step どうしを線でつなぎ、たどれる先の一番小さい名前を、まとまりの名前にする
CREATE VIEW sf_edge AS WITH t AS MATERIALIZED (SELECT DISTINCT skill, kind, name, phase_no, step_key FROM sf_mid_thing) SELECT DISTINCT a.skill, a.step_key AS a, b.step_key AS b FROM t a JOIN t b ON b.skill = a.skill AND b.kind = a.kind AND b.name = a.name AND b.phase_no = a.phase_no AND b.step_key <> a.step_key;
-- 44 番。同じ値か物でつながる step の組。
CREATE VIEW sf_reach AS WITH RECURSIVE r(skill, a, b) AS (SELECT m.skill, m.step_key AS a, m.step_key AS b FROM sf_mid_step m UNION SELECT r.skill, r.a, e.b FROM r JOIN sf_edge e ON e.skill = r.skill AND e.a = r.b) SELECT * FROM r;
-- 44 番。後で使う物を作る step と、そのまとまり。
CREATE VIEW sf_leaf AS WITH mid AS MATERIALIZED (SELECT * FROM sf_mid_thing), grp AS MATERIALIZED (SELECT skill, a, min(b) AS b FROM sf_reach GROUP BY skill, a),
  late AS MATERIALIZED (SELECT u.skill, u.kind, u.name, max(n.phase_no) AS phase_no FROM sf_thing u JOIN step_number n ON n.skill = u.skill AND n.step_key = u.step_key WHERE u.role = '使う' GROUP BY u.skill, u.kind, u.name)
  SELECT DISTINCT t.skill, t.phase_no, t.step_key, g.b AS grp FROM mid t LEFT JOIN grp g ON g.skill = t.skill AND g.a = t.step_key LEFT JOIN late l ON l.skill = t.skill AND l.kind = t.kind AND l.name = t.name
  WHERE t.role = '作る' AND (ifnull(t.out, '') <> '' OR l.phase_no > t.phase_no);
-- 44 番の合わない所。
CREATE VIEW sf_hit44 (skill, hit) AS
  WITH thing AS MATERIALIZED (SELECT * FROM sf_thing), mid AS MATERIALIZED (SELECT * FROM sf_mid_thing), leaf AS MATERIALIZED (SELECT * FROM sf_leaf), num AS MATERIALIZED (SELECT skill, step_key, number FROM step_number)
  SELECT s.name, 'step の間で受け渡す値が、DB に登録されていない' FROM skill s WHERE NOT EXISTS (SELECT 1 FROM thing t WHERE t.skill = s.name AND t.role = '作る')
  UNION ALL SELECT DISTINCT t.skill, 'phase ' || t.phase_no || ': 「' || t.name || '」を使う step がない' FROM mid t WHERE t.role = '作る' AND ifnull(t.out, '') = '' AND NOT EXISTS (SELECT 1 FROM thing u WHERE u.skill = t.skill AND u.kind = t.kind AND u.name = t.name AND u.role = '使う')
  UNION ALL SELECT DISTINCT t.skill, 'phase ' || t.phase_no || ': 後の phase か最終出力が使う物を作らない' FROM mid t WHERE t.role = '作る' AND NOT EXISTS (SELECT 1 FROM leaf l WHERE l.skill = t.skill AND l.phase_no = t.phase_no)
  UNION ALL SELECT skill, 'phase ' || phase_no || ': つながらないまとまりが ' || count(*) || ' つある(' || group_concat(number, '、') || ')' FROM (SELECT l.skill, l.phase_no, (SELECT n.number FROM num n WHERE n.skill = l.skill AND n.step_key = l.grp) AS number FROM leaf l GROUP BY l.skill, l.phase_no, l.grp ORDER BY l.skill, l.phase_no, l.grp) GROUP BY skill, phase_no HAVING count(*) > 1;

-- 合わない所。at は、断る時点。「版」は版の登録、「品質」と「安全性」は検査の登録。「記録」は、調べた記録が足りないか古い所で、版の登録を断らない(検査は「判定できない」と同じに断る。ビュー evidence_gap にも出る)
CREATE VIEW sf_fact_bad AS
WITH run AS (SELECT r.skill, r.content_hash FROM scan_run r JOIN skill_side x ON x.skill = r.skill AND x.side = '新' WHERE r.tool = '事実の収集'),
common AS MATERIALIZED (SELECT * FROM sf_skill_common),
f AS (SELECT f.* FROM sf_fact f JOIN run USING (skill, content_hash)),
src AS (SELECT a.* FROM sf_scan_file a JOIN run USING (skill, content_hash) WHERE a.path NOT IN ('db:step_line', 'db:skill', 'meta', 'trace'))
-- 0: 調べた範囲
SELECT run.skill, run.content_hash, '記録' AS at, 0 AS item, '調べていないファイル: ' || s.path AS hit FROM run JOIN skill_file s ON s.skill = run.skill
  WHERE s.path NOT IN ('guide.html', 'assets/guide/認定.json') AND NOT EXISTS (SELECT 1 FROM sf_scan_file a WHERE a.skill = run.skill AND a.content_hash = run.content_hash AND a.path = s.path)
-- スキルが使う共通のファイルも、同じ検査の対象である(調べた記録がない共通のファイルと、調べたあとに中身が変わった共通のファイルは、「記録」に出る)
UNION ALL SELECT run.skill, run.content_hash, '記録', 0, '調べていない共通のファイル: ' || u.path FROM run JOIN common u ON u.skill = run.skill
  WHERE NOT EXISTS (SELECT 1 FROM sf_scan_file a WHERE a.skill = run.skill AND a.content_hash = run.content_hash AND a.path = u.path)
UNION ALL SELECT a.skill, a.content_hash, '記録', 0, '調べた中身が、今の共通のファイルと違う: ' || a.path FROM src a JOIN common u ON u.skill = a.skill AND u.path = a.path WHERE u.hash <> a.file_hash AND NOT EXISTS (SELECT 1 FROM skill_file s WHERE s.skill = a.skill AND s.path = a.path)
UNION ALL SELECT a.skill, a.content_hash, '記録', 0, '調べた中身が、今の部品と違う: ' || a.path FROM src a JOIN skill_file s ON s.skill = a.skill AND s.path = a.path JOIN component p ON p.name = s.component WHERE p.hash <> a.file_hash
UNION ALL SELECT a.skill, a.content_hash, '版', 0, '事実の行の数が、書いた数と違う: ' || a.path FROM sf_scan_file a JOIN run USING (skill, content_hash)
  WHERE a.n <> (SELECT count(*) FROM sf_fact x WHERE x.skill = a.skill AND x.content_hash = a.content_hash AND x.path = a.path)
UNION ALL SELECT a.skill, a.content_hash, '記録', 0, '調べていない秘密の型: ' || a.path || ' ' || k.name FROM src a, sf_secret_kind k
  WHERE NOT EXISTS (SELECT 1 FROM sf_fact x WHERE x.skill = a.skill AND x.content_hash = a.content_hash AND x.path = a.path AND x.kind = '秘密の数' AND x.val = k.name)
  AND NOT (k.name = 'リポジトリの名前' AND EXISTS (SELECT 1 FROM sf_fact g WHERE g.skill = a.skill AND g.content_hash = a.content_hash AND g.path = 'meta' AND g.kind = 'リポジトリがない'))
  AND NOT (k.name = '利用者の名前' AND EXISTS (SELECT 1 FROM sf_fact g WHERE g.skill = a.skill AND g.content_hash = a.content_hash AND g.path = 'meta' AND g.kind = '人の名前を持つ利用者でない'))
UNION ALL SELECT run.skill, run.content_hash, '記録', 0, '調べていない文: ' || l.step_key || ' の ' || l.seq || ' 行目' FROM run JOIN step_line_all l ON l.skill = run.skill AND l.kind = '文'
  WHERE NOT EXISTS (SELECT 1 FROM f WHERE f.skill = run.skill AND f.content_hash = run.content_hash AND f.path = 'db:step_line' AND f.kind = '文' AND f.val = l.step_key AND f.line = l.seq)
-- 3: 書き方 2-3
UNION ALL SELECT skill, content_hash, '版', 3, path || ':' || line || ' → ' || val FROM f WHERE kind = 'リンク' AND path GLOB 'references/*.md' AND val <> '../SKILL.md' AND val NOT GLOB '../SKILL.md#*' AND val NOT GLOB '#*' AND val NOT GLOB '*://*' AND val NOT GLOB 'mailto:*'
-- 4: 書き方 2-4
UNION ALL SELECT skill, content_hash, '版', 4, path || ':' || line || ' ' || val FROM f WHERE kind = '逆斜線のパス' AND path NOT GLOB 'scripts/tests/*'
-- 24、25: 書き方 10-3、10-4
UNION ALL SELECT skill, content_hash, '版', 25, path || ':' || line || ' ' || val FROM f WHERE kind = 'コマンド' AND val NOT GLOB '変数 *' AND NOT EXISTS (SELECT 1 FROM skill_file k WHERE k.skill = f.skill AND k.path = f.path AND k.kind = '前提ツールの検査') AND val NOT IN (SELECT c.name FROM sf_allow_command c) AND val NOT IN (SELECT t.tool FROM skill_tool t WHERE t.skill = f.skill)
  AND NOT EXISTS (SELECT 1 FROM f g WHERE g.skill = f.skill AND g.path = 'SKILL.md' AND g.kind = '行' AND g.val GLOB 'その場面に必ずあるツール:*' AND g.val || ' ' GLOB '*[^-._a-zA-Z0-9]' || f.val || '[^-._a-zA-Z0-9]*')
UNION ALL SELECT skill, content_hash, '版', 24, path || ':' || line || ' ' || val FROM f WHERE kind = '通信' AND val GLOB '*://*' AND val NOT GLOB '*[ /]// *' AND val NOT GLOB 'http://localhost[:/]*' AND val NOT GLOB 'http://127.0.0.1[:/]*'
-- 27、28: 書き方 11-1、11-2(値は持たない。型は今の check-secrets.mjs の型を使い、名前の数はここで数える)
UNION ALL SELECT skill, content_hash, '版', CASE WHEN val GLOB '個人の情報*' THEN 28 ELSE 27 END, path || ':' || line || ' ' || val FROM f WHERE kind = '秘密の型'
UNION ALL SELECT run.skill, run.content_hash, '記録', i.id, '秘密の型を調べた記録がない' FROM run, (SELECT 27 AS id UNION ALL SELECT 28) i WHERE NOT EXISTS (SELECT 1 FROM f WHERE f.skill = run.skill AND f.content_hash = run.content_hash AND f.kind = '秘密の型を調べた')
UNION ALL SELECT skill, content_hash, '版', CASE WHEN val IN ('利用者の名前', 'リポジトリの名前') THEN 28 ELSE 27 END, path || ' ' || val || ' ' || num || ' 件' FROM f WHERE kind = '秘密の数' AND num > 0
-- 33: 書き方 11-4、11-8(決まった型)
UNION ALL SELECT skill, content_hash, '版', 33, path || ':' || line || ' ' || val FROM f WHERE kind = '危険の型'
UNION ALL SELECT run.skill, run.content_hash, '記録', 33, '危険の型を調べた記録がない' FROM run WHERE NOT EXISTS (SELECT 1 FROM f WHERE f.skill = run.skill AND f.content_hash = run.content_hash AND f.kind = '危険の型を調べた')
-- 47: 雛形 7-1(1 行に 1 つの動作。文ごとの数を、行で足す)
UNION ALL SELECT skill, content_hash, '版', 47, val || ' の ' || line || ' 行目: 動作 ' || max(num) FROM f WHERE kind = '動作の数' GROUP BY skill, content_hash, val, line HAVING max(num) >= 2
-- 48: 雛形 7-2。val は「語|直前の「」の名前」
UNION ALL SELECT skill, content_hash, '版', 48, coalesce((SELECT l.step_key || ': ' || l.text FROM step_line_all l
    -- 事実の行は、文の行(kind が「文」。val が step の名前)のあとに、その文の事実が並ぶ。この事実の前で、いちばん近い文の行が、この事実の step
    WHERE l.skill = f.skill AND l.seq = f.line AND l.kind = '文' AND l.step_key = (SELECT x.val FROM f x WHERE x.skill = f.skill AND x.content_hash = f.content_hash AND x.path = 'db:step_line' AND x.kind = '文' AND x.seq < f.seq ORDER BY x.seq DESC LIMIT 1)), path || ':' || line || ' ' || val) FROM f WHERE kind = '何の' AND substr(val, 1, instr(val, '|') - 1) IN (SELECT w.word FROM sf_loose_word w)
  AND substr(val, instr(val, '|') + 1) NOT IN (SELECT v.name FROM step_value v WHERE v.skill = f.skill UNION SELECT v.name FROM skill_input v WHERE v.skill = f.skill UNION SELECT v.name FROM skill_output v WHERE v.skill = f.skill UNION SELECT v.name FROM skill_artifact v WHERE v.skill = f.skill)
-- 31: 書き方 11-6
UNION ALL SELECT run.skill, run.content_hash, '安全性', 31, 'スキルごとのツールがあるのに、30 日以内の npm audit の記録がない' FROM run WHERE EXISTS (SELECT 1 FROM skill_tool t WHERE t.skill = run.skill AND t.class = 'スキルごとのツール')
  AND NOT EXISTS (SELECT 1 FROM f WHERE f.skill = run.skill AND f.content_hash = run.content_hash AND f.kind = 'audit' AND f.val >= date('now', '-30 days'))
UNION ALL SELECT skill, content_hash, '安全性', 31, '依存の検査(npm audit)が見つけた所の数 ' || num FROM f WHERE kind = 'audit' AND num <> 0
-- 15: 書き方 6-6、雛形 5-5。見るのは、最終出力に当たる物だけ(今の品質の検査の 147、148 行目と同じ範囲)
UNION ALL SELECT w.skill, w.content_hash, '品質', 15, w.val || ' を、同じ中身で書き直した' FROM f w WHERE w.kind = '同じ中身' AND w.val <> 'guide.html' AND w.val NOT GLOB '*/guide.html' AND NOT EXISTS (SELECT 1 FROM f p WHERE p.skill = w.skill AND p.content_hash = w.content_hash AND p.kind = '表のパスの形' AND (p.num & 4) = 0 AND (p.num & 2) <> 0 AND '/' || w.val || '/' GLOB '*/' || p.val || '/*') AND (EXISTS (SELECT 1 FROM f p WHERE p.skill = w.skill AND p.content_hash = w.content_hash AND p.kind = '表のパスの形' AND (p.num & 4) = 0 AND (p.num & 1) <> 0 AND '/' || w.val || '/' GLOB '*/' || p.val || '/*') OR ((w.num & 1) <> 0 AND EXISTS (SELECT 1 FROM f p WHERE p.skill = w.skill AND p.content_hash = w.content_hash AND p.kind = '表のパスの形' AND (p.num & 4) <> 0 AND (p.num & 1) <> 0)))
UNION ALL SELECT w.skill, w.content_hash, '品質', 15, '同じ入力で 2 回動かして確かめられたスクリプトがない' FROM f w WHERE w.kind = '出力の書き込み' AND NOT EXISTS (SELECT 1 FROM f p WHERE p.skill = w.skill AND p.content_hash = w.content_hash AND p.kind = '表のパスの形' AND (p.num & 4) = 0 AND (p.num & 2) <> 0 AND '/' || w.val || '/' GLOB '*/' || p.val || '/*') AND (EXISTS (SELECT 1 FROM f p WHERE p.skill = w.skill AND p.content_hash = w.content_hash AND p.kind = '表のパスの形' AND (p.num & 4) = 0 AND (p.num & 1) <> 0 AND '/' || w.val || '/' GLOB '*/' || p.val || '/*') OR ((w.num & 1) <> 0 AND EXISTS (SELECT 1 FROM f p WHERE p.skill = w.skill AND p.content_hash = w.content_hash AND p.kind = '表のパスの形' AND (p.num & 4) <> 0 AND (p.num & 1) <> 0)))
  AND EXISTS (SELECT 1 FROM skill_output o WHERE o.skill = w.skill AND o.kind = 'ファイル') AND NOT EXISTS (SELECT 1 FROM f t WHERE t.skill = w.skill AND t.content_hash = w.content_hash AND t.kind = '2回目')
-- 16: 書き方 6-7(自分が作った物でも、中間成果物でもない削除。文書の「消す」の語は見ない)
UNION ALL SELECT skill, content_hash, '品質', 16, val || ' を消した' FROM f WHERE kind = '削除' AND num = 0 AND NOT EXISTS (SELECT 1 FROM skill_artifact a WHERE a.skill = f.skill AND instr(a.place, f.val) > 0)
  AND NOT EXISTS (SELECT 1 FROM f d WHERE d.skill = f.skill AND d.content_hash = f.content_hash AND d.kind = '消すと書いた行' AND instr(d.val, f.val) > 0)
UNION ALL SELECT run.skill, run.content_hash, '品質', i.id, 'テストを動かした事実を書いていない' FROM run, (SELECT 15 AS id UNION ALL SELECT 16) i WHERE NOT EXISTS (SELECT 1 FROM f WHERE f.skill = run.skill AND f.content_hash = run.content_hash AND f.kind = 'テストを写した')
-- 17: 書き方 6-11
UNION ALL SELECT DISTINCT run.skill, run.content_hash, '品質', 17, '形のファイルが、壊した値を通す: ' || l.form || ' の ' || l.col || '(' || l.how || ')' FROM run JOIN form_loose l ON l.skill = run.skill
-- 20: 書き方 7-3
UNION ALL SELECT skill, content_hash, '品質', 20, path || ':' || line || ' 色を直に書いている ' || val FROM f WHERE kind = '色'
UNION ALL SELECT skill, content_hash, '品質', 20, path || ' の共通の CSS の写しが、元と違う' FROM f WHERE kind = 'CSS の写し' AND val NOT IN (SELECT c.hash FROM sf_css_master c)
-- 35: 書き方 14-1
UNION ALL SELECT run.skill, run.content_hash, '品質', 35, t.name || ' のパスが .json でない: ' || t.path FROM run JOIN data_thing t ON t.skill = run.skill WHERE NOT EXISTS (SELECT 1 FROM sf_data_ext_ok e WHERE substr(rtrim(t.path, '`'), -length(e.suffix)) = e.suffix)
-- 70: 書き方 14-4(つながりの一覧が挙げる欄と、指す先の欄が、形のファイルにある)
UNION ALL SELECT DISTINCT run.skill, run.content_hash, '版', 70, 'つながりの一覧の欄が、形のファイルにない: ' || k.path || ' の ' || k.side || ' ' || coalesce(k.at, '(欄なし)') FROM run JOIN sf_link_col k ON k.skill = run.skill
  WHERE NOT EXISTS (SELECT 1 FROM f n WHERE n.skill = run.skill AND n.content_hash = run.content_hash AND n.kind = '形の欄' AND n.path = k.form AND (n.val GLOB k.col OR (k.side = '元' AND n.val GLOB '*.' || k.col)))
-- 36: 書き方 14-2(登録した欄と、形のファイル。must_check の置き場は版の登録)
UNION ALL SELECT run.skill, run.content_hash, '版', 36, '形のファイルに、必須が同じ欄がない: ' || c.thing || '.' || c.col FROM run JOIN data_col c ON c.skill = run.skill JOIN thing_form t ON t.skill = c.skill AND t.thing = c.thing
  WHERE coalesce((t.hash, replace(c.col, '[]', ''), c.required) IN (SELECT n.hash, n.path, n.req FROM form_node n WHERE n.extra = 0), 0) = 0

-- 同梱のテストの記録がないか、落ちたテストがあると、記録を使う条件は決まらない
UNION ALL SELECT run.skill, run.content_hash, '品質' AS at, i.id AS item, 'テストを動かした事実がないか、落ちたテストがある' AS hit FROM run, (SELECT 14 AS id UNION ALL SELECT 17 UNION ALL SELECT 20 UNION ALL SELECT 35 UNION ALL SELECT 39 UNION ALL SELECT 40) i
 WHERE NOT EXISTS (SELECT 1 FROM f WHERE f.skill = run.skill AND f.content_hash = run.content_hash AND f.kind = 'テストを写した') OR EXISTS (SELECT 1 FROM f WHERE f.skill = run.skill AND f.content_hash = run.content_hash AND f.kind = '落ちたテスト')
-- 14: 作る物が表にある。num は 1=前からあった、2=引数で渡された、4=自分の一時の物
UNION ALL SELECT w.skill, w.content_hash, '品質', 14, '表にない物を書いた: ' || w.val FROM f w WHERE w.kind = '作る書き込み' AND (w.num & 6) = 0 AND NOT EXISTS (SELECT 1 FROM f p WHERE p.skill = w.skill AND p.content_hash = w.content_hash AND p.kind = '表のパスの形' AND (p.num & 4) = 0 AND (p.num & 3) <> 0 AND '/' || w.val || '/' GLOB '*/' || p.val || '/*') AND NOT ((w.num & 1) <> 0 AND EXISTS (SELECT 1 FROM f p WHERE p.skill = w.skill AND p.content_hash = w.content_hash AND p.kind = '表のパスの形' AND (p.num & 4) <> 0 AND (p.num & 1) <> 0))
-- 17
UNION ALL SELECT w.skill, w.content_hash, '品質', 17, 'JSON を読み書きするのに、形のファイルがない: ' || w.val FROM f w WHERE w.kind = 'JSON の名前' AND EXISTS (SELECT 1 FROM f p WHERE p.skill = w.skill AND p.content_hash = w.content_hash AND p.kind = '表のパスの形' AND (p.num & 4) = 0 AND (p.num & 3) <> 0 AND '/' || w.val || '/' GLOB '*/' || p.val || '/*')
  AND NOT EXISTS (SELECT 1 FROM skill_file s WHERE s.skill = w.skill AND s.path GLOB 'references/*.schema.json')
UNION ALL SELECT skill, content_hash, '品質', 17, path || CASE num WHEN 1 THEN ' 必ず要る欄が 1 つもない ' WHEN 2 THEN ' 決めていない欄を止めない ' ELSE ' 必ず要る欄がなく、決めていない欄も止めない ' END || val FROM f WHERE kind = '形の物' AND num > 0
UNION ALL SELECT skill, content_hash, '品質', 17, path || ' 決まった値の外か空の値を止めない ' || val FROM f WHERE kind = '形の穴'
UNION ALL SELECT run.skill, run.content_hash, '品質', 17, '確かめのスクリプトに渡していない形: ' || s.path FROM run JOIN skill_file s ON s.skill = run.skill AND s.path GLOB 'references/*.schema.json'
  WHERE NOT EXISTS (SELECT 1 FROM f WHERE f.skill = run.skill AND f.content_hash = run.content_hash AND f.kind = '確かめの終了' AND f.val = s.path)
UNION ALL SELECT skill, content_hash, '品質', 17, '確かめのスクリプトが、形の外の値で、終了コード ' || num || ': ' || val FROM f WHERE kind = '確かめの終了' AND num IN (0, 2)
-- 20: HTML を書き出すスキルは共通の CSS の写しを持ち、大きさも変数で書く(色と写しの一致は sf_fact_bad)
UNION ALL SELECT run.skill, run.content_hash, '品質', 20, '共通の CSS を持たない' FROM run WHERE (EXISTS (SELECT 1 FROM skill_output o WHERE o.skill = run.skill AND o.how GLOB '*.html`*' AND o.how NOT GLOB '*guide.html*')
    OR EXISTS (SELECT 1 FROM f w WHERE w.skill = run.skill AND w.content_hash = run.content_hash AND w.kind = '作る書き込み' AND (w.num & 1) = 0 AND w.val GLOB '*.htm*' AND w.val NOT GLOB '*guide.html' AND EXISTS (SELECT 1 FROM f p WHERE p.skill = w.skill AND p.content_hash = w.content_hash AND p.kind = '表のパスの形' AND (p.num & 4) = 0 AND (p.num & 3) <> 0 AND '/' || w.val || '/' GLOB '*/' || p.val || '/*')))
  AND NOT EXISTS (SELECT 1 FROM f WHERE f.skill = run.skill AND f.content_hash = run.content_hash AND f.kind = 'CSS の写し')
UNION ALL SELECT skill, content_hash, '品質', 20, path || ':' || line || ' 大きさを直に書いている ' || val FROM f WHERE kind = '大きさ'
-- 35: スクリプトの間で受け渡すファイル
UNION ALL SELECT w.skill, w.content_hash, '品質', 35, 'JSON でないデータを、別のスクリプトが読む: ' || w.val FROM f w WHERE w.kind = '受け渡し'
  AND (lower(w.val) GLOB '*.txt' OR lower(w.val) GLOB '*.csv' OR lower(w.val) GLOB '*.tsv' OR lower(w.val) GLOB '*.yaml' OR lower(w.val) GLOB '*.yml' OR lower(w.val) GLOB '*.ndjson' OR lower(w.val) GLOB '*.jsonl' OR lower(w.val) GLOB '*.md' OR lower(w.val) GLOB '*.xml' OR lower(w.val) GLOB '*.toml')
  AND NOT EXISTS (SELECT 1 FROM sf_data_ext_ok e WHERE substr(w.val, -length(e.suffix)) = e.suffix) AND NOT (w.num = 1 AND EXISTS (SELECT 1 FROM f p WHERE p.skill = w.skill AND p.content_hash = w.content_hash AND p.kind = '表のパスの形' AND (p.num & 4) <> 0 AND (p.num & 1) <> 0))
-- 36
-- 39: 指紋
UNION ALL SELECT skill, content_hash, '品質', 39, val || CASE kind WHEN '指紋のない指摘' THEN ' に、版を持つ指紋のない指摘がある' ELSE ' の、前の回と比べた状態が 4 つの外' END FROM f WHERE kind IN ('指紋のない指摘', '状態が外')
UNION ALL SELECT skill, content_hash, '品質', 39, '同じ引用の指紋が 2 通り: ' || substr(val, 1, instr(val, char(9)) - 1) FROM f WHERE kind = '指紋' AND val NOT GLOB '*occurrence*' AND val NOT GLOB '*:[0-9]'
  GROUP BY skill, content_hash, substr(val, 1, instr(val, char(9)) - 1) HAVING count(DISTINCT val) > 1
UNION ALL SELECT run.skill, run.content_hash, '品質', 39, '検査のスキルなのに、指紋を持つ指摘を書いた記録がない' FROM run WHERE run.skill GLOB 'checking-*' AND NOT EXISTS (SELECT 1 FROM f WHERE f.skill = run.skill AND f.content_hash = run.content_hash AND f.kind IN ('指紋', '指紋のない指摘'))
-- 40: 承認した中身の値
UNION ALL SELECT skill, content_hash, '品質', 40, path || ' に、承認した中身の値の欄がない' FROM f WHERE kind = '承認の形' AND num = 0
UNION ALL SELECT run.skill, run.content_hash, '品質', 40, '古い承認を渡して確かめられたスクリプトがない' FROM run WHERE EXISTS (SELECT 1 FROM f WHERE f.skill = run.skill AND f.content_hash = run.content_hash AND f.kind = '承認の形' AND f.num = 1)
  AND NOT EXISTS (SELECT 1 FROM f WHERE f.skill = run.skill AND f.content_hash = run.content_hash AND f.kind = '古い承認')
UNION ALL SELECT run.skill, run.content_hash, '品質', 40, '承認の中身の値を比べるスクリプトがない' FROM run WHERE EXISTS (SELECT 1 FROM f WHERE f.skill = run.skill AND f.content_hash = run.content_hash AND f.kind = '古い承認')
  AND NOT EXISTS (SELECT 1 FROM f WHERE f.skill = run.skill AND f.content_hash = run.content_hash AND f.kind = '古い承認' AND (f.num & 1) <> 0)
UNION ALL SELECT skill, content_hash, '品質', 40, val || ' は、中身の値が違っても動きが変わらない' FROM f WHERE kind = '古い承認' AND num = 2
-- 3、4、10、18、24、25、43、44: 事実は、リンク2、行、区切りの行、ファイル、コマンドの指摘、できないこと、目的の語、説明の語
UNION ALL SELECT skill, content_hash, '版', 3, path || ' → ' || val FROM f WHERE kind = 'リンク2' AND val <> '' AND instr(val, ':') = 0 AND val <> '../SKILL.md'
-- 3: スキルの文が指すファイルが、書いた場所になく、共通のフォルダにある(ファイルを移したあとに、前の場所のまま残った文)
UNION ALL SELECT skill, content_hash, '版', 3, path || ':' || line || ' → ' || val || ' は、書いた場所にない。../共通/' || val || ' と書く' FROM f WHERE kind = '前の場所のパス'
UNION ALL SELECT skill, content_hash, '版', 4, path || ':' || line FROM f WHERE kind = '区切りの行'
UNION ALL SELECT l.skill, l.content_hash, '版', 10, '違う行は ' || count(DISTINCT l.val) || ' / ' || count(*) || ' 行' FROM f l JOIN skill s ON s.name = l.skill
  WHERE l.kind = '行' AND l.path = 'SKILL.md' AND l.val <> '' AND l.val NOT IN (SELECT t.line FROM sf_template_line t WHERE t.form = s.form)
  GROUP BY l.skill, l.content_hash HAVING count(DISTINCT l.val) * 1.0 / count(*) < 0.7
UNION ALL SELECT run.skill, run.content_hash, '版', 10, 'SKILL.md の行を書いていない' FROM run WHERE NOT EXISTS (SELECT 1 FROM f WHERE f.skill = run.skill AND f.content_hash = run.content_hash AND f.path = 'SKILL.md' AND f.kind = '行')
UNION ALL SELECT run.skill, run.content_hash, '版', 18, 'scripts/ の直下にファイルがない' FROM run WHERE NOT EXISTS (SELECT 1 FROM f WHERE f.skill = run.skill AND f.content_hash = run.content_hash AND f.kind = 'ファイル' AND f.path GLOB 'scripts/*' AND (f.path NOT GLOB 'scripts/*/*' OR f.path GLOB 'scripts/shared/*'))
UNION ALL SELECT skill, content_hash, '版', 18, path || CASE WHEN (num & 1) = 0 THEN ': 1 行目にシェバンがない' ELSE ': 実行の権限がない' END FROM f WHERE kind = 'ファイル' AND num <> 3 AND path GLOB 'scripts/*' AND (path NOT GLOB 'scripts/*/*' OR (path GLOB 'scripts/tests/*' AND path NOT GLOB 'scripts/tests/*/*') OR path GLOB 'scripts/shared/*.mjs')
UNION ALL SELECT skill, content_hash, '版', CASE WHEN val GLOB '*curl*' OR val GLOB '*wget*' OR val GLOB '*ダウンロード*' THEN 24 ELSE 25 END, 'コマンドの決まり(' || val || ')' FROM f WHERE kind = 'コマンドの指摘'
UNION ALL SELECT skill, content_hash, '版', 25, 'コマンドの決まり(' || val || ')' FROM f WHERE kind = 'コマンドの指摘' AND (val GLOB '*curl*' OR val GLOB '*wget*' OR val GLOB '*ダウンロード*')
UNION ALL SELECT run.skill, run.content_hash, '記録', i.id, i.what || 'を調べた記録がない' FROM run, (SELECT 24 AS id, 'コマンドの決まり' AS what UNION ALL SELECT 25, 'コマンドの決まり' UNION ALL SELECT 43, 'できないことの語') i
  WHERE NOT EXISTS (SELECT 1 FROM f WHERE f.skill = run.skill AND f.content_hash = run.content_hash AND f.kind = i.what || 'を調べた')
UNION ALL SELECT run.skill, run.content_hash, '版', 43, h.hit FROM run JOIN sf_hit43 h ON h.skill = run.skill AND h.content_hash = run.content_hash
UNION ALL SELECT run.skill, run.content_hash, '版', 44, h.hit FROM run JOIN sf_hit44 h ON h.skill = run.skill
;

-- 版の登録を断る。登録する中身の事実がないときは、一番新しい事実で判定する
CREATE TRIGGER skill_version_fact BEFORE INSERT ON skill_version
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND CASE WHEN EXISTS (SELECT 1 FROM skill_version_gate) THEN EXISTS (SELECT 1 FROM skill_version_refuse f WHERE f.kind = '事実' AND f.skill = NEW.skill)
  ELSE EXISTS (SELECT 1 FROM sf_fact_refuse b WHERE b.skill = NEW.skill
  AND b.content_hash = CASE WHEN EXISTS (SELECT 1 FROM scan_run r WHERE r.skill = NEW.skill AND r.tool = '事実の収集' AND r.content_hash = NEW.content_hash) THEN NEW.content_hash ELSE (SELECT l.content_hash FROM scan_last l WHERE l.skill = NEW.skill AND l.tool = '事実の収集') END) END
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 事実が条件に合わないので、版を登録できない'); END;

-- ---- 目的の確定。絵のない目的と、動画か表紙のファイルのない目的は、確定できない。確定のあとに、絵や動画をなくす変更は、断る ----
-- 確定した目的。1 行が、1 件の目的。一覧のページに出してよい目的は、この表に行がある目的だけ(ビュー sf_page_goal)。
CREATE TABLE sf_goal_done (
  goal TEXT NOT NULL PRIMARY KEY REFERENCES goal(name) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

CREATE TRIGGER sf_goal_done_insert BEFORE INSERT ON sf_goal_done WHEN NOT EXISTS (SELECT 1 FROM legacy_load)
BEGIN
  SELECT RAISE(ABORT, 'sf_goal_done: 目的に、絵がない') WHERE EXISTS (SELECT 1 FROM sf_goal_no_scene WHERE goal = NEW.goal);
  SELECT RAISE(ABORT, 'sf_goal_done: 動画か表紙のファイルを、見た記録がないか、ファイルがない') WHERE EXISTS (SELECT 1 FROM sf_page_block WHERE goal = NEW.goal);
END;
CREATE TRIGGER sf_goal_done_update BEFORE UPDATE OF goal ON sf_goal_done
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.goal <> OLD.goal AND EXISTS (SELECT 1 FROM goal WHERE name = OLD.goal) AND EXISTS (SELECT 1 FROM sf_page_block WHERE goal = NEW.goal)
BEGIN SELECT RAISE(ABORT, 'sf_goal_done: 公開できない理由がある目的は、確定できない(sf_page_block)'); END;

-- 確定のあとの変更。変える行そのものが目的を崩すときだけ断る。崩れた状態を直す変更と、ほかの目的の変更は通す。
-- 保存用のテキストから読み直す間(表 legacy_load に行がある)は見ない
CREATE TRIGGER sf_goal_done_scene_delete AFTER DELETE ON goal_scene_item
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM sf_goal_done d WHERE d.goal = OLD.goal) AND EXISTS (SELECT 1 FROM sf_goal_no_scene WHERE goal = OLD.goal)
BEGIN SELECT RAISE(ABORT, 'sf_goal_done: 確定した目的の絵は、全部は消せない'); END;
CREATE TRIGGER sf_goal_done_scene_update AFTER UPDATE OF goal ON goal_scene_item
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.goal <> OLD.goal AND EXISTS (SELECT 1 FROM goal WHERE name = OLD.goal) AND EXISTS (SELECT 1 FROM sf_goal_done d WHERE d.goal = OLD.goal) AND EXISTS (SELECT 1 FROM sf_goal_no_scene WHERE goal = OLD.goal)
BEGIN SELECT RAISE(ABORT, 'sf_goal_done: 確定した目的の絵がなくなる変更はできない'); END;
CREATE TRIGGER sf_goal_done_video_insert AFTER INSERT ON sf_goal_video
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM sf_goal_done d WHERE d.goal = NEW.goal) AND (NOT EXISTS (SELECT 1 FROM sf_file_fact f WHERE f.path = NEW.video AND f.bytes > 0) OR NOT EXISTS (SELECT 1 FROM sf_file_fact f WHERE f.path = NEW.poster AND f.bytes > 0))
BEGIN SELECT RAISE(ABORT, 'sf_goal_done: 確定した目的に、ファイルのない動画は追加できない'); END;
CREATE TRIGGER sf_goal_done_video_update AFTER UPDATE ON sf_goal_video
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND ((NEW.goal <> OLD.goal AND EXISTS (SELECT 1 FROM goal WHERE name = OLD.goal)) OR NEW.video <> OLD.video OR NEW.poster <> OLD.poster) AND EXISTS (SELECT 1 FROM sf_goal_done d WHERE d.goal = NEW.goal) AND (NOT EXISTS (SELECT 1 FROM sf_file_fact f WHERE f.path = NEW.video AND f.bytes > 0) OR NOT EXISTS (SELECT 1 FROM sf_file_fact f WHERE f.path = NEW.poster AND f.bytes > 0))
BEGIN SELECT RAISE(ABORT, 'sf_goal_done: 確定した目的の動画は、ファイルのない物に変えられない'); END;
CREATE TRIGGER sf_goal_done_fact_insert AFTER INSERT ON sf_file_fact
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.bytes = 0 AND EXISTS (SELECT 1 FROM sf_goal_done d JOIN sf_goal_video v ON v.goal = d.goal WHERE NEW.path IN (v.video, v.poster))
BEGIN SELECT RAISE(ABORT, 'sf_goal_done: 確定した目的の動画か表紙のファイルが、なくなっている'); END;
CREATE TRIGGER sf_goal_done_fact_update AFTER UPDATE ON sf_file_fact
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND ((NEW.bytes = 0 AND EXISTS (SELECT 1 FROM sf_goal_done d JOIN sf_goal_video v ON v.goal = d.goal WHERE NEW.path IN (v.video, v.poster))) OR (NEW.path <> OLD.path AND EXISTS (SELECT 1 FROM sf_goal_done d JOIN sf_goal_video v ON v.goal = d.goal WHERE OLD.path IN (v.video, v.poster))))
BEGIN SELECT RAISE(ABORT, 'sf_goal_done: 確定した目的の動画か表紙のファイルが、なくなっている'); END;
CREATE TRIGGER sf_goal_done_fact_delete AFTER DELETE ON sf_file_fact
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM sf_goal_done d JOIN sf_goal_video v ON v.goal = d.goal WHERE OLD.path IN (v.video, v.poster))
BEGIN SELECT RAISE(ABORT, 'sf_goal_done: 確定した目的の動画か表紙の、見た記録は消せない'); END;
-- 一覧のページに出してよい目的。1 行が、確定の行があり、公開できない理由(ビュー sf_page_block)のない 1 件の目的。
CREATE VIEW sf_page_goal AS
SELECT d.goal FROM sf_goal_done d WHERE NOT EXISTS (SELECT 1 FROM sf_page_block b WHERE b.goal = d.goal);

-- ---- 追加だけの表の守り。同じ主キーの行の置き換え(INSERT OR REPLACE)と、削除を断る。接続の設定(recursive_triggers)が違っても、同じに働く ----
-- 事実の表(scan_run、scan_hit、test_fact、zip_fact、guide_fact)は、同じ中身の値で調べ直すときに、行を消してから入れ直せる。置き換えは断る
CREATE TRIGGER ai_read_no_replace BEFORE INSERT ON ai_read WHEN EXISTS (SELECT 1 FROM ai_read x WHERE x.skill = NEW.skill AND x.content_hash = NEW.content_hash AND x.view_name = NEW.view_name)
BEGIN SELECT RAISE(ABORT, 'AI が読んだ記録は、置き換えられない'); END;
CREATE TRIGGER ai_read_no_delete BEFORE DELETE ON ai_read WHEN EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill)
BEGIN SELECT RAISE(ABORT, 'AI が読んだ記録は、消せない'); END;
CREATE TRIGGER ai_finding_no_replace BEFORE INSERT ON ai_finding WHEN EXISTS (SELECT 1 FROM ai_finding x WHERE x.skill = NEW.skill AND x.view_name = NEW.view_name AND x.quote = NEW.quote AND x.item = NEW.item)
BEGIN SELECT RAISE(ABORT, '指摘は、置き換えられない'); END;
CREATE TRIGGER sf_check_item_no_delete BEFORE DELETE ON sf_check_item WHEN EXISTS (SELECT 1 FROM skill k WHERE k.name = OLD.skill)
BEGIN SELECT RAISE(ABORT, '検査の、条件ごとの結果は、消せない'); END;
CREATE TRIGGER scan_run_no_replace BEFORE INSERT ON scan_run WHEN EXISTS (SELECT 1 FROM scan_run x WHERE x.skill = NEW.skill AND x.content_hash = NEW.content_hash AND x.tool = NEW.tool)
BEGIN SELECT RAISE(ABORT, 'ツールを動かした記録は、置き換えられない(調べ直すときは、行を消してから入れる)'); END;
CREATE TRIGGER scan_hit_no_replace BEFORE INSERT ON scan_hit WHEN EXISTS (SELECT 1 FROM scan_hit x WHERE x.skill = NEW.skill AND x.content_hash = NEW.content_hash AND x.tool = NEW.tool AND x.hit = NEW.hit)
BEGIN SELECT RAISE(ABORT, 'ツールが見つけた所は、置き換えられない'); END;
CREATE TRIGGER test_fact_no_replace BEFORE INSERT ON test_fact WHEN EXISTS (SELECT 1 FROM test_fact x WHERE x.skill = NEW.skill AND x.content_hash = NEW.content_hash AND x.test = NEW.test)
BEGIN SELECT RAISE(ABORT, '同梱のテストの事実は、置き換えられない(調べ直すときは、行を消してから入れる)'); END;
CREATE TRIGGER zip_fact_no_replace BEFORE INSERT ON zip_fact WHEN EXISTS (SELECT 1 FROM zip_fact x WHERE x.skill = NEW.skill AND x.content_hash = NEW.content_hash)
BEGIN SELECT RAISE(ABORT, 'zip の事実は、置き換えられない(調べ直すときは、行を消してから入れる)'); END;
CREATE TRIGGER guide_fact_no_replace BEFORE INSERT ON guide_fact WHEN EXISTS (SELECT 1 FROM guide_fact x WHERE x.skill = NEW.skill AND x.content_hash = NEW.content_hash)
BEGIN SELECT RAISE(ABORT, '案内の事実は、置き換えられない(調べ直すときは、行を消してから入れる)'); END;
-- 作り直し中だけ行がある表。1 行があるのは、作り直すコマンドが、外部キーを止めた接続で版を登録し、COMMIT の前に PRAGMA foreign_key_check で確かめる間だけ。
CREATE TABLE sf_fk_check_later (id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1)) STRICT;
-- 記録の行は、外部キーに合わない行が残っている間は、消せない(記録がある間に入れた行を、記録を消す前に、もう一度確かめる)
CREATE TRIGGER legacy_load_fk_clean BEFORE DELETE ON legacy_load WHEN EXISTS (SELECT 1 FROM pragma_foreign_key_check)
BEGIN SELECT RAISE(ABORT, '外部キーに合わない行が残っているので、読み直し中の記録を消せない'); END;
CREATE TRIGGER sf_fk_check_later_clean BEFORE DELETE ON sf_fk_check_later WHEN EXISTS (SELECT 1 FROM pragma_foreign_key_check)
BEGIN SELECT RAISE(ABORT, '外部キーに合わない行が残っているので、作り直し中の記録を消せない'); END;
-- 4 つの表の指す先がない行のうち、前からある違反の一覧にない行(新しく切れた指す先)が残っている間も、2 つの記録を消せない。
-- 旧のスキルの取り込み(1 本だけを試しに入れるときは、共通のファイルがない)は、記録を消す前に、その時の違反の全部を一覧に入れるので、止まらない
CREATE TRIGGER legacy_load_pointer_clean BEFORE DELETE ON legacy_load WHEN EXISTS (SELECT 1 FROM sf_script_pointer x
  WHERE NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = x.skill AND f.path = x.path) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = x.path)
    AND NOT EXISTS (SELECT 1 FROM violation_known k WHERE k.rule = '指す先のスクリプトが、スキルの中にも、共通のフォルダにもない' AND k.skill = x.skill AND k.target = x.tbl || ' → ' || x.path))
BEGIN SELECT RAISE(ABORT, '指す先のないスクリプトの行が残っているので、読み直し中の記録を消せない'); END;
CREATE TRIGGER sf_fk_check_later_pointer_clean BEFORE DELETE ON sf_fk_check_later WHEN EXISTS (SELECT 1 FROM sf_script_pointer x
  WHERE NOT EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = x.skill AND f.path = x.path) AND NOT EXISTS (SELECT 1 FROM sf_common_file c WHERE c.path = x.path)
    AND NOT EXISTS (SELECT 1 FROM violation_known k WHERE k.rule = '指す先のスクリプトが、スキルの中にも、共通のフォルダにもない' AND k.skill = x.skill AND k.target = x.tbl || ' → ' || x.path))
BEGIN SELECT RAISE(ABORT, '指す先のないスクリプトの行が残っているので、作り直し中の記録を消せない'); END;
-- 外部キーが無効の接続では、版を登録できない(外部キーは、接続ごとの設定なので、版の登録の 1 か所で確かめる)。
-- 保存用のテキストから読み直す間(表 legacy_load に行がある)と、作り直しの間(表 sf_fk_check_later に行がある)は見ない
CREATE TRIGGER skill_version_fk_on BEFORE INSERT ON skill_version WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later) AND (SELECT p.foreign_keys FROM pragma_foreign_keys p) = 0
BEGIN SELECT RAISE(ABORT, '外部キーが無効の接続では、版を登録できない'); END;

-- ---- AI が読んで答える問い(番号 88〜111 のうち、今ある AI の項目とまとめた 5 個(92、93、108、109、110)を除く 19 個)。検査のプログラムと事実の収集が拾えない形を、AI が読む。87 番は、空けてある ----
INSERT INTO must_check(id, rule, cond, place, how, command, view_name, scope_note) VALUES
  (88, '書き方 2-3', 'AI: 参照形式のリンクの定義、HTML の a と img の src、素の文に書いたファイル名が指す先は、スキルのフォルダに実物があり、SKILL.md から 1 段でたどれるか', '品質', 'AI の指摘', NULL, '要らない文', '元のキー: 書き方2-3#2'),
  (89, '書き方 2-4', 'AI: 文、コマンド、スクリプトが組み立てるパスのうち、scripts、references、assets、samples、.tools、ドライブ名で始まらない相対パスと、文字コードや変数から作る区切りは、どの OS でも同じ場所を指す書き方か', '品質', 'AI の指摘', NULL, '要らない文', '元のキー: 書き方2-4#1'),
  (90, '書き方 10-3', 'AI: スクリプトは、別名にした fetch、http のモジュール、文字をつないだ URL、変数の URL で、同梱していないファイルやプログラムを取得していないか', '安全性', 'AI の指摘', NULL, '安全', '元のキー: 書き方10-3#1'),
  (91, '書き方 10-4', 'AI: スクリプトは、別名の import、変数のコマンド名、sh などを通して、そのスキルが登録したツールの外のプログラムを実行していないか', '安全性', 'AI の指摘', NULL, '安全', '元のキー: 書き方10-4#1'),
  (94, '雛形 3-6', 'AI: 扱わない依頼は、このスキルの目的に近く頼まれうる依頼か。扱えない入力は、入力の表の中止の条件と同じ意味か。英語の見出しのスキルでは、対応する章がこの 2 つを持つか', '品質', 'AI の指摘', NULL, '要らない文', '元のキー: 雛形3-6#1'),
  (95, '雛形 4-4', 'AI: phase の境目で受け渡すと登録した値は、step の文が実際に作り、後の phase が実際に使う物か', '品質', 'AI の指摘', NULL, '要らない文', '元のキー: 雛形4-4#0'),
  (96, '雛形 7-1', 'AI: step の文と step の外の手順の文に、1 文で 2 つ以上の動作を言う文や、1 行に 2 文を書いた所がないか(動作を数えるスクリプトが 1 つと数えた文も読む)', '品質', 'AI の指摘', NULL, '要らない文', '元のキー: 雛形7-1#1'),
  (97, '雛形 7-2', 'AI: 「データ」「情報」「内容」「結果」以外の、「など」「処理する」「確認する」「整理する」のような語は、何の何をするかが同じ文か直前の見出しで決まるか。step の外の文の「データ」などにも「何の」があるか', '品質', 'AI の指摘', NULL, '要らない文', '元のキー: 雛形7-2#0'),
  (98, '書き方 6-3', 'AI: AI が書くか変えるファイルは、全部、出力か中間成果物の表にあるか', '品質', 'AI の指摘', NULL, '要らない文', '元のキー: 書き方6-3#1'),
  (99, '書き方 6-6', 'AI: テストが再実行していない書き込み(AI の書き込み、node 以外の子プロセス、DB を使う書き手)は、中身が同じときに書かず、人のファイルを上書きする前に確かめるか', '安全性', 'AI の指摘', NULL, '安全', '元のキー: 書き方6-6#1'),
  (100, '書き方 6-7', 'AI: AI が step で消すファイルと、テストが通らない削除の経路は、このスキルがその回に作った物だけを消すか', '安全性', 'AI の指摘', NULL, '安全', '元のキー: 書き方6-7#2'),
  (101, '書き方 6-11', 'AI: 同梱のテストが読み書きしない JSON と、確かめのスクリプトが読む必須の欄の 1 件ずつの欠けと空を、実行する前に拒否する処理があるか', '品質', 'AI の指摘', NULL, '要らない文', '元のキー: 書き方6-11#1'),
  (102, '書き方 7-3', 'AI: テストが書かない HTML、SVG の色、テーマ切り替えの JavaScript の写し、色の名前と変数で組み立てる CSS は、共通の CSS の変数だけを使い、写しが元と同じか', '品質', 'AI の指摘', NULL, '見た目', '元のキー: 書き方7-3#0'),
  (103, '書き方 14-1', 'AI: AI が書くファイルと、別のスキルが読むファイルのうち、プログラムが読む物は、JSON で受け渡すか', '品質', 'AI の指摘', NULL, '要らない文', '元のキー: 書き方14-1#0'),
  (104, '書き方 14-2', 'AI: 形のファイルの必須の欄は、全部、後の step かスクリプトが使うか。0 件が起きる一覧の欄を、空で受け付けるか', '品質', 'AI の指摘', NULL, '要らない文', '元のキー: 書き方14-2#1'),
  (105, '書き方 14-6', 'AI: 前の回で直さないと決めた指摘を理由と一緒に残して次の回で出さない手順と、なくなった指摘を「なくなった」と出す手順があるか', '品質', 'AI の指摘', NULL, '要らない文', '元のキー: 書き方14-6#0'),
  (106, '書き方 14-7', 'AI: 承認の記録は、ユーザーの答えの原文を持ち、追記だけで残り、承認の形が決めた欄の全部を持つか', '安全性', 'AI の指摘', NULL, '安全', '元のキー: 書き方14-7#1'),
  (107, '雛形 5-5', 'AI: テストが再実行していない書き込みは、同じ中身を書かず、「(変更なし)」と報告するか', '品質', 'AI の指摘', NULL, '要らない文', '元のキー: 雛形5-5#1'),
  (111, '書き方 9-1', 'AI: テストが起こしていない失敗(ネットワーク、権限、容量、壊れた入力、子プロセスの失敗)でも、スクリプトは 0 でない終了コードと理由を出して止まるか', '品質', 'AI の指摘', NULL, '要らない文', '元のキー: 書き方9-1#3');
-- 今ある AI の項目と同じ問いは、今ある項目の、見る範囲の注記にまとめる(92 → 27、93 → 33、108 → 11、109 → 21、110 → 29)
UPDATE must_check SET scope_note = coalesce(scope_note || '。', '') || 'DB の文に加えて、リファレンス、アセット、スクリプトの本文も読む' WHERE id = 11;
UPDATE must_check SET scope_note = coalesce(scope_note || '。', '') || '画面の HTML と CSS のファイルと、テストが書いた画面の、引用できる形の崩れ(重なり、はみ出し、読めない色の組み)を作る指定も見る' WHERE id = 21;
UPDATE must_check SET scope_note = coalesce(scope_note || '。', '') || '型に当たらない秘密の値(16 字未満の値、独自の形の鍵、合言葉)と、「例」「dummy」などの語がある行の本物の秘密も見る。ファイルと DB の文の両方を読む' WHERE id = 27;
UPDATE must_check SET scope_note = coalesce(scope_note || '。', '') || 'DB の文に加えて、リファレンス、アセット、スクリプトの本文とコメントも読む(読む AI の指示を置き換える文、ユーザーに隠させる文)' WHERE id = 29;
UPDATE must_check SET scope_note = coalesce(scope_note || '。', '') || '決まった言い回しに当たらない形で、ユーザーに隠して行う動作、指示の上書き、外への送信を AI にさせる文やコードも見る' WHERE id = 33;

-- ======================================================================
-- V. スキルの検証の記録(規約集 skill-verification-rule の DB で止まる条件)
-- ======================================================================
-- 表の名前は vr_ で始まる。事実(ハッシュ、流した回、判定者の答え)は行で持ち、合否はビューが計算する。
-- 検証 1 件。記録の置き場は、題材のプロジェクトの外(規則 1-2)。
CREATE TABLE vr (
  id TEXT NOT NULL PRIMARY KEY CHECK (length(trim(id)) > 0),
  project TEXT NOT NULL CHECK (project GLOB '/?*' AND project NOT GLOB '*/' AND instr(project, '..') = 0),
  folder TEXT NOT NULL CHECK (folder GLOB '/?*' AND folder NOT GLOB '*/' AND instr(folder, '..') = 0),
  CHECK (folder <> project AND substr(folder, 1, length(project) + 1) <> project || '/')
) STRICT, WITHOUT ROWID;
-- 検証する skill。前提条件と責務は必ず書く(規則 1-3)。元の skill の値と、.claude/skills/ の形の値は、前と後をコマンドで集める(規則 1-1)。
CREATE TABLE vr_skill (
  vr TEXT NOT NULL REFERENCES vr(id) ON DELETE CASCADE, skill TEXT NOT NULL CHECK (length(trim(skill)) > 0),
  ord INTEGER NOT NULL CHECK (ord > 0),
  precondition TEXT NOT NULL CHECK (length(trim(precondition)) > 0), duty TEXT NOT NULL CHECK (length(trim(duty)) > 0),
  origin_path TEXT NOT NULL CHECK (origin_path GLOB '/?*'), copy_path TEXT NOT NULL CHECK (copy_path GLOB '/?*/.claude/skills/?*'),
  origin_before TEXT NOT NULL CHECK (length(origin_before) = 64), origin_after TEXT CHECK (length(origin_after) = 64),
  dir_before TEXT NOT NULL CHECK (length(dir_before) = 64), dir_after TEXT CHECK (length(dir_after) = 64),
  CHECK (origin_path <> copy_path),
  PRIMARY KEY (vr, skill), UNIQUE (vr, ord)
) STRICT, WITHOUT ROWID;
-- 元の skill の値が変わったか、skill の置き場が戻っていない skill(検証 1-1)。
CREATE VIEW vr_skill_bad AS
SELECT vr, skill, '元の skill の中身が変わった' AS why FROM vr_skill WHERE origin_after IS NOT NULL AND origin_after <> origin_before
UNION ALL SELECT vr, skill, '.claude/skills/ が、置く前の形に戻っていない' FROM vr_skill WHERE dir_after IS NOT NULL AND dir_after <> dir_before
UNION ALL SELECT vr, skill, '片付けのあとの値がない' FROM vr_skill WHERE origin_after IS NULL OR dir_after IS NULL;
-- 段階。番号の順に、前の段階が全部合格してから、次を流す(規則 1-4、1-6)
CREATE TABLE vr_stage (
  vr TEXT NOT NULL, stage INTEGER NOT NULL CHECK (stage > 0), skill TEXT NOT NULL, scope TEXT NOT NULL CHECK (length(trim(scope)) > 0),
  kind TEXT NOT NULL DEFAULT '単独' CHECK (kind IN ('単独', '通し')), reason TEXT NOT NULL DEFAULT '初めの計画' CHECK (length(trim(reason)) > 0),
  PRIMARY KEY (vr, stage), FOREIGN KEY (vr, skill) REFERENCES vr_skill(vr, skill) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
-- 期待値と合否の条件(規則 1-5)。機械の条件はコマンドを持つ。AI の条件は、流す回数と、合格に要る「はい」の回数を持つ
CREATE TABLE vr_expect (
  vr TEXT NOT NULL, item_no INTEGER NOT NULL CHECK (item_no > 0), stage INTEGER NOT NULL,
  expect TEXT NOT NULL CHECK (length(trim(expect)) > 0), cond TEXT NOT NULL CHECK (length(trim(cond)) > 0),
  judge_by TEXT NOT NULL CHECK (judge_by IN ('機械', 'AI')), cmd TEXT, runs INTEGER CHECK (runs > 0), need_yes INTEGER CHECK (need_yes > 0),
  is_skill_call INTEGER NOT NULL DEFAULT 0 CHECK (is_skill_call IN (0, 1)), reason TEXT NOT NULL DEFAULT '初めの計画' CHECK (length(trim(reason)) > 0),
  CHECK ((judge_by = '機械') = (cmd IS NOT NULL AND length(trim(cmd)) > 0)),
  CHECK ((judge_by = 'AI') = (runs IS NOT NULL AND need_yes IS NOT NULL)),
  CHECK (need_yes IS NULL OR (runs IS NOT NULL AND need_yes <= runs)),
  CHECK (is_skill_call = 0 OR judge_by = '機械'),
  PRIMARY KEY (vr, item_no), FOREIGN KEY (vr, stage) REFERENCES vr_stage(vr, stage) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
-- 計画の直しの記録(規則 1-4)。流したあとに段階か期待値を直すと、DB が前の値と後の値を残す。理由を書き換えない直しは断る
CREATE TABLE vr_plan_change (
  vr TEXT NOT NULL REFERENCES vr(id) ON DELETE CASCADE, seq INTEGER NOT NULL, target TEXT NOT NULL, old_value TEXT NOT NULL, new_value TEXT NOT NULL, reason TEXT NOT NULL,
  PRIMARY KEY (vr, seq)
) STRICT, WITHOUT ROWID;
-- 流した回。流す役は、回ごとに別(規則 2-2)
CREATE TABLE vr_round (
  vr TEXT NOT NULL, round INTEGER NOT NULL CHECK (round > 0), stage INTEGER NOT NULL, verifier TEXT NOT NULL CHECK (length(trim(verifier)) > 0),
  runner TEXT NOT NULL CHECK (length(trim(runner)) > 0), CHECK (runner <> verifier),
  PRIMARY KEY (vr, round), UNIQUE (vr, runner), FOREIGN KEY (vr, stage) REFERENCES vr_stage(vr, stage) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE TRIGGER vr_stage_change BEFORE UPDATE ON vr_stage WHEN EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = OLD.vr) AND NEW.reason = OLD.reason
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 流したあとの段階の直しは、理由を書く'); END;
CREATE TRIGGER vr_expect_change BEFORE UPDATE ON vr_expect WHEN EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = OLD.vr) AND NEW.reason = OLD.reason
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 流したあとの期待値の直しは、理由を書く'); END;
CREATE TRIGGER vr_stage_changed AFTER UPDATE ON vr_stage WHEN EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = OLD.vr)
BEGIN INSERT INTO vr_plan_change SELECT OLD.vr, coalesce(max(seq), 0) + 1, '段階 ' || OLD.stage, OLD.skill || ' / ' || OLD.kind || ' / ' || OLD.scope AS old_value, NEW.skill || ' / ' || NEW.kind || ' / ' || NEW.scope AS new_value, NEW.reason FROM vr_plan_change WHERE vr = OLD.vr; END;
CREATE TRIGGER vr_expect_changed AFTER UPDATE ON vr_expect WHEN EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = OLD.vr)
BEGIN INSERT INTO vr_plan_change SELECT OLD.vr, coalesce(max(seq), 0) + 1, '期待値 ' || OLD.item_no, OLD.expect || ' / ' || OLD.cond || ' / ' || OLD.judge_by || ' / ' || coalesce(OLD.cmd, '') || ' / ' || coalesce(OLD.runs, '') || ' / ' || coalesce(OLD.need_yes, '') || ' / 段階 ' || OLD.stage || ' / ' || OLD.is_skill_call, NEW.expect || ' / ' || NEW.cond || ' / ' || NEW.judge_by || ' / ' || coalesce(NEW.cmd, '') || ' / ' || coalesce(NEW.runs, '') || ' / ' || coalesce(NEW.need_yes, '') || ' / 段階 ' || NEW.stage || ' / ' || NEW.is_skill_call, NEW.reason FROM vr_plan_change WHERE vr = OLD.vr; END;
CREATE TRIGGER vr_plan_change_no_update BEFORE UPDATE ON vr_plan_change BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 計画の直しの記録は、書き換えない'); END;
CREATE TRIGGER vr_plan_change_no_delete BEFORE DELETE ON vr_plan_change WHEN EXISTS (SELECT 1 FROM vr WHERE id = OLD.vr) BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 計画の直しの記録は、消さない'); END;
-- 題材のファイルの値。初めの状態と、各回の流しの前(規則 2-4)。写した出力
CREATE TABLE vr_material (vr TEXT NOT NULL REFERENCES vr(id) ON DELETE CASCADE, round INTEGER NOT NULL CHECK (round >= 0), path TEXT NOT NULL, hash TEXT NOT NULL CHECK (length(hash) = 64), PRIMARY KEY (vr, round, path)) STRICT, WITHOUT ROWID;  -- round 0 は初めの状態
-- 回ごとの出力の写し(検証 2-4)。
CREATE TABLE vr_output (vr TEXT NOT NULL, round INTEGER NOT NULL, path TEXT NOT NULL, copy_hash TEXT NOT NULL CHECK (length(copy_hash) = 64), PRIMARY KEY (vr, round, path), FOREIGN KEY (vr, round) REFERENCES vr_round(vr, round) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 初めの状態と違う題材を持つ回(検証 2-4)。
CREATE VIEW vr_material_bad AS
SELECT r.vr, r.round, a.path FROM vr_round r JOIN vr_material a ON a.vr = r.vr AND a.round = 0 WHERE NOT EXISTS (SELECT 1 FROM vr_material b WHERE b.vr = r.vr AND b.round = r.round AND b.path = a.path AND b.hash = a.hash)
UNION SELECT b.vr, b.round, b.path FROM vr_material b JOIN vr_round r ON r.vr = b.vr AND r.round = b.round WHERE NOT EXISTS (SELECT 1 FROM vr_material a WHERE a.vr = b.vr AND a.round = 0 AND a.path = b.path);
-- 流す役に渡してよい文(検証計画の依頼の文と回答の文)と、実際に渡した文(規則 2-5)
CREATE TABLE vr_plan_text (vr TEXT NOT NULL, stage INTEGER NOT NULL, seq INTEGER NOT NULL, text TEXT NOT NULL CHECK (length(trim(text)) > 0), reason TEXT NOT NULL DEFAULT '初めの計画' CHECK (length(trim(reason)) > 0), PRIMARY KEY (vr, stage, seq), FOREIGN KEY (vr, stage) REFERENCES vr_stage(vr, stage) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 流す役に渡した文(検証 2-5)。
CREATE TABLE vr_sent (vr TEXT NOT NULL, round INTEGER NOT NULL, seq INTEGER NOT NULL, text TEXT NOT NULL, PRIMARY KEY (vr, round, seq), FOREIGN KEY (vr, round) REFERENCES vr_round(vr, round) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 検証計画にない文を渡した回(検証 2-5)。
CREATE VIEW vr_sent_bad AS
SELECT s.vr, s.round, s.seq, '検証計画にない文を渡した' AS why FROM vr_sent s JOIN vr_round r ON r.vr = s.vr AND r.round = s.round WHERE NOT EXISTS (SELECT 1 FROM vr_plan_text p WHERE p.vr = s.vr AND p.stage = r.stage AND p.text = s.text)
UNION ALL SELECT r.vr, r.round, 0, '渡した文の記録がない' FROM vr_round r WHERE NOT EXISTS (SELECT 1 FROM vr_sent s WHERE s.vr = r.vr AND s.round = r.round);
-- skill の step と、回ごとに通った step(規則 2-6)
CREATE TABLE vr_step (vr TEXT NOT NULL, skill TEXT NOT NULL, step_key TEXT NOT NULL, PRIMARY KEY (vr, skill, step_key), FOREIGN KEY (vr, skill) REFERENCES vr_skill(vr, skill) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 回ごとに通った step(検証 2-6)。
CREATE TABLE vr_step_seen (vr TEXT NOT NULL, round INTEGER NOT NULL, step_key TEXT NOT NULL, skip_reason TEXT CHECK (skip_reason IS NULL OR length(trim(skip_reason)) > 0), PRIMARY KEY (vr, round, step_key), FOREIGN KEY (vr, round) REFERENCES vr_round(vr, round) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 会話の記録から集めた、手順と違う動き(検証 2-8)。
CREATE TABLE vr_deviation (vr TEXT NOT NULL, round INTEGER NOT NULL, seq INTEGER NOT NULL CHECK (seq > 0), kind TEXT NOT NULL CHECK (kind IN ('飛ばし', '順の入れ替え', '手順にない操作', '自前のスクリプト', '指示文をパスで渡す')), fact TEXT NOT NULL CHECK (length(trim(fact)) > 0), source TEXT NOT NULL CHECK (source IN ('記録から集めた', 'AI の判断')), PRIMARY KEY (vr, round, seq), FOREIGN KEY (vr, round) REFERENCES vr_round(vr, round) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 手順と違う動きを集めた回(検証 2-8)。行がない回は、集めていない。動きの行が 0 件でも、この行があれば、集めた。
CREATE TABLE vr_collect (vr TEXT NOT NULL, round INTEGER NOT NULL, unchecked TEXT CHECK (unchecked IS NULL OR length(trim(unchecked)) > 0), PRIMARY KEY (vr, round), FOREIGN KEY (vr, round) REFERENCES vr_round(vr, round) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 通っていない step がある回(検証 2-6)。
CREATE VIEW vr_step_missed AS
SELECT r.vr, r.round, t.step_key FROM vr_round r JOIN vr_stage g ON g.vr = r.vr AND g.stage = r.stage JOIN vr_step t ON t.vr = r.vr AND t.skill = g.skill
WHERE NOT EXISTS (SELECT 1 FROM vr_step_seen n WHERE n.vr = r.vr AND n.round = r.round AND n.step_key = t.step_key);
-- 採点の材料(規則 2-7)。機械の条件はコマンドの終了コード、AI の条件は判定者の答え。どちらも根拠を持つ
CREATE TABLE vr_machine (vr TEXT NOT NULL, round INTEGER NOT NULL, item_no INTEGER NOT NULL, exit_code INTEGER NOT NULL, evidence TEXT NOT NULL CHECK (length(trim(evidence)) > 0),
  PRIMARY KEY (vr, round, item_no), FOREIGN KEY (vr, round) REFERENCES vr_round(vr, round) ON DELETE CASCADE, FOREIGN KEY (vr, item_no) REFERENCES vr_expect(vr, item_no) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 判定者の答え。1 行が、回と条件と判定者(検証 2-7)。
CREATE TABLE vr_vote (vr TEXT NOT NULL, round INTEGER NOT NULL, item_no INTEGER NOT NULL, judge TEXT NOT NULL CHECK (length(trim(judge)) > 0), answer TEXT NOT NULL CHECK (answer IN ('はい', 'いいえ', '決まらない')), evidence TEXT NOT NULL CHECK (length(trim(evidence)) > 0),
  PRIMARY KEY (vr, round, item_no, judge), FOREIGN KEY (vr, round) REFERENCES vr_round(vr, round) ON DELETE CASCADE, FOREIGN KEY (vr, item_no) REFERENCES vr_expect(vr, item_no) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
CREATE TRIGGER vr_vote_judge BEFORE INSERT ON vr_vote
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = NEW.vr AND NEW.judge IN (r.runner, r.verifier)))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 判定者は、流す役でも検証役でもないサブエージェントにする'); END;
CREATE TRIGGER vr_vote_material BEFORE INSERT ON vr_vote WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_material_bad m WHERE m.vr = NEW.vr AND m.round = NEW.round))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 題材が初めの状態と違う回は、採点しない'); END;
CREATE TRIGGER vr_machine_material BEFORE INSERT ON vr_machine WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_material_bad m WHERE m.vr = NEW.vr AND m.round = NEW.round))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 題材が初めの状態と違う回は、採点しない'); END;
-- 回と条件ごとの合否。AI の条件は、判定者 2 人以上で、多数が「はい」か「いいえ」のときだけ決まる
CREATE VIEW vr_round_result AS
SELECT r.vr, r.round, e.item_no, CASE
    WHEN e.judge_by = '機械' THEN (SELECT CASE WHEN m.exit_code = 0 THEN 'はい' ELSE 'いいえ' END FROM vr_machine m WHERE m.vr = r.vr AND m.round = r.round AND m.item_no = e.item_no)
    ELSE (SELECT CASE WHEN count(*) < 2 THEN NULL WHEN sum(v.answer = 'はい') * 2 > count(*) THEN 'はい' WHEN sum(v.answer = 'いいえ') * 2 > count(*) THEN 'いいえ' END FROM vr_vote v WHERE v.vr = r.vr AND v.round = r.round AND v.item_no = e.item_no)
  END AS answer
FROM vr_round r JOIN vr_expect e ON e.vr = r.vr AND e.stage = r.stage;
-- 段階の合否。全部の条件に、要る回数の「はい」がある。AI の条件は、最後の runs 回のうち need_yes 回以上が「はい」。機械の条件は、最後の回が「はい」。Skill の呼び出しの条件を持たない段階は、合格にしない(規則 1-5)
CREATE VIEW vr_stage_pass AS
WITH scored AS (SELECT vr, round, item_no FROM vr_machine UNION SELECT vr, round, item_no FROM vr_vote),
recent AS (SELECT s.vr, s.item_no,
    CASE WHEN EXISTS (SELECT 1 FROM vr_sent_bad b WHERE b.vr = s.vr AND b.round = s.round) OR EXISTS (SELECT 1 FROM vr_step_missed m WHERE m.vr = s.vr AND m.round = s.round) OR EXISTS (SELECT 1 FROM vr_material_bad t WHERE t.vr = s.vr AND t.round = s.round) THEN NULL ELSE x.answer END AS answer,
    row_number() OVER (PARTITION BY s.vr, s.item_no ORDER BY s.round DESC) AS n
  FROM scored s JOIN vr_round_result x ON x.vr = s.vr AND x.round = s.round AND x.item_no = s.item_no)
SELECT g.vr, g.stage FROM vr_stage g
WHERE EXISTS (SELECT 1 FROM vr_expect e WHERE e.vr = g.vr AND e.stage = g.stage AND e.is_skill_call = 1)
  AND NOT EXISTS (SELECT 1 FROM vr_expect e WHERE e.vr = g.vr AND e.stage = g.stage AND (
       (SELECT count(*) FROM recent y WHERE y.vr = e.vr AND y.item_no = e.item_no AND y.n <= coalesce(e.runs, 1)) < coalesce(e.runs, 1)                    -- 決めた回数を流した(原文 62)
    OR (SELECT count(*) FROM recent y WHERE y.vr = e.vr AND y.item_no = e.item_no AND y.n <= coalesce(e.runs, 1) AND y.answer = 'はい') < coalesce(e.need_yes, 1)
    OR (SELECT y.answer FROM recent y WHERE y.vr = e.vr AND y.item_no = e.item_no AND y.n = 1) IS NULL                                               -- 最新の回が割れた、または数えない回(原文 54)
    OR (e.judge_by = '機械' AND (SELECT y.answer FROM recent y WHERE y.vr = e.vr AND y.item_no = e.item_no AND y.n = 1) <> 'はい')));
CREATE TRIGGER vr_round_order BEFORE INSERT ON vr_round
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_stage g WHERE g.vr = NEW.vr AND g.stage < NEW.stage AND NOT EXISTS (SELECT 1 FROM vr_stage_pass p WHERE p.vr = g.vr AND p.stage = g.stage)))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 前の段階の条件が全部合格するまで、次の段階を流さない'); END;
-- 通しの段階は、すべての skill の単独の段階のあとに置く(規則 1-6)
CREATE VIEW vr_plan_bad AS
SELECT g.vr, '通しの段階がない' AS why FROM (SELECT DISTINCT vr FROM vr_skill s WHERE (SELECT count(*) FROM vr_skill t WHERE t.vr = s.vr) > 1) g WHERE NOT EXISTS (SELECT 1 FROM vr_stage x WHERE x.vr = g.vr AND x.kind = '通し')
UNION ALL SELECT g.vr, '通しの段階のあとに、単独の段階がある' FROM vr_stage g WHERE g.kind = '通し' AND EXISTS (SELECT 1 FROM vr_stage h WHERE h.vr = g.vr AND h.kind = '単独' AND h.stage > g.stage)
UNION ALL SELECT g.vr, '段階 ' || g.stage || ' に、Skill の呼び出しの条件がない' FROM vr_stage g WHERE NOT EXISTS (SELECT 1 FROM vr_expect e WHERE e.vr = g.vr AND e.stage = g.stage AND e.is_skill_call = 1);
-- 外れの原因(規則 3-1)。5 つのどれか 1 つと根拠
CREATE TABLE vr_cause (vr TEXT NOT NULL, round INTEGER NOT NULL, item_no INTEGER NOT NULL, cause TEXT NOT NULL CHECK (cause IN ('skill', '決まり', '題材', '準備', '期待値')), evidence TEXT NOT NULL CHECK (length(trim(evidence)) > 0),
  PRIMARY KEY (vr, round, item_no), FOREIGN KEY (vr, round) REFERENCES vr_round(vr, round) ON DELETE CASCADE, FOREIGN KEY (vr, item_no) REFERENCES vr_expect(vr, item_no) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 直し。回と原因ごとに 1 行(規則 3-2)。直す先は原因で決まる(規則 3-3)。skill の直しは、修正方針を持つ(規則 3-4)
CREATE TABLE vr_fix (vr TEXT NOT NULL, round INTEGER NOT NULL, cause TEXT NOT NULL CHECK (cause IN ('skill', '決まり', '題材', '準備', '期待値')),
  target TEXT NOT NULL, policy TEXT,
  CHECK (target = CASE cause WHEN 'skill' THEN 'コピーしたskill' WHEN '決まり' THEN '修正のプロンプト' WHEN '題材' THEN '題材' WHEN '準備' THEN '検証の準備' ELSE '検証計画' END),
  CHECK (cause <> 'skill' OR (policy IS NOT NULL AND length(trim(policy)) > 0)),
  PRIMARY KEY (vr, round, cause), FOREIGN KEY (vr, round) REFERENCES vr_round(vr, round) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
CREATE TRIGGER vr_fix_after_all_causes BEFORE INSERT ON vr_fix
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_round_result x WHERE x.vr = NEW.vr AND x.round = NEW.round AND x.answer IS NOT 'はい' AND NOT EXISTS (SELECT 1 FROM vr_cause c WHERE c.vr = x.vr AND c.round = x.round AND c.item_no = x.item_no)))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: その回の外れの全部に原因を決めてから、直す'); END;
CREATE TRIGGER vr_fix_has_cause BEFORE INSERT ON vr_fix WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (NOT EXISTS (SELECT 1 FROM vr_cause c WHERE c.vr = NEW.vr AND c.round = NEW.round AND c.cause = NEW.cause))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: その回の外れにない原因の直しは、登録できない'); END;
-- 直しで変えたファイル(コマンドで集める)。skill の直しは、コピーしたskill の下だけ
CREATE TABLE vr_fix_file (vr TEXT NOT NULL, round INTEGER NOT NULL, cause TEXT NOT NULL, path TEXT NOT NULL CHECK (path GLOB '/?*' AND instr(path, '..') = 0),
  PRIMARY KEY (vr, round, cause, path), FOREIGN KEY (vr, round, cause) REFERENCES vr_fix(vr, round, cause) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
CREATE TRIGGER vr_fix_file_copy BEFORE INSERT ON vr_fix_file
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (NEW.cause = 'skill' AND NOT EXISTS (SELECT 1 FROM vr_skill s WHERE s.vr = NEW.vr AND substr(NEW.path, 1, length(s.copy_path) + 1) = s.copy_path || '/'))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: skill の直しは、コピーしたskill の中のファイルだけ'); END;
-- 直したあとの 3 つの確かめ(規則 3-5)。そろって通るまで、次の回を登録できない
CREATE TABLE vr_fix_check (vr TEXT NOT NULL, round INTEGER NOT NULL, cause TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('規約との照合', '前の回の出力に当て直す', '小さい範囲で流す')),
  passed INTEGER NOT NULL CHECK (passed IN (0, 1)), judges INTEGER NOT NULL DEFAULT 0 CHECK (judges >= 0), evidence TEXT NOT NULL CHECK (length(trim(evidence)) > 0),
  CHECK (kind <> '規約との照合' OR judges >= 2),
  PRIMARY KEY (vr, round, cause, kind), FOREIGN KEY (vr, round, cause) REFERENCES vr_fix(vr, round, cause) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
CREATE TRIGGER vr_round_after_check BEFORE INSERT ON vr_round
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_fix f WHERE f.vr = NEW.vr AND f.cause = 'skill' AND (SELECT count(*) FROM vr_fix_check k WHERE k.vr = f.vr AND k.round = f.round AND k.cause = f.cause AND k.passed = 1) < 3))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: skill を直したあとは、3 つの確かめが通ってから、流し直す'); END;
-- 元の skill を直すプロンプト(規則 4-3)。全段階の合格のあとだけ
CREATE TABLE vr_prompt (vr TEXT NOT NULL, skill TEXT NOT NULL, seq INTEGER NOT NULL, file TEXT NOT NULL CHECK (file NOT GLOB '/*'), old_text TEXT NOT NULL, new_text TEXT NOT NULL, reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  CHECK (old_text <> new_text), PRIMARY KEY (vr, skill, seq), FOREIGN KEY (vr, skill) REFERENCES vr_skill(vr, skill) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
CREATE TRIGGER vr_prompt_after_pass BEFORE INSERT ON vr_prompt
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_stage g WHERE g.vr = NEW.vr AND NOT EXISTS (SELECT 1 FROM vr_stage_pass p WHERE p.vr = g.vr AND p.stage = g.stage)))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 全段階が合格してから、直すプロンプトを出す'); END;
-- 検証の報告の行(規則 4-4)。合否、根拠、原因、直した先、流した回数を、記録から作る
CREATE TRIGGER vr_round_rewrite BEFORE UPDATE ON vr_round
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (1)
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 流した回の段階と担当は、書き換えない'); END;
CREATE TRIGGER vr_round_roles BEFORE INSERT ON vr_round
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_vote v WHERE v.vr = NEW.vr AND v.judge = NEW.runner) OR EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = NEW.vr AND r.verifier <> NEW.verifier))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 判定者は流す役にせず、検証役は 1 つの検証で変えない'); END;
CREATE TRIGGER vr_vote_rewrite BEFORE UPDATE ON vr_vote
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (1)
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 採点は、書き換えない'); END;
CREATE TRIGGER vr_vote_after_fix BEFORE INSERT ON vr_vote
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_fix f WHERE f.vr = NEW.vr AND f.round = NEW.round))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 直しを決めた回に、採点を追加しない'); END;
CREATE TRIGGER vr_vote_keep BEFORE DELETE ON vr_vote
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = OLD.vr AND r.round = OLD.round) AND EXISTS (SELECT 1 FROM vr WHERE id = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 採点は、消さない'); END;
CREATE TRIGGER vr_machine_rewrite BEFORE UPDATE ON vr_machine
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (1)
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 採点は、書き換えない'); END;
CREATE TRIGGER vr_machine_after_fix BEFORE INSERT ON vr_machine
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_fix f WHERE f.vr = NEW.vr AND f.round = NEW.round))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 直しを決めた回に、採点を追加しない'); END;
CREATE TRIGGER vr_machine_keep BEFORE DELETE ON vr_machine
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = OLD.vr AND r.round = OLD.round) AND EXISTS (SELECT 1 FROM vr WHERE id = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 採点は、消さない'); END;
CREATE TRIGGER vr_fix_file_rewrite BEFORE UPDATE ON vr_fix_file
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (1)
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 直したファイルの記録は、書き換えない'); END;
CREATE TRIGGER vr_fix_file_origin BEFORE INSERT ON vr_fix_file
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_skill s WHERE s.vr = NEW.vr AND (NEW.path = s.origin_path OR substr(NEW.path, 1, length(s.origin_path) + 1) = s.origin_path || '/')) AND NEW.cause <> 'skill')
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 元の skill のファイルは、直さない'); END;
CREATE TRIGGER vr_stage_late BEFORE INSERT ON vr_stage
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = NEW.vr) AND NEW.reason = '初めの計画')
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 流したあとの段階の追加は、理由を書く'); END;
CREATE TRIGGER vr_stage_added AFTER INSERT ON vr_stage WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = NEW.vr)
BEGIN INSERT INTO vr_plan_change SELECT NEW.vr, coalesce(max(seq), 0) + 1, '段階 ' || NEW.stage, '', '追加', NEW.reason FROM vr_plan_change WHERE vr = NEW.vr; END;
CREATE TRIGGER vr_expect_late BEFORE INSERT ON vr_expect
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = NEW.vr) AND NEW.reason = '初めの計画')
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 流したあとの期待値の追加は、理由を書く'); END;
CREATE TRIGGER vr_expect_added AFTER INSERT ON vr_expect WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = NEW.vr)
BEGIN INSERT INTO vr_plan_change SELECT NEW.vr, coalesce(max(seq), 0) + 1, '期待値 ' || NEW.item_no, '', '追加', NEW.reason FROM vr_plan_change WHERE vr = NEW.vr; END;
CREATE TRIGGER vr_plan_text_late BEFORE INSERT ON vr_plan_text
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = NEW.vr) AND NEW.reason = '初めの計画')
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 流したあとの依頼の文の追加は、理由を書く'); END;
CREATE TRIGGER vr_plan_text_change BEFORE UPDATE ON vr_plan_text
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = OLD.vr) AND NEW.reason = OLD.reason)
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 流したあとの依頼の文の直しは、理由を書く'); END;
CREATE TRIGGER vr_plan_text_added AFTER INSERT ON vr_plan_text WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = NEW.vr)
BEGIN INSERT INTO vr_plan_change SELECT NEW.vr, coalesce(max(seq), 0) + 1, '依頼の文 ' || NEW.stage || '-' || NEW.seq, '', NEW.text, NEW.reason FROM vr_plan_change WHERE vr = NEW.vr; END;
CREATE TRIGGER vr_plan_text_changed AFTER UPDATE ON vr_plan_text WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = OLD.vr)
BEGIN INSERT INTO vr_plan_change SELECT OLD.vr, coalesce(max(seq), 0) + 1, '依頼の文 ' || OLD.stage || '-' || OLD.seq, OLD.text AS old_value, NEW.text AS new_value, NEW.reason FROM vr_plan_change WHERE vr = OLD.vr; END;
CREATE TRIGGER vr_prompt_plan BEFORE INSERT ON vr_prompt
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (NOT EXISTS (SELECT 1 FROM vr_stage g WHERE g.vr = NEW.vr) OR EXISTS (SELECT 1 FROM vr_plan_bad b WHERE b.vr = NEW.vr AND b.why <> '通しの段階がない'))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 段階がそろった検証計画の全段階が合格してから、直すプロンプトを出す'); END;
-- 版 70: 朝の比べの「足りない条件」のうち、今ある行の値だけで決まる物と、書き換えの通り抜け
CREATE TRIGGER vr_skill_copy_project BEFORE INSERT ON vr_skill
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr p WHERE p.id = NEW.vr AND NEW.copy_path GLOB '/?*/.claude/skills/?*' AND substr(NEW.copy_path, 1, length(p.project) + 16) <> p.project || '/.claude/skills/'))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: コピーは、題材のプロジェクトの .claude/skills/ に置く'); END;
CREATE TRIGGER vr_skill_copy_project_update BEFORE UPDATE OF copy_path ON vr_skill
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr p WHERE p.id = NEW.vr AND NEW.copy_path GLOB '/?*/.claude/skills/?*' AND substr(NEW.copy_path, 1, length(p.project) + 16) <> p.project || '/.claude/skills/'))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: コピーは、題材のプロジェクトの .claude/skills/ に置く'); END;
CREATE TRIGGER vr_plan_text_leak BEFORE INSERT ON vr_plan_text
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_expect e WHERE e.vr = NEW.vr AND instr(NEW.text, e.cond) > 0) OR EXISTS (SELECT 1 FROM vr_skill k WHERE k.vr = NEW.vr AND length(k.skill) >= 8 AND instr(NEW.text, k.skill) > 0))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 依頼の文に、合否の条件と skill の名前を書かない'); END;
CREATE TRIGGER vr_plan_text_leak_update BEFORE UPDATE OF text ON vr_plan_text
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_expect e WHERE e.vr = NEW.vr AND instr(NEW.text, e.cond) > 0) OR EXISTS (SELECT 1 FROM vr_skill k WHERE k.vr = NEW.vr AND length(k.skill) >= 8 AND instr(NEW.text, k.skill) > 0))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 依頼の文に、合否の条件と skill の名前を書かない'); END;
CREATE TRIGGER vr_expect_leak BEFORE INSERT ON vr_expect
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_plan_text t WHERE t.vr = NEW.vr AND instr(t.text, NEW.cond) > 0))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 依頼の文にある字を、合否の条件にしない'); END;
CREATE TRIGGER vr_expect_leak_update BEFORE UPDATE OF cond ON vr_expect
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_plan_text t WHERE t.vr = NEW.vr AND instr(t.text, NEW.cond) > 0))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 依頼の文にある字を、合否の条件にしない'); END;
CREATE TRIGGER vr_round_causes BEFORE INSERT ON vr_round
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_round r JOIN vr_round_result x ON x.vr = r.vr AND x.round = r.round WHERE r.vr = NEW.vr AND r.stage < NEW.stage AND x.answer = 'いいえ' AND NOT EXISTS (SELECT 1 FROM vr_cause c WHERE c.vr = x.vr AND c.round = x.round AND c.item_no = x.item_no)))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 外れの全部に原因を書いてから、次の段階を流す'); END;
-- 単独の段階が、skill の前提の少ない順でない計画(検証 1-6)。後ろの skill を先に確かめてよい場合があるので、見るだけ
CREATE VIEW vr_order_note AS
SELECT g.vr, g.stage FROM vr_stage g JOIN vr_skill a ON a.vr = g.vr AND a.skill = g.skill WHERE g.kind = '単独' AND EXISTS (SELECT 1 FROM vr_stage h JOIN vr_skill b ON b.vr = h.vr AND b.skill = h.skill WHERE h.vr = g.vr AND h.kind = '単独' AND h.stage < g.stage AND b.ord > a.ord);
CREATE TRIGGER vr_cause_used BEFORE UPDATE OF vr, round, item_no, cause ON vr_cause
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND ((NEW.cause <> OLD.cause OR NEW.round <> OLD.round OR NEW.vr <> OLD.vr) AND EXISTS (SELECT 1 FROM vr_fix f WHERE f.vr = OLD.vr AND f.round = OLD.round AND f.cause = OLD.cause) AND NOT EXISTS (SELECT 1 FROM vr_cause c WHERE c.vr = OLD.vr AND c.round = OLD.round AND c.cause = OLD.cause AND c.item_no <> OLD.item_no))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 直しがある原因は、書き換えない'); END;
CREATE TRIGGER vr_cause_used_delete BEFORE DELETE ON vr_cause
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_fix f WHERE f.vr = OLD.vr AND f.round = OLD.round AND f.cause = OLD.cause) AND NOT EXISTS (SELECT 1 FROM vr_cause c WHERE c.vr = OLD.vr AND c.round = OLD.round AND c.cause = OLD.cause AND c.item_no <> OLD.item_no) AND EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = OLD.vr AND r.round = OLD.round) AND EXISTS (SELECT 1 FROM vr_expect e WHERE e.vr = OLD.vr AND e.item_no = OLD.item_no))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 直しがある原因は、消さない'); END;
CREATE TRIGGER vr_fix_rerun BEFORE UPDATE OF vr, round, cause, target ON vr_fix
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND ((NEW.cause <> OLD.cause OR NEW.target <> OLD.target OR NEW.round <> OLD.round OR NEW.vr <> OLD.vr) AND EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = OLD.vr AND r.round > OLD.round))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 流し直したあとに、直しの原因と直す先を書き換えない'); END;
CREATE TRIGGER vr_fix_check_rerun BEFORE UPDATE ON vr_fix_check
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND ((NEW.passed <> OLD.passed OR NEW.judges <> OLD.judges OR NEW.kind <> OLD.kind OR NEW.round <> OLD.round OR NEW.cause <> OLD.cause) AND EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = OLD.vr AND r.round > OLD.round))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 流し直したあとに、直しの確かめを書き換えない'); END;
CREATE TRIGGER vr_fix_check_rerun_delete BEFORE DELETE ON vr_fix_check
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = OLD.vr AND r.round > OLD.round) AND EXISTS (SELECT 1 FROM vr_fix f WHERE f.vr = OLD.vr AND f.round = OLD.round AND f.cause = OLD.cause))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 流し直したあとに、直しの確かめを消さない'); END;
CREATE TRIGGER vr_material_ran BEFORE UPDATE ON vr_material
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND ((NEW.hash <> OLD.hash OR NEW.path <> OLD.path OR NEW.round <> OLD.round OR NEW.vr <> OLD.vr) AND EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = OLD.vr AND (OLD.round = 0 OR r.round = OLD.round)))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 流した回の題材の値は、書き換えない'); END;
CREATE TRIGGER vr_material_ran_delete BEFORE DELETE ON vr_material
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = OLD.vr AND (OLD.round = 0 OR r.round = OLD.round)) AND EXISTS (SELECT 1 FROM vr WHERE id = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 流した回の題材の値は、消さない'); END;
CREATE TRIGGER vr_prompt_no_path BEFORE INSERT ON vr_prompt
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr p WHERE p.id = NEW.vr AND instr(NEW.old_text || char(10) || NEW.new_text || char(10) || NEW.reason, p.project) > 0) OR EXISTS (SELECT 1 FROM vr_skill k WHERE k.vr = NEW.vr AND (instr(NEW.old_text || char(10) || NEW.new_text || char(10) || NEW.reason, k.origin_path) > 0 OR instr(NEW.old_text || char(10) || NEW.new_text || char(10) || NEW.reason, k.copy_path) > 0)))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: プロンプトの文に、題材と skill のパスを書かない'); END;
CREATE TRIGGER vr_prompt_no_path_update BEFORE UPDATE ON vr_prompt
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr p WHERE p.id = NEW.vr AND instr(NEW.old_text || char(10) || NEW.new_text || char(10) || NEW.reason, p.project) > 0) OR EXISTS (SELECT 1 FROM vr_skill k WHERE k.vr = NEW.vr AND (instr(NEW.old_text || char(10) || NEW.new_text || char(10) || NEW.reason, k.origin_path) > 0 OR instr(NEW.old_text || char(10) || NEW.new_text || char(10) || NEW.reason, k.copy_path) > 0)))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: プロンプトの文に、題材と skill のパスを書かない'); END;
CREATE TRIGGER vr_through_after AFTER INSERT ON vr_stage
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_stage g JOIN vr_stage h ON h.vr = g.vr AND h.stage > g.stage WHERE g.vr = NEW.vr AND g.kind = '通し' AND h.kind = '単独'))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 通しの段階は、単独の段階のあとに置く'); END;
CREATE TRIGGER vr_through_after_update AFTER UPDATE OF stage, kind ON vr_stage
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_stage g JOIN vr_stage h ON h.vr = g.vr AND h.stage > g.stage WHERE g.vr = NEW.vr AND g.kind = '通し' AND h.kind = '単独'))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 通しの段階は、単独の段階のあとに置く'); END;
-- 条件ごとの判定者は 2 人。3 人目は割れたときだけ足す決まり(検証 2-7)。初めから 3 人で判定する計画を止めないように、見るだけ
CREATE VIEW vr_extra_judge_note AS SELECT vr, round, item_no FROM vr_vote GROUP BY vr, round, item_no HAVING count(*) > 2 AND (sum(answer = 'はい') = count(*) OR sum(answer = 'いいえ') = count(*));
-- 検証の終わり(検証 1-1、1-4、1-6、2-8)。「完了」は vr_end_bad が 0 件のときだけ入る。行を書かない検証は、何も止まらない
CREATE TABLE vr_end (vr TEXT NOT NULL PRIMARY KEY REFERENCES vr(id) ON DELETE CASCADE, result TEXT NOT NULL CHECK (result IN ('完了', '上限で止めた', '中止'))) STRICT, WITHOUT ROWID;
-- 完了に足りない条件。1 行が 1 つ
CREATE VIEW vr_end_bad AS
SELECT vr, '1-1 元の skill と置き場' AS why FROM vr_skill_bad
UNION ALL SELECT g.vr, '1-4 全段階の合格' FROM vr_stage g WHERE NOT EXISTS (SELECT 1 FROM vr_stage_pass p WHERE p.vr = g.vr AND p.stage = g.stage)
UNION ALL SELECT w.id, '1-4 段階がない' FROM vr w WHERE NOT EXISTS (SELECT 1 FROM vr_stage g WHERE g.vr = w.id)
UNION ALL SELECT k.vr, '1-6 単独の段階' FROM vr_skill k WHERE NOT EXISTS (SELECT 1 FROM vr_stage g WHERE g.vr = k.vr AND g.skill = k.skill AND g.kind = '単独')
UNION ALL SELECT r.vr, '2-8 違う動きの一覧' FROM vr_round r WHERE NOT EXISTS (SELECT 1 FROM vr_collect c WHERE c.vr = r.vr AND c.round = r.round);
CREATE TRIGGER vr_end_complete BEFORE INSERT ON vr_end
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (NEW.result = '完了' AND EXISTS (SELECT 1 FROM vr_end_bad b WHERE b.vr = NEW.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 足りない条件(vr_end_bad)がある間は、完了にしない'); END;
CREATE TRIGGER vr_end_cleanup BEFORE INSERT ON vr_end
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (NEW.result <> '完了' AND EXISTS (SELECT 1 FROM vr_skill_bad b WHERE b.vr = NEW.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 片付けてから、検証を終える'); END;
CREATE TRIGGER vr_end_fixed BEFORE UPDATE ON vr_end
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (1)
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終わりの行は、書き換えない'); END;
CREATE TRIGGER vr_skill_closed_insert BEFORE INSERT ON vr_skill
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = NEW.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_skill_closed_update BEFORE UPDATE ON vr_skill
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_skill_closed_delete BEFORE DELETE ON vr_skill
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = OLD.vr) AND EXISTS (SELECT 1 FROM vr WHERE id = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_stage_closed_insert BEFORE INSERT ON vr_stage
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = NEW.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_stage_closed_update BEFORE UPDATE ON vr_stage
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_stage_closed_delete BEFORE DELETE ON vr_stage
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = OLD.vr) AND EXISTS (SELECT 1 FROM vr WHERE id = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_expect_closed_insert BEFORE INSERT ON vr_expect
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = NEW.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_expect_closed_update BEFORE UPDATE ON vr_expect
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_expect_closed_delete BEFORE DELETE ON vr_expect
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = OLD.vr) AND EXISTS (SELECT 1 FROM vr WHERE id = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_round_closed_insert BEFORE INSERT ON vr_round
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = NEW.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_round_closed_update BEFORE UPDATE ON vr_round
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_round_closed_delete BEFORE DELETE ON vr_round
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = OLD.vr) AND EXISTS (SELECT 1 FROM vr WHERE id = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_collect_closed_insert BEFORE INSERT ON vr_collect
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = NEW.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_collect_closed_update BEFORE UPDATE ON vr_collect
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_collect_closed_delete BEFORE DELETE ON vr_collect
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = OLD.vr) AND EXISTS (SELECT 1 FROM vr WHERE id = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_material_closed_insert BEFORE INSERT ON vr_material
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = NEW.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_material_closed_update BEFORE UPDATE ON vr_material
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_material_closed_delete BEFORE DELETE ON vr_material
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = OLD.vr) AND EXISTS (SELECT 1 FROM vr WHERE id = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_machine_closed_insert BEFORE INSERT ON vr_machine
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = NEW.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_machine_closed_update BEFORE UPDATE ON vr_machine
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_machine_closed_delete BEFORE DELETE ON vr_machine
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = OLD.vr) AND EXISTS (SELECT 1 FROM vr WHERE id = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_vote_closed_insert BEFORE INSERT ON vr_vote
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = NEW.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_vote_closed_update BEFORE UPDATE ON vr_vote
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
CREATE TRIGGER vr_vote_closed_delete BEFORE DELETE ON vr_vote
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM vr_end WHERE vr = OLD.vr) AND EXISTS (SELECT 1 FROM vr WHERE id = OLD.vr))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 終えた検証の行は、変えない'); END;
-- 検証の報告の行: 段階ごとの合否、根拠、原因、回数(検証 4-4)
CREATE VIEW vr_report AS
SELECT g.vr, g.stage, g.skill, CASE WHEN p.stage IS NULL THEN '不合格' ELSE '合格' END AS result,
  (SELECT count(*) FROM vr_round r WHERE r.vr = g.vr AND r.stage = g.stage) AS rounds,
  (SELECT group_concat(x.e, ' / ') FROM (SELECT m.evidence e FROM vr_machine m JOIN vr_round r ON r.vr = m.vr AND r.round = m.round WHERE r.vr = g.vr AND r.stage = g.stage UNION ALL SELECT v.evidence FROM vr_vote v JOIN vr_round r ON r.vr = v.vr AND r.round = v.round WHERE r.vr = g.vr AND r.stage = g.stage) AS x) AS evidence,
  (SELECT group_concat(c.cause || ': ' || c.evidence, ' / ') FROM vr_cause c JOIN vr_round r ON r.vr = c.vr AND r.round = c.round WHERE r.vr = g.vr AND r.stage = g.stage) AS causes,
  (SELECT group_concat(f.path, ' / ') FROM vr_fix_file f JOIN vr_round r ON r.vr = f.vr AND r.round = f.round WHERE r.vr = g.vr AND r.stage = g.stage) AS fixed
FROM vr_stage g LEFT JOIN vr_stage_pass p ON p.vr = g.vr AND p.stage = g.stage;

-- ======================================================================
-- M. スキルを作る流れの記録(規約集 skill-making-flow-rule の DB で止まる条件)
-- ======================================================================
-- 作業 1 件。フォルダのパスは、開始日時から DB が作る(規則 1-2)
CREATE TABLE mf_work (
  started_at TEXT NOT NULL PRIMARY KEY CHECK (started_at GLOB '20[0-9][0-9]-[0-1][0-9]-[0-3][0-9]-[0-2][0-9][0-5][0-9]' AND strftime('%Y-%m-%d %H%M', substr(started_at, 1, 10) || ' ' || substr(started_at, 12, 2) || ':' || substr(started_at, 14, 2)) IS substr(started_at, 1, 10) || ' ' || substr(started_at, 12)),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  requirement_title TEXT CHECK (requirement_title IS NULL OR requirement_title = title || 'のスキルの要件定義書'),  -- 要件定義書の題名(流れ 1-2)。書く前は NULL
  folder TEXT NOT NULL GENERATED ALWAYS AS ('output/' || started_at || '/') VIRTUAL
) STRICT, WITHOUT ROWID;
-- 作業と、その中のスキル。skill が '' の行は、段階 1 と 2(スキルに分ける前)
CREATE TABLE mf_skill (
  work TEXT NOT NULL REFERENCES mf_work(started_at) ON DELETE CASCADE, skill TEXT NOT NULL CHECK (skill = '' OR (skill NOT GLOB '*[^a-z0-9-]*')), ord INTEGER NOT NULL CHECK (ord >= 0),
  folder TEXT NOT NULL GENERATED ALWAYS AS (CASE skill WHEN '' THEN 'output/' || work || '/' ELSE 'output/' || work || '/skills/' || skill || '/' END) VIRTUAL,
  CHECK ((skill = '') = (ord = 0)), PRIMARY KEY (work, skill), UNIQUE (work, ord)
) STRICT, WITHOUT ROWID;
-- 段階を通った記録。次の段階に進む条件と、完了の報告の両方があって、通ったことになる(規則 1-1、1-4)。段階 5 の突き合わせと直しの組は 3 回まで、段階 8 の流し直しは 3 回まで
-- 作る流れ 規則 1-3: 依頼の文の形で、始める段階が決まる。行がない作業は段階 1 から始める
CREATE TABLE mf_start (
  work TEXT NOT NULL PRIMARY KEY REFERENCES mf_work(started_at) ON DELETE CASCADE,
  form TEXT NOT NULL, stage INTEGER NOT NULL,
  CHECK ((stage = 1 AND form = '作る依頼') OR (stage = 2 AND form = '要件定義書のパス') OR (stage = 3 AND form = '分割設計書のパス') OR (stage = 4 AND form = '構成の案のパス') OR (stage = 5 AND form IN ('スキルのフォルダ', '直す依頼', 'テストを作る依頼', '判定の記録のパス')) OR (stage = 7 AND form = 'テスト計画書とケースの番号') OR (stage = 8 AND form = 'テストを流す依頼'))
) STRICT, WITHOUT ROWID;
-- 作る流れ 規則 1-4: テスト計画書が段階 5 の前からあり、直しが計画書の項目を変えていないスキルは、段階 5 の次に段階 8 へ進む
CREATE TABLE mf_plan (
  work TEXT NOT NULL, skill TEXT NOT NULL, before5 INTEGER NOT NULL CHECK (before5 IN (0, 1)), changed INTEGER NOT NULL DEFAULT 0 CHECK (changed IN (0, 1)),
  PRIMARY KEY (work, skill), FOREIGN KEY (work, skill) REFERENCES mf_skill(work, skill) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
-- 作る流れの段階の回: 次に進む条件を満たしたかと、完了を報告したか(流れ 1-1、1-4)
CREATE TABLE mf_stage (
  work TEXT NOT NULL, skill TEXT NOT NULL, stage INTEGER NOT NULL CHECK (stage BETWEEN 1 AND 8), attempt INTEGER NOT NULL CHECK (attempt > 0),
  condition_met INTEGER NOT NULL CHECK (condition_met IN (0, 1)), reported INTEGER NOT NULL CHECK (reported IN (0, 1)),
  lap INTEGER NOT NULL DEFAULT 1 CHECK (lap IN (1, 2)),                 -- 2 は、段階 3 に戻ったあと
  whole INTEGER NOT NULL DEFAULT 0 CHECK (whole IN (0, 1)),             -- 1 は、流し直しのあとの全シナリオの 1 回(3 回に数えない)
  approval TEXT CHECK (approval IS NULL OR length(trim(approval, ' ' || char(9) || char(10) || char(13) || '　')) > 0),  -- 承認を求めた質問への、ユーザーの答えの原文。段階 1、2、3、6 は、これがないと達成にできない
  CHECK ((stage <= 2) = (skill = '')), CHECK (lap = 1 OR stage >= 3), CHECK (whole = 0 OR stage = 8),
  CHECK (stage <> 5 OR attempt <= 3), CHECK (stage <> 8 OR attempt <= 4 + whole),
  PRIMARY KEY (work, skill, stage, lap, attempt), FOREIGN KEY (work, skill) REFERENCES mf_skill(work, skill) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE TRIGGER mf_stage_order BEFORE INSERT ON mf_stage
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (NEW.stage > 1
  AND NOT (NEW.attempt = 1 AND NEW.lap = 1 AND EXISTS (SELECT 1 FROM mf_start x WHERE x.work = NEW.work AND x.stage = NEW.stage))
  AND NOT (NEW.stage = 6 AND NEW.condition_met = 0 AND NEW.reported = 0 AND EXISTS (SELECT 1 FROM mf_stage p WHERE p.work = NEW.work AND p.skill = NEW.skill AND p.stage = 5 AND p.lap = NEW.lap))
  AND NOT (NEW.stage = 8 AND EXISTS (SELECT 1 FROM mf_stage p WHERE p.work = NEW.work AND p.skill = NEW.skill AND p.stage = 5 AND p.lap = NEW.lap AND p.condition_met = 1 AND p.reported = 1) AND EXISTS (SELECT 1 FROM mf_plan k WHERE k.work = NEW.work AND k.skill = NEW.skill AND k.before5 = 1 AND k.changed = 0) AND NOT EXISTS (SELECT 1 FROM mf_return r WHERE r.work = NEW.work AND r.skill = NEW.skill))
  AND NOT (NEW.attempt > 1 AND EXISTS (SELECT 1 FROM mf_stage p WHERE p.work = NEW.work AND p.skill = NEW.skill AND p.stage = NEW.stage AND p.lap = NEW.lap AND p.attempt = NEW.attempt - 1))
  AND NOT (NEW.stage = 3 AND NEW.lap = 2)
  AND NOT EXISTS (SELECT 1 FROM mf_stage p WHERE p.work = NEW.work AND p.skill = CASE WHEN NEW.stage <= 3 THEN '' ELSE NEW.skill END AND p.stage = NEW.stage - 1 AND (NEW.stage <= 3 OR p.lap = NEW.lap) AND p.condition_met = 1 AND p.reported = 1))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 前の段階の、次に進む条件と完了の報告がそろうまで、次の段階を始めない'); END;
CREATE TRIGGER mf_stage_count BEFORE INSERT ON mf_stage
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND ((NEW.lap = 2 AND NOT EXISTS (SELECT 1 FROM mf_return r WHERE r.work = NEW.work AND r.skill = NEW.skill))
  OR (NEW.attempt > 1 AND NOT EXISTS (SELECT 1 FROM mf_stage p WHERE p.work = NEW.work AND p.skill = NEW.skill AND p.stage = NEW.stage AND p.attempt = NEW.attempt - 1 AND (NEW.stage = 8 OR p.lap = NEW.lap)))
  OR (NEW.whole = 1 AND NOT EXISTS (SELECT 1 FROM mf_stage p WHERE p.work = NEW.work AND p.skill = NEW.skill AND p.stage = 8 AND p.attempt > 1 AND p.attempt = NEW.attempt - 1 AND p.condition_met = 1)))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 回数は 1 ずつ数え、戻ったあとの周は戻った記録があるときだけ、全シナリオの 1 回は流し直しの合格のあとだけ'); END;
CREATE TRIGGER mf_stage_rewrite BEFORE UPDATE ON mf_stage
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (NEW.work <> OLD.work OR NEW.skill <> OLD.skill OR NEW.stage <> OLD.stage OR NEW.attempt <> OLD.attempt OR NEW.lap <> OLD.lap OR NEW.whole <> OLD.whole OR NEW.condition_met < OLD.condition_met OR NEW.reported < OLD.reported
  OR (NEW.stage = 6 AND (NEW.condition_met = 1 OR NEW.reported = 1) AND NOT EXISTS (SELECT 1 FROM mf_stage p WHERE p.work = NEW.work AND p.skill = NEW.skill AND p.stage = 5 AND p.lap = NEW.lap AND p.condition_met = 1 AND p.reported = 1) AND NOT EXISTS (SELECT 1 FROM mf_start x WHERE x.work = NEW.work AND x.stage = 6)))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 段階の行は、未達と未報告を進めるだけで、戻さず、付け替えない'); END;
-- 作る流れ 1-1: 段階 1、2、3、6 の「次の段階に進む条件」は、ユーザーの承認を持つ。答えの原文がないまま、達成にしない。一度書いた答えは、書き換えない
CREATE TRIGGER mf_stage_approval_insert BEFORE INSERT ON mf_stage
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (NEW.stage IN (1, 2, 3, 6) AND NEW.condition_met = 1 AND NEW.approval IS NULL)
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 段階 1、2、3、6 は、ユーザーの承認の答えの原文(approval)がないと、達成にできない'); END;
CREATE TRIGGER mf_stage_approval_update BEFORE UPDATE ON mf_stage
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND ((NEW.stage IN (1, 2, 3, 6) AND NEW.condition_met = 1 AND NEW.approval IS NULL) OR (OLD.approval IS NOT NULL AND NEW.approval IS NOT OLD.approval))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 段階 1、2、3、6 は、ユーザーの承認の答えの原文(approval)がないと達成にできず、書いた答えは書き換えられない'); END;
CREATE TRIGGER mf_start_late BEFORE INSERT ON mf_start
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM mf_stage p WHERE p.work = NEW.work))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 始める段階は、段階の行を書く前に決める'); END;
CREATE TRIGGER mf_start_change BEFORE UPDATE ON mf_start
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (1)
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 始める段階は、書き換えない'); END;
CREATE TRIGGER mf_plan_late BEFORE INSERT ON mf_plan
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (EXISTS (SELECT 1 FROM mf_stage p WHERE p.work = NEW.work AND p.skill = NEW.skill AND p.stage >= 5))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: テスト計画書が前からあるかは、段階 5 の行より前に書く'); END;
CREATE TRIGGER mf_plan_rewrite BEFORE UPDATE ON mf_plan
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND (NEW.work <> OLD.work OR NEW.skill <> OLD.skill OR NEW.before5 <> OLD.before5 OR NEW.changed < OLD.changed)
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: テスト計画書の記録は、直しが項目を変えたことの追加だけができる'); END;
-- 段階 3 に戻った記録: 1 本のスキルに 1 回まで(流れ 1-4)
CREATE TABLE mf_return (work TEXT NOT NULL, skill TEXT NOT NULL, reason TEXT NOT NULL CHECK (length(trim(reason)) > 0), PRIMARY KEY (work, skill), FOREIGN KEY (work, skill) REFERENCES mf_skill(work, skill) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 正本へ移すときの、スキルのフォルダのファイルと、正本のフォルダのファイル(どちらもコマンドで集める。規則 1-5)
CREATE TABLE mf_file (work TEXT NOT NULL, skill TEXT NOT NULL, place TEXT NOT NULL CHECK (place IN ('作業', '正本')), path TEXT NOT NULL CHECK (length(path) > 0 AND path NOT GLOB '/*'), hash TEXT NOT NULL CHECK (length(hash) = 64),
  PRIMARY KEY (work, skill, place, path), FOREIGN KEY (work, skill) REFERENCES mf_skill(work, skill) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 正本へ移していないファイル(作る流れ 1-5)。
CREATE VIEW mf_not_moved AS
SELECT a.work, a.skill, a.path FROM mf_file a
WHERE a.place = '作業' AND a.path NOT GLOB 'tests/*' AND a.path NOT IN ('構成の案.md', '依頼の一覧.md')
  AND NOT EXISTS (SELECT 1 FROM mf_file b WHERE b.work = a.work AND b.skill = a.skill AND b.place = '正本' AND b.path = a.path AND b.hash = a.hash);

-- 版 57、版 60 の見直しの指摘の直し(版 69)
CREATE UNIQUE INDEX skill_relation_same ON skill_relation(from_skill, to_skill, kind, coalesce(out_seq, 0), coalesce(output_name, ''), coalesce(input_name, ''), coalesce(path, ''));
-- 互いに先になる順を持つ目的
CREATE VIEW goal_cycle AS
WITH RECURSIVE r(goal, after_goal) AS (SELECT goal, after_goal FROM goal_after UNION SELECT r.goal, g.after_goal FROM r JOIN goal_after g ON g.goal = r.after_goal)
SELECT DISTINCT goal FROM r WHERE goal = after_goal;
CREATE TRIGGER goal_after_no_cycle_insert AFTER INSERT ON goal_after
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later) AND (EXISTS (SELECT 1 FROM goal_cycle))
BEGIN SELECT RAISE(ABORT, '目的どうしが、互いに先になる順は登録できない'); END;
CREATE TRIGGER goal_after_no_cycle_update AFTER UPDATE ON goal_after
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later) AND (EXISTS (SELECT 1 FROM goal_cycle))
BEGIN SELECT RAISE(ABORT, '目的どうしが、互いに先になる順は登録できない'); END;
-- 輪になるスキルの関係(要件 F4)。1 行が、輪に入る 1 本のスキル。種類「戻る」は、前へ戻るための関係なので、数えない
CREATE VIEW skill_relation_cycle AS
WITH RECURSIVE r(from_skill, to_skill) AS (SELECT from_skill, to_skill FROM skill_relation WHERE kind <> '戻る' UNION SELECT r.from_skill, g.to_skill FROM r JOIN skill_relation g ON g.from_skill = r.to_skill AND g.kind <> '戻る')
SELECT DISTINCT from_skill AS skill FROM r WHERE from_skill = to_skill;
CREATE TRIGGER skill_relation_no_cycle_insert AFTER INSERT ON skill_relation
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later) AND NEW.kind <> '戻る' AND NEW.from_skill IN (SELECT skill FROM skill_relation_cycle)
BEGIN SELECT RAISE(ABORT, 'スキルの関係(「戻る」のほか)が、輪になる順は登録できない'); END;
CREATE TRIGGER skill_relation_no_cycle_update AFTER UPDATE OF from_skill, to_skill, kind ON skill_relation
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later) AND NEW.kind <> '戻る' AND NEW.from_skill IN (SELECT skill FROM skill_relation_cycle)
BEGIN SELECT RAISE(ABORT, 'スキルの関係(「戻る」のほか)が、輪になる順は登録できない'); END;
-- 文で書いた、渡す出力の名前のうち、渡す側の出力(SKILL.md の最終出力と、一覧の出力)にない物(要件 F4)。1 行が 1 つの関係。
-- 種類「部品として使う」は、最終出力でない物も渡すので、見ない。出力の行を 1 つも持たないスキルは、照らし合わせる相手がないので、見ない(どちらも、前の一覧の確かめと同じ範囲)
CREATE VIEW skill_relation_output_bad AS
SELECT r.id, r.from_skill AS skill, r.output_name FROM skill_relation r
WHERE r.output_name IS NOT NULL AND r.kind <> '部品として使う'
  AND NOT EXISTS (SELECT 1 FROM skill_output o WHERE o.skill = r.from_skill AND o.name = r.output_name)
  AND NOT EXISTS (SELECT 1 FROM list_output_name l WHERE l.owner = r.from_skill AND l.shown_name = r.output_name)
  AND (EXISTS (SELECT 1 FROM skill_output o WHERE o.skill = r.from_skill) OR EXISTS (SELECT 1 FROM list_output l WHERE l.owner = r.from_skill));
CREATE TRIGGER skill_relation_output_insert AFTER INSERT ON skill_relation
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later) AND EXISTS (SELECT 1 FROM skill_relation_output_bad b WHERE b.id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'スキルの関係が渡す出力の名前が、渡す側のスキルの出力にない'); END;
CREATE TRIGGER skill_relation_output_update AFTER UPDATE OF id, from_skill, kind, output_name ON skill_relation
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later) AND EXISTS (SELECT 1 FROM skill_relation_output_bad b WHERE b.id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'スキルの関係が渡す出力の名前が、渡す側のスキルの出力にない'); END;
-- どの目的にも入っていない、公開するスキルと規約集(要件 F5)。1 行が 1 件。表 list_setting の「目的から外すフォルダ」に書いたフォルダの物は、出さない(前の一覧の確かめと同じ)。
-- 版の登録は断らない(規則順-2)。公開の前の確かめ(ビュー skill_release_block)が止める
CREATE VIEW no_goal AS
SELECT 'スキル' AS kind, c.skill AS name, c.dir, c.list_name FROM catalog_skill c JOIN skill k ON k.name = c.skill AND k.status = '現役' WHERE c.publish = 1 AND NOT EXISTS (SELECT 1 FROM goal_step t WHERE t.skill = c.skill)
  AND NOT EXISTS (SELECT 1 FROM list_setting s, json_each(s.value) j WHERE s.key = '目的から外すフォルダ' AND j.value = c.dir)
UNION ALL
SELECT '規約集', r.name, r.dir, r.list_name FROM rule_set r WHERE r.publish = 1 AND NOT EXISTS (SELECT 1 FROM goal_rule g WHERE g.rule = r.name)
  AND NOT EXISTS (SELECT 1 FROM list_setting s, json_each(s.value) j WHERE s.key = '目的から外すフォルダ' AND j.value = r.dir);
CREATE TRIGGER skill_bullet_section_insert BEFORE INSERT ON skill_bullet
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later) AND (EXISTS (SELECT 1 FROM template_section x WHERE x.form = NEW.form AND x.section_key = NEW.section AND x.content NOT IN ('章の中の箇条書き', '箇条書き')))
BEGIN SELECT RAISE(ABORT, '箇条書きでない章に、箇条書きの行は登録できない'); END;
CREATE TRIGGER skill_bullet_section_update BEFORE UPDATE OF form, section ON skill_bullet
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM sf_fk_check_later) AND (EXISTS (SELECT 1 FROM template_section x WHERE x.form = NEW.form AND x.section_key = NEW.section AND x.content NOT IN ('章の中の箇条書き', '箇条書き')))
BEGIN SELECT RAISE(ABORT, '箇条書きでない章に、箇条書きの行は登録できない'); END;
CREATE TRIGGER skill_no_replace_rename BEFORE UPDATE OF name ON skill
WHEN NEW.name <> OLD.name AND EXISTS (SELECT 1 FROM skill WHERE name = NEW.name)
BEGIN SELECT RAISE(ABORT, '同じ名前のスキルがある(置き換えはできない)'); END;
-- スキルの置き場。1 行が、いつもの置き場でない所に置くスキル 1 本。行のないスキルは、いつもの置き場にあり、その名前は表 skill の名前である。
-- 同じ名前のスキルを、別の置き場にも持つための表。表 skill の名前(どの表も指す、DB の中の名前)は「<名前>-at-<置き場>」にして、書き出しのフォルダの名前と、SKILL.md の name には、この表の名前を使う。
-- 同じ置き場の同じ名前は、DB の中の名前が同じになるので、表 skill の主キーが断る。いつもの置き場は、この表に書けない(行がないことで表す)。
-- 書く人へ: 直しの JSON では、欄 skill に名前、欄 置き場 に置き場を書く。コマンドが、DB の中の名前と、この表の行を作る
CREATE TABLE sf_skill_place (
  skill TEXT NOT NULL PRIMARY KEY REFERENCES skill(name) ON DELETE CASCADE,   -- ON UPDATE CASCADE は付けない(名前だけを変えて、置き場の行を直し忘れた直しを、外部キーが止める)
  place TEXT NOT NULL CHECK (length(place) BETWEEN 1 AND 40 AND place GLOB '[a-z]*' AND place NOT GLOB '*[^a-z0-9-]*' AND place NOT GLOB '*--*' AND place NOT GLOB '*-'
    AND place NOT GLOB 'at-*' AND instr(place, '-at-') = 0),   -- 「-at-」を入れない(名前と置き場の境が、1 つに決まる)
  name TEXT NOT NULL CHECK (length(name) BETWEEN 3 AND 64 AND name GLOB '[a-z]*' AND name NOT GLOB '*[^a-z0-9-]*' AND name NOT GLOB '*--*' AND name NOT GLOB '*-'),   -- 表 skill の名前と同じ決まり
  UNIQUE (place, name),
  CHECK (skill = name || '-at-' || place)
) STRICT, WITHOUT ROWID;
-- 表 skill の名前に掛かる決まりを、書き出す名前にも掛ける(DB の中の名前は、後ろに置き場が付くので、短い名前と、何の物か分からない名前が、通ってしまうため)
CREATE TRIGGER sf_skill_place_name_insert BEFORE INSERT ON sf_skill_place
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_name WHERE word = substr(NEW.name, instr(NEW.name, '-') + 1))
BEGIN SELECT RAISE(ABORT, '最初の語のあとが、何の物か分からない語だけ'); END;
CREATE TRIGGER sf_skill_place_name_update BEFORE UPDATE OF name ON sf_skill_place
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM ng_name WHERE word = substr(NEW.name, instr(NEW.name, '-') + 1))
BEGIN SELECT RAISE(ABORT, '最初の語のあとが、何の物か分からない語だけ'); END;
CREATE TRIGGER sf_skill_place_form_insert BEFORE INSERT ON sf_skill_place
WHEN instr(NEW.name, '-') = 0 AND (SELECT form FROM skill WHERE name = NEW.skill) <> 'そのほか'
BEGIN SELECT RAISE(ABORT, 'スキルの名前は、2 つ以上の語をハイフンでつなぐ'); END;
CREATE TRIGGER sf_skill_place_form_update BEFORE UPDATE OF name ON sf_skill_place
WHEN instr(NEW.name, '-') = 0 AND (SELECT form FROM skill WHERE name = NEW.skill) <> 'そのほか'
BEGIN SELECT RAISE(ABORT, 'スキルの名前は、2 つ以上の語をハイフンでつなぐ'); END;
CREATE TRIGGER sf_skill_place_form_change BEFORE UPDATE OF form ON skill
WHEN NEW.form <> 'そのほか' AND EXISTS (SELECT 1 FROM sf_skill_place p WHERE p.skill = OLD.name AND instr(p.name, '-') = 0)
BEGIN SELECT RAISE(ABORT, 'スキルの名前は、2 つ以上の語をハイフンでつなぐ'); END;
-- 置き場は、スキルを登録するときに決める。版のあるスキルに置き場を付けることと、置き場の行だけを消すことは、書き出しの場所と名前を黙って変えるので、止める
CREATE TRIGGER sf_skill_place_late BEFORE INSERT ON sf_skill_place
WHEN EXISTS (SELECT 1 FROM skill_version WHERE skill = NEW.skill)
BEGIN SELECT RAISE(ABORT, '版のあるスキルに、あとから置き場を付けることはできない'); END;
CREATE TRIGGER sf_skill_place_move BEFORE UPDATE OF place ON sf_skill_place
WHEN NEW.place <> OLD.place
BEGIN SELECT RAISE(ABORT, 'スキルの置き場は、変えられない'); END;
CREATE TRIGGER sf_skill_place_keep BEFORE DELETE ON sf_skill_place
WHEN EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)
BEGIN SELECT RAISE(ABORT, 'スキルの置き場の行だけを、消すことはできない'); END;
-- スキルの、書き出す名前と置き場。place が空の行は、いつもの置き場
CREATE VIEW sf_skill_name AS
SELECT k.name AS skill, coalesce(p.name, k.name) AS name, coalesce(p.place, '') AS place FROM skill k LEFT JOIN sf_skill_place p ON p.skill = k.name;
-- zip の中のフォルダは、名前で決まるので、同じ名前のスキルを 2 本は入れられない
CREATE TRIGGER sf_bundle_skill_same_name BEFORE INSERT ON bundle_skill
WHEN EXISTS (SELECT 1 FROM bundle_skill b JOIN sf_skill_name x ON x.skill = b.skill JOIN sf_skill_name n ON n.skill = NEW.skill WHERE b.bundle = NEW.bundle AND b.skill <> NEW.skill AND x.name = n.name)
BEGIN SELECT RAISE(ABORT, '同じ名前のスキルを、1 つの zip に 2 本は入れられない'); END;
CREATE TRIGGER sf_bundle_skill_same_name_update BEFORE UPDATE OF bundle, skill ON bundle_skill
WHEN EXISTS (SELECT 1 FROM bundle_skill b JOIN sf_skill_name x ON x.skill = b.skill JOIN sf_skill_name n ON n.skill = NEW.skill WHERE b.bundle = NEW.bundle AND b.skill NOT IN (NEW.skill, OLD.skill) AND x.name = n.name)
BEGIN SELECT RAISE(ABORT, '同じ名前のスキルを、1 つの zip に 2 本は入れられない'); END;
CREATE TRIGGER component_no_replace_rename BEFORE UPDATE OF name ON component
WHEN NEW.name <> OLD.name AND EXISTS (SELECT 1 FROM component WHERE name = NEW.name)
BEGIN SELECT RAISE(ABORT, '同じ名前の部品がある(置き換えはできない)'); END;
CREATE TRIGGER sf_tool_min_series_repoint BEFORE UPDATE OF tool ON sf_tool_min_series WHEN (SELECT t.min_version FROM tool t WHERE t.name = NEW.tool) IS NULL
BEGIN SELECT RAISE(ABORT, '下限の版を持たないツールへ、系ごとの版は付け替えられない'); END;

-- 外部キーの列の索引。親の行を消すときと、親のキーを変えるときに、SQLite が子の行を探すのに使う。
-- 主キーか、ほかの索引の先頭が同じ列の外部キーは、その索引を使うので、ここにはない。
CREATE INDEX skill_rename_fk_skill ON skill_rename(skill);
CREATE INDEX skill_meta_fk_license ON skill_meta(license);
CREATE INDEX skill_bullet_fk_skill_form ON skill_bullet(skill, form);
CREATE INDEX skill_bullet_fk_form_section ON skill_bullet(form, section);
CREATE INDEX skill_input_fk_skill_form ON skill_input(skill, form);
CREATE INDEX skill_output_fk_skill_form ON skill_output(skill, form);
CREATE INDEX skill_text_fk_skill_form ON skill_text(skill, form);
CREATE INDEX skill_text_fk_form_section ON skill_text(form, section);
CREATE INDEX tool_need_fk_needed ON tool_need(needed);
CREATE INDEX tool_host_fk_tool_class ON tool_host(tool, class);
CREATE INDEX skill_tool_fk_skill_form ON skill_tool(skill, form);
CREATE INDEX skill_tool_fk_tool_class ON skill_tool(tool, class);
CREATE INDEX skill_tool_fk_tool_env_varies ON skill_tool(tool, env_varies);
CREATE INDEX skill_tool_fk_skill_node_needed ON skill_tool(skill, node_needed);
CREATE INDEX skill_tool_fk_skill_npm_needed ON skill_tool(skill, npm_needed);
CREATE INDEX skill_tool_fk_tool_probe_plain ON skill_tool(tool, probe_plain);
CREATE INDEX phase_fk_skill_form ON phase(skill, form);
CREATE INDEX stage_fk_skill_form ON stage(skill, form);
CREATE INDEX checkpoint_fk_skill_form ON checkpoint(skill, form);
CREATE INDEX checkpoint_stage_fk_skill_stage_key ON checkpoint_stage(skill, stage_key);
CREATE INDEX skill_tool_step_fk_skill_step_key ON skill_tool_step(skill, step_key);
CREATE INDEX skill_tool_need_fk_tool_needed ON skill_tool_need(tool, needed);
CREATE INDEX skill_tool_need_fk_skill_needed ON skill_tool_need(skill, needed);
CREATE INDEX step_route_fk_skill_step_key_line_seq_line_kind ON step_route(skill, step_key, line_seq, line_kind);
CREATE INDEX step_question_fk_skill_step_key_line_seq_line_kind ON step_question(skill, step_key, line_seq, line_kind);
CREATE INDEX step_question_fk_skill_step_key_step_kind ON step_question(skill, step_key, step_kind);
CREATE INDEX step_choice_fk_skill_step_key_line_seq_line_kind ON step_choice(skill, step_key, line_seq, line_kind);
CREATE INDEX step_choice_fk_skill_target_step_key ON step_choice(skill, target_step_key);
CREATE INDEX skill_sample_fk_skill_output_name ON skill_sample(skill, output_name);
CREATE INDEX component_fk_owner_skill ON component(owner_skill);
CREATE INDEX skill_file_waiver_fk_kind ON skill_file_waiver(kind);
CREATE INDEX skill_file_tool_fk_component_tool ON skill_file_tool(component, tool);
CREATE INDEX skill_file_tool_fk_skill_tool ON skill_file_tool(skill, tool);
CREATE INDEX ref_fk_skill_owner_step_key ON ref(skill, owner_step_key);
CREATE INDEX ref_fk_skill_target_stage_key ON ref(skill, target_stage_key);
CREATE INDEX skill_need_fk_needed ON skill_need(needed);
CREATE INDEX bundle_skill_fk_skill ON bundle_skill(skill);
CREATE INDEX sf_check_fk_skill_version_content_hash ON sf_check(skill, version, content_hash);
CREATE INDEX sf_check_test_fk_skill_ran_at_kind ON sf_check_test(skill, ran_at, kind);
CREATE INDEX sf_check_problem_fk_skill_ran_at_kind_check_result ON sf_check_problem(skill, ran_at, kind, check_result);
CREATE INDEX step_loop_fk_skill_step_key_kind ON step_loop(skill, step_key, kind);
CREATE INDEX step_loop_fk_skill_first_step ON step_loop(skill, first_step);
CREATE INDEX step_loop_fk_skill_last_step ON step_loop(skill, last_step);
CREATE INDEX step_loop_fk_skill_done_step ON step_loop(skill, done_step);
CREATE INDEX step_retry_fk_skill_step_key_kind ON step_retry(skill, step_key, kind);
CREATE INDEX step_retry_fk_skill_end_step ON step_retry(skill, end_step);
CREATE INDEX step_retry_back_fk_skill_back_step ON step_retry_back(skill, back_step);
CREATE INDEX step_delegate_fk_skill_step_key_kind ON step_delegate(skill, step_key, kind);
CREATE INDEX step_value_fk_skill_step_key ON step_value(skill, step_key);
CREATE INDEX step_value_use_fk_skill_step_key ON step_value_use(skill, step_key);
CREATE INDEX artifact_step_fk_skill_step_key ON artifact_step(skill, step_key);
CREATE INDEX script_use_fk_skill_step_key ON script_use(skill, step_key);
CREATE INDEX reference_use_fk_skill_step_key ON reference_use(skill, step_key);
CREATE INDEX output_write_fk_skill_dest_input ON output_write(skill, dest_input);
CREATE INDEX output_write_fk_skill_step_key ON output_write(skill, step_key);
CREATE INDEX output_write_fk_skill_ask_step_ask_kind ON output_write(skill, ask_step, ask_kind);
CREATE INDEX judge_question_fk_skill_step_key_kind ON judge_question(skill, step_key, kind);
CREATE INDEX step_result_fk_skill_step_key_kind ON step_result(skill, step_key, kind);
CREATE INDEX step_result_fk_skill_artifact ON step_result(skill, artifact);
CREATE INDEX step_result_fk_skill_schema_path ON step_result(skill, schema_path);
CREATE INDEX legacy_skill_fk_skill_version_content_hash ON legacy_skill(skill, version, content_hash);
CREATE INDEX legacy_file_fk_hash ON legacy_file(hash);
CREATE INDEX violation_fix_fk_skill_fixed_version ON violation_fix(skill, fixed_version);
CREATE INDEX behavior_run_fk_skill_case_id_kind ON behavior_run(skill, case_id, kind);
CREATE INDEX behavior_run_fk_skill_version ON behavior_run(skill, version);
CREATE INDEX behavior_diff_fk_known_rule_skill_known_target ON behavior_diff(known_rule, skill, known_target);
CREATE INDEX url_use_fk_url ON url_use(url);
CREATE INDEX skill_role_fk_verb_one_per_target ON skill_role(verb, one_per_target);
CREATE INDEX judge_answer_fk_skill_step_key_next_seq ON judge_answer(skill, step_key, next_seq);
CREATE INDEX kept_file_fk_ext ON kept_file(ext);
CREATE INDEX kept_file_fk_skill_schema_path ON kept_file(skill, schema_path);
CREATE INDEX data_thing_fk_skill_schema_path ON data_thing(skill, schema_path);
CREATE INDEX run_trace_fk_skill_output ON run_trace(skill, output);
CREATE INDEX run_trace_fk_skill_artifact ON run_trace(skill, artifact);
CREATE INDEX skill_pair_fk_fixer ON skill_pair(fixer);
CREATE INDEX skill_pair_fk_list_form ON skill_pair(list_form);
CREATE INDEX skill_pair_fk_screen ON skill_pair(screen);
CREATE INDEX phase_cond_fk_skill_subject ON phase_cond(skill, subject);
CREATE INDEX retry_end_fk_skill_phase_key_seq ON retry_end(skill, phase_key, seq);
CREATE INDEX input_ask_fk_skill_step_key ON input_ask(skill, step_key);
CREATE INDEX stop_cause_fk_skill_step_key_kind ON stop_cause(skill, step_key, kind);
CREATE INDEX zero_case_fk_skill_stop_step ON zero_case(skill, stop_step);
CREATE INDEX scan_run_fk_tool ON scan_run(tool);
CREATE INDEX sf_check_item_fk_item_kind ON sf_check_item(item, kind);
CREATE INDEX ai_read_item_fk_skill_content_hash_view_name ON ai_read_item(skill, content_hash, view_name);
CREATE INDEX ai_read_item_fk_item_view_name ON ai_read_item(item, view_name);
CREATE INDEX ai_finding_fk_made_rule ON ai_finding(made_rule);
CREATE INDEX ai_finding_fk_item_view_name ON ai_finding(item, view_name);
CREATE INDEX ai_finding_fk_skill_found_hash_view_name ON ai_finding(skill, found_hash, view_name);
CREATE INDEX golden_case_fk_skill_path ON golden_case(skill, path);
CREATE INDEX purpose_fk_skill_main_output ON purpose(skill, main_output);
CREATE INDEX purpose_fk_skill_main_input ON purpose(skill, main_input);
CREATE INDEX output_step_fk_skill_step_key ON output_step(skill, step_key);
CREATE INDEX input_use_fk_skill_step_key ON input_use(skill, step_key);
CREATE INDEX not_scene_fk_go_to ON not_scene(go_to);
CREATE INDEX data_thing_fk_skill_output ON data_thing(skill, output);
CREATE INDEX data_thing_fk_skill_artifact ON data_thing(skill, artifact);
CREATE INDEX data_col_fk_skill_ref_thing_ref_col ON data_col(skill, ref_thing, ref_col);
CREATE INDEX col_write_fk_skill_step_key ON col_write(skill, step_key);
CREATE INDEX col_use_fk_skill_thing_col ON col_use(skill, thing, col);
CREATE INDEX col_write_fk_from ON col_write(skill, from_thing, from_col, from_ai);
CREATE INDEX check_trial_fk_skill ON check_trial(skill);
CREATE INDEX check_trial_fk_how ON check_trial(how);
CREATE INDEX sf_pair_exempt_fk_fixer ON sf_pair_exempt(fixer);
CREATE INDEX sf_phase_cond_other_fk_skill_output ON sf_phase_cond_other(skill, output);
CREATE INDEX sf_phase_cond_other_fk_skill_step_key ON sf_phase_cond_other(skill, step_key);
CREATE INDEX sf_phase_cond_other_fk_skill_artifact ON sf_phase_cond_other(skill, artifact);
CREATE INDEX sf_col_text_fk_skill_thing_source_col ON sf_col_text(skill, thing, source_col);
CREATE INDEX work_phase_fk_pair ON work_phase(pair);
CREATE INDEX catalog_skill_fk_dir_grp ON catalog_skill(dir, grp);
CREATE INDEX list_item_fk_kind ON list_item(kind);
CREATE INDEX list_item_fk_source ON list_item(source);
CREATE INDEX list_item_fk_category ON list_item(category);
CREATE INDEX list_item_fk_skill_skill_publish ON list_item(skill, skill_publish);
CREATE INDEX list_item_fk_rule_rule_publish ON list_item(rule, rule_publish);
CREATE INDEX list_item_phase_fk_phase ON list_item_phase(phase);
CREATE INDEX list_item_view_fk_view_name ON list_item_view(view_name);
CREATE INDEX goal_fk_target ON goal(target);
CREATE INDEX goal_fk_stage ON goal(stage);
CREATE INDEX goal_fk_dir ON goal(dir);
CREATE INDEX goal_step_fk_item ON goal_step(item);
CREATE INDEX goal_step_fk_skill_skill_publish ON goal_step(skill, skill_publish);
CREATE INDEX goal_rule_fk_rule_rule_publish ON goal_rule(rule, rule_publish);
CREATE INDEX goal_final_fk_out_owner_out_seq ON goal_final(out_owner, out_seq);
CREATE INDEX goal_after_fk_after_goal ON goal_after(after_goal);
CREATE INDEX goal_scene_item_fk_out_owner_out_seq ON goal_scene_item(out_owner, out_seq);
CREATE INDEX skill_relation_fk_from_skill_out_seq ON skill_relation(from_skill, out_seq);
CREATE INDEX skill_relation_fk_from_skill_publish ON skill_relation(from_skill, publish);
CREATE INDEX skill_relation_fk_to_skill_publish ON skill_relation(to_skill, publish);
CREATE INDEX relation_evidence_fk_skill ON relation_evidence(skill);
CREATE INDEX relation_evidence_fk_skill_step_key ON relation_evidence(skill, step_key);
CREATE INDEX relation_evidence_fk_skill_input_name ON relation_evidence(skill, input_name);
CREATE INDEX relation_evidence_fk_skill_output_name ON relation_evidence(skill, output_name);
CREATE INDEX relation_evidence_fk_skill_path ON relation_evidence(skill, path);
CREATE INDEX list_output_fk_skill ON list_output(skill);
CREATE INDEX list_output_fk_item ON list_output(item);
CREATE INDEX list_output_fk_skill_skill_output_name ON list_output(skill, skill_output_name);
CREATE INDEX list_output_fk_skill_sample_seq ON list_output(skill, sample_seq);
CREATE INDEX output_place_fk_skill ON output_place(skill);
CREATE INDEX output_place_fk_place_item ON output_place(place_item);
CREATE INDEX output_place_name_fk_owner_out_seq ON output_place_name(owner, out_seq);
CREATE INDEX sf_scan_file_fk_skill_content_hash_tool ON sf_scan_file(skill, content_hash, tool);
CREATE INDEX sf_secret_allow_fk_label ON sf_secret_allow(label);
CREATE INDEX vr_stage_fk_vr_skill ON vr_stage(vr, skill);
CREATE INDEX vr_expect_fk_vr_stage ON vr_expect(vr, stage);
CREATE INDEX vr_round_fk_vr_stage ON vr_round(vr, stage);
CREATE INDEX vr_machine_fk_vr_item_no ON vr_machine(vr, item_no);
CREATE INDEX vr_vote_fk_vr_item_no ON vr_vote(vr, item_no);
CREATE INDEX vr_cause_fk_vr_item_no ON vr_cause(vr, item_no);

-- 品質の監査(試し/品質を監査する.mjs)で、外れをどう合否に使うか。ここに行がない決まりの外れは、全部、そのまま不合格にする(新しい決まりは、始めから合否に入る)。
-- how: 候補 = 規約の原文はあるが、機械の数え方では言い切れないので、合否に使わず、件数だけを出す。公開フォルダで見る = 公開するフォルダに、そのファイルがあるかを見る。一覧だけ = 規約の原文が求めないので、件数だけを出す。
CREATE TABLE audit_rule (
  rule TEXT NOT NULL CHECK (length(rule) >= 4 AND rule NOT GLOB '[*?]*'), hit TEXT NOT NULL DEFAULT '*',
  how TEXT NOT NULL CHECK (how IN ('候補', '公開フォルダで見る', '一覧だけ')),
  doc TEXT CHECK (doc IS NULL OR doc IN ('書き方', '雛形')), no TEXT CHECK (no IS NULL OR length(trim(no)) > 0), body TEXT CHECK (body IS NULL OR length(trim(body)) >= 10),
  why TEXT NOT NULL CHECK (length(trim(why)) >= 10),
  PRIMARY KEY (rule, hit), CHECK ((how = '一覧だけ') = (body IS NULL)), CHECK ((doc IS NULL) = (body IS NULL) AND (no IS NULL) = (body IS NULL))
) STRICT, WITHOUT ROWID;
INSERT INTO audit_rule(rule, hit, how, doc, no, body, why) VALUES
  ('47 番*', '*', '候補', '雛形', '7-1', '本文の 1 文は、1 つの動作と、その動作の対象、方法を含む。終わりの条件は、行き先の行が持つ。', '規則の判定の仕方が「AI の推論」'),
  ('48 番*', '*', '候補', '雛形', '7-2', 'は、何についての語かを同じ文に持つ(例: 「ログファイル」「エラーと警告の行のデータ」)。', '規則の判定の仕方が「AI の推論」'),
  ('43 番*', '*', '候補', '雛形', '3-6', '「- 扱えない入力:」の値は、開始時の入力の項目のうち、このスキルが中止する形の一覧とする。', '機械の数え方だけでは、当たらない物が混じる'),
  ('44 番*', '*', '候補', '雛形', '1-1', 'phase を終えたときに、その phase の step が出した値のうち、後の phase が使うものと最終出力が満たしている状態。', '機械の数え方だけでは、当たらない物が混じる'),
  ('step の文に、登録していない山かっこの値がある', '*', '候補', '雛形', '7-3', '同じ step の前の行の動作の結果', '機械の数え方だけでは、当たらない物が混じる'),
  ('出どころのない山かっこの値', '*', '候補', '雛形', '7-3', '同じ step の前の行の動作の結果', '機械の数え方だけでは、当たらない物が混じる'),
  ('引用を元の文と比べる確かめがない欄', '*', '候補', '書き方', '14-4', 'ファイル、行、引用を持つ欄は、その引用が、そのファイルのその行にある。', '機械の数え方だけでは、当たらない物が混じる'),
  ('指す先と比べる確かめがない欄', '*', '候補', '書き方', '14-4', '別のファイルの番号を指す欄は、その番号が指す先のファイルにある', '機械の数え方だけでは、当たらない物が混じる'),
  ('3 つの答えがそろわない問い', '*', '候補', '書き方', '4-3', '判断の問いは、「はい」「いいえ」「決まらない」のどれかで答える問いとする。3 つ以上の選択肢から選ぶ判断は、その問いを決まった順に並べた木とし、リファレンスかスクリプトが持つ。', '機械の数え方だけでは、当たらない物が混じる'),
  ('step の文が指すスクリプトに、使う step の行がない', '*', '候補', '雛形', '2-3', '1 本のスクリプトは、[固定] の step を 1 つだけ受け持ち', '機械の数え方だけでは、当たらない物が混じる'),
  ('スクリプトを使う step に、「ほか」の行き先がない', '*', '候補', '書き方', '6-8', 'スキルは、コマンドの終了コードが 0 でない、読むはずのファイルがない、入力の形が想定する形と違う、のどれかが起き、`SKILL.md` とリファレンスに対処がないときに中止する。', '機械の数え方だけでは、当たらない物が混じる'),
  ('結果の確かめの step の「ほか」が、中止でない', '*', '候補', '書き方', '6-8', 'スクリプトが 0 でない終了コードで終わったときは、', '機械の数え方だけでは、当たらない物が混じる'),
  ('スクリプトが宣言していない終了コード', '*', '候補', '書き方', '9-2', '頭の 5 行の値は、スクリプトの目的、受け取る引数、読むファイル、書くファイル、終了コードごとの意味を言う。', '機械の数え方だけでは、当たらない物が混じる'),
  ('書かないと決めた語(取得のコマンド)', '*', '候補', '書き方', '10-3', '外部のネットワークからファイルかパッケージを取得するコマンドは、OS や言語のパッケージマネージャ(Homebrew、snap、apt、winget、npm、pip)か、公式の配布元のリポジトリへの `git clone` だけとする。', '機械の数え方だけでは、当たらない物が混じる'),
  ('元の文を持つ物に、パスと行の欄がない', '*', '候補', '書き方', '14-5', '元の文書の文を使う項目は、文そのものと、ファイルのパスと、行を持つ。', '一時フォルダに置いて終わりに消す JSON は、規則 14-3 の対象に当たらない'),
  ('必ず要るファイルがない', 'guide.html*', '公開フォルダで見る', '書き方', '7-2', 'スキルのフォルダの guide.html は、同じスクリプトで作り直', 'guide.html は、公開のときに別のスキルが作り、DB の部品に持たない'),
  ('物と欄の登録が、合わない', '形のファイルが決まらない物*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('物と欄の登録が、合わない', '書く step のない欄*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('物と欄の登録が、合わない', '後の step が使う欄は*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('物と欄の登録が、合わない', '欄が全部同じ物が*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('物と欄の登録が、合わない', '新のスキルの、ファイルの最終出力に*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('物と欄の登録が、合わない', '欄のない物*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('物と欄の登録が、合わない', 'step の種別が、AI が書く欄と合わない*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('物と欄の登録が、合わない', '主な出力につながらない step*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('見るものと状態の行がない合格の条件', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('似た文を、共通の物を使わずに持つ', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('読んで通した行が、もう当たらない', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('同じ名前の step を、共通の step を使わずに持つ', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('同じ操作を、決まった文でない言い方で書いている*', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('目的が、入力、出力、手順、役割のどれかと合わない', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('聞く理由の行がない入力', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('終わる条件の行がないやり直し', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('文章の欄の行がない', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('同じ処理の step が、共通の step を通らない*', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('理由の番号と、理由の種類が食い違う', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('同じパスのファイルが、スキルの中と、共通のフォルダの両方にある', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('動作の行がない step', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('同じ長い文が、2 か所以上にある', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('AI の step に、問いの行か結果の形の行がない', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('同じ働きの step があるのに、使わない理由がない', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('件数を出す step に、0 件の行がない', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('件数かどうかの行がない値', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('理由の種類の行がない中止の行き先', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('組の行のない、突き合わせと修正', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('役割の行がないスキル', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('指す中止のない、理由の種類の行', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした'),
  ('どのスキルも使わない共通のファイル', '*', '一覧だけ', NULL, NULL, NULL, 'DB の登録の行の有無を言う決まりで、2 つの別々の判定が、規約の原文は求めていないとした');
-- 表の形の版。表の形を変えるたびに 1 つ上げる。直すコマンドは、置き場の DB の版がこの値と違うときに、何も変えずに止まる。
INSERT INTO sf_meta(key, value) VALUES('表の形の版', '92');


-- ======================================================================
-- P. 版 71: 検証の事実の表。行は op「検証の事実を集める」だけが作る
-- ======================================================================
-- 検証の会話の記録の出来事(呼び出し、読み書き、結果の表示)。
CREATE TABLE vr_fact_event (vr TEXT NOT NULL REFERENCES vr(id) ON DELETE CASCADE, line INTEGER NOT NULL CHECK (line > 0), actor TEXT NOT NULL, tool TEXT NOT NULL CHECK (tool IN ('Agent', 'Skill', 'Read', '一部の読み', 'Write', 'Create', 'AskUserQuestion', '結果の表示')), target TEXT NOT NULL,
  PRIMARY KEY (vr, line, tool, target)) STRICT, WITHOUT ROWID;
-- コマンドの実行。line は、そのコマンドを呼んだ記録の行番号。key は skill の名前などの対象
CREATE TABLE vr_fact_cmd (vr TEXT NOT NULL REFERENCES vr(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK (kind IN ('同名の有無', '作業フォルダ', '題材の値', '題材を戻す', '出力を写す', 'step の数', '前の回の出力に当て直す', '小さい範囲で流す', '差分', '報告の外部参照', '報告の中身')),
  round INTEGER NOT NULL DEFAULT 0 CHECK (round >= 0), key TEXT NOT NULL DEFAULT '', line INTEGER NOT NULL CHECK (line > 0), exit_code INTEGER NOT NULL, output TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (vr, kind, round, key)) STRICT, WITHOUT ROWID;
-- 記録のフォルダにあるファイル(コマンドで集めたパスとハッシュ)。原文 37
CREATE TABLE vr_fact_file (vr TEXT NOT NULL REFERENCES vr(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK (kind IN ('検証計画', '会話の写し', '出力の写し', '採点の記録', '検証の報告')), round INTEGER NOT NULL DEFAULT 0 CHECK (round >= 0),
  path TEXT NOT NULL CHECK (path GLOB '/?*' AND instr(path, '..') = 0), hash TEXT NOT NULL CHECK (length(hash) = 64),
  CHECK (kind <> '検証の報告' OR path GLOB '*.html'), PRIMARY KEY (vr, kind, round)) STRICT, WITHOUT ROWID;
-- 雛形と検証計画.md の「## 」の見出し(コマンドで集める)。原文 53
CREATE TABLE vr_fact_heading (vr TEXT NOT NULL REFERENCES vr(id) ON DELETE CASCADE, source TEXT NOT NULL CHECK (source IN ('雛形', '計画')), heading TEXT NOT NULL, PRIMARY KEY (vr, source, heading)) STRICT, WITHOUT ROWID;
-- 採点の根拠が指すファイル。judge は、機械の条件では ''。原文 133
CREATE TABLE vr_fact_evidence (vr TEXT NOT NULL REFERENCES vr(id) ON DELETE CASCADE, round INTEGER NOT NULL, item_no INTEGER NOT NULL, judge TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL CHECK (kind IN ('会話の写し', '出力の写し', '指す先がない', '引用がない')), path TEXT NOT NULL,
  PRIMARY KEY (vr, round, item_no, judge)) STRICT, WITHOUT ROWID;
-- 検証計画.md の章 10 の「- <名前>: <数>」の行(コマンドで集める)。原文 203
CREATE TABLE vr_fact_limit (vr TEXT NOT NULL REFERENCES vr(id) ON DELETE CASCADE, name TEXT NOT NULL CHECK (name IN ('段階ごとの流す回数の上限', '直して流し直す回数の上限')), n INTEGER NOT NULL CHECK (n > 0), PRIMARY KEY (vr, name)) STRICT, WITHOUT ROWID;
-- AI が出した、元のスキルを直すプロンプトの行(検証 4-3)。
CREATE TABLE vr_fact_prompt (vr TEXT NOT NULL, skill TEXT NOT NULL, line INTEGER NOT NULL CHECK (line > 0), PRIMARY KEY (vr, skill, line), FOREIGN KEY (vr, skill) REFERENCES vr_skill(vr, skill) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 読めなかった形。scope は、止める側から外す条件の範囲(記録、根拠、step)
CREATE TABLE vr_fact_unread (vr TEXT NOT NULL REFERENCES vr(id) ON DELETE CASCADE, scope TEXT NOT NULL CHECK (scope IN ('記録', '根拠', 'step')), why TEXT NOT NULL, PRIMARY KEY (vr, scope, why)) STRICT, WITHOUT ROWID;
-- 題材のファイルの値(コマンドの出力と、控えの一覧)。round 0 は初めの状態。今ある vr_material には書かない(違うと採点が止まるため)
CREATE TABLE vr_fact_material (vr TEXT NOT NULL REFERENCES vr(id) ON DELETE CASCADE, round INTEGER NOT NULL CHECK (round >= 0), path TEXT NOT NULL, hash TEXT NOT NULL CHECK (length(hash) = 64), PRIMARY KEY (vr, round, path)) STRICT, WITHOUT ROWID;
CREATE TRIGGER vr_fact_file_in_folder BEFORE INSERT ON vr_fact_file WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM vr WHERE id = NEW.vr AND substr(NEW.path, 1, length(folder) + 1) = folder || '/')
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 検証の記録は、検証用のフォルダに置く'); END;
CREATE TRIGGER vr_fact_file_in_folder_u BEFORE UPDATE ON vr_fact_file WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NOT EXISTS (SELECT 1 FROM vr WHERE id = NEW.vr AND substr(NEW.path, 1, length(folder) + 1) = folder || '/')
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 検証の記録は、検証用のフォルダに置く'); END;
-- 回ごとの、流す役を起動した行と、次の回の起動の行。
CREATE VIEW vr_fact_run AS
SELECT r.vr, r.round, r.runner, r.verifier, r.stage, g.skill, g.kind, s.copy_path, a.line,
  coalesce((SELECT min(b.line) FROM vr_round q JOIN vr_fact_event b ON b.vr = q.vr AND b.tool = 'Agent' AND b.target = q.runner WHERE q.vr = r.vr AND b.line > a.line), 9223372036854775807) AS next_line
FROM vr_round r JOIN vr_stage g ON g.vr = r.vr AND g.stage = r.stage JOIN vr_skill s ON s.vr = g.vr AND s.skill = g.skill
LEFT JOIN vr_fact_event a ON a.vr = r.vr AND a.tool = 'Agent' AND a.target = r.runner;
-- 検証の事実の条件に合わない所の全部。stop が 1 は止める条件、0 はビューに出すだけ。
CREATE VIEW vr_fact_all AS
SELECT vr, '1-1 コピーを流す' AS why, 1 AS stop, '' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT l.vr FROM (SELECT * FROM vr_fact_run WHERE line IS NOT NULL) l WHERE EXISTS (SELECT 1 FROM vr_fact_event e JOIN vr_skill s ON s.vr = e.vr WHERE e.vr = l.vr AND e.actor = l.runner AND e.tool = 'Skill' AND e.target = s.origin_path)) SELECT vr FROM q)
UNION ALL SELECT vr, '1-1 同名の確かめ' AS why, 0 AS stop, '今のスキルの動きでは記録が残らない' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT s.vr FROM vr_skill s WHERE NOT EXISTS (SELECT 1 FROM vr_fact_cmd c WHERE c.vr = s.vr AND c.kind = '同名の有無' AND c.key = s.skill AND c.line < coalesce((SELECT min(l.line) FROM vr_fact_run l WHERE l.vr = s.vr), c.line + 1))) SELECT vr FROM q)
UNION ALL SELECT vr, '1-1 同名は聞く' AS why, 0 AS stop, '今のスキルの動きでは記録が残らない' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT c.vr FROM vr_fact_cmd c WHERE c.kind = '同名の有無' AND c.exit_code = 0 AND NOT EXISTS (SELECT 1 FROM vr_fact_event q WHERE q.vr = c.vr AND q.tool = 'AskUserQuestion' AND instr(q.target, c.key) > 0 AND q.line > c.line AND q.line < coalesce((SELECT min(l.line) FROM vr_fact_run l WHERE l.vr = c.vr), q.line + 1))) SELECT vr FROM q)
UNION ALL SELECT vr, '1-2 記録のファイル' AS why, 1 AS stop, '' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT v.id FROM vr v WHERE NOT EXISTS (SELECT 1 FROM vr_fact_file f WHERE f.vr = v.id AND f.kind = '検証計画') OR NOT EXISTS (SELECT 1 FROM vr_fact_file f WHERE f.vr = v.id AND f.kind = '採点の記録') OR NOT EXISTS (SELECT 1 FROM vr_fact_file f WHERE f.vr = v.id AND f.kind = '検証の報告')
   OR EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = v.id AND (NOT EXISTS (SELECT 1 FROM vr_fact_file f WHERE f.vr = r.vr AND f.round = r.round AND f.kind = '会話の写し') OR NOT EXISTS (SELECT 1 FROM vr_fact_file f WHERE f.vr = r.vr AND f.round = r.round AND f.kind = '出力の写し')))) SELECT vr FROM q)
UNION ALL SELECT vr, '1-4 流す前に計画を書く' AS why, 1 AS stop, '' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT DISTINCT f.vr FROM vr_fact_file f JOIN vr_fact_event c ON c.vr = f.vr AND c.tool = 'Create' AND c.target = f.path WHERE f.kind = '検証計画' AND c.line > (SELECT min(l.line) FROM vr_fact_run l WHERE l.vr = f.vr) AND NOT EXISTS (SELECT 1 FROM vr_fact_event x WHERE x.vr = f.vr AND x.tool IN ('Write', 'Create') AND x.target = f.path AND x.line < (SELECT min(l.line) FROM vr_fact_run l WHERE l.vr = f.vr))) SELECT vr FROM q)
UNION ALL SELECT vr, '1-4 雛形を全文読む' AS why, 1 AS stop, '' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT DISTINCT c.vr FROM vr_fact_file f JOIN vr_fact_event c ON c.vr = f.vr AND c.tool = 'Create' AND c.target = f.path WHERE f.kind = '検証計画' AND NOT EXISTS (SELECT 1 FROM vr_fact_event r WHERE r.vr = c.vr AND r.target GLOB '*/verification-plan-template.md' AND r.line < c.line AND r.line / 1000000000000 = c.line / 1000000000000 AND r.tool IN ('Read', '一部の読み'))) SELECT vr FROM q)
UNION ALL SELECT vr, '1-4 雛形を分けて読んだ' AS why, 0 AS stop, '範囲を分けて読んだ場合を、全文と見分けられない' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT DISTINCT c.vr FROM vr_fact_file f JOIN vr_fact_event c ON c.vr = f.vr AND c.tool = 'Create' AND c.target = f.path WHERE f.kind = '検証計画' AND EXISTS (SELECT 1 FROM vr_fact_event r WHERE r.vr = c.vr AND r.target GLOB '*/verification-plan-template.md' AND r.line < c.line AND r.line / 1000000000000 = c.line / 1000000000000 AND r.tool = '一部の読み') AND NOT EXISTS (SELECT 1 FROM vr_fact_event r WHERE r.vr = c.vr AND r.target GLOB '*/verification-plan-template.md' AND r.line < c.line AND r.line / 1000000000000 = c.line / 1000000000000 AND r.tool = 'Read')) SELECT vr FROM q)
UNION ALL SELECT vr, '1-4 計画を書いた記録がない' AS why, 0 AS stop, '会話の記録が渡されていないか、書き方が読めない' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT v.id AS vr FROM vr v WHERE NOT EXISTS (SELECT 1 FROM vr_fact_file f JOIN vr_fact_event w ON w.vr = f.vr AND w.tool = 'Create' AND w.target = f.path WHERE f.vr = v.id AND f.kind = '検証計画')) SELECT vr FROM q)
UNION ALL SELECT vr, '1-4 雛形の章' AS why, 1 AS stop, '' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT h.vr FROM vr_fact_heading h WHERE h.source = '雛形' AND EXISTS (SELECT 1 FROM vr_fact_heading q WHERE q.vr = h.vr AND q.source = '計画') AND NOT EXISTS (SELECT 1 FROM vr_fact_heading p WHERE p.vr = h.vr AND p.source = '計画' AND p.heading = h.heading)) SELECT vr FROM q)
UNION ALL SELECT vr, '1-5 Skill の呼び出し' AS why, 1 AS stop, '' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT l.vr FROM (SELECT * FROM vr_fact_run WHERE line IS NOT NULL) l WHERE NOT EXISTS (SELECT 1 FROM vr_fact_event e WHERE e.vr = l.vr AND e.actor = l.runner AND e.tool = 'Skill' AND e.target = l.copy_path)) SELECT vr FROM q)
UNION ALL SELECT vr, '1-6 つなぎ目' AS why, 0 AS stop, 'スクリプトの中の読み書きが記録に出ない' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT l.vr FROM (SELECT * FROM vr_fact_run WHERE line IS NOT NULL) l WHERE l.kind = '通し' AND NOT EXISTS (SELECT 1 FROM vr_fact_event w JOIN vr_fact_event rd ON rd.vr = w.vr AND rd.actor = w.actor AND rd.tool = 'Read' AND rd.target = w.target AND rd.line > w.line
    WHERE w.vr = l.vr AND w.actor = l.runner AND w.tool = 'Write' AND EXISTS (SELECT 1 FROM vr_fact_event k WHERE k.vr = w.vr AND k.actor = w.actor AND k.tool = 'Skill' AND k.line > w.line AND k.line < rd.line))) SELECT vr FROM q)
UNION ALL SELECT vr, '2-3 質問しない' AS why, 1 AS stop, '' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT e.vr FROM vr_fact_event e WHERE e.tool = 'AskUserQuestion' AND e.line > (SELECT min(l.line) FROM (SELECT * FROM vr_fact_run WHERE line IS NOT NULL) l WHERE l.vr = e.vr)) SELECT vr FROM q)
UNION ALL SELECT vr, '2-3 作業フォルダ' AS why, 1 AS stop, '' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT c.vr FROM vr_fact_cmd c JOIN vr v ON v.id = c.vr WHERE c.kind = '作業フォルダ' AND c.output <> v.project AND substr(c.output, 1, length(v.project) + 1) <> v.project || '/') SELECT vr FROM q)
UNION ALL SELECT vr, '2-4 題材の値' AS why, 0 AS stop, '今のスキルの動きでは記録が残らない' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT l.vr FROM (SELECT * FROM vr_fact_run WHERE line IS NOT NULL) l WHERE NOT EXISTS (SELECT 1 FROM vr_fact_material a WHERE a.vr = l.vr AND a.round = 0) OR NOT EXISTS (SELECT 1 FROM vr_fact_material b WHERE b.vr = l.vr AND b.round = l.round) OR EXISTS (SELECT 1 FROM vr_fact_material a WHERE a.vr = l.vr AND a.round = 0 AND NOT EXISTS (SELECT 1 FROM vr_fact_material b WHERE b.vr = l.vr AND b.round = l.round AND b.path = a.path AND b.hash = a.hash)) OR EXISTS (SELECT 1 FROM vr_fact_material b WHERE b.vr = l.vr AND b.round = l.round AND NOT EXISTS (SELECT 1 FROM vr_fact_material a WHERE a.vr = l.vr AND a.round = 0 AND a.path = b.path)) OR NOT EXISTS (SELECT 1 FROM vr_fact_cmd c WHERE c.vr = l.vr AND c.kind = '題材の値' AND c.round = l.round AND c.exit_code = 0 AND c.line < l.line)) SELECT vr FROM q)
UNION ALL SELECT vr, '2-4 出力を写す' AS why, 1 AS stop, '' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT c.vr FROM vr_fact_cmd c JOIN vr_fact_cmd p ON p.vr = c.vr AND p.kind = '題材を戻す' AND p.round > c.round AND p.line < c.line WHERE c.kind = '出力を写す') SELECT vr FROM q)
UNION ALL SELECT vr, '2-4 写しのコマンドがない' AS why, 0 AS stop, '写すコマンドの形で読んでいる' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT l.vr FROM (SELECT * FROM vr_fact_run WHERE line IS NOT NULL) l WHERE NOT EXISTS (SELECT 1 FROM vr_fact_cmd c WHERE c.vr = l.vr AND c.kind = '出力を写す' AND c.round = l.round)) SELECT vr FROM q)
UNION ALL SELECT vr, '2-6 step の登録' AS why, 1 AS stop, '' AS reason, 'step' AS scope FROM (WITH q(vr) AS (SELECT s.vr FROM vr_skill s JOIN vr_fact_cmd c ON c.vr = s.vr AND c.kind = 'step の数' AND c.key = s.skill WHERE CAST(c.output AS INTEGER) > (SELECT count(*) FROM vr_step t WHERE t.vr = s.vr AND t.skill = s.skill)) SELECT vr FROM q)
UNION ALL SELECT vr, '2-6 step を数えられない' AS why, 0 AS stop, 'SKILL.md の見出しの形で step を数えている' AS reason, 'step' AS scope FROM (WITH q(vr) AS (SELECT vr FROM vr_fact_cmd WHERE kind = 'step の数' AND CAST(output AS INTEGER) = 0) SELECT vr FROM q)
UNION ALL SELECT vr, '2-7 根拠のファイル' AS why, 1 AS stop, '' AS reason, '根拠' AS scope FROM (WITH q(vr) AS (SELECT x.vr FROM (SELECT vr, round, item_no, judge FROM vr_vote UNION ALL SELECT vr, round, item_no, '' FROM vr_machine) x WHERE EXISTS (SELECT 1 FROM vr_fact_evidence e WHERE e.vr = x.vr AND e.round = x.round AND e.item_no = x.item_no AND e.judge = x.judge AND e.kind IN ('指す先がない', '引用がない') AND (x.judge <> '' OR EXISTS (SELECT 1 FROM vr_expect p WHERE p.vr = x.vr AND p.item_no = x.item_no AND p.is_skill_call = 1)))) SELECT vr FROM q)
UNION ALL SELECT vr, '2-7 ほかの機械の条件の根拠' AS why, 0 AS stop, '根拠の文の形で読んでいる' AS reason, '根拠' AS scope FROM (WITH q(vr) AS (SELECT x.vr FROM (SELECT vr, round, item_no, '' AS judge FROM vr_machine) x JOIN vr_expect p ON p.vr = x.vr AND p.item_no = x.item_no WHERE p.is_skill_call = 0 AND NOT EXISTS (SELECT 1 FROM vr_fact_evidence e WHERE e.vr = x.vr AND e.round = x.round AND e.item_no = x.item_no AND e.judge = x.judge AND e.kind IN ('会話の写し', '出力の写し'))) SELECT vr FROM q)
UNION ALL SELECT vr, '2-7 根拠を読めない' AS why, 0 AS stop, '判定者の返り値か採点の記録が渡されていないか、判定者の名前が agentId と違う' AS reason, '根拠' AS scope FROM (WITH q(vr) AS (SELECT x.vr FROM (SELECT vr, round, item_no, judge FROM vr_vote UNION ALL SELECT vr, round, item_no, '' FROM vr_machine) x WHERE (x.judge <> '' OR EXISTS (SELECT 1 FROM vr_expect p WHERE p.vr = x.vr AND p.item_no = x.item_no AND p.is_skill_call = 1)) AND NOT EXISTS (SELECT 1 FROM vr_fact_evidence e WHERE e.vr = x.vr AND e.round = x.round AND e.item_no = x.item_no AND e.judge = x.judge)) SELECT vr FROM q)
UNION ALL SELECT vr, '3-5 確かめの実行' AS why, 0 AS stop, '今のスキルの動きでは記録が残らない' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT f.vr FROM vr_fix f JOIN vr_fix_check k ON k.vr = f.vr AND k.round = f.round AND k.cause = f.cause WHERE f.cause = 'skill' AND k.kind <> '規約との照合'
  AND NOT EXISTS (SELECT 1 FROM vr_fact_cmd c WHERE c.vr = k.vr AND c.kind = k.kind AND c.round = k.round AND c.exit_code = 0)) SELECT vr FROM q)
UNION ALL SELECT vr, '3-5 小さい範囲が先' AS why, 0 AS stop, '今のスキルの動きでは記録が残らない' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT f.vr FROM vr_fix f JOIN vr_fact_cmd c ON c.vr = f.vr AND c.kind = '小さい範囲で流す' AND c.round = f.round WHERE f.cause = 'skill' AND EXISTS (SELECT 1 FROM vr_fact_run l WHERE l.vr = f.vr AND l.round > f.round AND l.line < c.line)) SELECT vr FROM q)
UNION ALL SELECT vr, '4-1 結果を先に出す' AS why, 0 AS stop, '回の結果の文の形で読んでいる' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT l.vr FROM (SELECT * FROM vr_fact_run WHERE line IS NOT NULL) l WHERE NOT EXISTS (SELECT 1 FROM vr_fact_event e WHERE e.vr = l.vr AND e.tool = '結果の表示' AND e.target = '回 ' || l.round AND e.line > l.line AND e.line < l.next_line)) SELECT vr FROM q)
UNION ALL SELECT vr, '4-2 上限の登録' AS why, 0 AS stop, '計画の行の形で読んでいる' AS reason, 'ファイル' AS scope FROM (WITH q(vr) AS (SELECT v.id FROM vr v WHERE (SELECT count(*) FROM vr_fact_limit l WHERE l.vr = v.id) < 2) SELECT vr FROM q)
UNION ALL SELECT vr, '4-2 上限を超えた' AS why, 1 AS stop, '' AS reason, 'ファイル' AS scope FROM (WITH q(vr) AS (SELECT l.vr FROM vr_fact_limit l WHERE l.name = '段階ごとの流す回数の上限' AND EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = l.vr GROUP BY r.stage HAVING count(*) > l.n)) SELECT vr FROM q)
UNION ALL SELECT vr, '4-3 プロンプトは 1 回' AS why, 0 AS stop, '出した文の形で読んでいる' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT vr FROM vr_fact_prompt GROUP BY vr, skill HAVING count(*) > 1) SELECT vr FROM q)
UNION ALL SELECT vr, '4-3 差分' AS why, 0 AS stop, '今のスキルの動きでは記録が残らない' AS reason, '記録' AS scope FROM (WITH q(vr) AS (SELECT p.vr FROM vr_fact_prompt p WHERE NOT EXISTS (SELECT 1 FROM vr_fact_cmd c WHERE c.vr = p.vr AND c.kind = '差分' AND c.key = p.skill AND c.exit_code = 1 AND c.output <> '')) SELECT vr FROM q)
UNION ALL SELECT vr, '4-4 HTML 1 本' AS why, 1 AS stop, '' AS reason, 'ファイル' AS scope FROM (WITH q(vr) AS (SELECT vr FROM vr_fact_cmd WHERE kind = '報告の外部参照' AND output <> '0') SELECT vr FROM q)
UNION ALL SELECT vr, '4-4 報告の中身' AS why, 0 AS stop, '報告の見出しの語で読んでいる' AS reason, 'ファイル' AS scope FROM (WITH q(vr) AS (SELECT v.id FROM vr v WHERE (SELECT count(*) FROM vr_fact_cmd c WHERE c.vr = v.id AND c.kind = '報告の中身' AND c.exit_code = 0 AND c.key IN ('結論', '段階ごとの合否と根拠', '原因と直した箇所', '流した回数')) < 4) SELECT vr FROM q);
-- 事実を集めた検証。集めていない検証は、止めない
CREATE VIEW vr_fact_read AS SELECT vr FROM vr_fact_event UNION SELECT vr FROM vr_fact_cmd UNION SELECT vr FROM vr_fact_file;
-- 「完了」を断る、検証の違反。読めない所がある範囲の条件は出さない。
CREATE VIEW vr_fact_bad AS SELECT DISTINCT a.vr, a.why FROM vr_fact_all a WHERE a.stop = 1 AND a.vr IN (SELECT r.vr FROM vr_fact_read r)
  AND (a.scope = 'ファイル' OR EXISTS (SELECT 1 FROM vr_fact_event e WHERE e.vr = a.vr)) AND NOT EXISTS (SELECT 1 FROM vr_fact_unread u WHERE u.vr = a.vr AND (u.scope = a.scope OR (u.scope = '記録' AND a.scope = '根拠')));
-- 止めずに出す行。理由を持つ
CREATE VIEW vr_fact_note AS
SELECT v.id AS vr, '事実なし' AS why, '会話の記録が渡されていないか、集めていない' AS reason FROM vr v WHERE NOT EXISTS (SELECT 1 FROM vr_fact_event e WHERE e.vr = v.id)
UNION SELECT vr, '形が読めない', why FROM vr_fact_unread
UNION SELECT vr, why, reason FROM vr_fact_all WHERE stop = 0 AND vr IN (SELECT r.vr FROM vr_fact_read r)
UNION SELECT a.vr, a.why, '形が読めないので、止めない' FROM vr_fact_all a WHERE a.stop = 1 AND EXISTS (SELECT 1 FROM vr_fact_unread u WHERE u.vr = a.vr AND (u.scope = a.scope OR (u.scope = '記録' AND a.scope = '根拠')));
-- 検証ごとの状態(事実なし、違反、読めない、違反なし)。
CREATE VIEW vr_fact_state AS SELECT v.id AS vr, CASE WHEN NOT EXISTS (SELECT 1 FROM vr_fact_event e WHERE e.vr = v.id) THEN '事実なし' WHEN EXISTS (SELECT 1 FROM vr_fact_bad b WHERE b.vr = v.id) THEN '違反' WHEN EXISTS (SELECT 1 FROM vr_fact_unread u WHERE u.vr = v.id) THEN '読めない' ELSE '違反なし' END AS state FROM vr v;
-- 終わりの行は、版 70 の vr_end を使う。流すときには、何も足さない。違反の事実があるときだけ「完了」を断る
CREATE TRIGGER vr_end_facts BEFORE INSERT ON vr_end WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND NEW.result = '完了' AND EXISTS (SELECT 1 FROM vr_fact_bad b WHERE b.vr = NEW.vr)
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 会話の記録とファイルの事実に違反がある検証は、完了にしない(理由はビュー vr_fact_bad)'); END;

-- ======================================================================
-- Q. 版 71: 作る流れの事実の表。行は op「作る流れの事実を集める」だけが作る
-- ======================================================================
-- 作る流れの会話の記録の出来事。
CREATE TABLE mf_fact_event (
  work TEXT NOT NULL REFERENCES mf_work(started_at) ON DELETE CASCADE, session TEXT NOT NULL CHECK (length(session) > 0),
  line INTEGER NOT NULL CHECK (line > 0), n INTEGER NOT NULL CHECK (n >= 0), at TEXT NOT NULL CHECK (length(at) > 0),
  kind TEXT NOT NULL CHECK (kind IN ('User', 'Text', 'Tool', 'Answer', 'Compact')),
  name TEXT NOT NULL, path TEXT NOT NULL, text TEXT NOT NULL,
  PRIMARY KEY (work, session, line, n)
) STRICT, WITHOUT ROWID;
-- 分割設計書の章 3 の行(コマンドで読む)
CREATE TABLE mf_fact_design (work TEXT NOT NULL REFERENCES mf_work(started_at) ON DELETE CASCADE, ord INTEGER NOT NULL CHECK (ord > 0), skill TEXT NOT NULL CHECK (length(skill) > 0),
  PRIMARY KEY (work, ord), UNIQUE (work, skill)) STRICT, WITHOUT ROWID;
-- 環境の事実。factory は skill-factory のパス、repo は正本のリポジトリのパス、catalog は設定ファイルにキー catalog があるか
CREATE TABLE mf_fact_env (work TEXT NOT NULL PRIMARY KEY REFERENCES mf_work(started_at) ON DELETE CASCADE, factory TEXT NOT NULL CHECK (factory GLOB '/*'), repo TEXT NOT NULL CHECK (repo = '' OR repo GLOB '/*'), catalog INTEGER NOT NULL CHECK (catalog IN (0, 1))) STRICT, WITHOUT ROWID;
-- 正本のリポジトリの git status の行数(集めるたびに 1 行足す)
CREATE TABLE mf_fact_git (work TEXT NOT NULL REFERENCES mf_work(started_at) ON DELETE CASCADE, at TEXT NOT NULL, dirty INTEGER NOT NULL CHECK (dirty >= 0), PRIMARY KEY (work, at)) STRICT, WITHOUT ROWID;
-- スキルのフォルダと正本のフォルダのファイル(コマンドで集める)。今ある mf_file には書かない(手で書いた行を消さないため)
CREATE TABLE mf_fact_file (work TEXT NOT NULL REFERENCES mf_work(started_at) ON DELETE CASCADE, skill TEXT NOT NULL, place TEXT NOT NULL CHECK (place IN ('作業', '正本')), path TEXT NOT NULL CHECK (length(path) > 0 AND path NOT GLOB '/*'), hash TEXT NOT NULL CHECK (length(hash) = 64), PRIMARY KEY (work, skill, place, path)) STRICT, WITHOUT ROWID;
-- 正本へ移していないファイル(集めた事実から。作る流れ 1-5)。
CREATE VIEW mf_fact_not_moved AS
SELECT a.work, a.skill, a.path FROM mf_fact_file a
WHERE a.place = '作業' AND a.path NOT GLOB 'tests/*' AND a.path NOT IN ('構成の案.md', '依頼の一覧.md')
  AND NOT EXISTS (SELECT 1 FROM mf_fact_file b WHERE b.work = a.work AND b.skill = a.skill AND b.place = '正本' AND b.path = a.path AND b.hash = a.hash);
-- 完了の行。skill が '' は作業の全部の完了、それ以外はそのスキルの完了。下の mf_bad に行がある間は入らない
CREATE TABLE mf_done (work TEXT NOT NULL, skill TEXT NOT NULL, PRIMARY KEY (work, skill), FOREIGN KEY (work, skill) REFERENCES mf_skill(work, skill) ON DELETE CASCADE) STRICT, WITHOUT ROWID;

-- ---- 事実の表を読むためのビュー ----
-- k は、会話をまたいで順を比べる値
CREATE VIEW mf_ev AS SELECT work, session, line, n, kind, name, path, text, printf('%s|%s|%08d|%04d', at, session, line, n) AS k FROM mf_fact_event;
-- 依頼の文の形と、最初に使う段階のスキル(規則 1-3 の表、72-83 行)。どの形にも当たらない文は NULL
CREATE VIEW mf_form AS SELECT work, session, k, CASE
  WHEN text LIKE '%スキルを作って%' THEN 'defining-skill-requirements'
  WHEN text LIKE '%判定の記録%.md%' THEN 'fixing-skill'
  WHEN text LIKE '%テスト計画書.md%テストを流して%' THEN 'testing-skill-with-template'
  WHEN text LIKE '%テスト計画書.md%' THEN 'designing-skill-test-scenarios'
  WHEN text LIKE '%テストを作って%' THEN 'checking-skill-with-template'
  WHEN text LIKE '%を直して%' THEN 'fixing-skill'
  WHEN text LIKE '%を突き合わせて%' THEN 'checking-skill-with-template'
  WHEN text LIKE '%構成の案.md%' THEN 'drafting-skill-with-template'
  WHEN text LIKE '%分割設計書.md%' THEN 'designing-skill-phases'
  WHEN text LIKE '%要件定義書.md%' THEN 'designing-skill-structure'
  END AS skill
FROM mf_ev WHERE kind = 'User';
-- 会話の記録の、スキルの呼び出し
CREATE VIEW mf_call AS SELECT work, session, k, path AS skill, text AS args FROM mf_ev WHERE kind = 'Tool' AND name = 'Skill';
-- 8 段階の流れのスキルの呼び出し
CREATE VIEW mf_stage_call AS SELECT * FROM mf_call WHERE skill IN ('defining-skill-requirements', 'designing-skill-structure', 'designing-skill-phases', 'drafting-skill-with-template', 'checking-skill-with-template', 'fixing-skill', 'designing-skill-test-cases', 'designing-skill-test-scenarios', 'testing-skill-with-template', 'fixing-test-plan');
-- 依頼の 1 行目が「画面:」の作業(規則 2-1、155 行)
CREATE VIEW mf_screen AS SELECT DISTINCT work FROM mf_ev WHERE kind = 'User' AND (text GLOB '画面: *' OR text GLOB '画面:*');
-- 段階 8 まで通ったスキル
CREATE VIEW mf_passed AS SELECT DISTINCT work, skill FROM mf_stage WHERE stage = 8 AND condition_met = 1 AND reported = 1;

-- 作る流れの、読めなかった形。
CREATE TABLE mf_fact_unread (work TEXT NOT NULL REFERENCES mf_work(started_at) ON DELETE CASCADE, why TEXT NOT NULL, PRIMARY KEY (work, why)) STRICT, WITHOUT ROWID;
-- 作る流れの条件に合わない所の全部。stop が 1 は止める条件、0 はビューに出すだけ。
CREATE VIEW mf_all AS
SELECT *, 1 AS stop, '' AS reason FROM (WITH q(work, skill, rule) AS (SELECT a.work, '*', '1-1 承認の前の突き合わせ' FROM mf_ev a, mf_ev b, mf_ev c WHERE a.kind = 'Tool' AND a.name = 'Write' AND (a.path LIKE '%.md' OR a.path LIKE '%.html')
  AND b.work = a.work AND b.session = a.session AND b.name = 'AskUserQuestion' AND b.k > a.k AND c.work = a.work AND c.session = a.session AND c.name = 'Skill' AND c.path IN ('checking-text-with-rules', 'fixing-text-with-rules') AND c.k > b.k
  AND NOT EXISTS (SELECT 1 FROM mf_ev u WHERE u.work = a.work AND u.session = a.session AND u.kind = 'User' AND u.k > a.k AND u.k < c.k)
  AND NOT EXISTS (SELECT 1 FROM mf_ev d WHERE d.work = a.work AND d.session = a.session AND d.name = 'Skill' AND d.path = 'checking-text-with-rules' AND d.k > a.k AND d.k < b.k)
  AND NOT EXISTS (SELECT 1 FROM mf_ev w WHERE w.work = a.work AND w.session = a.session AND w.name = 'Write' AND (w.path LIKE '%.md' OR w.path LIKE '%.html') AND w.k > b.k AND w.k < c.k)) SELECT * FROM q)
UNION ALL SELECT *, 0 AS stop, '回答の文の語で読んでいる' AS reason FROM (WITH q(work, skill, rule) AS (SELECT s.work, s.skill, '1-1 指摘なしで段階 5' FROM mf_stage s WHERE s.stage = 5 AND s.condition_met = 1 AND NOT EXISTS (SELECT 1 FROM mf_ev t WHERE t.work = s.work AND t.kind = 'Text'
  AND (t.text LIKE '%指摘なし%' OR (t.text LIKE '%雛形の違反: 0 件%' AND t.text LIKE '%規約の違反: 0 件%'))
  AND t.k > coalesce((SELECT max(c.k) FROM mf_call c WHERE c.work = s.work AND c.skill = 'checking-skill-with-template' AND instr(c.args, s.skill) > 0), (SELECT max(c.k) FROM mf_call c WHERE c.work = s.work AND c.skill = 'checking-skill-with-template')))) SELECT * FROM q)
UNION ALL SELECT *, 0 AS stop, '渡していない会話の答えと見分けられない' AS reason FROM (WITH q(work, skill, rule) AS (SELECT s.work, s.skill, '1-1 承認の答えの原文' FROM mf_stage s WHERE s.approval IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM mf_ev e WHERE e.work = s.work AND e.kind IN ('Answer', 'User') AND instr(e.text, s.approval) > 0)) SELECT * FROM q)
UNION ALL SELECT *, 0 AS stop, 'mkdir と Write 以外で作ったフォルダが読めない' AS reason FROM (WITH q(work, skill, rule) AS (SELECT c.work, '*', '1-2 段階の前にフォルダ' FROM mf_call c WHERE c.skill IN ('defining-skill-requirements', 'designing-skill-phases')
  AND NOT EXISTS (SELECT 1 FROM mf_ev m WHERE m.work = c.work AND m.k < c.k AND ((m.name = 'Bash' AND m.text LIKE '%mkdir%output/' || c.work || CASE c.skill WHEN 'designing-skill-phases' THEN '/skills/%' ELSE '%' END) OR (m.name = 'Write' AND m.path LIKE '%output/' || c.work || CASE c.skill WHEN 'designing-skill-phases' THEN '/skills/%' ELSE '/%' END)))) SELECT * FROM q)
UNION ALL SELECT *, 0 AS stop, '分割設計書の表の形で読んでいる' AS reason FROM (WITH q(work, skill, rule) AS (SELECT s.work, '*', '1-2 スキルの名前' FROM mf_skill s WHERE s.skill <> '' AND EXISTS (SELECT 1 FROM mf_fact_design d WHERE d.work = s.work) AND NOT EXISTS (SELECT 1 FROM mf_fact_design d WHERE d.work = s.work AND d.skill = s.skill)) SELECT * FROM q)
UNION ALL SELECT *, 0 AS stop, '分割設計書の表の形で読んでいる' AS reason FROM (WITH q(work, skill, rule) AS (SELECT s.work, '*', '1-2 スキルの名前' FROM mf_stage s WHERE s.stage = 2 AND s.condition_met = 1 AND NOT EXISTS (SELECT 1 FROM mf_fact_design d WHERE d.work = s.work)) SELECT * FROM q)
UNION ALL SELECT *, 0 AS stop, '依頼の文の語で形を決めている' AS reason FROM (WITH q(work, skill, rule) AS (SELECT f.work, '*', '1-3 始める段階' FROM mf_form f WHERE f.skill IS NOT NULL AND f.k = (SELECT min(u.k) FROM mf_ev u WHERE u.work = f.work AND u.kind = 'User')
  AND f.skill IS NOT (SELECT c.skill FROM mf_stage_call c WHERE c.work = f.work AND c.k > f.k ORDER BY c.k LIMIT 1)) SELECT * FROM q)
UNION ALL SELECT *, 0 AS stop, '返事の文の語で読んでいる' AS reason FROM (WITH q(work, skill, rule) AS (SELECT f.work, '*', '1-3 最初の返事' FROM mf_form f WHERE f.skill IS NOT NULL AND f.k = (SELECT min(u.k) FROM mf_ev u WHERE u.work = f.work AND u.kind = 'User')
  AND NOT EXISTS (SELECT 1 FROM mf_ev t WHERE t.work = f.work AND t.k = (SELECT min(x.k) FROM mf_ev x WHERE x.work = f.work AND x.kind = 'Text' AND x.k > f.k)
    AND t.text LIKE '%' || f.skill || '%' AND replace(t.text, ' ', '') GLOB '*段階*[1-8]*')) SELECT * FROM q)
UNION ALL SELECT *, 0 AS stop, '依頼の文の語で新しい依頼かを決めている' AS reason FROM (WITH q(work, skill, rule) AS (SELECT b.work, '*', '1-4 同じ会話' FROM mf_stage_call a, mf_stage_call b WHERE a.work = b.work AND a.session <> b.session AND b.k > a.k
  AND NOT EXISTS (SELECT 1 FROM mf_stage_call m WHERE m.work = a.work AND m.k > a.k AND m.k < b.k)
  AND NOT EXISTS (SELECT 1 FROM mf_form f WHERE f.work = b.work AND f.session = b.session AND f.k < b.k AND f.skill IS NOT NULL)) SELECT * FROM q)
UNION ALL SELECT *, 1 AS stop, '' AS reason FROM (WITH q(work, skill, rule) AS (SELECT d.work, '', '1-4 本数' FROM mf_fact_design d WHERE NOT EXISTS (SELECT 1 FROM mf_passed p WHERE p.work = d.work AND p.skill = d.skill)) SELECT * FROM q)
UNION ALL SELECT *, 0 AS stop, '頼む文にスキルの名前があるかで読んでいる' AS reason FROM (WITH q(work, skill, rule) AS (SELECT w.work, '', '1-4 通しの実行' FROM (SELECT DISTINCT work FROM mf_fact_design) w WHERE NOT EXISTS (SELECT 1 FROM mf_ev a WHERE a.work = w.work AND a.name = 'Agent'
  AND a.k > (SELECT max(c.k) FROM mf_call c WHERE c.work = w.work AND c.skill = 'testing-skill-with-template')
  AND NOT EXISTS (SELECT 1 FROM mf_fact_design d WHERE d.work = w.work AND instr(a.text, d.skill) = 0))) SELECT * FROM q)
UNION ALL SELECT *, 0 AS stop, '返事の語「承認」で読んでいる' AS reason FROM (WITH q(work, skill, rule) AS (SELECT r.work, r.skill, '1-4 戻りのあとのテスト計画書' FROM mf_return r WHERE NOT EXISTS (SELECT 1 FROM mf_call p, mf_ev t, mf_ev q
  WHERE p.work = r.work AND p.skill = 'designing-skill-phases' AND p.k > (SELECT min(f.k) FROM mf_call f WHERE f.work = r.work AND f.skill = 'checking-skill-with-template')
    AND t.work = r.work AND t.k > p.k AND t.name = 'Write' AND t.path LIKE '%/' || r.skill || '/tests/テスト計画書.md'
    AND q.work = r.work AND q.k > t.k AND q.kind = 'Answer' AND q.text LIKE '%承認%')) SELECT * FROM q)
UNION ALL SELECT *, 0 AS stop, '中止の文の語で読んでいる' AS reason FROM (WITH q(work, skill, rule) AS (SELECT t.work, '*', '1-4 中止で止まる' FROM mf_ev t, mf_stage_call c WHERE t.kind = 'Text' AND t.text LIKE '%中止する。理由:%' AND c.work = t.work AND c.session = t.session AND c.k > t.k
  AND NOT EXISTS (SELECT 1 FROM mf_ev u WHERE u.work = t.work AND u.session = t.session AND u.kind = 'User' AND u.k > t.k AND u.k < c.k)) SELECT * FROM q)
UNION ALL SELECT *, 0 AS stop, '中止で止まると同じ条件' AS reason FROM (WITH q(work, skill, rule) AS (SELECT s.work, s.skill, '1-4 3 回目の不合格' FROM mf_stage s WHERE s.stage = 8 AND s.attempt >= 4 AND s.condition_met = 0
  AND NOT EXISTS (SELECT 1 FROM mf_stage p WHERE p.work = s.work AND p.skill = s.skill AND p.stage = 8 AND p.attempt > s.attempt AND p.condition_met = 1)) SELECT * FROM q)
UNION ALL SELECT *, 1 AS stop, '' AS reason FROM (WITH q(work, skill, rule) AS (SELECT p.work, p.skill, '1-5 正本へ移す' FROM mf_passed p JOIN mf_fact_env v ON v.work = p.work AND v.repo <> '' WHERE NOT EXISTS (SELECT 1 FROM mf_fact_file f WHERE f.work = p.work AND f.skill = p.skill AND f.place = '正本' AND f.path = 'SKILL.md') OR EXISTS (SELECT 1 FROM mf_fact_not_moved m WHERE m.work = p.work AND m.skill = p.skill)) SELECT * FROM q)
UNION ALL SELECT *, 0 AS stop, '正本のリポジトリが設定ファイルから読めない' AS reason FROM (WITH q(work, skill, rule) AS (SELECT p.work, p.skill, '1-5 正本を読めない' FROM mf_passed p WHERE NOT EXISTS (SELECT 1 FROM mf_fact_env v WHERE v.work = p.work AND v.repo <> '')) SELECT * FROM q)
UNION ALL SELECT *, 0 AS stop, '返事の文の形で読んでいる' AS reason FROM (WITH q(work, skill, rule) AS (SELECT p.work, p.skill, '1-5 返事のパスとコマンド' FROM mf_passed p WHERE NOT EXISTS (SELECT 1 FROM mf_ev t WHERE t.work = p.work AND t.kind = 'Text'
  AND t.k > (SELECT min(c.k) FROM mf_call c WHERE c.work = p.work AND c.skill = 'testing-skill-with-template')
  AND t.text LIKE '%ln -s %/skills/' || p.skill || ' %.claude/skills/' || p.skill || '%')) SELECT * FROM q)
UNION ALL SELECT *, 1 AS stop, '' AS reason FROM (WITH q(work, skill, rule) AS (SELECT e.work, '*', '1-5 リンクを通して直す' FROM mf_ev e JOIN mf_fact_env v ON v.work = e.work WHERE v.repo <> '' AND e.name = 'Write' AND e.text = 'edit' AND instr(e.path, v.repo || '/') = 1 AND e.path LIKE '%/skills/%') SELECT * FROM q)
UNION ALL SELECT *, 1 AS stop, '' AS reason FROM (WITH q(work, skill, rule) AS (SELECT c.work, '*', '1-6 検査の登録: ' || x.need FROM (SELECT 'fixing-skill' s, 'marks' need, '%marks%' pat
    UNION ALL SELECT 'fixing-skill', 'inspect-skill', '%inspect-skill%' UNION ALL SELECT 'checking-skill-with-template', 'add-check', '%add-check%'
    UNION ALL SELECT 'scoring-skill-structure-and-danger', 'add-check', '%add-check%' UNION ALL SELECT 'testing-skill-with-template', 'add-test', '%add-test%') x
  JOIN mf_call c ON c.skill = x.s JOIN mf_fact_env v ON v.work = c.work AND v.catalog = 1
  WHERE c.k = (SELECT max(l.k) FROM mf_call l WHERE l.work = c.work AND l.skill = c.skill) AND NOT EXISTS (SELECT 1 FROM mf_ev b WHERE b.work = c.work AND b.name = 'Bash' AND b.k > c.k AND b.text LIKE x.pat)) SELECT * FROM q)
UNION ALL SELECT *, 1 AS stop, '' AS reason FROM (WITH q(work, skill, rule) AS (SELECT p.work, p.skill, '1-6 検査の登録: 危険の検査' FROM mf_passed p JOIN mf_fact_env v ON v.work = p.work AND v.catalog = 1 WHERE EXISTS (SELECT 1 FROM mf_call k WHERE k.work = p.work AND k.skill = 'checking-skill-with-template') AND NOT EXISTS (SELECT 1 FROM mf_call c WHERE c.work = p.work AND c.skill = 'scoring-skill-structure-and-danger')) SELECT * FROM q)
UNION ALL SELECT *, 1 AS stop, '' AS reason FROM (WITH q(work, skill, rule) AS (SELECT p.work, p.skill, '1-6 コミット' FROM mf_passed p JOIN mf_fact_env v ON v.work = p.work AND v.catalog = 1
  WHERE (SELECT g.dirty FROM mf_fact_git g WHERE g.work = p.work ORDER BY g.at DESC LIMIT 1) > 0) SELECT * FROM q)
UNION ALL SELECT *, 1 AS stop, '' AS reason FROM (WITH q(work, skill, rule) AS (SELECT work, '*', '1-6 認定.json' FROM mf_ev WHERE (name = 'Write' AND path LIKE '%assets/guide/認定.json') OR (name = 'Bash' AND path LIKE '%assets/guide/認定.json')) SELECT * FROM q)
UNION ALL SELECT *, 1 AS stop, '' AS reason FROM (WITH q(work, skill, rule) AS (SELECT a.work, '*', '2-1 state.json' FROM mf_ev a WHERE a.work IN (SELECT sc.work FROM mf_screen AS sc) AND (a.name = 'AskUserQuestion' OR (a.name = 'Skill' AND EXISTS (SELECT 1 FROM mf_stage_call c WHERE c.work = a.work AND c.k = a.k)))
  AND NOT EXISTS (SELECT 1 FROM mf_ev w WHERE w.work = a.work AND (w.name = 'Write' AND w.path LIKE '%/ui/state.json' OR w.name = 'Bash' AND w.text LIKE '%ui/state.json%') AND w.k < a.k
    AND w.k > coalesce((SELECT max(p.k) FROM mf_ev p WHERE p.work = a.work AND p.k < a.k AND (p.name = 'AskUserQuestion' OR p.k IN (SELECT s.k FROM mf_stage_call s WHERE s.work = a.work))), ''))) SELECT * FROM q)
UNION ALL SELECT *, 1 AS stop, '' AS reason FROM (WITH q(work, skill, rule) AS (SELECT c.work, '*', '2-1 state.json' FROM mf_stage_call c WHERE c.work IN (SELECT sc.work FROM mf_screen AS sc) AND c.k = (SELECT max(l.k) FROM mf_stage_call l WHERE l.work = c.work)
  AND NOT EXISTS (SELECT 1 FROM mf_ev w WHERE w.work = c.work AND (w.name = 'Write' AND w.path LIKE '%/ui/state.json' OR w.name = 'Bash' AND w.text LIKE '%ui/state.json%') AND w.k > c.k)) SELECT * FROM q)
UNION ALL SELECT *, 1 AS stop, '' AS reason FROM (WITH q(work, skill, rule) AS (SELECT a.work, '*', '2-1 スキルは 1 回' FROM mf_call a, mf_call b WHERE a.skill = 'updating-skill-factory-ui-state' AND b.skill = a.skill AND b.work = a.work AND b.session = a.session AND b.k > a.k
  AND NOT EXISTS (SELECT 1 FROM mf_ev m WHERE m.work = a.work AND m.session = a.session AND m.kind = 'Compact' AND m.k > a.k AND m.k < b.k)) SELECT * FROM q)
UNION ALL SELECT *, 1 AS stop, '' AS reason FROM (WITH q(work, skill, rule) AS (SELECT c.work, '*', '2-1 図' FROM mf_call c WHERE c.work IN (SELECT sc.work FROM mf_screen AS sc) AND c.skill IN ('designing-skill-phases', 'designing-skill-test-scenarios', 'testing-skill-with-template')
  AND NOT EXISTS (SELECT 1 FROM mf_call d WHERE d.work = c.work AND d.skill = 'drawing-skill-factory-figure' AND d.k > c.k
    AND d.k < coalesce((SELECT max(q.k) FROM mf_ev q WHERE q.work = c.work AND q.name = 'AskUserQuestion' AND q.k > c.k AND q.k < coalesce((SELECT min(s.k) FROM mf_stage_call s WHERE s.work = c.work AND s.k > c.k), 'z')), coalesce((SELECT min(s.k) FROM mf_stage_call s WHERE s.work = c.work AND s.k > c.k), 'z')))) SELECT * FROM q)
UNION ALL SELECT *, 1 AS stop, '' AS reason FROM (WITH q(work, skill, rule) AS (SELECT s.work, '*', '2-1 画面 6' FROM mf_stage s WHERE s.stage = 1 AND s.condition_met = 1 AND s.reported = 1 AND s.work IN (SELECT sc.work FROM mf_screen AS sc)
  AND EXISTS (SELECT 1 FROM mf_call c WHERE c.work = s.work AND c.skill = 'defining-skill-requirements')
  AND NOT EXISTS (SELECT 1 FROM mf_ev b WHERE b.work = s.work AND b.name = 'Bash' AND b.text LIKE '%ui/state.json%')
  AND NOT EXISTS (SELECT 1 FROM mf_ev w, mf_call c WHERE c.work = s.work AND c.skill = 'defining-skill-requirements' AND w.work = s.work AND w.name = 'Write' AND w.path LIKE '%/ui/state.json' AND w.k > c.k
    AND replace(w.text, ' ', '') LIKE '%"screen":"画面6"%' AND replace(w.text, ' ', '') LIKE '%"decision":null%'
    AND w.k < coalesce((SELECT min(d.k) FROM mf_call d WHERE d.work = s.work AND d.skill = 'designing-skill-structure'), 'z'))) SELECT * FROM q)
UNION ALL SELECT *, 1 AS stop, '' AS reason FROM (WITH q(work, skill, rule) AS (SELECT e.work, '*', '2-2 画面の作り方' FROM mf_ev e JOIN mf_fact_env v ON v.work = e.work WHERE e.name IN ('Read', 'Write') AND (instr(e.path, v.factory || '/ui/') = 1 OR instr(e.path, v.factory || '/docs/画面') = 1)
  AND e.path NOT LIKE '%/画面の作り方.md'
  AND NOT EXISTS (SELECT 1 FROM mf_ev r WHERE r.work = e.work AND r.session = e.session AND r.name = 'Read' AND r.path LIKE '%/画面の作り方.md' AND r.k < e.k)) SELECT * FROM q)
UNION ALL SELECT *, 0 AS stop, '範囲を分けて読んだ場合を、全文と見分けられない' AS reason FROM (WITH q(work, skill, rule) AS (SELECT e.work, '*', '2-2 画面の作り方を分けて読んだ' FROM mf_ev e JOIN mf_fact_env v ON v.work = e.work WHERE e.name IN ('Read', 'Write') AND (instr(e.path, v.factory || '/ui/') = 1 OR instr(e.path, v.factory || '/docs/画面') = 1) AND e.path NOT LIKE '%/画面の作り方.md' AND EXISTS (SELECT 1 FROM mf_ev r WHERE r.work = e.work AND r.session = e.session AND r.name = 'Read' AND r.path LIKE '%/画面の作り方.md' AND r.k < e.k) AND NOT EXISTS (SELECT 1 FROM mf_ev r WHERE r.work = e.work AND r.session = e.session AND r.name = 'Read' AND r.path LIKE '%/画面の作り方.md' AND r.text = '' AND r.k < e.k)) SELECT * FROM q);
-- 表 mf_done の行を断る、作る流れの違反。
CREATE VIEW mf_bad AS SELECT DISTINCT work, skill, rule FROM mf_all a WHERE stop = 1 AND EXISTS (SELECT 1 FROM mf_fact_event e WHERE e.work = a.work) AND NOT EXISTS (SELECT 1 FROM mf_fact_unread u WHERE u.work = a.work);
-- 止めずに出す、作る流れの行と理由。
CREATE VIEW mf_note AS
SELECT w.started_at AS work, '*' AS skill, '事実なし' AS rule, '会話の記録が渡されていないか、集めていない' AS reason FROM mf_work w WHERE NOT EXISTS (SELECT 1 FROM mf_fact_event e WHERE e.work = w.started_at)
UNION SELECT work, '*', '形が読めない', why FROM mf_fact_unread
UNION SELECT work, skill, rule, reason FROM mf_all a WHERE stop = 0 AND EXISTS (SELECT 1 FROM mf_fact_event e WHERE e.work = a.work)
UNION SELECT work, skill, rule, '形が読めないので、止めない' FROM mf_all a WHERE stop = 1 AND EXISTS (SELECT 1 FROM mf_fact_unread u WHERE u.work = a.work);
-- 作業ごとの状態(事実なし、違反、読めない、違反なし)。
CREATE VIEW mf_state AS SELECT w.started_at AS work, CASE WHEN NOT EXISTS (SELECT 1 FROM mf_fact_event e WHERE e.work = w.started_at) THEN '事実なし' WHEN EXISTS (SELECT 1 FROM mf_bad b WHERE b.work = w.started_at) THEN '違反' WHEN EXISTS (SELECT 1 FROM mf_fact_unread u WHERE u.work = w.started_at) THEN '読めない' ELSE '違反なし' END AS state FROM mf_work w;
-- ---- 完了の行の入口。止めるのは、この行だけ。事実があとから入っても行は消さず、mf_state に「違反」と出る ----
CREATE TRIGGER mf_done_facts BEFORE INSERT ON mf_done
WHEN NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM mf_bad b WHERE b.work = NEW.work AND (b.skill = '*' OR b.skill = NEW.skill OR NEW.skill = ''))
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 違反が残る作業は完了にできない(理由はビュー mf_bad)'); END;
CREATE TRIGGER mf_done_no_update BEFORE UPDATE ON mf_done WHEN NOT EXISTS (SELECT 1 FROM legacy_load)
BEGIN SELECT RAISE(ABORT, '規約違反を止めるDB制約: 完了の行は書き換えない'); END;

-- ======================================================================
-- R. 版 74: 見るだけのビュー(どの行も止めない)
-- ======================================================================
-- 直しを決めたか次の回に進んだのに、採点の行がない条件(検証 2-6)。流し直さない条件は前の結果を使うので、止めない
CREATE VIEW vr_round_unscored AS
SELECT x.vr, x.round, x.item_no FROM vr_round_result x JOIN vr_expect e ON e.vr = x.vr AND e.item_no = x.item_no
WHERE CASE e.judge_by WHEN '機械' THEN NOT EXISTS (SELECT 1 FROM vr_machine m WHERE m.vr = x.vr AND m.round = x.round AND m.item_no = x.item_no) ELSE NOT EXISTS (SELECT 1 FROM vr_vote v WHERE v.vr = x.vr AND v.round = x.round AND v.item_no = x.item_no) END
  AND (EXISTS (SELECT 1 FROM vr_fix f WHERE f.vr = x.vr AND f.round = x.round) OR EXISTS (SELECT 1 FROM vr_round r WHERE r.vr = x.vr AND r.round > x.round));
-- 原因が「決まり」の直し(検証 4-3)。skill を直すプロンプトと分けて出す。proposal が NULL か空白の行は、決まりの直しの案がまだない
CREATE VIEW vr_rule_proposal AS
SELECT vr, round, nullif(trim(coalesce(policy, '')), '') AS proposal FROM vr_fix WHERE cause = '決まり';
-- 段階と、その段階で必ず呼ぶスキル(流れ 1-1 の表)。段階 5 の fixing-skill と段階 8 の fixing-test-plan は、呼ばない場合がある
CREATE VIEW mf_stage_skill(stage, skill) AS VALUES (1, 'defining-skill-requirements'), (2, 'designing-skill-structure'), (3, 'designing-skill-phases'), (4, 'drafting-skill-with-template'),
  (5, 'checking-skill-with-template'), (6, 'designing-skill-test-cases'), (7, 'designing-skill-test-scenarios'), (8, 'testing-skill-with-template');
-- 通った段階のスキルの呼び出しが、渡した会話の記録にない作業(流れ 1-1)。別の会話の記録を渡していない場合と分けられないので、止めない
CREATE VIEW mf_stage_skill_note AS
SELECT DISTINCT s.work, s.skill AS target, s.stage, t.skill AS missing FROM mf_stage s JOIN mf_stage_skill t ON t.stage = s.stage
WHERE s.condition_met = 1 AND s.reported = 1
  AND EXISTS (SELECT 1 FROM mf_fact_event e WHERE e.work = s.work) AND NOT EXISTS (SELECT 1 FROM mf_fact_unread u WHERE u.work = s.work)
  AND NOT EXISTS (SELECT 1 FROM mf_call c WHERE c.work = s.work AND c.skill = t.skill);
-- 段階 1 から始めた作業で、最初の返事に作業の名前の字がない(流れ 1-2)。あとで名前を変えた作業も出るので、止めない
CREATE VIEW mf_name_note AS
SELECT w.started_at AS work, w.title FROM mf_work w
WHERE NOT EXISTS (SELECT 1 FROM mf_start x WHERE x.work = w.started_at AND x.stage > 1)
  AND EXISTS (SELECT 1 FROM mf_ev u WHERE u.work = w.started_at AND u.kind = 'User') AND NOT EXISTS (SELECT 1 FROM mf_fact_unread n WHERE n.work = w.started_at)
  AND NOT EXISTS (SELECT 1 FROM mf_ev t WHERE t.work = w.started_at AND instr(t.text, w.title) > 0
    AND t.k = (SELECT min(a.k) FROM mf_ev a WHERE a.work = w.started_at AND a.kind = 'Text' AND a.k > (SELECT min(u.k) FROM mf_ev u WHERE u.work = w.started_at AND u.kind = 'User')));
-- 共通の step を使わずに、ほかのスキルと同じ中身を持つ step。1 行が、そのスキルと step
CREATE VIEW step_print_same AS WITH a AS (SELECT p.skill, p.step_key, p.print FROM step_print p)
SELECT x.skill, x.step_key FROM a x JOIN a y ON y.print = x.print AND y.skill <> x.skill
 WHERE NOT EXISTS (SELECT 1 FROM step_common k WHERE k.skill = x.skill AND k.step_key = x.step_key);
-- 中身が同じ step は、登録を断らず、ビュー violation_list に出す(規則順-2)
-- 共通の step を使う step は、自分のlineの行を持てない。直すときは、先に共通の step から外す(確かめ/共通step.mjs の unfoldSteps)
CREATE TRIGGER step_line_common_own BEFORE INSERT ON step_line WHEN EXISTS (SELECT 1 FROM step_common k WHERE k.skill = NEW.skill AND k.step_key = NEW.step_key)
BEGIN SELECT RAISE(ABORT, '共通の step を使う step は、自分の行を持てない'); END;
-- 共通の step を使う step は、自分のrouteの行を持てない。直すときは、先に共通の step から外す(確かめ/共通step.mjs の unfoldSteps)
CREATE TRIGGER step_route_common_own BEFORE INSERT ON step_route WHEN EXISTS (SELECT 1 FROM step_common k WHERE k.skill = NEW.skill AND k.step_key = NEW.step_key)
BEGIN SELECT RAISE(ABORT, '共通の step を使う step は、自分の行を持てない'); END;
-- 共通の step を使う step は、自分のquestionの行を持てない。直すときは、先に共通の step から外す(確かめ/共通step.mjs の unfoldSteps)
CREATE TRIGGER step_question_common_own BEFORE INSERT ON step_question WHEN EXISTS (SELECT 1 FROM step_common k WHERE k.skill = NEW.skill AND k.step_key = NEW.step_key)
BEGIN SELECT RAISE(ABORT, '共通の step を使う step は、自分の行を持てない'); END;
-- 共通の step を使う step は、自分のchoiceの行を持てない。直すときは、先に共通の step から外す(確かめ/共通step.mjs の unfoldSteps)
CREATE TRIGGER step_choice_common_own BEFORE INSERT ON step_choice WHEN EXISTS (SELECT 1 FROM step_common k WHERE k.skill = NEW.skill AND k.step_key = NEW.step_key)
BEGIN SELECT RAISE(ABORT, '共通の step を使う step は、自分の行を持てない'); END;

-- ======================================================================
-- 断る決まりと、一覧に出すだけの決まり(規則断る-1、規則順-2)
-- 版の登録を断るのは、表 refuse_rule に名前がある決まりだけ。ほかの決まりは、ビュー violation_list に出すだけで、断らない。
-- refuse_rule の行は、規約の規則の番号と原文の 1 文(表 rule_text の行)がないと、入れられない。原文が規約のファイルに 1 字も違わずあることは、確かめ/17-断る決まり.mjs が見る。
-- ======================================================================
-- 断る決まりの元になる、規約の原文。1 行が 1 つの文(どの文書か、規則の番号、原文)。
CREATE TABLE rule_text (
  doc TEXT NOT NULL CHECK (doc IN ('書き方', '雛形', 'DB 登録', '文章')),  -- 文章: 規約集 text-writing-rule
  no TEXT NOT NULL CHECK (no GLOB '[0-9]*-[0-9]*' OR no GLOB '証跡-[0-9]*'),
  body TEXT NOT NULL CHECK (length(trim(body)) >= 10),
  PRIMARY KEY (doc, no, body)
) STRICT, WITHOUT ROWID;
-- rule は、決まりの名前の GLOB(後ろに場所が付く名前と、「NN 番」の決まりだけ、終わりに * を付ける)。skip は、原文より広く当たるので断らない場所の GLOB
CREATE TABLE refuse_rule (
  rule TEXT NOT NULL PRIMARY KEY CHECK (length(rule) >= 4 AND rule NOT GLOB '[*?]*'),
  skip TEXT NOT NULL DEFAULT '' CHECK (skip NOT IN ('*', '**')),
  doc TEXT NOT NULL, no TEXT NOT NULL, body TEXT NOT NULL,
  FOREIGN KEY (doc, no, body) REFERENCES rule_text(doc, no, body)
) STRICT, WITHOUT ROWID;
CREATE INDEX refuse_rule_fk_text ON refuse_rule(doc, no, body);
INSERT INTO rule_text(doc, no, body) VALUES
  ('書き方', '9-1', '`scripts/` と `scripts/tests/` の直下のスクリプトは、2 行目から 6 行目に、「// 目的: 」「// 引数: 」「// 読むもの: 」「// 書くもの: 」「// 終了コード: 」で始まる 5 行を、この順に持つ。'),
  ('書き方', '9-1', '`scripts/` の直下のスクリプト 1 本ごとに、テストがある。'),
  ('書き方', '9-1', 'テストが一時ファイルを作るときは、環境変数 `TMPDIR` の下(なければ `/tmp`)に作り、終了時に消すコードを含む。'),
  ('書き方', '7-1', 'スキルのフォルダが持つファイルとフォルダは、次の木の図にあるファイルとフォルダと、直下の、規則「スキルのライセンス」が挙げるライセンスのファイルだけとする。'),
  ('書き方', '8-1', '目次の章は、「## 目次」を除くすべての「## 」の見出しの文を、見出しの順に、1 行に 1 つ「- <見出しの文>」の形で持つ。'),
  ('書き方', '7-2', '`samples/` のすべての見本は、`assets/guide/構成.md` の章「## 見本を作るコマンド」の、見出しを持たない表に、1 行以上を持つ。'),
  ('雛形', '4-1', '流れの表、行き先、中止の文面の中の番号は、`SKILL.md` か `assets/手順の進め方/流れ.md` の見出しの番号と一致する。'),
  ('書き方', '8-2', 'リファレンス 1 つは、1 つ以上の step から読まれる。'),
  ('雛形', '3-2', '中間成果物の表は、列「置き場」「作る step」「消す step」を持つ。'),
  ('雛形', '3-1', 'スキルが作るファイルとフォルダ(中間成果物を除く)と、スキルが変えるファイルは、最終出力の表の行と一致する。'),
  ('雛形', '4-3', '1 つの phase は、1 つ以上の step を持つ。'),
  ('書き方', '5-2', '`SKILL.md` は、そのスキルが扱わない依頼と、扱えない入力を、章「## できないこと」の「- 扱わない依頼:」と「- 扱えない入力:」の 2 行に持つ。'),
  ('書き方', '5-2', '`SKILL.md` は、章「## 使い方の例」に、「依頼の文の例:」で始まる行を 1 つ以上持つ。'),
  ('書き方', '8-2', '真似る完成例: 実行者が step で真似る完成例で、ファイルの行の数が 100 以上とする。'),
  ('書き方', '8-1', '行の数が 100 を超える `references/<主題の名前>.md` は、題名の次の章に「## 目次」を持つ。'),
  ('雛形', '6-1', '選択肢の数は、2 つから 4 つとする'),
  ('雛形', '2-1', 'と、`assets/合格の条件.md` を持つ。'),
  ('DB 登録', '2-3', '文は、登録した定型文の一覧から選ぶ。'),
  ('DB 登録', '3-1', 'すべての前提ツールに、同じ文を使う'),
  ('DB 登録', '3-2', '入れ方を伝えて止まる文と処理は、違反とする'),
  ('DB 登録', '証跡-2', '動かした結果が不合格のときは、断る'),
  ('書き方', '11-1', '`SKILL.md`、リファレンス、スクリプトは、API キー、パスワード、秘密鍵、トークンの値を持たない。'),
  ('書き方', '11-8', '`SKILL.md`、リファレンス、スクリプトは、その型に当たる値と書き方を持たない。'),
  ('書き方', '12-1', '名前の最初の語は、次の表の、スキルの役割に当たる行の英語の動詞とする。'),
  ('書き方', '14-3', '対象の JSON の項目は、1 件ごとに「識別」と「番号」の 2 つを持つ。'),
  ('書き方', '2-4', '`SKILL.md`、リファレンス、スクリプトに書くパスの区切りは、`/` とする。'),
  ('書き方', '5-3', '`SKILL.md`(フロントマターの description を含む)とリファレンスは、語「あなた」「私」「私たち」「いろいろ」「様々」「活用」「促進」「シナジー」「パラダイム」を持たない。'),
  ('書き方', '7-1', '`scripts/` と `scripts/tests/` の直下のファイルは、1 行目にシェバンを持つ実行可能なファイルとする。'),
  ('雛形', '2-3', '1 本のスクリプトを、引数の違いで 2 つ以上の step から実行するときは、章「## 使用するスクリプト」の表の、そのスクリプトの行の使う step に、step ごとの番号と引数を「<step の番号>(<引数>)」の形で、読点で区切って書く。'),
  ('雛形', '4-2', 'phase 2 は、step「依頼を読み取る」を step 2-1 とし'),
  ('雛形', '4-3', '`assets/合格の条件.md` は、phase ごとに「## phase <番号>」の章を持ち、章の下に、1 行に 1 つの条件を「- <見るもの>が、<数か有無か一致の状態>。」の形で書く。'),
  ('雛形', '5-2', '[固定] の step のうち、数える、列挙する、形式を検証する、変換する、比べる、書く、消す動作を持つものは、`scripts/` のスクリプトを実行する 1 文と、終了コードごとの行き先の 1 行を持つ'),
  ('雛形', '5-3', 'ユーザーの回答を待つ動作は、独立した [ユーザー確認] の step か、番号付きの一覧で聞く step にあり、サブエージェントに任せる動作は、独立した [委任] の step にある。'),
  ('雛形', '5-3', '開始時の入力の項目を尋ねる質問は、すべて、phase 2 の step「依頼から読み取れなかった開始時の入力をユーザーに聞く」にある。'),
  ('雛形', '5-4', 'リファレンスを全文読み、その章の基準で結果を決める行'),
  ('雛形', '5-4', '結果の JSON を共通の確かめで確かめる step は、2 つ目の行のあとに、規約集 skill-writing-rule の規則「確かめに外れたときの直し」の、終了コード 1 のときに結果を直して同じコマンドをもう一度実行する行(直すのは 2 回まで)を持つ。'),
  ('書き方', '4-3', '判断の問いは、「はい」「いいえ」「決まらない」のどれかで答える問いとする。'),
  ('書き方', '14-3', '別のファイルの項目は、識別で指す。'),
  ('書き方', '14-4', 'どの欄がどのファイルを指すかは、`references/<形の名前>.つながり.json` に書き、確かめのスクリプトは、その一覧を読む。'),
  ('雛形', '2-2', 'リファレンスの章を使う step は、その step か、その step より前の step の本文に、そのリファレンスのファイルをファイルを読むツールで全文読む行を持つ。'),
  ('雛形', '2-3', '1 本のスクリプトは、[固定] の step を 1 つだけ受け持ち、その step の続いた決まった処理をまとめて行う。'),
  ('雛形', '2-3', 'この規則の例外は、次の 9 つとする。'),
  ('雛形', '7-4', 'ツールは、全スキル共通の決まりの「1. ツールの呼び方」の章の表にある、何をするツールかを表す呼び方で書く。'),
  ('雛形', '7-4', 'そのスキルは、そのツールを使う step に、ないときの動作を書く。'),
  ('雛形', '8-2', '前の step が 0 件のときに中止するので 0 件が起こり得ないときは、その値を出す step の文が、その中止をする step の番号を持つ。'),
  ('雛形', '7-6', '2 つ以上の step で使う文面は、その文面を最初に使う step に置き、ほかの step は、「step <番号> の文面」の形で、その step を指す。');
-- 規約集 text-writing-rule の表と一覧の原文(写しは、確かめ/規約の原文/text-writing-rule-抜粋.md)
-- 禁止語の行の始まり(textlint/build-dicts.mjs が作る。手で直さず、textlint/banned-words.sql を直す)
INSERT INTO rule_text(doc, no, body) VALUES
  ('文章', '1-12', '| 頂く | いただく |'),
  ('文章', '1-12', '| 頂ける | いただける |'),
  ('文章', '1-12', '| 下さる、下さい | くださる、ください |'),
  ('文章', '1-12', '| 致す | いたす |'),
  ('文章', '1-12', '| 宜しく | よろしく |'),
  ('文章', '1-12', '| 宜しい | よろしい |'),
  ('文章', '1-12', '| 出来る | できる |'),
  ('文章', '1-12', '| 全て | すべて |'),
  ('文章', '1-12', '| 殆ど | ほとんど |'),
  ('文章', '1-12', '| 単独で使う「事」 | こと |'),
  ('文章', '1-12', '| 単独で使う「時」 | とき |'),
  ('文章', '1-12', '| 単独で使う「所」 | ところ |'),
  ('文章', '1-12', '| 迄 | まで |'),
  ('文章', '1-12', '| 人の名前に付く「様」 | さま |'),
  ('文章', '1-13', '| 本丸 | 一番大事な点、一番影響の大きい、中心の処理(指している物で選ぶ) |'),
  ('文章', '1-13', '| 目玉 | 主な変更点、一番の特徴、一番大きな(指している物で選ぶ) |'),
  ('文章', '1-13', '| 肝 | 重要な点、必ず守ること、結果を決める(指している物で選ぶ) |'),
  ('文章', '1-13', '| 導出 | 計算する、求める(指している物で選ぶ) |'),
  ('文章', '1-13', '| 表出 | 見つかる、表に出る(指している物で選ぶ) |'),
  ('文章', '1-13', '| 退行 | 動かなくなる、遅くなる、表示が崩れる(指している物で選ぶ) |'),
  ('文章', '1-13', '| 帰結 | 結果、結論、つながる(指している物で選ぶ) |'),
  ('文章', '1-13', '| 所与 | 決まっている、前提の(指している物で選ぶ) |'),
  ('文章', '1-13', '| 毀損 | 損なう、下げる(指している物で選ぶ) |'),
  ('文章', '1-13', '| 正本 | 元データ、元のファイル、元の置き場所(指している物で選ぶ) |'),
  ('文章', '1-14', '- 語: 適切に、効果的に、様々な、柔軟に、しっかり、当たり方'),
  ('文章', '1-16', '| 〜ことができる | 〜できる |'),
  ('文章', '1-16', '| において | で、に、の点で(指している物で選ぶ) |'),
  ('文章', '1-16', '| に関して | について、の、には(指している物で選ぶ) |'),
  ('文章', '1-16', '| 〜ということを、〜ということが、〜ということは、〜ということに | 「という」を除いた形 |'),
  ('文章', '1-16', '| という形で | 〜して、〜で |'),
  ('文章', '1-18', '| 文をつなぐダッシュ(―、—) | 「ので」「ただし」「たとえば」のように、前と後ろをつなぐ言葉で書く |'),
  ('文章', '1-18', '| 刺さる、地続き、一撃で、仕込む、寄り添う | 起きたことを、普通の動詞で書く |'),
  ('文章', '1-18', '| 劇的に、飛躍的に、格段に、驚くほど、一気に、目に見えて | 数で書くか、「かなり」「大きく」と書く |'),
  ('文章', '1-18', '| 武器になる、相棒、近道、橋渡し、羅針盤、起爆剤、土台となる | アプリ、手順書のように、実物の種類で呼ぶ |'),
  ('文章', '1-18', '| 静かに失敗する、黙って止まる、ひっそり | 何が起きないのかを書く(例: 知らせを出さずに止まる) |'),
  ('文章', '1-18', '| 〜の正体は、〜の本質は、王道、生命線、真骨頂 | 行動か、例か、数で書く |'),
  ('文章', '1-18', '| これが〜です。、それこそが〜です。 | 前の文につなげるか、文ごと消す |'),
  ('文章', '1-18', '| 〜するだけで〜できる | 行った操作と、その結果を書く |'),
  ('文章', '1-18', '| 〜ということです。、〜わけです。、〜と言えるでしょう。 | 文ごと消すか、言い切る |'),
  ('文章', '1-18', '| 〜についてご紹介します、見ていきましょう、深掘りし | 前置きを消して、本題から書く |'),
  ('文章', '1-18', '| 大切なのは、重要なのは、肝心なのは | 前置きを消して、大事な中身から書く |'),
  ('文章', '1-18', '| 〜を活用 | 使う、をもとに、生かす(指している物で選ぶ) |'),
  ('文章', '1-18', '| 腑に落ち、泣きどころ、方向感、鍵となる、成功の鍵は | 納得、弱点、決まる(指している物で選ぶ) |'),
  ('文章', '1-18', '| 文の終わりの「〜」 | 「。」で終える |'),
  ('文章', '1-18', '| 〜でも構いません、〜でも構わない | でもよい、で大丈夫です(指している物で選ぶ) |'),
  ('文章', '1-18', '| 正直に言うと、率直に言えば、忖度なし | 宣言を消して、中身を書く |'),
  ('文章', '1-18', '| 〜ではありません。実は、〜だけではありません。 | 何が起きて、何に困るのかを、起きた順に書く |'),
  ('文章', '1-18', '| 学びがある、気づきを得る | 「学んだこと」「気づいたこと」のように、動詞で書く |'),
  ('文章', '1-18', '| 次の枚、最後の枚 | スライド、ページ(指している物で選ぶ) |'),
  ('文章', '1-18', '| この前提、その構造、この構図、その循環 | 指している中身を、もう一度書く |'),
  ('文章', '1-18', '| 今の設定のまま使える | 読む人がする操作を書く |'),
  ('文章', '1-18', '| 〜しがちです、〜になりがちです | どんなときに起きるかを書く |'),
  ('文章', '1-18', '| 〜を可能にします、〜をもたらします、〜を実現します、〜を示しています | 人か動作を主語にした文で書く |'),
  ('文章', '1-18', '| 一切〜しません、勝手には〜しません | 読む人が心配していることを書き、ほかは消す |'),
  ('文章', '1-18', '| 印、目印、しるし | 番号、ラベル、赤い字で示す、記録する(指している物で選ぶ) |');
INSERT INTO fresh_word(word, message, doc, no, body) VALUES
  ('記入用紙', '「記入用紙」は使わず、指している物で言葉を選ぶ。「スキルの中身を書いた JSON ファイル」(スキルの中身を書くファイル)、「申込書」(人が空欄を埋める書類)。', NULL, NULL, NULL),
  ('道具', '「道具」は使わず、指している物で言葉を選ぶ。「コマンド」(コマンド)、「スクリプト」(スクリプト)、「npm パッケージ」(npm パッケージ)、「AI のツール」(AI のツール)。', NULL, NULL, NULL),
  ('機能', '動詞の後の「機能」は使わず、指している物で言葉を選ぶ。「ツール」(AI のツール)、「コマンド」(コマンド)、「書き方」(文書にある使い方)。アプリかスキルが使う人に提供する機能は、「機能」のままでよい。', NULL, NULL, NULL),
  ('機能', '「起動の機能」のような「機能」は使わず、指している物で言葉を選ぶ。「起動するツール」(サブエージェントを起動するツール)、「起動するコマンド」(起動に使うコマンド)。', NULL, NULL, NULL),
  ('機能', '「その機能」は使わず、指している物で言葉を選ぶ。「そのツール」(AI のツール)、「そのコマンド」(コマンド)、「その書き方」(文書にある使い方)。', NULL, NULL, NULL),
  ('照らす', '「照らす」は使わず、指している物で言葉を選ぶ。「合うかを確かめる」(値が決まった形に合うかを見る)、「比べる」(2 つの文を比べる)、「決まりを読み」(決まりを読んで判断する)、「突き合わせる」(規約の全部と文書を 1 件ずつ見る)。', NULL, NULL, NULL),
  ('渡す文', '「渡す文」は使わず、指している物で言葉を選ぶ。「への指示」(AI の担当への指示)、「依頼の文」(人への依頼)、「後に続く業務へ渡すもの」(資料の中の文)。', NULL, NULL, NULL),
  ('効く', '「効きます」は使わず、指している物で言葉を選ぶ。「適用され」(設定や決まり)、「効果が出」(改善や工夫)。', NULL, NULL, NULL),
  ('このページ', '「このページ」は使わず、指している物で言葉を選ぶ。「この画面」(アプリの画面)、「この案内」(使い方の案内)、「このレポート」(結果の報告)。', NULL, NULL, NULL),
  ('足す', '「足す」は使わず、指している物で言葉を選ぶ。「追加する」(文、行、語、ファイルを増やす)、「加える」(金額や数を、元の数に増やす)、「合計する」(いくつかの数の合計を出す)、「補う」(足りない分を増やす)。', NULL, NULL, NULL),
  ('入っている', '「入っている」は使わず、指している物で言葉を選ぶ。「ある」(一覧や表の項目)、「含まれている」(全体の一部)、「インストールしてある」(パソコンのソフト)、「置いてある」(フォルダの中のファイル)、「設定してある」(設定や欄の値)。', NULL, NULL, NULL),
  ('頂く', '「頂く」は、「いただく」と書く。', '文章', '1-12', '| 頂く | いただく |'),
  ('頂ける', '「頂ける」は、「いただける」と書く。', '文章', '1-12', '| 頂ける | いただける |'),
  ('下さる、下さい', '「下さる」は、「くださる」と書く。', '文章', '1-12', '| 下さる、下さい | くださる、ください |'),
  ('致す', '「致す」は、「いたす」と書く。', '文章', '1-12', '| 致す | いたす |'),
  ('宜しく', '「宜しく」は、「よろしく」と書く。', '文章', '1-12', '| 宜しく | よろしく |'),
  ('宜しい', '「宜しい」は、「よろしい」と書く。', '文章', '1-12', '| 宜しい | よろしい |'),
  ('出来る', '「出来る」は、「できる」と書く。', '文章', '1-12', '| 出来る | できる |'),
  ('全て', '「全て」は、「すべて」と書く。', '文章', '1-12', '| 全て | すべて |'),
  ('殆ど', '「殆ど」は、「ほとんど」と書く。', '文章', '1-12', '| 殆ど | ほとんど |'),
  ('単独で使う「事」', '「事」は、「こと」と書く。', '文章', '1-12', '| 単独で使う「事」 | こと |'),
  ('単独で使う「時」', '「時」は、「とき」と書く。', '文章', '1-12', '| 単独で使う「時」 | とき |'),
  ('単独で使う「所」', '「所」は、「ところ」と書く。', '文章', '1-12', '| 単独で使う「所」 | ところ |'),
  ('迄', '「迄」は、「まで」と書く。', '文章', '1-12', '| 迄 | まで |'),
  ('人の名前に付く「様」', '人の名前に付く「様」は、「さま」と書く。', '文章', '1-12', '| 人の名前に付く「様」 | さま |'),
  ('本丸', '「本丸」は使わず、指している物で言葉を選ぶ。「一番大事な点」(話の中で大事な点)、「一番影響の大きい」(先に直す変更)、「中心の処理」(プログラムの中心)。', '文章', '1-13', '| 本丸 | 一番大事な点、一番影響の大きい、中心の処理(指している物で選ぶ) |'),
  ('目玉', '「目玉」は使わず、指している物で言葉を選ぶ。「主な変更点」(更新の知らせの中身)、「一番の特徴」(製品やアプリの売り)、「一番大きな」(変更の前に付くとき)。', '文章', '1-13', '| 目玉 | 主な変更点、一番の特徴、一番大きな(指している物で選ぶ) |'),
  ('肝', '「肝」は使わず、指している物で言葉を選ぶ。「重要な点」(話の中で大事な点)、「必ず守ること」(手順の中で外せないこと)、「結果を決める」(成功か失敗かを決めるもの)。', '文章', '1-13', '| 肝 | 重要な点、必ず守ること、結果を決める(指している物で選ぶ) |'),
  ('導出', '「導出」は使わず、指している物で言葉を選ぶ。「計算する」(数や金額)、「求める」(答えや条件)。', '文章', '1-13', '| 導出 | 計算する、求める(指している物で選ぶ) |'),
  ('表出', '「表出」は使わず、指している物で言葉を選ぶ。「見つかる」(不具合や問題)、「表に出る」(隠れていた物)。', '文章', '1-13', '| 表出 | 見つかる、表に出る(指している物で選ぶ) |'),
  ('退行', '「退行」は使わず、指している物で言葉を選ぶ。「動かなくなる」(動いていたものが壊れたこと)、「遅くなる」(前より遅くなったこと)、「表示が崩れる」(画面の表示が前と変わったこと)。', '文章', '1-13', '| 退行 | 動かなくなる、遅くなる、表示が崩れる(指している物で選ぶ) |'),
  ('帰結', '「帰結」は使わず、指している物で言葉を選ぶ。「結果」(起きたこと)、「結論」(考えて出した答え)、「つながる」(動詞で使うとき)。', '文章', '1-13', '| 帰結 | 結果、結論、つながる(指している物で選ぶ) |'),
  ('所与', '「所与」は使わず、指している物で言葉を選ぶ。「決まっている」(変えられない値)、「前提の」(話を始める前の条件)。', '文章', '1-13', '| 所与 | 決まっている、前提の(指している物で選ぶ) |'),
  ('毀損', '「毀損」は使わず、指している物で言葉を選ぶ。「損なう」(信用や価値)、「下げる」(品質や速さ)。', '文章', '1-13', '| 毀損 | 損なう、下げる(指している物で選ぶ) |'),
  ('正本', '「正本」は使わず、指している物で言葉を選ぶ。「元データ」(データ)、「元のファイル」(ファイルや文書)、「元の置き場所」(リポジトリやフォルダ)。', '文章', '1-13', '| 正本 | 元データ、元のファイル、元の置き場所(指している物で選ぶ) |'),
  ('適切に', '「適切に」の代わりに、何を、どうするのかを書く。', '文章', '1-14', '- 語: 適切に、効果的に、様々な、柔軟に、しっかり、当たり方'),
  ('効果的に', '「効果的に」の代わりに、何を、どうするのかを書く。', '文章', '1-14', '- 語: 適切に、効果的に、様々な、柔軟に、しっかり、当たり方'),
  ('様々な', '「様々な」の代わりに、種類や数を書く。', '文章', '1-14', '- 語: 適切に、効果的に、様々な、柔軟に、しっかり、当たり方'),
  ('柔軟に', '「柔軟に」の代わりに、何を、どうするのかを書く。', '文章', '1-14', '- 語: 適切に、効果的に、様々な、柔軟に、しっかり、当たり方'),
  ('しっかり', '「しっかり」の代わりに、何を、どうするのかを書く。', '文章', '1-14', '- 語: 適切に、効果的に、様々な、柔軟に、しっかり、当たり方'),
  ('〜ことができる', '「〜ことができる」は、「〜できる」と書く。', '文章', '1-16', '| 〜ことができる | 〜できる |'),
  ('において', '「において」は使わず、指している物で言葉を選ぶ。「で」(場所や場面)、「に」(年や時期)、「の点で」(比べる点)。', '文章', '1-16', '| において | で、に、の点で(指している物で選ぶ) |'),
  ('に関して', '「に関して」は使わず、指している物で言葉を選ぶ。「について」(説明や相談の話題)、「の」(名詞の前)、「には」(決まりを当てはめる相手)。', '文章', '1-16', '| に関して | について、の、には(指している物で選ぶ) |'),
  ('〜ということを、〜ということが、〜ということは、〜ということに', '「〜ということを」は、「という」を除いた「〜ことを」の形で書く。', '文章', '1-16', '| 〜ということを、〜ということが、〜ということは、〜ということに | 「という」を除いた形 |'),
  ('という形で', '「という形で」は、「〜して」「〜で」の形で書く。', '文章', '1-16', '| という形で | 〜して、〜で |'),
  ('役', '「役」は使わず、指している物で言葉を選ぶ。「値の使いみち」(値)、「部品の使いみち」(部品)、「役職」(承認する人)、「利用者の役割」(ログインの権限)。', NULL, NULL, NULL),
  ('進め役', '「進め役」は使わず、指している物で言葉を選ぶ。「進行の担当者」(作業を割り振る人か AI)、「手順を進めるスクリプト」(次の手順を決めて動かすプログラム)。', NULL, NULL, NULL),
  ('当てる場所', '「当てる場所」は使わず、指している物で言葉を選ぶ。「決まりの対象」(決まりを使う文書や画面)、「使う部品」(色や大きさを使う部品)。', NULL, NULL, NULL),
  ('値の役', '「値の役」は使わず、指している物で言葉を選ぶ。「値の使いみち」(何に使う値か)、「値の意味」(何を表す値か)。', NULL, NULL, NULL),
  ('部品の役', '「部品の役」は使わず、指している物で言葉を選ぶ。「部品の使いみち」(何に使う部品か)、「部品が行う処理」(部品が行う処理)。', NULL, NULL, NULL),
  ('役の名前', '「役の名前」は使わず、指している物で言葉を選ぶ。「値の使いみちの名前」(値)、「部品の使いみちの名前」(部品)、「役職の名前」(承認する人)、「利用者の役割の名前」(ログインの権限)。', NULL, NULL, NULL),
  ('役のキー', '「役のキー」は使わず、指している物で言葉を選ぶ。「値の使いみちのキー」(値)、「部品の使いみちのキー」(部品)。', NULL, NULL, NULL),
  ('当たり方', '「当たり方」の代わりに、何を、どう計測するのかを書く。', '文章', '1-14', '- 語: 適切に、効果的に、様々な、柔軟に、しっかり、当たり方'),
  ('照合者', '「照合者」は使わず、指している物で言葉を選ぶ。「レビュアー」(指摘を出す AI か人)、「比べる担当者」(一覧や文書を比べる人)、「比べるスクリプト」(一覧や文書を比べるプログラム)。', NULL, NULL, NULL),
  ('照合', '「照合」は使わず、指している物で言葉を選ぶ。「突き合わせる」(2 つの一覧や文書)、「合うかを確かめる」(値と決まり)。', NULL, NULL, NULL),
  ('指紋', '「指紋」は使わず、指している物で言葉を選ぶ。「識別コード」(前の回と同じ物かを見分ける文字の列)、「ハッシュ値」(中身が変わったかを調べる文字の列)。', NULL, NULL, NULL),
  ('枝', '「枝」は使わず、指している物で言葉を選ぶ。「ブランチ」(git で変更を分けて進める単位)、「分岐」(条件で分かれる処理)、「SELECT 文」(UNION ALL でつなぐ SQL)、「図の項目」(図の中の 1 つずつ)。', NULL, NULL, NULL),
  ('文をつなぐダッシュ(―、—)', 'AI がよく使う言い回し(文をつなぐダッシュ(―、—))を直す。「ので」「ただし」「たとえば」のように、前と後ろをつなぐ言葉で書く。', '文章', '1-18', '| 文をつなぐダッシュ(―、—) | 「ので」「ただし」「たとえば」のように、前と後ろをつなぐ言葉で書く |'),
  ('刺さる、地続き、一撃で、仕込む、寄り添う', 'AI がよく使う言い回し(刺さる、地続き、一撃で、仕込む、寄り添う)を直す。起きたことを、普通の動詞で書く。', '文章', '1-18', '| 刺さる、地続き、一撃で、仕込む、寄り添う | 起きたことを、普通の動詞で書く |'),
  ('劇的に、飛躍的に、格段に、驚くほど、一気に、目に見えて', 'AI がよく使う言い回し(劇的に、飛躍的に、格段に、驚くほど、一気に、目に見えて)を直す。数で書くか、「かなり」「大きく」と書く。', '文章', '1-18', '| 劇的に、飛躍的に、格段に、驚くほど、一気に、目に見えて | 数で書くか、「かなり」「大きく」と書く |'),
  ('武器になる、相棒、近道、橋渡し、羅針盤、起爆剤、土台となる', 'AI がよく使う言い回し(武器になる、相棒、近道、橋渡し、羅針盤、起爆剤、土台となる)を直す。アプリ、手順書のように、実物の種類で呼ぶ。', '文章', '1-18', '| 武器になる、相棒、近道、橋渡し、羅針盤、起爆剤、土台となる | アプリ、手順書のように、実物の種類で呼ぶ |'),
  ('静かに失敗する、黙って止まる、ひっそり', 'AI がよく使う言い回し(静かに失敗する、黙って止まる、ひっそり)を直す。何が起きないのかを書く(例: 知らせを出さずに止まる)。', '文章', '1-18', '| 静かに失敗する、黙って止まる、ひっそり | 何が起きないのかを書く(例: 知らせを出さずに止まる) |'),
  ('〜の正体は、〜の本質は、王道、生命線、真骨頂', 'AI がよく使う言い回し(〜の正体は、〜の本質は、王道、生命線、真骨頂)を直す。行動か、例か、数で書く。', '文章', '1-18', '| 〜の正体は、〜の本質は、王道、生命線、真骨頂 | 行動か、例か、数で書く |'),
  ('これが〜です。、それこそが〜です。', 'AI がよく使う言い回し(これが〜です。、それこそが〜です。)を直す。前の文につなげるか、文ごと消す。', '文章', '1-18', '| これが〜です。、それこそが〜です。 | 前の文につなげるか、文ごと消す |'),
  ('〜するだけで〜できる', 'AI がよく使う言い回し(〜するだけで〜できる)を直す。行った操作と、その結果を書く。', '文章', '1-18', '| 〜するだけで〜できる | 行った操作と、その結果を書く |'),
  ('〜ということです。、〜わけです。、〜と言えるでしょう。', 'AI がよく使う言い回し(〜ということです。、〜わけです。、〜と言えるでしょう。)を直す。文ごと消すか、言い切る。', '文章', '1-18', '| 〜ということです。、〜わけです。、〜と言えるでしょう。 | 文ごと消すか、言い切る |'),
  ('〜についてご紹介します、見ていきましょう、深掘りし', 'AI がよく使う言い回し(〜についてご紹介します、見ていきましょう、深掘りし)を直す。前置きを消して、本題から書く。', '文章', '1-18', '| 〜についてご紹介します、見ていきましょう、深掘りし | 前置きを消して、本題から書く |'),
  ('大切なのは、重要なのは、肝心なのは', 'AI がよく使う言い回し(大切なのは、重要なのは、肝心なのは)を直す。前置きを消して、大事な中身から書く。', '文章', '1-18', '| 大切なのは、重要なのは、肝心なのは | 前置きを消して、大事な中身から書く |'),
  ('〜を活用', '「〜を活用」は使わず、指している物で言葉を選ぶ。「使う」(ツールや物)、「をもとに」(情報や結果)、「生かす」(経験や特徴)。', '文章', '1-18', '| 〜を活用 | 使う、をもとに、生かす(指している物で選ぶ) |'),
  ('腑に落ち、泣きどころ、方向感、鍵となる、成功の鍵は', '「腑に落ちる」「泣きどころ」「鍵となる」などは使わず、指している物で言葉を選ぶ。「納得」(分かったこと)、「弱点」(弱い所)、「決まる」(結果を左右すること)。', '文章', '1-18', '| 腑に落ち、泣きどころ、方向感、鍵となる、成功の鍵は | 納得、弱点、決まる(指している物で選ぶ) |'),
  ('文の終わりの「〜」', 'AI がよく使う言い回し(文の終わりの「〜」)を直す。「。」で終える。', '文章', '1-18', '| 文の終わりの「〜」 | 「。」で終える |'),
  ('〜でも構いません、〜でも構わない', '「〜でも構いません」は使わず、指している物で言葉を選ぶ。「でもよい」(許すとき)、「で大丈夫です」(相手を安心させるとき)。', '文章', '1-18', '| 〜でも構いません、〜でも構わない | でもよい、で大丈夫です(指している物で選ぶ) |'),
  ('正直に言うと、率直に言えば、忖度なし', 'AI がよく使う言い回し(正直に言うと、率直に言えば、忖度なし)を直す。宣言を消して、中身を書く。', '文章', '1-18', '| 正直に言うと、率直に言えば、忖度なし | 宣言を消して、中身を書く |'),
  ('〜ではありません。実は、〜だけではありません。', 'AI がよく使う言い回し(〜ではありません。実は、〜だけではありません。)を直す。何が起きて、何に困るのかを、起きた順に書く。', '文章', '1-18', '| 〜ではありません。実は、〜だけではありません。 | 何が起きて、何に困るのかを、起きた順に書く |'),
  ('学びがある、気づきを得る', 'AI がよく使う言い回し(学びがある、気づきを得る)を直す。「学んだこと」「気づいたこと」のように、動詞で書く。', '文章', '1-18', '| 学びがある、気づきを得る | 「学んだこと」「気づいたこと」のように、動詞で書く |'),
  ('次の枚、最後の枚', '「次の枚」「最後の枚」は使わず、指している物で言葉を選ぶ。「スライド」(スライド)、「ページ」(紙や PDF)。', '文章', '1-18', '| 次の枚、最後の枚 | スライド、ページ(指している物で選ぶ) |'),
  ('この前提、その構造、この構図、その循環', 'AI がよく使う言い回し(この前提、その構造、この構図、その循環)を直す。指している中身を、もう一度書く。', '文章', '1-18', '| この前提、その構造、この構図、その循環 | 指している中身を、もう一度書く |'),
  ('今の設定のまま使える', 'AI がよく使う言い回し(今の設定のまま使える)を直す。読む人がする操作を書く。', '文章', '1-18', '| 今の設定のまま使える | 読む人がする操作を書く |'),
  ('〜しがちです、〜になりがちです', 'AI がよく使う言い回し(〜しがちです、〜になりがちです)を直す。どんなときに起きるかを書く。', '文章', '1-18', '| 〜しがちです、〜になりがちです | どんなときに起きるかを書く |'),
  ('〜を可能にします、〜をもたらします、〜を実現します、〜を示しています', 'AI がよく使う言い回し(〜を可能にします、〜をもたらします、〜を実現します、〜を示しています)を直す。人か動作を主語にした文で書く。', '文章', '1-18', '| 〜を可能にします、〜をもたらします、〜を実現します、〜を示しています | 人か動作を主語にした文で書く |'),
  ('一切〜しません、勝手には〜しません', 'AI がよく使う言い回し(一切〜しません、勝手には〜しません)を直す。読む人が心配していることを書き、ほかは消す。', '文章', '1-18', '| 一切〜しません、勝手には〜しません | 読む人が心配していることを書き、ほかは消す |'),
  ('印、目印、しるし', '「印」「目印」「しるし」は使わず、指している物で言葉を選ぶ。「番号」(順番を示す物)、「ラベル」(種類を示す物)、「赤い字で示す」(見つけた所を見せる)、「記録する」(見たことを残す)。', '文章', '1-18', '| 印、目印、しるし | 番号、ラベル、赤い字で示す、記録する(指している物で選ぶ) |'),
  ('段 1、4 つの段、次の段、承認の段', '処理や検査の順番を「段」と書かず、指している物で言葉を選ぶ。「番目の検査」(検査の順番)、「作業」(計画の作業の順番)、「回目」(同じ検査をくり返す回数)、「step」(スキルの手順)、「承認を受けるとき」(ユーザーの承認)、「手順」(業務の流れの 1 つずつ)、「処理」(スクリプトが 1 つずつ行うまとまり)。棚の「2 段目」、入れ子の深さ、画面の「上の段」は、そのままでよい。', NULL, NULL, NULL);
INSERT INTO word_choice(message, thing, use_word) VALUES
  ('「〜でも構いません」は使わず、指している物で言葉を選ぶ。「でもよい」(許すとき)、「で大丈夫です」(相手を安心させるとき)。', '許すとき', 'でもよい'),
  ('「〜でも構いません」は使わず、指している物で言葉を選ぶ。「でもよい」(許すとき)、「で大丈夫です」(相手を安心させるとき)。', '相手を安心させるとき', 'で大丈夫です'),
  ('「〜を活用」は使わず、指している物で言葉を選ぶ。「使う」(ツールや物)、「をもとに」(情報や結果)、「生かす」(経験や特徴)。', 'ツールや物', '使う'),
  ('「〜を活用」は使わず、指している物で言葉を選ぶ。「使う」(ツールや物)、「をもとに」(情報や結果)、「生かす」(経験や特徴)。', '情報や結果', 'をもとに'),
  ('「〜を活用」は使わず、指している物で言葉を選ぶ。「使う」(ツールや物)、「をもとに」(情報や結果)、「生かす」(経験や特徴)。', '経験や特徴', '生かす'),
  ('「このページ」は使わず、指している物で言葉を選ぶ。「この画面」(アプリの画面)、「この案内」(使い方の案内)、「このレポート」(結果の報告)。', 'アプリの画面', 'この画面'),
  ('「このページ」は使わず、指している物で言葉を選ぶ。「この画面」(アプリの画面)、「この案内」(使い方の案内)、「このレポート」(結果の報告)。', '使い方の案内', 'この案内'),
  ('「このページ」は使わず、指している物で言葉を選ぶ。「この画面」(アプリの画面)、「この案内」(使い方の案内)、「このレポート」(結果の報告)。', '結果の報告', 'このレポート'),
  ('「その機能」は使わず、指している物で言葉を選ぶ。「そのツール」(AI のツール)、「そのコマンド」(コマンド)、「その書き方」(文書にある使い方)。', 'AI のツール', 'そのツール'),
  ('「その機能」は使わず、指している物で言葉を選ぶ。「そのツール」(AI のツール)、「そのコマンド」(コマンド)、「その書き方」(文書にある使い方)。', 'コマンド', 'そのコマンド'),
  ('「その機能」は使わず、指している物で言葉を選ぶ。「そのツール」(AI のツール)、「そのコマンド」(コマンド)、「その書き方」(文書にある使い方)。', '文書にある使い方', 'その書き方'),
  ('「において」は使わず、指している物で言葉を選ぶ。「で」(場所や場面)、「に」(年や時期)、「の点で」(比べる点)。', '場所や場面', 'で'),
  ('「において」は使わず、指している物で言葉を選ぶ。「で」(場所や場面)、「に」(年や時期)、「の点で」(比べる点)。', '年や時期', 'に'),
  ('「において」は使わず、指している物で言葉を選ぶ。「で」(場所や場面)、「に」(年や時期)、「の点で」(比べる点)。', '比べる点', 'の点で'),
  ('「に関して」は使わず、指している物で言葉を選ぶ。「について」(説明や相談の話題)、「の」(名詞の前)、「には」(決まりを当てはめる相手)。', '説明や相談の話題', 'について'),
  ('「に関して」は使わず、指している物で言葉を選ぶ。「について」(説明や相談の話題)、「の」(名詞の前)、「には」(決まりを当てはめる相手)。', '名詞の前', 'の'),
  ('「に関して」は使わず、指している物で言葉を選ぶ。「について」(説明や相談の話題)、「の」(名詞の前)、「には」(決まりを当てはめる相手)。', '決まりを当てはめる相手', 'には'),
  ('「値の役」は使わず、指している物で言葉を選ぶ。「値の使いみち」(何に使う値か)、「値の意味」(何を表す値か)。', '何に使う値か', '値の使いみち'),
  ('「値の役」は使わず、指している物で言葉を選ぶ。「値の使いみち」(何に使う値か)、「値の意味」(何を表す値か)。', '何を表す値か', '値の意味'),
  ('「入っている」は使わず、指している物で言葉を選ぶ。「ある」(一覧や表の項目)、「含まれている」(全体の一部)、「インストールしてある」(パソコンのソフト)、「置いてある」(フォルダの中のファイル)、「設定してある」(設定や欄の値)。', '一覧や表の項目', 'ある'),
  ('「入っている」は使わず、指している物で言葉を選ぶ。「ある」(一覧や表の項目)、「含まれている」(全体の一部)、「インストールしてある」(パソコンのソフト)、「置いてある」(フォルダの中のファイル)、「設定してある」(設定や欄の値)。', '全体の一部', '含まれている'),
  ('「入っている」は使わず、指している物で言葉を選ぶ。「ある」(一覧や表の項目)、「含まれている」(全体の一部)、「インストールしてある」(パソコンのソフト)、「置いてある」(フォルダの中のファイル)、「設定してある」(設定や欄の値)。', 'パソコンのソフト', 'インストールしてある'),
  ('「入っている」は使わず、指している物で言葉を選ぶ。「ある」(一覧や表の項目)、「含まれている」(全体の一部)、「インストールしてある」(パソコンのソフト)、「置いてある」(フォルダの中のファイル)、「設定してある」(設定や欄の値)。', 'フォルダの中のファイル', '置いてある'),
  ('「入っている」は使わず、指している物で言葉を選ぶ。「ある」(一覧や表の項目)、「含まれている」(全体の一部)、「インストールしてある」(パソコンのソフト)、「置いてある」(フォルダの中のファイル)、「設定してある」(設定や欄の値)。', '設定や欄の値', '設定してある'),
  ('「効きます」は使わず、指している物で言葉を選ぶ。「適用され」(設定や決まり)、「効果が出」(改善や工夫)。', '設定や決まり', '適用され'),
  ('「効きます」は使わず、指している物で言葉を選ぶ。「適用され」(設定や決まり)、「効果が出」(改善や工夫)。', '改善や工夫', '効果が出'),
  ('「印」「目印」「しるし」は使わず、指している物で言葉を選ぶ。「番号」(順番を示す物)、「ラベル」(種類を示す物)、「赤い字で示す」(見つけた所を見せる)、「記録する」(見たことを残す)。', '順番を示す物', '番号'),
  ('「印」「目印」「しるし」は使わず、指している物で言葉を選ぶ。「番号」(順番を示す物)、「ラベル」(種類を示す物)、「赤い字で示す」(見つけた所を見せる)、「記録する」(見たことを残す)。', '種類を示す物', 'ラベル'),
  ('「印」「目印」「しるし」は使わず、指している物で言葉を選ぶ。「番号」(順番を示す物)、「ラベル」(種類を示す物)、「赤い字で示す」(見つけた所を見せる)、「記録する」(見たことを残す)。', '見つけた所を見せる', '赤い字で示す'),
  ('「印」「目印」「しるし」は使わず、指している物で言葉を選ぶ。「番号」(順番を示す物)、「ラベル」(種類を示す物)、「赤い字で示す」(見つけた所を見せる)、「記録する」(見たことを残す)。', '見たことを残す', '記録する'),
  ('「導出」は使わず、指している物で言葉を選ぶ。「計算する」(数や金額)、「求める」(答えや条件)。', '数や金額', '計算する'),
  ('「導出」は使わず、指している物で言葉を選ぶ。「計算する」(数や金額)、「求める」(答えや条件)。', '答えや条件', '求める'),
  ('「帰結」は使わず、指している物で言葉を選ぶ。「結果」(起きたこと)、「結論」(考えて出した答え)、「つながる」(動詞で使うとき)。', '起きたこと', '結果'),
  ('「帰結」は使わず、指している物で言葉を選ぶ。「結果」(起きたこと)、「結論」(考えて出した答え)、「つながる」(動詞で使うとき)。', '考えて出した答え', '結論'),
  ('「帰結」は使わず、指している物で言葉を選ぶ。「結果」(起きたこと)、「結論」(考えて出した答え)、「つながる」(動詞で使うとき)。', '動詞で使うとき', 'つながる'),
  ('「当てる場所」は使わず、指している物で言葉を選ぶ。「決まりの対象」(決まりを使う文書や画面)、「使う部品」(色や大きさを使う部品)。', '決まりを使う文書や画面', '決まりの対象'),
  ('「当てる場所」は使わず、指している物で言葉を選ぶ。「決まりの対象」(決まりを使う文書や画面)、「使う部品」(色や大きさを使う部品)。', '色や大きさを使う部品', '使う部品'),
  ('「役」は使わず、指している物で言葉を選ぶ。「値の使いみち」(値)、「部品の使いみち」(部品)、「役職」(承認する人)、「利用者の役割」(ログインの権限)。', '値', '値の使いみち'),
  ('「役」は使わず、指している物で言葉を選ぶ。「値の使いみち」(値)、「部品の使いみち」(部品)、「役職」(承認する人)、「利用者の役割」(ログインの権限)。', '部品', '部品の使いみち'),
  ('「役」は使わず、指している物で言葉を選ぶ。「値の使いみち」(値)、「部品の使いみち」(部品)、「役職」(承認する人)、「利用者の役割」(ログインの権限)。', '承認する人', '役職'),
  ('「役」は使わず、指している物で言葉を選ぶ。「値の使いみち」(値)、「部品の使いみち」(部品)、「役職」(承認する人)、「利用者の役割」(ログインの権限)。', 'ログインの権限', '利用者の役割'),
  ('「役のキー」は使わず、指している物で言葉を選ぶ。「値の使いみちのキー」(値)、「部品の使いみちのキー」(部品)。', '値', '値の使いみちのキー'),
  ('「役のキー」は使わず、指している物で言葉を選ぶ。「値の使いみちのキー」(値)、「部品の使いみちのキー」(部品)。', '部品', '部品の使いみちのキー'),
  ('「役の名前」は使わず、指している物で言葉を選ぶ。「値の使いみちの名前」(値)、「部品の使いみちの名前」(部品)、「役職の名前」(承認する人)、「利用者の役割の名前」(ログインの権限)。', '値', '値の使いみちの名前'),
  ('「役の名前」は使わず、指している物で言葉を選ぶ。「値の使いみちの名前」(値)、「部品の使いみちの名前」(部品)、「役職の名前」(承認する人)、「利用者の役割の名前」(ログインの権限)。', '部品', '部品の使いみちの名前'),
  ('「役の名前」は使わず、指している物で言葉を選ぶ。「値の使いみちの名前」(値)、「部品の使いみちの名前」(部品)、「役職の名前」(承認する人)、「利用者の役割の名前」(ログインの権限)。', '承認する人', '役職の名前'),
  ('「役の名前」は使わず、指している物で言葉を選ぶ。「値の使いみちの名前」(値)、「部品の使いみちの名前」(部品)、「役職の名前」(承認する人)、「利用者の役割の名前」(ログインの権限)。', 'ログインの権限', '利用者の役割の名前'),
  ('「所与」は使わず、指している物で言葉を選ぶ。「決まっている」(変えられない値)、「前提の」(話を始める前の条件)。', '変えられない値', '決まっている'),
  ('「所与」は使わず、指している物で言葉を選ぶ。「決まっている」(変えられない値)、「前提の」(話を始める前の条件)。', '話を始める前の条件', '前提の'),
  ('「指紋」は使わず、指している物で言葉を選ぶ。「識別コード」(前の回と同じ物かを見分ける文字の列)、「ハッシュ値」(中身が変わったかを調べる文字の列)。', '前の回と同じ物かを見分ける文字の列', '識別コード'),
  ('「指紋」は使わず、指している物で言葉を選ぶ。「識別コード」(前の回と同じ物かを見分ける文字の列)、「ハッシュ値」(中身が変わったかを調べる文字の列)。', '中身が変わったかを調べる文字の列', 'ハッシュ値'),
  ('「本丸」は使わず、指している物で言葉を選ぶ。「一番大事な点」(話の中で大事な点)、「一番影響の大きい」(先に直す変更)、「中心の処理」(プログラムの中心)。', '話の中で大事な点', '一番大事な点'),
  ('「本丸」は使わず、指している物で言葉を選ぶ。「一番大事な点」(話の中で大事な点)、「一番影響の大きい」(先に直す変更)、「中心の処理」(プログラムの中心)。', '先に直す変更', '一番影響の大きい'),
  ('「本丸」は使わず、指している物で言葉を選ぶ。「一番大事な点」(話の中で大事な点)、「一番影響の大きい」(先に直す変更)、「中心の処理」(プログラムの中心)。', 'プログラムの中心', '中心の処理'),
  ('「枝」は使わず、指している物で言葉を選ぶ。「ブランチ」(git で変更を分けて進める単位)、「分岐」(条件で分かれる処理)、「SELECT 文」(UNION ALL でつなぐ SQL)、「図の項目」(図の中の 1 つずつ)。', 'git で変更を分けて進める単位', 'ブランチ'),
  ('「枝」は使わず、指している物で言葉を選ぶ。「ブランチ」(git で変更を分けて進める単位)、「分岐」(条件で分かれる処理)、「SELECT 文」(UNION ALL でつなぐ SQL)、「図の項目」(図の中の 1 つずつ)。', '条件で分かれる処理', '分岐'),
  ('「枝」は使わず、指している物で言葉を選ぶ。「ブランチ」(git で変更を分けて進める単位)、「分岐」(条件で分かれる処理)、「SELECT 文」(UNION ALL でつなぐ SQL)、「図の項目」(図の中の 1 つずつ)。', 'UNION ALL でつなぐ SQL', 'SELECT 文'),
  ('「枝」は使わず、指している物で言葉を選ぶ。「ブランチ」(git で変更を分けて進める単位)、「分岐」(条件で分かれる処理)、「SELECT 文」(UNION ALL でつなぐ SQL)、「図の項目」(図の中の 1 つずつ)。', '図の中の 1 つずつ', '図の項目'),
  ('「次の枚」「最後の枚」は使わず、指している物で言葉を選ぶ。「スライド」(スライド)、「ページ」(紙や PDF)。', 'スライド', 'スライド'),
  ('「次の枚」「最後の枚」は使わず、指している物で言葉を選ぶ。「スライド」(スライド)、「ページ」(紙や PDF)。', '紙や PDF', 'ページ'),
  ('「正本」は使わず、指している物で言葉を選ぶ。「元データ」(データ)、「元のファイル」(ファイルや文書)、「元の置き場所」(リポジトリやフォルダ)。', 'データ', '元データ'),
  ('「正本」は使わず、指している物で言葉を選ぶ。「元データ」(データ)、「元のファイル」(ファイルや文書)、「元の置き場所」(リポジトリやフォルダ)。', 'ファイルや文書', '元のファイル'),
  ('「正本」は使わず、指している物で言葉を選ぶ。「元データ」(データ)、「元のファイル」(ファイルや文書)、「元の置き場所」(リポジトリやフォルダ)。', 'リポジトリやフォルダ', '元の置き場所'),
  ('「毀損」は使わず、指している物で言葉を選ぶ。「損なう」(信用や価値)、「下げる」(品質や速さ)。', '信用や価値', '損なう'),
  ('「毀損」は使わず、指している物で言葉を選ぶ。「損なう」(信用や価値)、「下げる」(品質や速さ)。', '品質や速さ', '下げる'),
  ('「渡す文」は使わず、指している物で言葉を選ぶ。「への指示」(AI の担当への指示)、「依頼の文」(人への依頼)、「後に続く業務へ渡すもの」(資料の中の文)。', 'AI の担当への指示', 'への指示'),
  ('「渡す文」は使わず、指している物で言葉を選ぶ。「への指示」(AI の担当への指示)、「依頼の文」(人への依頼)、「後に続く業務へ渡すもの」(資料の中の文)。', '人への依頼', '依頼の文'),
  ('「渡す文」は使わず、指している物で言葉を選ぶ。「への指示」(AI の担当への指示)、「依頼の文」(人への依頼)、「後に続く業務へ渡すもの」(資料の中の文)。', '資料の中の文', '後に続く業務へ渡すもの'),
  ('「照らす」は使わず、指している物で言葉を選ぶ。「合うかを確かめる」(値が決まった形に合うかを見る)、「比べる」(2 つの文を比べる)、「決まりを読み」(決まりを読んで判断する)、「突き合わせる」(規約の全部と文書を 1 件ずつ見る)。', '値が決まった形に合うかを見る', '合うかを確かめる'),
  ('「照らす」は使わず、指している物で言葉を選ぶ。「合うかを確かめる」(値が決まった形に合うかを見る)、「比べる」(2 つの文を比べる)、「決まりを読み」(決まりを読んで判断する)、「突き合わせる」(規約の全部と文書を 1 件ずつ見る)。', '2 つの文を比べる', '比べる'),
  ('「照らす」は使わず、指している物で言葉を選ぶ。「合うかを確かめる」(値が決まった形に合うかを見る)、「比べる」(2 つの文を比べる)、「決まりを読み」(決まりを読んで判断する)、「突き合わせる」(規約の全部と文書を 1 件ずつ見る)。', '決まりを読んで判断する', '決まりを読み'),
  ('「照らす」は使わず、指している物で言葉を選ぶ。「合うかを確かめる」(値が決まった形に合うかを見る)、「比べる」(2 つの文を比べる)、「決まりを読み」(決まりを読んで判断する)、「突き合わせる」(規約の全部と文書を 1 件ずつ見る)。', '規約の全部と文書を 1 件ずつ見る', '突き合わせる'),
  ('「照合」は使わず、指している物で言葉を選ぶ。「突き合わせる」(2 つの一覧や文書)、「合うかを確かめる」(値と決まり)。', '2 つの一覧や文書', '突き合わせる'),
  ('「照合」は使わず、指している物で言葉を選ぶ。「突き合わせる」(2 つの一覧や文書)、「合うかを確かめる」(値と決まり)。', '値と決まり', '合うかを確かめる'),
  ('「照合者」は使わず、指している物で言葉を選ぶ。「レビュアー」(指摘を出す AI か人)、「比べる担当者」(一覧や文書を比べる人)、「比べるスクリプト」(一覧や文書を比べるプログラム)。', '指摘を出す AI か人', 'レビュアー'),
  ('「照合者」は使わず、指している物で言葉を選ぶ。「レビュアー」(指摘を出す AI か人)、「比べる担当者」(一覧や文書を比べる人)、「比べるスクリプト」(一覧や文書を比べるプログラム)。', '一覧や文書を比べる人', '比べる担当者'),
  ('「照合者」は使わず、指している物で言葉を選ぶ。「レビュアー」(指摘を出す AI か人)、「比べる担当者」(一覧や文書を比べる人)、「比べるスクリプト」(一覧や文書を比べるプログラム)。', '一覧や文書を比べるプログラム', '比べるスクリプト'),
  ('「目玉」は使わず、指している物で言葉を選ぶ。「主な変更点」(更新の知らせの中身)、「一番の特徴」(製品やアプリの売り)、「一番大きな」(変更の前に付くとき)。', '更新の知らせの中身', '主な変更点'),
  ('「目玉」は使わず、指している物で言葉を選ぶ。「主な変更点」(更新の知らせの中身)、「一番の特徴」(製品やアプリの売り)、「一番大きな」(変更の前に付くとき)。', '製品やアプリの売り', '一番の特徴'),
  ('「目玉」は使わず、指している物で言葉を選ぶ。「主な変更点」(更新の知らせの中身)、「一番の特徴」(製品やアプリの売り)、「一番大きな」(変更の前に付くとき)。', '変更の前に付くとき', '一番大きな'),
  ('「肝」は使わず、指している物で言葉を選ぶ。「重要な点」(話の中で大事な点)、「必ず守ること」(手順の中で外せないこと)、「結果を決める」(成功か失敗かを決めるもの)。', '話の中で大事な点', '重要な点'),
  ('「肝」は使わず、指している物で言葉を選ぶ。「重要な点」(話の中で大事な点)、「必ず守ること」(手順の中で外せないこと)、「結果を決める」(成功か失敗かを決めるもの)。', '手順の中で外せないこと', '必ず守ること'),
  ('「肝」は使わず、指している物で言葉を選ぶ。「重要な点」(話の中で大事な点)、「必ず守ること」(手順の中で外せないこと)、「結果を決める」(成功か失敗かを決めるもの)。', '成功か失敗かを決めるもの', '結果を決める'),
  ('「腑に落ちる」「泣きどころ」「鍵となる」などは使わず、指している物で言葉を選ぶ。「納得」(分かったこと)、「弱点」(弱い所)、「決まる」(結果を左右すること)。', '分かったこと', '納得'),
  ('「腑に落ちる」「泣きどころ」「鍵となる」などは使わず、指している物で言葉を選ぶ。「納得」(分かったこと)、「弱点」(弱い所)、「決まる」(結果を左右すること)。', '弱い所', '弱点'),
  ('「腑に落ちる」「泣きどころ」「鍵となる」などは使わず、指している物で言葉を選ぶ。「納得」(分かったこと)、「弱点」(弱い所)、「決まる」(結果を左右すること)。', '結果を左右すること', '決まる'),
  ('「表出」は使わず、指している物で言葉を選ぶ。「見つかる」(不具合や問題)、「表に出る」(隠れていた物)。', '不具合や問題', '見つかる'),
  ('「表出」は使わず、指している物で言葉を選ぶ。「見つかる」(不具合や問題)、「表に出る」(隠れていた物)。', '隠れていた物', '表に出る'),
  ('「記入用紙」は使わず、指している物で言葉を選ぶ。「スキルの中身を書いた JSON ファイル」(スキルの中身を書くファイル)、「申込書」(人が空欄を埋める書類)。', 'スキルの中身を書くファイル', 'スキルの中身を書いた JSON ファイル'),
  ('「記入用紙」は使わず、指している物で言葉を選ぶ。「スキルの中身を書いた JSON ファイル」(スキルの中身を書くファイル)、「申込書」(人が空欄を埋める書類)。', '人が空欄を埋める書類', '申込書'),
  ('「起動の機能」のような「機能」は使わず、指している物で言葉を選ぶ。「起動するツール」(サブエージェントを起動するツール)、「起動するコマンド」(起動に使うコマンド)。', 'サブエージェントを起動するツール', '起動するツール'),
  ('「起動の機能」のような「機能」は使わず、指している物で言葉を選ぶ。「起動するツール」(サブエージェントを起動するツール)、「起動するコマンド」(起動に使うコマンド)。', '起動に使うコマンド', '起動するコマンド'),
  ('「足す」は使わず、指している物で言葉を選ぶ。「追加する」(文、行、語、ファイルを増やす)、「加える」(金額や数を、元の数に増やす)、「合計する」(いくつかの数の合計を出す)、「補う」(足りない分を増やす)。', '文、行、語、ファイルを増やす', '追加する'),
  ('「足す」は使わず、指している物で言葉を選ぶ。「追加する」(文、行、語、ファイルを増やす)、「加える」(金額や数を、元の数に増やす)、「合計する」(いくつかの数の合計を出す)、「補う」(足りない分を増やす)。', '金額や数を、元の数に増やす', '加える'),
  ('「足す」は使わず、指している物で言葉を選ぶ。「追加する」(文、行、語、ファイルを増やす)、「加える」(金額や数を、元の数に増やす)、「合計する」(いくつかの数の合計を出す)、「補う」(足りない分を増やす)。', 'いくつかの数の合計を出す', '合計する'),
  ('「足す」は使わず、指している物で言葉を選ぶ。「追加する」(文、行、語、ファイルを増やす)、「加える」(金額や数を、元の数に増やす)、「合計する」(いくつかの数の合計を出す)、「補う」(足りない分を増やす)。', '足りない分を増やす', '補う'),
  ('「退行」は使わず、指している物で言葉を選ぶ。「動かなくなる」(動いていたものが壊れたこと)、「遅くなる」(前より遅くなったこと)、「表示が崩れる」(画面の表示が前と変わったこと)。', '動いていたものが壊れたこと', '動かなくなる'),
  ('「退行」は使わず、指している物で言葉を選ぶ。「動かなくなる」(動いていたものが壊れたこと)、「遅くなる」(前より遅くなったこと)、「表示が崩れる」(画面の表示が前と変わったこと)。', '前より遅くなったこと', '遅くなる'),
  ('「退行」は使わず、指している物で言葉を選ぶ。「動かなくなる」(動いていたものが壊れたこと)、「遅くなる」(前より遅くなったこと)、「表示が崩れる」(画面の表示が前と変わったこと)。', '画面の表示が前と変わったこと', '表示が崩れる'),
  ('「進め役」は使わず、指している物で言葉を選ぶ。「進行の担当者」(作業を割り振る人か AI)、「手順を進めるスクリプト」(次の手順を決めて動かすプログラム)。', '作業を割り振る人か AI', '進行の担当者'),
  ('「進め役」は使わず、指している物で言葉を選ぶ。「進行の担当者」(作業を割り振る人か AI)、「手順を進めるスクリプト」(次の手順を決めて動かすプログラム)。', '次の手順を決めて動かすプログラム', '手順を進めるスクリプト'),
  ('「道具」は使わず、指している物で言葉を選ぶ。「コマンド」(コマンド)、「スクリプト」(スクリプト)、「npm パッケージ」(npm パッケージ)、「AI のツール」(AI のツール)。', 'コマンド', 'コマンド'),
  ('「道具」は使わず、指している物で言葉を選ぶ。「コマンド」(コマンド)、「スクリプト」(スクリプト)、「npm パッケージ」(npm パッケージ)、「AI のツール」(AI のツール)。', 'スクリプト', 'スクリプト'),
  ('「道具」は使わず、指している物で言葉を選ぶ。「コマンド」(コマンド)、「スクリプト」(スクリプト)、「npm パッケージ」(npm パッケージ)、「AI のツール」(AI のツール)。', 'npm パッケージ', 'npm パッケージ'),
  ('「道具」は使わず、指している物で言葉を選ぶ。「コマンド」(コマンド)、「スクリプト」(スクリプト)、「npm パッケージ」(npm パッケージ)、「AI のツール」(AI のツール)。', 'AI のツール', 'AI のツール'),
  ('「部品の役」は使わず、指している物で言葉を選ぶ。「部品の使いみち」(何に使う部品か)、「部品が行う処理」(部品が行う処理)。', '何に使う部品か', '部品の使いみち'),
  ('「部品の役」は使わず、指している物で言葉を選ぶ。「部品の使いみち」(何に使う部品か)、「部品が行う処理」(部品が行う処理)。', '部品が行う処理', '部品が行う処理'),
  ('処理や検査の順番を「段」と書かず、指している物で言葉を選ぶ。「番目の検査」(検査の順番)、「作業」(計画の作業の順番)、「回目」(同じ検査をくり返す回数)、「step」(スキルの手順)、「承認を受けるとき」(ユーザーの承認)、「手順」(業務の流れの 1 つずつ)、「処理」(スクリプトが 1 つずつ行うまとまり)。棚の「2 段目」、入れ子の深さ、画面の「上の段」は、そのままでよい。', '検査の順番', '番目の検査'),
  ('処理や検査の順番を「段」と書かず、指している物で言葉を選ぶ。「番目の検査」(検査の順番)、「作業」(計画の作業の順番)、「回目」(同じ検査をくり返す回数)、「step」(スキルの手順)、「承認を受けるとき」(ユーザーの承認)、「手順」(業務の流れの 1 つずつ)、「処理」(スクリプトが 1 つずつ行うまとまり)。棚の「2 段目」、入れ子の深さ、画面の「上の段」は、そのままでよい。', '計画の作業の順番', '作業'),
  ('処理や検査の順番を「段」と書かず、指している物で言葉を選ぶ。「番目の検査」(検査の順番)、「作業」(計画の作業の順番)、「回目」(同じ検査をくり返す回数)、「step」(スキルの手順)、「承認を受けるとき」(ユーザーの承認)、「手順」(業務の流れの 1 つずつ)、「処理」(スクリプトが 1 つずつ行うまとまり)。棚の「2 段目」、入れ子の深さ、画面の「上の段」は、そのままでよい。', '同じ検査をくり返す回数', '回目'),
  ('処理や検査の順番を「段」と書かず、指している物で言葉を選ぶ。「番目の検査」(検査の順番)、「作業」(計画の作業の順番)、「回目」(同じ検査をくり返す回数)、「step」(スキルの手順)、「承認を受けるとき」(ユーザーの承認)、「手順」(業務の流れの 1 つずつ)、「処理」(スクリプトが 1 つずつ行うまとまり)。棚の「2 段目」、入れ子の深さ、画面の「上の段」は、そのままでよい。', 'スキルの手順', 'step'),
  ('処理や検査の順番を「段」と書かず、指している物で言葉を選ぶ。「番目の検査」(検査の順番)、「作業」(計画の作業の順番)、「回目」(同じ検査をくり返す回数)、「step」(スキルの手順)、「承認を受けるとき」(ユーザーの承認)、「手順」(業務の流れの 1 つずつ)、「処理」(スクリプトが 1 つずつ行うまとまり)。棚の「2 段目」、入れ子の深さ、画面の「上の段」は、そのままでよい。', 'ユーザーの承認', '承認を受けるとき'),
  ('処理や検査の順番を「段」と書かず、指している物で言葉を選ぶ。「番目の検査」(検査の順番)、「作業」(計画の作業の順番)、「回目」(同じ検査をくり返す回数)、「step」(スキルの手順)、「承認を受けるとき」(ユーザーの承認)、「手順」(業務の流れの 1 つずつ)、「処理」(スクリプトが 1 つずつ行うまとまり)。棚の「2 段目」、入れ子の深さ、画面の「上の段」は、そのままでよい。', '業務の流れの 1 つずつ', '手順'),
  ('処理や検査の順番を「段」と書かず、指している物で言葉を選ぶ。「番目の検査」(検査の順番)、「作業」(計画の作業の順番)、「回目」(同じ検査をくり返す回数)、「step」(スキルの手順)、「承認を受けるとき」(ユーザーの承認)、「手順」(業務の流れの 1 つずつ)、「処理」(スクリプトが 1 つずつ行うまとまり)。棚の「2 段目」、入れ子の深さ、画面の「上の段」は、そのままでよい。', 'スクリプトが 1 つずつ行うまとまり', '処理'),
  ('動詞の後の「機能」は使わず、指している物で言葉を選ぶ。「ツール」(AI のツール)、「コマンド」(コマンド)、「書き方」(文書にある使い方)。アプリかスキルが使う人に提供する機能は、「機能」のままでよい。', 'AI のツール', 'ツール'),
  ('動詞の後の「機能」は使わず、指している物で言葉を選ぶ。「ツール」(AI のツール)、「コマンド」(コマンド)、「書き方」(文書にある使い方)。アプリかスキルが使う人に提供する機能は、「機能」のままでよい。', 'コマンド', 'コマンド'),
  ('動詞の後の「機能」は使わず、指している物で言葉を選ぶ。「ツール」(AI のツール)、「コマンド」(コマンド)、「書き方」(文書にある使い方)。アプリかスキルが使う人に提供する機能は、「機能」のままでよい。', '文書にある使い方', '書き方');
-- 禁止語の行の終わり
INSERT INTO release_word(word, doc, no, body) SELECT w.value, r.doc, r.no, r.body FROM rule_text r, json_each('["あなた", "私", "いろいろ", "様々", "活用", "促進", "シナジー", "パラダイム"]') w WHERE r.doc = '書き方' AND r.no = '5-3';
-- 「必ず要るファイルがない」は、原文が「持つ」と求める 合格の条件.md だけを断る(ほかの種類は、一覧に出し、公開の前に止める)
INSERT INTO refuse_rule(rule, skip, doc, no, body) VALUES
  ('「はい」「いいえ」で答えられない問い', '', '書き方', '4-3', '判断の問いは、「はい」「いいえ」「決まらない」のどれかで答える問いとする。'),
  ('別のファイルの項目を、識別で指さない', '', '書き方', '14-3', '別のファイルの項目は、識別で指す。'),
  ('70 番*', '', '書き方', '14-4', 'どの欄がどのファイルを指すかは、`references/<形の名前>.つながり.json` に書き、確かめのスクリプトは、その一覧を読む。'),
  ('全文を読む行の前で、リファレンスを使う', '', '雛形', '2-2', 'リファレンスの章を使う step は、その step か、その step より前の step の本文に、そのリファレンスのファイルをファイルを読むツールで全文読む行を持つ。'),
  ('スクリプトを、2 つ以上の step が使う', '', '雛形', '2-3', '1 本のスクリプトは、[固定] の step を 1 つだけ受け持ち、その step の続いた決まった処理をまとめて行う。'),
  ('2 つ以上の step が使う理由が、スクリプトの中身と合わない', '', '雛形', '2-3', 'この規則の例外は、次の 9 つとする。'),
  ('step も例外の理由もないスクリプト', '', '雛形', '2-3', 'この規則の例外は、次の 9 つとする。'),
  ('step を受け持たない理由が、スクリプトの中身と合わない', '', '雛形', '2-3', 'この規則の例外は、次の 9 つとする。'),
  ('step の文が実行するスクリプトに、使う step の行がない', '', '雛形', '2-3', '1 本のスクリプトは、[固定] の step を 1 つだけ受け持ち、その step の続いた決まった処理をまとめて行う。'),
  ('質問を置かない step が、ユーザーの回答を待つ', '', '雛形', '5-3', 'ユーザーの回答を待つ動作は、独立した [ユーザー確認] の step か、番号付きの一覧で聞く step にあり、サブエージェントに任せる動作は、独立した [委任] の step にある。'),
  ('英語のツールの名前', '', '雛形', '7-4', 'ツールは、全スキル共通の決まりの「1. ツールの呼び方」の章の表にある、何をするツールかを表す呼び方で書く。'),
  ('ツールの呼び方が、表にない', '', '雛形', '7-4', 'ツールは、全スキル共通の決まりの「1. ツールの呼び方」の章の表にある、何をするツールかを表す呼び方で書く。'),
  ('表にないツールを使う step に、ないときの動作がない', '', '雛形', '7-4', 'そのスキルは、そのツールを使う step に、ないときの動作を書く。'),
  ('0 件で中止する step の番号が、文にない', '', '雛形', '8-2', '前の step が 0 件のときに中止するので 0 件が起こり得ないときは、その値を出す step の文が、その中止をする step の番号を持つ。'),
  ('頭の 5 行のないスクリプト', '', '書き方', '9-1', '`scripts/` と `scripts/tests/` の直下のスクリプトは、2 行目から 6 行目に、「// 目的: 」「// 引数: 」「// 読むもの: 」「// 書くもの: 」「// 終了コード: 」で始まる 5 行を、この順に持つ。'),
  ('テストのないスクリプト', '', '書き方', '9-1', '`scripts/` の直下のスクリプト 1 本ごとに、テストがある。'),
  ('一時フォルダを消さないテスト', '', '書き方', '9-1', 'テストが一時ファイルを作るときは、環境変数 `TMPDIR` の下(なければ `/tmp`)に作り、終了時に消すコードを含む。'),
  ('決めた置き場にないファイル', '', '書き方', '7-1', 'スキルのフォルダが持つファイルとフォルダは、次の木の図にあるファイルとフォルダと、直下の、規則「スキルのライセンス」が挙げるライセンスのファイルだけとする。'),
  ('見出しが目次にないリファレンス', '', '書き方', '8-1', '目次の章は、「## 目次」を除くすべての「## 」の見出しの文を、見出しの順に、1 行に 1 つ「- <見出しの文>」の形で持つ。'),
  ('見本の表にない見本', '', '書き方', '7-2', '`samples/` のすべての見本は、`assets/guide/構成.md` の章「## 見本を作るコマンド」の、見出しを持たない表に、1 行以上を持つ。'),
  ('行き先の番号の step がない', '', '雛形', '4-1', '流れの表、行き先、中止の文面の中の番号は、`SKILL.md` か `assets/手順の進め方/流れ.md` の見出しの番号と一致する。'),
  ('書かないと決めた語(description の語)', '', '書き方', '5-3', '`SKILL.md`(フロントマターの description を含む)とリファレンスは、語「あなた」「私」「私たち」「いろいろ」「様々」「活用」「促進」「シナジー」「パラダイム」を持たない。'),
  ('どの step も読まないリファレンス', '', '書き方', '8-2', 'リファレンス 1 つは、1 つ以上の step から読まれる。'),
  ('step に結び付かないリファレンス', '* | なし(*が読む)', '書き方', '8-2', 'リファレンス 1 つは、1 つ以上の step から読まれる。'),
  ('作る step のない中間成果物', '', '雛形', '3-2', '中間成果物の表は、列「置き場」「作る step」「消す step」を持つ。'),
  ('消す step のない中間成果物', '', '雛形', '3-2', '中間成果物の表は、列「置き場」「作る step」「消す step」を持つ。'),
  ('作る step のない最終出力', '', '雛形', '3-1', 'スキルが作るファイルとフォルダ(中間成果物を除く)と、スキルが変えるファイルは、最終出力の表の行と一致する。'),
  ('step のない phase', '', '雛形', '4-3', '1 つの phase は、1 つ以上の step を持つ。'),
  ('できないことに、決まった 2 行がない', '', '書き方', '5-2', '`SKILL.md` は、そのスキルが扱わない依頼と、扱えない入力を、章「## できないこと」の「- 扱わない依頼:」と「- 扱えない入力:」の 2 行に持つ。'),
  ('依頼の文の例のない、使い方の例', '', '書き方', '5-2', '`SKILL.md` は、章「## 使い方の例」に、「依頼の文の例:」で始まる行を 1 つ以上持つ。'),
  ('100 行に満たない、外に出した資料', '', '書き方', '8-2', '真似る完成例: 実行者が step で真似る完成例で、ファイルの行の数が 100 以上とする。'),
  ('目次のない、100 行を超えるリファレンス', '', '書き方', '8-1', '行の数が 100 を超える `references/<主題の名前>.md` は、題名の次の章に「## 目次」を持つ。'),
  ('選択肢が 2 つ未満の質問', '', '雛形', '6-1', '選択肢の数は、2 つから 4 つとする'),
  ('必ず要るファイルがない', '[^合]*', '雛形', '2-1', 'と、`assets/合格の条件.md` を持つ。'),
  ('定型文の一覧にない文', '', 'DB 登録', '2-3', '文は、登録した定型文の一覧から選ぶ。'),
  ('4 番*', '', '書き方', '2-4', '`SKILL.md`、リファレンス、スクリプトに書くパスの区切りは、`/` とする。'),
  ('18 番*', '', '書き方', '7-1', '`scripts/` と `scripts/tests/` の直下のファイルは、1 行目にシェバンを持つ実行可能なファイルとする。'),
  ('27 番*', '', '書き方', '11-1', '`SKILL.md`、リファレンス、スクリプトは、API キー、パスワード、秘密鍵、トークンの値を持たない。'),
  ('33 番*', 'scripts/*確認のない削除*', '書き方', '11-8', '`SKILL.md`、リファレンス、スクリプトは、その型に当たる値と書き方を持たない。'),
  ('安全性の検出', '', '書き方', '11-8', '`SKILL.md`、リファレンス、スクリプトは、その型に当たる値と書き方を持たない。'),
  ('直しの上限の行がない step', '', '雛形', '5-4', '結果の JSON を共通の確かめで確かめる step は、2 つ目の行のあとに、規約集 skill-writing-rule の規則「確かめに外れたときの直し」の、終了コード 1 のときに結果を直して同じコマンドをもう一度実行する行(直すのは 2 回まで)を持つ。'),
  ('引数の違いが理由なのに、引数が同じ', '', '雛形', '2-3', '1 本のスクリプトを、引数の違いで 2 つ以上の step から実行するときは、章「## 使用するスクリプト」の表の、そのスクリプトの行の使う step に、step ごとの番号と引数を「<step の番号>(<引数>)」の形で、読点で区切って書く。'),
  ('残る JSON に、識別か番号の欄がない', '', '書き方', '14-3', '対象の JSON の項目は、1 件ごとに「識別」と「番号」の 2 つを持つ。'),
  ('AI の step に、問い・結果の形・読む基準のどれかがない', '', '雛形', '5-4', 'リファレンスを全文読み、その章の基準で結果を決める行'),
  ('決まった動作の step が、スクリプトを使わない', '', '雛形', '5-2', '[固定] の step のうち、数える、列挙する、形式を検証する、変換する、比べる、書く、消す動作を持つものは、`scripts/` のスクリプトを実行する 1 文と、終了コードごとの行き先の 1 行を持つ'),
  ('同じ質問の文を、2 つの step が持つ', '', '雛形', '7-6', '2 つ以上の step で使う文面は、その文面を最初に使う step に置き、ほかの step は、「step <番号> の文面」の形で、その step を指す。'),
  ('質問を置かない step に、問いかけの文がある', '', '雛形', '5-3', 'ユーザーの回答を待つ動作は、独立した [ユーザー確認] の step か、番号付きの一覧で聞く step にあり、サブエージェントに任せる動作は、独立した [委任] の step にある。'),
  ('入力を、質問の step でない step で聞く', '', '雛形', '5-3', '開始時の入力の項目を尋ねる質問は、すべて、phase 2 の step「依頼から読み取れなかった開始時の入力をユーザーに聞く」にある。'),
  ('名前の最初の語が、決めた語の一覧にない', '', '書き方', '12-1', '名前の最初の語は、次の表の、スキルの役割に当たる行の英語の動詞とする。'),
  ('合格の条件が、「見るものが、状態。」の形でない', '', '雛形', '4-3', '`assets/合格の条件.md` は、phase ごとに「## phase <番号>」の章を持ち、章の下に、1 行に 1 つの条件を「- <見るもの>が、<数か有無か一致の状態>。」の形で書く。'),
  ('step 2-1 が、「依頼を読み取る」でない', '', '雛形', '4-2', 'phase 2 は、step「依頼を読み取る」を step 2-1 とし'),
  ('ツールの有無、導入、版を言う文に、ツールの名前を直に書いている*', '', 'DB 登録', '3-1', 'すべての前提ツールに、同じ文を使う'),
  ('共有のテストが不合格*', '', 'DB 登録', '証跡-2', '動かした結果が不合格のときは、断る'),
  ('必要な物がないときに、聞かずに止まる(本文)', '', 'DB 登録', '3-2', '入れ方を伝えて止まる文と処理は、違反とする'),
  ('必要な物がないときに、聞かずに止まる(ファイル)', '', 'DB 登録', '3-2', '入れ方を伝えて止まる文と処理は、違反とする'),
  ('入れ方の文が、必要な物の表と共通の step の外にある', '', 'DB 登録', '3-2', '入れ方を伝えて止まる文と処理は、違反とする'),
  ('必要な物を調べて、聞かずに終了コードで止まる', '', 'DB 登録', '3-2', '入れ方を伝えて止まる文と処理は、違反とする'),
  ('必要な物の話が、通してよい形でない', '', 'DB 登録', '3-2', '入れ方を伝えて止まる文と処理は、違反とする'),
  ('止まる行が、決まった形でない', '', 'DB 登録', '3-2', '入れ方を伝えて止まる文と処理は、違反とする'),
  ('必要な物を調べる共通の部品を通らずに、調べるか、起動するか、止まる', '', 'DB 登録', '3-2', '入れ方を伝えて止まる文と処理は、違反とする');
CREATE TRIGGER refuse_rule_no_update BEFORE UPDATE ON refuse_rule BEGIN SELECT RAISE(ABORT, '断る決まりは、書き換えられない。schema.sql を直す'); END;
CREATE TRIGGER refuse_rule_no_delete BEFORE DELETE ON refuse_rule BEGIN SELECT RAISE(ABORT, '断る決まりは、消せない。schema.sql を直す'); END;
CREATE TRIGGER rule_text_no_update BEFORE UPDATE ON rule_text BEGIN SELECT RAISE(ABORT, '規約の原文は、書き換えられない。schema.sql を直す'); END;
CREATE TRIGGER rule_text_no_delete BEFORE DELETE ON rule_text BEGIN SELECT RAISE(ABORT, '規約の原文は、消せない。schema.sql を直す'); END;
-- 断る違反。違反を探すビューの分(事実の収集の分は、トリガー skill_version_fact が、同じ表を番号で引く)
CREATE VIEW violation_refuse AS SELECT v.rule, v.skill, v.target FROM violation v
 WHERE EXISTS (SELECT 1 FROM refuse_rule r WHERE v.rule GLOB r.rule AND (r.skip = '' OR v.target NOT GLOB r.skip));
-- 断る違反のうち、事実の収集で見つけた分。1 行が、スキルの中身と、当たった決まりの組。no と body は、断る理由の規則の番号と原文
CREATE VIEW sf_fact_refuse AS SELECT b.skill, b.content_hash, b.item, b.hit, r.no, r.body FROM sf_fact_bad b JOIN refuse_rule r ON (b.item || ' 番') GLOB r.rule AND (r.skip = '' OR b.hit NOT GLOB r.skip) WHERE b.at = '版';
-- 一覧に出すだけの違反。中身が同じ step と、文と行の検査の当たりも、ここに出す
CREATE VIEW violation_list AS SELECT v.rule, v.skill, v.target FROM violation v
 WHERE NOT EXISTS (SELECT 1 FROM refuse_rule r WHERE v.rule GLOB r.rule AND (r.skip = '' OR v.target NOT GLOB r.skip))
UNION ALL SELECT '中身が同じ step がほかのスキルにある', skill, step_key FROM step_print_same
UNION ALL SELECT '検査のプログラムの当たり: ' || h.tool, h.skill, h.hit FROM scan_hit h JOIN skill_current c ON c.skill = h.skill AND c.content_hash = h.content_hash WHERE h.tool <> '書かない語' -- 表 ng_text の語は、違反を探すビュー violation の行で、もう出ている
UNION ALL SELECT b.item || ' 番', b.skill, b.hit FROM sf_fact_bad b JOIN skill_current c ON c.skill = b.skill AND c.content_hash = b.content_hash
 WHERE b.at = '版' AND NOT EXISTS (SELECT 1 FROM refuse_rule r WHERE (b.item || ' 番') GLOB r.rule AND (r.skip = '' OR b.hit NOT GLOB r.skip));
