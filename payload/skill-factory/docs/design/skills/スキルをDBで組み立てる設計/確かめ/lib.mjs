// 目的: 実物のスキルのフォルダを、設計の案の表に取り込み、表から SKILL.md とファイル一式を組み立て直す(試作)。
//       雛形の型は、「phase と step」と「チェックポイント」の 2 つを扱う。
// 読むもの: スキルのフォルダ、../schema.sql
// 書くもの: なし(呼び出し側が渡した DB にだけ書く)
import { EXT } from '../試し/拡張.mjs';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path'; import os from 'node:os';


export const DIR = path.dirname(decodeURIComponent(new URL(import.meta.url).pathname));
// 表の定義は、schema.sql と、そのあとに流す テスト計画書.sql(テスト計画書の表、制約、トリガー、違反のビュー)の 2 つ
import { openForms } from './文の形.mjs';
import { nameOf, putFile, unpack } from './まとめ.mjs'; import { fast } from './速い接続.mjs'; import { splitGate } from './枝.mjs';
export const SCHEMA = splitGate(fs.readFileSync(path.join(DIR, '..', 'schema.sql'), 'utf8') + '\n' + fs.readFileSync(path.join(DIR, '..', 'テスト計画書.sql'), 'utf8') + '\n' + fs.readFileSync(path.join(DIR, '..', '型.sql'), 'utf8') + '\n' + fs.readFileSync(path.join(DIR, '..', '止まる形.sql'), 'utf8') + '\n' + fs.readFileSync(path.join(DIR, '..', '止まる形-通してよい形.sql'), 'utf8') + '\n' + fs.readFileSync(path.join(DIR, '..', '規約とhook.sql'), 'utf8')
  + (EXT.sql ?? []).map((f) => '\n' + fs.readFileSync(f, 'utf8')).join('')); // 拡張の表(試し/拡張.mjs)
export const FLOW_PATH = 'assets/手順の進め方/流れ.md';
export const COND_PATH = 'assets/合格の条件.md'; export const GUIDE_PATH = 'assets/guide/構成.md'; export const GUIDE_HTML = 'guide.html';
export const PS = 'phase と step'; export const CP = 'チェックポイント'; export const ETC = 'そのほか';
// 書き出すファイルの権限。scripts/ と scripts/tests/ の直下のファイルは、実行できる権限にする
export const fileMode = (p) => (/^scripts\/(tests\/)?[^/]+$|^scripts\/shared\/[^/]+\.mjs$/.test(p) ? 0o755 : 0o644);
export const writeSkillFile = (to, p, body) => { fs.chmodSync(putFile(to, body), fileMode(p)); }; // まとめ.sql の中の決まりは、まとめ.sql 1 本に入れる
export const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
export const openDb = (file = ':memory:') => { const db = fast(openForms(file)); db.exec('PRAGMA recursive_triggers = ON'); db.exec(SCHEMA); return db; };
export const SAMPLE_DIR = 'samples/'; export const CERT_PATH = 'assets/guide/認定.json';
export const nowStamp = (d = new Date()) => { const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };
// 検査の日時(秒まで)。1 分の中で、検査を続けて登録できる
export const nowStampSec = (d = new Date()) => `${nowStamp(d)}${String(d.getSeconds()).padStart(2, '0')}`;
export const q = (db, sql, ...a) => db.prepare(sql).all(...a);

// 雛形(章、表の列、決まった文)を、DB の表から読む。組み立ては、章の見出し、表の見出し、決まった文を、ここからだけ取る
export function loadTemplate(db, form) {
  const sec = q(db, 'SELECT * FROM template_section WHERE form = ? ORDER BY seq', form); const by = new Map(sec.map((x) => [x.section_key, x]));
  const cols = Map.groupBy(q(db, 'SELECT * FROM template_column WHERE form = ? ORDER BY section_key, seq', form), (c) => c.section_key);
  const text = new Map(q(db, 'SELECT text_key, text FROM template_text WHERE form = ?', form).map((r) => [r.text_key, r.text]));
  const need = (m, k, what) => { if (!m.has(k)) throw new Error(`雛形(${form})に、${what}「${k}」がない`); return m.get(k); };
  return { form, sec, by, cols, text, H: (key) => { const x = need(by, key, '章'); return `${'#'.repeat(x.level)} ${x.heading}`; }, head: (key) => (cols.get(key) ?? []).map((c) => c.heading), txt: (k) => need(text, k, '決まった文') };
}
// 取り込み(SKILL.md を読んで表に分ける)は、schema.sql が入れた雛形の行で読む
const BASE = (() => { const db = openDb(); const t = { [PS]: loadTemplate(db, PS), [CP]: loadTemplate(db, CP) }; db.close(); return t; })();
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const HRE = (form, key) => new RegExp(`^${esc(BASE[form].H(key))}$`);
const G_TITLE = '# guide.html の元のデータ(guide.html にだけ使う表と行)';
const G_ART = ['名前', '置き場', '作る step', '消す step']; const G_FLOW = ['phase', '名前', 'step']; const G_DEC = ['step', '何を見て決めるか'];
const G_SAMPLE = ['見本', '読む人に分からせること', '見る所', '見せる字']; const G_SCRIPT = ['パス', '役割', '使う step']; const G_REF = ['パス', '章', '章の種類', '外に出す理由', '内容', '使う step'];
const SAMPLE_LABEL = '見本を作るコマンド: ';
const KINDS = ['固定', 'AI', '繰り返し', 'やり直し', 'ユーザー確認', '委任'];
const STEP_HEAD = new RegExp(`^### step (\\d+)-(\\d+) (.+) \\[(${KINDS.join('|')})\\]$`);
const phaseLine = (no) => BASE[PS].txt('phase の合格の条件').replace('{no}', no);
const row = (cells) => `| ${cells.join(' | ')} |`;
const sep = (n) => `|${'---|'.repeat(n)}`;
const cellsOf = (line) => line.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
export class Reject extends Error {}
const reject = (why) => { throw new Reject(why); };

// ---- スキルのフォルダのファイルを読む ----
export function readSkillFiles(dir) {
  const files = new Map(); const skipped = [];
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(d, e.name); const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink()) { skipped.push(r); continue; }
      if (e.isDirectory()) { if (!['.tools', 'node_modules'].includes(e.name)) walk(p, r); continue; }
      if (e.name === '.DS_Store') continue;
      files.set(r, fs.readFileSync(p));
    }
  };
  walk(dir, '');
  return { files: unpack(files), skipped };
}

// ---- 1 行の文の中の、step の番号、ファイルのパス、段の名前を ⟦番号⟧ に置き換える ----
function makeTokenizer(model, opt = {}) {
  const paths = [...model.paths].filter((p) => p.includes('/')).sort((a, b) => b.length - a.length);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pathRe = paths.length ? new RegExp(`(?<![A-Za-z0-9_.\\-])(${paths.map(esc).join('|')})(?![A-Za-z0-9_\\-/]|\\.[A-Za-z0-9])`, 'g') : null;
  const numRe = /(?<![\dA-Za-z.<\-⟦])(\d+-\d+)(?![\dA-Za-z>\-⟧]|\.\d)/g;
  // フォルダを除いたファイルの名前(例: select-breaks.mjs)。スキルの中で 1 つだけの、英数字の名前に限る。SKILL.md は、テストの見本の中に同じ名前のファイルがあっても、いつもこのスキルの本体を指すので、除く
  const names = new Map(); const dup = new Set();
  for (const p of paths) { const b = nameOf(p); if (!/^(?:まとめ\.sql\/)?[A-Za-z0-9_.\-]{8,}$/.test(b) || !b.includes('.') || b === 'SKILL.md') continue; if (names.has(b)) dup.add(b); names.set(b, p); }
  for (const b of dup) names.delete(b);
  const nameRe = names.size ? new RegExp(`(?<![A-Za-z0-9_\\-.⟧])(${[...names.keys()].sort((a, b) => b.length - a.length).map(esc).join('|')})(?![A-Za-z0-9_\\-]|\\.[A-Za-z0-9])`, 'g') : null;
  const add = (owner, target, key) => { model.refs.push({ owner, target, key }); return `⟦${model.refs.length}⟧`; };
  return (text, owner = null) => {
    if (text == null) return text;
    if (/[⟦⟧]/.test(text)) reject('文が、置き換えに使う文字 ⟦ ⟧ を持つ');
    let out = pathRe ? text.replace(pathRe, (m) => add(owner, 'ファイル', m)) : text;
    // 「package.json、package-lock.json」の並びは、npm がツールのフォルダに作るファイルで、スキルのファイルでない。参照記号に替えると、同じ step が別の共通の step になる
    if (nameRe) out = out.replace(nameRe, (m, _, at) => (m === 'package.json' && out.startsWith('、package-lock.json', at + m.length) ? m : add(owner, 'ファイルの名前', names.get(m))));
    // 段の名前。「段「案」」の形だけを置き換える。ない段の名前は、取り込みを止める
    if (model.form === CP) out = out.replace(/段「([^」⟦]+)」/g, (m, name) => { if (!model.stageKeys.has(name)) reject(`ない段の名前を書いた文: 段「${name}」`); return `段「${add(owner, '段', model.stageKeys.get(name))}」`; });
    // step の番号。「step 」の直後か、番号の並び(、/ から / か / と)の中の番号だけを置き換える
    const found = [...out.matchAll(numRe)]; let res = ''; let last = 0; let prevEnd = -1; let prevTok = false;
    found.forEach((m, i) => {
      const before = out.slice(0, m.index); const gap = prevEnd >= 0 ? out.slice(prevEnd, m.index) : null;
      const next = found[i + 1]; const nextGap = next ? out.slice(m.index + m[0].length, next.index) : null;
      const chained = prevTok && /^(、| から | か | と |、step |、および )$/.test(gap);
      const listStart = nextGap === '、' && model.stepKeys.has(next[1]);
      const isStep = model.stepKeys.has(m[1]);
      const want = opt.aggressive || /step $/.test(before) || chained || listStart;
      if (want && !isStep && /step $/.test(before)) model.findings.push(`このスキルにない番号の step を指す文(ほかのスキルの step を指す文の可能性がある): step ${m[1]}`);
      const tok = want && isStep;
      res += out.slice(last, m.index) + (tok ? add(owner, 'step', model.stepKeys.get(m[1])) : m[0]);
      last = m.index + m[0].length; prevEnd = last; prevTok = tok;
      if (!tok && isStep && !opt.quiet) model.missed.push(`${m[1]}: ${text.slice(0, 60)}`);
    });
    return res + out.slice(last);
  };
}

// ---- 括弧の外の読点で分ける ----
function splitTop(s, delim = '、') {
  const out = []; let depth = 0; let cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '「') depth++; else if (ch === ')' || ch === '」') depth--;
    if (ch === delim && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur); return out;
}

// ---- 行き先の行、質問の行、選択肢の行を列に分ける。組み立て直して元と同じになる行だけを受け入れる ----
const renderRouteRaw = (items) => `${items.map((it, i) => {
  const cond = it.cond === 'ほか' ? 'ほか' : `${i === 0 ? '終了コード ' : ''}${it.exit_code}`;
  const tgt = it.target === 'step' ? `step ${it.num}` : it.target;
  return `${cond}${it.cond_note != null ? `(${it.cond_note})` : ' '}→ ${tgt}${it.target_note != null ? `(${it.target_note})` : ''}`;
}).join('、')}。`;
function parseRoute(line) {
  if (!/^(終了コード \d+|ほか)/.test(line) || !line.endsWith('。')) return null;
  const items = [];
  for (const part of splitTop(line.slice(0, -1))) {
    const m = part.match(/^(?:終了コード )?(\d+|ほか)(?:\((.*)\)| )→ (?:step (\d+-\d+)|(中止|次の行))(?:\((.*)\))?$/s);
    if (!m) return null;
    items.push({ cond: m[1] === 'ほか' ? 'ほか' : '終了コード', exit_code: m[1] === 'ほか' ? null : Number(m[1]), cond_note: m[2] ?? null,
      target: m[3] ? 'step' : m[4], num: m[3] ?? null, target_note: m[5] ?? null });
  }
  return renderRouteRaw(items) === line ? items : null;
}
const renderQuestionRaw = (x) => `質問: ${x.text}(${x.select_mode}。選択肢にない回答: ${x.other_answer})`;
function parseQuestion(line) {
  const m = line.match(/^質問: (.*)\((1 つだけ選ぶ|複数を選べる)。選択肢にない回答: (.*)\)$/);
  if (!m) return null;
  const x = { text: m[1], select_mode: m[2], other_answer: m[3] };
  return renderQuestionRaw(x) === line ? x : null;
}
const renderChoiceRaw = (c) => `- ${c.name}${c.recommended ? '(推奨)' : ' '}→ ${c.target === '中止' ? '中止' : c.target === '呼んだ元' ? c.back_text : `step ${c.num}${c.target === '戻る' ? ' へ戻る' : ''}`}`
  + `${c.action_note != null ? `(${c.action_note})` : ''}${c.reason != null ? `。理由: ${c.reason}` : ''}${c.next_action != null ? `。ユーザーが次にすること: ${c.next_action}` : ''}`;
function parseChoice(line) {
  const m = line.match(/^- (.+?)(\(推奨\)| )→ (?:step (\d+-\d+)( へ戻る)?|(中止)|(コマンドを頼んだ step|step <コマンドを頼んだ step の番号>))(.*)$/);
  if (!m) return null;
  let rest = m[7]; let action_note = null; let reason = null; let next_action = null;
  if (rest.startsWith('(')) {
    let depth = 0; let end = -1;
    for (let i = 0; i < rest.length; i++) { if (rest[i] === '(') depth++; else if (rest[i] === ')' && --depth === 0) { end = i; break; } }
    if (end < 0) return null;
    action_note = rest.slice(1, end); rest = rest.slice(end + 1);
  }
  if (rest.startsWith('。理由: ')) {
    reason = rest.slice('。理由: '.length);
    const i = reason.indexOf('。ユーザーが次にすること: ');
    if (i >= 0) { next_action = reason.slice(i + '。ユーザーが次にすること: '.length); reason = reason.slice(0, i); }
  } else if (rest !== '') return null;
  const c = { name: m[1], recommended: m[2] === '(推奨)' ? 1 : 0, target: m[5] ? '中止' : m[6] ? '呼んだ元' : m[4] ? '戻る' : 'step', num: m[3] ?? null, back_text: m[6] ?? null, action_note, reason, next_action };
  // DB の制約に合わない形の選択肢は、文のまま持つ
  if (c.target === '中止' && (c.recommended || c.reason == null || c.next_action == null)) return null;
  if (c.target !== '中止' && c.next_action != null) return null;
  if (c.recommended && c.reason == null) return null;
  return renderChoiceRaw(c) === line ? c : null;
}

