// 目的: 登録データの JSON ファイルを DB の行から作り、埋めた登録データを DB の行にして登録し、DB が止めた理由を空欄の場所と直し方にして返す。合否を決めるのは DB だけ
// 引数: 登録する.mjs 登録データ "<作業フォルダ>"。DB の場所は、設定ファイル(設定.mjs)が決め、DB がなければ、空の DB を作る。保存用と書き出しは、DB のファイルと同じフォルダに置く。登録データがなければ 1 回目の登録データを作り、あれば、その回の登録データを DB に当てる
// 読むもの: DB の表 sf_form_field、sf_form_rule、sf_form_fixed、作業フォルダの登録データと本体のファイル、../共通部品/
// 書くもの: 作業フォルダの登録データ、状態.json、記録.jsonl、置き場(通ったときだけ、書き出しと保存用)、置き場の下書き
// 終了コード: 0 は、次の登録データを作ったか、登録した。1 は、直す空欄がある。2 は引数の誤り
import { fileURLToPath } from 'node:url'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { common33, lib, read, saved, store, settings, receiver, work, dup, steps as fold } from './設計.mjs';
import { BOOL_COLUMNS, insert, japanese } from './列の値.mjs';
import { designFile } from './設計.mjs';
import { REASONS, bindTypes, loadTypeList } from './定型文.mjs';
import { isWholeQuote } from '../使うときの確かめ/確かめる.mjs';
const { openDb, q, setComponentRefs, sha } = lib; const { insertLine, numberer } = saved; const { dbPath, DIST, recordSharedTests, Stop } = store; const { dbFile } = settings; const { check, register } = receiver;

// 前提ツールの入れ方と出典は、設計担当のファイルの行を使う
const TOOL_HOSTS = JSON.parse(fs.readFileSync(designFile('確かめ/前提のツールの入れ方.json'), 'utf8')).行;
const ROOT = fileURLToPath(new URL('..', import.meta.url)); const COMMON = path.join(ROOT, '共通部品');
// 使うときの確かめは、共有の 1 本と決まりの .sql。配るのは、そのスキルが使う物だけで、テストは共有の側に 1 組だけ置く
const SHARED = path.join(ROOT, '使うときの確かめ'); const CHECK = 'scripts/shared/確かめる.mjs'; const GUIDE = 'references/前提ツールの入れ方.md';
export const SKILLS = process.env.SKILLS_ROOT ?? designFile('../../../../skills'); // 今あるスキルと、共通の部品のフォルダ
// この PC の設定に頼らないように、ツールの設定は、同梱のファイルを使う(環境変数があれば、そちらを使う)
const BUNDLED = path.join(ROOT, '同梱');
process.env.GUIDE_GENERATOR ??= path.join(BUNDLED, 'generating-skill-guide/scripts/generate-guide.mjs');
process.env.TEXTLINT_CONFIG ??= path.join(BUNDLED, 'textlint/.textlintrc.json');
process.env.SKILL_OUTPUT_CSS ??= path.join(BUNDLED, 'skill-output.css');

// 雛形が持つ共通の step(設計担当の 確かめ/雛形のstep.json)の行。文は 1 字も変えずに使い、行き先(to の鍵は「行の番号-項目の番号」か、選択肢の「行の番号」)と、フォルダの名前だけを入れる
// 同じ名前の step が 2 つあるときは、「使う所」が「新しいスキル」の物を使う(もう 1 つは、今の 33 本の文。33 本を直したら消す)
const seedLines = (name, skill, to = {}) => {
  const all = fold.SEEDS.filter((x) => x.名前 === name); const s = all.find((x) => x.使う所 === '新しいスキル') ?? all[0]; const of = (rows, seq) => rows.filter((x) => x.line_seq === seq).map(({ line_seq, line_kind, step_kind, ...x }) => x);
  return s.line.map((l) => ({ kind: l.kind, ...(l.text === undefined ? {} : { text: l.text.replaceAll('⟦フォルダ名⟧', skill).replaceAll('⟦#⟧', '⟦file:references/全スキル共通の決まり.md⟧') }),
    ...(l.kind === '行き先' ? { route: of(s.route, l.seq).map(({ item_seq, ...x }) => ({ ...x, ...(x.target === 'step' ? { target_step_key: to[`${l.seq}-${item_seq}`] } : {}) })) } : {}),
    ...(l.kind === '質問' ? { question: of(s.question, l.seq)[0] } : {}), ...(l.kind === '選択肢' ? { choice: of(s.choice, l.seq).map((x) => ({ ...x, ...(x.target === 'step' ? { target_step_key: to[l.seq] } : {}) }))[0] } : {}) }));
};

