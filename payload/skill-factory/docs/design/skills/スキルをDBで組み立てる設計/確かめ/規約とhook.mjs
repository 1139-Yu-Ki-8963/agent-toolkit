// 目的: 規約と hook を、DB の表(規約とhook.sql)に取り込み、規約のファイルを DB から作り、保存用のテキストに書き、読み直す部品
// 引数: なし(部品として読み込む)
// 読むもの: 呼び出し側が渡した、規約の md、hook のフォルダ、settings.json、保存用のテキスト
// 書くもの: 呼び出し側が渡した DB とフォルダ
// 終了コード: なし
import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';
export const RULES_DIR = path.join(import.meta.dirname, '..', '規約'); // git に残す、規約と hook の行
const all = (db, sql, ...a) => db.prepare(sql).all(...a);
const REASON = /^\s*(- |\d+\. )?採用(した|しなかった)理由/; const TARGET = /^\s*- .*追従させ(た成果物|る既にある成果物|ない既にある成果物)/;
const indent = (l) => l.match(/^\s*/)[0].length;
// 規約の md を、行ごとに、決まり、理由、直した対象に分ける。理由と直した対象は、字下げの深い続きの行を含む
export function splitRule(text) {
  const rules = []; const rows = []; let no = null; let under = null; let code = false; let chapter = 0;
  for (const body of text.split('\n')) {
    if (body.startsWith('```')) code = !code;
    if (!code && /^(## 規約|### (?!規則))/.test(body)) chapter++;
    // 規則の見出しは「### 規則1-2:」のほかに、「規則 2:」(番号は、規約の中の並び順)と「- 規則1-2:」の形がある
    const h = code ? null : /^(?:### |- )?規則\s*([^\s:：「」]*\d+)[:：]\s*(.+)$/.exec(body);
    if (h) { no = h[1].includes('-') ? h[1] : `${chapter}-${h[1]}`; rules.push({ no, title: h[2].trim() }); } else if (!code && /^#{1,3} /.test(body)) no = null;
    if (under && !(body.trim() && indent(body) > under.indent)) under = null;
    const kind = under ? under.kind : code ? '決まり' : REASON.test(body) ? '理由' : TARGET.test(body) ? '直した対象' : '決まり';
    if (!under && kind !== '決まり') under = { kind, indent: indent(body) };
    rows.push({ rule_no: no, kind, body });
  }
  return { rules, rows };
}
export function importRule(db, { doc, name, kind, publish }, text) {
  const { rules, rows } = splitRule(text);
  db.prepare('INSERT INTO sf_rule_doc(doc, name, kind, publish) VALUES(?, ?, ?, ?)').run(doc, name, kind, publish ? 1 : 0);
  const a = db.prepare('INSERT INTO sf_rule(doc, no, title) VALUES(?, ?, ?)'); for (const r of rules) a.run(doc, r.no, r.title);
  const b = db.prepare('INSERT INTO sf_rule_row(doc, seq, rule_no, kind, body) VALUES(?, ?, ?, ?, ?)'); rows.forEach((r, i) => b.run(doc, (i + 1) * 10, r.rule_no, r.kind, r.body));
}
// DB から、規約のファイルの文を作る。full は、理由と直した対象を含めた元の形(取り込みの確かめに使う)
export const renderRule = (db, doc, full = false) => all(db, `SELECT body FROM sf_rule_row WHERE doc = ? ${full ? '' : "AND kind = '決まり'"} ORDER BY seq`, doc).map((r) => r.body).join('\n');
// 決まりの行を、文で指して直す。前の文が、ちょうど 1 行に合わないときは止まる
export function editRow(db, doc, before, after) {
  const hit = all(db, "SELECT seq, body FROM sf_rule_row WHERE doc = ? AND kind = '決まり' AND instr(body, ?) > 0", doc, before);
  if (hit.length !== 1) throw new Error(`直す文が ${hit.length} 行に合う: ${doc}: ${before.slice(0, 60)}`);
  if (after === null) db.prepare('DELETE FROM sf_rule_row WHERE doc = ? AND seq = ?').run(doc, hit[0].seq);
  else db.prepare('UPDATE sf_rule_row SET body = ? WHERE doc = ? AND seq = ?').run(hit[0].body.replace(before, () => after), doc, hit[0].seq);
  return hit[0];
}
// 文の中に混ざった理由を、行から外して、理由の行にする
export function moveReason(db, doc, part) {
  const { seq, body } = editRow(db, doc, part, ''); const r = db.prepare('SELECT rule_no FROM sf_rule_row WHERE doc = ? AND seq = ?').get(doc, seq);
  const at = all(db, 'SELECT max(seq) n FROM sf_rule_row WHERE doc = ? AND seq >= ? AND seq < ?', doc, seq, seq + 10)[0].n + 1;
  db.prepare("INSERT INTO sf_rule_row(doc, seq, rule_no, kind, body) VALUES(?, ?, ?, '理由', ?)").run(doc, at, r.rule_no, `- ${part.trim()}(元の行: ${body.slice(0, 40).trim()})`);
}
export function importHooks(db, { place, dir, settings, purposes, publish }) {
  const events = [];
  for (const [event, groups] of Object.entries(settings.hooks ?? {})) for (const g of groups) for (const h of g.hooks) { const m = /hooks\/([a-z0-9-]+)\.js/.exec(h.command ?? ''); if (m) events.push({ name: m[1], event, matcher: g.matcher ?? '', timeout: h.timeout ?? null }); }
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js')).sort()) {
    const name = f.slice(0, -3); const own = path.join(dir, name);
    const purpose = purposes[name]; if (!purpose) throw new Error(`hook の目的の文がない: ${place}/${name}`);
    db.prepare('INSERT INTO sf_hook(place, name, purpose, publish) VALUES(?, ?, ?, ?)').run(place, name, purpose, publish ? 1 : 0);
    for (const e of events.filter((x) => x.name === name)) db.prepare('INSERT INTO sf_hook_event(place, name, event, matcher, timeout) VALUES(?, ?, ?, ?, ?)').run(place, name, e.event, e.matcher, e.timeout);
    const files = [f, ...fs.readdirSync(own, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(dir, path.join(e.parentPath, e.name)))].sort();
    for (const p of files) db.prepare('INSERT INTO sf_hook_file(place, name, path, hash) VALUES(?, ?, ?, ?)').run(place, name, p, crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, p))).digest('hex'));
  }
}
// ---- 保存用のテキスト。規約 1 つを 1 つのファイルにする。固有のスキルの名前の一覧(sf_rule_ban)は、公開しているスキルの名前だけを持つ ----
export const RULE_TABLES = ['sf_rule_ban', 'sf_rule_doc', 'sf_rule', 'sf_rule_row', 'sf_rule_text_at', 'sf_hook', 'sf_hook_event', 'sf_hook_file', 'sf_rule_hook'];
const HOOKS = 'hook.jsonl'; const LINKS = '元の文.jsonl'; const BAN = 'スキルの名前.jsonl';
const jl = (rows) => rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');
export const docFile = (doc) => `${doc.replaceAll('/', '__')}l`;
// 規約 1 つの、保存用のテキスト
export const docText = (db, doc) => { const d = all(db, 'SELECT * FROM sf_rule_doc WHERE doc = ?', doc)[0]; return jl([{ 表: 'sf_rule_doc', ...d }, ...all(db, 'SELECT * FROM sf_rule WHERE doc = ? ORDER BY no', d.doc).map(({ doc, ...r }) => ({ 表: 'sf_rule', ...r })), ...all(db, 'SELECT * FROM sf_rule_row WHERE doc = ? ORDER BY seq', d.doc).map(({ doc, ...r }) => ({ 表: 'sf_rule_row', ...r })), ...all(db, 'SELECT * FROM sf_rule_hook WHERE doc = ? ORDER BY rule_no, place, hook, check_name', d.doc).map(({ doc, ...r }) => ({ 表: 'sf_rule_hook', ...r }))]); };
export function dumpRules(db, dir) {
  fs.mkdirSync(dir, { recursive: true }); const out = new Map();
  for (const { doc } of all(db, 'SELECT doc FROM sf_rule_doc ORDER BY doc')) out.set(docFile(doc), docText(db, doc));
  out.set(BAN, jl(all(db, 'SELECT * FROM sf_rule_ban ORDER BY name').map((r) => ({ 表: 'sf_rule_ban', ...r }))));
  out.set(LINKS, jl(all(db, 'SELECT * FROM sf_rule_text_at ORDER BY text_doc, no, body').map((r) => ({ 表: 'sf_rule_text_at', ...r }))));
  out.set(HOOKS, jl(['sf_hook', 'sf_hook_event', 'sf_hook_file'].flatMap((t) => all(db, `SELECT * FROM ${t}`).map((r) => ({ 表: t, ...r })))));
  for (const [f, body] of out) fs.writeFileSync(path.join(dir, f), body);
  return [...out.keys()];
}
// only: 読む規約の doc の一覧。渡すと、その規約と、スキルの名前と、hook だけを読む
export function loadRules(db, dir = RULES_DIR, only = null) {
  if (!fs.existsSync(dir)) return; const fixed = []; const rank = (f) => (f === LINKS ? 2 : [BAN, HOOKS].includes(f) ? 0 : 1); // 元の文は規約を指し、規約は hook を指す
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('l') && (!only || rank(f) === 0 || only.some((d) => docFile(d) === f))).sort((a, b) => rank(a) - rank(b));
  for (const f of files) { let doc = null; for (const l of fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean)) { const { 表: t, ...r } = JSON.parse(l); if (!RULE_TABLES.includes(t)) throw new Error(`規約の表でない: ${t}`);
    if (t === 'sf_rule_doc') { doc = r.doc; if (r.state === '確定') { fixed.push(doc); r.state = '取り込み'; } } else if (t === 'sf_rule' || t === 'sf_rule_row' || t === 'sf_rule_hook') r.doc = doc;
    const k = Object.keys(r); db.prepare(`INSERT INTO ${t}(${k.join(', ')}) VALUES(${k.map(() => '?').join(', ')})`).run(...k.map((x) => r[x])); } }
  for (const d of fixed) db.prepare("UPDATE sf_rule_doc SET state = '確定' WHERE doc = ?").run(d); // 決まりに合わない行があれば、ここで断られる
}
