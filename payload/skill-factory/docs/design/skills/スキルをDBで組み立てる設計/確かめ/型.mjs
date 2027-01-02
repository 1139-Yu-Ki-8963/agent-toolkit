// 目的: 1 字も同じ文(2 か所以上)と、値だけが違う文を、共通の文(型)と引数で持つ(表は ../型.sql)。取り込みで一覧(定型文.tsv)の型に当て、直しのあとに引数から文を作り直し、型があるのに直に書いた新しい文を止める。
import fs from 'node:fs'; import { fileURLToPath } from 'node:url'; import { renderSkill, resolver, symbolizer } from './lib.mjs'; import { FILE, HOLES, SLOTS, setTools, shapeOf, split, toolRe, wrap } from './文の形.mjs';
export { shapeOf, split };
const all = (db, s, ...a) => db.prepare(s).all(...a); const one = (db, s, ...a) => db.prepare(s).get(...a);
const put = (db, t, o) => { const k = Object.keys(o); return db.prepare(`INSERT INTO ${t} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((n) => o[n])); };
// 地の文のツールの名前(表 tool。長い名前を先に当てる)と、一覧(定型文.tsv)の定型文。DB ごとに useForms で入れ替える
let named = []; let ofOp = () => null; const memo = new Map(); const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 値の入る所に当たる字。ふつうは句点を含まない。` と「」で囲んだ所は、split が中で文を分けないので、囲みの中の句点も値にする(値にしないと、値だけが違う同じ形の定型文を、もう 1 つ作ろうとして UNIQUE に断られる)。穴の値の全部が、1 つの「…。…」のときも、同じ(値の一部だけが「…。…」のときは受けない。長い文が、短い形に割れるため)
const QUOTED = { '`': ['`', '[^`]+'], '「': ['」', '[^」]+'] };
const holeRe = (before, after) => { const w = QUOTED[before.at(-1)]; return w && after.startsWith(w[0]) ? `([^。]+?|${w[1]})` : '([^。]+?|「[^」]*」)'; };
export function useForms(db) {
  const tools = all(db, 'SELECT name FROM tool ORDER BY length(name) DESC, name').map((t) => t.name); memo.clear();
  setTools(tools.length ? new RegExp(`(?<![A-Za-z0-9@/._-])(?:${tools.map(esc).join('|')})(?![A-Za-z0-9/_-]|\\.[A-Za-z])`, 'g') : null);
  ofOp = opReader(db); // 操作の決まった文は、条件と、値の字の形(fit)も見て、一覧の定型文より先に当てる
  named = all(db, 'SELECT id, form FROM sentence_type WHERE name IS NOT NULL AND id NOT IN (SELECT type_id FROM sentence_op_form)').map(({ form }) => { const lits = form.split(/⟦[^⟧]+⟧/); return { form, lits, slots: [...form.matchAll(HOLES)].map((m) => m[1]), size: lits.join('').length, key: lits.reduce((a, b) => (b.length > a.length ? b : a)), re: new RegExp(`^${lits.map((x, i) => esc(x) + (i < lits.length - 1 ? holeRe(x, lits[i + 1]) : '')).join('')}$`) }; }).sort((a, b) => b.size - a.size || (a.form < b.form ? -1 : 1));
}
export const trim = (s) => s.replace(/^[\s\-\d.]*/, '').trim();
// 文を、前に付く字(prefix)、引数(holes。文の中の順)、引数の間の字(lits)に分ける。form は、引数を種類の名前にした形
export function parseForm(s) {
  const seen = memo.get(s); if (seen) return seen; const res = parse(s); memo.set(s, res); return res;
}
function parse(s) {
  const o = ofOp(s); if (o?.type) return o.parsed;
  const body = trim(s) || s; const at = body ? s.indexOf(body) : s.length; const got = []; const mark = /[\uE100-\uF8FF]/g;
  for (const t of named) { if (!body.includes(t.key)) continue; const m = t.re.exec(body); if (m) return { prefix: s.slice(0, at), suffix: s.slice(at + body.length), lits: t.lits, holes: t.slots.map((slot, i) => ({ slot, text: m[i + 1], raw: true })), form: t.form }; }
  const u = SLOTS.reduce((x, [k, r]) => r[Symbol.replace](x, (m) => String.fromCharCode(0xE100 + got.push([k, m]) - 1)), body);
  const of = (c) => got[c.charCodeAt(0) - 0xE100]; const open = (x) => x.replace(mark, (c) => open(of(c)[1]));
  return { prefix: s.slice(0, at), suffix: s.slice(at + body.length), lits: u.split(mark), holes: [...u.matchAll(mark)].map(([c]) => ({ slot: of(c)[0], text: open(of(c)[1]) })), form: u.replace(mark, (c) => `⟦${of(c)[0]}⟧`) };
}
// 箇条書きの記号と番号だけを除く(文の頭の「.env」の「.」や、数は、除かない)
export const opTrim = (s) => s.replace(/^\s*(?:(?:-|\d+\.)\s+)*/, '').trim();
// 操作の決まった文(表 sentence_op)。1 つの文を、始めに当たる操作と、決まった文の形(引数の間の字 lits と、引数 holes。無ければ null)に分ける
export function opReader(db) {
  const ops = all(db, 'SELECT name, what, cond FROM sentence_op ORDER BY seq').map((o) => ({ ...o, cond: new RegExp(o.cond, 'u'), forms: all(db, 'SELECT t.id, t.form FROM sentence_op_form f JOIN sentence_type t ON t.id = f.type_id WHERE f.op = ? ORDER BY f.seq', o.name).map((t) => {
    const lits = t.form.split(/⟦[^⟧]+⟧/); const params = all(db, 'SELECT name, fit FROM sentence_type_param WHERE type_id = ? ORDER BY pos', t.id).map((p) => ({ ...p, fit: p.fit && new RegExp(p.fit, 'u') }));
    return { ...t, lits, params, whole: new RegExp(`^${lits.map(esc).join('(.+?)')}$`, 'u') }; }) }));
  return (s) => {
    const body = opTrim(s); if (!body) return null; const op = ops.find((o) => o.cond.test(body)); if (!op) return null; const at = s.indexOf(body);
    for (const f of op.forms) { const m = f.whole.exec(body); if (m && f.params.every((p, i) => !p.fit || p.fit.test(m[i + 1].trim()))) return { op, body, type: f.id, parsed: { prefix: s.slice(0, at), suffix: s.slice(at + body.length), lits: f.lits, holes: f.params.map((p, i) => ({ slot: p.name, text: m[i + 1], raw: true })), form: f.form } }; }
    return { op, body, type: null };
  };
}
// 操作の決まった文に値を入れる。英数字と日本語の字の間には、空白を 1 つ入れる
export function fillOp(db, name, values, stop, seq = 1) {
  const forms = all(db, 'SELECT f.seq, f.type_id id, t.form FROM sentence_op_form f JOIN sentence_type t ON t.id = f.type_id WHERE f.op = ? ORDER BY f.seq', name);
  if (!forms.length) stop(`操作「${name}」は一覧にない。一覧: ${all(db, 'SELECT name FROM sentence_op ORDER BY seq').map((o) => o.name).join('、')}。なければ、直し「操作を加える」で加える`);
  const f = forms.find((x) => x.seq === Number(seq)) ?? stop(`操作「${name}」に、${seq} 番目の形はない`); const params = all(db, 'SELECT name, fit FROM sentence_type_param WHERE type_id = ? ORDER BY pos', f.id);
  const extra = Object.keys(values).filter((k) => !params.some((p) => p.name === k)); if (extra.length) stop(`操作「${name}」の決まった文「${f.form}」に、値 ${extra.join('、')} を入れる所はない`);
  const wide = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}ー]/u; const ascii = /[!-~]/; let out = ''; const add = (t) => { if (out && ((wide.test(out.at(-1)) && ascii.test(t[0]) && !'(>)'.includes(t[0])) || (ascii.test(out.at(-1)) && !'(<'.includes(out.at(-1)) && wide.test(t[0])))) out += ' '; out += t; };
  const lits = f.form.split(/⟦[^⟧]+⟧/); lits.forEach((l, i) => { if (l) i ? add(l) : (out += l); const p = params[i]; if (!p) return; const v = String(values[p.name] ?? '').trim();
    if (!v) stop(`操作「${name}」の値「${p.name}」がない`); if (p.fit && !new RegExp(p.fit, 'u').test(v)) stop(`操作「${name}」の値「${p.name}」に入れられない字がある: ${v}`); add(v); });
  return out;
}
export const formOf = (s) => parseForm(s).form;
export function sentences(md) { return md.replace(/```[\s\S]*?```/g, '').split('\n').flatMap((l) => (l.startsWith('|') || l.startsWith('#') ? [] : split(l))).map(trim).filter((t) => t.length >= 12); }
const LINES = 'SELECT * FROM sentence_out';
const lineKey = (l) => JSON.stringify([l.skill, l.tbl, l.step_key, l.section, l.seq, ...(['reason', 'next_action'].includes(l.col) ? [l.col] : [])]); // 選択肢の理由と、次にすることは、列の名前も付ける
export const readLines = (db) => all(db, LINES).filter((l) => l.text != null);

