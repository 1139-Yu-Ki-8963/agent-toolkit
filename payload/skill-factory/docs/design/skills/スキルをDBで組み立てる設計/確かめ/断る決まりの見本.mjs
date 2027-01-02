// 目的: 断る決まりごとに、規約に反した行を 1 つ入れる見本。確かめ/17-断る決まり.mjs が、登録済みの DB の写しに入れて、版の登録が断られるかを見る
// 1 件は [決まりの名前(表 refuse_rule の rule と同じ), 行を入れる関数, 側(なしは「断る」)]。関数は、版を登録し直すスキルの名前を返す(返さないときは K)
import { createHash } from 'node:crypto';
const H = 'abcdef012345';
const fact = (kind, val, num, file) => ({ run, one, K }) => { const p = file ? one("SELECT path p FROM sf_scan_file WHERE skill = ? AND content_hash = ? AND path GLOB ? LIMIT 1", K, H, file).p : 'SKILL.md'; run('INSERT INTO sf_fact(skill, content_hash, path, seq, line, kind, val, num) VALUES(?,?,?,?,?,?,?,?)', K, H, p, 999999, 1, kind, val, num); };
const line = (text) => ({ run, one, K }) => { const s = one("SELECT s.step_key k, (SELECT max(seq) FROM step_line l WHERE l.skill = s.skill AND l.step_key = s.step_key) n FROM step s WHERE s.skill = ? AND s.kind = '固定' AND NOT EXISTS (SELECT 1 FROM step_common c WHERE c.skill = s.skill AND c.step_key = s.step_key) AND EXISTS (SELECT 1 FROM step_line l WHERE l.skill = s.skill AND l.step_key = s.step_key) ORDER BY s.step_key DESC LIMIT 1", K); run("INSERT INTO step_line(skill, step_key, seq, kind, text) VALUES(?,?,?,'文',?)", K, s.k, s.n + 1, text); };
// スキルに、ファイルを 1 つ足す
const put = (run, k, p, body) => { const b = Buffer.from(body); const h = createHash('sha256').update(b).digest('hex'); run('INSERT INTO content(hash, size, body) VALUES(?,?,?) ON CONFLICT DO NOTHING', h, b.length, b); run('INSERT INTO component(name, owner_skill, hash) VALUES(?,?,?)', `${k}/${p}`, k, h); run("INSERT INTO skill_file(skill, path, source, component) VALUES(?,?,'部品',?)", k, p, `${k}/${p}`); };
// 使用するリファレンスの表の 1 行と、その文書の中身の事実(行の数、目次)
const doc = (run, one, lines) => { const r = one("SELECT r.skill s, r.path p, c.hash h FROM skill_reference r JOIN skill_file f ON f.skill = r.skill AND f.path = r.path JOIN component c ON c.name = f.component WHERE r.path GLOB 'references/*.md' AND r.path NOT GLOB '*全スキル共通の決まり.md' LIMIT 1"); run('INSERT INTO content_fact(hash, lines, has_toc, shebang, cr, hidden) VALUES(?,?,0,0,0,0) ON CONFLICT(hash) DO UPDATE SET lines = excluded.lines, has_toc = 0', r.h, lines); return r; };
// 2027-01-01 に AI の確認から移した決まりの見本の部品。PASSES の正しい例と、行の作り方をそろえる
const ask = (question) => ({ run, one }) => { const r = one('SELECT skill s, step_key k, seq n FROM judge_question LIMIT 1'); run('UPDATE judge_question SET question = ? WHERE skill = ? AND step_key = ? AND seq = ?', question, r.s, r.k, r.n); return r.s; };
// リファレンスの章を使う行を、step に 1 つ足す。early が真なら、全文を読む行より前の step に、偽なら、全文を読む行を持つ step に置く
const chapter = (early) => ({ run, one }) => { const r = one(`SELECT f.skill s, f.path p, n.step_key k, (SELECT max(ref_no) + 1 FROM ref x WHERE x.skill = f.skill) no, (SELECT max(seq) + 1 FROM step_line l WHERE l.skill = f.skill AND l.step_key = n.step_key) q FROM (SELECT skill, path, min(at) at FROM sf_reference_full GROUP BY skill, path) f JOIN skill_file t ON t.skill = f.skill AND t.path = f.path JOIN step_number n ON n.skill = f.skill AND n.phase_no * 1000 + n.step_no ${early ? '<' : '='} f.at WHERE q IS NOT NULL ORDER BY f.path, n.step_key LIMIT 1`); run("INSERT INTO ref(skill, ref_no, owner_step_key, target, target_path) VALUES(?, ?, ?, 'ファイル', ?)", r.s, r.no, r.k, r.p); run("INSERT INTO step_line(skill, step_key, seq, kind, text) VALUES(?, ?, ?, '文', ?)", r.s, r.k, r.q, `値は、\`⟦${r.no}⟧\` の章「決まり」に従う。`); return r.s; };
const twice = ({ run, one }) => { const r = one("SELECT u.skill s, u.path p, u.step_key k, (SELECT max(step_key) FROM step x WHERE x.skill = u.skill AND x.step_key <> u.step_key) o FROM script_use u WHERE u.path GLOB 'scripts/*.mjs' AND NOT EXISTS (SELECT 1 FROM script_many m WHERE m.skill = u.skill AND m.path = u.path) LIMIT 1"); run('INSERT INTO script_use(skill, path, step_key, args) VALUES(?,?,?,?)', r.s, r.p, r.o, '--見本'); return r; };
const free = (why) => ({ run, K }) => { put(run, K, 'scripts/zz-part.mjs', '// 目的: 部品\n'); if (why) run('INSERT INTO sf_script_free(skill, path, why) VALUES(?,?,?)', K, 'scripts/zz-part.mjs', why); };
const ownTool = (text) => (o) => { o.run("INSERT INTO sf_tool_call(call, absent, skill) VALUES('文書を引くツール', '中止する', ?)", o.K); line(text)(o); };
const zero = (own) => ({ run, one }) => { const r = one('SELECT z.skill s, z.step_key k, (SELECT max(x.step_key) FROM step x WHERE x.skill = z.skill AND x.step_key <> z.step_key AND NOT EXISTS (SELECT 1 FROM ref r WHERE r.skill = z.skill AND r.owner_step_key = z.step_key AND r.target_step_key = x.step_key)) o FROM zero_case z LIMIT 1'); run('UPDATE zero_case SET stop_step = ?, action = NULL WHERE skill = ? AND step_key = ?', own ? r.k : r.o, r.s, r.k); return r.s; };
const point = (id) => ({ run, one }) => { const r = one(`SELECT c.skill s, c.thing t, c.col c, (SELECT max(name) FROM data_thing o WHERE o.skill = t.skill AND o.name <> t.name) o FROM data_col c JOIN data_thing t ON t.skill = c.skill AND t.name = c.thing JOIN kept_file k ON k.skill = t.skill AND k.name = t.output AND k.ext = '.json' WHERE (c.col = '識別' OR c.col GLOB '*.識別') = ${id ? 1 : 0} AND o IS NOT NULL LIMIT 1`); run("INSERT INTO data_col(skill, thing, col, type, required, ref_thing, ref_col) VALUES(?,?,'見本の指す先','番号',1,?,?)", r.s, r.o, r.t, r.c); return r.s; };
// 目次を持つリファレンスを 1 つ足す。toc は目次の行に書く章
const toc = (...list) => ({ run, K }) => { const t = `# 見本の資料\n\n## 目次\n\n${list.map((x) => `- ${x}\n`).join('')}\n## 決まり\n\n本文。\n\n## 例\n\n本文。\n`; put(run, K, 'references/見本の資料.md', t); run('INSERT INTO content_fact(hash, lines, has_toc, shebang, cr, hidden) VALUES(?,?,1,0,0,0) ON CONFLICT(hash) DO UPDATE SET has_toc = 1', createHash('sha256').update(t).digest('hex'), t.split('\n').length - 1); };
const tmpTest = (end) => ({ run, K }) => put(run, K, 'scripts/tests/zz-tmp.test.mjs', `// 目的: 見本\nimport fs from 'node:fs';\nconst dir = fs.mkdtempSync('zz-');\n${end}`);
const said = (text) => ({ run, K }) => { run('UPDATE skill SET description = description || ? WHERE name = ?', text, K); };
export const CASES = [
  ['テストのないスクリプト', ({ run, K }) => put(run, K, 'scripts/new-one.mjs', '// 目的: 試し\n')],
  ['step のない phase', ({ run, K }) => { run("INSERT INTO phase(skill, phase_key, seq, name) VALUES(?, 'zz', 90, '空の phase')", K); }],
  ['できないことに、決まった 2 行がない', ({ run, K }) => { run("DELETE FROM skill_bullet WHERE skill = ? AND section = 'できないこと' AND seq = (SELECT max(seq) FROM skill_bullet b WHERE b.skill = skill_bullet.skill AND b.section = 'できないこと')", K); }],
  ['依頼の文の例のない、使い方の例', ({ run, K }) => { run("DELETE FROM skill_text WHERE skill = ? AND section = '使い方の例'", K); }],
  ['どの step も読まないリファレンス', ({ run, one }) => { const k = one('SELECT skill s FROM skill_reference LIMIT 1').s; put(run, k, 'references/読まない資料.md', '# 読まない資料\n'); return k; }],
  ['100 行に満たない、外に出した資料', ({ run, one }) => { const r = doc(run, one, 20); run("UPDATE skill_reference SET reason = '読まない実行がある資料' WHERE skill = ? AND path = ?", r.s, r.p); return r.s; }],
  ['目次のない、100 行を超えるリファレンス', ({ run, one }) => doc(run, one, 300).s],
  ['選択肢が 2 つ未満の質問', ({ run, one }) => { const r = one('SELECT skill s, step_key k, min(line_seq) n FROM step_choice GROUP BY skill, step_key LIMIT 1'); run("DELETE FROM step_line WHERE skill = ? AND step_key = ? AND kind = '選択肢' AND seq > ?", r.s, r.k, r.n); return r.s; }],
  ['必ず要るファイルがない', ({ run, K }) => { run("DELETE FROM ref WHERE skill = ? AND target_path = 'assets/合格の条件.md'", K); run("DELETE FROM skill_file WHERE skill = ? AND path = 'assets/合格の条件.md'", K); }],
  ['4 番*', fact('区切りの行', 'C:\\Program Files\\x', 1)],
  ['18 番*', fact('ファイル', 'スクリプト', 0, 'scripts/*.mjs')],
  ['27 番*', fact('秘密の型', 'API キー', 1)],
  ['安全性の検出', ({ run, K }) => { run("INSERT INTO scan_hit(skill, content_hash, tool, hit) VALUES(?, ?, '安全性の検出', 'SKILL.md:1 見えない文字がある。')", K, H); }],
  ['33 番*', fact('危険の型', '確認のない削除・上書き・インストール', 1)],
  ['直しの上限の行がない step', ({ run, one }) => { const r = one('SELECT f.skill s, f.step_key k FROM fix_limit f JOIN step_result r USING (skill, step_key) JOIN script_use u ON u.skill = r.skill AND u.step_key = r.step_key AND u.path = r.check_path LIMIT 1'); run('DELETE FROM fix_limit WHERE skill = ? AND step_key = ?', r.s, r.k); return r.s; }],
  ['引数の違いが理由なのに、引数が同じ', ({ run, one }) => { const r = one("SELECT m.skill s, m.path p FROM script_many m WHERE m.why = '引数の違い' AND m.path GLOB '*.mjs' AND (SELECT count(*) = count(DISTINCT step_key) AND count(*) > 1 FROM script_use u WHERE u.skill = m.skill AND u.path = m.path) LIMIT 1"); run("UPDATE script_use SET args = '同じ引数' WHERE skill = ? AND path = ?", r.s, r.p); return r.s; }],
  ['残る JSON に、識別か番号の欄がない', ({ run, one }) => { const r = one("SELECT t.skill s, t.name n FROM data_thing t JOIN kept_file k ON k.skill = t.skill AND k.name = t.output AND k.ext = '.json' AND k.writer <> '使う人' WHERE NOT EXISTS (SELECT 1 FROM data_col c WHERE c.skill = t.skill AND c.ref_thing = t.name) LIMIT 1"); run("DELETE FROM data_col WHERE skill = ? AND thing = ? AND col GLOB '*識別'", r.s, r.n); return r.s; }],
  ['AI の step に、問い・結果の形・読む基準のどれかがない', ({ run, one }) => { const r = one("SELECT s.skill s, s.step_key k FROM step s JOIN reference_use u USING (skill, step_key) JOIN sf_step_action a USING (skill, step_key) WHERE s.kind = 'AI' AND s.name <> '依頼を読み取る' AND a.action <> '進む道の選択' LIMIT 1"); run('DELETE FROM reference_use WHERE skill = ? AND step_key = ?', r.s, r.k); return r.s; }],
  ['決まった動作の step が、スクリプトを使わない', ({ run, one }) => { const r = one("SELECT s.skill s, s.step_key k FROM step s JOIN sf_step_action a USING (skill, step_key) JOIN script_use u USING (skill, step_key) WHERE s.kind = '固定' AND a.action IN ('数える', '列挙する', '形式を検証する', '変換する', '比べる') LIMIT 1"); run('DELETE FROM script_use WHERE skill = ? AND step_key = ?', r.s, r.k); return r.s; }],
  ['同じ質問の文を、2 つの step が持つ', ({ run, one }) => { const r = one('SELECT a.skill s, a.step_key k, a.line_seq n, b.text t FROM step_question a JOIN step_question_all b ON b.skill = a.skill AND b.step_key <> a.step_key LIMIT 1'); run('UPDATE step_question SET text = ? WHERE skill = ? AND step_key = ? AND line_seq = ?', r.t, r.s, r.k, r.n); return r.s; }],
  ['質問を置かない step に、問いかけの文がある', line('この内容で書き換えますか。')],
  ['入力を、質問の step でない step で聞く', ({ run, one }) => { const r = one("SELECT a.skill s, a.input i, s.step_key k FROM input_ask a JOIN step s ON s.skill = a.skill JOIN step_number n ON n.skill = s.skill AND n.step_key = s.step_key AND n.phase_no = 2 WHERE s.kind <> 'ユーザー確認' AND s.name NOT GLOB '*聞く*' LIMIT 1"); run('UPDATE input_ask SET step_key = ? WHERE skill = ? AND input = ?', r.k, r.s, r.i); return r.s; }],
  ['名前の最初の語が、決めた語の一覧にない', ({ run, K }) => { run("UPDATE skill SET name = 'copying-' || name WHERE name = ?", K); return `copying-${K}`; }],
  ['合格の条件が、「見るものが、状態。」の形でない', ({ run, one, K }) => { const r = one('SELECT phase_key k, max(seq) n FROM phase_condition WHERE skill = ? GROUP BY phase_key ORDER BY phase_key LIMIT 1 OFFSET 1', K); run('UPDATE phase_condition SET text = ? WHERE skill = ? AND phase_key = ? AND seq = ?', '指摘の一覧は、行を持つ。', K, r.k, r.n); }],
  ['step 2-1 が、「依頼を読み取る」でない', ({ run, one }) => { const r = one("SELECT s.skill s, s.step_key k FROM step s JOIN step_number n USING (skill, step_key) WHERE n.phase_no = 2 AND s.name = '依頼を読み取る' AND NOT EXISTS (SELECT 1 FROM step_common c WHERE c.skill = s.skill AND c.step_key = s.step_key) LIMIT 1") ?? one("SELECT s.skill s, s.step_key k FROM step s JOIN step_number n USING (skill, step_key) WHERE n.phase_no = 2 AND s.name = '依頼を読み取る' LIMIT 1"); run("UPDATE step SET name = '検査対象を聞く' WHERE skill = ? AND step_key = ?", r.s, r.k); return r.s; }],
  ['ツールの有無、導入、版を言う文に、ツールの名前を直に書いている*', line('node がないときは、次の行へ進む。')],
  // 登録のあとは、「仮」の行を足すこと自体を、トリガー sentence_type_origin_when が断る。それを外しても、版の登録が断ることを見る(写しの中だけ。終わると戻る)
  ['定型文の一覧にない文', ({ run, one, K }) => { const u = one("SELECT u.line_id l, u.n FROM sentence_use u JOIN sentence_line s ON s.id = u.line_id WHERE s.skill = ? AND s.tbl = 'step_line' AND u.pieces = 0 LIMIT 1", K); run('DROP TRIGGER sentence_type_origin_when'); run("INSERT INTO sentence_type(form, shape, origin) VALUES('象が歌う。', '象が歌う。', '仮')"); run('UPDATE sentence_use SET type_id = (SELECT max(id) FROM sentence_type) WHERE line_id = ? AND n = ?', u.l, u.n); }],
  ['共有のテストが不合格*', ({ run }) => { run('UPDATE shared_test_run SET exit_code = 1, failed = failed + 1, passed = passed - 1'); }],
  ['必要な物がないときに、聞かずに止まる(本文)', line('git がないときは、中止する。理由: git がない。ユーザーが次にすること: git をインストールしてから、もう一度実行する。')],
  ['必要な物の話が、通してよい形でない', line('git がないときは、git をインストールしてからもう一度実行してもらう。')],
  ['止まる行が、決まった形でない', line('見つからないときは、ここで中止する。あとは使う人に任せる。')],
  ['頭の 5 行のないスクリプト', ({ run, one }) => { const r = one("SELECT f.skill s, f.component c FROM skill_file f WHERE f.path GLOB 'scripts/*.mjs' AND f.path NOT GLOB 'scripts/*/*' LIMIT 1"); run('DELETE FROM component_head WHERE component = ?', r.c); return r.s; }],
  ['テストのないスクリプト', ({ run, one }) => { const r = one("SELECT f.skill s, t.path t FROM skill_file f JOIN skill_file t ON t.skill = f.skill AND t.path = 'scripts/tests/' || substr(f.path, 9, length(f.path) - 12) || '.test.mjs' WHERE f.path GLOB 'scripts/*.mjs' AND f.path NOT GLOB 'scripts/*/*' AND NOT EXISTS (SELECT 1 FROM sf_common_test c WHERE c.skill = f.skill AND c.name = t.path) LIMIT 1"); run('DELETE FROM skill_file WHERE skill = ? AND path = ?', r.s, r.t); return r.s; }],
  ['どの step も読まないリファレンス', ({ run, one }) => { const r = one("SELECT f.skill s, f.path p FROM skill_file f JOIN skill_reference r ON r.skill = f.skill AND r.path = f.path WHERE f.path GLOB 'references/*.md' AND (SELECT count(DISTINCT path) FROM skill_reference x WHERE x.skill = f.skill) > 1 LIMIT 1"); run('DELETE FROM skill_reference WHERE skill = ? AND path = ?', r.s, r.p); return r.s; }],
  ['step に結び付かないリファレンス', ({ run, one }) => { const r = one('SELECT u.skill s, u.seq n FROM reference_use u LIMIT 1'); run('DELETE FROM reference_use WHERE skill = ? AND seq = ?', r.s, r.n); return r.s; }],
  ['作る step のない中間成果物', ({ run, one }) => { const r = one("SELECT skill s, name n FROM artifact_step WHERE act = '作る' LIMIT 1"); run("DELETE FROM artifact_step WHERE skill = ? AND name = ? AND act = '作る'", r.s, r.n); return r.s; }],
  ['消す step のない中間成果物', ({ run, one }) => { const r = one("SELECT skill s, name n FROM artifact_step WHERE act = '消す' LIMIT 1"); run("DELETE FROM artifact_step WHERE skill = ? AND name = ? AND act = '消す'", r.s, r.n); return r.s; }],
  ['作る step のない最終出力', ({ run, one }) => { const r = one("SELECT w.skill s, w.output o FROM output_step w JOIN skill_output o ON o.skill = w.skill AND o.name = w.output WHERE o.kind = 'ファイル' AND instr(o.how, ' が') = 0 LIMIT 1"); run('DELETE FROM output_step WHERE skill = ? AND output = ?', r.s, r.o); return r.s; }],
  // 2027-01-01 に AI の確認から移した決まり(番号は、表 must_check の id)
  ['「はい」「いいえ」で答えられない問い', ask('使う手段は、どれか。')], ['「はい」「いいえ」で答えられない問い', ask('この観点は対象か対象外か')], ['「はい」「いいえ」で答えられない問い', ask('対象の名前を決める。')],
  ['別のファイルの項目を、識別で指さない', point(false)],
  ['70 番*', ({ run, one }) => { const r = one("SELECT k.skill s, k.form f FROM sf_link_col k WHERE k.side = '元' LIMIT 1"); return { k: r.s, late: () => run("DELETE FROM sf_fact WHERE skill = ? AND content_hash = ? AND path = ? AND kind = '形の欄'", r.s, H, r.f) }; }],
  ['全文を読む行の前で、リファレンスを使う', chapter(true)],
  ['スクリプトを、2 つ以上の step が使う', (o) => twice(o).s],
  ['2 つ以上の step が使う理由が、スクリプトの中身と合わない', (o) => { const r = twice(o); o.run("INSERT INTO script_many(skill, path, why) VALUES(?,?,'手順の進め方')", r.s, r.p); return r.s; }],
  ['step も例外の理由もないスクリプト', free(null)], ['step を受け持たない理由が、スクリプトの中身と合わない', free('ほかのスクリプトが読む')],
  ['step の文が実行するスクリプトに、使う step の行がない', ({ run, one }) => { const r = one(`SELECT r.skill s, r.owner_step_key k, r.target_path p FROM ref r JOIN step_line_all l ON l.skill = r.skill AND l.step_key = r.owner_step_key JOIN script_use u ON u.skill = r.skill AND u.path = r.target_path AND u.step_key = r.owner_step_key WHERE r.target_path GLOB 'scripts/*.mjs' AND instr(l.text, 'node "<SKILL.md があるフォルダ>/⟦' || r.ref_no || '⟧"') > 0 LIMIT 1`); run('DELETE FROM script_use WHERE skill = ? AND path = ? AND step_key = ?', r.s, r.p, r.k); return r.s; }],
  ['質問を置かない step が、ユーザーの回答を待つ', line('表示したら、回答を待つ。')], ['質問を置かない step が、ユーザーの回答を待つ', line('終了コード 1 のときは、番号をもう一度聞く。')],
  ['英語のツールの名前', line('mcp__slack__send で送る。')], ['ツールの呼び方が、表にない', line('文書を引くツールで、語を調べる。')], ['表にないツールを使う step に、ないときの動作がない', ownTool('文書を引くツールで、語を調べる。')],
  ['0 件で中止する step の番号が、文にない', zero(false)],
  ['一時フォルダを消さないテスト', tmpTest('')], ['書かないと決めた語(description の語)', said('活用の相談では、発動しない。')],
  ['決めた置き場にないファイル', ({ run, K }) => put(run, K, 'assets/資料/一覧.json', '{}\n')], ['見本の表にない見本', ({ run, K }) => put(run, K, 'samples/zz-見本.txt', '見本\n')],
  ['見出しが目次にないリファレンス', toc('決まり')], ['行き先の番号の step がない', line('終了コード 0 → step 9-9、ほか → 中止')],
  // 一覧に出すだけの決まりは、行が残っても、版の登録を止めない
  ['役割の行がないスキル', ({ run, K }) => { run('DELETE FROM skill_role WHERE skill = ?', K); }, '一覧'],
];
// 正しい例。1 件は [決まりの名前, 行を入れる関数]。入れたあとに、その決まりに当たらないことを見る(ほかの決まりに当たることは、問わない)
export const PASSES = [
  ['「はい」「いいえ」で答えられない問い', ask('この観点は、対象外か。')], ['「はい」「いいえ」で答えられない問い', ask('日付か日時か(はい → 日付)')], ['「はい」「いいえ」で答えられない問い', ask('どの画面の直しかが、依頼から決まるか。')],
  ['別のファイルの項目を、識別で指さない', point(true)], ['70 番*', () => {}],
  ['全文を読む行の前で、リファレンスを使う', chapter(false)],
  ['スクリプトを、2 つ以上の step が使う', (o) => { const r = twice(o); o.run("INSERT INTO script_many(skill, path, why) VALUES(?,?,'引数の違い')", r.s, r.p); return r.s; }],
  ['2 つ以上の step が使う理由が、スクリプトの中身と合わない', (o) => { const r = twice(o); o.run("INSERT INTO script_many(skill, path, why) VALUES(?,?,'引数の違い')", r.s, r.p); return r.s; }],
  ['step も例外の理由もないスクリプト', free('ほかのスクリプトが読む')],
  ['step を受け持たない理由が、スクリプトの中身と合わない', (o) => { free('ほかのスクリプトが読む')(o); put(o.run, o.K, 'scripts/zz-main.mjs', "import './zz-part.mjs';\n"); }],
  ['step の文が実行するスクリプトに、使う step の行がない', () => {}],
  ['質問を置かない step が、ユーザーの回答を待つ', line('回答を待たずに、次の行へ進む。')], ['質問を置かない step が、ユーザーの回答を待つ', line('外れた案は、step 5-2 へ戻って聞き直す。')],
  ['英語のツールの名前', line('slack:send で送る。')], ['ツールの呼び方が、表にない', line('ファイルの中身を検索するツールで、語を調べる。')],
  ['表にないツールを使う step に、ないときの動作がない', ownTool('文書を引くツールで、語を調べる。文書を引くツールがないときは、中止する。')],
  ['0 件で中止する step の番号が、文にない', zero(true)],
  ['一時フォルダを消さないテスト', tmpTest("fs.rmSync(dir, { recursive: true });\n")], ['書かないと決めた語(description の語)', said('使い方の相談では、発動しない。')],
  ['決めた置き場にないファイル', ({ run, K }) => put(run, K, 'assets/一覧.json', '{}\n')],
  ['見本の表にない見本', ({ run, one, K }) => { put(run, K, 'samples/zz-見本.txt', '見本\n'); run("INSERT INTO skill_sample(skill, seq, path, point, look, shown) SELECT ?, max(seq) + 1, 'samples/zz-見本.txt', '見本が分かること', '1 行目', '見本の行' FROM skill_sample WHERE skill = ?", K, K); }],
  ['見出しが目次にないリファレンス', toc('決まり', '例')], ['行き先の番号の step がない', line('終了コード 1 → 中止')],
];
