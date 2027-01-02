// 目的: 本文から機械で決まらない行を、スキルごとのファイル 行/<スキルの名前>.json(分けるときは <スキルの名前>-<番号>.json)から入れ、入れ終わった DB に、全部の決まりを掛ける(設計.md の章 99)。
// 読むもの: 行/ のファイル。形は {"表の名前": [{"列": 値}]}。列 skill を省くと、ファイルの名前のスキルになる
// 書くもの: なし(渡された DB に行を入れる)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { branchesOf } from './枝.mjs'; import { foldSteps } from './共通step.mjs'; import { refreshDup } from './重複.mjs';

const DIR = process.env.ROWS_DIR ?? fileURLToPath(new URL('./行/', import.meta.url));
const q = (db, s, ...a) => db.prepare(s).all(...a);
// 行のファイルから入れてよい表。どれも、保存用のテキストに書く表(書かない表の行は、作り直しで消える)。動かした記録、検査の記録、前からある違反、旧の記録は、手で書けないので、入れない。ツールが要るツール(tool_need)は、スキルの列がないので、そのツールを使うスキルのファイルにだけ書ける
export const ROW_TABLES = ['step_value', 'step_value_use', 'sf_value_count', 'zero_case', 'judge_question', 'judge_answer', 'step_result', 'fix_limit', 'output_write', 'step_search', 'script_many', 'sf_script_free', 'skill_role', 'skill_pair', 'sf_pair_exempt', 'kept_file', 'sf_kept_reader', 'ask_form',
  'phase_cond', 'sf_phase_cond_other', 'retry_end', 'input_ask', 'sf_input_ask_why', 'input_default', 'input_use', 'stop_cause', 'purpose', 'output_step', 'scene', 'not_scene', 'data_thing', 'data_col', 'sf_col_text', 'col_write', 'col_use', 'step_role', 'sf_step_action', 'step_work', 'step_work_reason', 'step_same', 'dup_reason', 'skill_need', 'tool_need', 'sf_tool_call'];