// ---- 文、コードブロック、空行の並びを、行の種類ごとの行にする ----
function blocks(lines, where, textOf = (t) => t) {
  const rows = [];
  for (let k = 0; k < lines.length; k++) {
    const f = lines[k].match(/^```(.*)$/);
    if (f) { const body = []; k++; while (k < lines.length && lines[k] !== '```') body.push(lines[k++]); if (k >= lines.length) reject(`${where}のコードブロックが閉じていない`); rows.push({ kind: 'コード', lang: f[1] || null, text: body.join('\n') }); }
    else if (lines[k] === '') rows.push({ kind: '空行' });
    else rows.push({ kind: '文', text: textOf(lines[k]) });
  }
  return rows;
}
const renderBlocks = (rows) => rows.flatMap((l) => (l.kind === '空行' ? [''] : l.kind === 'コード' ? ['```' + (l.lang ?? ''), ...(l.text === '' ? [] : l.text.split('\n')), '```'] : [l.text]));

// ---- step の本文の行を、行の種類ごとに分ける ----
function parseBody(lines, stepKey, kind, model, tok) {
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  while (lines.length && lines[0] === '') lines.shift();
  const out = []; let hasQuestion = false; const names = new Set(); let recommended = 0;
  for (const b of blocks(lines, `step ${stepKey} `)) {
    if (b.kind !== '文') { out.push(b); if (b.kind === 'コード') model.count.code++; continue; }
    const l = b.text; model.count.lines++;
    const route = parseRoute(l); const codes = route?.filter((it) => it.cond !== 'ほか').map((it) => it.exit_code) ?? [];
    if (route && route.every((it) => it.target !== 'step' || model.stepKeys.has(it.num)) && new Set(codes).size === codes.length && route.length - codes.length <= 1) {
      out.push({ kind: '行き先', items: route.map((it) => ({ ...it, target_step_key: it.num ? model.stepKeys.get(it.num) : null,
        cond_note: tok(it.cond_note, stepKey), target_note: tok(it.target_note, stepKey) })) });
      model.count.route++; continue;
    }
    if (/^(終了コード \d+|ほか).*→/.test(l)) model.count.routeAsText++;
    const x = kind === 'ユーザー確認' && !hasQuestion ? parseQuestion(l) : null;
    if (x) { out.push({ kind: '質問', text: tok(x.text, stepKey), select_mode: x.select_mode, other_answer: tok(x.other_answer, stepKey) }); hasQuestion = true; model.count.question++; continue; }
    if (/^質問: /.test(l)) model.count.questionAsText++;
    const c = hasQuestion ? parseChoice(l) : null;
    if (c && (c.target === '中止' || c.target === '呼んだ元' || model.stepKeys.has(c.num)) && !names.has(c.name) && !(c.recommended && recommended)) {
      names.add(c.name); recommended += c.recommended;
      out.push({ kind: '選択肢', name: c.name, recommended: c.recommended, target: c.target, target_step_key: c.num ? model.stepKeys.get(c.num) : null, back_text: c.back_text,
        action_note: tok(c.action_note, stepKey), reason: tok(c.reason, stepKey), next_action: tok(c.next_action, stepKey) });
      model.count.choice++; continue;
    }
    if (hasQuestion && /^- .*→/.test(l)) model.count.choiceAsText++;
    out.push({ kind: '文', text: tok(l, stepKey) }); model.count.text++;
  }
  return out;
}

// ---- SKILL.md を上から読むスクリプト。2 つの型の取り込みが使う ----
function reader(md, model) {
  if (md.includes('\r')) reject('SKILL.md が CR の改行を持つ');
  const L = md.split('\n'); const r = { i: 0, L };
  r.skipBlank = () => { while (r.i < L.length && L[r.i] === '') r.i++; };
  r.expect = (s) => { if (L[r.i] !== s) reject(`${r.i + 1} 行目が「${s}」でない: ${String(L[r.i]).slice(0, 60)}`); r.i++; };
  r.head = (s) => { r.expect(s); r.skipBlank(); };
  r.frontMatter = (name) => {
    r.expect('---'); let hasName = false;
    while (L[r.i] !== '---') {
      const m = L[r.i]?.match(/^([a-z-]+): (.*)$/); if (!m) reject(`先頭のメタデータの ${r.i + 1} 行目が「名前: 値」の 1 行でない`);
      if (m[1] === 'name') { if (m[2] !== name) reject('name がフォルダの名前と違う'); if (model.meta.length || model.description != null) reject('name が 1 行目でない'); hasName = true; }
      else if (m[1] === 'description') {
        if (!hasName || model.meta.length) reject('description が 2 行目でない');
        if (m[2] === '|') { const d = []; while (/^  \S/.test(L[r.i + 1] ?? '')) d.push(L[++r.i].slice(2)); if (!d.length) reject('description の中身がない'); model.description = d.join('\n'); }
        else model.description = m[2];
      } else model.meta.push({ key: m[1], value: m[2] });
      r.i++;
    }
    if (!hasName || model.description == null) reject('name か description がない');
    r.i++; r.skipBlank();
    const t = L[r.i]?.match(/^# (.+)$/); if (!t) reject('「# 」の見出しがない'); model.title = t[1]; r.i++; r.skipBlank();
  };
  // 章の中の、表と箇条書きの後ろの文。次の見出しの前の空行 1 つは、章の区切りなので持たない
  r.tail = (section, until, tok) => {
    const start = r.i; while (r.i < L.length && !until.test(L[r.i])) r.i++;
    const lines = L.slice(start, r.i); if (lines.pop() !== '') reject(`章「${section}」の終わりに空行がない`);
    for (const b of blocks(lines, `章「${section}」`, section === '使い方の例' ? (t) => t : tok)) model.texts.push({ section, ...b });
  };
  r.bullets = (section, shift, tok) => {
    let n = 0;
    while (L[r.i] !== '' && L[r.i] !== undefined) {
      const m = L[r.i].match(/^((?:  )*)- (.+)$/); if (!m) break;
      const depth = m[1].length / 2 - shift; if (depth < 0 || depth > 2) break;
      model.bullets.push({ section, depth, text: tok(m[2]) }); r.i++; n++;
    }
    return n;
  };
  r.table = (head, shortOk = false) => {   // shortOk: 末尾の列が 1 つ欠けた行も読む(呼ぶ側が、欠けた行を違反に出す)
    if (L[r.i] === 'なし') { r.i++; return []; }
    if (L[r.i] !== row(head)) reject(`${r.i + 1} 行目が、表の見出し「${head.join(' | ')}」でない`); r.i++;
    r.expect(sep(head.length)); const rows = [];
    while (L[r.i]?.startsWith('|')) {
      const c = cellsOf(L[r.i]); if ((c.length !== head.length && !(shortOk && c.length === head.length - 1)) || row(c) !== L[r.i]) reject(`${r.i + 1} 行目の表の行が、${head.length} 列の決まった形でない`);
      rows.push(c); r.i++;
    }
    return rows;
  };
  return r;
}
const withNote = (cell, values, what) => { const m = cell.match(new RegExp(`^(${values.join('|')})(?:\\((.+)\\))?$`)); if (!m) reject(`${what}が、決まった値でない: ${cell.slice(0, 40)}`); return [m[1], m[2] ?? null]; };
const newModel = (name, form, paths) => ({ name, form, paths, refs: [], findings: [], missed: [], meta: [], bullets: [], texts: [], inputs: [], outputs: [], tools: [], phases: [], steps: [],
  stages: [], checkpoints: [], conditions: [], artifacts: [], decisions: [], samples: [], scriptNotes: [], references: [], docs: { cond: false, guide: false }, docIssues: [], stepKeys: new Map(), stageKeys: new Map(), count: { lines: 0, text: 0, route: 0, routeAsText: 0, question: 0, questionAsText: 0, choice: 0, choiceAsText: 0, code: 0 } });
function outputs(r, model, tok) {
  for (const c of r.table(BASE[model.form].head('最終出力'))) {
    const [kind, detail] = withNote(c[1], ['ファイル', 'フォルダ', 'チャットへの表示', '外部への書き込み'], `最終出力「${c[0]}」の出力の種類`);
    const [zero_ok, note] = withNote(c[3], ['はい', 'いいえ'], `最終出力「${c[0]}」の 0 件でもよいか`);
    if (model.form === PS && kind === 'チャットへの表示' && detail == null) reject(`最終出力「${c[0]}」のチャットへの表示が、表示の種類を持たない`);
    if (['ファイル', 'フォルダ'].includes(kind) && detail != null) reject(`最終出力「${c[0]}」の出力の種類が、括弧を持つ`);
    if (zero_ok === 'いいえ' && note != null) reject(`最終出力「${c[0]}」の「いいえ」が、括弧を持つ`);
    model.outputs.push({ name: c[0], kind, kind_detail: detail, how: tok(c[2]), zero_ok: zero_ok === 'はい' ? 1 : 0, zero_ok_note: tok(note) });
  }
}
function tools(rows, model, tok) {
  for (const c of rows) {
    const own = c[1] === 'スキルごとのツール';
    if (!own && c[1] !== '前提') reject(`前提ツール「${c[0]}」の区分が、決まった値でない`);
    // 前提のツールの版は、「なし」か、下限の版の形(22.13.0 以上(23 系は 23.5.0 以上、…))
    const lower = own || c[2] === 'なし' ? null : /^(\d+\.\d+\.\d+) 以上(?:\((\d+ 系は \d+\.\d+\.\d+ 以上(?:、\d+ 系は \d+\.\d+\.\d+ 以上)*)\))?$/.exec(c[2]);
    if (!own && ((c[2] !== 'なし' && !lower) || c[3] !== 'なし')) reject(`前提ツール「${c[0]}」が、下限の版の形でない版か、有無を見るファイルを持つ`);
    const nums = c[4]?.split('、') ?? []; const all = c[4] != null && nums.every((n) => model.stepKeys.has(n));
    model.tools.push({ tool: c[0], class: c[1], version: own ? c[2] : null, probe_file: own ? c[3] : null, min_version: lower ? lower[1] : null, series: lower?.[2] ? lower[2].split('、').map((x) => /^(\d+) 系は (\S+) 以上$/.exec(x)).map((m) => ({ major: Number(m[1]), min_version: m[2] })) : [],
      steps: all ? nums.map((n) => model.stepKeys.get(n)) : [], steps_text: all || c[4] == null ? null : tok(c[4]) });
  }
}
const inFence = (body) => body.filter((b) => /^```/.test(b)).length % 2 === 1;

// ---- 型を見分けて取り込む ----
export function parseSkill(name, files, skipDocs = new Set()) {
  const md = files.get('SKILL.md').toString('utf8');
  const model = new RegExp(HRE(CP, '必須のチェックポイント').source, 'm').test(md) ? parseCheckpoint(name, md, files) : parsePhaseStep(name, md, files);
  // 合格の条件.md と 構成.md。表に分けられないときは、部品のファイルのまま持ち、理由を控える
  for (const [key, p, f] of [['cond', COND_PATH, parseConditions], ['guide', GUIDE_PATH, parseGuide]]) {
    if (model.form !== PS || !files.has(p) || skipDocs.has(key)) continue;
    const keep = { refs: model.refs.length, texts: model.texts.length };
    try { f(model, files, makeTokenizer(model, { aggressive: true, quiet: true })); model.docs[key] = true; }
    catch (e) { if (!(e instanceof Reject)) throw e; model.refs.length = keep.refs; model.texts.length = keep.texts; model.docIssues.push(`${p}: ${e.message}`);
      if (key === 'cond') { model.conditions = []; model.conditionToc = 0; } else { model.artifacts = []; model.decisions = []; model.samples = []; model.scriptNotes = []; model.references = []; model.sampleCommand = null; } }
  }
  return model;
}
const stepOrder = (model) => model.phases.flatMap((ph) => model.steps.filter((st) => st.phase === ph.key).sort((a, b) => a.no - b.no));
const flowRows = (phases) => phases.map((ph, k) => [String(k + 1), ph.name, ph.n === 1 ? `${k + 1}-1` : `${k + 1}-1 から ${k + 1}-${ph.n}`]);
const tocOf = (has) => ['中間成果物', '流れ', ...(has.dec ? ['確認の決め方'] : []), ...(has.sample ? ['見本を作るコマンド'] : []), '使用するスクリプト', '使用するリファレンス'];

// ---- assets/合格の条件.md を、phase ごとの行に分ける ----
function parseConditions(model, files, tok) {
  const L = files.get(COND_PATH).toString('utf8').split('\n'); let i = 0;
  const exp = (x) => { if (L[i] !== x) reject(`${i + 1} 行目が「${x}」でない: ${String(L[i]).slice(0, 40)}`); i++; };
  exp('# 合格の条件'); exp('');
  if (L[i] === '## 目次') { i++; exp(''); model.phases.forEach((p, k) => exp(`- phase ${k + 1}`)); exp(''); model.conditionToc = 1; }
  model.phases.forEach((p, k) => {
    exp(`## phase ${k + 1}`); exp(''); let cnt = 0;
    while (/^- /.test(L[i] ?? '')) { model.conditions.push({ phase: p.key, text: tok(L[i].slice(2)) }); i++; cnt++; }
    if (!cnt) reject(`phase ${k + 1} の合格の条件の行がない`);
    exp('');
  });
  if (i !== L.length) reject(`最後の phase の後ろに行がある: ${String(L[i]).slice(0, 40)}`);
}

