// 目的: 全スキルで同じ step の中身を、共通の表にまとめる(foldSteps)。直しの前には、元の表に戻す(unfoldSteps)。
// 文の一部だけが違う行は、共通の文に ⟦値の名前⟧ を置き、step ごとの値を common_step_param に 1 行ずつ持つ。
// 値は、登録済みの行だけを指す。種類は、名前の頭の語で決まる: ツール(表 tool)、物(開始時の入力、中間成果物、受け渡す値の名前)、置き場(中間成果物の置き場)、項目(物の並び)、問い(聞く step の質問の文と選択肢の文。表 step_ask)、番号(数字)。
// 登録のない語が違う step は、まとめない。コマンドの名前、スクリプトの名前、終了コード、進む先の種類、推奨の選択肢、行の並びが違う step も、まとめない。
// まとめ方は 2 段。1 段目は、名前と置き場所と地の文が同じ step。2 段目は、1 段目の組と残りの step のうち、表 step_same が同じ動作と決めた組で、違う所が全部上の変数になる step(名前と置き場所は、表 step が step ごとに持つので、違ってよい)。同じスキルの中の 2 つの step も、同じ共通の step を使う。
// 雛形が持つ step(雛形のstep.json)は、使うスキルが 1 本もなくても、共通の表に入れる。そのため、最初の 1 本も、同じ step を持てば、共通の step を使う。
import { createHash } from 'node:crypto'; import fs from 'node:fs';

