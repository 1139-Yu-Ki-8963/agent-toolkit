// 目的: 確かめのスクリプトが共通で使う、実物のスキルの読み込みと、全スキルの取り込みを持つ。
// 読むもの: 引数か環境変数 SKILLS_ROOT のフォルダ(payload/skills/.claude/skills の写し)。環境変数 EXTRA_SKILLS のフォルダ(: で区切る、追加のスキルのフォルダ)
// 書くもの: なし
import { openForms } from './文の形.mjs';
import { commonRows, lintKeys, wordFindings, wordKeys } from '../試し/文を調べる.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fillRuleColumns, registerLegacyExceptions } from './規約の列.mjs';
import { foldSteps } from './共通step.mjs'; import { insert } from './lib.mjs';
import { importTypes } from './型.mjs'; import './文の表.mjs';
import { loadWork } from './働き.mjs';
import { loadSynonyms, refreshDup } from './重複.mjs';
import { loadReasons } from './違う理由.mjs';
import { loadRead, readRead } from './読んだ行.mjs';
import { against, allRules, loadRows, refuse, settle } from './行.mjs';
import { COMMON_DIR, MissingTool, loadCommon, refreshCommonLinks } from './lib.mjs'; import { scanned } from './控え.mjs';
import { unpack } from './まとめ.mjs'; import { CERT_PATH, COND_PATH, ETC, FLOW_PATH, GUIDE_HTML, GUIDE_PATH, Reject, SAMPLE_DIR, buildSkillFiles, guideCards, guideEsc, guidePlain, guideTrimParen, loadComponents, loadNeeds, loadSkill, openDb, parseSkill, q, readSkillFiles, resolver, stampVersions } from './lib.mjs';

export { q };
export const ROOT = process.env.SKILLS_ROOT ?? process.argv[2];

// 1 つのスキルのフォルダを読み、雛形の型として取り込めるかを決める
export function readOne(dir, name = path.basename(dir), link = false) {
  const { files, skipped } = readSkillFiles(dir);
  const s = { name, link, files, skipped, model: null, why: null };
  const md = files.get('SKILL.md')?.toString('utf8');
  if (!md) s.why = 'SKILL.md がない';
  else if (!/^## 必須のチェックポイント$/m.test(md) && (!/^## phase \d+ /m.test(md) || !/^### step \d+-\d+ /m.test(md))) s.why = 'phase と step の見出しも、必須のチェックポイントの章もない(別の形のスキル)';
  else {
    try {
      // 合格の条件.md と 構成.md は、表から組み立て直して元と違うときは、部品のファイルのまま持つ(2 回まで取り込み直す)
      const skip = new Set(); s.docIssues = [];
      for (let round = 0; round < 3; round++) {
        s.model = parseSkill(name, files, skip);
        const built = buildSkillFiles(loadAll([s], undefined, { stamp: false }).db, name); let again = false; // 1 本だけの DB に入れて、制約が通るかも先に確かめる
        for (const [key, p] of [['cond', COND_PATH], ['guide', GUIDE_PATH]]) if (s.model.docs[key] && !built.get(p).equals(files.get(p))) {
          const a = files.get(p).toString('utf8').split('\n'); const b = built.get(p).toString('utf8').split('\n'); const i = a.findIndex((l, k) => l !== b[k]);
          s.docIssues.push(`${p}: 組み立て直すと ${(i < 0 ? a.length : i) + 1} 行目が違う(元: ${(a[i] ?? '(行がない)').slice(0, 50)} / 組み立て: ${(b[i] ?? '(行がない)').slice(0, 50)})`); skip.add(key); again = true;
        }
        if (!again) break;
      }
      s.docIssues.push(...s.model.docIssues);
    } catch (e) { if (e instanceof MissingTool) throw e; s.model = null; s.why = (e instanceof Reject ? '' : '制約: ') + e.message; }
  }
  return s;
}
// スキルのフォルダの隣の、共通のフォルダを読む(ないときは、空)。root は、スキルのフォルダが並ぶフォルダ
export function readCommon(root = ROOT) {
  const dir = root && path.join(root, COMMON_DIR); const out = new Map(); if (!dir || !fs.existsSync(dir)) return out;
  const walk = (rel) => { for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) { if (['.tools', 'node_modules', '.DS_Store'].includes(e.name)) continue; const p = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) walk(p); else if (e.isFile() && p.includes('/')) out.set(p.normalize('NFC'), fs.readFileSync(path.join(dir, p))); } };
  walk(''); return unpack(out);
}
// スキルのフォルダを読む
export function readAll() {
  if (!ROOT || !fs.existsSync(ROOT)) { console.error('スキルのフォルダを、環境変数 SKILLS_ROOT か 1 つ目の引数で渡してください。'); process.exit(2); }
  const skills = [];
  for (const name of fs.readdirSync(ROOT).sort()) {
    const dir = fs.realpathSync(path.join(ROOT, name)); if (!fs.statSync(dir).isDirectory() || name === COMMON_DIR) continue;  // 共通のフォルダは、スキルでない(readCommon が読む)
    skills.push(readOne(dir, name, fs.lstatSync(path.join(ROOT, name)).isSymbolicLink()));
  }
  for (const dir of (process.env.EXTRA_SKILLS ?? '').split(':').filter(Boolean)) skills.push(readOne(dir));
  return skills;
}