// ---- assets/guide/構成.md を、章ごとの表の行に分ける ----
function parseGuide(model, files, tok) {
  const fake = { texts: model.texts, meta: [] }; const r = reader(files.get(GUIDE_PATH).toString('utf8'), fake); const L = r.L;
  const pathCell = (c, what) => { const m = c.match(/^`([^`]+)`$/); if (!m || (!files.has(m[1]) && !m[1].startsWith('../共通/'))) reject(`${what}の表のパスが、スキルのフォルダにない: ${c.slice(0, 50)}`); return m[1]; };
  r.head(G_TITLE); r.head('## 目次'); const toc = []; while (/^- /.test(L[r.i] ?? '')) toc.push(L[r.i++].slice(2)); r.skipBlank();
  r.head('### 中間成果物');
  for (const c of r.table(G_ART)) model.artifacts.push({ name: c[0], place: tok(c[1]), made_in: tok(c[2]), removed_in: tok(c[3]) });
  r.tail('構成: 中間成果物', /^### 流れ$/, tok);
  r.head('### 流れ');
  const order = stepOrder(model); const want = flowRows(model.phases.map((ph) => ({ name: ph.name, n: order.filter((st) => st.phase === ph.key).length })));
  const got = r.table(G_FLOW); if (JSON.stringify(got) !== JSON.stringify(want)) reject(`流れの表が、phase と step から計算した表と違う(${(got.find((g, k) => JSON.stringify(g) !== JSON.stringify(want[k])) ?? ['行の数']).join(' | ').slice(0, 60)})`);
  r.tail('構成: 流れ', /^(### 確認の決め方|## 見本を作るコマンド|## 使用するスクリプト)$/, tok);
  if (L[r.i] === '### 確認の決め方') {
    r.head('### 確認の決め方');
    for (const c of r.table(G_DEC)) { if (!model.stepKeys.has(c[0])) reject(`確認の決め方の表の step が、ない step: ${c[0]}`); model.decisions.push({ step: model.stepKeys.get(c[0]), note: tok(c[1]) }); }
    r.tail('構成: 確認の決め方', /^(## 見本を作るコマンド|## 使用するスクリプト)$/, tok);
  }
  if (L[r.i] === '## 見本を作るコマンド') {
    r.head('## 見本を作るコマンド');
    // コマンドの行は、見本を作るスクリプトを持たないスキルにはない
    if ((L[r.i] ?? '').startsWith(SAMPLE_LABEL)) { model.sampleCommand = tok(L[r.i++].slice(SAMPLE_LABEL.length)); r.skipBlank(); }
    for (const c of r.table(G_SAMPLE)) model.samples.push({ sample: c[0], point: c[1], look: c[2], shown: c[3] });
    r.tail('構成: 見本を作るコマンド', /^## 使用するスクリプト$/, tok);
  }
  if (JSON.stringify(toc) !== JSON.stringify(tocOf({ dec: model.decisions.length > 0, sample: model.sampleCommand != null || model.samples.length > 0 }))) reject('目次が、章の並びと違う');
  r.head('## 使用するスクリプト');
  // 使う step の計算: SKILL.md と 流れ.md の step の文が、そのスクリプトの名前を書く step の並び
  const used = new Map(); for (const ref of model.refs) if (ref.owner && (ref.target === 'ファイル' || ref.target === 'ファイルの名前')) (used.get(ref.key) ?? used.set(ref.key, new Set()).get(ref.key)).add(ref.owner);
  const numOf = new Map([...model.stepKeys].map(([num, key]) => [key, num]));
  for (const c of r.table(G_SCRIPT, true)) {
    // 共通のファイルの行(パスが ../共通/ で始まる)は、共通のフォルダの中のパスで持つ。目的の文は、ここでは読めないので、役割の文をそのまま持つ
    const cell = pathCell(c[0], '使用するスクリプト'); const inCommon = cell.startsWith('../共通/'); const p = inCommon ? cell.slice('../共通/'.length) : cell; const purpose = inCommon ? null : scriptFacts(p, files.get(p)).purpose;
    const steps = order.filter((st) => used.get(p)?.has(st.key)).map((st) => numOf.get(st.key)).join('、');
    const short = c.length < G_SCRIPT.length ? 1 : 0;
    model.scriptNotes.push({ path: p, role: purpose != null && c[1] === purpose.replace(/。$/, '') ? null : tok(c[1]), steps: short || (steps !== '' && c[2] === steps) ? null : tok(c[2]), short });
  }
  r.tail('構成: 使用するスクリプト', /^## 使用するリファレンス$/, tok);
  r.head('## 使用するリファレンス');
  for (const c of r.table(G_REF)) {
    if (!['雛形', '判定の基準', '完成例', '対応表', '委任の指示文', '全スキル共通の決まり'].includes(c[2])) reject(`使用するリファレンスの章の種類が、決まった値でない: ${c[2]}`);
    if (!['全スキル共通の決まり', '委任の指示文', '読まない実行がある資料', '真似る完成例', '判断の基準と結果の形'].includes(c[3])) reject(`使用するリファレンスの外に出す理由が、決まった値でない: ${c[3]}`);
    const cell = pathCell(c[0], '使用するリファレンス'); model.references.push({ path: cell.startsWith('../共通/') ? cell.slice('../共通/'.length) : cell, chapter: c[1], chapter_kind: c[2], reason: c[3], content: tok(c[4]), steps: tok(c[5]) });
  }
  r.tail('構成: 使用するリファレンス', /^## /, tok);
  if (r.i < L.length) reject(`使用するリファレンスの章の後ろに、章がある: ${L[r.i].slice(0, 40)}`);
}

// ---- 「phase と step」の型の SKILL.md と 流れ.md を、表に入れる形に分ける ----
function parsePhaseStep(name, md, files) {
  const flowMd = files.get(FLOW_PATH)?.toString('utf8') ?? null;
  const model = newModel(name, PS, new Set(files.keys())); const r = reader(md, model); const L = r.L;
  r.frontMatter(name);
  // step の番号と名札の対応を、先に作る(文の中の番号を置き換えるため)
  for (const src of [md, flowMd ?? '']) for (const m of src.matchAll(/^### step (\d+-\d+) /gm)) {
    if (model.stepKeys.has(m[1])) reject(`step ${m[1]} が 2 つある`); model.stepKeys.set(m[1], `s${m[1]}`);
  }
  const tok = makeTokenizer(model);
  r.head(BASE[PS].H('全体像'));
  const p = L[r.i]?.match(/^- 目的: (.+)$/); if (!p) reject('全体像の 1 行目が「- 目的: 」でない'); r.i++;
  const pl = [p[1]]; while (/^  [^ -]/.test(L[r.i] ?? '')) pl.push(L[r.i++].slice(2));
  model.purpose = tok(pl.join('\n'));
  if (L[r.i] === '- 全体の決まり:') { r.i++; if (!r.bullets('全体の決まり', 1, tok)) reject('全体の決まりの行がない'); }
  r.tail('全体像', HRE(PS, '開始時の入力'), tok);
  r.head(BASE[PS].H('開始時の入力'));
  for (const c of r.table(BASE[PS].head('開始時の入力'))) {
    const [required, note] = withNote(c[2], ['必須', '任意'], `開始時の入力「${c[0]}」の必須か任意か`);
    if (!['ユーザーのチャット入力', '既存のファイル', 'コマンドの結果'].includes(c[1])) reject(`開始時の入力「${c[0]}」の入力の種類が、決まった値でない: ${c[1]}`);
    model.inputs.push({ name: c[0], kind: c[1], required: required === '必須' ? 1 : 0, required_note: tok(note), how: tok(c[3]), fallback: tok(c[4]) });
  }
  r.tail('開始時の入力', HRE(PS, '最終出力'), tok);
  r.head(BASE[PS].H('最終出力')); outputs(r, model, tok); r.tail('最終出力', HRE(PS, 'できないこと'), tok);
  r.head(BASE[PS].H('できないこと')); if (!r.bullets('できないこと', 0, tok)) reject('できないことの箇条書きがない'); r.tail('できないこと', HRE(PS, '使い方の例'), tok);
  r.head(BASE[PS].H('使い方の例')); r.tail('使い方の例', HRE(PS, '前提ツール'), tok);
  r.head(BASE[PS].H('前提ツール')); tools(r.table(BASE[PS].head('前提ツール')), model, tok); r.tail('前提ツール', /^## /, tok);
  const readSteps = (lines, place, phaseKeyOf) => {
    let cur = null; const flush = () => { if (cur) { cur.lines = parseBody(cur.body, cur.key, cur.kind, model, tok); delete cur.body; model.steps.push(cur); } };
    for (const l of lines) {
      const h = l.match(STEP_HEAD);
      if (h && !(cur && inFence(cur.body))) { flush(); cur = { key: `s${h[1]}-${h[2]}`, phase: phaseKeyOf(Number(h[1])), no: Number(h[2]), name: h[3], kind: h[4], place, body: [] }; continue; }
      if (/^#{1,3} /.test(l) && !(cur && inFence(cur.body))) reject(`step の見出しの形でない見出し: ${l.slice(0, 50)}`);
      if (cur) cur.body.push(l); else if (l !== '') reject(`step の外に文がある: ${l.slice(0, 50)}`);
    }
    flush();
  };
  if (!/^## phase 1 /.test(L[r.i] ?? '')) reject(`前提ツールの章の次が phase 1 でない: ${String(L[r.i]).slice(0, 50)}`);
  while (r.i < L.length) {
    const h = L[r.i].match(/^## phase (\d+) (.+)$/); if (!h) reject(`${r.i + 1} 行目が phase の見出しでない: ${L[r.i].slice(0, 50)}`);
    const no = Number(h[1]); if (no !== model.phases.length + 1) reject(`phase の番号が連番でない: ${no}`);
    model.phases.push({ key: `p${no}`, name: h[2] }); r.i++; r.skipBlank(); r.expect(phaseLine(no));
    const body = []; while (r.i < L.length && !(/^## /.test(L[r.i]) && !inFence(body))) body.push(L[r.i++]);
    readSteps(body, 'SKILL.md', () => `p${no}`);
  }
  if (flowMd != null) {
    const F = flowMd.split('\n'); const start = F.findIndex((l) => /^### step /.test(l)); if (start < 0) reject('流れ.md に step がない');
    readSteps(F.slice(start), '流れ.md', (pn) => { if (pn > model.phases.length) reject('流れ.md の step の phase がない'); return `p${pn}`; });
  }
  // 番号が、phase ごとに 1 からの連番かを確かめる(番号は DB に持たず、順から計算するため)
  const byPhase = Map.groupBy(model.steps, (s) => s.phase);
  for (const ph of model.phases) {
    const nos = (byPhase.get(ph.key) ?? []).map((s) => s.no).sort((a, b) => a - b);
    if (!nos.length) reject(`${ph.key} に step がない`);
    nos.forEach((n, idx) => { if (n !== idx + 1) reject(`${ph.key} の step の番号が連番でない`); });
  }
  return model;
}

// ---- 「チェックポイント」の型の SKILL.md を、表に入れる形に分ける ----
function parseCheckpoint(name, md, files) {
  const model = newModel(name, CP, new Set(files.keys())); const r = reader(md, model); const L = r.L;
  // 段の名前は、段を実行するスクリプト scripts/run.mjs の FLAGS の名前から取る(SKILL.md の文は、この名前だけを指せる)
  const run = files.get('scripts/run.mjs')?.toString('utf8'); const flags = run?.match(/^const FLAGS = \{(.+)\};$/m)?.[1];
  if (!flags) reject('scripts/run.mjs から、段の名前の一覧(FLAGS)を読めない');
  for (const m of flags.matchAll(/([^\s,:{'"]+): \[/g)) { model.stages.push({ key: m[1], name: m[1] }); model.stageKeys.set(m[1], m[1]); }
  const tok = makeTokenizer(model);
  r.frontMatter(name);
  r.head(BASE[CP].H('ゴール'));
  const p = L[r.i]?.match(/^- 目的: (.+)$/); if (!p) reject('ゴールの 1 行目が「- 目的: 」でない'); model.purpose = tok(p[1]); r.i++;
  r.expect(BASE[CP].txt('完了の行')); r.tail('ゴール', HRE(CP, '守ること'), tok);
  r.head(BASE[CP].H('守ること')); if (!r.bullets('守ること', 0, tok)) reject('守ることの箇条書きがない'); r.tail('守ること', HRE(CP, '開始時の入力'), tok);
  r.head(BASE[CP].H('開始時の入力'));
  for (const c of r.table(BASE[CP].head('開始時の入力'))) {
    const [required, note] = withNote(c[1], ['必須', '任意'], `開始時の入力「${c[0]}」の必須か任意か`);
    model.inputs.push({ name: c[0], kind: null, required: required === '必須' ? 1 : 0, required_note: tok(note), how: tok(c[2]), fallback: tok(c[3]) });
  }
  r.tail('開始時の入力', HRE(CP, '最終出力'), tok);
  r.head(BASE[CP].H('最終出力')); outputs(r, model, tok); r.tail('最終出力', HRE(CP, '必須のチェックポイント'), tok);
  r.head(BASE[CP].H('必須のチェックポイント'));
  r.table(BASE[CP].head('必須のチェックポイント')).forEach((c, k) => {
    const [checker, note] = withNote(c[2], ['スクリプト', 'AI'], `チェックポイント「${c[0].slice(0, 20)}」のだれが確かめるか`);
    if (checker === 'AI' && note == null) reject(`チェックポイント「${c[0].slice(0, 20)}」が、AI が確かめるものを書いていない`);
    const stages = c[1].split('、'); for (const s of stages) if (!model.stageKeys.has(s)) reject(`チェックポイントの確かめる段が、ない段の名前: ${s}`);
    model.checkpoints.push({ key: `c${k + 1}`, state: tok(c[0]), checker, checker_note: tok(note), stages: stages.map((s) => model.stageKeys.get(s)) });
  });
  r.tail('必須のチェックポイント', /^## (スクリプトの使い方|進め方)$/, tok);
  if (L[r.i] === BASE[CP].H('スクリプトの使い方')) {
    r.head(BASE[CP].H('スクリプトの使い方')); const start = r.i; while (r.i < L.length && L[r.i] !== BASE[CP].H('進め方')) r.i++;
    const lines = L.slice(start, r.i); if (lines.pop() !== '') reject('章「スクリプトの使い方」の終わりに空行がない');
    // 雛形と同じ文は持たない。違うときだけ、文のまま持つ
    if (lines.join('\n') !== BASE[CP].txt('章の既定の文')) for (const b of blocks(lines, '章「スクリプトの使い方」', tok)) model.texts.push({ section: 'スクリプトの使い方', ...b });
    else if (!files.has('scripts/run.mjs')) reject('章「スクリプトの使い方」があるのに、scripts/run.mjs がない');
  }
  r.head(BASE[CP].H('進め方')); model.phases.push({ key: 'p1', name: BASE[CP].by.get('進め方').heading });
  const body = []; while (r.i < L.length && !(L[r.i] === BASE[CP].H('できないこと') && !inFence(body))) body.push(L[r.i++]);
  if (body.pop() !== '') reject('章「進め方」の終わりに空行がない');
  let cur = null; const flush = () => { if (cur) { cur.lines = parseBody(cur.body, cur.key, cur.kind, model, tok); delete cur.body; model.steps.push(cur); } };
  for (const l of body) {
    const h = l.match(/^### (\d+) (.+?)(?: \[(AI|繰り返し|やり直し|ユーザー確認|委任)\])?$/);
    if (h && !(cur && inFence(cur.body))) {
      flush(); if (Number(h[1]) !== model.steps.length + 1) reject(`進め方の見出しの番号が連番でない: ${h[1]}`);
      if (/\[固定\]$/.test(h[2])) reject('この型は、[固定] を見出しに書かない');
      cur = { key: `s${h[1]}`, phase: 'p1', no: Number(h[1]), name: h[2], kind: h[3] ?? '固定', place: 'SKILL.md', body: [] }; continue;
    }
    if (/^#{1,3} /.test(l) && !(cur && inFence(cur.body))) reject(`進め方の見出しの形でない見出し: ${l.slice(0, 50)}`);
    if (cur) cur.body.push(l); else if (l !== '') reject(`進め方の見出しの外に文がある: ${l.slice(0, 50)}`);
  }
  flush(); if (!model.steps.length) reject('進め方に見出しがない');
  r.head(BASE[CP].H('できないこと')); if (!r.bullets('できないこと', 0, tok)) reject('できないことの箇条書きがない'); r.tail('できないこと', HRE(CP, '使い方の例'), tok);
  r.head(BASE[CP].H('使い方の例')); r.tail('使い方の例', HRE(CP, '前提ツール'), tok);
  r.head(BASE[CP].H('前提ツール')); tools(r.table(BASE[CP].head('前提ツール')), model, tok); r.tail('前提ツール', /^## /, tok);
  if (r.i < L.length) reject(`前提ツールの章の後ろに、章がある: ${L[r.i].slice(0, 40)}`);
  return model;
}

// ---- 表に入れる ----
// 1 行を入れる。文の準備(prepare)は、接続と文ごとに 1 回だけ行い、使い回す(表によっては、トリガーが多く、準備に時間がかかる。行ごとに準備すると、行の数だけ、その時間がかかる)
const INSERT_STMT = new WeakMap();
export const insert = (db, table, obj) => { const keys = Object.keys(obj); const sql = `INSERT INTO ${table}(${keys.join(',')}) VALUES(${keys.map(() => '?').join(',')})`;
  let m = INSERT_STMT.get(db); if (!m) INSERT_STMT.set(db, m = new Map()); let st = m.get(sql); if (!st) m.set(sql, st = db.prepare(sql)); st.run(...keys.map((k) => obj[k] ?? null)); };
// 文の中の ⟦番号⟧ を、名札で書いた ⟦step:名札⟧ ⟦file:パス⟧ ⟦stage:名札⟧ に戻す
export function symbolizer(db, skill) {
  const refs = new Map(q(db, 'SELECT * FROM ref WHERE skill = ?', skill).map((r) => [r.ref_no, r]));
  return (text) => (typeof text === 'string' ? text.replace(/⟦(\d+)⟧/g, (m, n) => {
    const r = refs.get(Number(n)); if (!r) throw new Error(`${skill}: 文の中の ⟦${n}⟧ が指す ref の行がない`);
    return r.target === 'step' ? `⟦step:${r.target_step_key}⟧` : r.target === 'ファイル' ? `⟦file:${r.target_path}⟧` : r.target === 'ファイルの名前' ? `⟦name:${r.target_path}⟧` : r.target === '共通のファイル' ? `⟦common:${r.target_common_path}⟧` : r.target === '段' ? `⟦stage:${r.target_stage_key}⟧` : `⟦step:${r.other_skill}/${r.other_step_key}⟧`;
  }) : text);
}
export const refRow = (skill, no, r) => ({ skill, ref_no: no, owner_step_key: r.owner ?? null, target: r.target,
  target_step_key: r.target === 'step' ? r.key : null, target_path: r.target === 'ファイル' || r.target === 'ファイルの名前' ? r.key : null, target_common_path: r.target === '共通のファイル' ? r.key : null, target_stage_key: r.target === '段' ? r.key : null,
  other_skill: r.target === 'ほかのスキルの step' ? r.otherSkill : null, other_step_key: r.target === 'ほかのスキルの step' ? r.key : null });
export function loadSkill(db, model, fileRows) {
  const ins = (t, o) => insert(db, t, o); const s = model.name; const form = model.form;
  ins('skill', { name: s, form, title: model.title, description: model.description, purpose: model.purpose });
  // 特定のファイルの中身だけの値は、表 skill でなく、そのファイルの側の表に入れる
  if (model.sampleCommand != null) ins('skill_guide', { skill: s, sample_command: model.sampleCommand });
  if (model.conditionToc) ins('condition_toc', { skill: s });
  model.meta.forEach((m, k) => ins('skill_meta', { skill: s, key: m.key, seq: k + 1, value: m.value }));
  const seq = {}; const next = (k) => (seq[k] = (seq[k] ?? 0) + 1);
  for (const r of model.bullets) ins('skill_bullet', { skill: s, form, section: r.section, seq: next('b' + r.section), depth: r.depth, text: r.text });
  for (const r of model.texts) ins('skill_text', { skill: s, form, section: r.section, seq: next('t' + r.section), kind: r.kind, lang: r.lang ?? null, text: r.text ?? null });
  model.inputs.forEach((r, k) => ins('skill_input', { skill: s, form, seq: k + 1, ...r }));
  model.outputs.forEach((r, k) => ins('skill_output', { skill: s, form, seq: k + 1, ...r }));
  model.phases.forEach((p, k) => ins('phase', { skill: s, form, phase_key: p.key, seq: k + 1, name: p.name }));
  for (const st of model.steps) ins('step', { skill: s, step_key: st.key, phase_key: st.phase, seq: st.no, name: st.name, kind: st.kind, place: st.place });
  model.stages.forEach((g, k) => ins('stage', { skill: s, stage_key: g.key, seq: k + 1, name: g.name }));
  model.checkpoints.forEach((c, k) => {
    ins('checkpoint', { skill: s, checkpoint_key: c.key, seq: k + 1, state: c.state, checker: c.checker, checker_note: c.checker_note });
    c.stages.forEach((g, n) => ins('checkpoint_stage', { skill: s, checkpoint_key: c.key, stage_key: g, seq: n + 1 }));
  });
  model.tools.forEach((t, k) => {
    // 区分と版は、表 tool の 1 か所に持つ。ほかのスキルが登録した値と違うときは、取り込まない
    const fresh = !db.prepare('SELECT 1 FROM tool WHERE name = ?').get(t.tool);
    db.prepare('INSERT INTO tool(name, class, version, min_version, check_command) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING').run(t.tool, t.class, t.version ?? null, t.min_version ?? null, t.class === '前提' ? `${t.tool} --version` : null);
    if (fresh) for (const x of t.series ?? []) db.prepare('INSERT INTO sf_tool_min_series(tool, major, min_version) VALUES(?,?,?)').run(t.tool, x.major, x.min_version);
    // 前提のツールの下限の版も、表 tool の 1 か所に持つ。ほかのスキルが登録した値と違うときは、取り込まない
    { const want = t.min_version ? `${t.min_version} 以上${t.series.length ? `(${t.series.map((x) => `${x.major} 系は ${x.min_version} 以上`).join('、')})` : ''}` : null; const got = db.prepare('SELECT text FROM sf_tool_version_text WHERE tool = ?').get(t.tool)?.text ?? null; if (t.class === '前提' && want !== got) reject(`前提ツール ${t.tool} の下限の版(${want ?? 'なし'})が、ほかのスキルの登録(${got ?? 'なし'})と違う`); }
    const have = db.prepare('SELECT class, version FROM tool WHERE name = ?').get(t.tool); if (have.class !== t.class || (have.version ?? null) !== (t.version ?? null)) reject(`ツール ${t.tool} の区分か版(${t.class}、${t.version ?? 'なし'})が、ほかのスキルの登録(${have.class}、${have.version ?? 'なし'})と違う`);
    if (t.probe_file != null) db.prepare('INSERT INTO tool_probe(tool, probe) VALUES(?,?) ON CONFLICT DO NOTHING').run(t.tool, t.probe_file.replace(/`/g, ''));
    ins('skill_tool', { skill: s, form, tool: t.tool, seq: k + 1, class: t.class, probe_file: t.probe_file, steps_text: t.steps_text });
    for (const key of t.steps) ins('skill_tool_step', { skill: s, tool: t.tool, step_key: key });
  });
  for (const st of model.steps) st.lines.forEach((l, k) => {
    const base = { skill: s, step_key: st.key };
    ins('step_line', { ...base, seq: k + 1, kind: l.kind, lang: l.lang ?? null, text: ['文', 'コード'].includes(l.kind) ? l.text : null });
    if (l.kind === '行き先') l.items.forEach((it, n) => ins('step_route', { ...base, line_seq: k + 1, item_seq: n + 1, cond: it.cond, exit_code: it.exit_code,
      cond_note: it.cond_note, target: it.target, target_step_key: it.target_step_key, target_note: it.target_note }));
    if (l.kind === '質問') ins('step_question', { ...base, line_seq: k + 1, text: l.text, select_mode: l.select_mode, other_answer: l.other_answer });
    if (l.kind === '選択肢') ins('step_choice', { ...base, line_seq: k + 1, name: l.name, recommended: l.recommended, target: l.target, back_text: l.back_text,
      target_step_key: l.target_step_key, action_note: l.action_note, reason: l.reason, next_action: l.next_action });
  });
  for (const f of fileRows) ins('skill_file', { skill: s, path: f.path, source: f.source, component: f.component ?? null });
  for (const r of model.conditions) ins('phase_condition', { skill: s, phase_key: r.phase, seq: next('c' + r.phase), text: r.text });
  model.artifacts.forEach((r, k) => ins('skill_artifact', { skill: s, seq: k + 1, ...r }));
  for (const r of model.decisions) ins('step_decision', { skill: s, step_key: r.step, note: r.note });
  model.samples.forEach((r, k) => ins('skill_sample', { skill: s, seq: k + 1, path: SAMPLE_DIR + r.sample, point: r.point, look: r.look, shown: r.shown }));
  model.scriptNotes.forEach((r, k) => ins('skill_script_note', { skill: s, seq: k + 1, ...r }));
  model.references.forEach((r, k) => ins('skill_reference', { skill: s, seq: k + 1, ...r }));
  model.refs.forEach((r, k) => ins('ref', refRow(s, k + 1, r)));
}