const TABLES = ['line', 'route', 'question', 'choice'];
// 問いにできる欄(表 step_route、step_question、step_choice の順)と、問いの種類
const ASK_PARTS = [{}, { text: '質問の文' }, { name: '選択肢の名前', action_note: '答えの入れ方', reason: '理由', next_action: '次にすること' }];
const MARK = /⟦\d+⟧/g;
// 雛形が持つ step。文は、番号の参照記号を ⟦#⟧、フォルダの名前を ⟦フォルダ名⟧ にした形で持つ
export const SEEDS = JSON.parse(fs.readFileSync(new URL('./雛形のstep.json', import.meta.url), 'utf8'));
// 文の本体の行(番号の参照記号の中は空にした形)。まとめる前の行が指しているので、必ずある
const textId = (db, text) => {
  const body = text.replace(MARK, '⟦⟧'); const find = () => db.prepare('SELECT id FROM text_body WHERE body = ?').get(body);
  if (!find()) db.prepare('INSERT INTO text_body (body) VALUES (?)').run(body); // ⟦値の名前⟧ を置いた共通の文
  return find().id;
};
// 文を、変わらない部分と、値の候補に分ける。偶数番目が変わらない部分、奇数番目が候補
function split(text, isCode, tools) {
  const out = ['']; const lit = (t) => { out[out.length - 1] += t; }; const val = (t) => { out.push(t, ''); };
  // 地の文のツールの名前。長い名前を先に当てる
  const toolRe = new RegExp(`(?<![A-Za-z0-9@/._-])(${[...tools].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![A-Za-z0-9/_-]|\\.[A-Za-z])`);
  const prose = (t) => (tools.size ? t.split(toolRe) : [t]).forEach((x, i) => (i % 2 ? val(x) : lit(x)));
  const code = (span) => span.split(/(⟦[^⟧]*⟧|[\s/"'=:;|()]+)/).forEach((t, i, a) => {
    if (i % 2 || !t || (i === 0 && /\s/.test(span)) || /\.(mjs|cjs|js|py|sh)$/.test(t) || t.startsWith('-') || (a[i - 2] === 'install' && !tools.has(t))) lit(t); else val(t); // install の相手は、ツールの名前でなければ動きの違いにする
  });
  if (isCode) { code(text); return out; }
  text.split(/(`[^`]*`|「[^「」⟦⟧`]+」|⟦[^⟧]*⟧|\d+)/).forEach((t, i) => {
    if (!(i % 2)) prose(t); else if (t.startsWith('⟦')) lit(t);
    else if (t.startsWith('`')) { lit('`'); code(t.slice(1, -1)); lit('`'); }
    else if (t.startsWith('「')) { lit('「'); const m = /^(\d+)(\. )(.+)$/.exec(t.slice(1, -1)); if (m) { val(m[1]); lit(m[2]); val(m[3]); } else val(t.slice(1, -1)); lit('」'); }
    else val(t);
  });
  return out;
}
// スキルの名前とフォルダの名前は、表 skill の列から入れるので、値の行を持たない
function builtin(text, skill) {
  let t = text;
  if (skill.title) t = t.replaceAll(skill.title, '⟦スキル名⟧');
  return t.replace(new RegExp(`(?<![a-z0-9-])${skill.name}(?![a-z0-9]|-[a-z0-9])`, 'g'), '⟦フォルダ名⟧');
}
// ---- 2 段目の分け方。違ってよい所を、変数の候補として切り出す ----
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// スキルの、登録済みの物の名前(列ごと)と、中間成果物の置き場(1 つのパスだけの物)
function registry(db) {
  const out = new Map(); const of = (k) => { if (!out.has(k)) out.set(k, { names: new Map(), places: new Map() }); return out.get(k); };
  for (const [col, t] of [['made', 'step_value'], ['artifact', 'skill_artifact'], ['input', 'skill_input']]) for (const r of q(db, `SELECT skill, name FROM ${t}`)) of(r.skill).names.set(r.name, col); // 同じ名前は、入力、中間成果物、受け渡す値の順に選ぶ
  for (const r of q(db, "SELECT skill, name, place FROM skill_artifact WHERE place GLOB '`*`' AND instr(place, '⟦') = 0")) { const p = r.place.slice(1, -1); if (!p.includes('`')) of(r.skill).places.set(p, r.name); }
  for (const r of out.values()) { const alt = (m) => [...m.keys()].sort((a, b) => b.length - a.length).map(esc).join('|'); const n = alt(r.names); const p = alt(r.places);
    r.list = n && new RegExp(`^(?:${n})(?:、(?:${n}))*$`); r.run = n && new RegExp(`((?<=[(、])(?:${n})(?:、(?:${n}))*(?=[)を]))`); r.one = n && new RegExp(`^(${n})(?:、|$)`); r.place = p && new RegExp(`(${p})(?=["'\\s\`]|$)`); }
  return out;
}
const itemsOf = (reg, text) => { const out = []; let t = text; while (t) { const m = reg.one.exec(t); if (!m) return null; out.push(m[1]); t = t.slice(m[0].length); } return out; };
// 1 つの文を、変わらない部分(偶数番目)と候補(奇数番目)に分ける。ask が真の文は、文の全体が 1 つの問い
function splitWide(text, isCode, tools, reg, ask) {
  const m = /^質問の文: (.+)$/s.exec(text); if (ask && isCode) return ['', text, '']; if (ask && m) return ['質問の文: ', m[1], ''];
  const out = ['']; const add = (parts) => parts.forEach((t, i) => { if (i % 2) out.push(t, ''); else out[out.length - 1] += t; });
  const cut = (parts, re) => (re ? parts.flatMap((t, i) => (i % 2 ? [t] : t.split(re))) : parts);
  for (const [i, t] of text.split(/(`[^`]*`)/).entries()) {
    if (i % 2 || isCode) { // コードの中: 置き場のパスを先に切り、残りを、元の分け方で分ける。<名前> は、括弧を残して中だけを候補にする
      const span = i % 2 ? t.slice(1, -1) : t; if (i % 2) add(['`']);
      cut([span], reg.place).forEach((x, k) => { if (k % 2) add(['', x, '']); else split(x, true, tools).forEach((y, n) => { const w = n % 2 ? /^<(.+)>$/s.exec(y) : null; add(w ? ['<', w[1], '>'] : n % 2 ? ['', y, ''] : [y]); }); });
      if (i % 2) add(['`']);
    } else cut([t], reg.run).forEach((x, k) => add(k % 2 ? ['', x, ''] : split(x, false, tools)));
  }
  return out;
}
// 候補の値の組が、どの種類の変数になるか。ならないときは null
function kindOf(vs, group, tools) {
  if (vs.every((v) => tools.has(v))) return 'ツール'; if (vs.every((v) => /^\d+$/.test(v))) return '番号';
  const regs = group.map((s) => s.reg); if (regs.some((r) => !r)) return null; // 雛形だけの組は、スキルの物を指せない
  if (vs.every((v, i) => regs[i].names.has(v))) return '物'; if (vs.every((v, i) => regs[i].places.has(v))) return '置き場'; if (vs.every((v, i) => regs[i].list && regs[i].list.test(v) && itemsOf(regs[i], v))) return '項目';
  return null;
}
// 組の中で、変数にならない違いを持つ所の値で、組を分ける。残る違いは、全部が変数になる
function refine(group, tools) {
  if (group.length < 2) return group[0]?.seed ? [group] : [];
  const fixed = [];
  group[0].parts.forEach((p, l) => p?.forEach((_, i) => { if (!(i % 2)) return; const vs = group.map((s) => s.parts[l][i]); if (vs.every((v) => v === vs[0]) || group[0].asks?.[l]?.has(i)) return; if (!kindOf(vs, group, tools)) fixed.push([l, i]); }));
  if (!fixed.length) return [group];
  const parts = [...Map.groupBy(group, (s) => JSON.stringify(fixed.map(([l, i]) => s.parts[l][i]))).values()];
  return parts.flatMap((g) => refine(g, tools));
}
// まとめる step の組の本文の行から、共通の文と、step ごとの値を作る
function template(g, tools, name) {
  const texts = g[0].rows[0].map((r0, p) => {
    if (r0.text == null) return null;
    const parts = g.map((s) => s.parts[p]);
    return parts[0].map((t, i) => {
      if (!(i % 2)) return t;
      const vs = parts.map((x) => x[i]); if (vs.every((v) => v === vs[0])) return vs[0];
      return `⟦${name(vs, g[0].asks?.[p]?.has(i) ? '問い' : kindOf(vs, g, tools), '質問の文')}⟧`;
    }).join('');
  });
  return texts;
}
const q = (db, s, ...a) => db.prepare(s).all(...a);
const put = (db, t, o) => { const k = Object.keys(o); db.prepare(`INSERT INTO ${t} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((n) => o[n])); };
// 中身を移すだけで、文は変えないので、移す間は 4 表のトリガーを外し、同じ区切り(SAVEPOINT)の中で、同じ定義で戻す(取り込み中の記録は、新のスキルがある DB では入れられない)
function quiet(db, fn) {
  db.exec('SAVEPOINT fold_steps');
  try {
    const triggers = q(db, "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND (tbl_name IN ('step_line', 'step_route', 'step_question', 'step_choice') OR name GLOB 'ng_common_*') AND name NOT GLOB '*_intern_*' AND name NOT GLOB '*_orphan_*' AND name NOT GLOB '*_text_null' ORDER BY rowid");
    for (const t of triggers) db.exec(`DROP TRIGGER ${t.name}`);
    fn(); for (const t of triggers) db.exec(t.sql); db.exec('RELEASE fold_steps');
  } catch (e) { db.exec('ROLLBACK TO fold_steps; RELEASE fold_steps'); throw e; }
}
// 子の行から順に、自分で消す。作り直し(rebuild)は、外部キーを止めた接続で動くので、親を消しても、子の行が連れて消えない
const clear = (db, tables) => { for (const t of tables) db.exec(`DELETE FROM ${t}`); };
function expand(db) {
  for (const t of TABLES) db.exec(`CREATE TEMP TABLE x_${t} AS SELECT v.* FROM step_${t}_all v WHERE EXISTS (SELECT 1 FROM step_common k WHERE k.skill = v.skill AND k.step_key = v.step_key)`);
  for (const t of TABLES) { const cols = q(db, `SELECT name FROM pragma_table_info('x_${t}')`).map((r) => r.name).join(','); db.exec(`INSERT INTO step_${t} (${cols}) SELECT ${cols} FROM temp.x_${t}; DROP TABLE temp.x_${t}`); }
  clear(db, ['common_step_ref', 'common_step_target', 'common_step_value', 'common_step_text', 'common_step_item', 'common_step_param', 'step_ask', 'step_common_need', 'step_common']);
}
export function unfoldSteps(db) { quiet(db, () => expand(db)); }

export function foldSteps(db) {
  quiet(db, () => {
    expand(db); clear(db, ['common_step_choice', 'common_step_question', 'common_step_route', 'common_step_line', 'common_step']);
    const rows = {}; for (const t of TABLES) rows[t] = Map.groupBy(q(db, `SELECT * FROM ${t === 'line' ? 'step_line_own' : `step_${t}`} ORDER BY skill, step_key, ${t === 'line' ? 'seq' : t === 'route' ? 'line_seq, item_seq' : 'line_seq'}`), (r) => `${r.skill}\n${r.step_key}`);
    const steps = q(db, 'SELECT s.skill, s.step_key, s.name, s.kind, s.place, w.action, coalesce(t.same_as, t.target) AS target FROM step s LEFT JOIN step_work w ON w.skill = s.skill AND w.step_key = s.step_key LEFT JOIN target_word t ON t.target = w.target ORDER BY s.skill, s.step_key').map((s) => ({ ...s, rows: TABLES.map((t) => rows[t].get(`${s.skill}\n${s.step_key}`) ?? []) }));
    const at = (r) => [r.seq ?? r.line_seq, r.item_seq ?? 0];
    const skills = new Map(q(db, 'SELECT name, title FROM skill').map((k) => [k.name, k]));
    const tools = new Set(q(db, 'SELECT name FROM tool').map((t) => t.name));
    const masked = (v) => (typeof v === 'string' ? v.replace(MARK, '⟦#⟧') : v);
    for (const s of steps) s.parts = s.rows[0].map((r) => (r.text == null ? null : split(masked(builtin(r.text, skills.get(s.skill))), r.kind === 'コード', tools)));
    // 雛形の step は、スキルを持たない 1 つとして、組に加える。列の並びは、DB の表に合わせる
    const colsOf = (t) => q(db, 'SELECT name FROM pragma_table_info(?)', t === 'line' ? 'step_line_own' : `step_${t}`).map((r) => r.name); const cols = TABLES.map(colsOf);
    const seeds = SEEDS.map((x) => ({ seed: true, name: x.名前, kind: x.種類, place: x.置き場所, rows: TABLES.map((t, i) => x[t].map((r) => Object.fromEntries(cols[i].map((c) => [c, r[c] ?? null])))) }));
    for (const s of seeds) s.parts = s.rows[0].map((r) => (r.text == null ? null : split(r.text, r.kind === 'コード', tools)));
    // 同じ組 = 名前、種類、置き場所、行の並び、行き先と質問と選択肢、文の「値の候補でない部分」が、全部同じ
    const shape = (s) => JSON.stringify([s.name, s.kind, s.place,
      s.rows[0].map((r, p) => [r.seq, r.kind, r.lang, s.parts[p]?.filter((_, i) => !(i % 2)), s.parts[p]?.length]),
      s.rows.slice(1).map((a) => a.map(({ skill, step_key, target_step_key, ...c }) => Object.values(c).map(masked)))]);
    const regs = registry(db); for (const s of steps) s.reg = regs.get(s.skill) ?? { names: new Map(), places: new Map() };
    const first = [...Map.groupBy([...steps.filter((s) => s.rows[0].length), ...seeds], shape).values()].flatMap((g) => { const m = refine(g, tools); const inn = new Set(m.flat()); return [...m, ...g.filter((s) => !inn.has(s)).map((s) => [s])]; });
    // 2 段目。1 段目の組を割らずに、変数だけが違う組と step を、1 つにする
    for (const s of steps) {
      if (!s.rows[0].length || !s.action || s.action === '当たる語なし') continue; const asking = s.kind === 'ユーザー確認' || s.action === '値を聞く' || s.action === '許可を聞く'; const asks = []; let head = false;
      const parts = s.rows[0].map((r, p) => { if (r.text == null) return null; const t = masked(builtin(r.text, skills.get(s.skill))); const code = r.kind === 'コード'; const ask = asking && !t.includes('⟦') && (code ? head : /^質問の文: ./.test(t)); if (!code) head = /^質問の文[((]/.test(t); if (ask) asks[p] = new Set([1]); return splitWide(t, code, tools, s.reg, ask); });
      s.wide = { parts, asks, key: JSON.stringify([s.kind, s.action, s.target,
        s.rows[0].map((r, p) => [r.seq, r.kind, r.lang, parts[p]?.filter((_, i) => !(i % 2)), parts[p]?.length, Boolean(asks[p])]),
        s.rows.slice(1).map((a, i) => a.map(({ skill, step_key, target_step_key, ...c }) => Object.entries(c).map(([k, v]) => (asking && ASK_PARTS[i][k] && v !== null ? '⟦問い⟧' : masked(v)))))]) };
    }
    const keyOf = (g) => { const own = g.filter((s) => !s.seed); const k = own[0]?.wide?.key; return k && own.every((s) => s.wide?.key === k) ? k : null; };
    // 同じ動作と決めた組(表 step_same)でつながる 1 段目の組どうしだけを比べる
    const at1 = new Map(first.flatMap((g) => g.filter((s) => !s.seed).map((s) => [`${s.skill}\n${s.step_key}`, g]))); const root = new Map(first.map((g) => [g, g])); const top = (g) => { let r = g; while (root.get(r) !== r) r = root.get(r); return r; };
    for (const r of q(db, 'SELECT * FROM step_same ORDER BY 1, 2, 3, 4')) { const [a, b] = [at1.get(`${r.skill}\n${r.step_key}`), at1.get(`${r.other_skill}\n${r.other_step_key}`)]; if (a && b) root.set(top(a), top(b)); }
    const groups = []; const taken = new Set();
    for (const linked of Map.groupBy(first, top).values()) for (const [key, list] of Map.groupBy(linked, keyOf)) {
      if (!key || list.length < 2) continue; const all = list.flat().filter((s) => !s.seed).map((s) => ({ s, reg: s.reg, parts: s.wide.parts, asks: s.wide.asks }));
      for (const m of refine(all, tools)) { const inn = new Set(m.map((x) => x.s)); const whole = list.filter((g) => g.every((s) => s.seed || inn.has(s))); if (whole.length < 2) continue;
        whole.forEach((g) => taken.add(g)); const g = whole.flat().sort((x, y) => Boolean(x.seed) - Boolean(y.seed)); groups.push({ g, wide: true });
        for (const s of g) { const o = s.seed ? g[0] : s; s.parts = o.wide.parts; s.asks = o.wide.asks; s.reg = o.reg; } }
    }
    groups.push(...first.filter((g) => !taken.has(g)).map((g) => ({ g })));
    for (const { g, wide: w } of groups) {
      if (!g.some((s) => s.seed) && g.length < 2) continue;
      // 変数の名前と値。同じ値の組は、同じ名前を使う
      const params = g.map(() => new Map()); const asked = g.map(() => []); const names = new Map();
      const name = (vs, kind, part) => { if (!kind) throw new Error(`変数にならない違いがある: ${vs[0]}`); const id = JSON.stringify([kind, vs, part && kind === '問い' ? part : '']); if (!names.has(id)) { const n = `${kind}${names.size + 1}`; names.set(id, n); vs.forEach((v, i) => { params[i].set(n, v); if (kind === '問い') asked[i].push({ n, part, text: v }); }); } return names.get(id); };
      const texts = template(g, tools, name);
      const common = TABLES.map((t, i) => g[0].rows[i].map((r0, p) => {
        const { skill, step_key, ...c } = r0;
        for (const col of Object.keys(c)) { if (t === 'line' && col === 'text') { c[col] = texts[p]; continue; } const vs = g.map((s) => s.rows[i][p][col]); if (w && ASK_PARTS[i - 1]?.[col] && vs[0] !== null && !vs.every((v) => masked(v) === masked(vs[0]))) { c[col] = `⟦${name(vs, '問い', ASK_PARTS[i - 1][col])}⟧`; continue; } const same = vs.every((v) => (col === 'target_step_key' ? v === vs[0] : masked(v) === masked(vs[0]))); c[col] = !same || col === 'target_step_key' ? null : masked(c[col]); }
        return c;
      }));
      const key = 'c-' + createHash('sha256').update(JSON.stringify([g[0].name, g[0].kind, g[0].place, common])).digest('hex').slice(0, 12);
      put(db, 'common_step', { common_key: key, name: g[0].name, kind: g[0].kind, place: g[0].place });
      TABLES.forEach((t, i) => common[i].forEach((c) => { const { text, ...rest } = c; put(db, `common_step_${t}`, t === 'line' ? { common_key: key, ...rest, text_id: text == null ? null : textId(db, text.replaceAll('⟦#⟧', '⟦⟧')) } : { common_key: key, ...c }); }));
      for (const [gi, s] of g.entries()) {
        if (s.seed) continue;
        put(db, 'step_common', { skill: s.skill, step_key: s.step_key, common_key: key });
        const own = { skill: s.skill, step_key: s.step_key }; asked[gi].forEach((a, k) => put(db, 'step_ask', { ...own, seq: k + 1, part: a.part, text: a.text }));
        for (const [name, value] of params[gi]) {
          const kind = name.replace(/\d+$/, ''); const col = (v) => s.reg.names.get(v); if (kind === '項目') db.exec('PRAGMA defer_foreign_keys = ON');
          put(db, 'common_step_param', { ...own, name, ...({ ツール: () => ({ tool: value }), 番号: () => ({ value }), 物: () => ({ [col(value)]: value }), 置き場: () => ({ place_of: s.reg.places.get(value) }), 問い: () => ({ ask: asked[gi].findIndex((a) => a.n === name) + 1 }), 項目: () => ({ item: 1 }) })[kind]() });
          if (kind === '項目') itemsOf(s.reg, value).forEach((v, k) => put(db, 'common_step_item', { ...own, name, seq: k + 1, [col(v)]: v }));
        }
        TABLES.forEach((t, i) => s.rows[i].forEach((r, p) => {
          const [line_seq, item_seq] = at(r); const id = { skill: s.skill, step_key: s.step_key, tbl: t, line_seq, item_seq };
          if (t === 'line' && r.text != null) {
            const marks = (r.text.match(MARK) ?? []).map((m) => Number(m.slice(1, -1)));
            if (marks.length) put(db, 'common_step_text', { skill: s.skill, step_key: s.step_key, line_seq, marks: JSON.stringify(marks) });
          }
          for (const [col, v] of Object.entries(r)) {
            if (t === 'line' && col === 'text') continue;
            if (col === 'skill' || col === 'step_key' || v === null) continue;
            if (col === 'target_step_key') put(db, 'common_step_target', { ...id, target_step_key: v });
            else if (common[i][p][col] === null) put(db, 'common_step_value', { ...id, col, value: v });
            else if (typeof common[i][p][col] === 'string' && common[i][p][col].startsWith('⟦問い')) continue;
            else (typeof v === 'string' ? v.match(MARK) ?? [] : []).forEach((mark, n) => put(db, 'common_step_ref', { ...id, col, n, mark }));
          }
        }));
        for (const t of ['choice', 'question', 'route', 'line']) db.prepare(`DELETE FROM step_${t} WHERE skill = ? AND step_key = ?`).run(s.skill, s.step_key);
      }
    }
  });
}