// 表を、外部キーの順(指される表が先)に並べる
export function fkOrder(db, tables) {
  const out = []; const seen = new Set(); const want = new Set(tables);
  const visit = (t) => { if (seen.has(t)) return; seen.add(t); for (const f of q(db, 'SELECT DISTINCT "table" AS p FROM pragma_foreign_key_list(?) ORDER BY 1', t)) if (want.has(f.p)) visit(f.p); out.push(t); };
  tables.forEach(visit); return out;
}
// 行のファイルを読む。DB にないスキルのファイルは、読まない(取り込むスキルの分だけを入れる)
export function readRows(db, dir = DIR) {
  const names = q(db, 'SELECT name FROM skill').map((r) => r.name); const rows = []; const bad = []; const skipped = [];
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort() : []) {
    const base = f.slice(0, -5).normalize('NFC'); const skill = names.includes(base) ? base : base.replace(/-\d+$/, ''); if (!names.includes(skill)) { skipped.push(f); continue; }
    let j; try { j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { bad.push(`${f}: JSON として読めない(${e.message})`); continue; }
    if (!j || typeof j !== 'object' || Array.isArray(j)) { bad.push(`${f}: 形が {"表の名前": [行]} でない`); continue; }
    for (const [table, list] of Object.entries(j)) {
      if (!ROW_TABLES.includes(table)) { bad.push(`${f}: 表 ${table} には、行のファイルから入れられない`); continue; }
      if (!Array.isArray(list)) { bad.push(`${f}: 表 ${table} の値が、行の並びでない`); continue; }
      const cols = new Set(q(db, 'SELECT name FROM pragma_table_info(?)', table).map((c) => c.name));
      list.forEach((r, i) => {
        const at = `${f}: 表 ${table} の ${i + 1} 行目`; if (!r || typeof r !== 'object' || Array.isArray(r)) { bad.push(`${at}: 行が {"列": 値} でない`); return; }
        const row = cols.has('skill') ? { skill, ...r } : { ...r }; const no = Object.keys(row).filter((c) => !cols.has(c));
        if (no.length) bad.push(`${at}: 列 ${no.join('、')} が、ない`);
        else if (cols.has('skill') ? row.skill !== skill : table === 'tool_need' ? !q(db, 'SELECT 1 FROM skill_tool WHERE skill = ? AND tool = ?', skill, row.tool ?? null).length : row.checker !== skill && row.fixer !== skill) bad.push(`${at}: ほかのスキルの行を書いている`);
        else rows.push({ at, table, row });
      });
    }
  }
  return { rows, bad, skipped };
}
// 行を、外部キーの順に入れる。取り込み中の記録(表 legacy_load)がある間は、決まりが休むので、断る。断られた行は、全部をまとめて返す
export function loadRows(db, dir, part = false) {
  if (q(db, 'SELECT 1 FROM legacy_load').length) throw new Error('取り込み中の記録がある間は、行のファイルを入れない(決まりが休むため)');
  const all = readRows(db, dir); const { bad, skipped } = all; const here = new Set(q(db, 'SELECT name FROM skill').map((r) => r.name));
  // スキルの一部だけを取り込むときは、相手のスキルが DB にない行(扱わない依頼の頼み先、続けて使うスキル、違ってよい理由の相手、同じ step の相手)を入れない。外した行は skipped に書く
  const known = part ? new Set(fs.readdirSync(dir ?? DIR).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5).normalize('NFC').replace(/-\d+$/, ''))) : null;
  const rows = all.rows.filter(({ at, row }) => { const off = part && Object.entries(row).some(([c, v]) => c !== 'skill' && typeof v === 'string' && known.has(v) && !here.has(v)); if (off) skipped.push(at); return !off; }); let added = 0; let same = 0;
  db.exec('PRAGMA defer_foreign_keys = OFF'); // 指す先のない行を、あとでまとめてでなく、入れたその行で断る(どのファイルの何行目かを出すため)
  for (const t of fkOrder(db, [...new Set(rows.map((r) => r.table))])) for (const { at, row } of rows.filter((r) => r.table === t)) {
    const c = Object.keys(row);
    try { if (q(db, `SELECT 1 FROM "${t}" WHERE ${c.map((x) => `"${x}" IS ?`).join(' AND ')}`, ...Object.values(row)).length) { same++; continue; }
      db.prepare(`INSERT INTO "${t}"(${c.map((x) => `"${x}"`).join(', ')}) VALUES(${c.map(() => '?').join(', ')})`).run(...Object.values(row)); added++; } catch (e) { if (part && /^(相手のない理由の行は、入れられない|理由の相手がいない|動作か対象の違う step を、同じ共通の step に入れられない)/.test(e.message)) skipped.push(at); else bad.push(`${at}: ${e.message}`); } // 一部だけのときは、相手がまだない行を外す
  }
  if (rows.some((r) => r.table === 'step_same')) { // 同じ動作の組と、受け渡す値の名前がそろったので、共通の step をまとめ直す
    foldSteps(db); refreshDup(db);
    for (const r of q(db, 'SELECT r.* FROM step_work_reason r JOIN step_common a ON a.skill = r.skill AND a.step_key = r.step_key JOIN step_common b ON b.skill = r.other_skill AND b.step_key = r.other_step_key AND b.common_key = a.common_key')) bad.push(`同じ共通の step を使う組に、使わない理由の行がある: ${r.skill} ${r.step_key} と ${r.other_skill} ${r.other_step_key}`);
  }
  for (const [k, n] of Object.entries(q(db, 'PRAGMA foreign_key_check').reduce((m, r) => { const k = `表 ${r.table} の行が、表 ${r.parent} にない行を指す`; m[k] = (m[k] ?? 0) + 1; return m; }, {}))) bad.push(`${k}(${n} 行)`);
  return { added, same, bad, skipped };
}
// 取り込みの間に休んだトリガーの条件を、今ある全部の行に掛ける。返すのは [{ rule, skill, target }] で、当たった行の 1 行ずつ(数だけだと、1 行が直って別の 1 行が増えたことが、見えない)。スキルの列のない表は、skill が「(全体)」
// 記録の表と版のトリガーと、定型文の出どころ(いつ足したか)のトリガーは、行の中身の決まりでないので、掛けない(理由は、章 99)
const NOT_CONTENT = /^(violation_known|sf_old_skill|legacy_load|skill_version|dup_seen|sentence_type_origin_when$|step_work_from_common|sf_check|vr_|sf_goal_|ai_|sf_ai_)/;
export function restedRules(db) {
  const out = [];
  for (const t of q(db, "SELECT name, tbl_name AS tbl, sql FROM sqlite_master WHERE type = 'trigger' AND sql LIKE '%NOT EXISTS (SELECT 1 FROM legacy_load)%'")) {
    // 断る文(RAISE)を持たないトリガーは、控えの行を入れるだけで、行の中身の決まりでない
    if (NOT_CONTENT.test(t.name) || /\bOLD\./.test(t.sql) || !/\b(BEFORE|AFTER) INSERT\b/.test(t.sql) || !/\bRAISE\(/.test(t.sql)) continue;
    const s = t.sql.replace(/NOT EXISTS \(SELECT 1 FROM legacy_load\)/g, '1').replace(/NOT EXISTS \(SELECT 1 FROM sf_fk_check_later\)/g, '1'); const head = s.match(/\bWHEN\b([\s\S]*?)\bBEGIN\b/)?.[1]?.replace(/--.*$/gm, '');
    const cols = q(db, 'SELECT name, pk FROM pragma_table_info(?)', t.tbl); const own = cols.some((c) => c.name === 'skill') ? 'skill' : t.tbl === 'skill' ? 'name' : null; const keys = cols.filter((c) => c.pk).sort((a, b) => a.pk - b.pk).map((c) => c.name);
    for (const w of head ? [head] : [...s.matchAll(/RAISE\(ABORT, '[^']*'\) WHERE ([\s\S]*?);/g)].map((m) => m[1])) {
      for (const r of q(db, `SELECT ${own ? `NEW."${own}"` : "'(全体)'"} AS "的のスキル", ${(keys.length ? keys : cols.map((c) => c.name)).map((c) => `NEW."${c}"`).join(', ')} FROM "${t.tbl}" AS NEW WHERE ${w}`)) {
        const { 的のスキル: skill, ...k } = r; out.push({ rule: s.match(/RAISE\(ABORT, '([^']*)'/)?.[1] ?? t.name, skill: skill ?? '(全体)', target: `表 ${t.tbl} の ${JSON.stringify(k)}` });
      }
    }
  }
  return out;
}
const branches = (db, view) => branchesOf(q(db, "SELECT sql FROM sqlite_master WHERE type = 'view' AND name = ?", view)[0].sql);
// 違反のビューの全部の行(重なりは除く)。枝を 1 つずつ聞く。まとめて聞くと、100 を超える枝を 1 つの文として解くので、同じ答えに 3 倍ほどの時間がかかる
export function violationRows(db) {
  const list = branches(db, 'violation'); if (!list) return q(db, 'SELECT DISTINCT rule, skill, target FROM violation').map((v) => ({ ...v })); const seen = new Map();
  for (const b of list) for (const v of q(db, `WITH v(rule, skill, target) AS (${b}\n) SELECT rule, skill, target FROM v`)) seen.set(JSON.stringify([v.rule, v.skill, v.target]), { rule: v.rule, skill: v.skill, target: v.target });
  return [...seen.values()];
}
// 全部のスキルを「新」とみなして、全部の決まりを掛け、違反の全部を [{ rule, skill, target }] で返す。DB は、呼ぶ前のままに戻す。look は、「新」とみなしている間に、必ず呼ぶ(検査のプログラムの結果など、ほかの決まりを足す所。違反が残っていても飛ばさない)
// part が true(フォルダのスキルの一部だけを取り込む)のときは、ほかのスキルが使う共通のファイルを「どのスキルも使わない」と数えない
export function allRules(db, look = () => [], part = false) {
  db.exec('SAVEPOINT all_rules');
  try {
    db.exec('INSERT INTO legacy_load(id) VALUES(1); DELETE FROM sf_old_skill; DELETE FROM legacy_load; DELETE FROM violation_known');
    const out = [...violationRows(db).filter((v) => !part || v.rule !== 'どのスキルも使わない共通のファイル'), ...restedRules(db)];
    out.push(...look(db));
    return [...new Map(out.map((b) => [keyOf(b), b])).values()].sort((a, b) => (keyOf(a) < keyOf(b) ? -1 : 1));
  } finally { db.exec('ROLLBACK TO all_rules; RELEASE all_rules'); }
}
// ---- 残る違反の一覧(残る違反.tsv)。1 行が、違反の 1 件。直す仕事の控えで、関所は見ない(違反が 1 件でもあれば断る。章 105) ----
export const KNOWN_FILE = process.env.KNOWN_FILE ?? fileURLToPath(new URL('./残る違反.tsv', import.meta.url));
export const KNOWN_HEAD = ['決まり', 'スキル', '場所', '直す担当', '理由'];
export const keyOf = (b) => JSON.stringify([b.skill, b.rule, b.target]);
export const lineOf = (b) => `${b.skill} | ${b.rule} | ${b.target}`;
const pack = (s) => String(s).replace(/\\/g, '\\\\').replace(/\t/g, '\\t').replace(/\r/g, '\\r').replace(/\n/g, '\\n');
const unpack = (s) => s.replace(/\\([\\trn])/g, (_, c) => ({ '\\': '\\', t: '\t', r: '\r', n: '\n' })[c]);
export const knownText = (list) => [KNOWN_HEAD, ...list.map((r) => [r.rule, r.skill, r.target, r.owner, r.reason])].map((r) => r.map(pack).join('\t')).join('\n') + '\n';
export function readKnown(file = KNOWN_FILE) {
  if (!fs.existsSync(file)) return []; const [head, ...lines] = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); if (head !== KNOWN_HEAD.join('\t')) throw new Error(`${file} の 1 行目が、${KNOWN_HEAD.join('、')} でない`);
  const seen = new Set(); return lines.map((l, i) => { const c = l.split('\t').map(unpack); if (c.length !== 5 || c.some((x) => !x.trim())) throw new Error(`${file} の ${i + 2} 行目が、空でない 5 列でない`);
    const r = { rule: c[0], skill: c[1], target: c[2], owner: c[3], reason: c[4] }; if (seen.has(keyOf(r))) throw new Error(`${file} の ${i + 2} 行目が、前の行と同じ違反`); seen.add(keyOf(r)); return r; });
}
// 一覧に載せられない違反。章 97 の決まり(表 need_rule)
export const neverKeep = (db) => { const need = new Set(q(db, 'SELECT rule FROM need_rule').map((r) => r.rule)); return (b) => need.has(b.rule); };
// 今の違反の全部を、断る理由にして返す(空なら通す)。残る違反の一覧(残る違反.tsv)に載っているかは、見ない(章 105)
// 断るのは、規約の原文が求める決まり(表 refuse_rule)だけ。ほかの違反は、一覧(ビュー violation_list)に出すだけで、断らない(規則順-2)
export const refuses = (db) => { const s = db.prepare("SELECT 1 FROM refuse_rule r WHERE ?1 GLOB r.rule AND (r.skip = '' OR ?2 NOT GLOB r.skip)"); return (b) => !!s.get(b.rule, b.target); };
export function against(db, broken) {
  const never = neverKeep(db); return broken.filter(refuses(db)).map((b) => ({ ...b, why: never(b) ? '残すことを許さない決まり' : '違反が残っている' }));
}
// 違反が 1 つもないことを確かめたあとに呼ぶ。全部のスキルを「新」にし、前からある違反の一覧を空にする。新のスキルができると取り込み中の記録を入れられないので、全部を、記録がある間に行う
export function settle(db) {
  db.exec('INSERT INTO legacy_load(id) VALUES(1); DELETE FROM violation_known; DELETE FROM sf_old_skill; DELETE FROM legacy_load');
}
// スキルごとの、残る違反の件数。どのスキルの物でもない行((共通)と(全体))は、別の行に出す。「残りなし」でも「違反なし」とは書かない(見ているのは、DB の決まりだけ)
export function leftLines(db) {
  const n = new Map(q(db, 'SELECT skill, count(*) AS n FROM violation_known GROUP BY skill').map((r) => [r.skill, r.n])); const s = q(db, 'SELECT skill, side FROM skill_side ORDER BY skill'); const sum = [...n.values()].reduce((a, b) => a + b, 0); const old = s.filter((r) => r.side === '旧').length;
  return [`残る違反: 全部で ${sum} 件。旧 ${old} 本、新 ${s.length - old} 本`, ...s.map((r) => `  - ${r.skill}: ${r.side}、残る違反 ${n.get(r.skill) ?? 0} 件`), ...['(共通)', '(全体)'].map((k) => `  - ${k}(どのスキルの物でもない所): 残る違反 ${n.get(k) ?? 0} 件`)];
}
// 断る文。断る理由ごと、決まりごと、スキルごとの数を先に出し、全部の行は、ファイルに書ける形で err.rows に付ける。err.broken は、今の違反の全部(一覧を作るスクリプトが読む)
export function refuse(rowsBad, bad, broken = bad) {
  const by = (f) => [...bad.reduce((m, b) => m.set(f(b), (m.get(f(b)) ?? 0) + 1), new Map())].sort((a, b) => b[1] - a[1]).map(([x, n]) => `  - ${x}: ${n} 件`);
  const e = new Error([`登録を断る。入れられない行 ${rowsBad.length} 件、違反 ${broken.length} 件`, ...rowsBad.map((b) => `  - ${b}`), ...(bad.length ? ['断る理由ごと:', ...by((b) => b.why ?? '違反が残っている'), '決まりごと:', ...by((b) => b.rule), 'スキルごと:', ...by((b) => b.skill)] : [])].join('\n'));
  e.rows = [...rowsBad.map((b) => `入れられない行 | ${b}`), ...bad.map((b) => `${b.why ?? '違反が残っている'} | ${lineOf(b)}`)]; e.broken = broken; e.rowsBad = rowsBad; return e;
}