// ---- 文の中の ⟦番号⟧ を、指す先の今の値(step の番号、パス、段の名前)にする ----
export function resolver(db, name, mapPath = (p) => p) {
  const form = db.prepare('SELECT form FROM skill WHERE name = ?').get(name).form; const col = form === CP ? 'step_no' : 'number';
  const num = new Map(q(db, `SELECT step_key, ${col} AS n FROM step_number WHERE skill = ?`, name).map((r) => [r.step_key, String(r.n)]));
  const refs = new Map(q(db, 'SELECT * FROM ref WHERE skill = ?', name).map((r) => [r.ref_no, r]));
  const stages = new Map(q(db, 'SELECT stage_key, name FROM stage WHERE skill = ?', name).map((r) => [r.stage_key, r.name]));
  const un = (text) => (text == null ? text : text.replace(/⟦(\d+)⟧/g, (m, n) => {
    const r = refs.get(Number(n)); if (!r) throw new Error(`${name}: 文の中の ⟦${n}⟧ が指す ref の行がない`);
    if (r.target === 'step') return num.get(r.target_step_key);
    if (r.target === 'ファイル') return mapPath(r.target_path);
    if (r.target === 'ファイルの名前') return nameOf(r.target_path);
    if (r.target === '共通のファイル') return `共通/${r.target_common_path}`; // 文は、参照記号の前に「../」などの、共通のフォルダまでの道を書く
    if (r.target === '段') return stages.get(r.target_stage_key);
    return db.prepare('SELECT number FROM step_number WHERE skill = ? AND step_key = ?').get(r.other_skill, r.other_step_key).number;
  }));
  return { un, num, form };
}

