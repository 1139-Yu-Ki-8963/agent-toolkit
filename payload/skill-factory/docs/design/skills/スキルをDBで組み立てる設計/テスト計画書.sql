-- テスト計画書の表、制約、トリガー、違反のビュー。schema.sql のあとに流す(schema.sql は変えない)。
-- このファイルは gen.mjs が作る。規約は skill-template-rule の規約 9、10、11。
-- 1 行で決まる条件は CHECK、ほかの行を指す条件は外部キーと UNIQUE、行の集まりの条件は違反のビュー test_violation と「確定」で止める。
-- 確定(status)のあいだは、下の表の INSERT、UPDATE、DELETE を断る。直すときは、下書きに戻してから直し、もう一度確定する。
PRAGMA foreign_keys = ON;

-- 規則 10-3 の分類、規則 10-1 の技法。値は、このファイルが入れ、書き換えを断る。
CREATE TABLE test_category (name TEXT NOT NULL PRIMARY KEY,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (name IS NULL OR length(trim(name)) > 0)
) STRICT, WITHOUT ROWID;
INSERT INTO test_category VALUES ('入力'),('出力'),('状態'),('外部依存'),('異常の扱い'),('並行と時間'),('環境');
-- テスト技法の名前の一覧(規則 10-1)。1 行が 1 つの技法。
CREATE TABLE test_technique (name TEXT NOT NULL PRIMARY KEY,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (name IS NULL OR length(trim(name)) > 0)
) STRICT, WITHOUT ROWID;
INSERT INTO test_technique VALUES ('同値分割'),('境界値分析'),('デシジョンテーブル'),('ペアワイズ'),('状態遷移'),('ユースケース'),('命令網羅'),('分岐網羅'),('条件網羅'),('経路網羅'),('エラー推測');


