// 目的: 文の意味を確かめるスキルと、その指摘で行を直すスキルが、登録する.mjs から呼ぶ部品。DB の文を観点ごとに出す、指摘を受け取りの処理に渡す、残る指摘を行と定型文の候補と一緒に出す、直しの JSON を作る、の 4 つ
// 引数: なし(部品)。登録する.mjs が、--観点の文、--点検を渡す、--残る指摘、--直しを作る を付けて呼ぶ
// 読むもの: 置き場の DB(読むだけ)、AI が書いた記入の JSON。書くもの: 呼び出し側が渡したフォルダの JSON。DB に書くのは、今ある受け取りの処理(登録.mjs の receive)と、入口の直しだけ
// 終了コード: 0 は書いたか、受け取った。1 は、記入が形か DB の中身と違う(外れの行を全部出す)。2 は引数の誤り。5 は、直しの記入に「決まらない」がある(直しの JSON を書かない)
import { openForms } from '../確かめ/文の形.mjs';
import fs from 'node:fs'; import path from 'node:path';
import '../確かめ/文の表.mjs'; import { formOf, hook, shapeOf, split, typedOps, useForms } from '../確かめ/型.mjs'; import { MissingTool, symbolizer } from '../確かめ/lib.mjs';
import { TEXT_COLS } from './文を調べる.mjs'; import { dbFile } from './設定.mjs';
const VIEWS = ['要らない文', '安全', '見た目']; const q = (db, s, ...a) => db.prepare(s).all(...a); const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
class Bad extends Error { code = 1; next = '理由の行のとおりに直してから、もう一度実行する。'; } const bad = (rows) => { throw new Bad([].concat(rows).join('\n')); };
const put = (dir, name, v) => { fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, name); fs.writeFileSync(f, JSON.stringify(v, null, 1) + '\n'); return f; };
const open = (home) => { const f = dbFile(home); if (!fs.existsSync(f)) bad(`置き場に DB がない: ${f}`); return openForms(f, { readOnly: true }); };
// 入口の直し「文を直す」で直せる列だけに、直す所(where と column)を付ける。ほかの列の文は、読むだけの文として出す
const FIXABLE = { skill: ['name'], skill_bullet: ['section', 'seq'], skill_text: ['section', 'seq'], skill_input: ['seq'], skill_output: ['seq'], step_line: ['step_key', 'seq'] };
const READ = (t) => (t === 'step_line' ? 'step_line_all' : ['skill_bullet', 'skill_text'].includes(t) ? `${t}_v` : t === 'step_question' || t === 'step_choice' ? `${t}_all` : t);
const have = (db, skill) => q(db, 'SELECT content_hash h, version v FROM skill_current WHERE skill = ?', skill)[0] ?? bad(`スキルの版が DB にない: ${skill}`);
// スキルの文の行の全部。引用は DB の字(番号の参照記号のまま)、今の文は、入口の直しの欄 before に書く字(名札の参照記号)
function rowsOf(db, skill) {
  const sym = symbolizer(db, skill); const no = new Map(q(db, 'SELECT step_key k, phase_no p, step_no s FROM step_number WHERE skill = ?', skill).map((r) => [r.k, `${r.p}-${r.s}`])); const out = [];
  for (const [t, c] of TEXT_COLS) { const cols = new Set(q(db, 'SELECT name FROM pragma_table_info(?)', t).map((x) => x.name)); if (t !== 'skill' && !cols.has('skill')) continue;
    for (const r of q(db, `SELECT * FROM ${READ(t)} WHERE ${t === 'skill' ? 'name' : 'skill'} = ?`, skill)) { if (r[c] == null || r[c] === '') continue; const keys = FIXABLE[t]; const where = keys && Object.fromEntries(keys.filter((k) => k !== 'name').map((k) => [k, r[k]]));
      out.push({ 番号: out.length + 1, 表: t, 列: c, step: no.get(r.step_key) ?? null, 直す所: where ?? null, 引用のもと: String(r[c]), 今の文: sym(String(r[c])) }); } }
  return out;
}
const filesOf = (db, skill) => q(db, "SELECT path p FROM skill_file WHERE skill = ? ORDER BY path", skill).map((r) => r.p);
const fits = { 要らない文: (p) => /\.(md|json|sql|txt)$/.test(p) && !/(^|\/)tests\//.test(p), 安全: (p) => /\.(mjs|js|sql|sh|json)$/.test(p), 見た目: (p) => /\.(html|css|svg|js)$/.test(p) };
export function writeViews(home, skill, dir) {
  const db = open(home); try { const at = have(db, skill); const rows = rowsOf(db, skill); const files = filesOf(db, skill);
    const f = put(dir, '観点の文.json', { スキル: skill, 版: at.v, 中身の値: at.h, 観点: VIEWS.map((v) => ({ 名前: v, 条件: q(db, "SELECT id 番号, rule 規約, cond 問い FROM must_check WHERE how = 'AI の指摘' AND view_name = ? ORDER BY id", v).map((r) => ({ ...r })), 書き出しのファイル: files.filter(fits[v]) })), 文: rows.map((r) => ({ 番号: r.番号, 表: r.表, 列: r.列, step: r.step, 文: r.引用のもと })) });
    return `${skill} の版 ${at.v} の文 ${rows.length} 行と、${VIEWS.length} つの観点の条件を書いた: ${f}`; } finally { db.close(); }
}
// 記入: { 見た条件: [番号], 読んだファイル: [パス], 指摘: [{ 条件, 文, 引用, 指摘 }] }。文は、文の番号。スキルの名前と中身の値は、観点の文のファイルから入れる(AI に書かせない)
export function reviewRecord(dir, reader = '文の意味を確かめるスキル') {
  const o = read(path.join(dir, '観点の文.json')); const views = o.観点; const j = read(path.join(dir, '点検の記入.json')); const ids = new Set(views.flatMap((v) => v.条件.map((c) => c.番号))); const text = new Map(o.文.map((r) => [r.番号, r.文])); const paths = new Set(views.flatMap((v) => v.書き出しのファイル)); const e = [];
  j.見た条件.forEach((n, i) => { if (!ids.has(n)) e.push(`見た条件[${i}]: 条件の番号 ${n} が、観点の文のファイルにない`); }); j.読んだファイル.forEach((p, i) => { if (!paths.has(p)) e.push(`読んだファイル[${i}]: ${p} が、書き出しのファイルの一覧にない`); });
  j.指摘.forEach((f, i) => { if (!j.見た条件.includes(f.条件)) e.push(`指摘[${i}].条件: ${f.条件} が、見た条件にない`); if (!text.has(f.文)) e.push(`指摘[${i}].文: 文の番号 ${f.文} がない`); else if (!text.get(f.文).includes(f.引用)) e.push(`指摘[${i}].引用: 文 ${f.文} の中に、この字の並びがない。文を 1 字も変えずに写す`); });
  if (e.length) bad(e); return { skill: o.スキル, content_hash: o.中身の値, reader, 見た番号: j.見た条件, 読んだファイル: j.読んだファイル, 指摘: j.指摘.map((f) => ({ item: f.条件, quote: f.引用, note: f.指摘 })) };
}
// 残る指摘(ビュー ai_finding_open)と、引用した文を持つ行、近い定型文。文ごとに、定型文の番号と形を 3 つずつ出す
export function writeOpen(home, skill, dir) {
  const db = open(home); try { const at = have(db, skill); const rows = rowsOf(db, skill); useForms(db); const near = (s) => { try { return hook.near(db, formOf(s)).map((x) => ({ 番号: x.id, 定型文: shapeOf(x.form) })); } catch { return []; } }; // kuromojin がないときは、候補を空にして続ける(文が定型文に当たるかは、--直しを作る が見る)
    const list = q(db, 'SELECT o.view_name, o.quote, o.note, o.item, m.cond FROM ai_finding_open o JOIN must_check m ON m.id = o.item WHERE o.skill = ? ORDER BY o.item, o.quote', skill).map((f, i) => ({ 番号: i + 1, 条件: f.item, 観点: f.view_name, 問い: f.cond, 引用: f.quote, 指摘: f.note,
      行: rows.filter((r) => r.引用のもと.includes(f.quote)).map((r) => ({ 番号: r.番号, 表: r.表, 列: r.列, step: r.step, 直す所: r.直す所, 今の文: r.今の文, 近い定型文: r.直す所 ? split(r.今の文).slice(0, 12).map((s) => ({ 文: s, 候補: near(s) })) : [] })) }));
    if (!list.length) bad(`${skill} の版 ${at.v} に、残る指摘がない`);
    put(dir, '残る指摘.json', { スキル: skill, 版: at.v, 中身の値: at.h, 指摘: list }); return `${skill} の版 ${at.v} の残る指摘 ${list.length} 件を書いた: ${path.join(dir, '残る指摘.json')}`; } finally { db.close(); }
}
// 記入: { 直し: [{ 指摘, 動作: 直す|直さない|決まらない, 行, 文, 形で書けるか, 理由 }] }。before、where、表の名前は、残る指摘.json から入れる。出す物は、入口に渡す直しの JSON と、前と後の文
const esc = (s) => `'${String(s).replace(/'/g, "''")}'`;
export function writeFixes(home, dir) {
  const db = open(home); useForms(db); const stock = db.prepare('SELECT 1 FROM sentence_type WHERE form = ? OR shape = ?');
  const plain = (s) => s.replace(/step ⟦step:[^⟧]+⟧/g, 'step 1-1').replace(/⟦(?:file|name):([^⟧]+)⟧/g, '$1').replace(/⟦common:([^⟧]+)⟧/g, '共通/$1'); const near = (f) => { try { return hook.near(db, f).map((x) => `${x.id}「${shapeOf(x.form)}」`).join('、'); } catch { return '計算できない'; } };
  const o = read(path.join(dir, '残る指摘.json')); const j = read(path.join(dir, '直しの記入.json')); const by = new Map(o.指摘.map((f) => [f.番号, f])); const e = []; const ops = []; const show = []; const open5 = []; const at = new Map();
  j.直し.forEach((x, i) => { const f = by.get(x.指摘); if (!f) { e.push(`直し[${i}].指摘: 番号 ${x.指摘} が、残る指摘にない`); return; } const same = `skill = ${esc(o.スキル)} AND view_name = ${esc(f.観点)} AND item = ${f.条件} AND quote = ${esc(f.引用)}`;
    if (x.動作 === '決まらない') { open5.push(`指摘 ${f.番号}(${f.引用}): ${x.理由}`); return; }
    if (x.動作 === '直さない') { ops.push({ op: 'sql', sql: `UPDATE ai_finding SET dismissed_reason = ${esc(x.理由)} WHERE ${same}` }); show.push(`指摘 ${f.番号}: 直さない\n  理由: ${x.理由}`); return; }
    const r = f.行.find((y) => y.番号 === x.行); if (!r?.直す所) { e.push(`直し[${i}].行: 行 ${x.行} は、この指摘の、直せる行でない(直せる行: ${f.行.filter((y) => y.直す所).map((y) => y.番号).join('、') || 'なし'})`); return; }
    if (x.文 === r.今の文) { e.push(`直し[${i}].文: 今の文と同じ`); return; } const old = at.get(r.番号); if (old !== undefined && old !== x.文) { e.push(`直し[${i}].文: 行 ${r.番号} に、違う 2 つの文がある。1 つの文にまとめて、どの指摘にも同じ文を書く`); return; }
    if (['step_line', 'skill_bullet', 'skill_text'].includes(r.表)) for (const s of split(plain(x.文))) { const f = formOf(s); if (!stock.get(f, shapeOf(f)) && !split(plain(r.今の文)).includes(s)) e.push(`直し[${i}].文: 定型文の一覧にない文「${s}」。近い定型文に直す: ${near(f)}`); }
    if (old === undefined) { at.set(r.番号, x.文); ops.push({ op: '文を直す', skill: o.スキル, table: r.表, where: r.直す所, column: r.列, before: r.今の文, text: x.文 }); }
    if (x.形で書けるか === 'いいえ') ops.push({ op: 'sql', sql: `UPDATE ai_finding SET shape = '形で書けない' WHERE ${same}` });
    show.push(`指摘 ${f.番号}: ${r.step ? `step ${r.step} の文を直す` : `${r.表} の文を直す`}\n  前: ${r.今の文}\n  後: ${x.文}`); });
  const typed = typedOps(db, ops); // 定型文に当たる文は、入口が断る字のままの形でなく、定型文の番号と値の形で渡す
  for (const n of by.keys()) if (j.直し.filter((x) => x.指摘 === n).length !== 1) e.push(`直し: 指摘 ${n} の行が 1 つでない`); db.close(); if (e.length) bad(e);
  if (open5.length) throw Object.assign(new Bad(`直し方が決まらない指摘が ${open5.length} 件ある(${open5.join('、')})`), { code: 5, next: '決まらない指摘の直し方か、直さない理由を、依頼の文に書いてから、もう一度実行する。' });
  fs.writeFileSync(path.join(dir, '直し.json'), JSON.stringify(typed, null, 1) + '\n'); return `${show.join('\n')}\n直す行: ${at.size} 行`;
}
// 点検の結果の表示。受け取った指摘と、決まらなかった件を、条件の問いと、文の場所と一緒に出す
function showReview(dir, rec, n) {
  const o = read(path.join(dir, '観点の文.json')); const j = read(path.join(dir, '点検の記入.json')); const ask = new Map(o.観点.flatMap((v) => v.条件.map((c) => [c.番号, `${v.名前}の条件 ${c.番号}「${c.問い.replace(/^AI: /, '')}」`]))); const at = new Map(o.文.map((r) => [r.番号, r.step ? `step ${r.step}` : `${r.表} の ${r.列}`]));
  return [`**${o.スキル} の点検の結果**`, `- 見た条件: ${rec.見た番号.length} 個(全部で ${ask.size} 個)`, `- 全文を読んだ書き出しのファイル: ${rec.読んだファイル.length} 本`, `- DB に入れた指摘: ${n} 件`, ...j.指摘.map((f) => `- 指摘(${at.get(f.文)}): ${f.指摘}\n  - 条件: ${ask.get(f.条件)}\n  - 引用: ${f.引用}`), ...j.決まらない.map((f) => `- 決まらない(${at.get(f.文) ?? '文の番号が違う'}): ${f.理由}\n  - 条件: ${ask.get(f.条件)}`)].join('\n');
}
const RUN = { '--観点の文': [3, (h, s, d) => writeViews(h, s, d)], '--残る指摘': [3, (h, s, d) => writeOpen(h, s, d)], '--直しを作る': [2, (h, d) => writeFixes(h, d)],
  '--点検を渡す': [2, async (h, d) => { const rec = reviewRecord(d); const { receive } = await import('./登録.mjs'); const n = receive(h, rec); return showReview(d, rec, n); }] };
export const viewCommand = (name) => RUN[name] && (async (args) => { const [n, f] = RUN[name]; if (args.length !== n) { console.error(`${name} の引数の数が違う(要る数 ${n}、渡した数 ${args.length})`); return 2; }
  try { console.log(await f(...args)); return 0; } catch (e) { if (e instanceof MissingTool) throw e; console.error(`理由: ${e.message}\nユーザーが次にすること: ${e.next ?? '理由の行が挙げたファイルを確かめてから、もう一度実行する。'}`); return e.code === 5 ? 5 : 1; } });
