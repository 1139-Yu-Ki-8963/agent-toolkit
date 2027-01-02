// 目的: 設計を確かめるスクリプトが、ただ 1 つの入口(登録する.mjs)を、動作の名前で呼ぶための部品。動作の名前は、入口を 1 つにまとめる前のコマンドの名前(始める、直す、作り直す、確かめる、公開の前、指摘を受け取る)。
// 引数: なし(部品として読み込む)。 読むもの: なし。 書くもの: 呼び出し側が渡した一時フォルダの、直しの JSON。 終了コード: なし。
import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path'; import { nearWords } from './働きの行.mjs'; import { typedOps } from '../確かめ/型.mjs'; import { symbolizer } from '../確かめ/保存用.mjs'; import { componentBody } from '../確かめ/lib.mjs'; import { openForms } from '../確かめ/文の形.mjs'; import { unfoldSteps } from '../確かめ/共通step.mjs'; import { runSql } from './置き場.mjs';
export const ENTRY = path.join(path.dirname(decodeURIComponent(new URL(import.meta.url).pathname)), '登録する.mjs');
// 動作の名前と、その引数から、入口に渡す引数を作る。before は、直す前のスキルのフォルダが並ぶ所(省くと、取り込むスキルの隣)。今あるスキルを取り込むときに、前からある禁止語では断らず、増えた分だけを断る(クラウドの登録と同じ)
export function entryArgs(name, args, tmp, before) {
  const put = (v) => { const f = path.join(tmp, `入口-${crypto.randomUUID()}.json`); fs.writeFileSync(f, JSON.stringify(v)); return f; }; const [home, ...rest] = args;
  if (name === '始める') return [home, put([{ op: '旧のスキルを取り込む', dirs: rest, 直す前: before ?? path.dirname(path.resolve(rest[0])) }])];
  if (name === '直す' || name === '登録する') return [home, ...rest];
  if (name === '作り直す') return [home, '--作り直す'];
  if (name === '確かめる') return [home];
  if (name === '公開の前') return [home, '--公開の前'];
  if (name === '指摘を受け取る') return [home, put([{ op: 'AI の記録を受け取る', 記録: JSON.parse(fs.readFileSync(rest[0], 'utf8')) }])];
  throw new Error(`決めていない動作: ${name}`);
}