// 調べない部品を、登録の一覧(テストとして登録した部品.tsv)から入れる。名前の形では決めない。一覧にないテストは、ほかの部品と同じに調べる(止まる形.sql の表 need_test_part)
export function registerTestParts(db) {
  const ins = db.prepare('INSERT INTO need_test_part(component, kind) SELECT ?1, ?2 WHERE EXISTS (SELECT 1 FROM component WHERE name = ?1)'); let left = fs.readFileSync(process.env.TEST_PART_FILE ?? new URL('./テストとして登録した部品.tsv', import.meta.url), 'utf8').trim().split('\n').slice(1).map((l) => l.split('\t')); let n = 0;
  // 使う側を先に登録する。残った行は、テストでない部品が使っているので、登録しない(調べる)
  const used = db.prepare('SELECT 1 FROM component_need n WHERE n.needed = ? AND NOT EXISTS (SELECT 1 FROM need_test_part t WHERE t.component = n.component)');
  for (let before = -1; left.length !== before;) { before = left.length; left = left.filter(([name, kind]) => { if (used.get(name)) return true; n += Number(ins.run(name, kind).changes); return false; }); }
  return n;
}
// 全スキルを 1 つの DB に入れる。取り込めないスキルは、形「そのほか」として、SKILL.md も部品で持つ
export function loadAll(skills, db = openDb(), opt = {}) {
  const by = new Map(skills.map((s) => [s.name, s]));
  // 部品にしないファイル: DB から組み立てるファイルと、書き出しのあとにほかのスクリプトが作る guide.html
  // 認定.json は、どのスキルでも、検査の状態のビューから作る
  const sourceOf = (skill, p) => { if (p === CERT_PATH) return '組み立て'; const m = by.get(skill).model; if (!m) return '部品'; if (p === 'SKILL.md' || p === FLOW_PATH || (p === COND_PATH && m.docs.cond) || (p === GUIDE_PATH && m.docs.guide)) return '組み立て'; return p === GUIDE_HTML && m.docs.guide ? 'ほかのスクリプトが作る' : '部品'; };
  const generated = (skill, p) => sourceOf(skill, p) !== '部品';
  // 旧のスキルの取り込みの間は、旧にもある違反を止めるトリガーを止める(表 legacy_load に行がある間)
  db.exec('BEGIN; PRAGMA defer_foreign_keys = ON; INSERT INTO legacy_load(id) VALUES(1);');
  // 部品の中身を調べた行(表 need_scan)は、控えがあれば、中身の同じ部品の分を使い回す(控えがないときは、トリガーが調べる)
  const { groups, place, renamed, templated } = scanned(db, '部品', () => loadComponents(db, new Map(skills.map((s) => [s.name, s.files])), generated, new Map(skills.filter((s) => s.model).map((s) => [s.name, s.model])), new Set(skills.filter((s) => s.place).map((s) => s.name))));
  const placed = (s) => s.place && insert(db, 'sf_skill_place', { skill: s.name, place: s.place, name: s.own }); // 置き場のあるスキル(登録する.mjs が、名前と置き場を渡す)
  for (const s of skills) {
    const rows = [...new Set([...s.files.keys(), CERT_PATH])].map((p) => (generated(s.name, p) ? { path: p, source: sourceOf(s.name, p) } : { path: p, source: '部品', component: place.get(`${s.name}\n${p}`) }));
    if (s.model) { loadSkill(db, s.model, rows); placed(s); }
    else {
      db.prepare('INSERT INTO skill(name, form) VALUES(?, ?)').run(s.name, ETC); placed(s);
      for (const r of rows) db.prepare('INSERT INTO skill_file(skill, path, source, component) VALUES(?,?,?,?)').run(s.name, r.path, r.source, r.component ?? null);
    }
  }
  const needs = loadNeeds(db, groups, place);
  // 共通のフォルダのファイル(opt.common)を登録し、共通のファイルを読む行と名指す行を、部品の中身から作る
  if (opt.common?.size) scanned(db, '共通', () => loadCommon(db, opt.common));
  refreshCommonLinks(db);
  // スクリプトが使うツールを、スクリプトの中身から拾って登録する。拾い切れない組は、明示して登録する(load-ajv.mjs)。
  // 使うスクリプトを持つスキルの全部が、そのツールの行を持つ組だけを登録し、持たないスキルがある組は、一覧に残す
  const toolGaps = []; {
    const names = q(db, "SELECT name FROM tool WHERE class = 'スキルごとのツール'").map((r) => r.name); const add = db.prepare('INSERT INTO component_tool(component, tool, version_range) VALUES(?,?,?) ON CONFLICT DO NOTHING');
    // 共通のファイルの部品は、その共通のファイルを使うスキル(ビュー sf_skill_common)が、使うスキルである
    const users = (component, tool) => q(db, 'SELECT f.skill, f.path FROM (SELECT skill, path, component FROM skill_file UNION ALL SELECT skill, path, component FROM sf_skill_common) f WHERE f.component = ? AND NOT EXISTS (SELECT 1 FROM skill_tool t WHERE t.skill = f.skill AND t.tool = ?)', component, tool);
    const put = (component, tool, range = null) => { const miss = users(component, tool); if (miss.length) toolGaps.push({ component, tool, range, skills: miss.map((m) => m.skill) }); else if (q(db, 'SELECT 1 FROM tool WHERE name = ?', tool).length) add.run(component, tool, range); }; // どのスキルも使わない共通のファイルの、どのスキルも行を持たないツールは、指す行がないので登録しない
    for (const c of q(db, "SELECT DISTINCT p.name, c.body FROM component p JOIN content_body c ON c.hash = p.hash JOIN (SELECT component, path, kind FROM skill_file UNION ALL SELECT component, path, 'スクリプト' FROM sf_common_file WHERE path GLOB 'scripts/*' AND path NOT GLOB 'scripts/tests/*') f ON f.component = p.name WHERE f.kind = 'スクリプト' AND (f.path GLOB '*.mjs' OR f.path GLOB '*.js' OR f.path GLOB '*.cjs')")) {
      const text = Buffer.from(c.body).toString('utf8');
      for (const t of names) { const e = t.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'); if (new RegExp(`(tool|toolPath|loadTool|require|import)\\s*\\(\\s*['"\`]${e}['"\`/]|from ['"]${e}['"/]|node_modules['"\`, /]+${e}['"\`/, )]`).test(text)) put(c.name, t); }
      if (/load-ajv\.mjs$/.test(c.name)) for (const t of ['ajv', 'ajv-formats', 'ajv-keywords']) if (names.includes(t)) put(c.name, t);
      // node の版の条件は、今はスクリプトの中にだけある。node:sqlite を使うスクリプトは 22.5 以上、版を見る部品 isNodeEnough を使うスクリプトは 20.12 以上(21 系は 21.7 以上)
      const range = /node:sqlite/.test(text) ? '>=22.5.0' : /isNodeEnough/.test(text) ? '>=20.12.0 <21.0.0 || >=21.7.0' : null; if (range) put(c.name, 'node', range);
    }
  }
  // 見本が見せる最終出力を、今の guide.html のカードの説明から決める(今は generate-guide.mjs が、ファイルの名前の一致で決めている)。1 つに決まる見本だけ、行を指す
  for (const s of skills) {
    const html = s.files.get(GUIDE_HTML); if (!html || !s.model) continue; const cards = guideCards(html.toString('utf8')); const un = resolver(db, s.name).un;
    const outs = q(db, 'SELECT name FROM skill_output WHERE skill = ?', s.name).map((r) => ({ name: r.name, note: guideEsc(guideTrimParen(guidePlain(un(r.name)))) }));
    for (const r of q(db, 'SELECT seq, path FROM skill_sample WHERE skill = ?', s.name)) {
      const note = cards.get(guideEsc(r.path.slice(SAMPLE_DIR.length))); const hit = note == null ? [] : outs.filter((o) => o.note === note);
      if (hit.length === 1) db.prepare('UPDATE skill_sample SET output_name = ? WHERE skill = ? AND seq = ?').run(hit[0].name, s.name, r.seq);
    }
  }
  // 見本(samples/)を持たずに、見本を作るスクリプトを持つスキルは、見本を持たなくてよい理由を登録する
  db.exec("INSERT INTO skill_file_waiver(skill, kind, reason) SELECT m.skill, m.kind, '見本は、guide.html を作るときに、見本を作るコマンドが作る(samples/ に置かない)' FROM skill_file_missing m WHERE m.kind = '見本' AND EXISTS (SELECT 1 FROM skill_file f WHERE f.skill = m.skill AND f.kind = '見本を作るスクリプト')");
  // 規約の条件を止めるための表に、文とファイルの中身から値を入れる。取り込んだ時点の違反を、前からある違反として登録する
  const ruleFit = fillRuleColumns(db);
  // 前提のツールの、OS ごとの入れ方を、出典つきの一覧(前提のツールの入れ方.json)から入れる。一覧にないツールは、入れ方のない前提のツールとして、違反に残る
  { const ins = db.prepare("INSERT INTO tool_host(tool, os, manager, package, source) SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM tool t WHERE t.name = ?1 AND t.class = '前提') ON CONFLICT DO NOTHING");
    for (const r of JSON.parse(fs.readFileSync(new URL('./前提のツールの入れ方.json', import.meta.url), 'utf8')).行) ins.run(r.tool, r.os, r.manager, r.package, r.source); }
  registerLegacyExceptions(db);
  // 取り込んだスキルは、旧のスキルとして記録する(記録のないスキルは、新の決まりが当たる)
  db.exec('INSERT INTO sf_old_skill(skill) SELECT name FROM skill WHERE true ON CONFLICT DO NOTHING');
  opt.beforeKnown?.(db);  // 取り込みの入口が、共有の側のテストの記録を書く所
  loadWork(db); // 前からある違反の一覧と、共通の step にまとめるより前に入れる
  loadSynonyms(db); // 近い定型文の比べ方が、同義語を読むので、定型文より前に入れる
  const types = importTypes(db, { near: !!(opt.gate || opt.near) });
  foldSteps(db);
  refreshDup(db);
  const reasons = loadReasons(db); // 組と処理を計算したあとで、前からある違反の一覧より前に入れる
  registerTestParts(db);
  loadRead(db, readRead(), !opt.gate || opt.part); // 読んで「通す」と決めた行(止まる形.sql の表 need_read)
  db.exec('INSERT INTO stop_number_old(id) VALUES(1)'); // 前からある中止に、理由の番号を付ける(止まる形.sql)
  // 置き場の DB(opt.gate がある)は、前からある違反の一覧に、何も入れない。手元の DB(確かめのスクリプトが、登録せずに調べる)だけは、今の違反を、「確かめ用」と記録して入れる
  const probe = "INSERT INTO violation_known(rule, skill, target, reason, fix_owner, fix_by) SELECT DISTINCT rule, skill, target, '登録しない、確かめ用の DB', '確かめ用', '2099-12-31' FROM violation WHERE rule NOT IN (SELECT rule FROM need_rule)";
  if (!opt.gate) db.exec(probe);
  const unmark = () => { // 外部キーに合わない行が残っていて、記録を消せないときは、どの表の行が、どの表を指しているかを、止めた理由に加える
    try { db.exec('DELETE FROM legacy_load'); } catch (e) { const by = {}; for (const r of db.prepare('PRAGMA foreign_key_check').all()) { const k = `表 ${r.table} の行が、表 ${r.parent} にない行を指す`; (by[k] ??= []).push(r.rowid); }
      const list = Object.entries(by).map(([k, ids]) => `${k}(${ids.length} 行${ids[0] == null ? '' : `。rowid ${ids.slice(0, 5).join('、')}`})`); if (list.length) e.message += `。外部キーに合わない行: ${list.slice(0, 10).join(' / ')}`; throw e; } };
  let rows = null; let listed = [];
  if (opt.gate) { unmark(); rows = loadRows(db, undefined, opt.part); opt.breaks?.(db); refreshDup(db); db.exec('INSERT INTO legacy_load(id) VALUES(1)'); } // 行のファイルは、記録を消してから入れる(決まりを休ませない)。壊したデータの記録(opt.breaks)は、欄の行が入ったあとで、取り込み中の記録を入れ直す前に、動かして書く
  // 取り込んだ中身を、スキルごとの最初の版にする
  // 置き場の DB(opt.gate がある)は、関所を通ったあとで、取り込み中の記録のないときに版を入れる(版のトリガーを、休ませない)
  if (opt.stamp !== false && !opt.gate) stampVersions(db, '取り込み');
  if (!opt.gate) opt.history?.(db); unmark();
  // 終わりの関所: 全部のスキルを新とみなして、全部の決まりを掛ける。違反が 1 件でもあれば、登録を断る。残る違反の一覧(残る違反.tsv)は、見ない(章 105)
  if (opt.gate) { const broken = allRules(db, opt.gate, opt.part); const bad = against(db, broken); listed = broken.filter((b) => !bad.some((x) => x.rule === b.rule && x.skill === b.skill && x.target === b.target)); if (rows.bad.length || bad.length) { db.exec('ROLLBACK'); throw refuse(rows.bad, bad, broken); }
    if (opt.history) { db.exec('INSERT INTO legacy_load(id) VALUES(1)'); opt.history(db); db.exec('DELETE FROM legacy_load'); }
    settle(db); if (opt.stamp !== false) stampVersions(db, '取り込み', undefined, (list) => opt.beforeStamp?.(db, list)); }
  db.exec('COMMIT');
  return { db, groups, place, renamed, needs, templated, toolGaps, ruleFit, reasons, rows, listed, types };
}