// ---- 表から SKILL.md と 流れ.md を組み立てる ----
// opt.short が真のときは、SKILL.md に phase と step の章、前提ツールの表、opt.skip の章を出さず、opt.start の行(始め方)を最後に出す。opt.mapPath は、文の中のファイルのパスの出し方
export function renderSkill(db, name, opt = {}) {
  const all = (sql, ...a) => q(db, sql, ...a);
  const sk = db.prepare('SELECT * FROM skill WHERE name = ?').get(name); const { un, num, form } = resolver(db, name, opt.mapPath);
  sk.sample_command = db.prepare('SELECT sample_command c FROM skill_guide WHERE skill = ?').get(name)?.c ?? null; sk.condition_toc = db.prepare('SELECT 1 x FROM condition_toc WHERE skill = ?').get(name) ? 1 : 0;
  const o = ['---', `name: ${skillPlace(db, name).name}`, sk.description.includes('\n') ? `description: |\n${sk.description.split('\n').map((l) => `  ${l}`).join('\n')}` : `description: ${sk.description}`];
  for (const m of all('SELECT key, value FROM skill_meta WHERE skill = ? ORDER BY seq', name)) o.push(`${m.key}: ${m.value}`);
  const text = (section) => renderBlocks(all('SELECT kind, lang, text FROM skill_text_v WHERE skill = ? AND section = ? ORDER BY seq', name, section).map((l) => ({ ...l, text: l.kind === '文' ? un(l.text) : l.text })));
  const bullet = (section, shift) => all('SELECT depth, text FROM skill_bullet_v WHERE skill = ? AND section = ? ORDER BY seq', name, section).map((r) => `${'  '.repeat(r.depth + shift)}- ${un(r.text)}`);
  const tbl = (head, rows) => (rows.length ? [row(head), sep(head.length), ...rows.map(row)] : ['なし']);
  const paren = (v, note) => v + (note != null ? `(${un(note)})` : '');
  const toolRows = () => all('SELECT t.*, coalesce(x.version, (SELECT v.text FROM sf_tool_version_text v WHERE v.tool = x.name)) AS version FROM skill_tool t JOIN tool x ON x.name = t.tool WHERE t.skill = ? ORDER BY t.seq', name);
  const steps = all('SELECT s.*, n.number, n.phase_no, n.step_no FROM step s JOIN step_number n ON n.skill = s.skill AND n.step_key = s.step_key WHERE s.skill = ? ORDER BY n.phase_no, n.step_no', name);
  const lines = Map.groupBy(all('SELECT * FROM step_line_all WHERE skill = ? ORDER BY step_key, seq', name), (l) => l.step_key);
  const routes = Map.groupBy(all('SELECT * FROM step_route_all WHERE skill = ? ORDER BY step_key, line_seq, item_seq', name), (r) => `${r.step_key}/${r.line_seq}`);
  const qs = new Map(all('SELECT * FROM step_question_all WHERE skill = ?', name).map((x) => [`${x.step_key}/${x.line_seq}`, x]));
  const cs = new Map(all('SELECT * FROM step_choice_all WHERE skill = ?', name).map((c) => [`${c.step_key}/${c.line_seq}`, c]));
  const stepBody = (st) => (lines.get(st.step_key) ?? []).flatMap((l) => {
    const k = `${st.step_key}/${l.seq}`;
    if (l.kind === '行き先') return [renderRouteRaw(routes.get(k).map((r) => ({ ...r, num: num.get(r.target_step_key), cond_note: un(r.cond_note), target_note: un(r.target_note) })))];
    if (l.kind === '質問') { const x = qs.get(k); return [renderQuestionRaw({ text: un(x.text), select_mode: x.select_mode, other_answer: un(x.other_answer) })]; }
    if (l.kind === '選択肢') { const c = cs.get(k); return [renderChoiceRaw({ ...c, num: num.get(c.target_step_key), action_note: un(c.action_note), reason: un(c.reason), next_action: un(c.next_action) })]; }
    return renderBlocks([{ ...l, text: l.kind === '文' ? un(l.text) : l.text }]);
  });
  // 合格の条件.md と 構成.md(表を持つスキルだけ)
  const docs = { condMd: null, guideMd: null };
  const conds = Map.groupBy(all('SELECT phase_key, text FROM phase_condition WHERE skill = ? ORDER BY phase_key, seq', name), (c) => c.phase_key);
  const phases = all('SELECT phase_key, name, row_number() OVER (ORDER BY seq) AS no FROM phase WHERE skill = ? ORDER BY seq', name);
  if (conds.size) {
    const body = phases.flatMap((ph) => [`## phase ${ph.no}`, '', ...(conds.get(ph.phase_key) ?? []).map((c) => `- ${un(c.text)}`), '']);
    const toc = sk.condition_toc ? ['## 目次', '', ...phases.map((ph) => `- phase ${ph.no}`), ''] : [];
    docs.condMd = ['# 合格の条件', '', ...toc, ...body].join('\n');
  }
  // スクリプトの行は、スキルの中のファイルか、共通のファイル(スキルの中に同じパスがないときは、共通のフォルダのファイル。パスは ../共通/<パス> と書く)
  const notes = all('SELECT n.*, p.purpose, (f.path IS NULL) AS common FROM skill_script_note n LEFT JOIN skill_file f ON f.skill = n.skill AND f.path = n.path LEFT JOIN component p ON p.name = coalesce(f.component, (SELECT c.component FROM sf_common_file c WHERE c.path = n.path)) WHERE n.skill = ? ORDER BY n.seq', name);
  // 構成.md は、スクリプトの行がなくても、組み立てるファイルとして登録してあれば作る(スクリプトを 1 本も持たないスキル)
  if (notes.length || db.prepare("SELECT 1 FROM skill_file WHERE skill = ? AND path = ? AND source = '組み立て'").get(name, GUIDE_PATH)) {
    const g = [G_TITLE, '', '## 目次', '']; const decs = all('SELECT d.note, n.number FROM step_decision d JOIN step_number n ON n.skill = d.skill AND n.step_key = d.step_key WHERE d.skill = ? ORDER BY n.phase_no, n.step_no', name);
    const samples = all('SELECT * FROM skill_sample WHERE skill = ? ORDER BY seq', name).map((x) => [x.path.slice(SAMPLE_DIR.length), x.point, x.look, x.shown]);
    g.push(...tocOf({ dec: decs.length > 0, sample: sk.sample_command != null || samples.length > 0 }).map((x) => `- ${x}`), '', '### 中間成果物', '');
    g.push(...tbl(G_ART, all('SELECT * FROM skill_artifact WHERE skill = ? ORDER BY seq', name).map((a) => [a.name, un(a.place), un(a.made_in), un(a.removed_in)])), ...text('構成: 中間成果物'));
    g.push('', '### 流れ', '', ...tbl(G_FLOW, flowRows(phases.map((ph) => ({ name: ph.name, n: steps.filter((st) => st.phase_key === ph.phase_key).length })))), ...text('構成: 流れ'));
    if (decs.length) g.push('', '### 確認の決め方', '', ...tbl(G_DEC, decs.map((d) => [d.number, un(d.note)])), ...text('構成: 確認の決め方'));
    if (sk.sample_command != null || samples.length) g.push('', '## 見本を作るコマンド', '', ...(sk.sample_command != null ? [SAMPLE_LABEL + un(sk.sample_command), ''] : []), ...tbl(G_SAMPLE, samples), ...text('構成: 見本を作るコマンド'));
    const use = Map.groupBy(all('SELECT u.path, n.number FROM step_file_use u JOIN step_number n ON n.skill = u.skill AND n.step_key = u.step_key WHERE u.skill = ? ORDER BY n.phase_no, n.step_no', name), (u) => u.path);
    g.push('', '## 使用するスクリプト', '', ...tbl(G_SCRIPT, notes.map((x) => [`\`${x.common ? `../${COMMON_DIR}/` : ''}${x.path}\``, x.role != null ? un(x.role) : (x.purpose ?? '').replace(/。$/, ''), x.steps != null ? un(x.steps) : (use.get(x.path) ?? []).map((u) => u.number).join('、')].slice(0, x.short ? 2 : 3))), ...text('構成: 使用するスクリプト'));
    g.push('', '## 使用するリファレンス', '', ...tbl(G_REF, all('SELECT r.*, (f.path IS NULL) AS common FROM skill_reference r LEFT JOIN skill_file f ON f.skill = r.skill AND f.path = r.path WHERE r.skill = ? ORDER BY r.seq', name).map((x) => [`\`${x.common ? `../${COMMON_DIR}/` : ''}${x.path}\``, x.chapter, x.chapter_kind, x.reason, un(x.content), un(x.steps)])), ...text('構成: 使用するリファレンス'));
    docs.guideMd = g.join('\n') + '\n';
  }
  // SKILL.md。章の見出し、並び順、表の見出し、決まった文は、雛形の表(template_section、template_column、template_text)から読む。
  // このスクリプトが持つのは、中身の種類(content)ごとの作り方と、表の列に出す値の名前(source)だけである
  const T = loadTemplate(db, form); const none = T.txt('表の行がないとき'); const nil = T.txt('値がないとき');
  const table = (key, rows) => { const c = T.cols.get(key) ?? []; return rows.length ? [row(c.map((x) => x.heading)), sep(c.length), ...rows.map((r) => row(c.map((x) => { if (x.source === '空') return ''; if (!(x.source in r)) throw new Error(`雛形の列「${x.heading}」に出す値 ${x.source} を、章「${key}」の表は持たない`); return r[x.source]; })))] : [none]; };
  const toolSteps = Map.groupBy(all(`SELECT t.tool, n.number FROM skill_tool_step t JOIN step_number n ON n.skill = t.skill AND n.step_key = t.step_key
    WHERE t.skill = ? ORDER BY n.phase_no, n.step_no`, name), (r) => r.tool);
  const rowsOf = {
    入力の表: () => all('SELECT * FROM skill_input WHERE skill = ? ORDER BY seq', name).map((r) => ({ name: r.name, kind: r.kind, required: paren(r.required ? '必須' : '任意', r.required_note), how: un(r.how), fallback: un(r.fallback) })),
    出力の表: () => all('SELECT * FROM skill_output WHERE skill = ? ORDER BY seq', name).map((r) => ({ name: r.name, kind: paren(r.kind, r.kind_detail), how: un(r.how), zero_ok: paren(r.zero_ok ? 'はい' : 'いいえ', r.zero_ok_note) })),
    ツールの表: () => toolRows().map((t) => ({ tool: t.tool, class: t.class, version: t.version ?? nil, probe_file: t.probe_file ?? nil, steps: t.steps_text != null ? un(t.steps_text) : (toolSteps.get(t.tool) ?? []).map((r) => r.number).join('、') })),
    チェックポイントの表: () => { const st = Map.groupBy(all('SELECT x.checkpoint_key, g.name FROM checkpoint_stage x JOIN stage g ON g.skill = x.skill AND g.stage_key = x.stage_key WHERE x.skill = ? ORDER BY x.seq', name), (r) => r.checkpoint_key);
      return all('SELECT * FROM checkpoint WHERE skill = ? ORDER BY seq', name).map((c) => ({ state: un(c.state), stages: (st.get(c.checkpoint_key) ?? []).map((r) => r.name).join('、'), checker: paren(c.checker, c.checker_note) })); },
  };
  const stepWord = form === PS ? T.txt('step の語') : null;
  const head = (st, level = 3) => [`${'#'.repeat(level)} ${stepWord} ${st.number} ${st.name} [${st.kind}]`, ''];
  // 本文のない step は、見出しだけを出す(見出しの下の空行を、2 つにしない)
  const whole = (st, level = 3) => { const b = stepBody(st); return b.length ? [...head(st, level), ...b] : [head(st, level)[0]]; };
  const body = (lines, s) => (lines.length ? ['', ...lines] : s.required ? [] : null); // 中身のない章は、必須なら見出しだけを出し、省ける章なら出さない
  const make = {
    目的と決まり: (s) => { const slot = T.sec.find((x) => x.content === '章の中の箇条書き'); const rules = slot ? bullet(slot.section_key, 1) : [];
      return ['', `- ${T.txt('目的の見出し')}: ${un(sk.purpose).split('\n').join('\n  ')}`, ...(rules.length ? [`- ${slot.heading}:`, ...rules] : []), ...text(s.section_key)]; },
    目的と完了: (s) => ['', `- ${T.txt('目的の見出し')}: ${un(sk.purpose)}`, T.txt('完了の行'), ...text(s.section_key)],
    箇条書き: (s) => body([...bullet(s.section_key, 0), ...text(s.section_key)], s),
    文: (s) => body(text(s.section_key), s),
    入力の表: (s) => ['', ...table(s.section_key, rowsOf[s.content]()), ...text(s.section_key)],
    既定の文を持つ文: (s) => { const usage = text(s.section_key); const hasRun = all("SELECT 1 FROM skill_file WHERE skill = ? AND kind = '段を実行するスクリプト'", name).length > 0; return usage.length || hasRun ? ['', ...(usage.length ? usage : T.txt('章の既定の文').split('\n'))] : null; },
    '番号だけの step の並び': (s) => steps.flatMap((st) => ['', `${'#'.repeat(s.level + 1)} ${st.step_no} ${st.name}${st.kind === '固定' ? '' : ` [${st.kind}]`}`, '', ...stepBody(st)]),
    'phase の並び': (s) => ({ raw: phases.flatMap((ph) => ['', `${'#'.repeat(s.level)} ${s.heading} ${ph.no} ${ph.name}`, '', T.txt('phase の合格の条件').replace('{no}', ph.no),
      ...steps.filter((st) => st.phase_key === ph.phase_key && st.place === 'SKILL.md').flatMap((st) => ['', ...whole(st, s.level + 1)])]) }),
  };
  make.出力の表 = make.入力の表; make.ツールの表 = make.入力の表; make.チェックポイントの表 = make.入力の表;
  o.push('---', '', `# ${sk.title}`);
  for (const sec of T.sec.filter((x) => x.doc === 'SKILL.md' && x.level > 0)) {
    if (opt.short && ['phase の並び', '番号だけの step の並び', 'ツールの表'].includes(sec.content)) continue; if (opt.short && (opt.skip ?? []).includes(sec.section_key)) continue;
    const out = make[sec.content](sec); if (out === null) continue;
    if (out.raw) o.push(...out.raw); else o.push('', T.H(sec.section_key), ...out);
  }
  if (opt.short) o.push('', ...opt.start);
  // 組み立てた部分。step ごとの手順の行と、phase ごとの合格の条件を、データファイルを作る側が使う
  const parts = { steps: steps.map((st) => ({ key: st.step_key, number: String(form === CP ? st.step_no : st.number), phase_key: st.phase_key, name: st.name, kind: st.kind, place: st.place, body: stepBody(st) })), phases: phases.map((ph) => ({ key: ph.phase_key, no: ph.no, name: ph.name, conds: (conds.get(ph.phase_key) ?? []).map((c) => un(c.text)) })), text, tools: form === CP ? [] : rowsOf.ツールの表(), un };
  if (form === CP) return { skillMd: o.join('\n') + '\n', flowMd: null, ...docs, parts };
  const flowSteps = steps.filter((s) => s.place === '流れ.md'); let flowMd = null;
  if (flowSteps.length) {
    // 見出しのスクリプトの名前: スキルの中に scripts/next.mjs があるスキルは「next.mjs」。ないスキル(共有の 順に動かす.mjs を使うスキル)は「順に動かす.mjs next」
    const flowBy = db.prepare("SELECT 1 FROM skill_file WHERE skill = ? AND path = 'scripts/next.mjs'").get(name) ? 'next.mjs' : '順に動かす.mjs next';
    const f = [`# 手順の進め方のスクリプト ${flowBy} が行う step`, '', '## 目次', '', ...flowSteps.map((s) => `- step ${s.number} ${s.name} [${s.kind}]`)];
    for (const st of flowSteps) f.push('', ...whole(st));
    flowMd = f.join('\n') + '\n';
  }
  return { skillMd: o.join('\n') + '\n', flowMd, ...docs, parts };
}