// 1 つの文を、字の部分と引数の部分に分ける。引数の指す先は、表を引いて決める
function pieces(db, skill, s) {
  const out = []; let at = 0; const lit = (t) => { if (t) out.push({ kind: '字', literal: t }); };
  const named = (x, kinds) => {
    for (const [t, col] of [['step_value', 'value_name'], ['skill_artifact', 'artifact_name'], ['skill_input', 'input_name'], ['skill_output', 'output_name']]) if (one(db, `SELECT 1 FROM ${t} WHERE skill = ? AND name = ?`, skill, x)) return { kind: '受け渡す値', skill, [col]: x };
    if (kinds.includes('章')) { const c = one(db, 'SELECT r.component c FROM reference_chapter r JOIN skill_file f ON f.component = r.component WHERE f.skill = ? AND r.title = ? ORDER BY 1', skill, x); if (c) return { kind: '章', component: c.c, chapter: x }; }
    if (kinds.includes('ツール') && one(db, 'SELECT 1 FROM tool WHERE name = ?', x)) return { kind: 'ツール', tool: x };
    if (kinds.includes('ツール') && one(db, 'SELECT 1 FROM skill WHERE name = ?', x)) return { kind: 'スキル', skill_name: x };
    return null;
  };
  for (const m of s.matchAll(/⟦(\d+)⟧|(?<=「)[^」「⟦<`]+(?=」)|(?<=<)[^<>⟦]+(?=>)|(?<=`)[A-Za-z0-9._-]+(?=`)|\d+(?:\.\d+)*/g)) {
    let p; if (m[1]) { const r = one(db, 'SELECT target FROM ref WHERE skill = ? AND ref_no = ?', skill, Number(m[1])); if (!r) continue; p = { kind: /step/.test(r.target) ? 'step' : /ファイル/.test(r.target) ? 'ファイル' : '章', skill, ref_no: Number(m[1]) }; }
    else if (s[m.index - 1] === '「') p = named(m[0], ['章']); else if (s[m.index - 1] === '<') p = named(m[0], []); else if (s[m.index - 1] === '`' && s[m.index + m[0].length] === '`') p = named(m[0], ['ツール']);
    if (p === undefined && /^\d/.test(m[0])) p = { kind: /終了コード(が)?\s*$/.test(s.slice(0, m.index)) ? '終了コード' : '数字', literal: m[0] };
    if (!p) continue; lit(s.slice(at, m.index)); out.push(p); at = m.index + m[0].length;
  }
  lit(s.slice(at));
  // 地の文のツールの名前も、表 tool の行を指す
  return toolRe ? out.flatMap((p) => { if (p.kind !== '字') return [p]; const r = []; let a = 0; for (const m of p.literal.matchAll(toolRe)) { if (m.index > a) r.push({ kind: '字', literal: p.literal.slice(a, m.index) }); r.push({ kind: 'ツール', tool: m[0] }); a = m.index + m[0].length; } if (a < p.literal.length) r.push({ kind: '字', literal: p.literal.slice(a) }); return r; }) : out;
}
// 部分の行から、型の文にある字を除き、引数の値だけにする。引数の外に、表を指す部分がある文は、除けない(null)
function onlyValues(got, s, un) {
  const f = parseForm(un(s));
  const spans = [[0, 0, f.prefix.length]]; let at = f.prefix.length; f.holes.forEach((h, i) => { at += f.lits[i].length; spans.push([i + 1, at, at += h.text.length]); });
  if (f.suffix) { at += f.lits[f.holes.length].length; spans.push([f.holes.length + 1, at, at + f.suffix.length]); }
  const out = []; let a = 0;
  for (const p of got) {
    const t = p.ref_no ? un(`⟦${p.ref_no}⟧`) : p.literal ?? p.value_name ?? p.input_name ?? p.output_name ?? p.artifact_name ?? p.tool ?? p.skill_name ?? p.chapter; const b = a + t.length;
    const inside = p.kind === '字' ? null : spans.find(([, x, y]) => x <= a && b <= y);
    if (p.kind === '字' || (!inside && !p.ref_no)) { if (t.includes('⟦')) return null; for (const [hole, x, y] of spans) { const c = t.slice(Math.max(x - a, 0), Math.max(y - a, 0)); if (c) out.push({ kind: '字', literal: c, hole }); } }
    else { if (!inside) return null; out.push({ ...p, hole: inside[0] }); }
    a = b;
  }
  return a === un(s).length ? out : null;
}
const typeMap = (db) => { useForms(db); return new Map(all(db, 'SELECT form, id FROM sentence_type').map((t) => [t.form, t.id])); };
const unOf = (db) => { const m = new Map(); return (skill) => m.get(skill) ?? m.set(skill, resolver(db, skill).un).get(skill); };
// 文の種類(閉じた一覧)。文の置き場と、字の形だけで決める
export function kindOf(tbl, s, col = 'text') {
  const t = trim(s); if (col === 'reason') return '理由'; if (col === 'next_action') return '次にすること';
  if (tbl === 'step_question') return '質問'; if (tbl === 'step_choice') return '選択肢';
  if (/^\**理由\**[::]/.test(t)) return '理由'; if (/^\**(ユーザーが)?次にすること\**[::]/.test(t)) return '次にすること';
  if (/(step\s*\S+|次の行|次の step|章|phase\s*\S+)\s*(へ|に)(進む|戻る|進み|戻り)/.test(t)) return '行き先';
  if (/^→/.test(t)) return '行き先';
  if (/(か|？|\?)[。？?」]*$/.test(t)) return '質問';
  if (/^[^。]*?(とき|場合|なければ|あれば|なら)(は|だけ|に)?、/.test(t) || /(とき|場合)(は|だけ)?[::]/.test(t)) return '条件';
  if (/(の形|形式|書式)(は[、「`]|にする。?$|である。?$|[::])|^(形|書き方|値)[::]/.test(t)) return '値の形';
  if (/(ない|こと|禁止|必ず[^。]*|だけ(を|に|で)[^。]*|てよい|限る)[。)）]*$/.test(t)) return '決まり';
  return /[うくぐすつぬぶむる](([^()]*))?。?$/.test(t) && !/(である|になる|がある|ている|できる)。?$/.test(t) ? '動作' : '説明';
}
export const addType = (db, form, more = {}) => Number(put(db, 'sentence_type', { form, shape: shapeOf(form), ...more }).lastInsertRowid);
function addLine(db, l, types = typeMap(db), un = resolver(db, l.skill).un) {
  const id = Number(put(db, 'sentence_line', { skill: l.skill, tbl: l.tbl, step_key: l.step_key, section: l.section, seq: l.seq, col: l.col }).lastInsertRowid);
  const parts = split(l.text);
  parts.forEach((s, n) => { const form = formOf(un(s)); const type = types.get(form) ?? (() => { throw new Error(`${l.skill}: 定型文の番号のない文: ${un(s)}`); })();
    const whole = pieces(db, l.skill, s); const got = onlyValues(whole, s, un) ?? (() => { throw new Error(`${l.skill}: 定型文の字の中に、表の行を指す所(step の番号かファイル)があり、番号と値だけで持てない文: ${un(s)}。定型文の側を、値の入る所にする`); })();
    put(db, 'sentence_use', { line_id: id, n, type_id: type, kind: kindOf(l.tbl, un(s), l.col), pieces: got.length }); got.forEach((x, pos) => put(db, 'sentence_piece', { line_id: id, n, pos, ...x })); });
  return parts.length;
}
// 一覧(定型文.tsv)。1 行が 1 つの定型文。値の入る所は ⟦名前⟧。名前のある行は、字で当てる(値の入る所に、どの字も入る)。名前のない行は、値を外した形(文の形.mjs の SLOTS)が同じ文だけに当たる
export const FORM_HEAD = ['番号', '出どころ', '名前', '定型の文', '変数の名前', '使う人に見えるか', '近い定型文', '違い'];
export const FORM_FILE = () => process.env.SENTENCE_FORMS ?? fileURLToPath(new URL('./定型文.tsv', import.meta.url));
const paramNames = (form) => { const holes = [...form.matchAll(HOLES)].map((m) => m[1]); return holes.map((h, k) => `${h}${holes.slice(0, k + 1).filter((x) => x === h).length}`); };
export const formRow = (r) => [r.id, r.from, r.name ?? '', r.form, paramNames(r.form).join('、'), r.visible ?? '', (r.near ?? []).join('、'), r.reason ?? ''].join('\t');
export function readForms(file = FORM_FILE()) {
  const [head, ...lines] = fs.readFileSync(file, 'utf8').split('\n'); if (head !== FORM_HEAD.join('\t')) throw new Error(`${file} の 1 行目が、${FORM_HEAD.join('、')} でない`);
  return lines.map((line, i) => ({ line, at: i + 2 })).filter((x) => x.line.trim()).map(({ line, at }) => { const c = line.split('\t'); return { at, cols: c.length, id: Number(c[0]), from: c[1], name: c[2] || null, form: c[3] ?? '', params: c[4] ?? '', visible: c[5] || null, near: (c[6] ?? '').split('、').filter(Boolean).map(Number), reason: c[7] ?? '' }; });
}
// 一覧を DB に入れる。合わない行は、飛ばさずに、全部を並べて止まる。「始め」のほかの行は、近い定型文 3 つと違いが要る(違いが空の行は、DB の制約が断る)
export function loadForms(db, file = FORM_FILE()) {
  const rows = readForms(file); const bad = []; const no = (r, m) => bad.push(`${r.at} 行目(番号 ${r.id}): ${m}`); const op = opReader(db); const ok = [];
  for (const r of rows) {
    if (r.cols !== FORM_HEAD.length || !Number.isInteger(r.id) || r.id < 1 || !['始め', '追加'].includes(r.from)) { no(r, '列の数か、番号か、出どころ(始め、追加)が読めない'); continue; }
    const want = paramNames(r.form).join('、'); if (r.params !== want) { no(r, `変数の名前が、定型の文と違う。正しい値: ${want || '(空)'}`); continue; }
    const slots = new Set(SLOTS.map(([k]) => k)); const odd = [...r.form.matchAll(HOLES)].map((m) => m[1]).find((h) => !slots.has(h)); if (!r.name && odd) { no(r, `名前のない行の変数「${odd}」が、値の種類(${[...slots].join('、')})でない`); continue; }
    try {
      if (r.from === '追加') { const o = op(r.form.replace(HOLES, '見本')); if (o) throw new Error(`操作「${o.op.name}」の文は、型.sql の決まった文だけを使う`); db.prepare('SELECT sentence_form_problem(?, ?, 1)').get(r.form, shapeOf(r.form)); }
      addType(db, r.form, { id: r.id, name: r.name, visible: r.visible, origin: r.from === '始め' ? '一覧' : '登録', reason: r.reason.trim() || null }); ok.push(r);
    } catch (e) { no(r, `${e.message}(「${shapeOf(r.form)}」)`); }
  }
  // 近い定型文: 前からある行の中で計算した、近い順の 10 件から選んだ 3 つ(10 件まで見るのは、あとから語の重みが少し動いても、前に通った行を断らないため)
  const added = ok.filter((r) => r.from === '追加'); const near = hook.nearMany(db, added, 10);
  added.forEach((r, k) => { const got = near[k]; const want = Math.min(3, got.length); if (new Set(r.near).size !== want || r.near.length !== want || r.near.some((x) => !got.some((g) => g.id === x))) { no(r, `近い定型文に、近い ${want} つの番号がない。計算した上位: ${nearText(got.slice(0, 3))}`); return; }
    r.near.forEach((x, i) => put(db, 'sentence_type_near', { type_id: r.id, rank: i + 1, near_id: x, score: got.find((g) => g.id === x).score })); });
  if (bad.length) throw new Error(`定型文の一覧(${file})に、入れられない行が ${bad.length} 件ある:\n${bad.map((b) => `  - ${b}`).join('\n')}`);
  return { 始め: ok.length - added.length, 追加: added.length };
}
// 取り込み: 一覧の定型文を入れ、当たる文に番号を付ける。定型文は、作らない。一覧にない文は、断る理由を全部出すために「仮」の行を指し、版の登録を断る(ビュー sentence_unlisted)。
// near が true のとき(置き場への登録)は、仮の行に、近い定型文の上位 3 つを付ける
export function importTypes(db, { near = false } = {}) {
  const list = loadForms(db); useForms(db); const forms = new Map();
  const see = (name, t, f, md) => { const o = forms.get(f) ?? forms.set(f, { skills: new Set(), texts: new Set(), n: 0, places: 0 }).get(f); o.skills.add(name); o.texts.add(trim(t)); if (md) o.n++; else o.places++; };
  for (const { name } of all(db, "SELECT name FROM skill WHERE form <> 'そのほか' ORDER BY name")) for (const s of sentences(renderSkill(db, name).skillMd)) see(name, s, formOf(s), true);
  const lines0 = readLines(db); const unFor = unOf(db);
  for (const l of lines0) { const un = unFor(l.skill); for (const s of split(l.text)) { const t = un(s); see(l.skill, t, formOf(t), false); } }
  const long = (f) => f.split(/⟦[^⟧]+⟧/).join('').length >= 4;
  const isShared = ([f, o]) => (o.texts.size > 1 && o.skills.size > 1) || (o.places > 1 && long(f) && [...o.texts].some((t) => t.length >= 12));
  const have = typeMap(db);
  // 2 か所以上で使っている物だけを、共通の文とする(1 か所だけの文は、似た文の判定(章 57)が調べる)
  for (const t of forms) if (have.has(t[0]) && isShared(t)) db.prepare("UPDATE sentence_type SET shared = 1 WHERE id = ? AND origin IN ('一覧', '登録')").run(have.get(t[0]));
  const miss = [...forms].filter(([f, o]) => !have.has(f) && o.places).sort((a, b) => isShared(b) - isShared(a) || b[1].n - a[1].n || (a[0] < b[0] ? -1 : 1));
  const close = near ? hook.nearMany(db, miss.map(([form]) => ({ form })), 3) : null;
  miss.forEach((t, k) => { const id = addType(db, t[0], { shared: isShared(t) ? 1 : 0, origin: '仮' }); close?.[k].forEach((x, i) => put(db, 'sentence_type_near', { type_id: id, rank: i + 1, near_id: x.id, score: x.score })); });
  let lines = 0; let uses = 0; const map = typeMap(db); for (const l of lines0) { uses += addLine(db, l, map, unFor(l.skill)); lines++; }
  // 値の入る所の種類: 使う所の値の全部が、同じ表の行を指すときだけ、その種類にする。混ざるときと、指さないときは、穴の形で決める
  const got = new Map(); for (const r of all(db, 'SELECT u.type_id t, p.hole h, p.kind k, count(*) c FROM sentence_piece p JOIN sentence_use u USING (line_id, n) WHERE u.by_type = 1 GROUP BY 1, 2, 3')) { const k = `${r.t}/${r.h}`; (got.get(k) ?? got.set(k, []).get(k)).push(r.k); }
  for (const t of all(db, 'SELECT id, form FROM sentence_type WHERE id NOT IN (SELECT type_id FROM sentence_op_form)')) addParams(db, t.id, t.form, (k) => got.get(`${t.id}/${k}`));
  checkLines(db); return { 一覧: list, 一覧にない文: miss.map(([form]) => form), 使った形: [...forms].filter(([f, o]) => o.places || isShared([f, o])).map(([f]) => f), lines, uses };
}
export function addParams(db, id, form, kinds = () => null) {
  const holes = [...form.matchAll(HOLES)].map((m) => m[1]);
  holes.forEach((h, k) => { const g = kinds(k + 1); const only = g?.length === 1 && g[0] !== '終了コード' ? g[0] : null;
    const kind = h === 'step番号' || (h === '番号' && only === 'step') ? 'step' : h === 'ファイルの名前' ? 'ファイル' : h === 'ツールの名前' ? 'ツール' : h === '数字' || h === '章・番号' ? (form.includes('終了コード ⟦数字') ? '終了コード' : '数字') : only ?? '字';
    put(db, 'sentence_type_param', { type_id: id, pos: k + 1, name: paramNames(form)[k], kind }); });
}
// 出し先の行の文が、文の表から作った文と、1 字も違わないことを確かめる。文の表にない行も、行のない文も断る
export function lineGaps(db) {
  const made = new Map(all(db, 'SELECT * FROM sentence_rendered').map((r) => [lineKey(r), r.text])); const out = [];
  for (const l of readLines(db)) { const k = lineKey(l); if (!made.has(k)) out.push(`文の表にない行: ${k}`); else if (made.get(k) !== l.text) out.push(`文の表と違う行: ${k}`); made.delete(k); }
  for (const r of all(db, 'SELECT line_id, n, pieces FROM sentence_use u WHERE pieces <> (SELECT count(*) FROM sentence_piece p WHERE p.line_id = u.line_id AND p.n = u.n)')) out.push(`部分の数が違う文: ${JSON.stringify(r)}`);
  return [...out, ...[...made.keys()].map((k) => `出し先のない文: ${k}`)];
}
const checkLines = (db, stop = (m) => { throw new Error(m); }) => { const bad = lineGaps(db); if (bad.length) stop(`文の表と、行の文が合わない ${bad.length} 件: ${bad.slice(0, 5).join(' / ')}`); };
// 新しい定型文を登録する(似た定型文の上位 3 件と、どれも当たらない理由が要る)。似方の計算は、文の表.mjs が hook に入れる
export const hook = { near: null, nearMany: null, suggest: null }; // suggest は、操作の決まった文と値を示す関数(操作.mjs が入れる)
const nearText = (list) => list.map((x) => `${x.id}「${shapeOf(x.form)}」(${x.score.toFixed(2)})`).join('、');
// 止めた理由に付ける案内。kuromojin がないときは、案内だけを省く(新しい定型文を登録する直しは、似た定型文を見ることが決まりなので、kuromojin がないと止まる)
const nearLine = (db, text) => { try { return hook.near ? nearText(hook.near(db, formOf(text))) : ''; } catch (e) { if (e.constructor.name !== 'MissingTool') throw e; return '(kuromojin がないので、計算していない)'; } };
export function newType(db, op, stop) {
  useForms(db); const s = String(op.定型文 ?? stop('直し「新しい定型文」に、欄 定型文 がない')).replace(/step ⟦step:[^⟧]+⟧/g, 'step 1-1').replace(/⟦(file|name):([^⟧]+)⟧/g, '$2').replace(/⟦common:([^⟧]+)⟧/g, '共通/$1');
  if (split(s).length > 1) stop(`新しい定型文に、2 文以上を書いた。1 文ずつ登録する: ${s}`);
  const form = formOf(s); const same = one(db, 'SELECT id, form FROM sentence_type WHERE form = ? OR shape = ?', form, shapeOf(form)); if (same) stop(`同じ定型文 ${same.id}「${shapeOf(same.form)}」がある。違うのは値だけなので、番号 ${same.id} と値を使う: ${s}`);
  const near = hook.near ? hook.near(db, form) : stop('似た定型文を計算できない'); const want = near.map((x) => x.id); const mine = [].concat(op.似た定型文 ?? []);
  const show = `似た定型文の上位は ${near.map((x) => `${x.id}「${shapeOf(x.form)}」(${x.score.toFixed(2)})`).join('、')}`;
  if (mine.length !== want.length || want.some((x, i) => x !== mine[i])) stop(`新しい定型文「${shapeOf(form)}」の欄 似た定型文 が、計算した上位と違う。${show}`);
  if (String(op.理由 ?? '').trim().length < 10) stop(`新しい定型文「${shapeOf(form)}」に、似た定型文のどれも当たらない理由(10 字以上)がない。${show}`);
  const id = addType(db, form, { origin: '登録', reason: op.理由.trim() }); addParams(db, id, form); near.forEach((x, i) => put(db, 'sentence_type_near', { type_id: id, rank: i + 1, near_id: x.id, score: x.score }));
  useForms(db); return id;
}
// 作り直し: ref の番号は読み込みで振り直すので、行と引数は保存せず、読み込んだ文から分け直す(型は保存用の行を使う)
export const relinkTypes = (db) => { const map = typeMap(db); const unFor = unOf(db); for (const l of readLines(db)) addLine(db, l, map, unFor(l.skill)); checkLines(db); };
// 直す前の文の一覧(step を元の表に戻したあとに呼ぶ)
export const beforeTypes = (db) => { useForms(db); const m = new Map(readLines(db).map((l) => [lineKey(l), l.text]));
  m.byLine = new Map(all(db, 'SELECT id, skill, tbl, step_key, section, seq, col FROM sentence_line').map((l) => [l.id, m.get(lineKey(l))])); m.lastType = one(db, 'SELECT coalesce(max(id), 0) id FROM sentence_type').id; return m; };