// 直す前のスキルのフォルダ(1 本か一覧。隣に 共通/ がある)の文にあった、textlint の指摘と、書かない語の指摘のキー。登録のコマンドが、前からある指摘を断らないために使う。
// SKILL.md のないフォルダ(新しいスキル)は、共通のフォルダの文だけを見る。共通の前からある禁止語で、新しいスキルを断らないためである
export function keptHits(dirs) {
  const list = [dirs].flat(); if (!list.length) return null; const common = readCommon(path.dirname(list[0])); const had = list.filter((d) => fs.existsSync(path.join(d, 'SKILL.md')));
  const db = had.length ? loadAll(had.map((d) => readOne(d)), undefined, { common, part: true, stamp: false }).db : null; try { return { textlint: lintKeys(db, commonRows(common)) ?? [], 書かない語: db ? wordKeys(wordFindings(db)) : [] }; } finally { db?.close(); }
}
// 今の管理 DB(catalog.sql)の検査の履歴を、全件入れる。中身の値が、スキルの版の中身の値と同じ行は、その版を指す
// 取り込んだスキルにない名前(廃止したスキルと、前の名前)は、「廃止」のスキルとして登録して、履歴の行を残す。前の名前の履歴は、前の名前のまま残す(今の名前へは付け替えない)
// 入れないのは、opt.elsewhere の名前(元のフォルダの隣にあって、まだ取り込んでいないスキル)だけ。名前と行の数を、戻り値の waiting に返す
// 今の検査のプログラムの、前の検査の結果を取り込む。取り込みの間は、取り込み中の記録を入れる(前の検査の結果は、guide.html の中身を DB に持つ前の物なので、検査の結果の登録を止めるトリガーを通さない)
export function importHistory(db, catalogPath, opt) { db.exec('INSERT INTO legacy_load(id) VALUES(1)'); try { return importHistoryRows(db, catalogPath, opt); } finally { db.exec('DELETE FROM legacy_load'); } }
export function importHistoryRows(db, catalogPath, opt = {}) {
  const cat = new DatabaseSync(':memory:'); cat.exec(fs.readFileSync(catalogPath, 'utf8')); const names = new Set(q(db, 'SELECT name FROM skill').map((r) => r.name)); const stat = { checks: 0, withVersion: 0, problems: 0, retired: [], waiting: {} };
  const ver = db.prepare('SELECT max(version) v FROM skill_version WHERE skill = ? AND content_hash = ?');
  // 文の準備(prepare)は、くり返しの前に 1 回だけ行う(表 sf_check は、トリガーが多く、準備に時間がかかる。行ごとに準備すると、履歴の行の数だけ、その時間がかかる)
  const insCheck = db.prepare('INSERT INTO sf_check(skill, ran_at, kind, content_hash, result, passed, failed, undecided, skipped, record, version) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
  const insTest = db.prepare('INSERT INTO sf_check_test(skill, ran_at, whole_scope, conditions_scope, conditions_passed, conditions_outside, completed_runs) VALUES(?,?,?,?,?,?,?)');
  const insProblem = db.prepare('INSERT INTO sf_check_problem(skill, ran_at, kind, case_no, result, reason) VALUES(?,?,?,?,?,?)');
  db.exec('SAVEPOINT history'); const later = new Set([...(opt.elsewhere ?? [])].map((n) => n.normalize('NFC')));
  for (const { skill } of cat.prepare('SELECT skill FROM skill_check UNION SELECT skill FROM skill_check_problem ORDER BY 1').all()) { if (names.has(skill) || later.has(skill.normalize('NFC'))) continue;
    // 名前の変更の記録がある名前も、今の名前とは別の行にする。旧の側に置くので、新のスキルだけに掛かる決まりは当たらない(中身を持たないため)
    db.prepare("INSERT INTO skill(name, form, status) VALUES(?, 'そのほか', '廃止')").run(skill); db.prepare('INSERT INTO sf_old_skill(skill) VALUES(?)').run(skill); names.add(skill); stat.retired.push(skill); }
  for (const r of cat.prepare('SELECT * FROM skill_check ORDER BY ran_at').all()) {
    if (!names.has(r.skill)) { stat.waiting[r.skill] = (stat.waiting[r.skill] ?? 0) + 1; continue; } const version = r.content_hash == null ? null : ver.get(r.skill, r.content_hash).v;
    insCheck.run(r.skill, r.ran_at, r.kind, r.content_hash, r.result, r.passed, r.failed, r.undecided, r.skipped, r.record ?? null, version);
    stat.checks++; if (version != null) stat.withVersion++;
    if (r.kind === 'テスト' && r.whole_scope != null) insTest.run(r.skill, r.ran_at, r.whole_scope, r.conditions_scope, r.conditions_passed, r.conditions_outside, r.completed_runs);
  }
  // 元の履歴には、理由が空の文字の行がある(本物の履歴では 3 行)。表 sf_check_problem は空の理由を受け付けないので、理由がないことを文で書いて入れる
  // テストの不合格と判定できないケースは、元の DB の表 test_result が持つ(表 skill_check_problem は、テストのほかの検査の指摘だけを持つ)。表 test_result のない古い写しでは、skill_check_problem だけを読む
  const cases = cat.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'test_result'").get() ? " UNION ALL SELECT skill, ran_at, 'テスト', case_no, result, reason FROM test_result WHERE result IN ('不合格', '判定できない')" : '';
  for (const p of cat.prepare(`SELECT skill, ran_at, kind, case_no, result, reason FROM skill_check_problem${cases}`).all()) {
    if (!names.has(p.skill)) continue;
    insProblem.run(p.skill, p.ran_at, p.kind, p.case_no, p.result, p.reason?.trim() ? p.reason : '元の記録に、理由は書かれていない'); stat.problems++;
  }
  db.exec('RELEASE history'); return stat;
}