// ---- スクリプトの頭と import を読む ----
// スクリプトが読み込む先の字を、TypeScript の構文の木で集める: import の文、export … from、import('…')、require('…')。文字列とコメントの中の字は、import でないので数えない
// TypeScript は、スキルの検査のプログラム(環境変数 SKILL_DATA_CHECK_TOOLS)の物を使う。要るのは、まだ読んでいない中身のスクリプトがあるときだけ(取り込みと、スクリプトを入れるか直す作業)。
// 読んだ結果は、中身の値を鍵にして、表 script_read に覚える。中身の変わらないスクリプトは、表の行を使うので、文を直す、確かめる、作り直す作業は、TypeScript なしで動く
// ないときは、「import がない」と読み違えないように、足りないツールの名前と、入れてよいかを 1 回だけ聞く質問を出して止める(終了コード 3)。質問と選択肢の文は、全部の前提ツールに同じ文を使うので、止まる形.sql の表 need_ask_text の決まった文から作る(規約集 skill-db の規則3-1)
// ツールの版は、材料の skill-tools-package.json と同じ。ここにないツールは、版を付けずに入れる
const TOOL_VERSION = { ajv: '8.20.0', 'ajv-formats': '3.0.1', 'ajv-keywords': '5.1.0', kuromojin: '3.0.1', typescript: '5.9.3' };
const fillAsk = (text, value) => text.replace(/<(入れるツール|入れるコマンド|入る先のフォルダ)>/g, (m, k) => value[k]).replace(/<Windows の winget[^>]*>/, '');
export function askTool(tools) {
  const given = process.env.SKILL_DATA_CHECK_TOOLS; const dir = given ?? path.join(os.homedir(), 'skill-tools'); const names = tools.join('、');
  const value = { 入れるツール: names, 入れるコマンド: `npm install --prefix "${dir}" --save-exact ${tools.map((t) => (TOOL_VERSION[t] ? `${t}@${TOOL_VERSION[t]}` : t)).join(' ')}`, 入る先のフォルダ: path.join(dir, 'node_modules') };
  const line = (head) => { const m = new RegExp(`^  \\('(${head}(?:[^']|'')*)', '`, 'm').exec(SCHEMA); if (!m) throw new Error(`聞いて入れる文がない: ${head}`); return fillAsk(m[1].replaceAll("''", "'"), value); };
  return [line('質問: '), line('- インストールする').replace('→ 3。', '→ 上のコマンドを AI が実行し、そのまま続ける。').replace('このスキルの続きの step の実行に', 'この作業の続きに'), line('- やめる').replace(/ユーザーが次にすること: .*$/, 'DB も書き出しも、直す前のまま。'),
    `インストールしたあとは、止まったコマンドを、同じ引数で${given ? '' : `、環境変数 SKILL_DATA_CHECK_TOOLS="${dir}" を付けて`}動かして続ける。`].join('\n');
}
export class MissingTool extends Error { constructor(tool) { const tools = [tool].flat(); super(`足りないツール: ${tools.join('、')}\n${askTool(tools)}`); this.tool = tools[0]; this.tools = tools; } }
let TS = null; const seenScripts = new Map(); const freshReads = new Map(); const readKey = (rel, text) => sha(Buffer.from(`${path.extname(rel)}\n${text}`));
// 名前を渡したツールのうち、ない物の全部を、1 回の質問にまとめて出して止まる
export const needTools = (tools) => { const req = createRequire(path.join(process.env.SKILL_DATA_CHECK_TOOLS ?? '/run/current-system/sw/share/skill-tools', 'package.json')); const none = tools.filter((t) => { try { req.resolve(t); return false; } catch { return true; } }); if (none.length) throw new MissingTool(none); };
export const loadTypeScript = () => { if (TS) return TS; const base = process.env.SKILL_DATA_CHECK_TOOLS ?? '/run/current-system/sw/share/skill-tools'; try { TS = createRequire(path.join(base, 'package.json'))('typescript'); } catch { throw new MissingTool('typescript'); } return TS; };
// 表 script_read の行を、このコマンドの控えに読む
export function takeScriptReads(rows) { for (const r of rows) seenScripts.set(r.hash, { specs: JSON.parse(r.specs), strings: JSON.parse(r.strings) }); }
// このコマンドで新しく読んだ結果を、表 script_read に書く
export function keepScriptReads(db) { const st = db.prepare('INSERT INTO script_read(hash, specs, strings) SELECT ?1, ?2, ?3 WHERE NOT EXISTS (SELECT 1 FROM script_read WHERE hash = ?1)'); for (const [k, r] of freshReads) st.run(k, JSON.stringify(r.specs), JSON.stringify(r.strings)); }
function readScript(rel, text) {
  const key = readKey(rel, text); if (seenScripts.has(key)) return seenScripts.get(key);
  const ts = loadTypeScript(); const file = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS); const specs = new Set(); const strings = new Set(); const add = (n) => { if (n && ts.isStringLiteralLike(n)) specs.add(n.text); };
  const visit = (n) => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) add(n.moduleSpecifier); else if (ts.isCallExpression(n) && (n.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(n.expression) && n.expression.text === 'require'))) add(n.arguments[0]);
    if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n)) strings.add(n.text); ts.forEachChild(n, visit); };
  visit(file); const r = { specs: [...specs], strings: [...strings] }; seenScripts.set(key, r); freshReads.set(key, r); return r;
}
export const importSpecs = (rel, text) => readScript(rel, text).specs;
// スクリプトの中の文字列の全部(コメントは入らない)。ほかのファイルを名指す字を探すのに使う
export const scriptStrings = (rel, text) => readScript(rel, text).strings;
// スクリプトの頭の行「// 目的: 」だけを読む(スクリプトを解析しないので、速い)
export const scriptPurpose = (rel, text) => (/^scripts\/.*\.(mjs|cjs|js)$/.test(rel) ? text.split('\n').slice(0, 12).map((l) => l.match(/^\/\/ 目的: (.+)$/)).find(Boolean)?.[1].trim() || null : null);
export function scriptFacts(rel, body) {
  if (!/^scripts\/.*\.(mjs|cjs|js)$/.test(rel)) return { purpose: null, codes: [], imports: [], specs: [] };
  const text = body.toString('utf8'); const head = text.split('\n').slice(0, 12); const purpose = scriptPurpose(rel, text);
  const codeLine = head.map((l) => l.match(/^\/\/ 終了コード: (.+)$/)).find(Boolean)?.[1] ?? '';
  const codes = [...new Set([...codeLine.matchAll(/(?<![\d.])(\d{1,3})(?= は| か|、\d| で|\(|:)/g)].map((m) => Number(m[1])).filter((n) => n < 256))];
  const specs = importSpecs(rel, text).filter((s) => /^\.{1,2}\//.test(s));
  const imports = specs.map((spec) => path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec)));
  return { purpose, codes, imports, specs };
}