// 見本の直しで加える step の、働きの行(狙い、動作、対象)。対象の語が表にないので、近い語を見たうえで加える直しを、先に置く
export const WORK_FOLDER = { 狙い: '作業フォルダのパスが値として分かっている', 動作: '読み取る', 対象: '作業フォルダのパス' };
export function addWordOp(home, word) { const db = openForms(path.join(home, 'skills.db'), { readOnly: true }); try { return { op: '対象の語を加える', 語: word, 見た近い語: nearWords(db, word) }; } finally { db.close(); } }
// 見本の直しで加える文に型があるときに、同じ行に続けて当てる直し(型で文を直す)。型がなければ、空
export function typeOp(home, skill, key, seq, text) { const db = openForms(path.join(home, 'skills.db'), { readOnly: true }); try { return typedOps(db, [{ op: '文を直す', skill, table: 'step_line', where: { step_key: key, seq }, column: 'text', before: text, text }]).filter((o) => o.op === '型で文を直す'); } finally { db.close(); } }
// 直しの並びのうち、欄 before を書いていない「文を直す」に、今の DB の文を before として入れる(AI が、今の文を読んでから直しを書くのと同じ形にする)。同じ並びの前の直しが同じ行を直すときは、その文を入れる。欄 before がないと止まることは、試す-同時と複数.mjs が見る
// ファイルの中身の入れ替え(今の字の SHA-256)と、フォルダに合わせる直し(今の中身の値)の欄 before も、同じように入れる
// sql の直しの欄 before は、同じ文を、取り消すトランザクションの中で動かして、変わる行を集める。動かせない文(トリガーが断る文など)は、before を入れずに渡す(入口が、同じ理由で断る)
export function sqlBefore(dbFile, list) {
  if (!Array.isArray(list) || !list.some((o) => o.op === 'sql' && o.before === undefined && [o.sql].flat().some((s) => !/^\s*INSERT\b/i.test(s) || /\bDO\s+UPDATE\b/i.test(s)))) return list;
  const db = openForms(dbFile); db.exec('PRAGMA busy_timeout = 180000; PRAGMA foreign_keys = ON; PRAGMA recursive_triggers = ON; BEGIN IMMEDIATE');
  try { unfoldSteps(db); return list.map((o) => { if (o.op !== 'sql' || o.before !== undefined) return o; try { const before = [o.sql].flat().flatMap((s) => runSql(db, s)); return { ...o, before }; } catch { return o; } }); } finally { db.exec('ROLLBACK'); db.close(); }
}
export function withBefore(dbFile, given) { const list = sqlBefore(dbFile, given);
  const fill = (db) => list.map((o) => { if (o.op === 'スキルのフォルダに合わせる' && o.before === undefined) return { ...o, before: db.prepare('SELECT content_hash h FROM skill_current WHERE skill = ?').get(o.skill)?.h }; if (o.op !== 'ファイルの中身を入れ替える' || o.before !== undefined) return o; const r = db.prepare('SELECT f.component, p.templated, c.body FROM skill_file f JOIN component p ON p.name = f.component JOIN content_body c ON c.hash = p.hash WHERE f.skill = ? AND f.path = ?').get(o.skill, o.path); return r ? { ...o, before: crypto.createHash('sha256').update(componentBody(db, o.skill, r.component, r.body, r.templated)).digest('hex') } : o; });
  let ops = list; if (Array.isArray(list) && list.some((o) => ['ファイルの中身を入れ替える', 'スキルのフォルダに合わせる'].includes(o.op))) { const d = openForms(dbFile, { readOnly: true }); try { ops = fill(d); } finally { d.close(); } }
  if (!Array.isArray(ops) || !ops.some((o) => o.op === '文を直す' && o.before === undefined)) return ops; const db = openForms(dbFile, { readOnly: true }); const seen = new Map(); const names = [];
  try { return ops.map((o) => {
    if (o.op === 'ファイルの名前を変える') names.push([o.skill, o.from, o.to]); if (o.op !== '文を直す') return o; const key = JSON.stringify([o.skill, o.table, o.where, o.column]); let before = o.before;
    if (before === undefined) { if (seen.has(key)) before = seen.get(key); else { const w = { ...(o.table === 'skill' ? { name: o.skill } : { skill: o.skill }), ...o.where }; const t = o.table === 'step_line' ? 'step_line_all' : o.table === 'skill_bullet' || o.table === 'skill_text' ? `${o.table}_v` : o.table; const r = db.prepare(`SELECT ${o.column} AS v FROM ${t} WHERE ${Object.keys(w).map((k) => `${k} = ?`).join(' AND ')}`).get(...Object.values(w)); if (!r) return o; before = symbolizer(db, o.skill)(r.v); }
      for (const [s, from, to] of names) if (s === o.skill && typeof before === 'string') before = before.replaceAll(`:${from}⟧`, `:${to}⟧`); }
    seen.set(key, o.text); return { ...o, before }; }); } finally { db.close(); }
}
// 直しの文は、登録した定型文から選ぶ(規則 2-3)ので、見本の文をそのまま渡すと断られる。断った理由が示すとおりに直して、もう一度渡す(AI が、断った理由を読んで直すのと同じ形)。型がある文は、示された直し「型で文を直す」に替え、ない文は、示された似た定型文の上位 3 件を付けて、直し「新しい定型文」を先に並べる
// run は、直しの並びを受け取り、{ status, stderr } を返す関数
export async function withTypes(run, list) {
  const add = []; let ops = list; let r = await run(ops); const ids = (s) => [...s.matchAll(/(\d+)「.*?」\(\d\.\d\d\)/g)].map((m) => Number(m[1])); const spot = (o) => JSON.stringify([o.skill, o.table, o.section ?? o.where?.section ?? null, o.step_key ?? o.where?.step_key ?? null, o.seq ?? o.where?.seq ?? null]);
  for (let i = 0; i < 6 && r.status !== 0; i++) { const was = JSON.stringify([add, ops]);
    for (const m of r.stderr.matchAll(/直に書かず、直し (\{"op":"型で文を直す".*\}) を使う$/gm)) { const t = JSON.parse(m[1]); const at = ops.findIndex((o) => o.op === '文を直す' && spot(o) === spot(t)); ops = at < 0 ? [...ops, t] : ops.with(at, ops[at].reason ? { ...t, reason: ops[at].reason } : t); }
    for (const m of r.stderr.matchAll(/^ {2}- [^\n]*?: 「(.*)」。似た定型文: (.*)$/gm)) if (!add.some((o) => o.定型文 === m[1])) add.push({ op: '新しい定型文', 定型文: m[1], 似た定型文: ids(m[2]), 理由: '確かめの見本の文。同じ意味の定型文がない' });
    const wrong = r.stderr.match(/新しい定型文「(.*?)」の欄 似た定型文 が、計算した上位と違う。似た定型文の上位は (.*)/); if (wrong) { const o = add.find((x) => ids(wrong[2]).join() !== x.似た定型文.join()); if (o) o.似た定型文 = ids(wrong[2]); }
    if (JSON.stringify([add, ops]) === was) break; r = await run([...add, ...ops]); }
  return r;
}
// DB にあるスキルの行から、流すケースが 1 件の計画書を組み立てる
export const planOp = (q, S, conf = 'シナリオ確定') => {
  const no = '実行環境で作れない: 入口の確かめの見本'; let seq = 0; const rows = []; const R = (表, 値) => rows.push({ 表, 値 }); const el = (element_no, kind, o = {}) => { R('test_element', { element_no, seq: ++seq, kind, text: element_no + ' の文', ...o }); return element_no; };
  const step1 = q('SELECT step_key k FROM step_number WHERE skill = ? ORDER BY phase_no, step_no', S)[0].k; const phases = q('SELECT phase_key k FROM phase WHERE skill = ? ORDER BY seq', S);
  const outs = q('SELECT name FROM skill_output WHERE skill = ? ORDER BY seq', S).map((x) => x.name); const conds = q('SELECT phase_key p, seq FROM phase_condition WHERE skill = ? ORDER BY 1, 2', S);
  R('test_stop_step', { step_key: step1 }); for (const o of outs) R('test_output_place', { output_name: o, made_by: S, place: '出力先' });
  q('SELECT name FROM skill_input WHERE skill = ?', S).forEach((x, i) => el(`IN-${i + 1}`, '入力', { input_name: x.name, uncheckable_reason: no })); const use = [];
  outs.forEach((o, i) => use.push(el(`OUT-${i + 1}`, '出力', { output_name: o }))); conds.forEach((c) => use.push(el(`C-${c.p}-${c.seq}`, 'phase の合格の条件', { phase_key: c.p, cond_seq: c.seq })));
  const many = (kind, sql, tag) => q(sql, S).forEach((r) => { for (let i = 1; i <= r.n; i++) el(`${tag}-${r.k}-${i}`, kind, { step_key: r.k, uncheckable_reason: no }); });
  many('分岐', 'SELECT step_key k, count(*) n FROM step_route_all WHERE skill = ? GROUP BY 1', 'BR'); many('選択肢', 'SELECT step_key k, count(*) n FROM step_choice_all WHERE skill = ? GROUP BY 1', 'CH');
  many('中止', "SELECT step_key k, count(*) n FROM (SELECT skill, step_key FROM step_stop UNION ALL SELECT skill, step_key FROM step_choice_all WHERE target = '中止' UNION ALL SELECT skill, step_key FROM step_route_all WHERE target = '中止') WHERE skill = ? GROUP BY 1", 'AB'); many('やり直し', 'SELECT step_key k, count(*) n FROM step_retry WHERE skill = ? GROUP BY 1', 'RE');
  q('SELECT name n FROM test_category').forEach((c, i) => R('test_viewpoint', { n: i + 1, category: c.n, question: `${c.n}を疑う`, ...(i ? { not_applied_reason: 'スキルに該当がない: 見本' } : {}) }));
  q('SELECT name n FROM test_technique').forEach((t, i) => R('test_technique_row', { technique: t.n, used: i ? 0 : 1, ...(i ? { unused_reason: '当てる要素がない' } : {}) }));
  R('test_technique_element', { technique: q('SELECT name n FROM test_technique')[0].n, element_no: use[0] }); R('test_viewpoint_element', { n: 1, element_no: use[0] }); R('test_viewpoint_technique', { n: 1, technique: q('SELECT name n FROM test_technique')[0].n });
  R('test_setup', { setup_name: '基本', seq: 1 }); R('test_setup_item', { setup_name: '基本', seq: 1, kind: 'コマンド', command: 'mkdir work' });
  const F = 'スキルを流して確かめる'; R('test_case', { case_no: 1, viewpoint_n: 1, way: F, kind: '正常', request: '今日の作業を日報にして', runs: 1, judge: 'AI が読んで判定する', setup_name: '基本' }); for (const e of use) R('test_case_element', { case_no: 1, element_no: e });
  let x = 0; for (const o of outs) R('test_case_expect', { case_no: 1, seq: ++x, kind: '最終出力の行', text: `${o} がある`, output_name: o }); for (const c of conds) R('test_case_expect', { case_no: 1, seq: ++x, kind: 'phase の合格の条件', text: '条件のとおり', phase_key: c.p, cond_seq: c.seq });
  R('test_case_basis', { case_no: 1, way: F, seq: 1, kind: 'SKILL.md', ref: 'SKILL.md の最終出力の表' }); for (const p of phases.slice(1, -1)) R('test_case_count', { unit: 'phase', target: p.k, case_no: 1, way: F, kind: '正常' }); R('test_case_count', { unit: '道', target: '全体', case_no: 1, way: F, kind: '正常' });
  R('test_scenario', { no: 1, run_order: 1, do_run: 1 }); R('test_scenario_case', { no: 1, case_no: 1 }); for (const p of phases) R('test_scenario_phase', { no: 1, phase_key: p.k });
  return { op: 'テスト計画書を登録する', skill: S, 計画: { path: `skills/${S}/tests/テスト計画書.md`, skill_version: '1', os: 'Linux', node_version: 'v22', git_version: '2', work_folder: '作業', checker_folder: '確かめ', skill_folder: `skills/${S}`, pass_rule: 'スクリプトで確かめるケースが終了コード 0 になったあとに流す', resume_rule: '直して流し直す', regression_rule: '直した行のケースを流す', first_case_no: 1 }, 行: rows, ...(conf ? { 確定: conf } : {}) };
};
// 定型文の一覧にない文の直しが断られたときの、直し「新しい定型文」の並び。断る文が示す「似た定型文」の番号を読む(AI が、断る文を読んで、似た定型文を見てから加えるのと同じ)
export const formOps = (stderr) => [...new Map(stderr.split('\n').flatMap((l) => { const m = /「(.+)」。似た定型文: (.+)$/.exec(l); return m ? [[m[1], { op: '新しい定型文', 定型文: m[1], 似た定型文: [...m[2].matchAll(/(?:^|、)(\d+)「/g)].slice(0, 3).map((x) => Number(x[1])), 理由: '確かめの例の文。どの定型文も、この文の意味を言わない' }]] : []; })).values()];
