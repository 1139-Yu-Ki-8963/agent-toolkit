// 目的: 規約の条件を止めるための表(スクリプトの頭の 5 行、中身を測った値、リファレンスの章、使う step、繰り返し・やり直し・委任の決まった行、中止)に、
//       今のスキルの文とファイルの中身から、値を入れる。取り込みのあとと、直しのあとに、作り直す。
//       今は、SKILL.md の文と、この表の列の両方が、同じ値を持つ。文を列から組み立てる形に変えるまでは、文が元で、この表は文から作る。
// 読むもの: 呼び出し側が渡した DB
// 書くもの: 呼び出し側が渡した DB の、下の DERIVED の表
import { nameOf } from './まとめ.mjs';
import { q, scriptStrings } from './lib.mjs';

export const DERIVED = ['step_retry_back', 'step_retry', 'step_loop', 'step_delegate', 'step_stop', 'artifact_step', 'script_use', 'reference_use', 'reference_chapter', 'component_head', 'content_fact'];
const HIDDEN = /[\u200B-\u200D\u2060\uFEFF\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\u2061-\u2064\u034F\u180E\u206A-\u206F]|[\u{E0000}-\u{E007F}]/u;
const HEAD = ['目的', '引数', '読むもの', '書くもの', '終了コード'];
// 入れられなかった行は、止めずに数え、返す(違反を探すビューが、決まった行のない step として出す)
import { collectUrls } from '../試し/調べる.mjs';
import { readRows } from './行.mjs';
// 旧のスキルを取り込んだときに、規約が認める例外を登録する。2 つ以上の step が使うスクリプトのうち、前提ツールの確かめ(check-tools.mjs)と、手順の進め方(next.mjs)と、
// 形の確かめ(check-shape.mjs)は、表 script_many に入れる。2 本以上のスキルに同じ文で出る 40 字以上の文は、雛形が決めた文として、表 shared_text に入れる
export function registerLegacyExceptions(db) {
  const WHY = { 'scripts/check-tools.mjs': '前提ツールの確かめ', 'scripts/next.mjs': '手順の進め方', 'scripts/check-shape.mjs': '書く前と書いたあとの確かめ' };
  for (const [p, why] of Object.entries(WHY)) db.prepare('INSERT INTO script_many(skill, path, why) SELECT u.skill, u.path, ? FROM script_use u WHERE u.path = ? GROUP BY u.skill, u.path HAVING count(DISTINCT u.step_key) > 1 ON CONFLICT DO NOTHING').run(why, p);
  readDeclaredRows(db);
  // 2 本以上のスキルに、同じ文(番号の参照記号の中を除いた形で比べる)で出る 40 字以上の文を、雛形が決めた文として登録する。step の本文の文、章の箇条書き、章の文は、表ごとに比べる
  db.exec("INSERT INTO shared_text(body) SELECT DISTINCT body FROM (SELECT k.body FROM sf_text_key k GROUP BY k.tbl, k.body HAVING count(DISTINCT k.skill) > 1) WHERE body NOT IN (SELECT body FROM shared_text)");
}
// step の文とコードの中の、node のコマンド。戻り値は、step の名札 → [{ words: node の後ろの語の並び, text: 元のコマンド }]
// 語の中の ⟦番号⟧ は、指す先(ファイルのパスか、step の名札)に戻す。番号は、出た所ごとに違うので、そのままだと、同じコマンドが違う引数に見える
// 文の中では ` で囲んだ物、コードでは行(行末の \ は、次の行につなぐ)だけを読む。node で始まらない名指し(例: `確かめる.mjs 前提ツール`)は、コマンドでないので読まない
export function stepCommands(db, skill) {
  const refs = new Map(q(db, 'SELECT ref_no, target, target_step_key k, target_path p FROM ref WHERE skill = ?', skill).map((r) => [r.ref_no, r.target === 'ファイルの名前' ? r.p && nameOf(r.p) : r.p ?? r.k]));
  const back = (t) => plain(t).replace(/⟦(\d+)⟧/g, (m, n) => refs.get(+n) ?? m); const out = new Map();
  for (const l of q(db, "SELECT step_key, kind, text FROM step_line_all WHERE skill = ? AND kind IN ('文', 'コード') ORDER BY step_key, seq", skill)) {
    const t = back(l.text ?? ''); const parts = l.kind === 'コード' ? t.replace(/\\\n\s*/g, ' ').split('\n') : [...t.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    for (const part of parts) for (const one of splitCommands(part)) {
      const w = words(one); while (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0] ?? '')) w.shift(); if (w.shift() !== 'node') continue;
      while (/^--(?!$)/.test(w[0] ?? '')) w.shift(); if (w.length) out.set(l.step_key, [...(out.get(l.step_key) ?? []), { words: w, text: one.trim() }]);
    }
  }
  return out;
}
// コマンドの行を、引用符の外の && と || と ; と | で分ける
const splitCommands = (s) => { const out = ['']; let quote = ''; for (let i = 0; i < s.length; i++) { const c = s[i]; if (quote ? c === quote : c === '"' || c === "'") quote = quote ? '' : c; const cut = quote ? null : /^(?:&&|\|\|?|;)/.exec(s.slice(i, i + 2)); if (cut) { out.push(''); i += cut[0].length - 1; } else out[out.length - 1] += c; } return out; };
// 引用符と <名前> の外の空白で語に分け、引用符を外す
const words = (s) => (s.match(/(?:"[^"]*"|'[^']*'|<[^<>]*>|[^\s"'<]|<)+/g) ?? []).map((w) => w.replace(/"([^"]*)"|'([^']*)'/g, (m, a, b) => a ?? b));
// コマンドの語が指すスクリプトのパス(スキルのフォルダからの相対パス。共通のフォルダのファイルは、共通のフォルダからの相対パス)
export const scriptPath = (w) => w.replace(/^[^=<]*:?=(?=<|\.|scripts\/)/, '').replace(/^<SKILL\.md があるフォルダ>\//, '').replace(/^(?:\.\.\/)+共通\//, '').replace(/^\.\//, '');
// スキルのファイルが、名指しをたどって動かすか読むファイル。戻り値は、コマンドの語の並び → 届くパスの集まり
// 名指しは、次の所の、ファイルの名前(.sql は、拡張子を省いた名前も)だけを読む。コメントの中の名前は、読まない
//   .mjs と .js: 文字列 / .sql: 文字列と、頭の「-- 先に: 」「-- 後に: 」「-- 続けて: 」「-- 事実: 」の行 / 設定の .json(e2eを動かす.json など): コマンドの次の語が指す節の中の文字列
export function scriptReach(db, skill) {
  const body = new Map(); for (const f of q(db, 'SELECT f.path, c.body FROM sf_file_of f JOIN content_body c ON c.hash = f.hash WHERE f.skill = ? AND f.hash IS NOT NULL ORDER BY f.common DESC', skill)) if (/\.(mjs|cjs|js|sql|json)$/.test(f.path) && !/(^|\/)tests\//.test(f.path)) body.set(f.path, f.body);
  const text = (p) => plain(Buffer.from(body.get(p)).toString('utf8')); const byName = new Map(); const add = (k, p) => byName.set(k, [...(byName.get(k) ?? []), p]);
  for (const p of body.keys()) if (/\.(mjs|cjs|js|sql)$/.test(p)) { const n = p.split('/').pop(); add(n, p); if (n.endsWith('.sql')) add(n.slice(0, -4), p); }
  const named = (strings, self) => new Set(strings.flatMap((s) => s.split(/[:=\s]+/).concat(s).flatMap((x) => (byName.get(x) ?? byName.get(x.split('/').pop()) ?? []).filter((p) => p !== self && (!x.includes('/') || p.endsWith(`/${bare(x)}`) || p === bare(x) || bare(x).endsWith(`/${p}`))))));
  const leaves = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(leaves) : []); const next = new Map();
  const direct = (p) => { if (!next.has(p)) next.set(p, !body.has(p) || p.endsWith('.json') ? [] : [...named(p.endsWith('.sql') ? [...[...text(p).matchAll(/^-- (?:先に|後に|続けて|事実): (.+)$/gm)].map((m) => m[1]), ...[...text(p).replace(/--.*$/gm, '').matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1])] : scriptStrings(p, text(p)), p)]); return next.get(p); };
  return (list) => { const go = []; const seen = new Set(); const first = [];
    list.forEach((w, i) => { const p = scriptPath(w); go.push(p); if (p.endsWith('.json') && body.has(p)) { let o; try { o = JSON.parse(text(p)); } catch { return; } if (Object.hasOwn(o, list[i + 1] ?? '')) first.push(...named(leaves(o[list[i + 1]]), p)); } });
    for (const x of first) { seen.add(x); go.push(x); } while (go.length) for (const x of direct(go.pop())) if (!seen.has(x)) { seen.add(x); go.push(x); } return seen; };
}
const bare = (x) => x.replace(/^(?:\.\.?\/)+/, '').replace(/^共通\//, '');
// あるスクリプトの引数の一覧。スクリプトそのものを動かすコマンドは、その後ろの語。ほかのスクリプトに渡される物(.sql など)と、ほかのスクリプトが読むか動かす物は、その step で、それを動かすコマンドの、node の後ろの語の全部
export function scriptArgs(commands, file, reach = () => new Set()) {
  // 語は「名前=パス:決まり」の形も持つ。--事実 に渡す物と決まりは、上のフォルダを省いた名前で書ける
  const is = (w) => w.split(/[:=]+/).concat(w).some((x) => { const p = bare(scriptPath(x)); return p === file || (/\.\w+$/.test(p) && file.endsWith(`/${p}`)); });
  const out = new Set(); for (const c of commands) { if (scriptPath(c.words[0]) === file) out.add(c.words.slice(1).join(' ')); else if (c.words.slice(1).some(is)) out.add(c.words.join(' ')); }
  if (!out.size) for (const c of commands) if (reach(c.words).has(file)) out.add(c.words.join(' '));
  return [...out];
}
export function fillRuleColumns(db) {
  const one = (sql, ...a) => Object.values(db.prepare(sql).get(...a) ?? { x: null })[0]; const fit = {}; const run = (sql, ...a) => db.prepare(sql).run(...a);
  for (const t of DERIVED) db.exec(`DELETE FROM ${t}`);
  // スクリプトの頭の 5 行
  { let ok = 0; let all = 0; const no = [];
    for (const c of q(db, "SELECT DISTINCT p.name, c.body FROM component p JOIN content_body c ON c.hash = p.hash JOIN skill_file f ON f.component = p.name JOIN skill s ON s.name = f.skill AND s.form <> 'そのほか' WHERE f.path GLOB 'scripts/*.mjs' AND f.path NOT GLOB 'scripts/*/*/*'")) {
      all++; const L = Buffer.from(c.body).toString('utf8').split('\n').slice(1, 6); const v = HEAD.map((h, i) => (L[i]?.startsWith(`// ${h}: `) ? L[i].slice(h.length + 5).trim() : null));
      if (v.every(Boolean)) { run('INSERT INTO component_head(component, purpose, args, reads, writes, exits) VALUES(?,?,?,?,?,?)', c.name, ...v); ok++; } else no.push(c.name);
    }
    fit['スクリプトの頭の 5 行'] = [ok, all, no.slice(0, 5)]; }
  // 中身を測った値(文字のファイルだけ)。行末の CR か、見えない文字を持つ中身は、CHECK が止めるので、入らない
  { let ok = 0; const bad = [];
    for (const c of q(db, 'SELECT hash, body FROM content_body')) {
      const b = Buffer.from(c.body); if (b.includes(0)) continue; const t = b.toString('utf8');
      try { run('INSERT INTO content_fact(hash, lines, has_toc, shebang, cr, hidden) VALUES(?,?,?,?,?,?)', c.hash, t.split('\n').length, +/^## 目次$/m.test(t), +t.startsWith('#!'), +/\r$/m.test(t), +HIDDEN.test(t)); ok++; } catch { bad.push(one('SELECT name FROM component WHERE hash = ?', c.hash)); }
    }
    fit['中身を測った値'] = [ok, ok + bad.length, bad.slice(0, 6)]; }
  // 使用するリファレンスのパスは、スキルの中か共通に、あるファイルだけ
  const lost = q(db, 'SELECT skill, path FROM skill_reference r WHERE EXISTS (SELECT 1 FROM sf_common_file) AND NOT EXISTS (SELECT 1 FROM sf_file_of f WHERE f.skill = r.skill AND f.path = r.path)'); if (lost.length) throw new Error(`使用するリファレンスのパスが、どこにもない: ${lost.map((x) => `${x.skill} ${x.path}`).join('、')}`);
  // リファレンスの章
  for (const c of q(db, "SELECT DISTINCT p.name, c.body FROM component p JOIN content_body c ON c.hash = p.hash JOIN sf_ref_component f ON f.component = p.name WHERE f.path GLOB 'references/*.md'")) {
    let i = 0; let code = false; const seen = new Set();
    for (const l of Buffer.from(c.body).toString('utf8').split('\n')) { if (/^(```|~~~)/.test(l)) code = !code; const title = plain(l.slice(3).trim()); if (!code && l.startsWith('## ') && !seen.has(title)) { seen.add(title); run('INSERT INTO reference_chapter(component, seq, title) VALUES(?,?,?)', c.name, ++i, title); } }
  }
  fit['リファレンスの章'] = [one("SELECT count(*) FROM skill_reference r JOIN skill_file f ON f.skill = r.skill AND f.path = r.path WHERE r.chapter GLOB 'なし*' OR EXISTS (SELECT 1 FROM reference_chapter c WHERE c.component = f.component AND c.title = r.chapter)"), one('SELECT count(*) FROM skill_reference')];
  // 文の中の step の並び(⟦番号⟧)を、1 行に 1 つの step にする
  const step = (sk, n) => one('SELECT target_step_key FROM ref WHERE skill = ? AND ref_no = ?', sk, +n); const marks = (t) => [...t.matchAll(/⟦(\d+)⟧/g)].map((m) => m[1]);
  const order = new Map(); const seqOf = (sk) => order.get(sk) ?? order.set(sk, q(db, 'SELECT step_key FROM step_number WHERE skill = ? ORDER BY phase_no, step_no', sk).map((r) => r.step_key)).get(sk);
  const range = (sk, t) => { const o = new Set(); const L = seqOf(sk);
    for (const m of t.matchAll(/⟦(\d+)⟧(?:\([^)]*\))? から ⟦(\d+)⟧|⟦(\d+)⟧/g)) { if (m[3]) { const s = step(sk, m[3]); if (s) o.add(s); } else { const a = L.indexOf(step(sk, m[1])); const b = L.indexOf(step(sk, m[2])); if (a >= 0 && b >= a) for (let i = a; i <= b; i++) o.add(L[i]); } }
    return [...o]; };
  { let ok = 0; let n = 0;
    for (const r of q(db, 'SELECT * FROM skill_artifact')) { n++; let good = 1;
      for (const [act, c] of [['作る', r.made_in], ['消す', r.removed_in]]) { const ss = range(r.skill, c); if (!ss.length) { if (!/^なし/.test(c)) good = 0; continue; } for (const s of ss) try { run('INSERT INTO artifact_step(skill, name, act, step_key) VALUES(?,?,?,?)', r.skill, r.name, act, s); } catch { good = 0; } }
      ok += good; }
    fit['中間成果物の行'] = [ok, n]; }
  // スクリプトを使う step。1 行が、スクリプトと、step と、引数の組。引数は、step の文のコマンドから取り出す。コマンドが 2 つあれば 2 行、1 つもなければ、引数が空の 1 行にする
  { let ok = 0; let n = 0; const rest = new Set(); const none = []; const cmds = new Map(); const reach = new Map(); const cmdsOf = (sk) => cmds.get(sk) ?? cmds.set(sk, stepCommands(db, sk)).get(sk); const reachOf = (sk) => reach.get(sk) ?? reach.set(sk, scriptReach(db, sk)).get(sk);
    for (const r of q(db, 'SELECT * FROM skill_script_note')) { n++; const t = r.steps ?? ''; const ss = r.steps == null && !r.short ? q(db, 'SELECT step_key FROM step_file_use WHERE skill = ? AND path = ?', r.skill, r.path).map((u) => u.step_key) : range(r.skill, t); // 列 steps が空の行は、step の文がファイルを指す step(ビュー step_file_use)を使う。書き出しが出す番号と同じになる
      if (ss.length) { for (const s of ss) { const A = scriptArgs(cmdsOf(r.skill).get(s) ?? [], r.path, reachOf(r.skill)); if (!A.length) none.push(`${r.skill} ${s} ${r.path}`); for (const a of A.length ? A : ['']) run('INSERT INTO script_use(skill, path, step_key, args) VALUES(?,?,?,?)', r.skill, r.path, s, a); } ok++; }
      else if (!t || /^なし|すべて/.test(t)) ok++; else rest.add(t); }
    fit['スクリプトを使う step'] = [ok, n, [...rest].slice(0, 4)]; fit['コマンドのない、スクリプトを使う step'] = [none.length, none.length, none.slice(0, 4)]; }
  { let ok = 0; let n = 0; const rest = new Set();
    for (const r of q(db, 'SELECT * FROM skill_reference')) { n++; const ss = range(r.skill, r.steps); if (ss.length) { for (const s of ss) run('INSERT INTO reference_use(skill, seq, step_key) VALUES(?,?,?)', r.skill, r.seq, s); ok++; } else if (/^すべて/.test(r.steps)) ok++; else rest.add(r.steps); }
    fit['リファレンスを読む step'] = [ok, n, [...rest].slice(0, 4)]; }
  // 繰り返し、やり直し、委任の step の、決まった行
  const txt = (sk, k) => q(db, "SELECT text FROM step_line_all WHERE skill = ? AND step_key = ? AND kind = '文'", sk, k).map((r) => r.text); const cnt = { 繰り返し: [0, 0, []], やり直し: [0, 0, []], 委任: [0, 0, []] };
  for (const s of q(db, "SELECT skill, step_key, kind FROM step WHERE kind IN ('繰り返し', 'やり直し', '委任')")) {
    const T = txt(s.skill, s.step_key); cnt[s.kind][1]++; db.exec('SAVEPOINT rule_row');
    try {
      if (s.kind === '繰り返し') {
        const l = T.find((x) => /いま処理している/.test(x) && /全件終わったら/.test(x)); if (!l) throw new Error('決まった行がない'); const item = l.match(/「(いま処理している[^」]*)」/)[1]; const m = l.match(/step ⟦(\d+)⟧(?: から (?:step )?⟦(\d+)⟧)? ?を行/);
        const z = l.match(/(?:が |は、?)?0 件(?:のとき|なら)[^。]*。|[12] 件以上(?:ある|あり|である)[^。]*。|0 件\([^)]*\)なら[^。]*。/); if (!z) throw new Error('0 件のときの動きがない');
        run('INSERT INTO step_loop(skill, step_key, item, first_step, last_step, zero_action, done_step) VALUES(?,?,?,?,?,?,?)', s.skill, s.step_key, item, step(s.skill, m[1]), step(s.skill, m[2] ?? m[1]), z[0], step(s.skill, l.match(/全件終わったら[^⟦]*⟦(\d+)⟧/)[1]));
      }
      if (s.kind === 'やり直し') {
        const e = T.find((x) => /^終わる条件: /.test(x)); const f = T.find((x) => /^直し方: /.test(x)); if (!e || !f) throw new Error('決まった 2 行がない');
        run('INSERT INTO step_retry(skill, step_key, end_state, end_step, fix) VALUES(?,?,?,?,?)', s.skill, s.step_key, e.slice(7).split('→')[0], step(s.skill, marks(e.slice(e.lastIndexOf('→')))[0]), f.slice(5));
        // 戻り先は、行の最後の「→」の後ろの step のうち、この step より前の step(1 つの行が、2 つの戻り先を持つことがある)
        const L = seqOf(s.skill); const here = L.indexOf(s.step_key); const backs = [...new Set(marks(f.slice(f.lastIndexOf('→'))).map((n) => step(s.skill, n)))].filter((b) => L.indexOf(b) >= 0 && L.indexOf(b) < here); if (!backs.length) throw new Error('前の step への戻り先がない');
        for (const b of backs) run('INSERT INTO step_retry_back(skill, step_key, back_step) VALUES(?,?,?)', s.skill, s.step_key, b);
      }
      if (s.kind === '委任') {
        const a = T.find((x) => /^委任できる条件: /.test(x)); if (!a) throw new Error('委任できる条件の行がない'); const need = (re, what) => { const m = a.match(re); if (!m) throw new Error(`${what}がない`); return m[1]; };
        run('INSERT INTO step_delegate(skill, step_key, prompt, return_form, why, model, parallel, minutes) VALUES(?,?,?,?,?,?,?,?)', s.skill, s.step_key, T.find((x) => /^指示文: /.test(x)).slice(5), T.find((x) => /^返す書式: /.test(x)).slice(6),
          need(/^委任できる条件: (.*?とき)。/, '委任できる条件'), need(/モデル: (親と同じモデル|軽いモデル|入力が指定したモデル)/, 'モデル'), +need(/同時に起動する数: [^0-9]*(\d+)/, '同時に起動する数'), +need(/時間の目安: [^0-9]*(\d+)/, '時間の目安'));
      }
      db.exec('RELEASE rule_row'); cnt[s.kind][0]++;
    } catch (e) { db.exec('ROLLBACK TO rule_row; RELEASE rule_row'); cnt[s.kind][2].push(`${s.skill}/${s.step_key}: ${e.message.slice(0, 60)}`); }
  }
  Object.assign(fit, cnt);
  { let ok = 0; let n = 0;
    for (const l of q(db, "SELECT skill, step_key, seq, text FROM step_line_all WHERE kind = '文' AND text LIKE '%中止する。理由:%'")) { n++; const m = l.text.match(/^(.*?)、?中止する。理由: (.+?)。ユーザーが次にすること: (.+?)。?$/); if (m && m[1].trim()) { run('INSERT INTO step_stop(skill, step_key, seq, cond, reason, next_action) VALUES(?,?,?,?,?,?)', l.skill, l.step_key, l.seq, m[1], m[2], m[3]); ok++; } }
    fit['中止の文'] = [ok, n]; }
  // URL を、文と部品の中身から集める(表 url_use は、作り直す)
  { const u = collectUrls(db); fit['URL'] = { ok: u.urls, all: u.urls, no: [] }; }
  return fit;
}

// 旧のスキルを取り込んだときに、スキルの文とファイルに書いてある事を、行だけを持つ 3 つの表(script_many、judge_question、step_result)に入れる。
// 書いていない物は、行を作らない(違反を探すビューに、そのまま出る)。形に合わない行と、制約が断る行も、入れない。入れた数を返す
// ファイルの頭の説明: 1 行目(#! の行を含む)から続く、注記の行の全部。行の数では切らない(共通の 確かめる.mjs は、理由の行が 13 行目にある)
const headNote = (t) => { const l = t.split('\n'); const n = l.findIndex((x) => x.trim() !== '' && !/^\s*(?:\/\/|--|#)/.test(x)); return l.slice(0, n < 0 ? l.length : n).join('\n'); };
const REASON_LINE = /^\s*(?:\/\/|--|#)\s*2 つ以上の step が使う理由:\s*(.+?)\s*$/m;
const QUESTION_LABEL = { 基準: 'base', 当たる例: 'hit', 当たらない例: 'miss', 境目の例: 'edge' };
// リファレンスの中の、問い、基準、当たる例、当たらない例、境目の例の組を読む。組は、「問い」の行で始まり、残りの 4 つの行を、次の「問い」の行か、次の章までに持つ
// 部品の中身は、ファイルの名前を参照記号(⟦file:パス⟧、⟦name:パス⟧)で持つ。章の名前は元の字で書かれるので、比べる前に戻す
export const plain = (s) => s.replace(/⟦file:([^⟧]*)⟧/g, '$1').replace(/⟦name:([^⟧]*)⟧/g, (m, p) => nameOf(p));
export function questionBlocks(text) {
  const out = []; let chapter = null; let code = false; let cur = null;
  for (const l of text.split('\n')) {
    if (/^(```|~~~)/.test(l)) code = !code; if (code) continue;
    if (l.startsWith('## ')) { chapter = l.slice(3).trim(); cur = null; continue; }
    const qm = /^\s*(?:[-*]\s+|#{3,6}\s+)?\**問い[^::]{0,12}?\**[::]\s*(.+?)\s*$/.exec(l);
    if (qm) { cur = { chapter, question: qm[1].replace(/^\*+|\*+$/g, '').trim() }; out.push(cur); continue; }
    const m = /^\s*(?:[-*]\s+)?\**(基準|当たる例|当たらない例|境目の例)\**[::]\s*(.+?)\s*$/.exec(l);
    if (m && cur && !cur[QUESTION_LABEL[m[1]]]) cur[QUESTION_LABEL[m[1]]] = m[2];
  }
  return out.filter((x) => x.question && x.base && x.hit && x.miss && x.edge);
}
export function readDeclaredRows(db) {
  const got = { script_many: 0, judge_question: 0, step_result: 0 }; const body = (skill, p) => { const r = db.prepare('SELECT c.body FROM sf_file_of f JOIN content_body c ON c.hash = f.hash WHERE f.skill = ? AND f.path = ? AND f.hash IS NOT NULL ORDER BY f.common LIMIT 1').get(skill, p); return r ? plain(Buffer.from(r.body).toString('utf8')) : null; };
  const tryRun = (sql, ...a) => { try { return Number(db.prepare(sql).run(...a).changes); } catch { return 0; } };
  // 1. 2 つ以上の step が使う理由: スクリプトの頭の 12 行の中の「2 つ以上の step が使う理由: <決めた 5 つの語のどれか>」の行
  for (const u of q(db, 'SELECT u.skill, u.path FROM script_use u WHERE NOT EXISTS (SELECT 1 FROM script_many m WHERE m.skill = u.skill AND m.path = u.path) GROUP BY u.skill, u.path HAVING count(DISTINCT u.step_key) > 1')) {
    const t = body(u.skill, u.path); const m = t && REASON_LINE.exec(headNote(t)); if (m) got.script_many += tryRun('INSERT INTO script_many(skill, path, why) VALUES(?,?,?)', u.skill, u.path, m[1]);
  }
  const AI = "s.kind = 'AI' AND s.name <> '依頼を読み取る'";
  // 2. 判断の問い: AI の step が使うリファレンスの章(表 reference_use)の中の、問いの組。章が「なし」で始まる行は、そのファイルの全部の組
  // 問いの行を行のファイルに書いた step は、行のファイルの行だけを使う(その step が答えない問いが、リファレンスの同じ章にあるとき)
  const written = new Set(readRows(db).rows.filter((r) => r.table === 'judge_question').map((r) => `${r.row.skill}\t${r.row.step_key}`));
  for (const r of q(db, `SELECT r.skill, r.path, r.chapter, u.step_key FROM skill_reference r JOIN reference_use u ON u.skill = r.skill AND u.seq = r.seq JOIN step s ON s.skill = u.skill AND s.step_key = u.step_key WHERE ${AI} AND r.path GLOB '*.md' AND NOT EXISTS (SELECT 1 FROM judge_question j WHERE j.skill = u.skill AND j.step_key = u.step_key) ORDER BY r.skill, u.step_key, r.seq`)) {
    if (written.has(`${r.skill}\t${r.step_key}`)) continue;
    const t = body(r.skill, r.path); if (!t) continue;
    for (const b of questionBlocks(t).filter((x) => /^なし/.test(r.chapter) || x.chapter === r.chapter)) {
      const seq = db.prepare('SELECT coalesce(max(seq), 0) + 1 AS n FROM judge_question WHERE skill = ? AND step_key = ?').get(r.skill, r.step_key).n;
      if (!db.prepare('SELECT 1 FROM judge_question WHERE skill = ? AND step_key = ? AND question = ?').get(r.skill, r.step_key, b.question)) got.judge_question += tryRun('INSERT INTO judge_question(skill, step_key, seq, question, base, hit, miss, edge) VALUES(?,?,?,?,?,?,?,?)', r.skill, r.step_key, seq, b.question, b.base, b.hit, b.miss, b.edge);
    }
  }
  // 3. 結果の形: AI の step の文の行「中間成果物「<名前>」の形: 形のファイル `<パス>` に合わせて書き、スクリプト `<パス>` で確かめる。」
  const pathOf = (skill, x) => { const m = /^⟦(\d+)⟧$/.exec(x); if (m) return db.prepare('SELECT coalesce(target_path, target_common_path) p FROM ref WHERE skill = ? AND ref_no = ?').get(skill, Number(m[1]))?.p ?? null; return x.replace(/^.*共通\//, '').replace(/^.*?((?:scripts|references)\/)/, '$1'); };
  for (const l of q(db, `SELECT l.skill, l.step_key, l.text FROM step_line_all l JOIN step s ON s.skill = l.skill AND s.step_key = l.step_key WHERE ${AI} AND l.kind = '文' AND l.text GLOB '中間成果物「*」の形: *' AND NOT EXISTS (SELECT 1 FROM step_result r WHERE r.skill = l.skill AND r.step_key = l.step_key) ORDER BY l.skill, l.step_key, l.seq`)) {
    const m = /^中間成果物「(.+?)」の形: 形のファイル `(.+?)` に合わせて書き、スクリプト `(.+?)` で確かめる。$/.exec(l.text.trim()); if (!m) continue;
    const schema = pathOf(l.skill, m[2]); const check = pathOf(l.skill, m[3]);
    // 中間成果物の名前、形のファイル、スクリプトの 3 つが、そのスキルに実際にある行だけを入れる(ない物を指す行は、読み直し中の記録を消すときに、外部キーが断る)
    if (schema && check && db.prepare('SELECT 1 FROM skill_artifact WHERE skill = ? AND name = ?').get(l.skill, m[1]) && db.prepare('SELECT 1 FROM sf_file_of WHERE skill = ? AND path = ? AND hash IS NOT NULL').get(l.skill, schema) && db.prepare('SELECT 1 FROM sf_file_of WHERE skill = ? AND path = ? AND hash IS NOT NULL').get(l.skill, check)) got.step_result += tryRun('INSERT INTO step_result(skill, step_key, artifact, schema_path, check_path) VALUES(?,?,?,?,?)', l.skill, l.step_key, m[1], schema, check);
  }
  return got;
}