// ---- 全スキルのファイルを、中身と部品の表に入れる。同じ中身は 1 件にする ----
// 部品のファイルの中身の、step の番号、ファイルのパス、ファイルの名前を ⟦番号⟧ に置き換える。置き換える所がなければ null
// ctx は、その部品を割り当てたすべてのスキルに共通の、step の番号と名札の対応と、パスの集まり
export function tokenizeFile(text, rel, ctx) {
  if (!/\.(md|json|mjs|js|cjs|txt|sql|html)$/.test(rel) || rel.startsWith('samples/') || text.includes('\0') || /[⟦⟧]/.test(text)) return null;
  // SQL と HTML は、step の番号だけを参照記号に置き換える。中のパスは、字のまま持ち、ファイルの名前を変える直しが、字を置き換える(試し/置き場.mjs の renamePath)
  const fake = { paths: /\.(sql|html)$/.test(rel) ? new Set() : ctx.paths, stepKeys: ctx.stepKeys, form: PS, stageKeys: new Map(), refs: [], findings: [], missed: [] };
  const out = makeTokenizer(fake, { aggressive: /\.(md|txt)$/.test(rel), quiet: true })(text);
  // 部品の中身は、番号でなく、指す先そのもの(⟦step:名札⟧、⟦file:パス⟧、⟦name:パス⟧)で持つ。同じ中身の部品を 1 件にまとめられる
  return fake.refs.length ? { text: out.replace(/⟦(\d+)⟧/g, (m, n) => fileToken(fake.refs[Number(n) - 1])), refs: fake.refs } : null;
}
export const FILE_TOKEN = /⟦(step|file|name):([^⟧]+)⟧/g;
const TOKEN_KIND = { step: 'step', ファイル: 'file', ファイルの名前: 'name' }; const KIND_TARGET = { step: 'step', file: 'ファイル', name: 'ファイルの名前' };
export const fileToken = (r) => `⟦${TOKEN_KIND[r.target]}:${r.key}⟧`;
// 中身の参照記号から、表 component_ref の行を作り直す
export function setComponentRefs(db, component, text) {
  // 共通のファイルを名指す行(参照記号でなく、字「共通/<パス>」から作る行)は、refreshCommonLinks が作り直すので、ここでは残す
  db.prepare("DELETE FROM component_ref WHERE component = ? AND target <> '共通のファイル'").run(component); let n = 0; let no = db.prepare('SELECT coalesce(max(ref_no), 0) n FROM component_ref WHERE component = ?').get(component).n;
  for (const m of text.matchAll(FILE_TOKEN)) { db.prepare('INSERT INTO component_ref(component, ref_no, target, key) VALUES(?,?,?,?)').run(component, ++no, KIND_TARGET[m[1]], m[2]); n++; }
  db.prepare('UPDATE component SET templated = ? WHERE name = ?').run(n ? 1 : 0, component);
  return n;
}
// 部品の中身を、スキルごとの今の番号と名前にして返す
export function componentBody(db, skill, component, body, templated) {
  if (!templated) return Buffer.from(body);
  const form = db.prepare('SELECT form FROM skill WHERE name = ?').get(skill).form;
  const num = new Map(q(db, `SELECT step_key, ${form === CP ? 'step_no' : 'number'} AS n FROM step_number WHERE skill = ?`, skill).map((r) => [r.step_key, String(r.n)]));
  return Buffer.from(Buffer.from(body).toString('utf8').replace(FILE_TOKEN, (m, kind, key) => {
    if (kind === 'step') { if (!num.has(key)) throw new Error(`${skill}: ${component} の中身が指す step ${key} がない`); return num.get(key); }
    return kind === 'file' ? key : nameOf(key);
  }));
}
export function loadComponents(db, skillFiles /* Map<skill, Map<path, Buffer>> */, generated /* (skill, path) => boolean */, models = new Map() /* Map<skill, model> */, apart = new Set() /* 置き場のあるスキル */) {
  const groups = new Map(); // hash -> { body, uses: [{skill, path}] }
  for (const [skill, files] of skillFiles) for (const [p, body] of files) {
    if (generated(skill, p)) continue;
    // 置き場のあるスキルのファイルは、同じ中身がほかのスキルにあっても、共通の部品にまとめない(まとめると、片方の置き場の直しが、もう片方に届くか、断られる)
    const h = sha(body); const key = apart.has(skill) ? `${h} ${skill}` : h; if (!groups.has(key)) groups.set(key, { h, body, uses: [] }); groups.get(key).uses.push({ skill, path: p });
  }
  const names = new Set(); const place = new Map(); const renamed = [];
  const insC = db.prepare('INSERT INTO content(hash, size, body) VALUES(?,?,?) ON CONFLICT DO NOTHING');
  const insP = db.prepare('INSERT INTO component(name, owner_skill, hash, purpose, templated) VALUES(?,?,?,?,?)');
  let templated = 0;
  const insE = db.prepare('INSERT INTO component_exit_code(component, code) VALUES(?,?) ON CONFLICT DO NOTHING');
  for (const [, g] of [...groups].sort((a, b) => (a[1].uses[0].path < b[1].uses[0].path ? -1 : 1))) { const { h } = g;
    const skills = [...new Set(g.uses.map((u) => u.skill))]; const owner = skills.length === 1 ? skills[0] : null;
    const first = g.uses.map((u) => u.path).sort()[0];
    let name = `${owner ?? 'shared'}/${first}`; let n = 1;
    while (names.has(name)) { n++; name = `${owner ?? 'shared'}/${first}#${n}`; }
    if (n > 1) renamed.push(name);
    names.add(name); g.name = name; g.owner = owner;
    const facts = scriptFacts(first, g.body);
    // 中身の中の番号と名前を置き換える。step とパスは、割り当てたすべてのスキルに共通のものだけを使う
    const common = (sets) => sets.reduce((a, b) => new Map([...a].filter(([k, v]) => b.get(k) === v)));
    const stepKeys = common(skills.map((x) => models.get(x)?.stepKeys ?? new Map()));
    const paths = new Set(common(skills.map((x) => new Map([...skillFiles.get(x).keys()].map((p) => [p, p])))).keys());
    const text = g.body.toString('utf8'); const t = Buffer.from(text).equals(g.body) ? tokenizeFile(text, first, { stepKeys, paths }) : null;
    const stored = t ? Buffer.from(t.text) : g.body; const sh = t ? sha(stored) : h;
    insC.run(sh, stored.length, stored); insP.run(name, owner, sh, facts.purpose, t ? 1 : 0);
    if (t) { templated++; setComponentRefs(db, name, t.text); }
    for (const c of facts.codes) insE.run(name, c);
    for (const u of g.uses) place.set(`${u.skill}\n${u.path}`, name);
  }
  return { groups, place, renamed, templated };
}
// 部品が読む部品を入れる。共通の部品が専用の部品を読む組は、トリガーが拒否するので、入れずに返す
export function loadNeeds(db, groups, place) {
  const ins = db.prepare('INSERT INTO component_need(component, needed) VALUES(?,?) ON CONFLICT DO NOTHING'); const rejected = new Map(); let n = 0;
  for (const g of groups.values()) for (const u of g.uses) for (const target of scriptFacts(u.path, g.body).imports) {
    const needed = place.get(`${u.skill}\n${target}`); if (!needed || needed === g.name) continue;
    try { n += Number(ins.run(g.name, needed).changes); } catch (e) { rejected.set(`${g.name} → ${needed}`, e.message); }
  }
  return { count: n, rejected };
}
// スキルのフォルダの全ファイルを、DB から組み立て直す
// 3 つのマーク(安全性、品質、動作確認)を、ビュー sf_check_state から作る。形と文は、今の tools/catalog/skill-checks.mjs の marksOf と同じ
export function certMarks(db, name) {
  const m = { 安全性: null, 品質: null, 動作確認: null }; const day = (ranAt) => ranAt.slice(0, 10);
  for (const k of Object.keys(m)) m[k] = { 状態: '未確認', 確かめた日: null, 根拠: [] };
  // 合格の検査が 1 行もないスキルは、確認済みにならない。ビュー sf_check_state は、文の準備だけで 0.5 秒ほどかかるので、先に見る
  if (!db.prepare("SELECT 1 FROM sf_check WHERE skill = ? AND result = '合格' LIMIT 1").get(name)) return m;
  for (const r of q(db, 'SELECT * FROM sf_check_state WHERE skill = ? AND confirmed = 1 ORDER BY seq', name)) {
    const d = day(r.ran_at);
    const basis = r.mark === '安全性' ? [`${d} の安全性のスクリプト ${r.passed} 件がすべて合格`] : r.mark === '品質' ? [`${d} の書き方のスクリプトとスキルのテスト ${r.passed} 件がすべて合格`]
      : [`${d} のテストで、${r.passed} 件が合格${r.skipped ? `し、${r.skipped} 件は未実施` : ''}`, `${r.completed_runs} 本のシナリオが、最終出力まで進んで合格`];
    m[r.mark] = { 状態: '確認済み', 確かめた日: d, 根拠: basis };
  }
  return m;
}
// 認定.json の中身。3 つとも未確認のときは、ファイルを置かない(null)
export function certJson(db, name) { const m = certMarks(db, name); return Object.values(m).every((x) => x.状態 === '未確認') ? null : JSON.stringify(m, null, 2) + '\n'; }
// スキルの中身の値。今の tools/catalog/content-hash.mjs と同じ計算(guide.html と 認定.json などを除いた、相対パスと中身の SHA-256 の先頭 12 文字)
const HASH_EXCLUDED = ['guide.html', CERT_PATH, '構成の案.md', '依頼の一覧.md']; const HASH_EXCLUDED_NAMES = ['.tools', '.claude', '.DS_Store', 'node_modules', '__pycache__'];
// 新のスキルの中身の値は、ファイルに加えて、そのスキルの決まりの行(書き出すファイルに出ない行を含む)からも計算する。行だけを直したときも、中身の値が変わり、新しい版になる。
// 旧のスキルは、今の tools/catalog/content-hash.mjs と同じ値(ファイルだけ)のままにする(今の検査の記録の中身の値と合わせるため)
export const ROW_HASH_TABLES = ['step_value', 'step_value_use', 'judge_question', 'judge_answer', 'step_result', 'output_write', 'step_search', 'script_many', 'skill_role', 'kept_file', 'ask_form', 'fix_limit', 'phase_cond', 'retry_end', 'input_ask', 'stop_cause', 'zero_case', 'purpose', 'output_step', 'input_use', 'scene', 'not_scene', 'data_thing', 'data_col', 'col_write', 'col_use', 'step_role', 'input_default', 'sf_input_ask_why', 'sf_value_count', 'sf_phase_cond_other', 'sf_step_action', 'sf_script_free', 'sf_col_text', 'sf_kept_reader'];
// スキルが使う共通のファイル(パスと中身の値)。ビュー sf_skill_common は、1 本のスキルを聞いても全スキルの分をたどるので、全部のスキルの値を計算するときは、commonUses で 1 回だけ聞く
const commonUse = (db, name) => (db.prepare('SELECT 1 FROM sf_common_file LIMIT 1').get() ? q(db, 'SELECT path, hash FROM sf_skill_common WHERE skill = ? ORDER BY path', name) : []);
export const commonUses = (db) => (db.prepare('SELECT 1 FROM sf_common_file LIMIT 1').get() ? Map.groupBy(q(db, 'SELECT skill, path, hash FROM sf_skill_common ORDER BY skill, path'), (r) => r.skill) : new Map());
// ---- スキルの置き場(表 sf_skill_place)。行のないスキルは、いつもの置き場にある ----
export const PLACE_DIR = '置き場'; // 書き出しの中で、いつもの置き場でないスキルを置くフォルダ(スキルの名前は英小文字なので、重ならない)
export const placedKey = (name, place) => (place ? `${name}-at-${place}` : name); // DB の中の名前(表 skill の name)
export const skillPlace = (db, skill) => db.prepare('SELECT name, place FROM sf_skill_name WHERE skill = ?').get(skill) ?? { name: skill, place: '' };
const placeDir = (place) => (place ? path.posix.join(PLACE_DIR, place) : '');
// 書き出しの中の、スキルのフォルダ。最後のフォルダの名前は、いつもスキルの名前
export const skillDir = (db, skill) => { const p = skillPlace(db, skill); return path.posix.join(placeDir(p.place), p.name); };
// スキルのフォルダが並ぶフォルダの全部。スキルは ../共通/ を読むので、共通のフォルダを、それぞれに 1 つずつ書く
export const placeDirs = (db) => ['', ...q(db, "SELECT DISTINCT p.place FROM sf_skill_place p JOIN skill k ON k.name = p.skill WHERE k.status = '現役' ORDER BY p.place").map((r) => placeDir(r.place))];
export function skillHash(db, name, files = buildSkillFiles(db, name), common = commonUse(db, name)) {
  const rows = [...files].map(([p, body]) => [p.normalize('NFC'), body]).filter(([p]) => !HASH_EXCLUDED.includes(p) && !p.startsWith('tests/') && !p.split('/').some((n) => HASH_EXCLUDED_NAMES.includes(n)));
  const h = crypto.createHash('sha256'); for (const [p, body] of rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) h.update(`${p}\0${body.length}\0`).update(body);
  // 切り替えの記録があるスキルは、旧へ戻しても、値を変えない(戻しただけで、DB の中身が変わったことにしない)
  if (db.prepare("SELECT 1 FROM skill_side WHERE skill = ?1 AND (side = '新' OR EXISTS (SELECT 1 FROM skill_switch WHERE skill = ?1))").get(name)) for (const t of ROW_HASH_TABLES) { if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t)) continue;
    const rows = q(db, `SELECT * FROM ${t} WHERE skill = ?`, name).map((r) => JSON.stringify(r)).sort(); if (rows.length) h.update(`\0表 ${t}\0${rows.join('\n')}`); }
  // スキルが使う共通のファイル(ビュー sf_skill_common)の中身も入れる。共通の物だけを直したときも、使うスキルの中身の値が変わり、新しい版になる。使わないスキルの値は、変わらない
  for (const c of common) h.update(`\0共通 ${c.path}\0${c.hash}`);
  return h.digest('hex').slice(0, 12);
}
// 正がファイルのスキル(ビュー skill_master。旧へ戻しているスキルで、切り替えの記録の最後の行が「旧」)。書き出しは、表 back_file の中身から作る。DB の文の行は、新の中身のまま残し、もう一度新へ切り替えるまで、新しい版を登録しない
export const backSkills = (db) => q(db, "SELECT skill FROM skill_master WHERE master = 'ファイル' ORDER BY skill").map((r) => r.skill);
// 版を登録するスキルを、旧の側から外す。旧の側では、新のスキルだけに掛かる決まりの違反が出ないので、外してから、全部の決まりを掛ける(schema.sql のトリガー skill_version_side)。呼ぶ側のトランザクションが戻れば、旧の記録も戻る。取り込みの間(表 legacy_load に行がある)は、何もしない
function leaveOld(db, list) { if (db.prepare('SELECT 1 FROM legacy_load LIMIT 1').get()) return 0; let n = 0; for (const s of list) n += Number(db.prepare('DELETE FROM sf_old_skill WHERE skill = ?').run(s.skill).changes); return n; }
// 中身の値が今の版と違うスキルに、新しい版の行を追加する。追加した行を返す
// 版を断られたときに、ツールが見つけた所(表 scan_hit のうち、断る決まりの物)を、1 行ずつ添える。何を直すかが、断る文だけでは分からないため
function toolHits(db, list) {
  const rows = list.flatMap((s) => q(db, "SELECT h.skill, h.tool, h.hit FROM scan_hit h JOIN scan_tool t ON t.name = h.tool WHERE h.skill = ? AND h.content_hash = ? AND t.side <> '検査' AND EXISTS (SELECT 1 FROM refuse_rule f WHERE coalesce(t.item || ' 番', h.tool) GLOB f.rule AND (f.skip = '' OR h.hit NOT GLOB f.skip)) ORDER BY h.tool, h.hit", s.skill, s.hash));
  return rows.length ? `\n${rows.map((r) => `  - ${r.skill} | ${r.tool} | ${r.hit}`).join('\n')}` : '';
}
export function stampVersions(db, reason, at = nowStamp(), beforeInsert = null) {
  const list = pendingVersions(db); const added = [];
  // 旧の側から外すと、中身の値に、決まりの行も入る。外したスキルがあるときだけ、値を計算し直す
  const now = leaveOld(db, list) ? pendingVersions(db) : list; beforeInsert?.(now);
  for (const s of now) { const row = { skill: s.skill, version: s.version + 1, content_hash: s.hash, made_at: at, reason }; insert(db, 'skill_version_want', row); added.push(row); }
  if (added.length) try { db.exec('INSERT INTO skill_version_gate(id) VALUES(1)'); } catch (e) { e.message += toolHits(db, now); throw e; } // 断る答えの全部を 1 回だけ計算して、書いた版を、まとめて入れる(止まる形.sql のトリガー skill_version_gate_run)
  return added;
}
// 中身の値が、今の版と違うスキル(次に、版を登録するスキル)
export function pendingVersions(db) {
  const uses = commonUses(db); const cur = new Map(q(db, 'SELECT skill, version, content_hash FROM skill_current').map((r) => [r.skill, r])); const back = new Set(backSkills(db));
  return q(db, 'SELECT name FROM skill WHERE EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = skill.name) ORDER BY name').filter((s) => !back.has(s.name)).map((s) => ({ skill: s.name, version: cur.get(s.name)?.version ?? 0, hash: skillHash(db, s.name, undefined, uses.get(s.name) ?? []) })).filter((s) => s.hash !== cur.get(s.skill)?.content_hash);
}
// guide.html のカードの説明の作り方(今の generate-guide.mjs の plain と trimParen と esc と同じ)
export const guidePlain = (s) => String(s).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*/g, '').replace(/`/g, '').replace(/\\\|/g, '|');
export function guideTrimParen(name) {
  let s = name.trim();
  while (/[)）]$/.test(s)) { let depth = 0; let k = s.length - 1; for (; k >= 0; k--) { if (/[)）]/.test(s[k])) depth++; else if (/[(（]/.test(s[k]) && --depth === 0) break; } if (k < 0) break; s = s.slice(0, k).trim(); }
  return s;
}
export const guideEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// guide.html の「出力の例」のカード(見本のファイルの名前と、説明)を読む
export const guideCards = (html) => new Map([...html.matchAll(/<span class="fname">([^<]*)<\/span><p>([^<]*)<\/p>/g)].map((m) => [m[1], m[2]]));
// 見本の行が指す最終出力が、guide.html のカードの説明になっているかを確かめる。なっていない見本の一覧を返す
export function guideSampleGaps(db, name, html) {
  const cards = guideCards(html); const un = resolver(db, name).un;
  return q(db, 'SELECT path, output_name FROM skill_sample WHERE skill = ? AND output_name IS NOT NULL', name).filter((r) => cards.get(guideEsc(r.path.slice(SAMPLE_DIR.length))) !== guideEsc(guideTrimParen(guidePlain(un(r.output_name)))))
    .map((r) => `${r.path}(最終出力「${un(r.output_name)}」)`);
}
// ---- 共通のファイル(スキルのフォルダの隣の「共通/」に、1 つだけ置くファイル) ----
export const COMMON_DIR = '共通';
// 共通のフォルダのファイルを、部品と、表 sf_common_file の行にする。files は、共通のフォルダの中のパス → 中身
export function loadCommon(db, files) {
  for (const [p, body] of [...files].sort((a, b) => (a[0] < b[0] ? -1 : 1))) { const h = sha(body); const name = `shared/${COMMON_DIR}/${p}`;
    db.prepare('INSERT INTO content(hash, size, body) VALUES(?,?,?) ON CONFLICT DO NOTHING').run(h, body.length, body);
    db.prepare('INSERT INTO component(name, owner_skill, hash, purpose) VALUES(?, NULL, ?, ?)').run(name, h, scriptFacts(p, body).purpose);
    db.prepare('INSERT INTO sf_common_file(path, component) VALUES(?, ?)').run(p, name); }
  return files.size;
}
// 共通のファイルを読む行(表 component_need の common_path)と、名指す行(表 component_ref の「共通のファイル」)を、部品の中身から作り直す。
// 読む: import と require の先が、共通のフォルダの中のファイル。名指す: 中身の字「共通/<パス>」が、共通のファイル(import でない名指し。引数で受ける .sql や .json を含む)
export function refreshCommonLinks(db) {
  db.exec("DELETE FROM component_need WHERE common_path IS NOT NULL; DELETE FROM component_ref WHERE target = '共通のファイル';");
  const common = new Set(q(db, 'SELECT path FROM sf_common_file').map((r) => r.path)); if (!common.size) return 0;
  const rows = [...q(db, "SELECT f.component, f.skill || '/' || f.path AS rel, c.body FROM skill_file f JOIN component p ON p.name = f.component JOIN content_body c ON c.hash = p.hash ORDER BY f.component, f.skill"),
    ...q(db, `SELECT s.component, '${COMMON_DIR}/' || s.path AS rel, c.body FROM sf_common_file s JOIN component p ON p.name = s.component JOIN content_body c ON c.hash = p.hash ORDER BY s.path`)];
  const need = db.prepare('INSERT INTO component_need(component, common_path) VALUES(?, ?) ON CONFLICT DO NOTHING'); const ref = db.prepare("INSERT INTO component_ref(component, ref_no, target, key, common_path) VALUES(?, ?, '共通のファイル', ?, ?)");
  const done = new Map(); let n = 0; const pre = COMMON_DIR + '/';
  const has = new Set(rows.map((r) => r.rel)); // ファイルの道。道を組み立てて読む先を、スキルの中→共通の順に引く(スキル.part と同じ)
  const texts = new Map(rows.map((r) => [r.rel, r])); const codeOf = (rel) => { const r = texts.get(rel); return r ? (r.code ??= codeLines(rel, Buffer.from(r.body).toString('utf8'))) : ''; };
  for (const r of rows) { const text = Buffer.from(r.body).toString('utf8'); if (!Buffer.from(text).equals(Buffer.from(r.body))) continue;
    for (const t of [...builtPaths(r.rel, text), ...namedPaths(r.rel, codeOf(r.rel), codeOf, common)]) { const p = t.slice(t.indexOf('/') + 1); const seen = done.get(r.component) ?? new Set(); done.set(r.component, seen);
      if ((has.has(t) && !t.startsWith(pre)) || !common.has(p) || `${pre}${p}` === r.rel || seen.has(p)) continue; seen.add(p); need.run(r.component, p); n++; } // 読む行として持つ(名指す行は、字が中身に出る物だけ)
    { const owner = r.rel.slice(0, r.rel.indexOf('/')); const dir = path.posix.dirname(r.rel); const seen = done.get(r.component) ?? new Set(); done.set(r.component, seen);
      const hit = (p, abs) => { if (!common.has(p) || `${pre}${p}` === r.rel || seen.has(p) || (abs && owner !== COMMON_DIR && has.has(`${owner}/${p}`))) return; seen.add(p); need.run(r.component, p); n++; };
      // 「<SKILL.md があるフォルダ>/<パス>」(スキルの中にないパスは、共通のファイルを読む)
      for (const m of text.matchAll(/<SKILL\.md があるフォルダ>\/([^"'`\\\n<>]+\.[A-Za-z0-9]+)/g)) hit(m[1], true);
      // 共通のファイルの中の相対の字(import、new URL、"$ref"、--確かめ の引数、JSON の値)。そのファイルのフォルダから解く
      if (r.rel.startsWith(pre) && !r.rel.includes('/scripts/tests/') && !r.rel.includes('/scripts/shared/tests/')) for (const m of text.matchAll(/(?<=["'`=:])((?:\.{1,2}\/)*[^"'`=:#\n<>*$]+\.(?:schema\.json|json|sql|mjs|js|html|css|md))(?=["'`:#\s]|$)/gm)) {
        const t = path.posix.normalize(path.posix.join(dir, m[1])); if (t.startsWith(pre)) hit(t.slice(pre.length), false); } }
    if (!text.includes(pre) && !r.rel.startsWith(pre)) continue;
    const seen = done.get(r.component) ?? new Set(); done.set(r.component, seen); const self = r.rel.startsWith(pre) ? r.rel.slice(pre.length) : null;
    if (/\.(mjs|cjs|js)$/.test(r.rel)) for (const m of text.matchAll(/(?:from\s*|import\s*\(\s*|require\s*\(\s*|^import\s*)['"](\.{1,2}\/[^'"]+)['"]/gm)) {
      const t = path.posix.normalize(path.posix.join(path.posix.dirname(r.rel), m[1])); const p = t.startsWith(pre) ? t.slice(pre.length) : null;
      if (p && p !== self && common.has(p) && !seen.has(p)) { seen.add(p); need.run(r.component, p); n++; } }
    let no = db.prepare('SELECT coalesce(max(ref_no), 0) n FROM component_ref WHERE component = ?').get(r.component).n;
    for (const m of text.matchAll(new RegExp(`${COMMON_DIR}/([^\\s'"\`)<>|、。,;:]+)`, 'g'))) { const p = m[1]; if (p === self || !common.has(p) || seen.has(p)) continue; seen.add(p); ref.run(r.component, ++no, p, p); n++; } }
  return n;
}
// 注釈だけの行を除いた中身。注釈に出る名前は、読む先に数えない
export const codeLines = (rel, text) => (/\.(mjs|cjs|js)$/.test(rel) ? text.replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, '') : rel.endsWith('.sql') ? text.replace(/^\s*--.*$/gm, '') : text);
// 名前やフォルダから組み立てて読む先(「持ち主/持ち主の中のパス」)。実際にファイルがあるかは、呼ぶ側が、スキルの中→共通の順に引く。codeOf は、道から注釈を除いた中身を返す関数
//   字「…/references/<名前>」(SQL)、「../references/<名前>」と「:<scripts の中のパス>」(--確かめ と --形 の引数)、JSON の並び「<フォルダ>, {{名前}}.sql」(そのフォルダの全部)、
//   フォルダの定数と名前をつなぐ path.join、名前だけを渡す関数(その関数か、import した先か、そこから流す決まりが、<名前>.schema.json を組み立てる)
export function namedPaths(rel, code, codeOf, common) {
  const out = []; if (/\/scripts\/(shared\/)?tests\//.test(rel) || !/\.(mjs|cjs|js|sql|json|md)$/.test(rel)) return out;
  const owner = rel.slice(0, rel.indexOf('/')); const add = (p) => out.push(`${owner}/${p}`);
  if (rel.endsWith('.sql')) for (const m of code.matchAll(/'\/?((?:references|assets)\/[^']+)'/g)) add(m[1]);
  for (const m of code.matchAll(/\.\.\/((?:references|assets)\/[^'"`:=<>|\n]+?\.(?:schema\.json|json|sql|md|html))(?=['"`:\s\\]|$)/gm)) add(m[1]);
  for (const m of code.matchAll(/\.schema\.json:([^'"`:=<>|\s]+\.sql)(?=['"`\s\\]|$)/gm)) if (!m[1].startsWith('.')) add(`scripts/${m[1]}`);
  if (rel.endsWith('.json') && rel.includes('/scripts/')) { let j; try { j = JSON.parse(code); } catch { return out; }
    const walk = (v) => { if (!v || typeof v !== 'object') return;
      if (Array.isArray(v)) v.forEach((x, i) => { const ext = typeof x === 'string' && /^\{\{\w+\}\}(\.\w+)$/.exec(v[i + 1] ?? '')?.[1]; if (!ext) return; const dir = path.posix.join('scripts', x.replace(/^(\.\.\/){2}共通\/scripts\//, '')); for (const p of common) if (path.posix.dirname(p) === dir && p.endsWith(ext)) add(p); });
      Object.values(v).forEach(walk); };
    walk(j); }
  if (!/\.(mjs|cjs|js)$/.test(rel)) return out;
  const dirs = new Map([...code.matchAll(/const (\w+) = path\.(?:join|resolve)\([^\n]*['"](references|assets)['"]\)/g)].map((m) => [m[1], m[2]]));
  const strs = new Map([...code.matchAll(/const (\w+) = ['"]([^'"\n]+)['"]/g)].map((m) => [m[1], m[2]]));
  for (const m of code.matchAll(/path\.(?:join|resolve)\((\w+),\s*(?:['"]([^'"\n]+)['"]|(\w+))\)/g)) { const name = m[2] ?? strs.get(m[3]); if (dirs.has(m[1]) && name) add(`${dirs.get(m[1])}/${name}`); }
  for (const m of code.matchAll(/\$\{(\w+)\}\.schema\.json/g)) if (strs.has(m[1])) add(`references/${strs.get(m[1])}.schema.json`);
  const beside = (from, x) => path.posix.normalize(path.posix.join(path.posix.dirname(from), x));
  const files = [rel, ...[...code.matchAll(/(?:from\s*|import\s*\(\s*|require\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)].map((m) => beside(rel, m[1]))];
  const near = files.map((f) => codeOf(f) + [...codeOf(f).matchAll(/\(['"]([^'"\n]+\.sql)['"]/g)].map((m) => codeOf(beside(f, m[1]))).join('\n')).join('\n');
  const shape = /\$\{[^}\n]+\}\.schema\.json|\|\| '\.schema\.json'/.test(near); const asset = /['"]assets['"],\s*`\$\{\w+\}\.json`/.test(near);
  if (shape || asset) for (const m of code.matchAll(/(?<=[(,]\s*)['"]([^'"\n]+)['"](?=\s*[,)])/g)) { if (shape) add(`references/${m[1]}.schema.json`); if (asset) add(`assets/${m[1]}.json`); }
  return out;
}
// 道を組み立てて読む先(「持ち主/持ち主の中のパス」)。rel は読む側の道。テストの読む先と、コメントや文にだけ出る名前は、数えない
export function builtPaths(rel, text) {
  const out = []; const owner = rel.slice(0, rel.indexOf('/')); if (rel.includes('/scripts/tests/')) return out;
  const at = (base, file) => { const t = path.posix.normalize(path.posix.join(base, file)); if (t.startsWith(`${owner}/`)) out.push(t); };
  // 決まりの行「-- 先に:」「-- 後に:」「-- 続けて:」
  if (rel.endsWith('.sql')) for (const m of text.matchAll(/^-- (?:先に|後に|続けて): (\S+)/gm)) at(path.posix.dirname(rel), m[1]);
  // scripts/ の JSON の値。読むコードは、JSON のフォルダか scripts/ から引く
  if (rel.endsWith('.json') && rel.includes('/scripts/')) { let j; try { j = JSON.parse(text); } catch { return out; }
    const walk = (v) => { if (typeof v === 'string') { if (/^[^\s:=<>]+\.(sql|mjs|js)$/.test(v)) { at(path.posix.dirname(rel), v); at(`${owner}/scripts`, v); } } else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
    walk(j); }
  // path.join(HERE か スキル.dir(), '…', …)
  if (/\.(mjs|js)$/.test(rel)) for (const m of text.matchAll(/path\.(?:join|resolve)\(\s*(HERE|スキル\.dir\(\))((?:\s*,\s*'[^'\n]*')+)\s*\)/g))
    at(m[1] === 'HERE' ? path.posix.dirname(rel) : owner, path.posix.join(...[...m[2].matchAll(/'([^']*)'/g)].map((x) => x[1])));
  return out;
}
// 共通のフォルダの全ファイル(パス → 中身)
export const buildCommonFiles = (db) => q(db, 'SELECT s.path, c.body FROM sf_common_file s JOIN component p ON p.name = s.component JOIN content_body c ON c.hash = p.hash ORDER BY s.path').map((r) => [r.path, Buffer.from(r.body)]);
export function buildSkillFiles(db, name) {
  const out = new Map(); const r = db.prepare('SELECT form FROM skill WHERE name = ?').get(name).form !== ETC ? renderSkill(db, name) : null;
  const made = { 'SKILL.md': 'skillMd', [FLOW_PATH]: 'flowMd', [COND_PATH]: 'condMd', [GUIDE_PATH]: 'guideMd' };
  for (const f of q(db, 'SELECT f.path, f.source, f.component, p.templated, c.body FROM skill_file f LEFT JOIN component p ON p.name = f.component LEFT JOIN content_body c ON c.hash = p.hash WHERE f.skill = ?', name)) {
    if (f.source === 'ほかのスクリプトが作る') { const g = db.prepare('SELECT html FROM guide_build WHERE skill = ?').get(name); if (g) out.set(f.path, Buffer.from(g.html)); continue; } // guide.html は、案内を作るスクリプトが作って、表 guide_build に入れた中身を返す(まだ作っていないときは、返さない)
    if (f.source === '部品') { out.set(f.path, componentBody(db, name, f.component, f.body, f.templated)); continue; }
    if (f.path === CERT_PATH) { const c = certJson(db, name); if (c != null) out.set(f.path, Buffer.from(c)); continue; } // 認定.json は、検査の状態のビューから作る
    const body = r[made[f.path]]; if (body == null) throw new Error(`${name}: 組み立てるファイル ${f.path} の元の行がない`);
    out.set(f.path, Buffer.from(body));
  }
  return out;
}