// 共通の文を使う直しの例。共通の文と、入れる値と、行の全部を共通の文で書く直しを示す
function useType(db, l, un, s, types, id, before) {
  const bareValue = (h) => (h.slot === 'step番号' ? h.text.replace(/^step\s*/, '') : h.slot === '章・番号' ? h.text.replace(/\s*章$/, '') : h.raw || h.slot === '番号' || h.slot === '数字' || h.slot === 'ファイルの名前' || h.slot === 'ツールの名前' ? h.text : h.text.slice(1, -1));
  const args = (x, t) => { const f = parseForm(un(x)); const names = all(db, 'SELECT name FROM sentence_type_param WHERE type_id = ? ORDER BY pos', t); return Object.fromEntries(f.holes.map((h, i) => [names[i].name, bareValue(h)])); };
  const parts = split(l.text).map((x) => { const t = types.get(formOf(un(x))); return t ? { ...(parseForm(un(x)).prefix ? { 前: parseForm(un(x)).prefix } : {}), 型: t, 引数: args(x, t) } : un(x); });
  const v = Object.entries(args(s, id)).map(([k, x]) => `${k}=${x}`).join('、');
  return `${l.skill}: 「${trim(un(s))}」は型 ${id} がある。共通の文 ${id}「${one(db, 'SELECT form FROM sentence_type WHERE id = ?', id).form}」を使い、${v ? `値に ${v} を入れる` : '値は入れない'}。直に書かず、直し ${JSON.stringify({ op: '型で文を直す', skill: l.skill, table: l.tbl, ...(l.step_key ? { step_key: l.step_key } : { section: l.section }), seq: l.seq, before, 文: parts })} を使う`;
}
// 直しのあと: 引数が変わった行は文を作り直し、手で書き換えた行は引数の行を捨てて分け直し、型があるのに直に書いた新しい文を止める
// given は、直し「文を直す」が書いた欄 before(行の鍵 → 直す前の文)。止めたときに見せる直しの例に、同じ before を入れる(なければ、同じ直しで足した行なので、足した文)
// symbol は、保存用.mjs の symbolizer(保存用.mjs がこのファイルを読むので、呼ぶ側から受け取る)
export function syncTypes(db, before, fromType, stop, given = new Map(), symbol = () => (t) => t) {
  useForms(db);
  const now = new Map(readLines(db).map((l) => [lineKey(l), l])); const synced = new Set();
  for (const r of all(db, 'SELECT * FROM sentence_rendered')) {
    const k = lineKey(r); const l = now.get(k);
    if (!l || before.byLine.get(r.line_id) !== l.text) { db.prepare('DELETE FROM sentence_line WHERE id = ?').run(r.line_id); continue; }
    if (r.text === l.text) continue;
    // 指す先の行が消えて部分が欠けた行は、文を書き換えずに、引数の行を捨てる
    if (one(db, 'SELECT 1 FROM sentence_use u WHERE u.line_id = ? AND u.pieces <> (SELECT count(*) FROM sentence_piece p WHERE p.line_id = u.line_id AND p.n = u.n)', r.line_id)) { db.prepare('DELETE FROM sentence_line WHERE id = ?').run(r.line_id); continue; }
    const [cond, args] = r.step_key != null ? ['step_key = ?', [r.step_key]] : ['section = ?', [r.section]];
    db.prepare(`UPDATE ${r.tbl} SET ${r.col} = ? WHERE skill = ? AND ${cond} AND ${/^step_[qc]/.test(r.tbl) ? 'line_seq' : 'seq'} = ?`).run(r.text, r.skill, ...args, r.seq);
    l.text = r.text; synced.add(k);
  }
  const types = new Map(all(db, 'SELECT form, id FROM sentence_type').map((t) => [t.form, t.id])); const bad = []; const op = opReader(db);
  const have = new Set(all(db, 'SELECT skill, tbl, step_key, section, seq, col FROM sentence_line').map(lineKey));
  // 前からあった文(同じスキルの直す前の文。番号の参照記号を抜いて比べる)は、止めない
  const bare = (skill, s) => JSON.stringify([skill, trim(s).replace(/⟦\d+⟧/g, '⟦⟧')]);
  const old = new Set([...before].flatMap(([k, t]) => split(t).map((s) => bare(JSON.parse(k)[0], s))));
  const miss = new Map(); const adds = [];
  for (const [k, l] of now) {
    if (have.has(k)) continue;
    const un = resolver(db, l.skill).un; const typed = fromType.has(k) || before.get(k) === l.text || synced.has(k) || /^step_[qc]/.test(l.tbl); // 質問と選択肢は、番号をスクリプトが付ける
    // 操作に当たる文は、決まった文ならそのまま通し、違えば、使う決まった文を示す(定型文の番号があっても、版の登録でビュー sentence_op_hit が止める)
    for (const s of split(l.text)) { const t = un(s); const o = op(t); const id = types.get(formOf(t)); if (!id) { miss.set(formOf(t), [l.skill, trim(t), o]); continue; }
      if (!o && !typed && id <= before.lastType && !old.has(bare(l.skill, s))) bad.push(useType(db, l, un, s, types, id, given.get(k) ?? symbol(db, l.skill)(l.text))); }
    adds.push(l);
  }
  if (bad.length) stop(`型がある文を、値を直に書いて登録しようとした:\n${bad.map((b) => `  - ${b}`).join('\n')}`);
  if (miss.size) stop(`当たる定型文がない文を登録しようとした。似た定型文が当たるなら、文をその定型文に直す。どれも当たらないときだけ、直し {"op":"新しい定型文","定型文":"<文>","似た定型文":[上位 3 件の番号],"理由":"<どれも当たらない理由>"} を先に並べる:\n${[...miss.values()].map(([k, t, o]) => `  - ${k}: 「${t}」。${o && hook.suggest ? hook.suggest(db, o) : `似た定型文: ${nearLine(db, t)}`}`).join('\n')}`);
  for (const l of adds) addLine(db, l, types, resolver(db, l.skill).un);
  checkLines(db, stop);
}
// 型の穴に引数を入れた文を作る。指す先の表がある種類の引数は、表にない名前を断る
export function fillType(db, skill, id, args, stop) {
  const t = one(db, 'SELECT form FROM sentence_type WHERE id = ?', id) ?? stop(`型 ${id} がない`);
  const params = all(db, 'SELECT name, kind FROM sentence_type_param WHERE type_id = ? ORDER BY pos', id); let i = 0;
  // 引数の名前と穴の名前は、過不足なく同じにする(番号がずれた直しが、別の定型文へ、断られずに入るのを防ぐ)
  const given = Object.keys(args ?? {}); const extra = given.filter((k) => !params.some((p) => p.name === k)); if (extra.length || given.length !== params.length) stop(`型 ${id} の穴は ${params.length} 個、引数は ${given.length} 個で、合わない(足りない引数: ${params.filter((p) => !given.includes(p.name)).map((p) => p.name).join('、') || 'なし'}、穴のない引数: ${extra.join('、') || 'なし'})。定型文: ${t.form}`);
  const has = (sql, ...a) => !!one(db, sql, ...a);
  const known = { 受け渡す値: (v) => has('SELECT 1 FROM (SELECT skill, name FROM step_value UNION ALL SELECT skill, name FROM skill_artifact UNION ALL SELECT skill, name FROM skill_input UNION ALL SELECT skill, name FROM skill_output) WHERE skill = ? AND name = ?', skill, v), 章: (v) => has('SELECT 1 FROM reference_chapter WHERE title = ?', v), ツール: (v) => has('SELECT 1 FROM tool WHERE name = ?', v), スキル: (v) => has('SELECT 1 FROM skill WHERE name = ?', v) };
  return t.form.replace(/⟦([^⟧]+)⟧/g, (m, h) => {
    const p = params[i++]; const v = String(args?.[p.name] ?? stop(`型 ${id} の引数 ${p.name}(${p.kind})がない`));
    if (known[p.kind] && !known[p.kind](v)) stop(`型 ${id} の引数 ${p.name}: ${p.kind}の表にない名前: ${v}`);
    return wrap(h, v);
  });
}
const typesOf = (db) => { useForms(db); return new Map(all(db, 'SELECT form, id FROM sentence_type').map((t) => [t.form, t.id])); };
// 直しの文は、step を ⟦step:名札⟧ で書くので、番号の形に読み替えてから、型の形にする
const opForm = (s) => formOf(s.replace(/step ⟦step:[^⟧]+⟧/g, 'step 1-1'));
// 2 つ以上の文を持つ行の文を作る。型のある文を、字のまま渡すのは断る
export function fillLine(db, skill, parts, stop) {
  const types = typesOf(db);
  const op = opReader(db);
  return parts.map((p) => { if (p?.操作) return `${p.前 ?? ''}${fillOp(db, p.操作, p.値 ?? {}, stop, p.形)}`; if (typeof p !== 'string') return `${p.前 ?? ''}${fillType(db, skill, p.型, p.引数 ?? {}, stop)}`;
    for (const s of split(p)) if (!op(s) && types.has(opForm(s))) stop(`型 ${types.get(opForm(s))} がある文を、欄 文 に字のまま書いた: ${s}`); return p; }).join('');
}
// 直し「文を直す」の並びのうち、型がある文に直す物を、直し「型で文を直す」に替える(型と引数から作った文が、元の直しの文と 1 字も違わない文だけを、型にする)
export function typedOps(db, ops) {
  const HOLE = { 番号: '(.+?)', ツールの名前: '([^。]+?)', ファイルの名前: '([^\\s、。]+)', コード内の値: '`([^`]+)`', かぎ括弧の名前: '「([^」]+)」', 山括弧の値: '<([^>]+)>', step番号: 'step (.+?)', '章・番号': '(\\d+) 章', 数字: '(\\d+(?:\\.\\d+)*)' };
  const types = typesOf(db);
  const op = opReader(db);
  const typed = (s) => {
    if (op(s)) return s; const form = opForm(s); const id = types.get(form); if (!id) return s;
    const holes = [...form.matchAll(/⟦([^⟧]+)⟧/g)].map((m) => m[1]);
    const got = new RegExp(`^${form.split(/⟦[^⟧]+⟧/).map((t, i) => esc(t) + (i < holes.length ? HOLE[holes[i]] ?? '([^。]+?)' : '')).join('')}$`).exec(s); if (!got) return s;
    let i = 0; if (form.replace(/⟦([^⟧]+)⟧/g, (m, h) => wrap(h, got[++i])) !== s) return s;
    return { 型: id, 引数: Object.fromEntries(all(db, 'SELECT name FROM sentence_type_param WHERE type_id = ? ORDER BY pos', id).map((p, j) => [p.name, got[j + 1]])) };
  };
  return ops.map((o) => {
    if (o.op !== '文を直す' || o.column !== 'text' || !['step_line', 'skill_bullet', 'skill_text'].includes(o.table)) return o;
    const parts = split(o.text).map(typed); if (parts.every((p) => typeof p === 'string')) return o;
    return { op: '型で文を直す', skill: o.skill, table: o.table, ...o.where, before: o.before, ...(parts.length === 1 ? parts[0] : { 文: parts }), reason: o.reason };
  });
}
// 1 行の文を作る。list は、{型, 引数, 前} か、型のない文の字の並び
