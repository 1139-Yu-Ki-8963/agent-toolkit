-- ======================================================================
-- 規約と hook(2026-12-31。スキルと同じ DB で持つ)
-- 規約のファイルは、この表の「決まり」の行だけから作る。採用した理由と、直した対象の記録は、同じ並び順の番号で持ち、配るファイルに出さない。
-- ======================================================================
-- 規約の文書。1 行が 1 つのファイル(規約集、雛形、完成例)。doc は、公開のフォルダ payload/ の中のパス(公開しない規約は、agent-home の中のパス)。
CREATE TABLE sf_rule_doc (
  doc TEXT NOT NULL PRIMARY KEY CHECK (doc GLOB '*.md' AND doc NOT GLOB '/*' AND doc NOT GLOB '*..*'),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  kind TEXT NOT NULL CHECK (kind IN ('規約集', '雛形', '完成例')),
  publish INTEGER NOT NULL CHECK (publish IN (0, 1)),
  state TEXT NOT NULL DEFAULT '取り込み' CHECK (state IN ('取り込み', '確定'))  -- 確定: 下の決まり(sf_rule_violation)に合わない行を、持てない
) STRICT, WITHOUT ROWID;
-- 規約の規則。1 行が 1 つの規則。no は「<規約の番号>-<規則の番号>」。
CREATE TABLE sf_rule (
  doc TEXT NOT NULL REFERENCES sf_rule_doc(doc) ON UPDATE CASCADE ON DELETE CASCADE,
  no TEXT NOT NULL CHECK (no GLOB '*[0-9]'),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  PRIMARY KEY (doc, no), UNIQUE (doc, title)
) STRICT, WITHOUT ROWID;
-- 規約のファイルの行。1 行が、ファイルの 1 行か、理由の 1 行。seq は、決まりと理由で共通の並び順。
CREATE TABLE sf_rule_row (
  doc TEXT NOT NULL REFERENCES sf_rule_doc(doc) ON UPDATE CASCADE ON DELETE CASCADE,
  seq INTEGER NOT NULL CHECK (seq > 0),
  rule_no TEXT,                                                        -- どの規則の行か。「はじめに」などの、規則の外の行は NULL
  kind TEXT NOT NULL CHECK (kind IN ('決まり', '理由', '直した対象')),
  body TEXT NOT NULL,                                                  -- 空の行は、空の文字
  PRIMARY KEY (doc, seq),
  FOREIGN KEY (doc, rule_no) REFERENCES sf_rule(doc, no) ON UPDATE CASCADE,
  CHECK (kind = '決まり' OR length(trim(body)) > 0)
) STRICT, WITHOUT ROWID;
CREATE INDEX sf_rule_row_fk_rule ON sf_rule_row(doc, rule_no);
-- 配る規約に書けない、固有のスキルの名前の一覧。公開しているスキルの名前だけを持つ(非公開の名前は、公開のコマンドが別に確かめる)。
CREATE TABLE sf_rule_ban (name TEXT NOT NULL PRIMARY KEY CHECK (name GLOB '[a-z]*-*')) STRICT, WITHOUT ROWID;
-- スキルの登録を止める条件の元になる規約の文(rule_text)が、どの規約のどの規則の文か。使われている規則は、消せない。
CREATE TABLE sf_rule_text_at (
  text_doc TEXT NOT NULL, no TEXT NOT NULL, body TEXT NOT NULL,
  doc TEXT NOT NULL, rule_no TEXT NOT NULL,
  PRIMARY KEY (text_doc, no, body),
  FOREIGN KEY (text_doc, no, body) REFERENCES rule_text(doc, no, body) ON DELETE CASCADE,
  FOREIGN KEY (doc, rule_no) REFERENCES sf_rule(doc, no) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;
CREATE INDEX sf_rule_text_at_fk_rule ON sf_rule_text_at(doc, rule_no);
-- 配る規約の決まりに合わない行の一覧。
CREATE VIEW sf_rule_violation AS
  SELECT r.doc, r.seq, '決まりの行に、採用の理由がある' AS why, r.body FROM sf_rule_row r WHERE r.kind = '決まり' AND (r.body GLOB '*採用した理由*' OR r.body GLOB '*採用しなかった理由*')
  UNION ALL SELECT r.doc, r.seq, '決まりの行に、直した対象の記録がある', r.body FROM sf_rule_row r WHERE r.kind = '決まり' AND (r.body GLOB '*追従させた成果物*' OR r.body GLOB '*追従させる既にある成果物*')
  UNION ALL SELECT r.doc, r.seq, '決まりの行に、固有のスキルの名前「' || b.name || '」がある', r.body FROM sf_rule_row r JOIN sf_rule_ban b ON instr(r.body, b.name) > 0
    WHERE r.kind = '決まり' AND ' ' || r.body || ' ' GLOB '*[^a-zA-Z0-9_-]' || b.name || '[^a-zA-Z0-9_-]*'
  UNION ALL SELECT t.doc, 0, 'スキルの登録を止める条件の元の文が、規則 ' || t.rule_no || ' の行にない', t.body FROM sf_rule_text_at t
    WHERE NOT EXISTS (SELECT 1 FROM sf_rule_row r WHERE r.doc = t.doc AND r.rule_no = t.rule_no AND r.kind = '決まり' AND instr(r.body, t.body) > 0);
CREATE TRIGGER sf_rule_doc_fix BEFORE UPDATE OF state ON sf_rule_doc WHEN NEW.state = '確定' AND EXISTS (SELECT 1 FROM sf_rule_violation v WHERE v.doc = NEW.doc)
BEGIN SELECT RAISE(ABORT, '規約に、理由か、直した対象の記録か、固有のスキルの名前か、なくなった元の文がある(ビュー sf_rule_violation)'); END;
CREATE TRIGGER sf_rule_row_in AFTER INSERT ON sf_rule_row WHEN NEW.kind = '決まり' AND (SELECT state FROM sf_rule_doc WHERE doc = NEW.doc) = '確定' AND EXISTS (SELECT 1 FROM sf_rule_violation v WHERE v.doc = NEW.doc AND v.seq = NEW.seq)
BEGIN SELECT RAISE(ABORT, '配る規約の行に、理由か、直した対象の記録か、固有のスキルの名前がある'); END;
CREATE TRIGGER sf_rule_row_up AFTER UPDATE ON sf_rule_row WHEN (SELECT state FROM sf_rule_doc WHERE doc = NEW.doc) = '確定' AND EXISTS (SELECT 1 FROM sf_rule_violation v WHERE v.doc = NEW.doc AND v.seq IN (0, NEW.seq))
BEGIN SELECT RAISE(ABORT, '配る規約の行に、理由か、直した対象の記録か、固有のスキルの名前がある。または、スキルの登録を止める条件の元の文がなくなった'); END;
CREATE TRIGGER sf_rule_row_del AFTER DELETE ON sf_rule_row WHEN OLD.kind = '決まり' AND (SELECT state FROM sf_rule_doc WHERE doc = OLD.doc) = '確定' AND EXISTS (SELECT 1 FROM sf_rule_violation v WHERE v.doc = OLD.doc AND v.seq = 0)
BEGIN SELECT RAISE(ABORT, 'スキルの登録を止める条件の元の文を、消せない'); END;

-- hook。1 行が、settings.json に登録するスクリプト 1 本。同じ名前が置き場ごとにあるので、置き場と名前で分ける。処理はスクリプトのファイルが持ち、ここには中身のハッシュを持つ。
CREATE TABLE sf_hook (
  place TEXT NOT NULL CHECK (place IN ('すべてのプロジェクト', 'skill-factory')),
  name TEXT NOT NULL CHECK (name GLOB '[a-z]*' AND name NOT GLOB '*[^a-z0-9-]*'),
  purpose TEXT NOT NULL CHECK (length(trim(purpose)) > 0),             -- 何のための hook か
  publish INTEGER NOT NULL CHECK (publish IN (0, 1)),
  PRIMARY KEY (place, name)
) STRICT, WITHOUT ROWID;
-- hook の登録。1 行が、発火点と matcher の組。
CREATE TABLE sf_hook_event (
  place TEXT NOT NULL, name TEXT NOT NULL,
  event TEXT NOT NULL CHECK (event IN ('PreToolUse', 'PostToolUse', 'UserPromptSubmit', 'MessageDisplay', 'Stop', 'SubagentStop', 'SessionStart', 'SessionEnd', 'Notification', 'PreCompact')),
  matcher TEXT NOT NULL DEFAULT '',                                    -- matcher を持たない登録は、空の文字
  timeout INTEGER CHECK (timeout > 0),
  PRIMARY KEY (place, name, event, matcher),
  FOREIGN KEY (place, name) REFERENCES sf_hook(place, name) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
-- hook のファイル。1 行が、スクリプト、README、点検の文、テストのどれか 1 つ。
CREATE TABLE sf_hook_file (
  place TEXT NOT NULL, name TEXT NOT NULL,
  path TEXT NOT NULL CHECK (path NOT GLOB '/*' AND path NOT GLOB '*..*'),
  hash TEXT NOT NULL CHECK (length(hash) = 64 AND hash NOT GLOB '*[^0-9a-f]*'),
  PRIMARY KEY (place, name, path),
  FOREIGN KEY (place, name) REFERENCES sf_hook(place, name) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
-- 規則を確かめる hook の検査。1 行が、規則と検査の組。検査のある規則と hook は、消せない。
CREATE TABLE sf_rule_hook (
  doc TEXT NOT NULL, rule_no TEXT NOT NULL,
  place TEXT NOT NULL, hook TEXT NOT NULL,
  check_name TEXT NOT NULL CHECK (length(trim(check_name)) > 0),        -- 検査の名前
  action TEXT NOT NULL CHECK (action IN ('止める', '送る')),
  PRIMARY KEY (doc, rule_no, place, hook, check_name),
  FOREIGN KEY (doc, rule_no) REFERENCES sf_rule(doc, no) ON UPDATE CASCADE,
  FOREIGN KEY (place, hook) REFERENCES sf_hook(place, name) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;
CREATE INDEX sf_rule_hook_fk_hook ON sf_rule_hook(place, hook);
