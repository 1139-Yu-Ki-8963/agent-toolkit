-- 設計担当の schema.sql に入れてもらう差分。schema.sql と テスト計画書.sql のあとに流す。版は schema.sql の表 sf_meta だけが持つ
-- 登録データの空欄(sf_form_field)、DB が止めた理由を空欄に結ぶ行(sf_form_rule)、登録データが決めて入れる値(sf_form_fixed)

-- 登録データの欄。1 行が 1 つの欄で、何回目の登録データか、並び、書き方、例、選べる値の出所
CREATE TABLE sf_form_field (
  form_round INTEGER NOT NULL CHECK (form_round IN (1, 2, 3)), blank TEXT NOT NULL, seq INTEGER NOT NULL, help TEXT NOT NULL, example TEXT NOT NULL CHECK (length(example) > 0), choices TEXT,
  PRIMARY KEY (form_round, blank)
) STRICT, WITHOUT ROWID;
-- DB が断ったときに、直す欄を示すための対応。1 行が、決まりと表の組と、登録データの欄
CREATE TABLE sf_form_rule (rule TEXT NOT NULL, target TEXT NOT NULL, form_round INTEGER NOT NULL CHECK (form_round IN (0, 1, 2, 3)), blank TEXT NOT NULL, PRIMARY KEY (rule, target)) STRICT, WITHOUT ROWID;
-- 書き手に聞かず、登録のときに入れる定型の名前と文
CREATE TABLE sf_form_fixed (name TEXT NOT NULL PRIMARY KEY, value TEXT NOT NULL) STRICT, WITHOUT ROWID;
INSERT INTO sf_form_field(form_round, seq, blank, help, example, choices) VALUES
  (1, 0, '名前', 'スキルの名前。「動詞ing-何を」の形の、英小文字とハイフン。最初の語は、選べる値から選ぶ', 'summarizing-meeting-notes', 'skill_verb.verb'),
  (1, 1, '題', 'SKILL.md の見出しになる日本語の名前', '会議メモの要約', NULL),
  (1, 2, '扱う対象', 'このスキルが扱う物', '会議のメモ', NULL),
  (1, 3, 'だれが', 'このスキルを使う人', '会議の参加者', NULL),
  (1, 4, 'できること', 'できることを 1 つだけ。「できる」で終わる。句点を書かない', '短い時間で決定事項を確認できる', NULL),
  (1, 5, '入力[].名前', '受け取る物の名前。「データ」「情報」「内容」「結果」で始めず、「何の」を付ける', 'メモのファイルのパス', NULL),
  (1, 6, '入力[].種類', '入力がどこから来るか', 'ユーザーのチャット入力', 'skill_input.kind'),
  (1, 7, '入力[].必須か任意か', '', '必須', 'skill_input.required'),
  (1, 8, '入力[].受け取り方', 'どの文から、どう読み取るか', '依頼の文面のファイルのパス', NULL),
  (1, 9, '入力[].読み取れないときの動作', '読み取れないときに、何をするか', '聞き取る', NULL),
  (1, 10, '主な入力', '目的の文が「受け取る」物。入力の名前の 1 つ', 'メモのファイルのパス', NULL),
  (1, 11, '出力[].名前', '作る物の名前。「データ」「情報」「内容」「結果」で始めず、「何の」を付ける。完了の報告は、自動で追加するので書かない', '要約のファイル', NULL),
  (1, 12, '出力[].種類', '', 'ファイル', 'skill_output.kind'),
  (1, 13, '出力[].表示の種類', '種類が「チャットへの表示」か「外部への書き込み」のときだけ書く。ほかは空のまま', '成果物の表示', NULL),
  (1, 14, '出力[].見分け方', 'ファイルは、パスを逆引用符で囲んで書く。<> で囲む値は、入力の名前だけを使う', '`<出力先のフォルダ>/要約.html`', NULL),
  (1, 15, '出力[].0件でもよいか', '作らないことがあってもよいか', 'いいえ', 'skill_output.zero_ok'),
  (1, 16, '出力[].ファイルの形', 'ファイルとフォルダの出力だけ書く。利用者のプロジェクトのファイル(.md や .txt など)は「プロジェクトのファイル」。.json と .env はまだ扱えない', '.html', 'file_form.ext'),
  (1, 17, '出力[].見本の中身', '出力の例。1 行目は、実際の出力に出る字にする', '要約
- 次回は 1 月 10 日に行う', NULL),
  (1, 18, '主な出力', '目的の文が作る物。出力の名前の 1 つ', '要約のファイル', NULL),
  (1, 19, '発動する場面[]', 'ユーザーが言う依頼の言葉', '会議メモを要約して', NULL),
  (1, 20, '発動しない場面[].依頼', '似ているが扱わない依頼', 'メモの誤字を直す', NULL),
  (1, 21, '発動しない場面[].理由', 'なぜ扱わないか', '直しは別の作業だから', NULL),
  (1, 22, '扱わない依頼', 'このスキルが引き受けない依頼', '会議の日程の調整', NULL),
  (1, 23, '扱えない入力', '受け取っても処理できない入力', '音声のファイル', NULL),
  (1, 24, '依頼の文の例', 'このスキルを呼ぶ文の例', '「議事.md を要約して」', NULL),
  (2, 25, 'phase[].名前', 'ひとまとまりの作業の名前。最初の準備と、最後の完了の報告の phase は、自動で追加するので書かない。phase の中で作った値(AI の判断の結果を含む)は、後の phase の step が使う。値を作る step と、その値で最終出力を書く step は、別の phase に分ける', '要約の作成', NULL),
  (2, 27, 'phase[].step[].名前', 'この step の動作', '決定事項を抜き出す', NULL),
  (2, 28, 'phase[].step[].種別', '固定: 決まった手順。AI: 判断する。ユーザー確認: 質問して止まる。出力のファイルは、固定の step のプログラムで書く', '固定', 'step.kind'),
  (2, 29, 'phase[].step[].手順の文[]', '実行者がすること。1 文に動作は 1 つ。主語は「実行者は、」。プログラムを使う step は、空のままでよい(実行の行は自動で作る)', '実行者は、要約を `<出力先のフォルダ>/要約.html` に書く。', NULL),
  (2, 30, 'phase[].step[].プログラム', 'この step が実行するプログラムのファイル名(3 回目に本体を書く)。使わないときは空', 'count-lines.mjs', NULL),
  (2, 31, 'phase[].step[].使う値[]', 'この step が使う値。入力の名前か、前の step の「作る値」', 'メモの本文', NULL),
  (2, 32, 'phase[].step[].作る値[]', 'この step が作り、後の phase の step が使う値の名前。AI の判断の結果も名前を付けてここに書き、使う step の「使う値」に同じ名前を書く。名前は「感想の区分の一覧」のように「何の」が分かる形にし、「データ」「情報」「内容」「結果」で始めない。AI の結果のファイルの名前にもなる', '決定事項の一覧', NULL),
  (2, 33, 'phase[].step[].作る出力[]', 'この step が書く出力の名前(1 回目の出力の名前)', '要約のファイル', NULL),
  (2, 34, 'phase[].step[].役割', '出力につながらない step だけ書く', '確かめ', 'step_role.role'),
  (2, 35, 'phase[].step[].判断.問い', '種別が AI の step だけ書く。「はい」で進む問い 1 つ', 'この行は、決まったことを述べているか。', NULL),
  (2, 36, 'phase[].step[].判断.基準', '答えを決める基準', '誰が何をするかが決まっている行を、決定事項とする。', NULL),
  (2, 37, 'phase[].step[].判断.当たる例', '', '「次回は 1 月 10 日に行う」', NULL),
  (2, 38, 'phase[].step[].判断.当たらない例', '', '「次回はいつがよいか」', NULL),
  (2, 39, 'phase[].step[].判断.境目の例', '迷う例と、その答え', '「10 日あたりで調整する」は、日が決まっていないので当たらない。', NULL),
  (2, 40, 'phase[].step[].判断.結果の欄[].名前', 'AI が書く結果の JSON の欄の名前', 'decisions', NULL),
  (2, 41, 'phase[].step[].判断.結果の欄[].種類', '分かれ道と数える欄は「選択肢」', '文章', 'data_col.type'),
  (2, 42, 'phase[].step[].判断.結果の欄[].選べる値[]', '種類が選択肢のときだけ', 'はい', NULL),
  (2, 43, 'phase[].step[].判断.結果の欄[].見本の値', 'プログラムで形を確かめる試しに使う値', '次回は 1 月 10 日', NULL),
  (2, 44, 'phase[].step[].質問.文', '種別がユーザー確認の step だけ書く', 'この内容で書いてよいですか。', NULL),
  (2, 45, 'phase[].step[].質問.複数を選べる', '', '1 つだけ選ぶ', 'step_question.select_mode'),
  (2, 46, 'phase[].step[].質問.ほかの回答', '選択肢にない回答のときの動き', '回答の内容で直し、もう一度聞く', NULL),
  (2, 47, 'phase[].step[].質問.選択肢[].名前', '選択肢は 2 つから 4 つ', '書く', NULL),
  (2, 48, 'phase[].step[].質問.選択肢[].行き先', 'step の名前か「中止」', '要約を書く', NULL),
  (2, 49, 'phase[].step[].質問.選択肢[].理由', '推奨と中止の選択肢は、必ず書く', '内容を確かめたから', NULL),
  (2, 50, 'phase[].step[].質問.選択肢[].次にすること', '中止の選択肢だけ', 'メモを直してから実行する', NULL),
  (2, 51, 'phase[].step[].質問.選択肢[].推奨', '推奨の選択肢は true', 'true', NULL),
  (3, 52, 'プログラム[].ファイル', '2 回目で step に書いたファイル名', 'count-lines.mjs', NULL),
  (3, 53, 'プログラム[].目的', '何をするプログラムか', 'ファイルの行の数を数えて表示する', NULL),
  (3, 54, 'プログラム[].引数', '自動で入る。書き換えない。プログラムは、この順の引数で、入力を受け取り、値の JSON のファイルを読み、作る値の JSON のファイルを書く', '"<ファイルのパス>"', NULL),
  (3, 902, 'プログラム[].値の形', '自動で入る。書き換えない。プログラムが読み書きする値のファイルの JSON の形。この形のとおりに読み書きする', '読む 区分の一覧.json は配列。例: [{"line":"1"}]', NULL),
  (3, 55, 'プログラム[].読むもの', '', '引数のファイル', NULL),
  (3, 56, 'プログラム[].書くもの', 'なしのときは「なし」', 'なし', NULL),
  (3, 57, 'プログラム[].終了コード', '0 と、それ以外の意味', '0 は数えた。1 は読めない', NULL),
  (3, 58, 'プログラム[].本体のファイル', '本体のコードを書いたファイルのパス(登録データのフォルダから)。先頭の目的の 5 行は自動で付ける。止まるときは、そのまま書いた文と終了コードを 1 行に書く(例: console.error(`理由: ${e.message}`); process.exit(1);)', 'count-lines.mjs', NULL),
  (3, 59, 'プログラム[].テストのファイル', 'テストのコードを書いたファイルのパス。node で実行して、失敗したら 0 でない終了コードになる。一時フォルダを作るテストは、終わるときに消す(例: process.on(''exit'', () => fs.rmSync(d, { recursive: true, force: true }));)。テストは DB に持ち、配るスキルには入らない。登録の前の試しのフォルダでは、テストは本体の 1 つ下のフォルダに置くので、本体は、テストのファイルから見た ../<プログラムのファイル名>(例: new URL(''../count-lines.mjs'', import.meta.url))で読む。登録の前に、この形で動かし、失敗したら登録を断る', 'count-lines.test.mjs', NULL);
INSERT INTO sf_form_rule(rule, target, form_round, blank) VALUES
  ('step のない phase', '', 2, 'phase[].step[]'),
  ('phase が 2 つ未満', '', 2, 'phase[]'),
  ('ユーザー確認なのに', '', 2, 'phase[].step[].質問'),
  ('選択肢が 2 つ未満', '', 2, 'phase[].step[].質問.選択肢'),
  ('5 つ以上の選択肢', '', 2, 'phase[].step[].質問.選択肢'),
  ('どの step からも', '', 2, 'phase[].step[]'),
  ('決まった行のない', '', 2, 'phase[].step[].種別'),
  ('AI の step に', '', 2, 'phase[].step[].判断'),
  ('消す step のない', '', 2, 'phase[].step[].判断'),
  ('目的が、入力、出力', '主な出力を作る step', 2, 'phase[].step[].作る出力'),
  ('目的が、入力、出力', '作る step のない出力', 2, 'phase[].step[].作る出力'),
  ('目的が、入力、出力', '主な入力を使う step', 2, 'phase[].step[].使う値'),
  ('目的が、入力、出力', '使う step のない必須', 2, 'phase[].step[].使う値'),
  ('目的が、入力、出力', '役割は「変えない」', 1, '出力[] と 名前の最初の語'),
  ('目的が、入力、出力', '役割は「変える」', 1, '主な出力 と 名前の最初の語'),
  ('目的が、入力、出力', '主な出力の種類', 1, '主な出力 の 種類'),
  ('目的が、入力、出力', '発動する場面', 1, '発動する場面 と 発動しない場面'),
  ('物と欄の登録', '主な出力につながらない', 2, 'phase[].step[].作る値 か 役割'),
  ('物と欄の登録', '残るファイル', 1, '出力[].ファイルの形'),
  ('物と欄の登録', '壊したデータ', 2, 'phase[].step[].判断.結果の欄[].見本の値'),
  ('物と欄の登録', '', 2, 'phase[].step[].判断.結果の欄'),
  ('テストのないスクリプト', '', 3, 'プログラム[].テストのファイル'),
  ('頭の 5 行', '', 3, 'プログラム[]'),
  ('目的のないスクリプト', '', 3, 'プログラム[].目的'),
  ('必ず要るファイルがない', 'テスト(', 3, 'プログラム[].テストのファイル'),
  ('スクリプトを使う step に', '', 3, 'プログラム[].ファイル'),
  ('スクリプトが宣言していない', '', 3, 'プログラム[].終了コード'),
  ('スクリプトを、2 つ以上', '', 2, 'phase[].step[].プログラム'),
  ('使用するスクリプトの表', '', 3, 'プログラム[]'),
  ('目次のない', '', 2, 'phase[].step[].判断'),
  ('書かないと決めた語', '', 0, '引用した文の空欄'),
  ('何の物か', '', 1, '名前'),
  ('名前の最初の語', '', 1, '名前'),
  ('依頼の文の例のない', '', 1, '依頼の文の例'),
  ('できないことに', '', 1, '扱わない依頼'),
  ('同じ長い文', '', 2, 'phase[].step[].手順の文'),
  ('ほかのスキルの章と', '', 0, '引用した文の空欄'),
  ('見本のファイルに', '', 1, '出力[].見本の中身');
INSERT INTO sf_form_fixed(name, value) VALUES
  ('phase1 名', '全スキル共通の決まりの読み込みと前提ツールの準備'),
  ('phase1 条件 前提ツール', '前提ツールの確かめのコマンド(step 1-2。インストールしたときは step 1-4)の最後の終了コードが、0 である。'),
  ('phase1 条件', '全スキル共通の決まりが、文脈に読み込まれている。'),
  ('phase2 名', '入力の確定'),
  ('step2-1 名', '依頼を読み取る'),
  ('step2-1 文', '依頼の文面から、開始時の入力の表の項目を読み取る。'),
  ('step2-1 文2', '実行者は、読み取れない項目があるときは、その項目の表の列「読み取れないときの動作」を行う。'),
  ('phase2 条件', '<名前>が、値を持つ。'),
  ('phase2 条件 任意だけ', '作業フォルダが、値を持つ。'),
  ('step2-1 作業フォルダ', '実行者は、いまのフォルダを「作業フォルダ」とする。'),
  ('最後の phase 名', '最終出力の確認とユーザーへの完了の報告'),
  ('最後の条件', '最終出力の表の「ファイル」の行が、すべてある。'),
  ('完了の報告 名', 'ユーザーへの完了の報告'),
  ('完了の報告 見分け方', '完了の 1 行と、出力の種類が「ファイル」の最終出力の名前とパス');

-- 版 38 が求める行を、書き手が埋める欄。合格の条件は、見るものと状態に分ける
INSERT INTO sf_form_field(form_round, seq, blank, help, example, choices) VALUES
  (2, 910, 'phase[].合格の条件[].見るもの', 'この phase が作った値の名前か、出力の名前', '要約のファイル', NULL),
  (2, 911, 'phase[].合格の条件[].状態', '見るものが、どうなっていれば合格か。件数で決めるときは、「件数が 0」のように数を続ける', 'ある', 'phase_cond.state'),
  (2, 913, 'phase[].step[].動作', '固定の step で書く。数える、列挙する、形式を検証する、変換する、比べるを選ぶときは、プログラムを書く。AI の step は、道を選ぶか失敗に対処するときだけ書く(空なら「結果の意味づけ」)', '比べる', 'sf_step_action.action'),
  (2, 917, 'phase[].step[].0件のとき', '「作る値の形」に「件数」がある step だけ書く。中止するなら「中止」を書く step の名前、続けるなら何をするか', '「誤りはない」と表示して、次の step へ進む', NULL),
  (2, 918, 'phase[].step[].働き.狙い', 'この step が終わったときに、何ができているか。「〜がある」「〜が分かっている」のように、状態で書く', '会議で話す議題だけが選ばれている', NULL),
  (2, 919, 'phase[].step[].働き.動作', 'この step ですることを、設計の動作の語から 1 つ選ぶ', '判定する', 'step_work.action'),
  (2, 920, 'phase[].step[].働き.対象', '動作の相手を、短い名詞で書く', '議題', NULL),
  (2, 916, 'phase[].step[].判断.結果の欄[].決まりの元', '種類が「文章」の欄だけ書く。規約や決まりの文を書き写す欄は元の文書の名前、ほかは「なし」', 'なし', NULL);

-- step の間で渡す値と、登録時の通しの実行。schema.sql のあとに当てる(確かめ/lib.mjs の openDb)
-- 登録データから登録するスキル。この行があるスキルだけに、下の決まりを当てる
CREATE TABLE sf_form_skill (skill TEXT PRIMARY KEY REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 渡す値の 1 つが 1 行。作る step、書き手、形、渡すファイル

-- step の間で渡す値の受け渡し。1 行が 1 つの値で、作る step、書き手、形、渡すファイル
CREATE TABLE sf_value_flow (
  skill TEXT NOT NULL, name TEXT NOT NULL CHECK (instr(name, '/') = 0), step_key TEXT NOT NULL,
  writer TEXT NOT NULL CHECK (writer IN ('プログラムが書く', 'AI が書く', '書く手段がない')),
  shape TEXT NOT NULL CHECK (shape IN ('1 つ', '一覧')),
  path TEXT NOT NULL,
  PRIMARY KEY (skill, name), FOREIGN KEY (skill, name) REFERENCES step_value(skill, name) ON UPDATE CASCADE ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
-- AI が 1 行ずつ判定する step と、もとの一覧の値
CREATE TABLE sf_judge_over (skill TEXT NOT NULL, step_key TEXT NOT NULL, name TEXT NOT NULL, key_col TEXT NOT NULL, PRIMARY KEY (skill, step_key),
  FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 通しの実行に使う、入力の見本と、AI の step が書くはずのファイルの見本
CREATE TABLE sf_e2e_input (skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE, name TEXT NOT NULL, file_name TEXT NOT NULL, body TEXT NOT NULL CHECK (length(body) > 0), PRIMARY KEY (skill, name)) STRICT, WITHOUT ROWID;
-- 通しの実行で、AI の step が書くはずのファイルの見本
CREATE TABLE sf_e2e_sample (skill TEXT NOT NULL REFERENCES skill(name) ON UPDATE CASCADE ON DELETE CASCADE, path TEXT NOT NULL, body TEXT NOT NULL, over_path TEXT, PRIMARY KEY (skill, path)) STRICT, WITHOUT ROWID;
-- 通しの実行の事実。実行 1 回、動かしたコマンドの終了コード(動かせなかったときは NULL と理由)、書かれた値のファイルの形。合否はビュー sf_e2e_bad が決める
CREATE TABLE sf_e2e_run (skill TEXT NOT NULL, content_hash TEXT NOT NULL, PRIMARY KEY (skill, content_hash)) STRICT, WITHOUT ROWID;
-- 通しの実行の事実。動かしたコマンドの終了コード(動かせなかったときは NULL と理由)
CREATE TABLE sf_e2e_command (skill TEXT NOT NULL, content_hash TEXT NOT NULL, seq INTEGER NOT NULL, command TEXT NOT NULL, exit_code INTEGER, note TEXT NOT NULL DEFAULT '', PRIMARY KEY (skill, content_hash, seq),
  FOREIGN KEY (skill, content_hash) REFERENCES sf_e2e_run(skill, content_hash) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- 通しの実行の事実。step の間で渡す値の、書かれたファイルの形
CREATE TABLE sf_e2e_value (skill TEXT NOT NULL, content_hash TEXT NOT NULL, name TEXT NOT NULL, found TEXT NOT NULL CHECK (found IN ('一覧', '1 つ', 'JSON がない')), PRIMARY KEY (skill, content_hash, name),
  FOREIGN KEY (skill, content_hash) REFERENCES sf_e2e_run(skill, content_hash) ON DELETE CASCADE) STRICT, WITHOUT ROWID;

-- 受け渡しの決まりに使う、step の順番と、合わない所のビュー

-- step の、スキル全体の中での順番
CREATE VIEW sf_step_pos AS SELECT s.skill, s.step_key, s.name, s.kind, p.seq * 1000 + s.seq AS pos FROM step s JOIN phase p ON p.skill = s.skill AND p.phase_key = s.phase_key;
-- 値の受け渡しが決まりに合わない所。1 行が、登録データの step の欄と、理由
CREATE VIEW sf_flow_bad AS
SELECT u.skill, u.step_key, '使う値' AS field, '「' || u.name || '」は、この step より前の step が作っていない(作る step: ' || m.name || ')' AS why
  FROM step_value_use u JOIN sf_value_flow f ON f.skill = u.skill AND f.name = u.name JOIN sf_step_pos m ON m.skill = f.skill AND m.step_key = f.step_key JOIN sf_step_pos c ON c.skill = u.skill AND c.step_key = u.step_key WHERE c.pos <= m.pos
UNION ALL SELECT f.skill, f.step_key, '作る値', '「' || f.name || '」を書く手段がない。固定の step はプログラムの欄を書き、AI の step は判断の欄を書く' FROM sf_value_flow f WHERE f.writer = '書く手段がない'
UNION ALL SELECT f.skill, f.step_key, '作る値', '判断を持つ AI の step が作る値は 1 つ(結果のファイルが 1 つだから)。値を 1 つにするか、step を分ける' FROM sf_value_flow f WHERE f.writer = 'AI が書く' GROUP BY f.skill, f.step_key HAVING count(*) > 1
UNION ALL SELECT j.skill, j.step_key, '判断.対象', '「' || j.name || '」は、この step の「使う値」にある、形が「一覧」の値にする' FROM sf_judge_over j
  WHERE NOT EXISTS (SELECT 1 FROM step_value_use u JOIN sf_value_flow f ON f.skill = u.skill AND f.name = u.name WHERE u.skill = j.skill AND u.step_key = j.step_key AND u.name = j.name AND f.shape = '一覧')
UNION ALL SELECT f.skill, f.step_key, '作る値の形', '「' || f.name || '」の形が食い違う。' || CASE WHEN f.shape = '一覧' THEN '一覧がほしいときは、「判断.対象」に、前の step が作った一覧の名前を書く(行に分ける固定の step がなければ、追加する)。結果が 1 件だけなら、「作る値の形」を「1 つ」にする' ELSE '「判断.対象」を書いた step の結果は「一覧」にする' END FROM sf_value_flow f
  WHERE f.writer = 'AI が書く' AND f.shape <> CASE WHEN EXISTS (SELECT 1 FROM sf_judge_over j WHERE j.skill = f.skill AND j.step_key = f.step_key) THEN '一覧' ELSE '1 つ' END
UNION ALL SELECT j.skill, j.step_key, '判断.対象の鍵', '対象の鍵「' || j.key_col || '」が、「結果の欄」の名前にない。もとの一覧の行を指す欄の名前を書く' FROM sf_judge_over j JOIN step s ON s.skill = j.skill AND s.step_key = j.step_key
  WHERE NOT EXISTS (SELECT 1 FROM data_col c WHERE c.skill = j.skill AND c.thing = coalesce((SELECT f.name FROM sf_value_flow f WHERE f.skill = j.skill AND f.step_key = j.step_key), s.name || 'の結果') AND c.col = j.key_col);

-- 引用の欄。1 行が、判定の step の欄と、引用する元(入力の名前。NULL は、もとの行)と、引用が要る答えを選んだか
CREATE TABLE sf_col_quote (skill TEXT NOT NULL, step_key TEXT NOT NULL, col TEXT NOT NULL, source TEXT, needed INTEGER NOT NULL CHECK (needed IN (0, 1)), PRIMARY KEY (skill, step_key, col),
  FOREIGN KEY (skill, step_key) REFERENCES step(skill, step_key) ON UPDATE CASCADE ON DELETE CASCADE, FOREIGN KEY (skill, source) REFERENCES skill_input(skill, name) ON UPDATE CASCADE) STRICT, WITHOUT ROWID;
-- 使うと宣言した値が文にもコマンドにも出ない所と、拠り所の引用の欄がない所。プログラムの文がそろう、最後の登録データの行(表 sf_form_skill)で見る
CREATE VIEW sf_use_bad AS
SELECT u.skill, u.step_key, '使う値' AS field, '使うと宣言した「' || u.name || '」が、この step の文にもコマンドにも出ない' AS why
  FROM (SELECT skill, step_key, name FROM step_value_use UNION SELECT skill, step_key, input FROM input_use) u
  -- 最後の step は、値を、リファレンス「全スキル共通の決まり」の章 5 のコマンドに渡す。その step の文には、値の名前が出ない
  WHERE u.step_key <> 's2-1' AND NOT EXISTS (SELECT 1 FROM step z WHERE z.skill = u.skill AND z.step_key = u.step_key AND z.name = '最終出力を確かめて完了を報告する') AND u.name NOT IN ('一時フォルダのパス', '作業フォルダ') AND EXISTS (SELECT 1 FROM sf_form_skill f WHERE f.skill = u.skill)
  AND NOT EXISTS (SELECT 1 FROM step_line_all l WHERE l.skill = u.skill AND l.step_key = u.step_key AND (instr(l.text, '「' || u.name || '」') > 0 OR instr(l.text, '<' || u.name || '>') > 0 OR instr(l.text, '/' || u.name || '.json') > 0))
UNION ALL SELECT i.skill, 's3-1', '使う値', '必須の入力「' || i.name || '」を、どの step の文もコマンドも使わない' FROM skill_input i
  WHERE i.required = 1 AND EXISTS (SELECT 1 FROM sf_form_skill f WHERE f.skill = i.skill) AND NOT EXISTS (SELECT 1 FROM step_line_all l WHERE l.skill = i.skill AND l.step_key <> 's2-1' AND (instr(l.text, '「' || i.name || '」') > 0 OR instr(l.text, '<' || i.name || '>') > 0 OR instr(l.text, '/' || i.name || '.json') > 0))
UNION ALL SELECT q.skill, q.step_key, '判断.引用が要る答え', '「' || q.source || '」は判断の拠り所のファイル。引用が要る答えを書く(どの選択肢の欄の、どの値のときか)' FROM sf_col_quote q
  WHERE q.source IS NOT NULL AND q.needed = 0 AND EXISTS (SELECT 1 FROM step_result r JOIN data_col c ON c.skill = r.skill AND c.thing = r.artifact AND c.type = '選択肢' WHERE r.skill = q.skill AND r.step_key = q.step_key);

-- 「何の」のない言葉(表 sf_loose_word)で始まる、入力、出力、値の名前。手順の文に使うと版の登録で止まるので、名前を書いた登録データで断る
CREATE VIEW sf_name_bad AS
SELECT x.skill, x.field, x.seq, x.step_key, x.name, w.word FROM (
  SELECT skill, '入力' AS field, seq, NULL AS step_key, name FROM skill_input
  UNION ALL SELECT skill, '出力', seq, NULL, name FROM skill_output
  UNION ALL SELECT skill, '作る値', NULL, step_key, name FROM step_value) x
JOIN sf_loose_word w ON substr(x.name, 1, length(w.word)) = w.word;

-- 通しの実行が合格でない理由。行がない版だけが、合格
CREATE VIEW sf_e2e_bad AS
SELECT skill, content_hash, CASE WHEN exit_code IS NULL THEN note WHEN command GLOB 'node scripts/tests/*' THEN '同梱のテストが、書き出したスキルの形で失敗した(終了コード ' || exit_code || '): ' || command || ' — ' || note ELSE '手順のコマンドが失敗した(終了コード ' || exit_code || '): ' || command || ' — ' || note END AS why FROM sf_e2e_command WHERE exit_code IS NOT 0
UNION ALL SELECT r.skill, r.content_hash, 'SKILL.md に、動かすコマンドがない' FROM sf_e2e_run r WHERE NOT EXISTS (SELECT 1 FROM sf_e2e_command c WHERE c.skill = r.skill AND c.content_hash = r.content_hash AND c.command NOT GLOB 'node scripts/tests/*')
UNION ALL SELECT r.skill, r.content_hash, '同梱のテストを動かした記録がない: ' || f.path FROM sf_e2e_run r JOIN skill_file f ON f.skill = r.skill AND f.path GLOB 'scripts/tests/*.test.mjs'
  WHERE NOT EXISTS (SELECT 1 FROM sf_e2e_command c WHERE c.skill = r.skill AND c.content_hash = r.content_hash AND c.command = 'node ' || f.path)
UNION ALL SELECT r.skill, r.content_hash, '値「' || f.name || '」の JSON が、' || f.path || ' に書かれていない(作る step のプログラムの引数と書き先を確かめる)' FROM sf_e2e_run r JOIN sf_value_flow f ON f.skill = r.skill
  WHERE NOT EXISTS (SELECT 1 FROM sf_e2e_command c WHERE c.skill = r.skill AND c.content_hash = r.content_hash AND c.exit_code IS NOT 0)
    AND NOT EXISTS (SELECT 1 FROM sf_e2e_value v WHERE v.skill = r.skill AND v.content_hash = r.content_hash AND v.name = f.name AND v.found <> 'JSON がない')
UNION ALL SELECT v.skill, v.content_hash, '値「' || v.name || '」の形が「' || f.shape || '」でない(登録データの「作る値の形」か、作るプログラムを直す)' FROM sf_e2e_value v JOIN sf_value_flow f ON f.skill = v.skill AND f.name = v.name WHERE v.found <> 'JSON がない' AND v.found <> f.shape;

-- 通しの実行が今の中身で合格し、受け渡しの決まりに合わない所がないときだけ、版を登録できる。保存用から作り直すときは当てない
CREATE TRIGGER sf_form_skill_version BEFORE INSERT ON skill_version
WHEN EXISTS (SELECT 1 FROM sf_form_skill WHERE skill = NEW.skill) AND NOT EXISTS (SELECT 1 FROM legacy_load)
BEGIN
  SELECT RAISE(ABORT, '規約違反を止めるDB制約: 通しの実行が、今の中身で合格していないか、値の受け渡しが決まりに合わない')
  WHERE NOT EXISTS (SELECT 1 FROM sf_e2e_run r WHERE r.skill = NEW.skill AND r.content_hash = NEW.content_hash) OR EXISTS (SELECT 1 FROM sf_e2e_bad e WHERE e.skill = NEW.skill AND e.content_hash = NEW.content_hash) OR EXISTS (SELECT 1 FROM sf_flow_bad b WHERE b.skill = NEW.skill) OR EXISTS (SELECT 1 FROM sf_name_bad n WHERE n.skill = NEW.skill);
END;

-- 登録データの欄の追加と、説明の直し
INSERT INTO sf_form_field(form_round, seq, blank, help, example, choices) VALUES
  (1, 900, '入力[].見本の中身', '登録の前の通しの実行に使う、この入力の見本。ファイルの入力は、ファイルの中身。誤りのある行も入れる', '日付,費目,金額\n2026-01-05,交通費,1200', NULL),
  (1, 901, '入力[].見本のファイル名', '入力がファイルのパスのときだけ書く', '経費.csv', NULL),
  (2, 900, 'phase[].step[].作る値の形[]', '「作る値」と同じ順で、値ごとに書く。件数を表す値は「件数」', '一覧', 'sf_value_flow.shape'),
  (2, 902, 'phase[].step[].判断.対象の鍵', '「判断.対象」を書いたときだけ。もとの一覧の行を見分ける欄の名前で、「結果の欄」にも同じ名前を書く', 'line', NULL),
  (2, 905, 'phase[].step[].判断.結果の欄[].引用の元', '種類が「引用」の欄だけ書く。何の文を書き写すかで、「もとの行」(「判断.対象」の一覧の行)か、「使う値」の必須のファイルの入力の名前。鍵の欄は書かない', 'もとの行', NULL),
  (2, 903, 'phase[].step[].判断.引用が要る答え.欄', '必須のファイルの入力を元にする引用の欄があるときだけ。そのファイルからの引用が要るかを決める、選択肢の欄の名前', 'answerable', NULL),
  (2, 904, 'phase[].step[].判断.引用が要る答え.値[]', '上の欄の値のうち、引用が要る値。ほかの値のときは、引用を空にできる', 'はい', NULL),
  (2, 901, 'phase[].step[].判断.対象', 'AI が 1 件ずつ判断して一覧を作るときは、前の固定の step で行に分け(作る値の形は「一覧」)、この欄にその一覧の名前を書く。空なら、結果は 1 件だけ', '経費の行の一覧', NULL);

-- 保存用から作り直すときは、本文を、値の行より先に読む。読み込みの間は、山かっこの値の決まりを当てない

-- この表を持つ DB は、登録データの拡張を指定したときだけ開く
INSERT INTO sf_meta(key, value) VALUES('拡張', '登録データ');