// ---- 登録データの 1 行目からの // の行を除いて読む ----
const readForm = (f) => JSON.parse(fs.readFileSync(f, 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n'));
const empty = (v) => v == null || v === '' || (Array.isArray(v) ? v.every(empty) : typeof v === 'object' && Object.values(v).every(empty));
const list = (v) => (Array.isArray(v) ? v.filter((x) => !empty(x)) : empty(v) ? [] : [v]);

// ---- 選べる値。表.列 の CHECK (列 IN (...)) か、値の表の中身 ----
function choices(db, src) {
  if (!src) return null; const [table, col] = src.split('.');
  const sql = db.prepare('SELECT sql FROM sqlite_master WHERE name = ?').get(table)?.sql ?? '';
  if (BOOL_COLUMNS[src]) return BOOL_COLUMNS[src];
  if (src === 'sf_value_flow.shape') return ['一覧', '1 つ', '件数'];
  if (src === 'skill_verb.verb') return q(db, "SELECT verb, work, change, main_kind FROM skill_verb ORDER BY verb").map((r) => `${r.verb}(${r.work}${r.main_kind ? `。主な出力の種類は ${r.main_kind}` : ''}${r.change !== 'どちらでも' ? `。受け取った物を${r.change}` : ''})`);
  const m = new RegExp(`\\b${col}\\b[^\\n]*?CHECK\\s*\\((?:[^\\n]*?\\s)?\\b${col}\\b\\s+IN\\s*\\(([^)]*)\\)`).exec(sql);
  if (m) return [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]).filter((v) => src !== 'data_col.type' || !['番号', '数'].includes(v));
  return q(db, `SELECT ${col} v FROM ${table}`).map((r) => r.v);
}
const fieldLine = (db, f) => { const c = choices(db, f.choices); return `${f.help || f.blank.split('.').pop().replace('[]', '')}。例: ${f.example.replace(/\n/g, '\\n')}${c ? `。選べる値: ${c.join(' / ')}` : ''}`; };

// 状態の欄は「件数が 3」のように、件数を続けて書く。数のないときは、DB が断る
const stateOf = (c) => { const m = /^件数が\s*(\d+)?/.exec(String(c.状態)); return m ? { state: '件数が', num: m[1] === undefined ? null : Number(m[1]) } : { state: c.状態, num: null }; };
const STATE_TEXT = { 件数が: (n) => `${n}件である`, 同じ: () => '同じである', '終了コードが 0': () => '終了コードが0である' };
const condText = (c) => { const { state, num } = stateOf(c); return `${c.見るもの}が、${STATE_TEXT[state]?.(num) ?? state}。`; };

// ---- 登録データを作る。空欄の場所(a[].b)から、入れ子の形にする ----
function makeForm(db, round, preset = {}) {
  const fields = q(db, 'SELECT * FROM sf_form_field WHERE form_round = ? ORDER BY seq', round); const tree = new Map();
  for (const f of fields) { let at = tree; const parts = f.blank.split('.'); parts.forEach((p, i) => { const key = p.replace('[]', ''); const isList = p.endsWith('[]');
    if (i === parts.length - 1) at.set(key, { leaf: f, isList }); else { if (!at.has(key)) at.set(key, { kids: new Map(), isList }); at = at.get(key).kids; } }); }
  const out = (node, ind, pre) => [...node].flatMap(([key, n], i, all) => {
    const comma = i < all.length - 1 ? ',' : ''; const given = pre?.[key];
    if (n.leaf) return [`${ind}// ${fieldLine(db, n.leaf)}`, `${ind}${JSON.stringify(key)}: ${JSON.stringify(given ?? (n.isList ? [''] : ''))}${comma}`];
    if (!n.isList) return [`${ind}${JSON.stringify(key)}: {`, ...out(n.kids, `${ind}  `, given), `${ind}}${comma}`];
    const items = given ?? [undefined];
    return [`${ind}${JSON.stringify(key)}: [`, ...items.flatMap((it, k) => [`${ind}  {`, ...out(n.kids, `${ind}    `, it), `${ind}  }${k < items.length - 1 ? ',' : ''}`]), `${ind}]${comma}`];
  });
  const head = [`// 登録データの JSON ファイル ${round} 回目。"" の所を埋める。使わない空欄は "" のままにする。繰り返す項目は、{ } ごと(または値を)追加する。// の行は説明`];
  return [...head, '{', ...out(tree, '  ', preset), '}', ''].join('\n');
}

// ---- 登録データを DB の行にする。1 行ごとに、止まった理由を、空欄の場所と一緒に集める ----
export function fillForms(db, op) {
  const { forms, dir, round } = op;
  const errors = []; const at = (blank, fn) => { try { return fn(); } catch (e) { errors.push({ blank, why: japanese(e.message) }); return undefined; } };
  const X = Object.fromEntries(q(db, 'SELECT name, value FROM sf_form_fixed').map((r) => [r.name, r.value]));
  const [f1, f2 = { phase: [] }, f3 = { プログラム: [] }] = forms; const skill = String(f1.名前 ?? ''); const verb = skill.split('-')[0];
  const dummy = '仮の説明の文。発動する場面は、仮のとき。発動しない場面は、仮のとき。';
  if (at('名前', () => insert(db, 'skill', { name: skill, form: 'phase と step', title: f1.題 ?? '', description: dummy, purpose: '仮の目的' })) === undefined && errors.length) throw stopWith(errors);
  const change = db.prepare('SELECT change c FROM skill_verb WHERE verb = ?').get(verb)?.c;
  at('扱う対象', () => insert(db, 'skill_role', { skill, verb, one_per_target: db.prepare('SELECT one_per_target o FROM skill_verb WHERE verb = ?').get(verb)?.o ?? 0, target: f1.扱う対象 }));
  const inputs = list(f1.入力); const outputs = list(f1.出力); const report = X['完了の報告 名'];
  inputs.forEach((r, k) => at(`入力[${k}]`, () => insert(db, 'skill_input', { skill, seq: k + 1, name: r.名前, kind: r.種類, required: r.必須か任意か, how: r.受け取り方, fallback: r.読み取れないときの動作 })));
  outputs.forEach((r, k) => at(`出力[${k}]`, () => insert(db, 'skill_output', { skill, seq: k + 1, name: r.名前, kind: r.種類, kind_detail: r.表示の種類 || null, how: r.見分け方, zero_ok: r['0件でもよいか'] })));
  at('出力(完了の報告)', () => insert(db, 'skill_output', { skill, seq: outputs.length + 1, name: report, kind: 'チャットへの表示', kind_detail: report, how: X['完了の報告 見分け方'], zero_ok: 'いいえ' }));
  at('目的(だれが、できること、主な入力、主な出力)', () => insert(db, 'purpose', { skill, who: f1.だれが, can: f1.できること, main_output: f1.主な出力, main_input: f1.主な入力 }));
  list(f1.発動する場面).forEach((s, k) => at(`発動する場面[${k}]`, () => insert(db, 'scene', { skill, seq: k + 1, says: s })));
  list(f1.発動しない場面).forEach((s, k) => at(`発動しない場面[${k}]`, () => insert(db, 'not_scene', { skill, seq: k + 1, ask: s.依頼, why: s.理由 })));
  at('扱わない依頼', () => insert(db, 'skill_bullet', { skill, section: 'できないこと', seq: 1, text: `扱わない依頼: ${f1.扱わない依頼}` }));
  at('扱えない入力', () => insert(db, 'skill_bullet', { skill, section: 'できないこと', seq: 2, text: `扱えない入力: ${f1.扱えない入力}` }));
  at('依頼の文の例', () => insert(db, 'skill_text', { skill, section: '使い方の例', seq: 1, kind: '文', text: `依頼の文の例: ${f1.依頼の文の例}` }));
  at('発動する場面と発動しない場面から組み立てる説明', () => db.prepare('UPDATE skill SET purpose = coalesce((SELECT line FROM purpose_line WHERE skill = ?1), purpose), description = coalesce((SELECT line FROM description_line WHERE skill = ?1), description) WHERE name = ?1').run(skill));

  // ---- ファイル(部品)。中身は、このスキルだけのもの ----
  const file = (p, body, blank) => at(blank ?? p, () => { if (db.prepare('SELECT 1 FROM skill_file WHERE skill = ? AND path = ?').get(skill, p)) return; const b = Buffer.from(body); const h = sha(b); const name = `${skill}/${p}`;
    db.prepare('INSERT INTO content(hash, size, body) VALUES(?,?,?) ON CONFLICT DO NOTHING').run(h, b.length, b); insert(db, 'component', { name, owner_skill: skill, hash: h }); insert(db, 'skill_file', { skill, path: p, source: '部品', component: name }); setComponentRefs(db, name, b.toString('utf8')); });
  const common = (p) => file(p, fs.readFileSync(path.join(COMMON, p.replace(/^(references|scripts)\//, ''))));
  for (const [p, source] of [['SKILL.md', '組み立て'], ['assets/合格の条件.md', '組み立て'], ['assets/guide/構成.md', '組み立て'], ['assets/guide/認定.json', '組み立て'], ['guide.html', 'ほかのスクリプトが作る']]) at(p, () => insert(db, 'skill_file', { skill, path: p, source }));
  const shared = (n) => file(`scripts/shared/${n}`, fs.readFileSync(path.join(SHARED, n)));
  common('references/全スキル共通の決まり.md'); shared('最終出力.sql');
  // 雛形の共通の step が指すファイルは、スキルの中でなく、共通のフォルダに置く。中身は、今あるスキルと同じ物(skills/共通)の全部とし、読んで通した行(読んだ行.tsv)も一緒に入れる。DB にもうあるときは、足さない
  at('共通のファイル', () => { if (q(db, 'SELECT 1 FROM sf_common_file LIMIT 1').length) return; const files = common33.readCommon(SKILLS); if (!files.has(CHECK) || !files.has(GUIDE)) throw new Error(`共通の部品 ${CHECK} か ${GUIDE} が、${path.join(SKILLS, '共通')} にない`);
    lib.loadCommon(db, files); common33.registerTestParts(db); read.loadRead(db, read.readRead(), true); });
  // 共有のプログラムは、今の中身の共有の側のテストを動かした記録がないと、DB が版を断る。事実を毎回足し、合否は DB が決める
  // 記録の部品は、「共通/scripts/shared/」の形の置き場だけを数えるので、その形の一時フォルダに、配るのと同じ共通のプログラムと、このフォルダの決まりを並べて動かす。動かすのは、新しいスキルが使う確かめのテストだけ
  at('共有のテストの記録', () => { const tmp = fs.mkdtempSync(path.join(os.tmpdir(), '共有のテスト-')); const top = path.join(tmp, '共通', 'scripts'); const to = path.join(top, 'shared');
    try { fs.cpSync(path.join(SKILLS, '共通', 'scripts'), top, { recursive: true, filter: (f) => path.basename(f) !== 'tests' }); fs.mkdirSync(path.join(to, 'tests')); for (const n of ['判定.sql', '最終出力.sql', ...['判定', '最終出力', '直接実行'].map((t) => `tests/${t}.test.mjs`)]) fs.copyFileSync(path.join(SHARED, n), path.join(to, n)); recordSharedTests(db, to); } finally { fs.rmSync(tmp, { recursive: true, force: true }); } });

  // ---- phase と step の骨組み。最初の 2 つと最後は雛形が決め、間は 2 回目の登録データ ----
  const required = inputs.filter((r) => r.必須か任意か === '必須').map((r) => r.名前);
  // 雛形が持つ共通の step。鍵は、この部品の中での呼び名。前提ツールの 4 つは、最初の phase に並べる
  const SEED_STEPS = { first: '全スキル共通の決まりを読む', tools: '前提ツールがあるかを探す', ask: '不足している前提ツールをインストールするかをユーザーに聞く', install: '不足している前提ツールをインストールする', make: '一時フォルダを作る', clean: '中間成果物を消す', last: '最終出力を確かめて完了を報告する' };
  const FIRST = { first: {}, tools: { '3-1': 's2-1', '3-2': 's1-3' }, ask: { 2: 's1-4' }, install: { '7-1': 's2-1' } };
  const temp = list(f2.phase).some((p) => list(p.step).some((s) => list(s.作る値).length || (s.種別 === 'AI' && !empty(s.判断))));
  const phases = [{ key: 'p1', name: X['phase1 名'], conds: [X['phase1 条件'], X['phase1 条件 前提ツール']], steps: Object.keys(FIRST).map((fixed, k) => ({ key: `s1-${k + 1}`, name: SEED_STEPS[fixed], kind: fixed === 'ask' ? 'ユーザー確認' : '固定', fixed })) },
    { key: 'p2', name: X['phase2 名'], conds: required.length ? required.map((n) => X['phase2 条件'].replace('<名前>', n)) : [X['phase2 条件 任意だけ']], steps: [{ key: 's2-1', name: X['step2-1 名'], kind: 'AI', fixed: 'read' }] }];
  list(f2.phase).forEach((p, i) => phases.push({ key: `p${i + 3}`, name: p.名前, conds: list(p.合格の条件).map(condText), looks: list(p.合格の条件), blank: `phase[${i}]`,
    steps: list(p.step).map((s, j) => ({ key: `s${i + 3}-${j + 1}`, name: s.名前, kind: s.種別, src: s, blank: `phase[${i}].step[${j}]` })) }));
  // 一時フォルダは、最初に使う phase の始めに作り、完了の報告の前の phase の終わりに消す。phase 2 に置くと、依頼の読み取りとつながらないまとまりになり、44 番に断られる
  if (temp) { phases[2].steps.unshift({ key: 's2-2', name: SEED_STEPS.make, kind: '固定', fixed: 'make' }); const p = phases.at(-1); p.steps.push({ key: `s${phases.length}-${p.steps.length + 1}`, name: SEED_STEPS.clean, kind: '固定', fixed: 'clean' }); }
  const lastNo = phases.length + 1; const last = { key: `s${lastNo}-1`, name: SEED_STEPS.last, kind: '固定', fixed: 'last' };
  phases.push({ key: `p${lastNo}`, name: X['最後の phase 名'], conds: [X['最後の条件']], steps: [last] });
  const steps = phases.flatMap((p) => p.steps.map((s) => ({ ...s, phase: p.key }))); const clean = steps.find((s) => s.fixed === 'clean'); const install = steps.find((s) => s.fixed === 'install');
  phases.forEach((p, i) => at(`${p.blank ?? p.name}.名前`, () => insert(db, 'phase', { skill, phase_key: p.key, seq: i + 1, name: p.name })));
  for (const p of phases) p.steps.forEach((s, j) => at(`${s.blank ?? s.name}.種別と名前`, () => insert(db, 'step', { skill, step_key: s.key, phase_key: p.key, seq: j + 1, name: s.name, kind: s.kind })));
  for (const p of phases) p.conds.forEach((c, k) => at(`${p.blank ?? p.name}.合格の条件[${k}]`, () => insert(db, 'phase_condition', { skill, phase_key: p.key, seq: k + 1, text: c })));

  // ---- 値、入力の使い方、出力を作る step ----
  const maker = new Map(); const uses = [];
  const flows = new Map(); const counts = new Set(); const isFinal = round === 3 || (round === 2 && !steps.some((s) => s.src?.プログラム));
  for (const s of steps) list(s.src?.作る値).forEach((v, k) => { if (maker.has(v)) return; maker.set(v, s.key); at(`${s.blank}.作る値`, () => insert(db, 'step_value', { skill, name: v, step_key: s.key }));
    const written = [].concat(s.src.作る値の形 ?? [])[k]; if (written === '件数') counts.add(v); const shape = written === '件数' ? '1 つ' : written; const writer = s.kind === 'AI' ? (empty(s.src.判断?.問い) ? '書く手段がない' : 'AI が書く') : s.src.プログラム ? 'プログラムが書く' : '書く手段がない';
    const p = `<一時フォルダのパス>/${v}.json`; flows.set(v, { shape, path: p });
    at(`${s.blank}.作る値の形`, () => insert(db, 'sf_value_flow', { skill, name: v, step_key: s.key, writer, shape: shape ?? '', path: p })); });
  const inputNames = new Set(inputs.map((r) => r.名前));
  for (const r of inputs) at('入力', () => insert(db, 'input_use', { skill, input: r.名前, step_key: 's2-1' }));
  for (const n of required) if (!maker.has(n)) { maker.set(n, 's2-1'); at('入力', () => insert(db, 'step_value', { skill, name: n, step_key: 's2-1' })); }
  // 1 回目の登録データには手順がないので、値を読み取る手順 2-1 が使う側になる。2 回目からは、手順の「使う値」が使う側になる
  if (steps.every((s) => s.fixed)) for (const n of required) at('入力', () => db.prepare('INSERT OR IGNORE INTO step_value_use(skill, name, step_key) VALUES(?,?,?)').run(skill, n, 's2-1'));
  for (const s of steps) for (const v of list(s.src?.使う値)) {
    if (inputNames.has(v)) at(`${s.blank}.使う値`, () => { insert(db, 'input_use', { skill, input: v, step_key: s.key }); if (required.includes(v)) insert(db, 'step_value_use', { skill, name: v, step_key: s.key }); });
    else if (maker.has(v)) { uses.push([v, s]); at(`${s.blank}.使う値`, () => { try { insert(db, 'step_value_use', { skill, name: v, step_key: s.key }); } catch (e) { throw new Error(`「${v}」は使えない。${e.message}`); } }); }
    else errors.push({ blank: `${s.blank}.使う値`, why: `「${v}」は、入力の名前でも、前の step の「作る値」でもない` });
  }
  const outputNames = new Set(outputs.map((r) => r.名前));
  for (const s of steps) for (const o of list(s.src?.作る出力)) { if (!outputNames.has(o)) errors.push({ blank: `${s.blank}.作る出力`, why: `「${o}」は、1 回目の出力の名前にない` });
    else at(`${s.blank}.作る出力`, () => insert(db, 'output_step', { skill, output: o, step_key: s.key, changes_existing: change === '変える' && o === f1.主な出力 ? 1 : 0 })); }
  at('最後の step', () => insert(db, 'output_step', { skill, output: report, step_key: last.key, changes_existing: 0 }));
  for (const s of steps) { const role = s.fixed === 'last' ? '報告' : s.fixed === 'clean' ? '片付け' : s.fixed ? '準備' : s.src?.役割; if (role) at(`${s.blank ?? s.name}.役割`, () => insert(db, 'step_role', { skill, step_key: s.key, role })); }

  // ---- AI の step の問いと結果の形、プログラム ----
  const ai = steps.filter((s) => s.kind === 'AI' && !s.fixed && !empty(s.src?.判断));
  const programs = new Map(list(f3.プログラム).map((p) => [p.ファイル, p]));
  const flowSteps = steps.filter((s) => !s.fixed && [...list(s.src?.使う値), ...list(s.src?.作る値)].some((v) => flows.has(v)));
  // 最終出力の見分け方の <名前> は、入力の名前。最後の step が使う値として登録する
  const placeholders = [...new Set(outputs.flatMap((o) => [...String(o.見分け方).matchAll(/<([^<>]+)>/g)].map((m) => m[1])))];
  outputs.forEach((o, k) => { for (const m of String(o.見分け方).matchAll(/<([^<>]+)>/g)) if (!inputNames.has(m[1])) errors.push({ blank: `出力[${k}].見分け方`, why: `<${m[1]}> が、入力の名前にない` }); });
  for (const n of placeholders.filter((x) => inputNames.has(x))) { if (!maker.has(n)) { maker.set(n, 's2-1'); at('出力[].見分け方', () => insert(db, 'step_value', { skill, name: n, step_key: 's2-1' })); } at('出力[].見分け方', () => db.prepare('INSERT OR IGNORE INTO step_value_use(skill, name, step_key) VALUES(?,?,?)').run(skill, n, last.key)); }
  if (temp) { maker.set('一時フォルダのパス', 's2-2'); at('一時フォルダ', () => insert(db, 'step_value', { skill, name: '一時フォルダのパス', step_key: 's2-2' })); for (const s of new Set([...ai, ...flowSteps, clean])) at('一時フォルダ', () => insert(db, 'step_value_use', { skill, name: '一時フォルダのパス', step_key: s.key })); }
  // 最後の step のコマンドが使う値「作業フォルダ」を、値として登録する
  maker.set('作業フォルダ', 's2-1'); at('作業フォルダ', () => insert(db, 'step_value', { skill, name: '作業フォルダ', step_key: 's2-1' })); at('作業フォルダ', () => insert(db, 'step_value_use', { skill, name: '作業フォルダ', step_key: last.key }));
  if (ai.length) shared('判定.sql');
  for (const s of ai) {
    const j = s.src.判断; s.result = list(s.src.作る値)[0] ?? `${s.name}の結果`; s.ref = `references/${s.result}の決め方.md`; s.schema = `references/${s.result}の形.schema.json`; s.json = flows.get(s.result)?.path ?? `<一時フォルダのパス>/${s.result}.json`;
    s.over = j.対象 ? flows.get(j.対象)?.path ?? `<一時フォルダのパス>/${j.対象}.json` : null;
    if (j.対象) at(`${s.blank}.判断.対象`, () => insert(db, 'sf_judge_over', { skill, step_key: s.key, name: j.対象, key_col: j.対象の鍵 ?? '' }));
    const { cols, errors: colErrors } = resultCols(s.src, inputs);
    for (const e of colErrors) errors.push({ blank: `${s.blank}.${e.key}`, why: e.why });
    for (const c of cols) if (['番号', '数'].includes(c.種類)) errors.push({ blank: `${s.blank}.判断.結果の欄[].種類`, why: `欄「${c.名前}」の種類「${c.種類}」は使えない。「選択肢」「引用」「文章」から選ぶ。もとの行は、「判断.対象の鍵」の欄で指す` });
    if (!cols.length) errors.push({ blank: `${s.blank}.判断.結果の欄`, why: '結果の欄が 1 つもない' });
    const one = { type: 'object', required: cols.map((c) => c.名前), additionalProperties: false, properties: Object.fromEntries(cols.map((c) => [c.名前, c.source ? { type: 'string', ...(c.need ? {} : { minLength: 1 }), description: '拠り所の引用', 元: c.source, ...(c.need ? { 要る答え: c.need } : {}) } : c.種類 === '選択肢' ? { type: 'string', enum: list(c.選べる値) } : c.種類 === '引用' ? { type: 'string', minLength: 1, description: '引用' } : c.種類 === '数' ? { type: 'integer' } : { type: 'string', minLength: 1 }])) };
    const schema = s.over ? { type: 'array', items: one } : one;
    file(s.schema, `${JSON.stringify(schema, null, 2)}\n`, `${s.blank}.判断.結果の欄`);
    file(s.ref, [`# ${s.result}の決め方`, '', '## 判定の基準', '', `- 問い: ${j.問い}`, `- 基準: ${j.基準}`, `- 当たる例: ${j.当たる例}`, `- 当たらない例: ${j.当たらない例}`, `- 境目の例: ${j.境目の例}`, ''].join('\n'), `${s.blank}.判断`);
    at(`${s.blank}.判断`, () => insert(db, 'reference_chapter', { component: `${skill}/${s.ref}`, seq: 1, title: '判定の基準' })); // 章の行は、直しのあとに、DB のスクリプトが作り直す
    at(`${s.blank}.判断.問い`, () => insert(db, 'judge_question', { skill, step_key: s.key, seq: 1, question: j.問い, base: j.基準, hit: j.当たる例, miss: j.当たらない例, edge: j.境目の例 }));
    for (const a of ['はい', 'いいえ', '決まらない']) at(`${s.blank}.判断.問い`, () => insert(db, 'judge_answer', { skill, step_key: s.key, seq: 1, answer: a, next_seq: null }));
    s.cols = cols;
  }
  // ---- 文の中の参照を番号にするため、プログラムの部品を先に置く ----
  const users = new Map(); for (const s of steps) if (s.src?.プログラム) users.set(s.src.プログラム, [...(users.get(s.src.プログラム) ?? []), s]);
  if (round === 3) for (const [name, ss] of users) {
    const p = programs.get(name); if (!p) { errors.push({ blank: 'プログラム[].ファイル', why: `step「${ss[0].name}」のプログラム ${name} が、3 回目の登録データにない` }); continue; }
    const args = argsOf(ss[0].src, inputNames);
    const body = (key, purpose) => { const f = path.resolve(dir, p[key] ?? ''); if (!p[key] || !fs.existsSync(f)) { errors.push({ blank: `プログラム[${name}].${key}`, why: `ファイル ${p[key] || '(未記入)'} がない(登録データのフォルダからのパス)` }); return null; }
      const code = fs.readFileSync(f, 'utf8').replace(/^#!.*\n/, '');
      return ['#!/usr/bin/env node', `// 目的: ${purpose}`, `// 引数: ${key === '本体のファイル' ? args : 'なし'}`, `// 読むもの: ${key === '本体のファイル' ? p.読むもの : 'テストが作る一時フォルダ'}`, `// 書くもの: ${key === '本体のファイル' ? p.書くもの : '一時フォルダ(終わる前に消す)'}`, `// 終了コード: ${key === '本体のファイル' ? p.終了コード : '0 はすべて合格。1 は不合格がある'}`, code].join('\n'); };
    const main = body('本体のファイル', p.目的); const test = body('テストのファイル', `${name} の終了コードと出力を確かめる`);
    if (main) file(`scripts/${name}`, main, `プログラム[${name}].本体のファイル`); if (test) file(`scripts/tests/${name.replace(/\.mjs$/, '')}.test.mjs`, test, `プログラム[${name}].テストのファイル`);
  }
  // ---- 使うファイルの表(スクリプトとリファレンス) ----
  const refsOf = (ss) => ss.map((s) => `⟦step:${s.key}⟧`).join('、');
  const num = numberer(db, skill); let noteSeq = 0; let refSeq = 0;
  // 共通のフォルダのファイルは、部品の目的を引けないので、役割を書く(空のままだと、書き出した 構成.md を読み直せない)
  const COMMON_ROLE = '最終出力、AI の結果の形、前提ツールの版を確かめる、全スキルで共有のプログラム';
  const note = (p, ss) => at(`使うスクリプト ${p}`, () => insert(db, 'skill_script_note', { skill, seq: ++noteSeq, path: p, steps: num(refsOf(ss)), ...(p === CHECK ? { role: COMMON_ROLE } : {}) }));
  note(CHECK, [phases[0].steps[1], install, ...ai, last]); at('共有の確かめ', () => insert(db, 'script_many', { skill, path: CHECK, why: ai.length ? 'AI の結果の確かめ' : '前提ツールの確かめ' }));
  for (const [name, ss] of users) if (db.prepare('SELECT 1 FROM skill_file WHERE skill = ? AND path = ?').get(skill, `scripts/${name}`)) note(`scripts/${name}`, ss);
  at('リファレンス', () => insert(db, 'skill_reference', { skill, seq: ++refSeq, path: 'references/全スキル共通の決まり.md', chapter: 'なし(全文を読む)', chapter_kind: '全スキル共通の決まり', reason: '全スキル共通の決まり', content: 'どのスキルも読む決まり', steps: 'すべての step' }));
  if (temp) at('一時フォルダ', () => insert(db, 'skill_artifact', { skill, seq: 1, name: '一時フォルダ', place: `\`<OS の一時フォルダ>/${skill}-<乱数>/\``, made_in: num('⟦step:s2-2⟧'), removed_in: num(`⟦step:${clean.key}⟧`) }));
  for (const s of ai) at(`${s.blank}.判断`, () => insert(db, 'skill_reference', { skill, seq: ++refSeq, path: s.ref, chapter: '判定の基準', chapter_kind: '判定の基準', reason: '判断の基準と結果の形', content: '問い、基準、例', steps: num(`⟦step:${s.key}⟧`) }));
  for (const s of ai) {
    const place = s.json; at(`${s.blank}.判断`, () => insert(db, 'skill_artifact', { skill, seq: ai.indexOf(s) + 2, name: s.result, place, made_in: num(`⟦step:${s.key}⟧`), removed_in: num(`⟦step:${clean.key}⟧`) }));
    at(`${s.blank}.判断`, () => insert(db, 'step_result', { skill, step_key: s.key, artifact: s.result, schema_path: s.schema, check_path: CHECK }));
    at(`${s.blank}.判断`, () => insert(db, 'data_thing', { skill, name: s.result, path: place, artifact: s.result, schema_path: s.schema }));
    const consumers = [...new Set(uses.filter(([v]) => maker.get(v) === s.key).map(([, u]) => u.key))];
    for (const c of s.cols) { const b = `${s.blank}.判断.結果の欄[${c.名前}]`;
      at(b, () => insert(db, 'data_col', { skill, thing: s.result, col: c.名前, type: c.種類, required: 1 }));
      if (c.quote) at(b, () => insert(db, 'sf_col_quote', { skill, step_key: s.key, col: c.名前, source: c.source ?? null, needed: c.need ? 1 : 0 }));
      at(b, () => insert(db, 'col_write', { skill, thing: s.result, col: c.名前, step_key: s.key, by_ai: 1 }));
      for (const k of consumers) at(b, () => insert(db, 'col_use', { skill, step_key: k, thing: s.result, col: c.名前, how: '表示する' })); }
  }
  // ---- 見本と残るファイル ----
  outputs.forEach((o, k) => {
    if (o.種類 === 'ファイル' || o.種類 === 'フォルダ') { const writer = steps.some((s) => s.src?.プログラム && list(s.src.作る出力).includes(o.名前)) ? 'スクリプト' : '実行者';
      at(`出力[${k}].ファイルの形`, () => insert(db, 'kept_file', { skill, name: o.名前, ext: o.ファイルの形, writer })); }
    // 見本のファイル名は、見分け方のパスのファイル名(guide.html を作るスクリプトが、この名前で、見本と最終出力を結ぶ)
    const base = o.種類 === 'ファイル' ? path.posix.basename(/`([^`]+)`/.exec(String(o.見分け方))?.[1] ?? '').replace(/<[^<>]+>|\*/g, '見本') : '';
    const p = `samples/${/\.(txt|html)$/.test(base) ? base : `${o.名前}.txt`}`; const sample = String(o.見本の中身 ?? '');
    if (!sample.trim()) return errors.push({ blank: `出力[${k}].見本の中身`, why: '見本の中身がない' });
    const seen = sampleSight(p, sample); if (!seen) return errors.push({ blank: `出力[${k}].見本の中身`, why: 'HTML の見本の body に、字だけを持つ要素(h1 など)がない。画面で最初に見せる題を、h1 に書く' });
    file(p, sample.endsWith('\n') ? sample : `${sample}\n`, `出力[${k}].見本の中身`);
    at(`出力[${k}].見本の中身`, () => insert(db, 'skill_sample', { skill, seq: k + 1, path: p, point: `${o.名前}の形が分かる`, ...seen }));
  });

  // ---- step の手順の行 ----
  const stop = (why) => ({ kind: '行き先', route: [{ cond: '終了コード', exit_code: 0, target: '次の行' }, { cond: 'ほか', target: '中止', target_note: why }] });
  const run = (p, args) => ({ kind: '文', text: `\`node "<SKILL.md があるフォルダ>/${p === CHECK ? `../共通/${p}` : `⟦file:${p}⟧`}"${args ? ` ${args}` : ''}\` を実行する。` });
  const text = (t) => ({ kind: '文', text: t });
  const autoTexts = new Set();
  for (const s of steps) {
    let lines;
    if (s.fixed === 'read') lines = [text(X['step2-1 文']), text(X['step2-1 文2']), ...(required.length ? [] : [text(X['step2-1 作業フォルダ'])])];
    else if (s.fixed) lines = seedLines(s.name, skill, FIRST[s.fixed]);
    else {
      lines = [];
      if (s.result) lines.push(text(`リファレンス \`⟦file:${s.ref}⟧\` の「判定の基準」の章を、ファイルを読むツールで全文読む。`));
      // プログラムのない step は、使う値を読む文を 1 件ずつ書く(プログラムの step は、コマンドの引数に出る)
      const auto = (t) => { autoTexts.add(t); return text(t); };
      if (!s.src.プログラム) for (const v of list(s.src.使う値)) {
        if (flows.has(v)) lines.push(auto(`実行者は、\`${flows.get(v).path}\` から「${v}」を読む。`));
        else if (inputNames.has(v)) lines.push(auto(inputs.find((r) => r.名前 === v).種類 === '既存のファイル' ? `「${v}」のファイルを、ファイルを読むツールで全文読む。` : `実行者は、「${v}」の値を読む。`));
      }
      lines.push(...list(s.src.手順の文).map(text));
      if (s.over) lines.push(text(`実行者は、「${s.result}」の欄「${s.src.判断.対象の鍵}」に、もとの行の「${s.src.判断.対象の鍵}」と同じ値を書く。`));
      for (const c of s.cols ?? []) if (c.quote) lines.push(auto(`実行者は、「${s.result}」の欄「${c.名前}」に、${c.source ? `「${c.source}」のファイル` : 'もとの行'}の 1 文か 1 行の全体を書き写す。`), ...(c.need ? [auto(`欄「${c.need.欄}」が「${c.need.値.join('」か「')}」でない行で、書き写す文がないときは、欄「${c.名前}」を空にする。`)] : []));
      if (s.result) lines.push(text(`「${s.result}」(判定の JSON)を \`${s.json}\` に書く。`), run(CHECK, `"<SKILL.md があるフォルダ>/⟦file:scripts/shared/判定.sql⟧" --終了 形=2 --終了 もと=2 "形=<SKILL.md があるフォルダ>/⟦file:${s.schema}⟧" "結果=${s.json}"${s.over ? ` "もと=${s.over}" "鍵:=${s.src.判断.対象の鍵}"` : ''}${s.cols.filter((c) => c.source).map((c) => ` "元:${c.source}:=<${c.source}>"`).join('')}`), { kind: '行き先', route: [{ cond: '終了コード', exit_code: 0, target: '次の行' }, { cond: '終了コード', exit_code: 1, target: 'step', target_step_key: s.key, target_note: '標準出力の欄「問題」のとおりに結果を直して、もう一度確かめる。2 回直しても 1 のときは、中止する' }, { cond: 'ほか', target: '中止', target_note: '標準エラーの行と、標準出力の欄「問題」を、ユーザーに見せる' }] });
      const prog = s.src.プログラム;
      if (prog && db.prepare('SELECT 1 FROM skill_file WHERE skill = ? AND path = ?').get(skill, `scripts/${prog}`)) lines.push(run(`scripts/${prog}`, argsOf(s.src, inputNames)), stop('標準エラーの行を、ユーザーに見せる'));
      else if (prog && !lines.length) lines.push(text('実行者は、プログラムを実行する。'));
      const ask = s.src.質問;
      if (!empty(ask)) { lines.push({ kind: '質問', question: { text: ask.文, select_mode: ask.複数を選べる || '1 つだけ選ぶ', other_answer: ask.ほかの回答 } });
        for (const c of list(ask.選択肢)) { const to = c.行き先 === '中止' ? null : steps.find((x) => x.name === c.行き先); if (c.行き先 !== '中止' && !to) errors.push({ blank: `${s.blank}.質問.選択肢`, why: `行き先「${c.行き先}」という step がない` });
          lines.push({ kind: '選択肢', choice: { name: c.名前, recommended: c.推奨 === 'true' || c.推奨 === true ? 1 : 0, target: to ? 'step' : '中止', target_step_key: to?.key ?? null, reason: c.理由 || null, next_action: c.次にすること || null } }); } }
    }
    if (!lines.length) errors.push({ blank: `${s.blank}.手順の文`, why: 'この step に、手順の文もプログラムもない' });
    const own = list(s.src?.手順の文).map(String);
    writtenLines.set(s.key, lines.map((l) => ({ text: l.text ?? '', index: l.kind === '文' ? own.indexOf(l.text) : -1 })));
    lines.forEach((l, k) => at(`${s.blank ?? s.name}.手順`, () => insertLine(db, skill, s.key, k + 1, l, num, insert)));
  }
  // 前提ツールの node の行は、書き手に書かせない。下限の版は、共有の 確かめる.mjs が要る版(node:sqlite)。使う step は、node のコマンドがある step
  at('前提ツール', () => {
    db.prepare("INSERT INTO tool(name, class, min_version, check_command) VALUES('node', '前提', '22.13.0', 'node --version') ON CONFLICT DO NOTHING").run();
    db.prepare("INSERT INTO sf_tool_min_series(tool, major, min_version) VALUES('node', 23, '23.5.0') ON CONFLICT DO NOTHING").run();
    for (const h of TOOL_HOSTS.filter((x) => x.tool === 'node')) db.prepare('INSERT INTO tool_host(tool, os, manager, package, source) VALUES(?, ?, ?, ?, ?) ON CONFLICT DO NOTHING').run(h.tool, h.os, h.manager, h.package, h.source);
    insert(db, 'skill_tool', { skill, tool: 'node', seq: 1, class: '前提' });
    db.prepare("INSERT INTO skill_tool_step(skill, tool, step_key) SELECT DISTINCT skill, 'node', step_key FROM step_line_all WHERE skill = ? AND text GLOB '*`node *'").run(skill);
  });
  // 2 か所以上に書いてよい文(ビュー shared_text)は、番号の印の中だけを空にした形で登録する
  const share = (text) => { const body = text.replace(/⟦[^⟧]*⟧/g, '⟦⟧'); if (text.length >= 40) db.prepare('INSERT INTO shared_text(body) SELECT ?1 WHERE NOT EXISTS (SELECT 1 FROM shared_text WHERE body = ?1)').run(body); };
  for (const s of steps.filter((x) => x.fixed === 'read')) at(`${s.name}.定型の文`, () => { for (const l of q(db, "SELECT text FROM step_line_all WHERE skill = ? AND step_key = ? AND kind = '文'", skill, s.key)) share(l.text); });
  // 自動で書く文のうち、40 字以上の物は、雛形が決めた文として登録する(2 つの step が同じ値を読むと、同じ文になる)
  for (const t of autoTexts) share(num(t));
  if (ai.some((s) => s.cols.some((c) => c.source))) at('拠り所の引用', () => insert(db, 'skill_bullet', { skill, section: 'できないこと', seq: 3, text: '判断の正しさの確かめ: 根拠の引用がファイルにあるかまでを確かめる' }));
  // 版 38 が求める行。書き手の判断が要る物(件数かどうか、合格の条件の見るものと状態、step の動作)は 2 回目の登録データから、ほかは DB の行から決まる
  for (const r of q(db, 'SELECT name FROM step_value WHERE skill = ?', skill)) at('件数の値', () => insert(db, 'sf_value_count', { skill, name: r.name, is_count: counts.has(r.name) ? 1 : 0 }));
  // 件数を出す step の、0 件のときの扱い。step の名前を書けば、その step で中止する
  for (const s of steps) { const z = s.src?.['0件のとき']; if (empty(z)) continue; const to = steps.find((x) => x.name === z)?.key ?? null; at(`${s.blank}.0件のとき`, () => insert(db, 'zero_case', { skill, step_key: s.key, stop_step: to, action: to ? null : z })); }
  const action = { first: '読む', read: '結果の意味づけ' };
  for (const s of steps) if (s.kind !== 'ユーザー確認') at(`${s.blank ?? s.name}.動作`, () => insert(db, 'sf_step_action', { skill, step_key: s.key, action: s.fixed ? action[s.fixed] ?? 'コマンドを1つ実行する' : s.src?.動作 || (s.kind === 'AI' ? '結果の意味づけ' : '') }));
  at('合格の条件(準備)', () => insert(db, 'sf_phase_cond_other', { skill, phase_key: 'p1', seq: 1, kind: '読んだファイル', path: 'references/全スキル共通の決まり.md', state: 'ある' }));
  at('合格の条件(前提ツール)', () => insert(db, 'sf_phase_cond_other', { skill, phase_key: 'p1', seq: 2, kind: '実行したコマンドの終了コード', step_key: 's1-2', state: '終了コードが 0' }));
  (required.length ? required : ['作業フォルダ']).forEach((n, k) => at('合格の条件(入力の確定)', () => insert(db, 'phase_cond', { skill, phase_key: 'p2', seq: k + 1, subject: n, state: '値を持つ' })));
  for (const p of phases) list(p.looks).forEach((c, k) => { const where = { skill, phase_key: p.key, seq: k + 1 }; const { state, num } = stateOf(c);
    at(`${p.blank}.合格の条件[${k}]`, () => (outputNames.has(c.見るもの) ? insert(db, 'sf_phase_cond_other', { ...where, kind: '最終出力', output: c.見るもの, state }) : insert(db, 'phase_cond', { ...where, subject: c.見るもの, state, num }))); });
  at('合格の条件(最後)', () => insert(db, 'sf_phase_cond_other', { skill, phase_key: `p${lastNo}`, seq: 1, kind: '最終出力', output: f1.主な出力, state: 'ある' }));
  // 中止の理由の種類。中止の文と、中止へ進む行と選択肢のある行ごとに 1 件。seq は、その行の番号
  at('中止の理由の種類', () => db.prepare(`INSERT INTO stop_cause(skill, step_key, seq, kind, cause) SELECT x.skill, x.step_key, x.seq, s.kind, CASE s.kind WHEN 'ユーザー確認' THEN 'ユーザーが中止を選んだ' ELSE '動作が失敗した' END
    FROM (SELECT skill, step_key, seq FROM step_line_all WHERE skill = ?1 AND kind = '文' AND text GLOB '*中止する。*' UNION SELECT skill, step_key, line_seq FROM step_route WHERE skill = ?1 AND target = '中止' UNION SELECT skill, step_key, line_seq FROM step_choice WHERE skill = ?1 AND target = '中止') x
    JOIN step s ON s.skill = x.skill AND s.step_key = x.step_key`).run(skill));
  // step の働き(狙い、動作、対象)。雛形が決める step の行は、設計担当の一覧(確かめ/働き.tsv)の、同じ名前の step の行と同じ値にする。ほかは、書き手が 2 回目の登録データに書く
  at('聞き方', () => insert(db, 'ask_form', { skill, step_key: 's1-3', max_items: 2, way: '選択肢' }));
  const WORK = { first: ['全スキル共通の決まりが頭に入っている', '読み取る', '決まり'], tools: ['前提ツールの有無と版が分かっている', '有無を調べる', '前提ツール'], ask: ['前提ツールを入れるかが決まっている', '許可を聞く', '前提ツールの導入'], install: ['足りない前提ツールが使える状態になっている', '入れる', '前提ツール'], make: ['途中の物の置き場がある', '置き場を作る', '一時フォルダ'], clean: ['途中の物が片付いている', '消す', '一時フォルダ'], read: ['依頼の文にある入力が値として取り出されている', '読み取る', '開始時の入力'], last: ['最終出力がそろいユーザーが完了を知っている', '知らせる', '完了の報告'] };
  for (const s of steps) { const w = s.fixed ? WORK[s.fixed] : [s.src?.働き?.狙い, s.src?.働き?.動作, s.src?.働き?.対象]; if (w.some(empty)) continue;
    at(`${s.blank ?? s.name}.働き`, () => { if (!q(db, 'SELECT 1 FROM target_word WHERE target = ?', w[2]).length) work.addWord(db, { 語: w[2], 見た近い語: work.nearWords(db, w[2]) }); work.addWork(db, skill, s.key, { 狙い: w[0], 動作: w[1], 対象: w[2] }); }); }
  // 中止の所の、理由の番号。設計担当が前からある所に付ける番号と同じ決め方(聞く step の「やめる」は 7、ほかの選択肢は 3、残りは 1)
  // node を聞いて入れる文は、設計担当の閉じた表 need_ask_text の行で、1 字も変えられない。その文だけに、操作の決まった文を使えない理由の行を入れる
  at('操作の決まった文を使えない理由', () => { dup.refreshDup(db); db.prepare(`INSERT INTO sentence_op_reason(skill, place, body, op, reason) SELECT u.skill, u.place, u.body, u.op, '表 need_ask_text の決まった文の一部で、1 字も変えられない' FROM sentence_op_use u
    WHERE u.skill = ? AND u.place = 's1-2' AND u.fit = 0 AND EXISTS (SELECT 1 FROM need_ask_text f WHERE instr(f.text, u.body) > 0) ON CONFLICT DO NOTHING`).run(skill); });
  // 聞く step の「やめる」は、共通の step にまとめてからでないと、番号 7 を選べない(ビュー need_ask)。番号を入れたら、直しを続けるために戻す
  fold.foldSteps(db);
  at('中止の理由の番号', () => db.prepare(`INSERT INTO stop_use(skill, place, key, reason_no) SELECT DISTINCT x.skill, x.place, x.key, CASE WHEN x.how <> '選択肢' THEN 1 WHEN EXISTS (SELECT 1 FROM need_ask a WHERE a.skill = x.skill AND x.place = 'step:' || a.step_key AND a.no_seq = x.seq) THEN 7 ELSE 3 END FROM stop_site x WHERE x.skill = ? ON CONFLICT DO NOTHING`).run(skill));
  at('中止の理由の番号', () => db.prepare('INSERT INTO stop_use_file(component, key, reason_no) SELECT DISTINCT x.component, x.key, 1 FROM stop_site_file x WHERE x.component IN (SELECT component FROM skill_file WHERE skill = ? UNION SELECT component FROM sf_common_file) ON CONFLICT DO NOTHING').run(skill));
  fold.unfoldSteps(db);
  // 直しの上限は、DB の既定の回数(列の DEFAULT)を使う
  at('直しの上限', () => db.prepare('INSERT INTO fix_limit(skill, step_key) SELECT skill, step_key FROM step_result WHERE skill = ?').run(skill));
  for (const s of ai) for (const c of s.cols) if (c.種類 === '文章') at(`${s.blank}.判断.結果の欄[].決まりの元`, () => insert(db, 'sf_col_text', { skill, thing: s.result, col: c.名前, is_rule: empty(c.決まりの元) ? null : c.決まりの元 === 'なし' ? 0 : 1, origin: empty(c.決まりの元) || c.決まりの元 === 'なし' ? null : c.決まりの元 }));
  at('残るファイルの読み手', () => db.prepare('INSERT INTO sf_kept_reader(skill, name, reader) SELECT k.skill, k.name, f.reader FROM kept_file k JOIN file_form f ON f.ext = k.ext WHERE k.skill = ?').run(skill));
  inputs.forEach((r, k) => { if (!String(r.見本の中身 ?? '').trim()) { if (r.必須か任意か === '必須') errors.push({ blank: `入力[${k}].見本の中身`, why: '通しの実行に使う見本がない' }); return; }
    at(`入力[${k}].見本の中身`, () => insert(db, 'sf_e2e_input', { skill, name: r.名前, file_name: r.見本のファイル名 ?? '', body: String(r.見本の中身) })); });
  for (const s of ai) { if (!s.cols.length) continue; const one = Object.fromEntries(s.cols.map((c) => [c.名前, String(c.見本の値)])); at(`${s.blank}.判断`, () => insert(db, 'sf_e2e_sample', { skill, path: s.json, body: JSON.stringify(s.over ? [one] : one), over_path: s.over })); }
  outputs.forEach((o, k) => { const by = steps.filter((s) => list(s.src?.作る出力).includes(o.名前)); const p = /`([^`]+)`/.exec(String(o.見分け方))?.[1];
    if (p && by.length && by.every((s) => s.kind === 'AI') && !db.prepare('SELECT 1 FROM sf_e2e_sample WHERE skill = ? AND path = ?').get(skill, p)) at(`出力[${k}].見本の中身`, () => insert(db, 'sf_e2e_sample', { skill, path: p, body: String(o.見本の中身 ?? ''), over_path: null })); });
  if (isFinal) at('名前', () => insert(db, 'sf_form_skill', { skill }));
  for (const n of q(db, 'SELECT field, seq, step_key, name, word FROM sf_name_bad WHERE skill = ?', skill)) errors.push({ blank: n.step_key ? `${steps.find((s) => s.key === n.step_key)?.blank ?? n.step_key}.作る値` : `${n.field}[${n.seq - 1}].名前`, why: `名前「${n.name}」は、「${n.word}」で始まる。「感想の${n.word}」のように「何の」を付ける` });
  for (const b of q(db, 'SELECT step_key, field, why FROM sf_flow_bad WHERE skill = ?1 UNION ALL SELECT step_key, field, why FROM sf_use_bad WHERE skill = ?1 AND NOT ?2', skill, errors.some((e) => String(e.blank).startsWith('プログラム')) ? 1 : 0)) errors.push({ blank: `${steps.find((s) => s.key === b.step_key)?.blank ?? b.step_key}.${b.field}`, why: b.why });
  // ファイルを元にする引用の欄の見本の値は、そのファイルの見本の 1 文か 1 行の全体(使うときの 判定.sql と同じ関数で見る)
  for (const s of ai) for (const c of s.cols) { if (!c.source || (!c.need && !c.quote) || (c.need && empty(c.見本の値))) continue;
    if (!isWholeQuote(c.見本の値, inputs.find((r) => r.名前 === c.source)?.見本の中身)) errors.push({ blank: `${s.blank}.判断.結果の欄[].見本の値`, why: `引用の欄「${c.名前}」の見本の値「${c.見本の値 ?? ''}」が、「${c.source}」の見本の中身の 1 文か 1 行の全体と合わない` }); }
  // 文の全部を、定型文に結ぶ。当たる定型文がない文は、書き手が理由を書く
  at(REASONS, () => { for (const m of bindTypes(db, skill, op, dir)) errors.push({ blank: `${REASONS} の「${m.文}」の 理由`, why: `当たる定型文がない。似た定型文(${m.似た定型文.join(' / ') || 'なし'})のどれかに文を直すか、どれも当たらない理由を 10 字以上で書く`, plain: true }); });
  if (errors.length) throw stopWith(errors);
}
// プログラムの引数。使う値の順(入力は値そのもの、ほかの値はファイル)のあとに、作る値のファイル
const argsOf = (step, inputNames) => [...list(step.使う値).map((v) => (inputNames.has(v) ? `"<${v}>"` : `"<一時フォルダのパス>/${v}.json"`)), ...list(step.作る値).map((v) => `"<一時フォルダのパス>/${v}.json"`)].join(' ');
// AI の step の結果の欄をそろえる。引用の欄ごとに、元(もとの行か、必須のファイルの入力)を決める(source があれば、そのファイルが元)。
// もとの一覧を 1 行ずつ判定する step が、ファイルの入力を使うのに、そのファイルを元にした欄がないときは、引用の欄を追加する
const resultCols = (src, inputs) => {
  const j = src?.判断 ?? {}; const errors = []; const cols = list(j.結果の欄).map((c) => ({ ...c }));
  const files = list(src?.使う値).filter((v) => inputs.some((r) => r.名前 === v && r.種類 === '既存のファイル' && r.必須か任意か === '必須'));
  const choices = [...(empty(j.対象) ? [] : ['もとの行']), ...files];
  for (const c of cols) { if (c.種類 !== '引用' || (!empty(j.対象) && c.名前 === j.対象の鍵)) continue;
    const from = empty(c.引用の元) ? (choices.length === 1 ? choices[0] : '') : c.引用の元;
    if (!choices.includes(from)) errors.push({ key: '判断.結果の欄[].引用の元', why: choices.length ? `引用の欄「${c.名前}」の「引用の元」を選ぶ。書ける値: ${choices.join(' / ')}` : `引用の欄「${c.名前}」は、照らし合わせる元がない。「判断.対象」に前の step の一覧の名前を書くか、「使う値」に必須のファイルの入力を追加して「引用の元」に書く` });
    c.quote = true; if (files.includes(from)) c.source = from;
  }
  if (!empty(j.対象)) for (const source of files) if (!cols.some((c) => c.source === source)) {
    const first = String(inputs.find((r) => r.名前 === source).見本の中身 ?? '').split('\n').find((l) => l.trim())?.trim() ?? '';
    cols.push({ 名前: `${source.replace(/(のファイル)?(のパス)?$/, '')}の引用`, 種類: '引用', 見本の値: first, source, quote: true });
  }
  const need = j.引用が要る答え; const values = list(need?.値).filter((v) => !empty(v));
  if (cols.some((c) => c.source) && (need?.欄 || values.length)) {
    const of = cols.find((c) => c.名前 === need.欄 && c.種類 === '選択肢');
    if (of && values.length && values.every((v) => list(of.選べる値).includes(v))) for (const c of cols) { if (c.source) c.need = { 欄: need.欄, 値: values }; }
    else errors.push({ key: '判断.引用が要る答え', why: '「欄」は「結果の欄」の選択肢の欄の名前、「値」はその欄の「選べる値」から選ぶ' });
  }
  return { cols, errors };
};
// プログラムが読み書きする値の JSON の形の例。AI が作る値は、登録データの「結果の欄」の名前と見本の値で出す
const shapesOf = (step, steps, inputNames, inputs) => {
  const of = (v) => {
    const maker = steps.find((s) => list(s.作る値).includes(v)); if (!maker) return 'この値を作る step がない';
    const kind = list(maker.作る値の形)[list(maker.作る値).indexOf(v)]; const cols = maker.種別 === 'AI' && maker.判断 ? resultCols(maker, inputs).cols : [];
    if (cols.length) { const row = JSON.stringify(Object.fromEntries(cols.map((c) => [c.名前, String(c.見本の値)]))); return maker.判断.対象 ? `配列。例: [${row}]` : `オブジェクト。例: ${row}`; }
    const judged = steps.filter((s) => s.判断?.対象 === v);
    if (judged.length) {
      const keys = [...new Set(judged.map((s) => s.判断.対象の鍵))];
      const quotes = [...new Set(judged.flatMap((s) => resultCols(s, inputs).cols.filter((c) => c.quote && !c.source).map((c) => c.名前)))];
      const row = JSON.stringify(Object.fromEntries(keys.map((k) => [k, '1'])));
      return `配列。例: [${row}]。各要素に欄「${keys.join('」「')}」が要る(行ごとに違う値の文字列。AI の判定は、この欄で行を指す)${quotes.length ? `。AI が引用する欄「${quotes.join('」「')}」の元の文も、同じ要素の欄に文字列で持つ` : ''}。ほかの欄の名前は、読むプログラムと同じにする`;
    }
    if (kind === '件数') return '数。例: 0';
    return kind === '一覧' ? '配列。要素の欄の名前は、この値を書くプログラムが決め、読むプログラムも同じ名前にする' : '配列でない値(オブジェクト、文字列、数)。欄の名前は、書くプログラムと読むプログラムで同じにする';
  };
  const read = list(step.使う値).filter((v) => !inputNames.has(v)).map((v) => `読む ${v}.json は${of(v)}`);
  return [...read, ...list(step.作る値).map((v) => `書く ${v}.json は${of(v)}`)].join(' / ') || 'JSON のファイルは読み書きしない';
};
// 見本のどこに、どの字が見えるか(公開の前の検査 check-sample-states.mjs が、この 2 つで見本を確かめる)。.txt は全文から 1 行、.html は h1 か、なければ最初の、字だけを持つ要素
export const sampleSight = (file, sample) => {
  if (!file.endsWith('.html')) return { look: '全文', shown: sample.split('\n').find((l) => l.trim()).trim() };
  const body = sample.replace(/<!--[\s\S]*?-->|<(script|style|head|template)\b[\s\S]*?<\/\1>/gi, '');
  const plain = (x) => x.replace(/&(lt|gt|quot|#39|amp);/g, (_, n) => ({ lt: '<', gt: '>', quot: '"', '#39': "'", amp: '&' })[n]).replace(/\s+/g, ' ').trim();
  const all = [...body.matchAll(/<([a-z][a-z0-9]*)\b[^>]*>([^<]*)<\/\1>/gi)].map((m) => ({ look: m[1].toLowerCase(), shown: plain(m[2]) })).filter((x) => x.shown);
  return all.find((x) => x.look === 'h1') ?? all[0];
};
const stopWith = (errors) => Object.assign(new Stop('登録データの行を DB に入れられない'), { form: errors });

// 断られた文を書いた欄。指摘が「」で挙げる語を持つ欄のうち、文と同じ値、文を含む値、文に含まれる値の順で選ぶ
const lintedItem = (forms, line, message) => {
  const word = /「([^」]+)」/.exec(message)?.[1]?.replace(/[〜~…]/g, ''); const all = [];
  const walk = (v, at) => { if (typeof v === 'string') { if (v) all.push([at, v]); } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, Array.isArray(v) ? `${at}[${k}]` : at.endsWith(' ') ? `${at}${k}` : `${at}.${k}`); };
  forms.forEach((f, i) => walk(f, `${i + 1} 回目の `));
  const rank = (s) => (s === line ? 0 : s.includes(line) ? 1 : line.includes(s) ? 2 : 3);
  const held = word ? all.filter(([, s]) => s.includes(word)) : [];
  const pool = held.length ? held : all.filter(([, s]) => rank(s) < 3);
  const best = pool.sort((a, b) => rank(a[1]) - rank(b[1]) || b[1].length - a[1].length).filter((x, i, xs) => i === 0 || x[1] === xs[0][1]).map(([at]) => at);
  return `- 空欄: ${best.join('、') || '自動で作る文(登録データの名前の欄を直す)'}\n  DB が止めた理由: 文の指摘: ${message}\n  断った文: 「${line}」`;
};

// step の行が、登録データの「手順の文」の何番目か(自動で作る行は -1)。行の番号で止まる理由を、欄の場所にする
const writtenLines = new Map();

// ---- DB が止めた理由を、空欄の場所にする ----
function explain(db, round, forms, items) {
  const rules = q(db, 'SELECT * FROM sf_form_rule'); const fields = q(db, 'SELECT * FROM sf_form_field');
  const names = new Map(); (forms[1]?.phase ? list(forms[1].phase) : []).forEach((p, i) => list(p.step).forEach((s, j) => names.set(`s${i + 3}-${j + 1}`, s.名前)));
  const strings = []; const walk = (v, at) => { if (typeof v === 'string') { if (v.length >= 6) strings.push([at, v]); } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, Array.isArray(v) ? `${at}[${k}]` : at ? `${at}.${k}` : k); };
  forms.forEach((f, i) => walk(f, `${i + 1} 回目の `));
  const out = []; const later = [];
  const phases = forms[1]?.phase ? list(forms[1].phase) : [];
  const split = items.flatMap((it) => { const m = /^外れ \| 44 番[^|]*\| (?:外れ \d+ 件: )?([\s\S]*)$/.exec(it.why); if (!m) return [it];
    return m[1].split(' / ').map((t) => { const n = Number(/^phase (\d+):/.exec(t)?.[1]) - 3; const used = t.includes('を使う step がない'); const fix = used ? 'phase[].step[].使う値[]' : 'phase[].名前';
      return { blank: phases[n] ? fix.replace('phase[]', `phase[${n}]`) : fix, why: `${t.replace(/^phase \d+/, `phase「${phases[n]?.名前 ?? '自動で追加した phase'}」`)}${/を使う step がない|使う物を作らない/.test(t) ? '。出力のファイルを書く step は、種別を「固定」にしてプログラムで書く。AI の step の結果は、後の step が「使う値」で受け取る' : ''}`, field: used ? 'phase[].step[].使う値' : 'phase[].名前' }; }); });
  const HINT = { 47: '1 つの文に書く動作は 1 つ。「〜して、〜する」は 2 文に分ける', 48: '「データ」「情報」「内容」「結果」の前には、「感想の内容」のように「何の」を付ける。「何の」は、入力、値、出力の名前を「」で囲んで書くと確実' };
  const sentences = split.flatMap((it) => { const m = /^外れ \| (47|48) 番[^|]*\| ([\s\S]*)$/.exec(it.why); if (!m) return [it];
    // この時点の step は番号(s3-1)。番号の 3 が 2 回目の登録データの phase[0] に当たる
    return m[2].split(/(?= \/ )/).map((t) => {
      const at = /s(\d+)-(\d+) の (\d+) 行目: ([\s\S]*)$/.exec(t);
      if (at) { const i = Number(at[1]) - 3; const j = Number(at[2]) - 1; const step = list(phases[i]?.step)[j]; const row = writtenLines.get(`s${at[1]}-${at[2]}`)?.[Number(at[3]) - 1];
        const blank = step && row?.index >= 0 ? `phase[${i}].step[${j}].手順の文[${row.index}]` : '自動で作る行(登録データの名前の欄を直す)';
        return { blank, why: `step「${step?.名前 ?? `s${at[1]}-${at[2]}`}」の文「${row?.text ?? ''}」: ${at[4]} — ${HINT[m[1]]}`, field: 'phase[].step[].手順の文', plain: true }; }
      const x = /s(\d+)-(\d+): ([\s\S]*)$/.exec(t); const i = x ? Number(x[1]) - 3 : -1; const j = x ? Number(x[2]) - 1 : -1;
      const step = list(phases[i]?.step)[j]; const blank = step ? `phase[${i}].step[${j}].手順の文[]` : '自動で作る行(登録データの名前の欄を直す)';
      return { blank, why: `${x ? `step「${step?.名前 ?? `s${x[1]}-${x[2]}`}」の文「${x[3]}」` : t} — ${HINT[m[1]]}`, field: 'phase[].step[].手順の文', plain: true }; }); });
  // 文の指摘(表、列、指摘した文、指摘)がある回は、同じ指摘の、行の番号だけの行を出さない
  const linted = sentences.flatMap((it) => { const m = /^外れ \| 文の指摘 \| ([^\t]*)\t([^\t]*)\t([^\t]*)\t([\s\S]*)$/.exec(it.why); return m ? [{ text: m[3], message: m[4] }] : []; });
  const rest = linted.length ? sentences.filter((it) => !/^外れ \| (文の指摘|textlint)/.test(it.why)) : sentences;
  // 同じ欄の同じ指摘は、短いほうの文の 1 件にする(登録データの値は、組み立てた説明と目的の文の両方に入る)
  const shown = new Set();
  for (const { text: line, message } of linted.sort((a, b) => a.text.length - b.text.length)) { const item = lintedItem(forms, line, message); const key = item.split('\n  断った文:')[0]; if (!shown.has(key)) { shown.add(key); out.push(item); } }
  for (const it of rest) {
    let { blank, why } = it; let r = 0;
    // 通しの実行で、もとの行にない引用と分かったときは、直す所は 2 回目の登録データの見本の値
    const miss = /結果(?:\[\d+\])?\.(\S+?): 引用「[^」]*」が、もとの行にない/.exec(why);
    const at = miss && list(forms[1]?.phase).flatMap((p, i) => list(p.step).map((st, j) => ({ st, i, j }))).find(({ st }) => list(st.判断?.結果の欄).some((c) => c.名前 === miss[1] && c.種類 === '引用'));
    if (at) { out.push(`- 空欄: phase[${at.i}].step[${at.j}].判断.結果の欄[].見本の値(2 回目の登録データ)\n  DB が止めた理由: 引用の欄「${miss[1]}」の見本の値が、もとの行の 1 文か 1 行の全体と合わない\n  直し方: 本体が作る一覧の 1 行にある文を、そのまま全体で書く`); continue; }
    const run = /^外れ \| 通しの実行 \| ([\s\S]*)$/.exec(why);
    if (run) { out.push(`- 空欄: ${run[1].startsWith('同梱のテスト') ? 'プログラム[].テストのファイル(本体は ../<ファイル名> で読む)' : 'プログラム[].本体のファイル(失敗したコマンドのプログラム)か、入力[].見本の中身'}\n  DB が止めた理由: 通しの実行が失敗した: ${run[1]}`); continue; }
    const v = /^外れ \| 違反を探すビュー \| ([^:]+): ([\s\S]*)$/.exec(why);
    if (v) { const rule = rules.filter((x) => v[1].startsWith(x.rule) && v[2].includes(x.target)).sort((a, b) => b.target.length - a.target.length)[0]; if (rule) { r = rule.form_round; blank = rule.blank; } why = `${v[1]}: ${v[2]}`; }
    for (const [k, n] of names) why = why.replace(new RegExp(`\\b${k}\\b`, 'g'), `step「${n}」`);
    if (r > round) { later.push(why); continue; }
    const hit = it.plain ? undefined : strings.find(([, s]) => why.includes(s) || (why.length > 20 && s.includes(why.split(' | ').pop().slice(-20))));
    const leaf = it.field ? fields.find((x) => x.blank.replace(/\[\]$/, '') === it.field)?.blank : String(blank ?? '').replace(/\[[^\]]*\]/g, '[]'); const f = fields.find((x) => x.blank === leaf) ?? fields.find((x) => leaf && x.blank.startsWith(leaf));
    const g = !f && String(blank).startsWith('目的(') ? fields.filter((x) => ['だれが', 'できること', '主な入力', '主な出力'].includes(x.blank)).map((x) => `\n  直し方(${x.blank}): ${fieldLine(db, x)}`).join('') : '';
    out.push(`- 空欄: ${blank || '(場所が決まらない)'}${hit ? `(「${hit[1].slice(0, 30)}」を書いた ${hit[0]})` : ''}\n  DB が止めた理由: ${why}${f ? `\n  直し方: ${fieldLine(db, f)}` : g}`);
  }
  return out;
}

export async function main([work]) {
  if (!work) { console.error('引数が足りない。node 登録する.mjs 登録データ "<作業フォルダ>"'); process.exit(2); }
  work = path.resolve(work); fs.mkdirSync(work, { recursive: true }); const started = Date.now();
  const stateFile = path.join(work, '状態.json'); const state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : { round: 0, done: false };
  const formFile = (n) => path.join(work, `登録データ-${n}.jsonc`); let db;
  const base = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'skill-factory');
  try { db = dbFile(base); } catch (e) { console.log(e.message); process.exit(2); }
  const home = path.dirname(db);
  const printed = []; const say = (s) => { printed.push(s); console.log(s); };
  const finish = (code, extra = {}) => { fs.appendFileSync(path.join(work, '記録.jsonl'), `${JSON.stringify({ at: new Date().toISOString(), round: state.round, code, seconds: (Date.now() - started) / 1000, chars: printed.join('\n').length, ...extra })}\n`); fs.writeFileSync(stateFile, JSON.stringify(state)); process.exit(code); };
  const mem = openDb();
  if (state.done) { say(`登録は済んでいる。配る書き出し: ${path.join(home, DIST)}`); finish(0); }
  if (state.round === 0) { state.round = 1; fs.writeFileSync(formFile(1), makeForm(mem, 1)); say(`1 回目の登録データを作った: ${formFile(1)}\n空欄を埋めて、同じコマンドをもう一度実行する。`); finish(0, { made: 1, formChars: fs.statSync(formFile(1)).size }); }
  // 通った回の登録データが変わっていたら、その回から確かめ直す。後ろの回の登録データは残し、直した回が通ったあとで合わせる
  const hashOf = (n) => { try { return sha(Buffer.from(JSON.stringify(readForm(formFile(n))))); } catch { return null; } };
  state.hashes ??= {};
  for (let n = 1; n < state.round; n++) {
    if (!fs.existsSync(formFile(n))) { say(`${n} 回目の登録データがない: ${formFile(n)}。通ったときの登録データを戻して、もう一度実行する。`); finish(1, { errors: ['登録データがない'] }); }
    if (state.hashes[n] && hashOf(n) !== state.hashes[n]) { say(`${n} 回目の登録データが変わったので、${n} 回目から確かめ直す。`); state.round = n; break; }
  }
  // 3 回目の登録データの中身。引数と値の形は、今の 2 回目の登録データから作り、書き手の書いた値は、同じプログラムの欄に引き継ぐ
  const presetFor = (n, forms, old) => {
    if (n !== 3) return {};
    const names = new Set(list(forms[0].入力).map((r) => r.名前)); const all = list(forms[1]?.phase).flatMap((p) => list(p.step));
    return { プログラム: [...new Set(all.map((s) => s.プログラム).filter(Boolean))].map((p) => ({ ...list(old?.プログラム).find((x) => x.ファイル === p), ファイル: p, 引数: argsOf(all.find((s) => s.プログラム === p), names), 値の形: shapesOf(all.find((s) => s.プログラム === p), all, names, list(forms[0].入力)) })) };
  };
  if (!fs.existsSync(formFile(state.round))) {
    fs.writeFileSync(formFile(state.round), makeForm(mem, state.round, presetFor(state.round, state.round === 3 ? [readForm(formFile(1)), readForm(formFile(2))] : [])));
    say(`${state.round} 回目の登録データがないので、作り直した: ${formFile(state.round)}\n空欄を埋めて、同じコマンドをもう一度実行する。`); finish(0, { made: state.round });
  }
  const round = state.round; let forms;
  try { forms = Array.from({ length: round }, (_, i) => readForm(formFile(i + 1))); } catch (e) { say(`登録データを JSON として読めない: ${e.message}`); finish(1, { errors: ['JSON の誤り'] }); }
  const programs = round >= 2 ? [...new Set(list(forms[1].phase).flatMap((p) => list(p.step).map((s) => s.プログラム).filter(Boolean)))] : [];
  const lastRound = round === 3 || (round === 2 && !programs.length);
  fs.mkdirSync(home, { recursive: true }); if (store.isNew(home)) { let fresh; try { fresh = store.createTables(home); } catch (e) { say(e.message); finish(2, { errors: [e.message] }); } loadTypeList(fresh); fresh.close(); }
  const ops = [{ op: '登録データを当てる', forms, dir: work, round, reason: '登録データから登録する' }];
  let items = []; let ok = false;
  try {
    if (lastRound) { const r = await register(home, ops); ok = r.ok; if (!ok) items = r.blockers.map((b) => ({ why: b.split(' | ').slice(1).join(' | ') })); }
    else { const reports = await check(home, ops); items = reports.flatMap((r) => r.fails).filter((why) => !why.includes('決まった動作の step が、スクリプトを使わない') && !(round === 1 && why.includes('作る step のない最終出力'))) /* プログラムの本体を書く前の回では、まだ使う行がない。1 回目の登録データは、step を持たないので、出力を作る step もまだない(2 回目からは見る)。最後の回の版の登録は、DB が見る */.map((why) => ({ why })); ok = true; }
  } catch (e) { if (e.form) items = e.form; else if (e.blockers) items = e.blockers.map((b) => ({ why: b.split(' | ').slice(1).join(' | ') })); else items = [{ why: e.message }]; ok = false; }
  const shown = explain(mem, lastRound ? 3 : round, forms, items);
  if (shown.length || (lastRound && !ok)) { say(`${round} 回目: DB が ${shown.length} 件を止めた。次の空欄だけを直して、同じコマンドをもう一度実行する。`); say(shown.join('\n')); finish(1, { errors: shown }); }
  if (lastRound) { state.done = true; const name = forms[0].名前; say(`登録した。SKILL.md: ${path.join(home, DIST, name, 'SKILL.md')}`); finish(0, { registered: name }); }
  state.hashes[round] = hashOf(round); state.round = round + 1;
  const next = formFile(state.round);
  if (!fs.existsSync(next)) fs.writeFileSync(next, makeForm(mem, state.round, presetFor(state.round, forms)));
  else if (state.round === 3) {
    let old; try { old = readForm(next); } catch { old = null; }
    if (old) { const made = makeForm(mem, 3, presetFor(3, forms, old)); const tmp = `${next}.新`; fs.writeFileSync(tmp, made);
      if (JSON.stringify(readForm(tmp)) === JSON.stringify(old)) fs.rmSync(tmp);
      else { let n = 1; while (fs.existsSync(path.join(work, `登録データ-3.旧${n}.jsonc`))) n++; fs.renameSync(next, path.join(work, `登録データ-3.旧${n}.jsonc`)); fs.renameSync(tmp, next); say(`2 回目の登録データに合わせて、3 回目の登録データを作り直した。前の登録データは 登録データ-3.旧${n}.jsonc に残した。`); } }
  }
  say(`${round} 回目は通った。次の登録データ: ${formFile(state.round)}\n空欄を埋めて、同じコマンドをもう一度実行する。`); finish(0, { passed: round, formChars: fs.statSync(formFile(state.round)).size });
}