-- テスト計画書。1 行が 1 本のスキルの計画書(ファイルのパスと、確定の状態)。
CREATE TABLE test_plan (
  skill TEXT NOT NULL PRIMARY KEY REFERENCES skill(name) ON UPDATE CASCADE,
  path TEXT NOT NULL CONSTRAINT plan_path_text CHECK (length(trim(path, ' ' || char(9) || char(10) || char(13) || '　')) > 0) UNIQUE CONSTRAINT plan_path_name CHECK (path GLOB '*テスト計画書.md'),
  status TEXT NOT NULL DEFAULT '下書き' CONSTRAINT plan_status CHECK (status IN ('下書き', 'ケース確定', 'シナリオ確定')),
  skill_version TEXT NOT NULL CONSTRAINT plan_env_version CHECK (length(trim(skill_version, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  os TEXT NOT NULL CONSTRAINT plan_env_os CHECK (length(trim(os, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  node_version TEXT NOT NULL CONSTRAINT plan_env_node CHECK (length(trim(node_version, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  git_version TEXT NOT NULL CONSTRAINT plan_env_git CHECK (length(trim(git_version, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  work_folder TEXT NOT NULL CONSTRAINT plan_env_work CHECK (length(trim(work_folder, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  checker_folder TEXT NOT NULL CONSTRAINT plan_env_checker CHECK (length(trim(checker_folder, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  skill_folder TEXT NOT NULL CONSTRAINT plan_env_folder CHECK (length(trim(skill_folder, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  scope TEXT NOT NULL DEFAULT 'シナリオテスト' CONSTRAINT plan_scope CHECK (scope = 'シナリオテスト'),
  pass_rule TEXT NOT NULL CONSTRAINT plan_pass_text CHECK (length(trim(pass_rule, ' ' || char(9) || char(10) || char(13) || '　')) > 0) CONSTRAINT plan_pass_script_first CHECK (instr(pass_rule, 'スクリプトで確かめる') > 0 AND instr(pass_rule, '終了コード 0') > 0 AND instr(pass_rule, 'あとに') > 0),
  resume_rule TEXT NOT NULL CONSTRAINT plan_resume_text CHECK (length(trim(resume_rule, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  regression_rule TEXT NOT NULL CONSTRAINT plan_regression_text CHECK (length(trim(regression_rule, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  first_case_no INTEGER,
  first_way TEXT NOT NULL DEFAULT 'スキルを流して確かめる' CONSTRAINT plan_first_flow CHECK (first_way = 'スキルを流して確かめる'),
  first_kind TEXT NOT NULL DEFAULT '正常' CONSTRAINT plan_first_normal CHECK (first_kind = '正常'),
  CONSTRAINT plan_first_fk FOREIGN KEY (skill, first_case_no, first_way, first_kind) REFERENCES test_case(skill, case_no, way, kind) ON UPDATE CASCADE,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (scope IS NULL OR length(trim(scope)) > 0)
) STRICT, WITHOUT ROWID;

-- 計画書が挙げる、中止する step。1 行が、スキルと step の組。
CREATE TABLE test_stop_step (
  skill TEXT NOT NULL,
  step_key TEXT NOT NULL,
  PRIMARY KEY (skill, step_key),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT stop_step_fk FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;

-- 最終出力の置き場所。1 行が 1 つの最終出力(作る物と、置く場所)。
CREATE TABLE test_output_place (
  skill TEXT NOT NULL,
  output_name TEXT NOT NULL CONSTRAINT artifact_name_text CHECK (length(trim(output_name, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  made_by TEXT NOT NULL CONSTRAINT artifact_by_text CHECK (length(trim(made_by, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  place TEXT NOT NULL CONSTRAINT artifact_place_text CHECK (length(trim(place, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  PRIMARY KEY (skill, output_name),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT artifact_output_fk FOREIGN KEY (skill, output_name) REFERENCES skill_output(skill, name) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;

-- テストの対象の要素(入力、出力、渡す値、中止、やり直し、条件など)。1 行が 1 つの要素。
CREATE TABLE test_element (
  skill TEXT NOT NULL,
  element_no TEXT NOT NULL CONSTRAINT element_no_text CHECK (length(trim(element_no, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  seq INTEGER NOT NULL CONSTRAINT element_seq CHECK (seq > 0),
  kind TEXT NOT NULL CONSTRAINT element_kind CHECK (kind IN ('入力','出力','phase の合格の条件','分岐','選択肢','中止','渡す値','前提ツール','やり直し','スクリプト','判定の基準の条件')),
  text TEXT NOT NULL CONSTRAINT element_text CHECK (length(trim(text, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  uncheckable_reason TEXT CONSTRAINT element_reason_text CHECK (length(trim(uncheckable_reason, ' ' || char(9) || char(10) || char(13) || '　')) > 0) CONSTRAINT element_reason_form CHECK (uncheckable_reason GLOB '実行環境で作れない: ?*'),
  checkable INTEGER GENERATED ALWAYS AS (uncheckable_reason IS NULL) STORED,
  input_name TEXT,
  output_name TEXT,
  phase_key TEXT,
  cond_seq INTEGER,
  step_key TEXT,
  same_on_rerun INTEGER NOT NULL DEFAULT 0 CONSTRAINT element_rerun CHECK (same_on_rerun IN (0, 1)),
  UNIQUE (skill, seq),
  CONSTRAINT element_rerun_output CHECK (same_on_rerun = 0 OR kind = '出力'),
  CONSTRAINT element_input_ref CHECK ((kind = '入力') = (input_name IS NOT NULL)),
  CONSTRAINT element_output_ref CHECK ((kind = '出力') = (output_name IS NOT NULL)),
  CONSTRAINT element_condition_ref CHECK ((kind = 'phase の合格の条件') = (cond_seq IS NOT NULL) AND (cond_seq IS NULL) = (phase_key IS NULL)),
  CONSTRAINT element_step_ref CHECK ((kind IN ('分岐', '選択肢', '中止', 'やり直し')) = (step_key IS NOT NULL)),
  PRIMARY KEY (skill, element_no),
  UNIQUE (skill, element_no, checkable),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT element_input_fk FOREIGN KEY (skill, input_name) REFERENCES skill_input(skill, name) ON UPDATE CASCADE,
  CONSTRAINT element_output_fk FOREIGN KEY (skill, output_name) REFERENCES skill_output(skill, name) ON UPDATE CASCADE,
  CONSTRAINT element_condition_fk FOREIGN KEY (skill, phase_key, cond_seq) REFERENCES phase_condition(skill, phase_key, seq) ON UPDATE CASCADE,
  CONSTRAINT element_step_fk FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;

-- スクリプトのテスト。1 行が、テストのファイルと、そのテストが確かめるスクリプトの組。
CREATE TABLE test_script (
  skill TEXT NOT NULL,
  script_path TEXT NOT NULL CONSTRAINT script_path_text CHECK (length(trim(script_path, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  tested_path TEXT NOT NULL CONSTRAINT script_tested_text CHECK (length(trim(tested_path, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  script_kind TEXT NOT NULL CONSTRAINT script_kind CHECK (script_kind IN ('照合のスクリプト', 'スクリプト')),
  UNIQUE (skill, tested_path),
  PRIMARY KEY (skill, script_path),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

-- テストの観点。1 行が 1 つの観点。当てない観点は、当てない理由を持つ。
CREATE TABLE test_viewpoint (
  skill TEXT NOT NULL,
  n INTEGER NOT NULL CONSTRAINT viewpoint_n CHECK (n > 0),
  category TEXT NOT NULL CONSTRAINT viewpoint_category_fk REFERENCES test_category(name),
  question TEXT NOT NULL CONSTRAINT viewpoint_question_text CHECK (length(trim(question, ' ' || char(9) || char(10) || char(13) || '　')) > 0) CONSTRAINT viewpoint_one_sentence CHECK (instr(question, char(10)) = 0 AND instr(rtrim(question, '。'), '。') = 0),
  not_applied_reason TEXT CONSTRAINT viewpoint_reason_text CHECK (length(trim(not_applied_reason, ' ' || char(9) || char(10) || char(13) || '　')) > 0) CONSTRAINT viewpoint_reason_form CHECK (not_applied_reason GLOB 'スキルに該当がない: ?*'),
  applied INTEGER GENERATED ALWAYS AS (not_applied_reason IS NULL) STORED,
  PRIMARY KEY (skill, n),
  UNIQUE (skill, n, applied),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

-- 観点が見る要素。1 行が、観点と要素の組。
CREATE TABLE test_viewpoint_element (
  skill TEXT NOT NULL,
  n INTEGER NOT NULL,
  element_no TEXT NOT NULL,
  PRIMARY KEY (skill, n, element_no),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT vp_element_vp_fk FOREIGN KEY (skill, n) REFERENCES test_viewpoint(skill, n) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT vp_element_fk FOREIGN KEY (skill, element_no) REFERENCES test_element(skill, element_no) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;

-- スキルごとの、技法を使うか使わないか。1 行が、スキルと技法の組。
CREATE TABLE test_technique_row (
  skill TEXT NOT NULL,
  technique TEXT NOT NULL CONSTRAINT technique_name_fk REFERENCES test_technique(name),
  used INTEGER NOT NULL CONSTRAINT technique_used CHECK (used IN (0, 1)),
  unused_reason TEXT CONSTRAINT technique_reason_text CHECK (length(trim(unused_reason, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  CONSTRAINT technique_unused_reason CHECK ((used = 0) = (unused_reason IS NOT NULL)),
  PRIMARY KEY (skill, technique),
  UNIQUE (skill, technique, used),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

-- 使う技法を当てる要素。1 行が、技法と要素の組。
CREATE TABLE test_technique_element (
  skill TEXT NOT NULL,
  technique TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 1 CONSTRAINT technique_element_used_only CHECK (used = 1),
  element_no TEXT NOT NULL,
  PRIMARY KEY (skill, technique, element_no),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT technique_element_row_fk FOREIGN KEY (skill, technique, used) REFERENCES test_technique_row(skill, technique, used) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT technique_element_fk FOREIGN KEY (skill, element_no) REFERENCES test_element(skill, element_no) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;

-- 観点に使う技法。1 行が、観点と技法の組。
CREATE TABLE test_viewpoint_technique (
  skill TEXT NOT NULL,
  n INTEGER NOT NULL,
  technique TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 1 CONSTRAINT vp_technique_used_only CHECK (used = 1),
  PRIMARY KEY (skill, n, technique),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT vp_technique_vp_fk FOREIGN KEY (skill, n) REFERENCES test_viewpoint(skill, n) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT vp_technique_fk FOREIGN KEY (skill, technique, used) REFERENCES test_technique_row(skill, technique, used) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;

-- テストの準備のまとまり。1 行が、名前を付けた 1 つの準備。
CREATE TABLE test_setup (
  skill TEXT NOT NULL,
  setup_name TEXT NOT NULL CONSTRAINT setup_name_text CHECK (length(trim(setup_name, ' ' || char(9) || char(10) || char(13) || '　')) > 0) CONSTRAINT setup_name_not_none CHECK (setup_name <> 'なし'),
  seq INTEGER NOT NULL CONSTRAINT setup_order CHECK (seq > 0),
  UNIQUE (skill, seq),
  PRIMARY KEY (skill, setup_name),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

-- 準備の中の 1 つの作業(コマンドの実行か、ファイルを置くこと)。1 行が 1 つの作業。
CREATE TABLE test_setup_item (
  skill TEXT NOT NULL,
  setup_name TEXT NOT NULL,
  seq INTEGER NOT NULL CONSTRAINT setup_seq CHECK (seq > 0),
  kind TEXT NOT NULL CONSTRAINT setup_kind CHECK (kind IN ('コマンド', '新しく作る', 'そのまま置く', '変えて置く')),
  command TEXT CONSTRAINT setup_command_text CHECK (length(trim(command, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  path TEXT CONSTRAINT setup_path_text CHECK (length(trim(path, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  content TEXT,
  source_path TEXT CONSTRAINT setup_source_text CHECK (length(trim(source_path, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  for_input TEXT,
  CONSTRAINT setup_command CHECK ((kind = 'コマンド') = (command IS NOT NULL)),
  CONSTRAINT setup_path CHECK ((kind = 'コマンド') = (path IS NULL)),
  CONSTRAINT setup_new_content CHECK ((kind = '新しく作る') = (content IS NOT NULL)),
  CONSTRAINT setup_source CHECK ((kind IN ('そのまま置く', '変えて置く')) = (source_path IS NOT NULL)),
  CONSTRAINT setup_skill_place CHECK (path IS NULL OR instr('/' || path, '/' || skill || '/') = 0 OR path GLOB 'skills/' || skill || '/*'),
  PRIMARY KEY (skill, setup_name, seq),
  UNIQUE (skill, setup_name, seq, kind),
  UNIQUE (skill, setup_name, path),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT setup_item_setup_fk FOREIGN KEY (skill, setup_name) REFERENCES test_setup(skill, setup_name) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT setup_input_fk FOREIGN KEY (skill, for_input) REFERENCES skill_input(skill, name) ON UPDATE CASCADE,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (content IS NULL OR length(trim(content)) > 0)
) STRICT, WITHOUT ROWID;

-- 「変えて置く」ファイルの書き換え。1 行が、前の文と後の文の 1 組。
CREATE TABLE test_setup_edit (
  skill TEXT NOT NULL,
  setup_name TEXT NOT NULL,
  seq INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT '変えて置く' CONSTRAINT edit_only_changed CHECK (kind = '変えて置く'),
  edit_seq INTEGER NOT NULL,
  before_text TEXT NOT NULL CONSTRAINT edit_before_text CHECK (length(trim(before_text, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  after_text TEXT NOT NULL,
  CONSTRAINT edit_differs CHECK (before_text <> after_text),
  PRIMARY KEY (skill, setup_name, seq, edit_seq),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT edit_item_fk FOREIGN KEY (skill, setup_name, seq, kind) REFERENCES test_setup_item(skill, setup_name, seq, kind) ON UPDATE CASCADE ON DELETE CASCADE,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (after_text IS NULL OR length(trim(after_text)) > 0)
) STRICT, WITHOUT ROWID;

-- テストケース。1 行が 1 件(見る観点と、確かめる方法と、種類)。
CREATE TABLE test_case (
  skill TEXT NOT NULL,
  case_no INTEGER NOT NULL CONSTRAINT case_no_positive CHECK (case_no > 0),
  viewpoint_n INTEGER NOT NULL,
  viewpoint_applied INTEGER NOT NULL DEFAULT 1 CONSTRAINT case_viewpoint_applied CHECK (viewpoint_applied = 1),
  way TEXT NOT NULL CONSTRAINT case_way CHECK (way IN ('スクリプトで確かめる', 'スキルを流して確かめる')),
  kind TEXT NOT NULL CONSTRAINT case_kind CHECK (kind IN ('正常', '異常', '境界', '冪等性', '再現性', '信頼性', 'セキュリティ', '保守性')),
  request TEXT NOT NULL CONSTRAINT case_request_text CHECK (length(trim(request, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  answer TEXT CONSTRAINT case_answer_text CHECK (length(trim(answer, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  runs INTEGER NOT NULL CONSTRAINT case_runs CHECK (runs > 0),
  judge TEXT NOT NULL CONSTRAINT case_judge CHECK (judge IN ('値を比べる', 'AI が読んで判定する')),
  setup_name TEXT,
  script_path TEXT,
  bad_input TEXT CONSTRAINT case_bad_input CHECK (bad_input IN ('ない', '形が違う', '選択肢にない回答')),
  boundary TEXT CONSTRAINT case_boundary CHECK (boundary IN ('0 件', '1 件', '上限')),
  CONSTRAINT case_bad_input_kind CHECK (bad_input IS NULL OR kind = '異常'),
  CONSTRAINT case_boundary_kind CHECK (boundary IS NULL OR kind = '境界'),
  CONSTRAINT case_script_ref CHECK ((way = 'スクリプトで確かめる') = (script_path IS NOT NULL)),
  CONSTRAINT case_script_one_command CHECK (way <> 'スクリプトで確かめる' OR (script_path IS NOT NULL AND instr(request, script_path) > 0 AND instr(request, char(10)) = 0 AND instr(request, '&&') = 0 AND instr(request, ';') = 0 AND instr(request, '|') = 0)),
  CONSTRAINT case_script_plain CHECK (way <> 'スクリプトで確かめる' OR (answer IS NULL AND runs = 1 AND judge = '値を比べる')),
  CONSTRAINT case_twice CHECK (kind NOT IN ('冪等性', '再現性') OR runs = 2),
  PRIMARY KEY (skill, case_no),
  UNIQUE (skill, case_no, way),
  UNIQUE (skill, case_no, way, kind),
  UNIQUE (skill, script_path),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT case_viewpoint_fk FOREIGN KEY (skill, viewpoint_n, viewpoint_applied) REFERENCES test_viewpoint(skill, n, applied) ON UPDATE CASCADE,
  CONSTRAINT case_setup_fk FOREIGN KEY (skill, setup_name) REFERENCES test_setup(skill, setup_name) ON UPDATE CASCADE,
  CONSTRAINT case_script_fk FOREIGN KEY (skill, script_path) REFERENCES test_script(skill, script_path) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;

-- ケースが確かめる要素。1 行が、ケースと要素の組。
CREATE TABLE test_case_element (
  skill TEXT NOT NULL,
  case_no INTEGER NOT NULL,
  element_no TEXT NOT NULL,
  checkable INTEGER NOT NULL DEFAULT 1 CONSTRAINT case_element_checkable CHECK (checkable = 1),
  PRIMARY KEY (skill, case_no, element_no),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT case_element_case_fk FOREIGN KEY (skill, case_no) REFERENCES test_case(skill, case_no) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT case_element_fk FOREIGN KEY (skill, element_no, checkable) REFERENCES test_element(skill, element_no, checkable) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;

-- スキルを流すケースの、期待する結果。1 行が 1 つの結果。
CREATE TABLE test_case_expect (
  skill TEXT NOT NULL,
  case_no INTEGER NOT NULL,
  way TEXT NOT NULL DEFAULT 'スキルを流して確かめる' CONSTRAINT expect_flow_only CHECK (way = 'スキルを流して確かめる'),
  seq INTEGER NOT NULL CONSTRAINT expect_seq CHECK (seq > 0),
  kind TEXT NOT NULL CONSTRAINT expect_kind CHECK (kind IN ('最終出力の行','phase の合格の条件','中止の step','中止の理由','中止までの成果物','聞き直し','性質の期待','そのほか')),
  text TEXT NOT NULL CONSTRAINT expect_text CHECK (length(trim(text, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  output_name TEXT,
  phase_key TEXT,
  cond_seq INTEGER,
  step_key TEXT,
  CONSTRAINT expect_output_ref CHECK ((kind = '最終出力の行') = (output_name IS NOT NULL)),
  CONSTRAINT expect_condition_ref CHECK ((kind = 'phase の合格の条件') = (cond_seq IS NOT NULL) AND (cond_seq IS NULL) = (phase_key IS NULL)),
  CONSTRAINT expect_step_ref CHECK ((kind = '中止の step') = (step_key IS NOT NULL)),
  PRIMARY KEY (skill, case_no, seq),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT expect_case_fk FOREIGN KEY (skill, case_no, way) REFERENCES test_case(skill, case_no, way) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT expect_output_fk FOREIGN KEY (skill, output_name) REFERENCES skill_output(skill, name) ON UPDATE CASCADE,
  CONSTRAINT expect_condition_fk FOREIGN KEY (skill, phase_key, cond_seq) REFERENCES phase_condition(skill, phase_key, seq) ON UPDATE CASCADE,
  CONSTRAINT expect_step_fk FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;

-- 期待の根拠。1 行が、ケースの根拠にした 1 か所(SKILL.md、リファレンス、合格の条件、性質)。
CREATE TABLE test_case_basis (
  skill TEXT NOT NULL,
  case_no INTEGER NOT NULL,
  way TEXT NOT NULL,
  seq INTEGER NOT NULL CONSTRAINT basis_seq CHECK (seq > 0),
  kind TEXT NOT NULL CONSTRAINT basis_kind CHECK (kind IN ('SKILL.md', 'リファレンス', '合格の条件', '性質')),
  ref TEXT NOT NULL CONSTRAINT basis_ref_text CHECK (length(trim(ref, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  phase_key TEXT,
  cond_seq INTEGER,
  CONSTRAINT basis_condition_ref CHECK ((cond_seq IS NULL OR phase_key IS NOT NULL) AND (phase_key IS NULL OR kind = '合格の条件')),
  CONSTRAINT basis_script_no_phase CHECK (way <> 'スクリプトで確かめる' OR kind <> '合格の条件'),
  PRIMARY KEY (skill, case_no, seq),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT basis_case_fk FOREIGN KEY (skill, case_no, way) REFERENCES test_case(skill, case_no, way) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT basis_phase_fk FOREIGN KEY (skill, phase_key) REFERENCES phase(skill, phase_key) ON UPDATE CASCADE,
  CONSTRAINT basis_condition_fk FOREIGN KEY (skill, phase_key, cond_seq) REFERENCES phase_condition(skill, phase_key, seq) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;

-- 数える単位の 1 つの対象を受け持つケース。1 行が、対象とケースの組。
CREATE TABLE test_case_count (
  skill TEXT NOT NULL,
  unit TEXT NOT NULL CONSTRAINT count_unit CHECK (unit IN ('照合のスクリプト','スクリプト','phase','開始時の入力','受け渡す値','行き先','中止の理由','やり直し','道','再現性','過去の不合格')),
  target TEXT NOT NULL CONSTRAINT count_target_text CHECK (length(trim(target, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  case_no INTEGER NOT NULL,
  way TEXT NOT NULL,
  kind TEXT NOT NULL,
  CONSTRAINT count_way CHECK ((unit IN ('照合のスクリプト', 'スクリプト')) = (way = 'スクリプトで確かめる')),
  CONSTRAINT count_normal CHECK (unit NOT IN ('phase', '道') OR kind = '正常'),
  CONSTRAINT count_abnormal CHECK (unit NOT IN ('開始時の入力', '中止の理由') OR kind = '異常'),
  CONSTRAINT count_boundary CHECK (unit <> '受け渡す値' OR kind = '境界'),
  CONSTRAINT count_rerun CHECK (unit <> '再現性' OR kind = '再現性'),
  PRIMARY KEY (skill, unit, target),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT count_case_fk FOREIGN KEY (skill, case_no, way, kind) REFERENCES test_case(skill, case_no, way, kind) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

-- ケースを作らない対象と、その理由。1 行が 1 つの対象。
CREATE TABLE test_count_exempt (
  skill TEXT NOT NULL,
  unit TEXT NOT NULL,
  target TEXT NOT NULL CONSTRAINT exempt_target_text CHECK (length(trim(target, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  reason TEXT NOT NULL CONSTRAINT exempt_reason CHECK (reason IN ('中止の文と同じ操作になる', '正常が通る行き先')),
  CONSTRAINT exempt_unit CHECK ((unit = '開始時の入力' AND reason = '中止の文と同じ操作になる') OR (unit = '行き先' AND reason = '正常が通る行き先')),
  PRIMARY KEY (skill, unit, target),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  -- 文字の列は、空の文字を持たない(「なし」は、NULL で表す)
  CHECK (unit IS NULL OR length(trim(unit)) > 0)
) STRICT, WITHOUT ROWID;

-- シナリオテスト。1 行が、続けて流す 1 本のシナリオ。
CREATE TABLE test_scenario (
  skill TEXT NOT NULL,
  no INTEGER NOT NULL CONSTRAINT scenario_no CHECK (no > 0),
  run_order INTEGER NOT NULL CONSTRAINT scenario_order CHECK (run_order > 0),
  do_run INTEGER NOT NULL CONSTRAINT scenario_do_run CHECK (do_run IN (0, 1)),  -- 1: 流す、0: 流さない
  skip_reason TEXT CONSTRAINT scenario_skip_text CHECK (length(trim(skip_reason, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  stop_step_key TEXT,
  CONSTRAINT scenario_skip_reason CHECK ((do_run = 0) = (skip_reason IS NOT NULL)),
  CONSTRAINT scenario_stop_fk FOREIGN KEY (skill, stop_step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE,
  PRIMARY KEY (skill, no),
  UNIQUE (skill, run_order),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

-- シナリオが受け持つケース。1 行が、シナリオとケースの組。1 件のケースは、1 本のシナリオだけに入る。
CREATE TABLE test_scenario_case (
  skill TEXT NOT NULL,
  no INTEGER NOT NULL,
  case_no INTEGER NOT NULL,
  way TEXT NOT NULL DEFAULT 'スキルを流して確かめる' CONSTRAINT scenario_flow_only CHECK (way = 'スキルを流して確かめる'),
  PRIMARY KEY (skill, no, case_no),
  CONSTRAINT scenario_case_once UNIQUE (skill, case_no),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT scenario_case_scenario_fk FOREIGN KEY (skill, no) REFERENCES test_scenario(skill, no) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT scenario_case_case_fk FOREIGN KEY (skill, case_no, way) REFERENCES test_case(skill, case_no, way) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;

-- シナリオが通る phase。1 行が、シナリオと phase の組。
CREATE TABLE test_scenario_phase (
  skill TEXT NOT NULL,
  no INTEGER NOT NULL,
  phase_key TEXT NOT NULL,
  PRIMARY KEY (skill, no, phase_key),
  FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT scenario_phase_scenario_fk FOREIGN KEY (skill, no) REFERENCES test_scenario(skill, no) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT scenario_phase_fk FOREIGN KEY (skill, phase_key) REFERENCES phase(skill, phase_key) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;

-- テストの 1 回の実行。1 行が、スキルと実行した日時の組。
CREATE TABLE test_run (
  skill TEXT NOT NULL,
  ran_at TEXT NOT NULL CONSTRAINT run_at_text CHECK (length(trim(ran_at, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  closed INTEGER NOT NULL DEFAULT 0 CONSTRAINT run_closed CHECK (closed IN (0, 1)),
  whole_scope INTEGER NOT NULL DEFAULT 1 CONSTRAINT run_whole_scope CHECK (whole_scope IN (0, 1)),  -- 1: 「流す」シナリオの全部を流した回、0: 一部だけの流し直し
  PRIMARY KEY (skill, ran_at),
  CONSTRAINT run_plan_fk FOREIGN KEY (skill) REFERENCES test_plan(skill) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;

-- 判定者ごとの判定。1 行が、1 回の実行の 1 件のケースに、1 人の判定者が付けた合否。
CREATE TABLE test_verdict (
  skill TEXT NOT NULL,
  ran_at TEXT NOT NULL,
  case_no INTEGER NOT NULL,
  judge_id TEXT NOT NULL CONSTRAINT verdict_judge_text CHECK (length(trim(judge_id, ' ' || char(9) || char(10) || char(13) || '　')) > 0),
  verdict TEXT NOT NULL CONSTRAINT verdict_value CHECK (verdict IN ('合格', '不合格')),
  CONSTRAINT verdict_one_per_judge PRIMARY KEY (skill, ran_at, case_no, judge_id),
  CONSTRAINT verdict_run_fk FOREIGN KEY (skill, ran_at) REFERENCES test_run(skill, ran_at) ON UPDATE CASCADE,
  CONSTRAINT verdict_case_fk FOREIGN KEY (skill, case_no) REFERENCES test_case(skill, case_no) ON UPDATE CASCADE
) STRICT, WITHOUT ROWID;


-- スキルの 1 つの物に、対象の行は 1 つ
CREATE UNIQUE INDEX element_one_input ON test_element(skill, input_name) WHERE input_name IS NOT NULL;
CREATE UNIQUE INDEX element_one_output ON test_element(skill, output_name) WHERE output_name IS NOT NULL;
CREATE UNIQUE INDEX element_one_condition ON test_element(skill, phase_key, cond_seq) WHERE cond_seq IS NOT NULL;


-- 規則 10-1 の数える単位。ここに出る 1 行につき、test_case_count か test_count_exempt の行が要る。
CREATE VIEW test_unit_target AS
SELECT skill, script_kind AS unit, script_path AS target FROM test_script
UNION ALL SELECT h.skill, 'phase', h.phase_key FROM phase h JOIN test_plan p ON p.skill = h.skill WHERE h.seq > 1 AND h.seq < (SELECT max(seq) FROM phase x WHERE x.skill = h.skill)
UNION ALL SELECT skill, CASE kind WHEN '入力' THEN '開始時の入力' WHEN '渡す値' THEN '受け渡す値' WHEN '中止' THEN '中止の理由' WHEN 'やり直し' THEN 'やり直し' ELSE '行き先' END, element_no FROM test_element WHERE checkable = 1 AND kind IN ('入力', '渡す値', '分岐', '選択肢', '中止', 'やり直し')
UNION ALL SELECT skill, '再現性', element_no FROM test_element WHERE checkable = 1 AND same_on_rerun = 1
UNION ALL SELECT k.skill, '過去の不合格', k.ran_at || ' ' || k.case_no FROM sf_check_problem k JOIN test_plan p ON p.skill = k.skill WHERE k.kind = 'テスト' AND k.result IN ('不合格', '判定できない');

-- 章 7 の表 2
CREATE VIEW test_count_table AS
SELECT u.skill, u.unit, count(*) - count(e.target) AS required, count(c.case_no) AS made
FROM test_unit_target u LEFT JOIN test_count_exempt e USING (skill, unit, target) LEFT JOIN test_case_count c USING (skill, unit, target) GROUP BY u.skill, u.unit;

-- 章 7 の結論
CREATE VIEW test_coverage AS
SELECT e.skill, count(*) AS elements,
  sum(e.checkable AND EXISTS (SELECT 1 FROM test_case_element c WHERE c.skill = e.skill AND c.element_no = e.element_no)) AS with_case,
  sum(NOT e.checkable) AS uncheckable,
  sum(e.checkable AND NOT EXISTS (SELECT 1 FROM test_case_element c WHERE c.skill = e.skill AND c.element_no = e.element_no)) AS missing
FROM test_element e GROUP BY e.skill;

-- 章 7 の表 1
CREATE VIEW test_coverage_matrix AS
SELECT p.skill, g.name AS category, k.kind,
  coalesce((SELECT 'ケース ' || nullif(count(DISTINCT c.case_no), 0) || ' 件' FROM test_viewpoint v JOIN test_case c ON c.skill = v.skill AND c.viewpoint_n = v.n JOIN test_case_element ce ON ce.skill = c.skill AND ce.case_no = c.case_no JOIN test_element e ON e.skill = ce.skill AND e.element_no = ce.element_no WHERE v.skill = p.skill AND v.category = g.name AND e.kind = k.kind),
    CASE WHEN EXISTS (SELECT 1 FROM test_element e WHERE e.skill = p.skill AND e.kind = k.kind AND NOT e.checkable) THEN '作れない' ELSE '該当なし' END) AS cell
FROM test_plan p, test_category g, (SELECT DISTINCT skill, kind FROM test_element) k WHERE k.skill = p.skill;

-- 判定の記録の合否(多数の判定)
CREATE VIEW test_result AS
SELECT skill, ran_at, case_no, CASE WHEN sum(verdict = '合格') > sum(verdict = '不合格') THEN '合格' WHEN sum(verdict = '合格') < sum(verdict = '不合格') THEN '不合格' ELSE '同数' END AS result
FROM test_verdict GROUP BY skill, ran_at, case_no;

-- 行の集まりの条件の違反。1 行でもあると、確定できない。
CREATE VIEW test_violation AS
SELECT '流すケースに期待する結果がない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT c.skill, c.case_no AS target FROM test_case c WHERE c.way = 'スキルを流して確かめる' AND NOT EXISTS (SELECT 1 FROM test_case_expect x WHERE x.skill = c.skill AND x.case_no = c.case_no AND 1))
UNION ALL
SELECT '期待の根拠が 1 つでない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT c.skill, c.case_no AS target FROM test_case c WHERE (SELECT count(*) FROM test_case_basis x WHERE x.skill = c.skill AND x.case_no = c.case_no) <> 1)
UNION ALL
SELECT '合格の条件の根拠が条件の行を指していない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT c.skill, c.case_no AS target FROM test_case c WHERE EXISTS (SELECT 1 FROM test_case_basis x WHERE x.skill = c.skill AND x.case_no = c.case_no AND x.kind = '合格の条件' AND x.cond_seq IS NULL))
UNION ALL
SELECT '正常の流すケースに最終出力の行がない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT c.skill, c.case_no AS target FROM test_case c WHERE c.way = 'スキルを流して確かめる' AND c.kind = '正常' AND NOT EXISTS (SELECT 1 FROM test_case_expect x WHERE x.skill = c.skill AND x.case_no = c.case_no AND x.kind = '最終出力の行') AND NOT EXISTS (SELECT 1 FROM test_case_expect x WHERE x.skill = c.skill AND x.case_no = c.case_no AND x.kind = '中止の step'))
UNION ALL
SELECT '正常の流すケースに phase の合格の条件がない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT c.skill, c.case_no AS target FROM test_case c WHERE c.way = 'スキルを流して確かめる' AND c.kind = '正常' AND NOT EXISTS (SELECT 1 FROM test_case_expect x WHERE x.skill = c.skill AND x.case_no = c.case_no AND x.kind = 'phase の合格の条件') AND NOT EXISTS (SELECT 1 FROM test_case_expect x WHERE x.skill = c.skill AND x.case_no = c.case_no AND x.kind = '中止の step'))
UNION ALL
SELECT '中止のケースに step、理由、成果物の 3 つがない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT c.skill, c.case_no AS target FROM test_case c WHERE EXISTS (SELECT 1 FROM test_case_expect x WHERE x.skill = c.skill AND x.case_no = c.case_no AND x.kind IN ('中止の step', '中止の理由', '中止までの成果物')) AND (SELECT count(DISTINCT x.kind) FROM test_case_expect x WHERE x.skill = c.skill AND x.case_no = c.case_no AND x.kind IN ('中止の step', '中止の理由', '中止までの成果物')) < 3)
UNION ALL
SELECT '異常のケースに操作の種類がない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT c.skill, c.case_no AS target FROM test_case c WHERE c.kind = '異常' AND c.bad_input IS NULL)
UNION ALL
SELECT '異常のケースに中止の表示か聞き直しがない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT c.skill, c.case_no AS target FROM test_case c WHERE c.kind = '異常' AND c.way = 'スキルを流して確かめる' AND NOT EXISTS (SELECT 1 FROM test_case_expect x WHERE x.skill = c.skill AND x.case_no = c.case_no AND x.kind IN ('中止の step', '聞き直し')))
UNION ALL
SELECT '境界のケースに件数がない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT c.skill, c.case_no AS target FROM test_case c WHERE c.kind = '境界' AND c.boundary IS NULL)
UNION ALL
SELECT '性質のケースに性質の期待がない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT c.skill, c.case_no AS target FROM test_case c WHERE c.kind IN ('冪等性', '再現性', '信頼性', 'セキュリティ', '保守性') AND c.way = 'スキルを流して確かめる' AND NOT EXISTS (SELECT 1 FROM test_case_expect x WHERE x.skill = c.skill AND x.case_no = c.case_no AND x.kind = '性質の期待'))
UNION ALL
SELECT '入力のファイルを前提の状況に置いていない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT c.skill, c.case_no AS target FROM test_case c WHERE c.way = 'スキルを流して確かめる' AND c.kind = '正常' AND EXISTS (SELECT 1 FROM test_case_element ce JOIN test_element e ON e.skill = ce.skill AND e.element_no = ce.element_no JOIN skill_input i ON i.skill = e.skill AND i.name = e.input_name WHERE ce.skill = c.skill AND ce.case_no = c.case_no AND i.kind = '既存のファイル' AND NOT EXISTS (SELECT 1 FROM test_setup_item s WHERE s.skill = c.skill AND s.setup_name = c.setup_name AND s.for_input = i.name AND s.kind <> 'コマンド')))
UNION ALL
SELECT '変えて置くのに変える箇所がない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT i.skill, i.setup_name AS target FROM test_setup_item i WHERE i.kind = '変えて置く' AND NOT EXISTS (SELECT 1 FROM test_setup_edit x WHERE x.skill = i.skill AND x.setup_name = i.setup_name AND x.seq = i.seq))
UNION ALL
SELECT '章が空: 対象' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT p.skill, '' AS target FROM test_plan p WHERE NOT EXISTS (SELECT 1 FROM test_element x WHERE x.skill = p.skill AND 1))
UNION ALL
SELECT '章が空: 観点' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT p.skill, '' AS target FROM test_plan p WHERE NOT EXISTS (SELECT 1 FROM test_viewpoint x WHERE x.skill = p.skill AND 1))
UNION ALL
SELECT '章が空: ケース' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT p.skill, '' AS target FROM test_plan p WHERE NOT EXISTS (SELECT 1 FROM test_case x WHERE x.skill = p.skill AND 1))
UNION ALL
SELECT '章が空: 中断する step' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT p.skill, '' AS target FROM test_plan p WHERE NOT EXISTS (SELECT 1 FROM test_stop_step x WHERE x.skill = p.skill AND 1))
UNION ALL
SELECT '章が空: 成果物' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT p.skill, '' AS target FROM test_plan p WHERE NOT EXISTS (SELECT 1 FROM test_output_place x WHERE x.skill = p.skill AND 1))
UNION ALL
SELECT '最初に流すケースがない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT skill, '' AS target FROM test_plan WHERE first_case_no IS NULL)
UNION ALL
SELECT '最初に流すケースが最終出力まで通らない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT p.skill, p.first_case_no AS target FROM test_plan p WHERE p.first_case_no IS NOT NULL AND (NOT EXISTS (SELECT 1 FROM test_case_expect x WHERE x.skill = p.skill AND x.case_no = p.first_case_no AND x.kind = '最終出力の行') OR EXISTS (SELECT 1 FROM test_case_expect x WHERE x.skill = p.skill AND x.case_no = p.first_case_no AND x.kind = '中止の step')))
UNION ALL
SELECT '観点の分類がない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT p.skill, g.name AS target FROM test_plan p, test_category g WHERE NOT EXISTS (SELECT 1 FROM test_viewpoint x WHERE x.skill = p.skill AND x.category = g.name))
UNION ALL
SELECT '観点にケースも理由もない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT p.skill, 'V-' || p.n AS target FROM test_viewpoint p WHERE p.applied = 1 AND NOT EXISTS (SELECT 1 FROM test_case x WHERE x.skill = p.skill AND x.viewpoint_n = p.n))
UNION ALL
SELECT '観点の番号が順でない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT skill, max(n) AS target FROM test_viewpoint GROUP BY skill HAVING max(n) <> count(*))
UNION ALL
SELECT '技法の行がない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT p.skill, t.name AS target FROM test_plan p, test_technique t WHERE NOT EXISTS (SELECT 1 FROM test_technique_row x WHERE x.skill = p.skill AND x.technique = t.name))
UNION ALL
SELECT '使った技法に当てた対象がない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT p.skill, p.technique AS target FROM test_technique_row p WHERE p.used = 1 AND NOT EXISTS (SELECT 1 FROM test_technique_element x WHERE x.skill = p.skill AND x.technique = p.technique))
UNION ALL
SELECT '対象にケースも理由もない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT p.skill, p.element_no AS target FROM test_element p WHERE p.checkable = 1 AND NOT EXISTS (SELECT 1 FROM test_case_element x WHERE x.skill = p.skill AND x.element_no = p.element_no))
UNION ALL
SELECT '入力が対象にない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT i.skill, i.name AS target FROM skill_input i JOIN test_plan p ON p.skill = i.skill WHERE NOT EXISTS (SELECT 1 FROM test_element x WHERE x.skill = p.skill AND x.input_name = i.name))
UNION ALL
SELECT '出力が対象にない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT o.skill, o.name AS target FROM skill_output o JOIN test_plan p ON p.skill = o.skill WHERE NOT EXISTS (SELECT 1 FROM test_element x WHERE x.skill = p.skill AND x.output_name = o.name))
UNION ALL
SELECT '合格の条件が対象にない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT c.skill, c.phase_key || '-' || c.seq AS target FROM phase_condition c JOIN test_plan p ON p.skill = c.skill WHERE NOT EXISTS (SELECT 1 FROM test_element x WHERE x.skill = p.skill AND x.phase_key = c.phase_key AND x.cond_seq = c.seq))
UNION ALL
SELECT '分岐が対象にない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT s.skill, s.step_key AS target FROM step_route_all s JOIN test_plan p ON p.skill = s.skill GROUP BY s.skill, s.step_key HAVING count(*) > (SELECT count(*) FROM test_element x WHERE x.skill = s.skill AND x.step_key = s.step_key AND x.kind = '分岐'))
UNION ALL
SELECT '選択肢が対象にない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT s.skill, s.step_key AS target FROM step_choice_all s JOIN test_plan p ON p.skill = s.skill GROUP BY s.skill, s.step_key HAVING count(*) > (SELECT count(*) FROM test_element x WHERE x.skill = s.skill AND x.step_key = s.step_key AND x.kind = '選択肢'))
UNION ALL
SELECT '中止が対象にない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT s.skill, s.step_key AS target FROM (SELECT skill, step_key FROM step_stop UNION ALL SELECT skill, step_key FROM step_choice_all WHERE target = '中止' UNION ALL SELECT skill, step_key FROM step_route_all WHERE target = '中止') s JOIN test_plan p ON p.skill = s.skill GROUP BY s.skill, s.step_key HAVING count(*) > (SELECT count(*) FROM test_element x WHERE x.skill = s.skill AND x.step_key = s.step_key AND x.kind = '中止'))
UNION ALL
SELECT 'やり直しが対象にない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT s.skill, s.step_key AS target FROM step_retry s JOIN test_plan p ON p.skill = s.skill WHERE NOT EXISTS (SELECT 1 FROM test_element x WHERE x.skill = p.skill AND x.step_key = s.step_key AND x.kind = 'やり直し'))
UNION ALL
SELECT '件数の行のケースが対象を持たない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT n.skill, n.unit || ': ' || n.target AS target FROM test_case_count n JOIN test_case c ON c.skill = n.skill AND c.case_no = n.case_no WHERE CASE
  WHEN n.unit IN ('照合のスクリプト', 'スクリプト') THEN c.script_path IS NOT n.target
  WHEN n.unit = 'phase' THEN NOT EXISTS (SELECT 1 FROM test_case_element ce JOIN test_element e ON e.skill = ce.skill AND e.element_no = ce.element_no WHERE ce.skill = n.skill AND ce.case_no = n.case_no AND e.phase_key = n.target)
  WHEN n.unit IN ('道', '過去の不合格') THEN 0
  ELSE NOT EXISTS (SELECT 1 FROM test_case_element ce WHERE ce.skill = n.skill AND ce.case_no = n.case_no AND ce.element_no = n.target) END)
UNION ALL
SELECT '正常が通る行き先でない免除' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT x.skill, x.target FROM test_count_exempt x WHERE x.reason = '正常が通る行き先' AND NOT EXISTS (SELECT 1 FROM test_case_count n JOIN test_case_element ce ON ce.skill = n.skill AND ce.case_no = n.case_no WHERE n.skill = x.skill AND n.unit = '道' AND ce.element_no = x.target))
UNION ALL
SELECT 'スキルにない対象' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT e.skill, e.element_no AS target FROM test_element e WHERE
  (e.kind = '分岐' AND NOT EXISTS (SELECT 1 FROM step_route_all x WHERE x.skill = e.skill AND x.step_key = e.step_key))
  OR (e.kind = '選択肢' AND NOT EXISTS (SELECT 1 FROM step_choice_all x WHERE x.skill = e.skill AND x.step_key = e.step_key))
  OR (e.kind = 'やり直し' AND NOT EXISTS (SELECT 1 FROM step_retry x WHERE x.skill = e.skill AND x.step_key = e.step_key))
  OR (e.kind = '中止' AND NOT EXISTS (SELECT 1 FROM (SELECT skill, step_key FROM step_stop UNION ALL SELECT skill, step_key FROM step_choice_all WHERE target = '中止' UNION ALL SELECT skill, step_key FROM step_route_all WHERE target = '中止') x WHERE x.skill = e.skill AND x.step_key = e.step_key)))
UNION ALL
SELECT '数える単位にケースがない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT t.skill, t.unit || ': ' || t.target AS target FROM test_unit_target t WHERE NOT EXISTS (SELECT 1 FROM test_case_count x WHERE x.skill = t.skill AND x.unit = t.unit AND x.target = t.target) AND NOT EXISTS (SELECT 1 FROM test_count_exempt x WHERE x.skill = t.skill AND x.unit = t.unit AND x.target = t.target))
UNION ALL
SELECT '数える単位にない行' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT c.skill, c.unit || ': ' || c.target AS target FROM test_case_count c WHERE c.unit <> '道' AND NOT EXISTS (SELECT 1 FROM test_unit_target t WHERE t.skill = c.skill AND t.unit = c.unit AND t.target = c.target))
UNION ALL
SELECT '最終出力まで通る道のケースがない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT p.skill, '' AS target FROM test_plan p WHERE NOT EXISTS (SELECT 1 FROM test_case_count x WHERE x.skill = p.skill AND x.unit = '道'))
UNION ALL
SELECT 'phase の合格の条件を持つケースがない' AS rule, 'ケース' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT h.skill, h.phase_key AS target FROM phase h JOIN test_plan p ON p.skill = h.skill WHERE NOT EXISTS (SELECT 1 FROM test_case_expect x WHERE x.skill = p.skill AND x.phase_key = h.phase_key))
UNION ALL
SELECT '章が空: シナリオ' AS rule, 'シナリオ' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT p.skill, '' AS target FROM test_plan p WHERE NOT EXISTS (SELECT 1 FROM test_scenario x WHERE x.skill = p.skill AND 1))
UNION ALL
SELECT '流すケースがシナリオにない' AS rule, 'シナリオ' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT c.skill, c.case_no AS target FROM test_case c WHERE c.way = 'スキルを流して確かめる' AND NOT EXISTS (SELECT 1 FROM test_scenario_case x WHERE x.skill = c.skill AND x.case_no = c.case_no AND 1))
UNION ALL
SELECT 'シナリオにケースがない' AS rule, 'シナリオ' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT p.skill, 'S' || p.no AS target FROM test_scenario p WHERE NOT EXISTS (SELECT 1 FROM test_scenario_case x WHERE x.skill = p.skill AND x.no = p.no))
UNION ALL
SELECT 'シナリオのケースの操作が違う' AS rule, 'シナリオ' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT s.skill, 'S' || s.no AS target FROM test_scenario_case s JOIN test_case c ON c.skill = s.skill AND c.case_no = s.case_no GROUP BY s.skill, s.no HAVING count(DISTINCT coalesce(c.setup_name, '')) > 1 OR count(DISTINCT c.request) > 1 OR count(DISTINCT coalesce(c.answer, '')) > 1 OR count(DISTINCT c.runs) > 1)
UNION ALL
SELECT '最初に流すケースのシナリオが最初でないか中止' AS rule, 'シナリオ' AS stage, skill, CAST(target AS TEXT) AS target FROM (SELECT p.skill, p.first_case_no AS target FROM test_plan p JOIN test_scenario_case sc ON sc.skill = p.skill AND sc.case_no = p.first_case_no JOIN test_scenario s ON s.skill = p.skill AND s.no = sc.no WHERE s.stop_step_key IS NOT NULL OR s.do_run <> 1 OR s.run_order > (SELECT min(run_order) FROM test_scenario x WHERE x.skill = p.skill AND x.do_run = 1));


CREATE TRIGGER test_category_fixed_insert BEFORE INSERT ON test_category
WHEN 1
BEGIN SELECT RAISE(ABORT, 'test_category_fixed_insert: 規約の値の表は変えられない'); END;

CREATE TRIGGER test_category_fixed_update BEFORE UPDATE ON test_category
WHEN 1
BEGIN SELECT RAISE(ABORT, 'test_category_fixed_update: 規約の値の表は変えられない'); END;

CREATE TRIGGER test_category_fixed_delete BEFORE DELETE ON test_category
WHEN 1
BEGIN SELECT RAISE(ABORT, 'test_category_fixed_delete: 規約の値の表は変えられない'); END;

CREATE TRIGGER test_technique_fixed_insert BEFORE INSERT ON test_technique
WHEN 1
BEGIN SELECT RAISE(ABORT, 'test_technique_fixed_insert: 規約の値の表は変えられない'); END;

CREATE TRIGGER test_technique_fixed_update BEFORE UPDATE ON test_technique
WHEN 1
BEGIN SELECT RAISE(ABORT, 'test_technique_fixed_update: 規約の値の表は変えられない'); END;

CREATE TRIGGER test_technique_fixed_delete BEFORE DELETE ON test_technique
WHEN 1
BEGIN SELECT RAISE(ABORT, 'test_technique_fixed_delete: 規約の値の表は変えられない'); END;

CREATE TRIGGER test_stop_step_sealed_insert BEFORE INSERT ON test_stop_step
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_stop_step_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_stop_step_sealed_update BEFORE UPDATE ON test_stop_step
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_stop_step_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_stop_step_sealed_delete BEFORE DELETE ON test_stop_step
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_stop_step_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_output_place_sealed_insert BEFORE INSERT ON test_output_place
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_output_place_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_output_place_sealed_update BEFORE UPDATE ON test_output_place
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_output_place_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_output_place_sealed_delete BEFORE DELETE ON test_output_place
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_output_place_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_element_sealed_insert BEFORE INSERT ON test_element
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_element_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_element_sealed_update BEFORE UPDATE ON test_element
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_element_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_element_sealed_delete BEFORE DELETE ON test_element
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_element_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_script_sealed_insert BEFORE INSERT ON test_script
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_script_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_script_sealed_update BEFORE UPDATE ON test_script
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_script_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_script_sealed_delete BEFORE DELETE ON test_script
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_script_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_viewpoint_sealed_insert BEFORE INSERT ON test_viewpoint
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_viewpoint_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_viewpoint_sealed_update BEFORE UPDATE ON test_viewpoint
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_viewpoint_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_viewpoint_sealed_delete BEFORE DELETE ON test_viewpoint
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_viewpoint_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_viewpoint_element_sealed_insert BEFORE INSERT ON test_viewpoint_element
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_viewpoint_element_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_viewpoint_element_sealed_update BEFORE UPDATE ON test_viewpoint_element
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_viewpoint_element_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_viewpoint_element_sealed_delete BEFORE DELETE ON test_viewpoint_element
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_viewpoint_element_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_technique_row_sealed_insert BEFORE INSERT ON test_technique_row
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_technique_row_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_technique_row_sealed_update BEFORE UPDATE ON test_technique_row
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_technique_row_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_technique_row_sealed_delete BEFORE DELETE ON test_technique_row
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_technique_row_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_technique_element_sealed_insert BEFORE INSERT ON test_technique_element
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_technique_element_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_technique_element_sealed_update BEFORE UPDATE ON test_technique_element
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_technique_element_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_technique_element_sealed_delete BEFORE DELETE ON test_technique_element
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_technique_element_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_viewpoint_technique_sealed_insert BEFORE INSERT ON test_viewpoint_technique
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_viewpoint_technique_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_viewpoint_technique_sealed_update BEFORE UPDATE ON test_viewpoint_technique
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_viewpoint_technique_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_viewpoint_technique_sealed_delete BEFORE DELETE ON test_viewpoint_technique
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_viewpoint_technique_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_setup_sealed_insert BEFORE INSERT ON test_setup
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_setup_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_setup_sealed_update BEFORE UPDATE ON test_setup
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_setup_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_setup_sealed_delete BEFORE DELETE ON test_setup
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_setup_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_setup_item_sealed_insert BEFORE INSERT ON test_setup_item
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_setup_item_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_setup_item_sealed_update BEFORE UPDATE ON test_setup_item
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_setup_item_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_setup_item_sealed_delete BEFORE DELETE ON test_setup_item
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_setup_item_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_setup_edit_sealed_insert BEFORE INSERT ON test_setup_edit
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_setup_edit_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_setup_edit_sealed_update BEFORE UPDATE ON test_setup_edit
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_setup_edit_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_setup_edit_sealed_delete BEFORE DELETE ON test_setup_edit
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_setup_edit_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_case_sealed_insert BEFORE INSERT ON test_case
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_case_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_case_sealed_update BEFORE UPDATE ON test_case
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_case_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_case_sealed_delete BEFORE DELETE ON test_case
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_case_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_case_element_sealed_insert BEFORE INSERT ON test_case_element
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_case_element_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_case_element_sealed_update BEFORE UPDATE ON test_case_element
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_case_element_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_case_element_sealed_delete BEFORE DELETE ON test_case_element
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_case_element_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_case_expect_sealed_insert BEFORE INSERT ON test_case_expect
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_case_expect_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_case_expect_sealed_update BEFORE UPDATE ON test_case_expect
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_case_expect_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_case_expect_sealed_delete BEFORE DELETE ON test_case_expect
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_case_expect_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_case_basis_sealed_insert BEFORE INSERT ON test_case_basis
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_case_basis_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_case_basis_sealed_update BEFORE UPDATE ON test_case_basis
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_case_basis_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_case_basis_sealed_delete BEFORE DELETE ON test_case_basis
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_case_basis_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_case_count_sealed_insert BEFORE INSERT ON test_case_count
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_case_count_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_case_count_sealed_update BEFORE UPDATE ON test_case_count
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_case_count_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_case_count_sealed_delete BEFORE DELETE ON test_case_count
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_case_count_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_count_exempt_sealed_insert BEFORE INSERT ON test_count_exempt
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_count_exempt_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_count_exempt_sealed_update BEFORE UPDATE ON test_count_exempt
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('ケース確定', 'シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_count_exempt_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_count_exempt_sealed_delete BEFORE DELETE ON test_count_exempt
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('ケース確定', 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_count_exempt_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_scenario_sealed_insert BEFORE INSERT ON test_scenario
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_scenario_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_scenario_sealed_update BEFORE UPDATE ON test_scenario
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_scenario_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_scenario_sealed_delete BEFORE DELETE ON test_scenario
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_scenario_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_scenario_case_sealed_insert BEFORE INSERT ON test_scenario_case
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_scenario_case_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_scenario_case_sealed_update BEFORE UPDATE ON test_scenario_case
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_scenario_case_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_scenario_case_sealed_delete BEFORE DELETE ON test_scenario_case
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_scenario_case_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_scenario_phase_sealed_insert BEFORE INSERT ON test_scenario_phase
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_scenario_phase_sealed_insert: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_scenario_phase_sealed_update BEFORE UPDATE ON test_scenario_phase
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('シナリオ確定')) OR EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status IN ('シナリオ確定')))
BEGIN SELECT RAISE(ABORT, 'test_scenario_phase_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_scenario_phase_sealed_delete BEFORE DELETE ON test_scenario_phase
WHEN EXISTS (SELECT 1 FROM test_plan WHERE skill = OLD.skill AND status IN ('シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'test_scenario_phase_sealed_delete: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER test_plan_no_replace_insert BEFORE INSERT ON test_plan
WHEN EXISTS (SELECT 1 FROM test_plan x WHERE x.skill = NEW.skill)
  OR EXISTS (SELECT 1 FROM test_plan x WHERE x.path = NEW.path)
BEGIN SELECT RAISE(ABORT, 'test_plan_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_plan_no_replace_update BEFORE UPDATE ON test_plan
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill) AND EXISTS (SELECT 1 FROM test_plan x WHERE x.skill = NEW.skill AND NOT (x.skill IS OLD.skill)))
  OR ((NEW.path IS NOT OLD.path) AND EXISTS (SELECT 1 FROM test_plan x WHERE x.path = NEW.path AND NOT (x.skill IS OLD.skill))))
BEGIN SELECT RAISE(ABORT, 'test_plan_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_stop_step_no_replace_insert BEFORE INSERT ON test_stop_step
WHEN EXISTS (SELECT 1 FROM test_stop_step x WHERE x.skill = NEW.skill AND x.step_key = NEW.step_key)
BEGIN SELECT RAISE(ABORT, 'test_stop_step_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_stop_step_no_replace_update BEFORE UPDATE ON test_stop_step
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.step_key IS NOT OLD.step_key) AND EXISTS (SELECT 1 FROM test_stop_step x WHERE x.skill = NEW.skill AND x.step_key = NEW.step_key AND NOT (x.skill IS OLD.skill AND x.step_key IS OLD.step_key))))
BEGIN SELECT RAISE(ABORT, 'test_stop_step_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_output_place_no_replace_insert BEFORE INSERT ON test_output_place
WHEN EXISTS (SELECT 1 FROM test_output_place x WHERE x.skill = NEW.skill AND x.output_name = NEW.output_name)
BEGIN SELECT RAISE(ABORT, 'test_output_place_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_output_place_no_replace_update BEFORE UPDATE ON test_output_place
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.output_name IS NOT OLD.output_name) AND EXISTS (SELECT 1 FROM test_output_place x WHERE x.skill = NEW.skill AND x.output_name = NEW.output_name AND NOT (x.skill IS OLD.skill AND x.output_name IS OLD.output_name))))
BEGIN SELECT RAISE(ABORT, 'test_output_place_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_element_no_replace_insert BEFORE INSERT ON test_element
WHEN EXISTS (SELECT 1 FROM test_element x WHERE x.skill = NEW.skill AND x.seq = NEW.seq)
  OR EXISTS (SELECT 1 FROM test_element x WHERE x.skill = NEW.skill AND x.element_no = NEW.element_no)
  OR EXISTS (SELECT 1 FROM test_element x WHERE x.skill = NEW.skill AND x.element_no = NEW.element_no AND x.checkable = NEW.checkable)
  OR EXISTS (SELECT 1 FROM test_element x WHERE x.skill = NEW.skill AND x.input_name = NEW.input_name)
  OR EXISTS (SELECT 1 FROM test_element x WHERE x.skill = NEW.skill AND x.output_name = NEW.output_name)
  OR EXISTS (SELECT 1 FROM test_element x WHERE x.skill = NEW.skill AND x.phase_key = NEW.phase_key AND x.cond_seq = NEW.cond_seq)
BEGIN SELECT RAISE(ABORT, 'test_element_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_element_no_replace_update BEFORE UPDATE ON test_element
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.seq IS NOT OLD.seq) AND EXISTS (SELECT 1 FROM test_element x WHERE x.skill = NEW.skill AND x.seq = NEW.seq AND NOT (x.skill IS OLD.skill AND x.element_no IS OLD.element_no)))
  OR ((NEW.skill IS NOT OLD.skill OR NEW.element_no IS NOT OLD.element_no) AND EXISTS (SELECT 1 FROM test_element x WHERE x.skill = NEW.skill AND x.element_no = NEW.element_no AND NOT (x.skill IS OLD.skill AND x.element_no IS OLD.element_no)))
  OR ((NEW.skill IS NOT OLD.skill OR NEW.element_no IS NOT OLD.element_no OR NEW.checkable IS NOT OLD.checkable) AND EXISTS (SELECT 1 FROM test_element x WHERE x.skill = NEW.skill AND x.element_no = NEW.element_no AND x.checkable = NEW.checkable AND NOT (x.skill IS OLD.skill AND x.element_no IS OLD.element_no)))
  OR ((NEW.skill IS NOT OLD.skill OR NEW.input_name IS NOT OLD.input_name) AND EXISTS (SELECT 1 FROM test_element x WHERE x.skill = NEW.skill AND x.input_name = NEW.input_name AND NOT (x.skill IS OLD.skill AND x.element_no IS OLD.element_no)))
  OR ((NEW.skill IS NOT OLD.skill OR NEW.output_name IS NOT OLD.output_name) AND EXISTS (SELECT 1 FROM test_element x WHERE x.skill = NEW.skill AND x.output_name = NEW.output_name AND NOT (x.skill IS OLD.skill AND x.element_no IS OLD.element_no)))
  OR ((NEW.skill IS NOT OLD.skill OR NEW.phase_key IS NOT OLD.phase_key OR NEW.cond_seq IS NOT OLD.cond_seq) AND EXISTS (SELECT 1 FROM test_element x WHERE x.skill = NEW.skill AND x.phase_key = NEW.phase_key AND x.cond_seq = NEW.cond_seq AND NOT (x.skill IS OLD.skill AND x.element_no IS OLD.element_no))))
BEGIN SELECT RAISE(ABORT, 'test_element_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_script_no_replace_insert BEFORE INSERT ON test_script
WHEN EXISTS (SELECT 1 FROM test_script x WHERE x.skill = NEW.skill AND x.tested_path = NEW.tested_path)
  OR EXISTS (SELECT 1 FROM test_script x WHERE x.skill = NEW.skill AND x.script_path = NEW.script_path)
BEGIN SELECT RAISE(ABORT, 'test_script_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_script_no_replace_update BEFORE UPDATE ON test_script
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.tested_path IS NOT OLD.tested_path) AND EXISTS (SELECT 1 FROM test_script x WHERE x.skill = NEW.skill AND x.tested_path = NEW.tested_path AND NOT (x.skill IS OLD.skill AND x.script_path IS OLD.script_path)))
  OR ((NEW.skill IS NOT OLD.skill OR NEW.script_path IS NOT OLD.script_path) AND EXISTS (SELECT 1 FROM test_script x WHERE x.skill = NEW.skill AND x.script_path = NEW.script_path AND NOT (x.skill IS OLD.skill AND x.script_path IS OLD.script_path))))
BEGIN SELECT RAISE(ABORT, 'test_script_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_viewpoint_no_replace_insert BEFORE INSERT ON test_viewpoint
WHEN EXISTS (SELECT 1 FROM test_viewpoint x WHERE x.skill = NEW.skill AND x.n = NEW.n)
  OR EXISTS (SELECT 1 FROM test_viewpoint x WHERE x.skill = NEW.skill AND x.n = NEW.n AND x.applied = NEW.applied)
BEGIN SELECT RAISE(ABORT, 'test_viewpoint_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_viewpoint_no_replace_update BEFORE UPDATE ON test_viewpoint
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.n IS NOT OLD.n) AND EXISTS (SELECT 1 FROM test_viewpoint x WHERE x.skill = NEW.skill AND x.n = NEW.n AND NOT (x.skill IS OLD.skill AND x.n IS OLD.n)))
  OR ((NEW.skill IS NOT OLD.skill OR NEW.n IS NOT OLD.n OR NEW.applied IS NOT OLD.applied) AND EXISTS (SELECT 1 FROM test_viewpoint x WHERE x.skill = NEW.skill AND x.n = NEW.n AND x.applied = NEW.applied AND NOT (x.skill IS OLD.skill AND x.n IS OLD.n))))
BEGIN SELECT RAISE(ABORT, 'test_viewpoint_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_viewpoint_element_no_replace_insert BEFORE INSERT ON test_viewpoint_element
WHEN EXISTS (SELECT 1 FROM test_viewpoint_element x WHERE x.skill = NEW.skill AND x.n = NEW.n AND x.element_no = NEW.element_no)
BEGIN SELECT RAISE(ABORT, 'test_viewpoint_element_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_viewpoint_element_no_replace_update BEFORE UPDATE ON test_viewpoint_element
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.n IS NOT OLD.n OR NEW.element_no IS NOT OLD.element_no) AND EXISTS (SELECT 1 FROM test_viewpoint_element x WHERE x.skill = NEW.skill AND x.n = NEW.n AND x.element_no = NEW.element_no AND NOT (x.skill IS OLD.skill AND x.n IS OLD.n AND x.element_no IS OLD.element_no))))
BEGIN SELECT RAISE(ABORT, 'test_viewpoint_element_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_technique_row_no_replace_insert BEFORE INSERT ON test_technique_row
WHEN EXISTS (SELECT 1 FROM test_technique_row x WHERE x.skill = NEW.skill AND x.technique = NEW.technique)
  OR EXISTS (SELECT 1 FROM test_technique_row x WHERE x.skill = NEW.skill AND x.technique = NEW.technique AND x.used = NEW.used)
BEGIN SELECT RAISE(ABORT, 'test_technique_row_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_technique_row_no_replace_update BEFORE UPDATE ON test_technique_row
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.technique IS NOT OLD.technique) AND EXISTS (SELECT 1 FROM test_technique_row x WHERE x.skill = NEW.skill AND x.technique = NEW.technique AND NOT (x.skill IS OLD.skill AND x.technique IS OLD.technique)))
  OR ((NEW.skill IS NOT OLD.skill OR NEW.technique IS NOT OLD.technique OR NEW.used IS NOT OLD.used) AND EXISTS (SELECT 1 FROM test_technique_row x WHERE x.skill = NEW.skill AND x.technique = NEW.technique AND x.used = NEW.used AND NOT (x.skill IS OLD.skill AND x.technique IS OLD.technique))))
BEGIN SELECT RAISE(ABORT, 'test_technique_row_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_technique_element_no_replace_insert BEFORE INSERT ON test_technique_element
WHEN EXISTS (SELECT 1 FROM test_technique_element x WHERE x.skill = NEW.skill AND x.technique = NEW.technique AND x.element_no = NEW.element_no)
BEGIN SELECT RAISE(ABORT, 'test_technique_element_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_technique_element_no_replace_update BEFORE UPDATE ON test_technique_element
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.technique IS NOT OLD.technique OR NEW.element_no IS NOT OLD.element_no) AND EXISTS (SELECT 1 FROM test_technique_element x WHERE x.skill = NEW.skill AND x.technique = NEW.technique AND x.element_no = NEW.element_no AND NOT (x.skill IS OLD.skill AND x.technique IS OLD.technique AND x.element_no IS OLD.element_no))))
BEGIN SELECT RAISE(ABORT, 'test_technique_element_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_viewpoint_technique_no_replace_insert BEFORE INSERT ON test_viewpoint_technique
WHEN EXISTS (SELECT 1 FROM test_viewpoint_technique x WHERE x.skill = NEW.skill AND x.n = NEW.n AND x.technique = NEW.technique)
BEGIN SELECT RAISE(ABORT, 'test_viewpoint_technique_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_viewpoint_technique_no_replace_update BEFORE UPDATE ON test_viewpoint_technique
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.n IS NOT OLD.n OR NEW.technique IS NOT OLD.technique) AND EXISTS (SELECT 1 FROM test_viewpoint_technique x WHERE x.skill = NEW.skill AND x.n = NEW.n AND x.technique = NEW.technique AND NOT (x.skill IS OLD.skill AND x.n IS OLD.n AND x.technique IS OLD.technique))))
BEGIN SELECT RAISE(ABORT, 'test_viewpoint_technique_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_setup_no_replace_insert BEFORE INSERT ON test_setup
WHEN EXISTS (SELECT 1 FROM test_setup x WHERE x.skill = NEW.skill AND x.seq = NEW.seq)
  OR EXISTS (SELECT 1 FROM test_setup x WHERE x.skill = NEW.skill AND x.setup_name = NEW.setup_name)
BEGIN SELECT RAISE(ABORT, 'test_setup_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_setup_no_replace_update BEFORE UPDATE ON test_setup
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.seq IS NOT OLD.seq) AND EXISTS (SELECT 1 FROM test_setup x WHERE x.skill = NEW.skill AND x.seq = NEW.seq AND NOT (x.skill IS OLD.skill AND x.setup_name IS OLD.setup_name)))
  OR ((NEW.skill IS NOT OLD.skill OR NEW.setup_name IS NOT OLD.setup_name) AND EXISTS (SELECT 1 FROM test_setup x WHERE x.skill = NEW.skill AND x.setup_name = NEW.setup_name AND NOT (x.skill IS OLD.skill AND x.setup_name IS OLD.setup_name))))
BEGIN SELECT RAISE(ABORT, 'test_setup_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_setup_item_no_replace_insert BEFORE INSERT ON test_setup_item
WHEN EXISTS (SELECT 1 FROM test_setup_item x WHERE x.skill = NEW.skill AND x.setup_name = NEW.setup_name AND x.seq = NEW.seq)
  OR EXISTS (SELECT 1 FROM test_setup_item x WHERE x.skill = NEW.skill AND x.setup_name = NEW.setup_name AND x.seq = NEW.seq AND x.kind = NEW.kind)
  OR EXISTS (SELECT 1 FROM test_setup_item x WHERE x.skill = NEW.skill AND x.setup_name = NEW.setup_name AND x.path = NEW.path)
BEGIN SELECT RAISE(ABORT, 'test_setup_item_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_setup_item_no_replace_update BEFORE UPDATE ON test_setup_item
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.setup_name IS NOT OLD.setup_name OR NEW.seq IS NOT OLD.seq) AND EXISTS (SELECT 1 FROM test_setup_item x WHERE x.skill = NEW.skill AND x.setup_name = NEW.setup_name AND x.seq = NEW.seq AND NOT (x.skill IS OLD.skill AND x.setup_name IS OLD.setup_name AND x.seq IS OLD.seq)))
  OR ((NEW.skill IS NOT OLD.skill OR NEW.setup_name IS NOT OLD.setup_name OR NEW.seq IS NOT OLD.seq OR NEW.kind IS NOT OLD.kind) AND EXISTS (SELECT 1 FROM test_setup_item x WHERE x.skill = NEW.skill AND x.setup_name = NEW.setup_name AND x.seq = NEW.seq AND x.kind = NEW.kind AND NOT (x.skill IS OLD.skill AND x.setup_name IS OLD.setup_name AND x.seq IS OLD.seq)))
  OR ((NEW.skill IS NOT OLD.skill OR NEW.setup_name IS NOT OLD.setup_name OR NEW.path IS NOT OLD.path) AND EXISTS (SELECT 1 FROM test_setup_item x WHERE x.skill = NEW.skill AND x.setup_name = NEW.setup_name AND x.path = NEW.path AND NOT (x.skill IS OLD.skill AND x.setup_name IS OLD.setup_name AND x.seq IS OLD.seq))))
BEGIN SELECT RAISE(ABORT, 'test_setup_item_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_setup_edit_no_replace_insert BEFORE INSERT ON test_setup_edit
WHEN EXISTS (SELECT 1 FROM test_setup_edit x WHERE x.skill = NEW.skill AND x.setup_name = NEW.setup_name AND x.seq = NEW.seq AND x.edit_seq = NEW.edit_seq)
BEGIN SELECT RAISE(ABORT, 'test_setup_edit_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_setup_edit_no_replace_update BEFORE UPDATE ON test_setup_edit
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.setup_name IS NOT OLD.setup_name OR NEW.seq IS NOT OLD.seq OR NEW.edit_seq IS NOT OLD.edit_seq) AND EXISTS (SELECT 1 FROM test_setup_edit x WHERE x.skill = NEW.skill AND x.setup_name = NEW.setup_name AND x.seq = NEW.seq AND x.edit_seq = NEW.edit_seq AND NOT (x.skill IS OLD.skill AND x.setup_name IS OLD.setup_name AND x.seq IS OLD.seq AND x.edit_seq IS OLD.edit_seq))))
BEGIN SELECT RAISE(ABORT, 'test_setup_edit_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_case_no_replace_insert BEFORE INSERT ON test_case
WHEN EXISTS (SELECT 1 FROM test_case x WHERE x.skill = NEW.skill AND x.case_no = NEW.case_no)
  OR EXISTS (SELECT 1 FROM test_case x WHERE x.skill = NEW.skill AND x.case_no = NEW.case_no AND x.way = NEW.way)
  OR EXISTS (SELECT 1 FROM test_case x WHERE x.skill = NEW.skill AND x.case_no = NEW.case_no AND x.way = NEW.way AND x.kind = NEW.kind)
  OR EXISTS (SELECT 1 FROM test_case x WHERE x.skill = NEW.skill AND x.script_path = NEW.script_path)
BEGIN SELECT RAISE(ABORT, 'test_case_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_case_no_replace_update BEFORE UPDATE ON test_case
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.case_no IS NOT OLD.case_no) AND EXISTS (SELECT 1 FROM test_case x WHERE x.skill = NEW.skill AND x.case_no = NEW.case_no AND NOT (x.skill IS OLD.skill AND x.case_no IS OLD.case_no)))
  OR ((NEW.skill IS NOT OLD.skill OR NEW.case_no IS NOT OLD.case_no OR NEW.way IS NOT OLD.way) AND EXISTS (SELECT 1 FROM test_case x WHERE x.skill = NEW.skill AND x.case_no = NEW.case_no AND x.way = NEW.way AND NOT (x.skill IS OLD.skill AND x.case_no IS OLD.case_no)))
  OR ((NEW.skill IS NOT OLD.skill OR NEW.case_no IS NOT OLD.case_no OR NEW.way IS NOT OLD.way OR NEW.kind IS NOT OLD.kind) AND EXISTS (SELECT 1 FROM test_case x WHERE x.skill = NEW.skill AND x.case_no = NEW.case_no AND x.way = NEW.way AND x.kind = NEW.kind AND NOT (x.skill IS OLD.skill AND x.case_no IS OLD.case_no)))
  OR ((NEW.skill IS NOT OLD.skill OR NEW.script_path IS NOT OLD.script_path) AND EXISTS (SELECT 1 FROM test_case x WHERE x.skill = NEW.skill AND x.script_path = NEW.script_path AND NOT (x.skill IS OLD.skill AND x.case_no IS OLD.case_no))))
BEGIN SELECT RAISE(ABORT, 'test_case_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_case_element_no_replace_insert BEFORE INSERT ON test_case_element
WHEN EXISTS (SELECT 1 FROM test_case_element x WHERE x.skill = NEW.skill AND x.case_no = NEW.case_no AND x.element_no = NEW.element_no)
BEGIN SELECT RAISE(ABORT, 'test_case_element_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_case_element_no_replace_update BEFORE UPDATE ON test_case_element
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.case_no IS NOT OLD.case_no OR NEW.element_no IS NOT OLD.element_no) AND EXISTS (SELECT 1 FROM test_case_element x WHERE x.skill = NEW.skill AND x.case_no = NEW.case_no AND x.element_no = NEW.element_no AND NOT (x.skill IS OLD.skill AND x.case_no IS OLD.case_no AND x.element_no IS OLD.element_no))))
BEGIN SELECT RAISE(ABORT, 'test_case_element_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_case_expect_no_replace_insert BEFORE INSERT ON test_case_expect
WHEN EXISTS (SELECT 1 FROM test_case_expect x WHERE x.skill = NEW.skill AND x.case_no = NEW.case_no AND x.seq = NEW.seq)
BEGIN SELECT RAISE(ABORT, 'test_case_expect_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_case_expect_no_replace_update BEFORE UPDATE ON test_case_expect
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.case_no IS NOT OLD.case_no OR NEW.seq IS NOT OLD.seq) AND EXISTS (SELECT 1 FROM test_case_expect x WHERE x.skill = NEW.skill AND x.case_no = NEW.case_no AND x.seq = NEW.seq AND NOT (x.skill IS OLD.skill AND x.case_no IS OLD.case_no AND x.seq IS OLD.seq))))
BEGIN SELECT RAISE(ABORT, 'test_case_expect_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_case_basis_no_replace_insert BEFORE INSERT ON test_case_basis
WHEN EXISTS (SELECT 1 FROM test_case_basis x WHERE x.skill = NEW.skill AND x.case_no = NEW.case_no AND x.seq = NEW.seq)
BEGIN SELECT RAISE(ABORT, 'test_case_basis_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_case_basis_no_replace_update BEFORE UPDATE ON test_case_basis
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.case_no IS NOT OLD.case_no OR NEW.seq IS NOT OLD.seq) AND EXISTS (SELECT 1 FROM test_case_basis x WHERE x.skill = NEW.skill AND x.case_no = NEW.case_no AND x.seq = NEW.seq AND NOT (x.skill IS OLD.skill AND x.case_no IS OLD.case_no AND x.seq IS OLD.seq))))
BEGIN SELECT RAISE(ABORT, 'test_case_basis_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_case_count_no_replace_insert BEFORE INSERT ON test_case_count
WHEN EXISTS (SELECT 1 FROM test_case_count x WHERE x.skill = NEW.skill AND x.unit = NEW.unit AND x.target = NEW.target)
BEGIN SELECT RAISE(ABORT, 'test_case_count_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_case_count_no_replace_update BEFORE UPDATE ON test_case_count
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.unit IS NOT OLD.unit OR NEW.target IS NOT OLD.target) AND EXISTS (SELECT 1 FROM test_case_count x WHERE x.skill = NEW.skill AND x.unit = NEW.unit AND x.target = NEW.target AND NOT (x.skill IS OLD.skill AND x.unit IS OLD.unit AND x.target IS OLD.target))))
BEGIN SELECT RAISE(ABORT, 'test_case_count_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_count_exempt_no_replace_insert BEFORE INSERT ON test_count_exempt
WHEN EXISTS (SELECT 1 FROM test_count_exempt x WHERE x.skill = NEW.skill AND x.unit = NEW.unit AND x.target = NEW.target)
BEGIN SELECT RAISE(ABORT, 'test_count_exempt_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_count_exempt_no_replace_update BEFORE UPDATE ON test_count_exempt
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.unit IS NOT OLD.unit OR NEW.target IS NOT OLD.target) AND EXISTS (SELECT 1 FROM test_count_exempt x WHERE x.skill = NEW.skill AND x.unit = NEW.unit AND x.target = NEW.target AND NOT (x.skill IS OLD.skill AND x.unit IS OLD.unit AND x.target IS OLD.target))))
BEGIN SELECT RAISE(ABORT, 'test_count_exempt_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_scenario_no_replace_insert BEFORE INSERT ON test_scenario
WHEN EXISTS (SELECT 1 FROM test_scenario x WHERE x.skill = NEW.skill AND x.no = NEW.no)
  OR EXISTS (SELECT 1 FROM test_scenario x WHERE x.skill = NEW.skill AND x.run_order = NEW.run_order)
BEGIN SELECT RAISE(ABORT, 'test_scenario_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_scenario_no_replace_update BEFORE UPDATE ON test_scenario
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.no IS NOT OLD.no) AND EXISTS (SELECT 1 FROM test_scenario x WHERE x.skill = NEW.skill AND x.no = NEW.no AND NOT (x.skill IS OLD.skill AND x.no IS OLD.no)))
  OR ((NEW.skill IS NOT OLD.skill OR NEW.run_order IS NOT OLD.run_order) AND EXISTS (SELECT 1 FROM test_scenario x WHERE x.skill = NEW.skill AND x.run_order = NEW.run_order AND NOT (x.skill IS OLD.skill AND x.no IS OLD.no))))
BEGIN SELECT RAISE(ABORT, 'test_scenario_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_scenario_case_no_replace_insert BEFORE INSERT ON test_scenario_case
WHEN EXISTS (SELECT 1 FROM test_scenario_case x WHERE x.skill = NEW.skill AND x.no = NEW.no AND x.case_no = NEW.case_no)
  OR EXISTS (SELECT 1 FROM test_scenario_case x WHERE x.skill = NEW.skill AND x.case_no = NEW.case_no)
BEGIN SELECT RAISE(ABORT, 'test_scenario_case_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_scenario_case_no_replace_update BEFORE UPDATE ON test_scenario_case
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.no IS NOT OLD.no OR NEW.case_no IS NOT OLD.case_no) AND EXISTS (SELECT 1 FROM test_scenario_case x WHERE x.skill = NEW.skill AND x.no = NEW.no AND x.case_no = NEW.case_no AND NOT (x.skill IS OLD.skill AND x.no IS OLD.no AND x.case_no IS OLD.case_no)))
  OR ((NEW.skill IS NOT OLD.skill OR NEW.case_no IS NOT OLD.case_no) AND EXISTS (SELECT 1 FROM test_scenario_case x WHERE x.skill = NEW.skill AND x.case_no = NEW.case_no AND NOT (x.skill IS OLD.skill AND x.no IS OLD.no AND x.case_no IS OLD.case_no))))
BEGIN SELECT RAISE(ABORT, 'test_scenario_case_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_scenario_phase_no_replace_insert BEFORE INSERT ON test_scenario_phase
WHEN EXISTS (SELECT 1 FROM test_scenario_phase x WHERE x.skill = NEW.skill AND x.no = NEW.no AND x.phase_key = NEW.phase_key)
BEGIN SELECT RAISE(ABORT, 'test_scenario_phase_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_scenario_phase_no_replace_update BEFORE UPDATE ON test_scenario_phase
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.no IS NOT OLD.no OR NEW.phase_key IS NOT OLD.phase_key) AND EXISTS (SELECT 1 FROM test_scenario_phase x WHERE x.skill = NEW.skill AND x.no = NEW.no AND x.phase_key = NEW.phase_key AND NOT (x.skill IS OLD.skill AND x.no IS OLD.no AND x.phase_key IS OLD.phase_key))))
BEGIN SELECT RAISE(ABORT, 'test_scenario_phase_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_run_no_replace_insert BEFORE INSERT ON test_run
WHEN EXISTS (SELECT 1 FROM test_run x WHERE x.skill = NEW.skill AND x.ran_at = NEW.ran_at)
BEGIN SELECT RAISE(ABORT, 'test_run_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_run_no_replace_update BEFORE UPDATE ON test_run
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.ran_at IS NOT OLD.ran_at) AND EXISTS (SELECT 1 FROM test_run x WHERE x.skill = NEW.skill AND x.ran_at = NEW.ran_at AND NOT (x.skill IS OLD.skill AND x.ran_at IS OLD.ran_at))))
BEGIN SELECT RAISE(ABORT, 'test_run_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_verdict_no_replace_insert BEFORE INSERT ON test_verdict
WHEN EXISTS (SELECT 1 FROM test_verdict x WHERE x.skill = NEW.skill AND x.ran_at = NEW.ran_at AND x.case_no = NEW.case_no AND x.judge_id = NEW.judge_id)
BEGIN SELECT RAISE(ABORT, 'test_verdict_no_replace_insert: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER test_verdict_no_replace_update BEFORE UPDATE ON test_verdict
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (((NEW.skill IS NOT OLD.skill OR NEW.ran_at IS NOT OLD.ran_at OR NEW.case_no IS NOT OLD.case_no OR NEW.judge_id IS NOT OLD.judge_id) AND EXISTS (SELECT 1 FROM test_verdict x WHERE x.skill = NEW.skill AND x.ran_at = NEW.ran_at AND x.case_no = NEW.case_no AND x.judge_id = NEW.judge_id AND NOT (x.skill IS OLD.skill AND x.ran_at IS OLD.ran_at AND x.case_no IS OLD.case_no AND x.judge_id IS OLD.judge_id))))
BEGIN SELECT RAISE(ABORT, 'test_verdict_no_replace_update: 同じキーの行がある(置き換えはできない)'); END;

CREATE TRIGGER plan_starts_draft BEFORE INSERT ON test_plan
WHEN NEW.status <> '下書き'
BEGIN SELECT RAISE(ABORT, 'plan_starts_draft: 計画書は下書きで登録する'); END;

CREATE TRIGGER plan_sealed_update BEFORE UPDATE ON test_plan
WHEN OLD.status <> '下書き' AND NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (NEW.skill, NEW.path, NEW.skill_version, NEW.os, NEW.node_version, NEW.git_version, NEW.work_folder, NEW.checker_folder, NEW.skill_folder, NEW.pass_rule, NEW.resume_rule, NEW.regression_rule, NEW.first_case_no) IS NOT (OLD.skill, OLD.path, OLD.skill_version, OLD.os, OLD.node_version, OLD.git_version, OLD.work_folder, OLD.checker_folder, OLD.skill_folder, OLD.pass_rule, OLD.resume_rule, OLD.regression_rule, OLD.first_case_no)
BEGIN SELECT RAISE(ABORT, 'plan_sealed_update: 確定した計画書は書き換えられない'); END;

CREATE TRIGGER plan_sealed_delete BEFORE DELETE ON test_plan
WHEN OLD.status <> '下書き'
BEGIN SELECT RAISE(ABORT, 'plan_sealed_delete: 確定した計画書は消せない'); END;

CREATE TRIGGER plan_seal_step BEFORE UPDATE OF status ON test_plan
WHEN OLD.status = '下書き' AND NEW.status = 'シナリオ確定'
BEGIN SELECT RAISE(ABORT, 'plan_seal_step: ケース確定のあとにシナリオを確定する'); END;

CREATE TRIGGER plan_seal_case AFTER UPDATE OF status ON test_plan
WHEN NEW.status <> '下書き' AND EXISTS (SELECT 1 FROM test_violation v WHERE v.skill = NEW.skill AND (v.stage = 'ケース' OR NEW.status = 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'plan_seal_case: 違反が残っているので確定できない(test_violation)'); END;

CREATE TRIGGER version_needs_plan_clean BEFORE INSERT ON skill_version
WHEN EXISTS (SELECT 1 FROM test_plan p JOIN test_violation v ON v.skill = p.skill WHERE p.skill = NEW.skill AND p.status <> '下書き' AND (v.stage = 'ケース' OR p.status = 'シナリオ確定'))
BEGIN SELECT RAISE(ABORT, 'version_needs_plan_clean: 確定したテスト計画書が、今のスキルに合っていない'); END;

CREATE TRIGGER run_needs_sealed_plan BEFORE INSERT ON test_run
WHEN NEW.closed <> 0 OR NOT EXISTS (SELECT 1 FROM test_plan WHERE skill = NEW.skill AND status <> '下書き')
BEGIN SELECT RAISE(ABORT, 'run_needs_sealed_plan: 判定の記録は、確定した計画書に、閉じていない状態で作る'); END;

CREATE TRIGGER run_close_needs_majority BEFORE UPDATE OF closed ON test_run
WHEN NEW.closed = 1 AND (NOT EXISTS (SELECT 1 FROM test_verdict v WHERE v.skill = OLD.skill AND v.ran_at = OLD.ran_at)
  OR EXISTS (SELECT 1 FROM test_verdict v JOIN test_case c ON c.skill = v.skill AND c.case_no = v.case_no WHERE v.skill = OLD.skill AND v.ran_at = OLD.ran_at AND c.judge = 'AI が読んで判定する'
    GROUP BY v.case_no HAVING count(*) < 2 OR sum(v.verdict = '合格') = sum(v.verdict = '不合格')))
BEGIN SELECT RAISE(ABORT, 'run_close_needs_majority: 判定が 2 回未満か同数のケースがある'); END;

-- 全部を流した回は、「流す」シナリオのケースの 1 件でも結果が欠けていると、閉じられない(一部だけの流し直しは、whole_scope を 0 で登録する)
CREATE TRIGGER run_close_needs_all BEFORE UPDATE OF closed ON test_run
WHEN NEW.closed = 1 AND OLD.whole_scope = 1 AND EXISTS (SELECT 1 FROM test_scenario s JOIN test_scenario_case c ON c.skill = s.skill AND c.no = s.no WHERE s.skill = OLD.skill AND s.do_run = 1
  AND NOT EXISTS (SELECT 1 FROM test_verdict v WHERE v.skill = OLD.skill AND v.ran_at = OLD.ran_at AND v.case_no = c.case_no))
BEGIN SELECT RAISE(ABORT, 'run_close_needs_all: 「流す」ケースに、結果のないものがある'); END;

-- 動作確認の検査の明細のケースの番号は、確定した計画書のケースの番号と同じ字にする(取り込みと読み直しの間は見ない。計画書がないスキルの検査は、登録の入口が断る)
CREATE TRIGGER check_problem_needs_case BEFORE INSERT ON sf_check_problem
WHEN NEW.kind = 'テスト' AND NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM test_plan p WHERE p.skill = NEW.skill AND p.status <> '下書き')
  AND NOT EXISTS (SELECT 1 FROM test_case c WHERE c.skill = NEW.skill AND CAST(c.case_no AS TEXT) = NEW.case_no)
BEGIN SELECT RAISE(ABORT, 'check_problem_needs_case: テスト計画書にないケースの番号の結果は、登録できない'); END;
-- 動作確認の検査の件数は、確定した計画書のケースの数を超えない(合格したケースは明細を持たないので、件数を、計画書のケースの数と比べる)
CREATE TRIGGER check_count_in_plan BEFORE INSERT ON sf_check
WHEN NEW.kind = 'テスト' AND NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM test_plan p WHERE p.skill = NEW.skill AND p.status <> '下書き')
  AND NEW.passed + NEW.failed + NEW.undecided + NEW.skipped > (SELECT count(*) FROM test_case c WHERE c.skill = NEW.skill)
BEGIN SELECT RAISE(ABORT, 'check_count_in_plan: 合格、不合格、判定できない、未実施の件数の合計が、テスト計画書のケースの数より多い'); END;
-- 全部を流したテストは、「流す」シナリオのケースの全部の結果を持つ
CREATE TRIGGER check_whole_has_all BEFORE INSERT ON sf_check_test
WHEN NEW.whole_scope = 1 AND NOT EXISTS (SELECT 1 FROM legacy_load) AND EXISTS (SELECT 1 FROM test_plan p WHERE p.skill = NEW.skill AND p.status = 'シナリオ確定')
  AND (SELECT k.passed + k.failed + k.undecided FROM sf_check k WHERE k.skill = NEW.skill AND k.ran_at = NEW.ran_at AND k.kind = NEW.kind)
    < (SELECT count(DISTINCT c.case_no) FROM test_scenario s JOIN test_scenario_case c ON c.skill = s.skill AND c.no = s.no WHERE s.skill = NEW.skill AND s.do_run = 1)
BEGIN SELECT RAISE(ABORT, 'check_whole_has_all: 全部を流したテストの件数が、テスト計画書の「流す」ケースの数より少ない'); END;
-- 同じ分の判定の記録(表 test_run)に、多数が不合格のケースがあるテストは、合格にできない
CREATE TRIGGER check_pass_needs_verdicts BEFORE INSERT ON sf_check
WHEN NEW.kind = 'テスト' AND NEW.result = '合格' AND NOT EXISTS (SELECT 1 FROM legacy_load)
  AND EXISTS (SELECT 1 FROM test_verdict v WHERE v.skill = NEW.skill AND v.ran_at IN (NEW.ran_at, substr(NEW.ran_at, 1, 15)) GROUP BY v.ran_at, v.case_no HAVING sum(v.verdict = '不合格') > sum(v.verdict = '合格'))
BEGIN SELECT RAISE(ABORT, 'check_pass_needs_verdicts: 同じ日時の判定の記録に、不合格のケースがあるので、合格にできない'); END;

CREATE TRIGGER run_fixed_update BEFORE UPDATE ON test_run
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) AND (OLD.closed = 1 OR NEW.skill IS NOT OLD.skill OR NEW.ran_at IS NOT OLD.ran_at OR NEW.whole_scope IS NOT OLD.whole_scope)
BEGIN SELECT RAISE(ABORT, 'run_fixed_update: 判定の記録は書き換えられない'); END;

CREATE TRIGGER run_fixed_delete BEFORE DELETE ON test_run
WHEN 1
BEGIN SELECT RAISE(ABORT, 'run_fixed_delete: 判定の記録は消せない'); END;

CREATE TRIGGER verdict_open_only BEFORE INSERT ON test_verdict
WHEN EXISTS (SELECT 1 FROM test_run WHERE skill = NEW.skill AND ran_at = NEW.ran_at AND closed = 1)
BEGIN SELECT RAISE(ABORT, 'verdict_open_only: 閉じた記録に判定は追加できない'); END;

CREATE TRIGGER verdict_fixed_update BEFORE UPDATE ON test_verdict
WHEN NOT (NEW.skill IS NOT OLD.skill AND NOT EXISTS (SELECT 1 FROM skill WHERE name = OLD.skill)) OR NEW.verdict IS NOT OLD.verdict
BEGIN SELECT RAISE(ABORT, 'verdict_fixed_update: 判定は書き換えられない'); END;

CREATE TRIGGER verdict_fixed_delete BEFORE DELETE ON test_verdict
WHEN 1
BEGIN SELECT RAISE(ABORT, 'verdict_fixed_delete: 判定は消せない'); END;

CREATE TRIGGER judge_fixed_after_verdict BEFORE UPDATE OF judge ON test_case
WHEN NEW.judge IS NOT OLD.judge AND EXISTS (SELECT 1 FROM test_verdict v WHERE v.skill = OLD.skill AND v.case_no = OLD.case_no)
BEGIN SELECT RAISE(ABORT, 'judge_fixed_after_verdict: 判定があるケースの判定の種類は変えられない'); END;

-- 外部キーの列の索引。親の行を消すときと、親のキーを変えるときに、SQLite が子の行を探すのに使う。
CREATE INDEX test_plan_fk_skill_first_case_no_first_way_first_kind ON test_plan(skill, first_case_no, first_way, first_kind);
CREATE INDEX test_element_fk_skill_step_key ON test_element(skill, step_key);
CREATE INDEX test_viewpoint_fk_category ON test_viewpoint(category);
CREATE INDEX test_viewpoint_element_fk_skill_element_no ON test_viewpoint_element(skill, element_no);
CREATE INDEX test_technique_row_fk_technique ON test_technique_row(technique);
CREATE INDEX test_technique_element_fk_skill_technique_used ON test_technique_element(skill, technique, used);
CREATE INDEX test_technique_element_fk_skill_element_no ON test_technique_element(skill, element_no);
CREATE INDEX test_viewpoint_technique_fk_skill_technique_used ON test_viewpoint_technique(skill, technique, used);
CREATE INDEX test_setup_item_fk_skill_for_input ON test_setup_item(skill, for_input);
CREATE INDEX test_setup_edit_fk_skill_setup_name_seq_kind ON test_setup_edit(skill, setup_name, seq, kind);
CREATE INDEX test_case_fk_skill_viewpoint_n_viewpoint_applied ON test_case(skill, viewpoint_n, viewpoint_applied);
CREATE INDEX test_case_fk_skill_setup_name ON test_case(skill, setup_name);
CREATE INDEX test_case_element_fk_skill_element_no_checkable ON test_case_element(skill, element_no, checkable);
CREATE INDEX test_case_expect_fk_skill_case_no_way ON test_case_expect(skill, case_no, way);
CREATE INDEX test_case_expect_fk_skill_output_name ON test_case_expect(skill, output_name);
CREATE INDEX test_case_expect_fk_skill_phase_key_cond_seq ON test_case_expect(skill, phase_key, cond_seq);
CREATE INDEX test_case_expect_fk_skill_step_key ON test_case_expect(skill, step_key);
CREATE INDEX test_case_basis_fk_skill_case_no_way ON test_case_basis(skill, case_no, way);
CREATE INDEX test_case_basis_fk_skill_phase_key ON test_case_basis(skill, phase_key);
CREATE INDEX test_case_basis_fk_skill_phase_key_cond_seq ON test_case_basis(skill, phase_key, cond_seq);
CREATE INDEX test_case_count_fk_skill_case_no_way_kind ON test_case_count(skill, case_no, way, kind);
CREATE INDEX test_scenario_fk_skill_stop_step_key ON test_scenario(skill, stop_step_key);
CREATE INDEX test_scenario_case_fk_skill_case_no_way ON test_scenario_case(skill, case_no, way);
CREATE INDEX test_scenario_phase_fk_skill_phase_key ON test_scenario_phase(skill, phase_key);
CREATE INDEX test_verdict_fk_skill_case_no ON test_verdict(skill, case_no);
