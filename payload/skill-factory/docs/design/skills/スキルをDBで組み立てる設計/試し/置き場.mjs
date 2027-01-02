// 目的: 「DB を直すと、SKILL.md と保存用のテキストが自動で変わる」流れの部品。置き場は、次の 3 つを持つフォルダ。
//   skills.db   : 人と AI が直す相手の DB(git に置かない)
//   保存用/     : DB から自動で書き出す、git に残すためのテキスト(JSON Lines と、部品のファイル)
//   書き出し/   : DB から自動で書き出す、スキルのフォルダ(SKILL.md、流れ.md、合格の条件.md、構成.md、部品の写し、guide.html)
// guide.html は、書き出したフォルダから、環境変数 GUIDE_GENERATOR の generate-guide.mjs が作る
// 読むもの: 置き場、../schema.sql
// 書くもの: 置き場の中だけ
import { getFile, partOf, split } from '../確かめ/まとめ.mjs';
import { loadRules } from '../確かめ/規約とhook.mjs';
import { writeShape } from './新の形.mjs'; import { bundleGuideName, bundleGuideVersion, recordBundleGuides } from './zipの案内.mjs';
import { beforeTypes, fillLine, newType, syncTypes } from '../確かめ/型.mjs'; import '../確かめ/文の表.mjs'; import { openForms } from '../確かめ/文の形.mjs'; import { defineFileBody, moveScreens } from '../確かめ/画面のファイル.mjs';
import { fast } from '../確かめ/速い接続.mjs';
import { foldSteps, unfoldSteps } from '../確かめ/共通step.mjs';
import { EXT, hooks } from './拡張.mjs';
import { dbFile } from './設定.mjs'; // ほかの部品より先に読み込む(設定に書いたツールの場所を、環境変数に入れる)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { COMMON_DIR, MissingTool, backSkills, keepScriptReads, takeScriptReads, buildCommonFiles, refreshCommonLinks } from '../確かめ/lib.mjs';
import { refreshDup } from '../確かめ/重複.mjs';
import { addOp } from '../確かめ/操作.mjs';
import { exportDoc, importDoc } from '../確かめ/雛形.mjs';
import { placedKey, placeDirs, skillDir, skillPlace, resolver, pendingVersions, writeSkillFile, ETC, FILE_TOKEN, GUIDE_HTML, buildSkillFiles, componentBody, guideSampleGaps, insert, nowStamp, nowStampSec, openDb, q, scriptFacts, SCHEMA, setComponentRefs, sha, stampVersions, tokenizeFile } from '../確かめ/lib.mjs';
import { dumpSource, insertLine, loadSource, numberer, refreshFacts, symbolizer } from '../確かめ/保存用.mjs';
import { commandFindings, findingKey, recordChecks, toolVersion } from './調べる.mjs';
import { fillRuleColumns, scriptPath, stepCommands } from '../確かめ/規約の列.mjs';
import { hit, keep, load, memo, save } from '../確かめ/控え.mjs';
import { LIST_DIR, LIST_PAGE, LIST_WHY, hasList, importToolkit, toolkit, writeListPage } from '../ページ/置き場から作る.mjs';
import { writeNeedRuns } from './ない状態で動かす.mjs';
import { WORD_COLS, checkChanged, findingAt, lintKey, lintRows, rowKey, snapshot, storeFindings, textRows, textlintTool, wordKeys } from './文を調べる.mjs';
import { TOKENIZER, actions, looseWords, sentences } from './文を調べる.mjs';
import { collect, readSkillTree, safetyFindings } from './調べる.mjs';
import { branchesOf } from '../確かめ/枝.mjs'; import { copySource } from './元と比べる.mjs';
import { SWITCH_OPS, applySwitch, backRows, placeBack, refuseBackRows } from './旧へ戻す.mjs';

// DB のファイルの場所は、このフォルダの外の設定ファイルが決める(設定.mjs)。設定がないときは、置き場のフォルダの中の、独自の DB
export const dbPath = (home) => dbFile(home);
export const SAVED = '保存用'; export const OUT = '書き出し'; export const DIST = '配る書き出し'; export const OLD = '旧'; // 旧は、AI が読み込む置き場(書き出し)の外に置く
export class Stop extends Error {}
export const SCHEMA_VERSION = Number(/VALUES\('表の形の版', '(\d+)'\)/.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'))[1]);
const stop = (why) => { throw new Stop(why); };
// ---- つなぐ先の DB は、ほかの表を持つ DB でもよい。この設計の表(schema.sql が作る表、ビュー、トリガー、索引)だけを、自分の物として扱う ----
const OWN = [...SCHEMA.matchAll(/^CREATE (?:UNIQUE )?(TABLE|VIEW|TRIGGER|INDEX) (\w+)/gm)].map((m) => ({ type: m[1].toLowerCase(), name: m[2] }));
const hasOurs = (db) => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sf_meta'").get());
// この設計の表を持たない DB の中の、この設計の表と同じ名前の物
const clashes = (db) => { const names = new Set(OWN.map((o) => o.name)); return q(db, 'SELECT name FROM sqlite_master').map((r) => r.name).filter((n) => names.has(n)); };
// DB のファイルを開く。待つ時間(180 秒)は、最初の読み取りより先に決める。先に読むと、同時に動く別のコマンドが DB を閉じて WAL を片付ける間に重なったとき、待たずに「database is locked」で落ちる
const connect = (file, home) => { const db = fast(openForms(file)); db.exec('PRAGMA busy_timeout = 180000'); defineFileBody(db, home); return db; };
// DB につなぐ。ファイルがなければ、空の DB を作る。この設計の表がない DB には、名前が重なる物がないときだけ、表を作る。重なる物があるときと、表の形の版が違うときは、何も書かずに止まる
function attach(file, home) {
  fs.mkdirSync(path.dirname(file), { recursive: true }); const db = connect(file, home); db.exec('PRAGMA foreign_keys = ON; PRAGMA recursive_triggers = ON');
  // 読むだけの長い確かめが、書く側を待たせないように、DB のファイルを WAL にする(DB のファイルに残る設定。DB のファイルは、同期のフォルダに置かない)
  db.exec('PRAGMA journal_mode = WAL');
  try { if (hasOurs(db)) stop(`${file} には、もう、この設計の表がある`); const c = clashes(db); if (c.length) stop(`つなぐ先の DB(${file})に、この設計の表と同じ名前の物がある: ${c.slice(0, 8).join('、')}${c.length > 8 ? ` ほか ${c.length - 8} 個` : ''}。何も書いていない`);
    db.exec('BEGIN'); try { db.exec(SCHEMA); loadRules(db); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } return db; } catch (e) { db.close(); throw e; }
}
// 表をまだ作っていないか。DB のファイルがないときと、ほかの表だけを持つ DB のときに、真
export function isNew(home) { if (!fs.existsSync(dbPath(home))) return true; const db = openForms(dbPath(home), { readOnly: true }); try { return !hasOurs(db); } finally { db.close(); } }
// 表だけを作って開く。ほかの表を持つ DB は、その表と行を変えず、名前が重なる物があれば、何も書かずに止まる
export function createTables(home) {
  const file = dbPath(home); if (!fs.existsSync(file)) return openDb(file);
  const db = fast(openForms(file)); db.exec('PRAGMA busy_timeout = 180000; PRAGMA recursive_triggers = ON');
  try { const c = clashes(db); if (c.length) stop(`つなぐ先の DB(${file})に、この設計の表と同じ名前の物がある: ${c.slice(0, 8).join('、')}。何も書いていない`);
    db.exec('BEGIN'); try { db.exec(SCHEMA); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } return db; } catch (e) { db.close(); throw e; }
}
// この設計の表、ビュー、トリガー、索引の定義の全部の、中身の値。開くたびに、schema.sql から作った値と比べる(制約やトリガーを消した DB を、見つける)
const defsOf = (db) => { const names = new Set(OWN.map((o) => o.name)); return sha(Buffer.from(q(db, 'SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY type, name').filter((r) => names.has(r.name)).map((r) => `${r.type}\0${r.name}\0${r.sql}`).join('\n'))); };
let wanted = null; const wantDefs = () => { if (wanted === null) { const m = openForms(':memory:'); m.exec(SCHEMA); wanted = defsOf(m); m.close(); } return wanted; };
export function open(home) {
  if (!fs.existsSync(dbPath(home))) stop(`${dbPath(home)} がない。作り直すコマンドで、保存用のテキストから DB を作ってください。`);
  const db = connect(dbPath(home), home);
  if (!hasOurs(db)) { const c = clashes(db); db.close(); stop(c.length ? `つなぐ先の DB(${dbPath(home)})に、この設計の表と同じ名前の物がある: ${c.slice(0, 8).join('、')}。何も書いていない` : `${dbPath(home)} に、この設計の表がない。直しの JSON の行(旧のスキルを取り込む、新しいスキルを始める)で、表を作ってください。`); }
  // 2 つの直すコマンドが重なったときは、あとのコマンドが、前のコマンドの終わりを待つ(時間は connect が決める)。置き換え(REPLACE)が古い行を消すときも、DELETE のトリガーを動かす
  db.exec('PRAGMA foreign_keys = ON; PRAGMA recursive_triggers = ON');
  const have = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sf_meta'").get() ? Number(db.prepare("SELECT value FROM sf_meta WHERE key = '表の形の版'").get()?.value ?? 0) : 0; // 表の形の版は、自分の表 sf_meta に持つ
  if (have === SCHEMA_VERSION && defsOf(db) !== wantDefs()) { db.close(); stop(`置き場の DB(${dbPath(home)})の、表、ビュー、トリガー、索引の定義が、schema.sql と違う(消されたか、書き換えられた物がある)。何も書いていない。作り直すコマンドで、保存用のテキストから DB を作り直してください。`); }
  // 拡張の表を持つ DB は、同じ拡張を指定したときだけ開く(指定がないまま書き出すと、拡張の行が、保存用のテキストから落ちる)
  const ext = have ? db.prepare("SELECT value FROM sf_meta WHERE key = '拡張'").get()?.value : undefined;
  if (ext !== undefined && ext !== EXT.name) { db.close(); stop(`置き場の DB は、拡張「${ext}」で作った。環境変数 SKILL_EXTENSION に、その拡張のモジュールを指定する`); }
  if (have !== SCHEMA_VERSION) { db.close(); stop(`置き場の DB の表の形の版(${have})が、schema.sql の版(${SCHEMA_VERSION})と違う。作り直すコマンドで、保存用のテキストから DB を作り直してください。`); }
  takeScriptReads(q(db, 'SELECT * FROM script_read')); return db;
}
// 中身の行の hash が、body の SHA-256 と同じかを確かめる(SQLite に SHA-256 の関数がないので、コマンドが確かめる)
function badHashes(db) { return q(db, 'SELECT hash, body FROM content WHERE file IS NULL').filter((r) => sha(Buffer.from(r.body)) !== r.hash).map((r) => r.hash); }

// ひな形の版。guide.html を作るスクリプト(generate-guide.mjs)と、その隣の assets/ の CSS と JS の中身の値。HTML のひな形、CSS、JS は、git のファイルのままで、DB には版だけを書く。スキルのフォルダの画面のファイルは、保存用/ のファイルが持ち、DB はパスとハッシュだけを持つ(画面のファイル.mjs)
export function templateVersion() {
  const gen = process.env.GUIDE_GENERATOR; if (!gen || !fs.existsSync(gen)) stop('guide.html を作る generate-guide.mjs の場所を、環境変数 GUIDE_GENERATOR で渡してください。');
  const assets = path.join(path.dirname(gen), '..', 'assets'); const h = crypto.createHash('sha256'); h.update(fs.readFileSync(gen));
  for (const f of fs.existsSync(assets) ? fs.readdirSync(assets).sort() : []) if (fs.statSync(path.join(assets, f)).isFile()) h.update(`${f}\0`).update(fs.readFileSync(path.join(assets, f)));
  return h.digest('hex').slice(0, 12);
}
// 動かしたスクリプトが落ちたときに、出力が「パッケージがない」と言う名前のうち、ツールの置き場に本当にない物があれば、足りないツールとして止める(スキルの中身の誤りと、ツールの不足を、取り違えない)
function missingIn(text, base) { const names = [...String(text ?? '').matchAll(/Cannot find (?:package|module) '((?:@[\w.-]+\/)?[\w][\w.-]*)/g)].map((m) => m[1]).filter((n) => !fs.existsSync(path.join(base, 'node_modules', n))); if (names.length) throw new MissingTool([...new Set(names)]); }
// ---- DB の中身から、書き出すファイルの全部を作る(まだ書かない)。record が真のときは、guide.html を作った記録を DB に書く ----
function render(db, dir, record = false) {
  dumpSource(db, path.join(dir, SAVED));
  // 雛形の文書(op「雛形の文書を入れる」で入れた物)を、今の雛形の表から書き出す
  for (const { form } of q(db, 'SELECT DISTINCT form FROM template_doc_line ORDER BY form')) { const to = path.join(dir, SAVED, '雛形', `${form}.md`); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, exportDoc(db, form)); }
  for (const s of q(db, "SELECT name FROM skill WHERE status = '現役' ORDER BY name")) for (const [p, body] of buildSkillFiles(db, s.name)) {
    const to = path.join(dir, OUT, skillDir(db, s.name), p); writeSkillFile(to, p, body);
    if (process.env.FAIL_AT === '書き出しの途中' && p === 'SKILL.md') throw new Error('確かめのために、書き出しの途中で失敗させた');
  }
  // 共通のファイルは、スキルのフォルダの隣の「共通/」に、1 つだけ書く(スキルは、../共通/<パス> で読む)。guide.html を作る前に書く(見本を作るスクリプトが、共通のファイルを読むことがある)
  for (const at of placeDirs(db)) for (const [p, body] of buildCommonFiles(db)) writeSkillFile(path.join(dir, OUT, at, COMMON_DIR, p), p, body); // 置き場ごとに 1 つ
  // guide.html は、書き出したフォルダの SKILL.md、スクリプトの頭、構成.md、認定.json から、今の generate-guide.mjs が作る
  // record が真のときだけ、案内を作るスクリプトを動かして、作った中身を、表 guide_build に入れる。偽のとき(確かめ)は、DB の中身を、そのまま書き出す
  // 作り直すのは、古い案内(作ったあとに、中身の値、検査の結果、ひな形のどれかが変わった物。ビュー guide_stale と同じ決まり)だけ。古くない案内は、表 guide_build の中身を、もう書き出してある
  /* 検査の行(表 sf_check)が 1 行もなければ、どのスキルのマークも空(ビュー guide_marks は、検査の行のあるマークだけを並べる)。大きいビューを読み解かない */ const nowMarks = record ? new Map(q(db, db.prepare('SELECT 1 FROM sf_check LIMIT 1').get() ? 'SELECT c.skill, c.content_hash, m.marks FROM skill_current c JOIN guide_marks m ON m.skill = c.skill' : "SELECT c.skill, c.content_hash, '' AS marks FROM skill_current c").map((r) => [r.skill, r])) : null; const made = record ? templateVersion() : null; const sameTemplate = record && db.prepare('SELECT version v FROM guide_template WHERE id = 1').get()?.v === made;
  const fresh = (skill) => { const b = db.prepare('SELECT content_hash, marks, template_version FROM guide_build WHERE skill = ?').get(skill); const n = nowMarks.get(skill); return sameTemplate && b && n && b.content_hash === n.content_hash && b.marks === n.marks && b.template_version === made; };
  for (const f of record ? q(db, "SELECT skill FROM skill_file WHERE source = 'ほかのスクリプトが作る' AND path = ? ORDER BY skill", GUIDE_HTML).filter((x) => !fresh(x.skill)) : []) {
    const gen = process.env.GUIDE_GENERATOR; if (!gen || !fs.existsSync(gen)) stop('guide.html を作る generate-guide.mjs の場所を、環境変数 GUIDE_GENERATOR で渡してください。');
    const at = path.join(dir, OUT, skillDir(db, f.skill));
    // 見本を作るコマンドが、スキルごとのツール(mustache など)を使うスキルがある。作る間だけ、共有の置き場のツールを、スキルのフォルダの .tools につなぐ(書き出すファイルには入れない)
    const shared = process.env.SKILL_DATA_CHECK_TOOLS ?? '/run/current-system/sw/share/skill-tools'; const toolDir = path.join(at, '.tools'); const linked = !fs.existsSync(toolDir) && fs.existsSync(path.join(shared, 'node_modules'));
    if (linked) { fs.mkdirSync(toolDir); fs.symlinkSync(path.join(shared, 'node_modules'), path.join(toolDir, 'node_modules')); }
    // 1 本だけの登録では、書き出した共通のフォルダが、見本を作るスクリプトの読む物の全部を持たない。環境変数 SKILL_COMMON_SOURCE があるときは、元の共通のフォルダを隣に置いた写しで作る
    const source = process.env.SKILL_COMMON_SOURCE; const beside = source && fs.existsSync(source) ? fs.mkdtempSync(path.join(os.tmpdir(), '案内を作る-')) : null; let from = at;
    if (beside) { from = path.join(beside, path.basename(at)); fs.cpSync(at, from, { recursive: true, verbatimSymlinks: true }); fs.cpSync(source, path.join(beside, '共通'), { recursive: true }); }
    let r; try { r = spawnSync(process.execPath, [gen, from, path.join(at, GUIDE_HTML)], { encoding: 'utf8' }); } finally { if (beside) fs.rmSync(beside, { recursive: true, force: true }); if (linked) fs.rmSync(toolDir, { recursive: true, force: true }); }
    if (r.status !== 0) missingIn(r.stderr, shared);
    if (r.status !== 0) stop(`${f.skill} の guide.html を作れない(generate-guide.mjs の終了コード ${r.status}): ${(r.stderr || '').trim().split('\n').pop()}`);
    // 見本の行が指す最終出力が、guide.html のカードの説明になっているかを確かめる(最終出力の名前だけを直すと、作るスクリプトが、見本と出力を結び付けられなくなる)
    const gaps = guideSampleGaps(db, f.skill, fs.readFileSync(path.join(at, GUIDE_HTML), 'utf8'));
    if (gaps.length) stop(`${f.skill} の guide.html に、最終出力の見本として出るはずの見本が、出ていない: ${gaps.join('、')}。最終出力の名前を直したときは、見本のファイルの名前と、最終出力の表の見分け方も直してください。`);
    if (record) {
      const cur = nowMarks.get(f.skill);
      db.prepare('DELETE FROM guide_build WHERE skill = ?').run(f.skill);
      insert(db, 'guide_build', { skill: f.skill, content_hash: cur.content_hash, marks: cur.marks, template_version: made, made_at: nowStamp(), html: fs.readFileSync(path.join(at, GUIDE_HTML)) });
    }
  }
  // zip ごとの案内。record が真のときだけ作り直して、表 bundle_guide_build に入れる。配る書き出しの直下に、DB の中身をそのまま書く(スキルのフォルダには置かない)
  if (record) recordBundleGuides(db, nowStamp());
  for (const g of q(db, 'SELECT bundle, html FROM bundle_guide_build ORDER BY bundle')) { fs.mkdirSync(path.join(dir, DIST), { recursive: true }); fs.writeFileSync(path.join(dir, DIST, bundleGuideName(g.bundle)), Buffer.from(g.html)); }
  if (record) { db.exec('DELETE FROM guide_template'); insert(db, 'guide_template', { id: 1, version: made }); }
  fs.mkdirSync(path.join(dir, OUT), { recursive: true });
  // 配る書き出し: 配る md を SKILL.md だけにした形(新の形.mjs の writeShape)で書く。リファレンス、合格の条件、手順の進め方の文は、スキルごとの data.json と 共通/文書.json に入る。公開しないスキル(一覧の publish が 0)は、書かない。書き出し(全部のファイル)は、登録の側が、テストを動かすフォルダとして使う
  // 旧へ戻しているスキルは、旧の中身(表 back_file)をそのまま置く(下の placeBack)。旧のスキルは、共通のリファレンスを md で読むので、同じ置き場に 1 本でもある間は、その置き場の共通のリファレンスの md を残す(共通/ は、置き場ごとにあるので、ほかの置き場は変えない)
  { const back = new Set(backSkills(db)); const list = q(db, "SELECT k.name FROM skill k WHERE k.status = '現役' AND NOT EXISTS (SELECT 1 FROM catalog_skill h WHERE h.skill = k.name AND h.publish = 0) ORDER BY k.name").map((r) => r.name).filter((n) => !back.has(n));
    // zip に入らないスキルは、zip ごとの案内がないので、スキルごとの案内(guide.html)を残す
    const inZip = new Set(q(db, 'SELECT DISTINCT skill FROM bundle_skill_all').map((r) => r.skill));
    // 置き場ごとに、スキルのフォルダと、隣の 共通/ を書く(同じ名前のスキルが、別の置き場にもあるため)
    const isAt = (n, at) => path.posix.dirname(skillDir(db, n)) === (at || '.');
    for (const at of placeDirs(db)) writeShape(db, list.filter((n) => isAt(n, at)), path.join(dir, DIST, at), { name: DIST, keepShared: [...back].some((n) => isAt(n, at)) ? () => true : undefined, keepGuide: (n) => !inZip.has(n) }); }
  placeBack(db, path.join(dir, OUT), path.join(dir, DIST));
  fs.mkdirSync(path.join(dir, DIST), { recursive: true });
  // 一覧のページ: 一覧のデータを取り込んだ DB では、直しと同じトランザクションの中で、DB とひな形から作り直す(要件 F8)
  writeListPage(db, dir, path.join(dir, OUT));
}
// ---- 書き出したファイルを、置き場のファイルと入れ替える。失敗したら、入れ替える前に戻す ----
function swap(home, staged, commit) {
  const moved = [];
  try {
    for (const name of [SAVED, OUT, DIST, ...(fs.existsSync(path.join(staged, LIST_DIR)) ? [LIST_DIR] : [])]) {
      const cur = path.join(home, name); const old = path.join(home, `.${name}.前`);
      fs.rmSync(old, { recursive: true, force: true });
      if (fs.existsSync(cur)) fs.renameSync(cur, old);
      moved.push({ cur, old });
      fs.renameSync(path.join(staged, name), cur);
      if (process.env.FAIL_AT === '入れ替えの途中') throw new Error('確かめのために、入れ替えの途中で失敗させた');
    }
    commit();
  } catch (e) {
    for (const m of moved.reverse()) { fs.rmSync(m.cur, { recursive: true, force: true }); if (fs.existsSync(m.old)) fs.renameSync(m.old, m.cur); }
    throw e;
  }
  for (const m of moved) fs.rmSync(m.old, { recursive: true, force: true });
}
// ---- 知らせなく消える手の直しを止める。直しを当てる前に、置き場のファイルのうち、DB の中身と違う物(手で直した物、足した物、消した物、git で取り込んだだけの保存用)を集めておき、入れ替える直前に、直したあとの中身とも違う物が 1 つでもあれば、止まる ----
// 直したあとの中身と同じになる物(手で直したのと同じ直しを DB に入れた、書き出しのフォルダを「旧のスキルをフォルダに合わせる」に渡した)は、消えないので、止めない。フォルダごとないときは、手の直しではないので、見ない
const NOT_HAND = ['.tools', 'node_modules', '.DS_Store'];
const filesIn = (base, rel = '') => (fs.existsSync(path.join(base, rel)) ? fs.readdirSync(path.join(base, rel), { withFileTypes: true }).filter((e) => !NOT_HAND.includes(e.name)).flatMap((e) => (e.isDirectory() ? filesIn(base, path.posix.join(rel, e.name)) : [path.posix.join(rel, e.name)])) : []);
const bodyAt = (dir, name, p) => { const f = path.join(dir, name, p); return fs.existsSync(f) ? fs.readFileSync(f) : null; };
const sameBody = (a, b) => (a === null || b === null ? a === b : a.equals(b));
// 一覧のページは、置き場と、作った側の、両方にページがあるときだけ比べる(作る部品がなかったときに置いた「作れない理由」のファイルは、手の直しではない)
const diffFrom = (home, staged) => [OUT, DIST, SAVED, ...([home, staged].every((d) => fs.existsSync(path.join(d, LIST_DIR, LIST_PAGE))) ? [LIST_DIR] : [])].filter((name) => fs.existsSync(path.join(home, name)))
  .flatMap((name) => [...new Set([...filesIn(path.join(home, name)), ...filesIn(path.join(staged, name))])].sort().map((p) => ({ name, p, disk: bodyAt(home, name, p), made: bodyAt(staged, name, p) }))).filter((x) => !sameBody(x.disk, x.made))
  .map((x) => ({ name: x.name, p: x.p, disk: x.disk, how: x.disk === null ? '消されている' : x.made === null ? 'DB にないファイルがある' : '中身が違う' }));
export function handEdits(home, db) { const staged = fs.mkdtempSync(path.join(home, '.直す前-')); try { render(db, staged); return diffFrom(home, staged); } finally { fs.rmSync(staged, { recursive: true, force: true }); } }
export const handLines = (list) => [...list.slice(0, 20).map((x) => `  - ${x.name}/${x.p}: ${x.how}`), ...(list.length > 20 ? [`  - ほか ${list.length - 20} 個(全部は、直しの JSON を渡さずに動かすと出る)`] : [])].join('\n');
const lostBy = (hand, staged) => hand.filter((x) => !sameBody(x.disk, bodyAt(staged, x.name, x.p)));
function stopLost(lost) {
  if (lost.length) stop(`DB の中身と違うファイルが ${lost.length} 個ある。このまま書き出すと、その中身が消えるので、止めた:\n${handLines(lost)}\n次にすること: 残す直しは、同じ直しを、直しの JSON にして渡す(直したあとの中身とファイルが 1 字も違わなければ、通る。正がファイルのスキルは、「旧のスキルをフォルダに合わせる」)。保存用のファイルを git で取り込んだときと、違うファイルの中身を使わないときは、--作り直す を付けて動かす(使わないファイルの写しは、置き場の「${KEPT}/」に残る)`);
}
// 作り直すときは、保存用のテキストを正とするので、止めない。消えるファイルの写しを残して、名前を出す
const KEPT = '作り直す前のファイル';
function keepLost(home, lost) {
  const have = lost.filter((x) => x.disk !== null); if (!have.length) return; const to = path.join(home, KEPT, nowStampSec());
  for (const x of have) { const f = path.join(to, x.name, x.p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, x.disk); }
  console.log(`作り直した中身と違うファイルが ${have.length} 個あった。写しを残した(${to}):\n${handLines(have)}`);
}
// hand は、直しを当てる前に集めた、DB の中身と違うファイル。keep は、止めずに写しを残すとき(hand がないときは、作った中身と違うファイルの全部の写しを残す)
function publish(home, db, commit, { hand = null, keep = false } = {}) {
  const staged = path.join(home, '.書き出し中'); fs.rmSync(staged, { recursive: true, force: true });
  try {
    keepScriptReads(db); render(db, staged, true); const lost = lostBy(hand ?? (keep ? diffFrom(home, staged) : []), staged); if (keep) keepLost(home, lost); else stopLost(lost);
    swap(home, staged, () => { moveScreens(db, home); commit(); });
  } finally { fs.rmSync(staged, { recursive: true, force: true }); }
}

// ---- 検査。直す前と比べて、新しい違反がないことを確かめる ----
// 働きの違反には、使える物の名前と文を付ける
const workFix = (db, v) => { const f = db.prepare("SELECT fix FROM work_hit WHERE rule || ' | ' || skill || ' | ' || target = ?").get(v)?.fix; return f ? ` | 直し方: ${f}` : ''; };
// ビュー violation_refuse に、枝(確かめ/枝.mjs)ごとに聞く。まとめて聞くのと同じ答えで、時間は 3 分の 1 ほど。hit を渡すと、当たりのあった枝の番号を入れ、only を渡すと、その番号の枝だけを聞く
const viewSql = (db, name) => db.prepare("SELECT sql FROM sqlite_master WHERE type = 'view' AND name = ?").get(name).sql;
function violations(db, { hit, only } = {}) {
  const parts = branchesOf(viewSql(db, 'violation')); const refuse = viewSql(db, 'violation_refuse').replace(/^CREATE VIEW \w+ AS\s/, ''); const line = (r) => `${r.rule} | ${r.skill} | ${r.target}`;
  if (!parts || refuse.split('FROM violation v').length !== 2) return new Set(q(db, 'SELECT rule, skill, target FROM violation_refuse').map(line)); const out = new Set();
  parts.forEach((b, i) => { if (only && !only.has(i)) return; const rows = q(db, refuse.replace('FROM violation v', () => `FROM (WITH v(rule, skill, target) AS (${b}\n) SELECT rule, skill, target FROM v) v`)); if (rows.length) hit?.add(i); for (const r of rows) out.add(line(r)); });
  return out;
}
// 版の登録では止まらない抜け。直すコマンドが、直しのあとに新しく増えた件だけを止める(要件 H1)。取り込んだ古い履歴(中身の値のない検査)は、前からあるので、止めない。違反は、当たる決まりの枝だけに聞く(枝が見つからないときは、ビューの全部に聞く)
const LOOSE = ['テストの数のないテストの検査', 'どの部品も指さない中身'];
const looseRows = (db) => {
  const names = LOOSE.map((r) => `'${r}'`); const parts = branchesOf(viewSql(db, 'violation')); const mine = parts?.filter((b) => names.some((n) => b.includes(n))) ?? [];
  const from = names.every((n) => mine.some((b) => b.includes(n))) ? mine.map((b) => `(WITH v(rule, skill, target) AS (${b}\n) SELECT rule, skill, target FROM v)`) : ['violation'];
  return [...from.flatMap((f) => q(db, `SELECT rule, skill, target FROM ${f} WHERE rule IN (${names.join(', ')})`)), ...q(db, "SELECT '中身の値のないテストの検査' AS rule, skill, ran_at AS target FROM sf_check WHERE kind = 'テスト' AND content_hash IS NULL")].map((r) => `${r.rule} | ${r.skill} | ${r.target}`);
};
// スクリプトの import の先が、同じスキルの割り当てにあるか(DB の制約では書けないので、コマンドが確かめる)
export function brokenImports(db) {
  const out = new Set(); const shared = new Set(q(db, "SELECT name FROM component WHERE name GLOB 'shared/共通/*'").map((r) => r.name)); const paths = new Set(q(db, 'SELECT skill, path FROM skill_file').map((r) => `${r.skill}\n${r.path}`));
  for (const f of q(db, "SELECT f.skill, f.path, f.component, p.templated, c.body FROM skill_file f JOIN component p ON p.name = f.component JOIN content_body c ON c.hash = p.hash WHERE f.path GLOB 'scripts/*'")) {
    let body; try { body = componentBody(db, f.skill, f.component, f.body, f.templated); } catch { continue; } // 指す先のない参照記号は、ビューの決まり 24 が出す
    // ../共通/ の先は、スキルの割り当てでなく、共通のフォルダの部品(shared/共通/…)にある
    for (const target of scriptFacts(f.path, body).imports) if (!paths.has(`${f.skill}\n${target}`) && !(target.startsWith('../共通/') && shared.has(`shared/${target.slice(3)}`))) out.add(`import の先のファイルがない | ${f.skill} | ${f.path} → ${target}`);
  }
  return out;
}

// ---- 規約違反を止めるDB制約が使う、ツールの結果を書く。ツールは、結果を、表 scan_run と scan_hit に書くだけで、版の登録を止めない(止めるのは、トリガー) ----
// list は、調べる中身({ skill, hash })の一覧。extra は、非同期のツール(品質の検査の部品の、動かさずに決まる条件)の結果: skill → [{ item, ok, evidence }]
export function writeScans(db, list, extra = new Map()) {
  if (!list.length) return; const at = nowStamp(); const rows = textRows(db, { bodies: true }); const users = new Map();
  for (const f of q(db, 'SELECT skill, component FROM skill_file WHERE component IS NOT NULL')) users.set(f.component, [...(users.get(f.component) ?? []), f.skill]);
  for (const f of q(db, 'SELECT DISTINCT u.skill, c.component FROM sf_skill_common u JOIN sf_common_file c ON c.path = u.path')) users.set(f.component, [...(users.get(f.component) ?? []), f.skill]); // 共通のファイルの指摘は、使うスキルの全部の指摘になる
  const owner = new Map([...textRows(db, { cols: WORD_COLS }), ...rows].map((r) => [rowKey(r), r.tbl === 'component' ? users.get(r.pk) ?? [] : r.skill ? [r.skill] : []]));
  // 拡張が配る決まったファイルを、1 字も変えずに持つ部品は、書き手が直せないので、文の指摘をスキルに付けない
  const fixed = hooks.given?.() ?? new Set(); const given = new Set(rows.filter((r) => r.tbl === 'component' && r.col === 'body' && !r.pk.endsWith('.md') && fixed.has(r.text)).map(rowKey));
  const found = q(db, "SELECT source, tbl, col, pk, text, message FROM finding WHERE source IN ('textlint', '書かない語', '切れたリンク') ORDER BY pk, line"); const imports = [...brokenImports(db)]; const cmds = commandFindings(db);
  const uses = Map.groupBy(q(db, 'SELECT skill, path, hash FROM sf_skill_common ORDER BY skill, path'), (r) => r.skill); // ビューは、1 本を聞いても全スキルの分をたどるので、1 回だけ聞く
  const side = new Map(q(db, 'SELECT skill, side FROM skill_side').map((r) => [r.skill, r.side]));
  const run = db.prepare('INSERT INTO scan_run(skill, content_hash, tool, ran_at, tool_version) VALUES(?,?,?,?,?)'); const hit = db.prepare('INSERT INTO scan_hit(skill, content_hash, tool, hit) SELECT ?1, ?2, ?3, ?4 WHERE NOT EXISTS (SELECT 1 FROM scan_hit x WHERE x.skill = ?1 AND x.content_hash = ?2 AND x.tool = ?3 AND x.hit = ?4)');
  for (const { skill, hash } of list) {
    // 今の版と、これから登録する中身のほかの結果は、消す(旧のスキルの比べに使うのは、前の版の結果だけ)
    db.prepare("DELETE FROM scan_run WHERE skill = ?1 AND (content_hash IS NOT (SELECT c.content_hash FROM skill_current c WHERE c.skill = ?1) OR (content_hash = ?2 AND tool IN (SELECT name FROM scan_tool WHERE side <> '検査')))").run(skill, hash);
    const put = (tool, hits) => { run.run(skill, hash, tool, at, toolVersion(tool)); for (const h of hits) hit.run(skill, hash, tool, String(h)); }; // 切り詰めない(長い行の終わりにある指摘の文が消えると、前からある指摘と、新しい指摘を、見分けられない)
    const mine = (source) => found.filter((f) => f.source === source && !(source === 'textlint' && given.has(rowKey(f))) && (owner.get(rowKey(f)) ?? []).includes(skill));
    if (textlintTool()) put('textlint', mine('textlint').map(lintKey)); // textlint がないときは、結果を書かない(トリガーが、版の登録を止める)
    put('書かない語', wordKeys(mine('書かない語'))); put('文に書いたパスの先', mine('切れたリンク').map(lintKey)); put('import の先', imports.filter((v) => v.split(' | ')[1] === skill));
    // 24、25 は、旧のスキルだけ指摘を書く。新のスキルは、ビュー sf_fact_bad が決めるので、動かした記録だけを書く
    const c = side.get(skill) === '新' ? [] : cmds.filter((x) => x.skill === skill); put('条件 25', c.map(findingKey)); put('条件 24', c.filter((x) => /curl|wget|ダウンロード/.test(x.rule)).map(findingKey));
    put('安全性の検出', safetyHits(db, skill, uses.get(skill) ?? []));
    if (side.get(skill) !== '新') continue;
    for (const e of extra.get(skill) ?? []) put(`条件 ${e.item}`, e.ok ? [] : [e.evidence || '外れ']);
    // 控えがある(1 本だけを入れ替える)ときは、入る物が 1 つも変わっていないスキルの事実を、控えから書く。cmds と uses は、全スキルの分を 1 回で聞いた物なので、そのスキルの分だけを、入る物として比べる
    { const c1 = cmds.filter((x) => x.skill === skill); const u1 = uses.get(skill) ?? []; memo(db, '事実', skill, [hash, c1, u1, cssHash()], (d) => collectFacts(d, skill, hash, c1, u1)); }
    hooks.facts?.(db, skill, hash);
  }
}
// 公開しない名前: この PC の利用者の名前と、環境変数 DANGER_NAME_LIST の一覧の名前。一覧の場所を渡したのに読めないときは、登録を止める
function privateNames() {
  const list = process.env.DANGER_NAME_LIST ? JSON.parse(fs.readFileSync(process.env.DANGER_NAME_LIST, 'utf8')) : {};
  // 管理者(uid 0)の名前 root は、どの Linux にもある名前で、書いた人の名前ではない。クラウドのコンテナでは、書いた人の名前を、一覧で渡す
  const me = os.userInfo(); return [...new Set([...(me.uid === 0 ? [] : [me.username]), ...(list['ユーザー名'] ?? []), ...(list['リポジトリ名'] ?? [])])];
}
// 安全性の当たりを、DB の今の中身から集める。1 件でもあると、トリガー skill_version_no_hit が、版の登録を止める
function safetyHits(db, skill, uses) {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'safety-'));
  try { for (const [p, body] of buildSkillFiles(db, skill)) if (p !== 'guide.html') writeSkillFile(path.join(dir, p), p, body); return [...new Set(safetyFindings(dir, db, readSkillTree(dir, db, skill, uses), privateNames()).map((f) => `${f.file}:${f.line} ${f.message}`))]; }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const cssPath = () => process.env.SKILL_OUTPUT_CSS ?? path.join(os.homedir(), 'agent-home', 'design-systems', 'skill-output', 'skill-output.css'); const cssHash = () => (fs.existsSync(cssPath()) ? sha(fs.readFileSync(cssPath())) : '');
// 新のスキルの事実(場所、値、数)を集めて、表 scan_run、sf_scan_file、sf_fact に書く。合否は、書かない(ビュー sf_fact_bad が決める)。DB の今の中身から、スキルのファイルを一時フォルダに書き出して、部品(検出.mjs)に渡す
// 同梱のテストを動かした事実(パス trace)は、検査を動かしたときにだけ書くので、集め直しの前に読んで、書き戻す。危険の型と秘密の型は、調べる.mjs が、DB の行の型で調べる
// cmds は、commandFindings の結果(全スキルの文とスクリプトを読むので、何本も続けて集めるときは、呼ぶ側が 1 回だけ作って渡す)
export function collectFacts(db, skill, hash, cmds = commandFindings(db), uses = null) {
  const trace = q(db, "SELECT line, kind, val, num FROM sf_fact WHERE skill = ? AND content_hash = ? AND path = 'trace' ORDER BY seq", skill, hash); const had = db.prepare("SELECT file_hash FROM sf_scan_file WHERE skill = ? AND content_hash = ? AND path = 'trace'").get(skill, hash);
  // 一時のフォルダの中に、スキルのフォルダ(下書き)と、その隣の共通のフォルダを作る
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'facts-')); const dir = path.join(root, '下書き'); fs.mkdirSync(dir); for (const [p, body] of buildCommonFiles(db)) writeSkillFile(path.join(root, COMMON_DIR, p), p, body); const css = cssPath();
  try { for (const [p, body] of buildSkillFiles(db, skill)) if (p !== 'guide.html') writeSkillFile(path.join(dir, p), p, body);
    if (fs.existsSync(css)) { db.exec('DELETE FROM sf_css_master'); db.prepare('INSERT INTO sf_css_master(hash) VALUES(?)').run(sha(fs.readFileSync(css, 'utf8').trim())); }
    const au = db.prepare("SELECT val, num FROM sf_fact WHERE skill = ? AND content_hash = ? AND path = 'meta' AND kind = 'audit'").get(skill, hash);
    collect({ db, skill, hash, dir, uses, audit: au && { date: au.val, exit_code: au.num }, danger: true, secrets: true, analyzer: { TOKENIZER, sentences, actions }, commands: cmds.filter((x) => x.skill === skill), un: resolver(db, skill).un });
    if (had) writeTrace(db, skill, hash, trace);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
}
// 依存の検査(check-dependencies.mjs。中で npm audit を動かす)を動かした日と、見つけた所の数を、パス meta に書く
export function writeAudit(db, skill, hash, n) {
  if (!db.prepare("SELECT 1 FROM sf_scan_file WHERE skill = ? AND content_hash = ? AND path = 'meta'").get(skill, hash)) return;
  db.prepare("DELETE FROM sf_fact WHERE skill = ? AND content_hash = ? AND path = 'meta' AND kind = 'audit'").run(skill, hash);
  db.prepare("INSERT INTO sf_fact(skill, content_hash, path, seq, line, kind, val, num) SELECT ?1, ?2, 'meta', coalesce(max(seq), -1) + 1, 0, 'audit', ?3, ?4 FROM sf_fact WHERE skill = ?1 AND content_hash = ?2 AND path = 'meta'").run(skill, hash, new Date().toISOString().slice(0, 10), n);
  db.prepare("UPDATE sf_scan_file SET n = (SELECT count(*) FROM sf_fact f WHERE f.skill = ?1 AND f.content_hash = ?2 AND f.path = 'meta') WHERE skill = ?1 AND content_hash = ?2 AND path = 'meta'").run(skill, hash);
}
// 同梱のテストを動かした事実の行を、パス trace に書く(事実の収集の記録がある中身にだけ書ける)
export function writeTrace(db, skill, hash, rows) {
  if (!db.prepare("SELECT 1 FROM scan_run WHERE skill = ? AND content_hash = ? AND tool = '事実の収集'").get(skill, hash)) return;
  db.prepare("DELETE FROM sf_scan_file WHERE skill = ? AND content_hash = ? AND path = 'trace'").run(skill, hash); db.prepare("INSERT INTO sf_scan_file(skill, content_hash, path, file_hash, n) VALUES(?,?,'trace',?,?)").run(skill, hash, sha(JSON.stringify(rows)), rows.length);
  rows.forEach((r, i) => db.prepare("INSERT INTO sf_fact(skill, content_hash, path, seq, line, kind, val, num) VALUES(?,?,'trace',?,?,?,?,?)").run(skill, hash, i, r.line, r.kind, r.val, r.num));
}
// スキルの検査の事実を書く。条件の検査のプログラムを動かしたこと(表 scan_run)と、検査のプログラムが見つけた所(表 scan_hit)だけを書く。合否は、書かない(DB のビュー check_calc が計算する)
// results は、[{ item, ok, evidence }]。判定できなかった条件(undecided)は、書かない
export function writeFacts(db, skill, hash, results) {
  // 新に切り替えたあとに、版を登録していない中身は、事実の収集の記録を持たないので、ここで集める
  if (db.prepare("SELECT 1 FROM skill_side WHERE skill = ? AND side = '新'").get(skill) && !db.prepare("SELECT 1 FROM scan_run WHERE skill = ? AND content_hash = ? AND tool = '事実の収集'").get(skill, hash)) collectFacts(db, skill, hash);
  const at = nowStamp(); for (const r of results) { if (r.undecided || r.how === 'AI の指摘') continue; const tool = `条件 ${r.item}`; db.prepare('DELETE FROM scan_run WHERE skill = ? AND content_hash = ? AND tool = ?').run(skill, hash, tool);
    db.prepare('INSERT INTO scan_run(skill, content_hash, tool, ran_at, tool_version) VALUES(?,?,?,?,?)').run(skill, hash, tool, at, toolVersion(tool));
    // 細かい事実を持つ条件(同梱のテスト、案内、zip)は、事実の表に書く。合わない所は、ビュー check_hit が決める
    if (r.trace) writeTrace(db, skill, hash, r.trace);
    if (r.item === 31 && r.hits) writeAudit(db, skill, hash, r.hits.length);
    if (r.tests) { db.prepare('DELETE FROM test_fact WHERE skill = ? AND content_hash = ?').run(skill, hash); for (const t of r.tests) db.prepare('INSERT INTO test_fact(skill, content_hash, test, exit_code, skipped, note) VALUES(?,?,?,?,?,?)').run(skill, hash, t.test, t.exit_code, t.skipped, t.note ?? null); continue; }
    if (r.guide) { db.prepare('DELETE FROM guide_fact WHERE skill = ? AND content_hash = ?').run(skill, hash); db.prepare('INSERT INTO guide_fact(skill, content_hash, first_hash, second_hash, now_hash) VALUES(?,?,?,?,?)').run(skill, hash, r.guide.first, r.guide.second, r.guide.now ?? null); continue; }
    if (r.zip) { db.prepare('DELETE FROM zip_fact WHERE skill = ? AND content_hash = ?').run(skill, hash); db.prepare('INSERT INTO zip_fact(skill, content_hash, exit_code, message) VALUES(?,?,?,?)').run(skill, hash, r.zip.exit_code, r.zip.message); continue; }
    if (r.hits) { for (const h of r.hits) db.prepare('INSERT INTO scan_hit(skill, content_hash, tool, hit) SELECT ?1, ?2, ?3, ?4 WHERE NOT EXISTS (SELECT 1 FROM scan_hit x WHERE x.skill = ?1 AND x.content_hash = ?2 AND x.tool = ?3 AND x.hit = ?4)').run(skill, hash, tool, String(h).slice(0, 600)); continue; }
    if (!r.ok) db.prepare('INSERT INTO scan_hit(skill, content_hash, tool, hit) VALUES(?,?,?,?)').run(skill, hash, tool, String(r.evidence || 'ツールが、合わない所を見つけた').slice(0, 600)); }
}
// 版の登録を、トリガーが止めたときに、止めた理由の全部を、表から読む(ツールの結果のないツール、ツールが見つけた所、違反を探すビュー、URL)
// views が false のときは、違反を探すビューを見ない(関所が、全部のスキルの分を 1 回で見たあとに呼ぶとき)
// facts は、事実から決まる外れ(ビュー sf_fact_bad)を、全スキルの分、1 回で聞いた答え(「<スキル>\n<中身の値>」→ 行)。渡さないときは、このスキルの分を聞く(ビューは、1 本を聞いても全スキルの分をたどるので、何本も続けて聞く関所は、factBad で 1 回だけ聞いて渡す)
export const factBad = (db) => Map.groupBy(q(db, "SELECT skill, content_hash, item, hit FROM sf_fact_bad WHERE at = '版' ORDER BY item, hit"), (r) => `${r.skill}\n${r.content_hash}`);
export function blockers(db, skill, hash, { views = true, facts = null } = {}) {
  // 今の中身の記録がないツールは、一番新しい記録で判定する(記録がないことと古いことは、断らずに、ビュー evidence_gap に出る)
  const at = (tool) => (db.prepare('SELECT 1 FROM scan_run WHERE skill = ? AND content_hash = ? AND tool = ?').get(skill, hash, tool) ? hash : db.prepare('SELECT content_hash h FROM scan_last WHERE skill = ? AND tool = ?').get(skill, tool)?.h ?? hash); const out = [];
  const fresh = new Set(q(db, 'SELECT tool, hit FROM scan_hit_fresh WHERE skill = ? AND content_hash = ?', skill, hash).map((r) => `${r.tool}\n${r.hit}`)); const mark = (h) => (fresh.has(`${h.tool}\n${h.hit}`) ? '(この直しで新しく増えた)' : ''); // 直しで新しく増えた指摘。これがあると、版の登録が止まる
  for (const h of q(db, "SELECT h.tool, t.what, t.item, h.hit FROM scan_hit h JOIN scan_tool t ON t.name = h.tool WHERE h.skill = ?1 AND h.content_hash = CASE WHEN EXISTS (SELECT 1 FROM scan_run r WHERE r.skill = ?1 AND r.tool = h.tool AND r.content_hash = ?2) THEN ?2 ELSE (SELECT l.content_hash FROM scan_last l WHERE l.skill = ?1 AND l.tool = h.tool) END AND t.side <> '検査' ORDER BY h.tool, h.hit", skill, hash)) {
    if (!h.item && h.hit.split('\t').length === 4) { // 文の検査の指摘は、直す行(表、主キー、列、行の番号)を、表 finding から読んで出す
      const { tbl, col, message, at: f } = findingAt(db, h.hit);
      out.push(`外れ | ${h.tool}(${h.what}) | 表 ${tbl}、主キー ${f?.pk ?? '?'}、列 ${col}、${f?.line ?? '?'} 行目 | ${f?.rule ?? ''}: ${message}${mark(h)}`); continue; }
    const m = h.item && db.prepare('SELECT rule, cond FROM must_check WHERE id = ?').get(h.item); out.push(`外れ | ${m ? `${h.item} 番(${m.rule}) ${m.cond}` : `${h.tool}(${h.what})`} | ${h.hit.replace(/\t/g, ' / ')}${mark(h)}`); }
  const seen = at('事実の収集');
  for (const b of facts ? facts.get(`${skill}\n${seen}`) ?? [] : q(db, "SELECT item, hit FROM sf_fact_bad WHERE skill = ? AND content_hash = ? AND at = '版' ORDER BY item, hit", skill, seen)) { const m = b.item && db.prepare('SELECT rule, cond FROM must_check WHERE id = ?').get(b.item); out.push(`外れ | ${m ? `${b.item} 番(${m.rule}) ${m.cond}` : '事実の収集'} | ${b.hit}`); }
  for (const r of q(db, "SELECT hit FROM scan_hit_fresh WHERE skill = ? AND content_hash = ? AND tool = '切れたリンク'", skill, hash)) out.push(`外れ | 切れたリンク(先のファイルがない) | ${r.hit}(この直しで新しく増えた)`);
  out.push(...(hooks.blockers?.(db, skill, hash) ?? []));
  if (views) for (const v of q(db, 'SELECT v.rule, v.target, coalesce((SELECT h.fix FROM dup_hit h WHERE h.rule = v.rule AND h.skill = v.skill AND h.target = v.target), (SELECT o.fix FROM sentence_op_hit o WHERE o.rule = v.rule AND o.skill = v.skill AND o.target = v.target), (SELECT w.fix FROM work_hit w WHERE w.rule = v.rule AND w.skill = v.skill AND w.target = v.target)) fix FROM violation_refuse v WHERE v.skill = ?1', skill)) out.push((`外れ | 違反を探すビュー | ${v.rule}: ${v.target}`) + (v.fix ? ` | 直し方: ${v.fix}` : ''));
  // 共通の部品と共通の step の行は、どのスキルの版も断る(トリガー skill_version_need_hit)。スキルの行だけを出すと、断った理由が 1 件も出ない
  if (views) for (const v of q(db, "SELECT DISTINCT v.rule, v.target FROM need_violation v JOIN refuse_rule f ON v.rule GLOB f.rule WHERE v.skill = '(共通)'")) out.push(`外れ | 違反を探すビュー | ${v.rule}: (共通) ${v.target}`);
  return out;
}

// ---- 共有の側のテストを動かして、事実(終了コードと件数、動かしたときの中身の値)を足す。合否は、ビュー shared_program_bad が決める ----
export function recordSharedTests(db, dir) {
  const tests = fs.readdirSync(path.join(dir, 'tests')).filter((n) => n.endsWith('.test.mjs')).sort().map((n) => path.join(dir, 'tests', n));
  // テストが実際に読んだファイルを、読んだファイルを書く.mjs が、記録のファイルに書く。テストが起動する node にも、NODE_OPTIONS で同じ読み込みを渡す
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR ?? os.tmpdir(), 'shared-read-')); const log = path.join(tmp, '読んだファイル.txt'); fs.writeFileSync(log, '');
  const hook = fileURLToPath(new URL('./読んだファイルを書く.mjs', import.meta.url));
  const env = { ...process.env, SKILL_DATA_CHECK_TOOLS: process.env.SKILL_DATA_CHECK_TOOLS ?? '/run/current-system/sw/share/skill-tools', SHARED_TEST_READ_LOG: log, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${JSON.stringify(pathToFileURL(hook).href)}`.trim() }; delete env.NODE_TEST_CONTEXT;
  // 控え(控え.mjs)があるときは、共通のフォルダの全部のファイルと、前にテストが読んだファイルの全部が、前と同じ中身なら、前に動かした結果を使う
  const hashAt = (f) => { try { return fs.statSync(f).isFile() ? sha(fs.readFileSync(f)) : null; } catch { return null; } }; const top = path.resolve(dir, '..', '..'); const input = keep.dir ? [dir, walkFiles(top).filter((f) => !f.split('/').some((n) => ['.tools', 'node_modules', '.DS_Store'].includes(n))).sort().map((f) => [f, hashAt(path.join(top, f))])] : null;
  const old = keep.dir ? load('共有のテスト', '共有', input) : null; const again = old?.value.files.every(([f, h]) => hashAt(f) === h) ? old.value : null; if (again) hit('共有のテスト');
  let r = again?.r; let read = again?.read; if (again) fs.rmSync(tmp, { recursive: true, force: true }); else try { r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...tests], { env, encoding: 'utf8', timeout: 300000, maxBuffer: 64 * 1024 * 1024 }); read = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  if (keep.dir && !again) save('共有のテスト', '共有', input, { value: { r: { status: r.status, stdout: r.stdout }, read, files: [...new Set(read.flatMap((l) => l.split('\t').slice(1)))].filter((f) => path.isAbsolute(f)).map((f) => [f, hashAt(f)]).filter((x) => x[1]) } });
  const count = (k) => Number(new RegExp(`^# ${k} (\\d+)$`, 'm').exec(r.stdout ?? '')?.[1] ?? 0);
  const run = Number(db.prepare('INSERT INTO shared_test_run(exit_code, tests, passed, failed, skipped, cancelled, todo) VALUES(?,?,?,?,?,?,?)').run(r.status, count('tests'), count('pass'), count('fail'), count('skipped'), count('cancelled'), count('todo')).lastInsertRowid);
  // テストが読んだファイルのうち、共通のフォルダか、各スキルの scripts/shared/ の下のファイルの、パス(どちらも scripts/shared/<名前>)と、ファイルの中身の値を集める。写し(フォルダごとの写しを含む)の元も、読んだファイルに数える
  const root = fs.realpathSync(path.resolve(dir, '..', '..', '..')); const seen = new Set(); const read1 = new Map(); const bundled = [];
  const one = (abs) => { let st; try { abs = fs.realpathSync(path.resolve(abs)); st = fs.statSync(abs); } catch { return; } if (seen.has(abs)) return; seen.add(abs);
    if (st.isDirectory()) { for (const e of fs.readdirSync(abs)) if (!['.tools', 'node_modules', '.DS_Store'].includes(e)) one(path.join(abs, e)); return; } if (!st.isFile()) return;
    const rel = path.relative(root, abs).split(path.sep); if (rel[0] === '..' || rel.length < 4 || rel[1] !== 'scripts' || rel[2] !== 'shared' || rel.includes('node_modules') || rel.includes('.tools')) return;
    const p = rel.slice(1).join('/').normalize('NFC'); const put = (p1, b) => { if (!read1.has(p1)) read1.set(p1, new Set()); read1.get(p1).add(sha(b)); }; if (!partOf(`${p}/x`)) { put(p, fs.readFileSync(abs)); return; }
    // まとめ.sql は、テストかスクリプトが名前を書いた決まりだけを、読んだ決まりに数える
    for (const [n, b] of split(fs.readFileSync(abs, 'utf8'), abs)) bundled.push([`${p}/${n}`, b]); };
  // 行「R」は読んだパス、行「C」は写した元と先。読んだパスが写した先(か、その下)のときは、元のパスに読み替える(写しの写しは、順にたどる)。読まれなかった写しの元は、数えない
  const rows = read.map((l) => l.split('\t')); const copies = rows.filter((r) => r[0] === 'C').map((r) => [r[1], r[2]]);
  const origin = (p, depth = 0) => { const c = depth < 8 && copies.find(([a, b]) => a !== b && (p === b || p.startsWith(b + path.sep))); return c ? [p, ...origin(c[0] + p.slice(c[1].length), depth + 1)] : [p]; };
  for (const p of [...new Set(rows.filter((r) => r[0] === 'R').flatMap((r) => origin(r[1])))].sort()) one(p);
  { const texts = [...seen].filter((f) => /\.(mjs|cjs|js|json)$/.test(f) && fs.existsSync(f)).map((f) => fs.readFileSync(f, 'utf8')); let grew = true; const got = new Set(); while (grew) { grew = false; for (const [p, b] of bundled) { const n = p.split('/').pop(); if (got.has(p) || !texts.some((t) => t.includes(`まとめ.sql/${n}`))) continue; got.add(p); texts.push(b); grew = true; read1.set(p, new Set([sha(b)])); } } }
  // 記録に書くのは、DB が持つ中身の値。DB の中身からファイルに戻した字が、テストが読んだファイルと 1 字も違わない行だけを書く(DB は、ファイルを指す所を、参照記号に置き換えて持つので、ファイルの値と DB の値は違う)。
  // テストが読んでいないファイルと、読んだファイルと中身の違う写しは、書かない(記録のない中身として、違反に残る)
  const add = db.prepare('INSERT INTO shared_test_file(run, path, hash) VALUES(?,?,?) ON CONFLICT DO NOTHING');
  for (const f of q(db, "SELECT f.skill, f.path, f.component, p.templated, p.hash, c.body FROM skill_file f JOIN component p ON p.name = f.component JOIN content_body c ON c.hash = p.hash WHERE f.source = '部品' AND f.path GLOB 'scripts/shared/*'")) {
    const got = read1.get(f.path); if (got?.has(sha(componentBody(db, f.skill, f.component, f.body, f.templated)))) add.run(run, f.path, f.hash); }
  for (const f of q(db, "SELECT s.path, p.hash FROM sf_common_file s JOIN component p ON p.name = s.component WHERE s.path GLOB 'scripts/shared/*'")) if (read1.get(f.path)?.has(f.hash)) add.run(run, f.path, f.hash);
  // DB に行のないファイル(共有の側のテストのファイルなど)は、ファイルの値で書く
  for (const [p, hs] of read1) if (!db.prepare('SELECT 1 FROM shared_test_file WHERE run = ? AND path = ?').get(run, p)) for (const h of hs) add.run(run, p, h);
}


// ---- 取り込みなしで、新しいスキルを始める。行は、書いた順に 1 行ずつ入れ、断られた行の理由を、全部集めて、一度に返す ----
const OP_TABLES = ['sentence_op', 'sentence_op_form', 'sentence_op_use'];
// rows の 1 行は { 表, 列... }。列 skill、form、seq は、省くと入れる。表 file は { path, body }(専用の部品のファイル)。表 step_line は、保存用の 本文.jsonl と同じ形。
function born(db, op) {
  const skill = op.skill; const errors = []; const seqs = new Map(); let num = null;
  const cols = (t) => q(db, `SELECT name FROM pragma_table_info('${t}')`).map((r) => r.name);
  const one = (k, r, f) => { db.exec('SAVEPOINT born_row'); try { f(); db.exec('RELEASE born_row'); } catch (e) { db.exec('ROLLBACK TO born_row; RELEASE born_row'); errors.push(`${k + 1} 行目 ${r.表} ${JSON.stringify(r).slice(0, 110)} | ${e.message}`); } };
  // 行は、書いた順でなく、指される行が先になる順(schema.sql の表の定義の順)に入れる。表 file は skill_file の前。step の本文は、値の名前の行(step_value)などを見るトリガーがあるので、最後
  db.exec('PRAGMA defer_foreign_keys = ON');
  const at = new Map(q(db, "SELECT name, rowid r FROM sqlite_schema WHERE type = 'table'").map((x) => [x.name, x.r])); at.set('file', at.get('skill_file') - 0.5); at.set('step_line', 1e9);
  op.rows.map((r, k) => [r, k]).sort((a, b) => (at.get(a[0].表) ?? 0) - (at.get(b[0].表) ?? 0) || a[1] - b[1]).forEach(([r, k]) => one(k, r, () => {
    const { 表: t, ...row } = r;
    if (OP_TABLES.includes(t)) throw new Error('操作は、直し「操作を加える」で先に加える(近い操作を見てから)');
    if (t === 'target_word') throw new Error('対象の語は、op「対象の語を加える」で先に加える');
    if (t === 'file') { const body = Buffer.from(row.body); setComponentFile(db, skill, row.path, body); return; }
    num ??= numberer(db, skill);
    if (t === 'step_line') { const { step, ...l } = row; let shared = !!l.定型;
      // 定型の文: 表 stock_line の文の山かっこを、値で置き換える。置き換える値のない山かっこが残る文は、入れない
      if (l.定型) { const st = db.prepare('SELECT text FROM stock_line WHERE name = ?').get(l.定型) ?? (() => { throw new Error(`定型の文「${l.定型}」が、表 stock_line にない`); })(); let text = st.text; for (const [key, v] of Object.entries(l.値 ?? {})) text = text.split(`<${key}>`).join(String(v)); const left = /<(番号|コマンド|値の名前|項目|候補の元|ツールの呼び方|確定した入力の名前|主題|名前|確かめのコマンド|確かめ直しのコマンド|つながりの確かめのコマンド|一覧の名前|質問の文を持つ欄|ツールの名前)>/.exec(text); if (left) throw new Error(`定型の文「${l.定型}」の ${left[0]} に、入れる値がない`); l.kind = '文'; l.text = text; delete l.定型; delete l.値; } const n = (seqs.get(`l/${step}`) ?? 0) + 1; seqs.set(`l/${step}`, n);
      // 共通の文(型): {"文": [{"型": <番号>, "引数": {…}}, "型のない文"]} の番号と値から、行の文を作る
      if (l.文) { l.kind = '文'; l.text = fillLine(db, skill, l.文, stop); delete l.文; shared = true; }
      if (shared) (op.型から ??= []).push(JSON.stringify([skill, 'step_line', step, null, n]));
      insertLine(db, skill, step, n, l, num); return; }
    const c = cols(t); if (!c.length) throw new Error(`表 ${t} がない`);
    if (t === 'skill') { if (op.置き場 && row.name === op.名前) row.name = skill; row.name ??= skill; }
    if (c.includes('skill') && !['skill'].includes(t)) row.skill = op.置き場 && (row.skill ?? op.名前) === op.名前 ? skill : row.skill ?? skill;
    if (c.includes('form') && !['template', 'skill'].includes(t)) row.form ??= op.form;
    if (c.includes('seq') && row.seq == null) { const key = t === 'phase' ? t : `${t}/${row.section ?? row.phase_key ?? row.step_key ?? ''}`; row.seq = (seqs.get(key) ?? 0) + 1; seqs.set(key, row.seq); }
    for (const [key, v] of Object.entries(row)) if (typeof v === 'string') row[key] = num(v, row.step_key ?? null);
    insert(db, t, row); if (t === 'skill' && op.置き場) insert(db, 'sf_skill_place', { skill, place: op.置き場, name: op.名前 });
  }));
  for (const v of q(db, 'PRAGMA foreign_key_check')) errors.push(`外部キー | 表 ${v.table} の行が指す、表 ${v.parent} の行がない`);
  if (errors.length) { const e = new Stop(`新しいスキルの行が、${errors.length} 件、断られた:\n${errors.map((x) => `  - ${x}`).join('\n')}`); throw e; }
}
// あとから入れた中身も、取り込みと同じに、step の番号とパスを参照記号で持つ(字のまま持つと、step の並びとファイルの名前の変更が届かない)。参照記号から書き戻した字が、渡された中身と 1 字でも違うときは、字のまま持つ
function marked(db, skill, file, body) {
  const text = body.toString('utf8'); if (!Buffer.from(text).equals(body)) return body;
  const t = tokenizeFile(text, file, { stepKeys: new Map(q(db, 'SELECT number, step_key FROM step_number WHERE skill = ?', skill).map((r) => [r.number, r.step_key])), paths: new Set(q(db, 'SELECT path FROM skill_file WHERE skill = ?', skill).map((r) => r.path)) });
  return t && componentBody(db, skill, null, Buffer.from(t.text), 1).equals(body) ? Buffer.from(t.text) : body;
}
function setComponentFile(db, skill, file, body) {
  body = marked(db, skill, file, body);
  const h = sha(body); const name = `${skill}/${file}`;
  db.prepare('INSERT INTO content(hash, size, body) VALUES(?,?,?) ON CONFLICT DO NOTHING').run(h, body.length, body);
  insert(db, 'component', { name, owner_skill: skill, hash: h }); insert(db, 'skill_file', { skill, path: file, source: '部品', component: name });
  const text = body.toString('utf8'); if (text.includes('⟦')) setComponentRefs(db, name, text);
}

// ---- 直しの 1 つを DB に当てる ----
import { addWork, addWord, teachSame } from './働きの行.mjs';
// 文を text_body に持つ表は、読むときだけ、文を戻すビューにする
const asRead = (t) => (t === 'step_line' ? 'step_line_all' : ['skill_bullet', 'skill_text'].includes(t) ? `${t}_v` : t);
const TEXT_TABLES = { skill: ['name'], skill_bullet: ['skill', 'section', 'seq'], skill_text: ['skill', 'section', 'seq'], skill_input: ['skill', 'seq'], skill_output: ['skill', 'seq'], step_line: ['skill', 'step_key', 'seq'], checkpoint: ['skill', 'checkpoint_key'] };
function setContent(db, component, body) {
  const h = sha(body); db.prepare('INSERT INTO content(hash, size, body) VALUES(?,?,?) ON CONFLICT DO NOTHING').run(h, body.length, body);
  db.prepare('UPDATE component SET hash = ? WHERE name = ?').run(h, component);
  setComponentRefs(db, component, body.toString('utf8'));
}
// 参照記号に置き換わらずに、字のまま残った古いパスを、新しいパスに置き換える(SQL と HTML の中のパス、scripts/ からの相対のパス)。フォルダが変わるときは、ファイルの名前だけの字は置き換えずに、残った所を知らせる
const wordRe = (w, before = '\\p{L}\\p{N}_.\\-', after = '[\\p{L}\\p{N}_\\-]|\\.[A-Za-z0-9]') => new RegExp(`(?<![${before}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!${after})`, 'gu');
// ファイルを指す参照記号のうち、名前を変えるファイルの物を、新しいパスに替える
const moveTokens = (text, op) => text.replace(FILE_TOKEN, (m, kind, key) => (kind !== 'step' && key === op.from ? `⟦${kind}:${op.to}⟧` : m));
// 字のままのパスと、ファイルの名前だけの字を、新しい名前に替える関数を作る
function renamer(db, op) {
  const [a, b] = [op.from, op.to].map((p) => path.posix.basename(p)); const same = path.posix.dirname(op.from) === path.posix.dirname(op.to); const only = !db.prepare("SELECT 1 FROM skill_file WHERE skill = ? AND path NOT IN (?, ?) AND (path = ? OR path GLOB '*/' || ?)").get(op.skill, op.from, op.to, a, a);
  return (text) => { const now = text.replace(wordRe(op.from, 'A-Za-z0-9_.\\-:'), op.to); return same && only ? now.replace(wordRe(a), b) : now; };
}
function renamePath(db, op, log) {
  const [a, b] = [op.from, op.to].map((p) => path.posix.basename(p)); const reword = renamer(db, op);
  for (const f of q(db, 'SELECT f.path, f.component, c.body, (SELECT count(DISTINCT skill) FROM skill_file x WHERE x.component = f.component) AS users FROM skill_file f JOIN component p ON p.name = f.component JOIN content_body c ON c.hash = p.hash WHERE f.skill = ?', op.skill)) {
    const body = Buffer.from(f.body); if (body.includes(0)) continue; const text = body.toString('utf8'); if (!text.includes(a)) continue;
    const now = reword(text);
    if (now !== text) { if (f.users > 1) stop(`共通の部品 ${f.component} の中身が ${op.from} を指すので、1 本のスキルの中だけでは名前を変えられない`); setContent(db, f.component, Buffer.from(now)); log.push(`${f.path} の中の、${op.from} の字を置き換えた`); }
    if (a !== b && now.replace(FILE_TOKEN, '').includes(a)) log.push(`読んで決める所: ${f.path} に、字「${a}」が残っている`);
  }
}
// スキルの名前を変える。行は、外部キーの ON UPDATE CASCADE が付け替える。専用の部品の名前の頭と、文とファイルの中の字(名前の全部が同じ所だけ)は、ここで付け替える
// 記録(版、検査、検証、旧の保存)の中の字は、書いた時のままにする。前の名前は、トリガーが、表 skill_rename に残す
const NAME_IN_RECORD = /^(vr|mf|test|legacy|scan|check|behavior|golden|violation|ai|shared_test|script_seen|sf_(check|scan|fact|ai|old|file)|need_(run|scan|rescan|test_part))(_|$)|^(skill_version\w*|skill_rename|skill_switch|finding|content|component|component_ref|sf_meta|guide_build)$/;
const ruleTables = new Set([...SCHEMA.matchAll(/^INSERT (?:OR IGNORE )?INTO (\w+)/gm)].map((m) => m[1])); // schema.sql が行を入れる表は、決まりなので、変えない
const skillRe = (name) => wordRe(name, 'A-Za-z0-9_\\-', '[A-Za-z0-9_\\-]');
// 直す前の文の一覧も、新しい名前で引けるようにする(前からあった文を、新しく直に書いた文と見分けるため)
function renameBefore(db, typed, op) {
  const { key, others, inside, swap } = op.替え方; const now = (s) => s && swap(s); for (const [k, s] of [...typed]) { const [skill, ...rest] = JSON.parse(k); if (skill === op.skill) typed.delete(k); typed.set(skill === op.skill ? JSON.stringify([key, ...rest]) : k, others.has(skill) ? s && inside(s) : now(s)); } const far = others.size ? new Set(q(db, 'SELECT id, skill FROM sentence_line').filter((r) => others.has(r.skill)).map((r) => r.id)) : new Set(); for (const [id, s] of typed.byLine) typed.byLine.set(id, far.has(id) ? s && inside(s) : now(s));
}
function renameSkill(db, op, log) {
  const at = skillPlace(db, op.skill); // 置き場のあるスキルの欄 to は、書き出す名前。DB の中の名前は、置き場を付けて作る
  // 同じ名前を持つスキルが、別の置き場にもあるとき、文の中の名前は、同じ置き場のスキルを指す。ほかの置き場の側の行とファイルは、置き換えない
  const others = new Set(q(db, "SELECT skill FROM sf_skill_name x WHERE x.place <> ?1 AND (?1 <> '' OR EXISTS (SELECT 1 FROM sf_skill_name y WHERE y.place = x.place AND y.name = ?2))", at.place, at.name).map((r) => r.skill)); const key = placedKey(op.to, at.place);
  if (!db.prepare('SELECT 1 FROM skill WHERE name = ?').get(op.skill)) stop(`スキルがない: ${op.skill}`); if (db.prepare('SELECT 1 FROM skill WHERE name = ?').get(key)) stop(`同じ名前のスキルがある: ${op.to}`);
  db.exec('PRAGMA defer_foreign_keys = ON'); const head = `${op.skill}/`; const moved = (c) => (c.startsWith(head) ? `${key}/${c.slice(head.length)}` : c);
  const parts = q(db, 'SELECT t.component, t.kind FROM need_test_part t JOIN component c ON c.name = t.component WHERE c.owner_skill = ?', op.skill); for (const t of parts) db.prepare('DELETE FROM need_test_part WHERE component = ?').run(t.component);
  const reads = q(db, 'SELECT * FROM need_read WHERE skill = ?', op.skill); db.prepare('DELETE FROM need_read WHERE skill = ?').run(op.skill); // 人が読んで通した行は、書き換えられないので、消してから、名前だけを変えて入れる
  db.prepare('UPDATE skill SET name = ? WHERE name = ?').run(key, op.skill); if (at.place) db.prepare('UPDATE sf_skill_place SET skill = ?, name = ? WHERE skill = ?').run(key, op.to, op.skill);
  for (const c of q(db, 'SELECT name FROM component WHERE owner_skill = ?', key)) db.prepare('UPDATE component SET name = ? WHERE name = ?').run(moved(c.name), c.name);
  for (const t of parts) insert(db, 'need_test_part', { component: moved(t.component), kind: t.kind });
  const re = skillRe(at.name); const inside = (s) => (at.place ? s.replace(skillRe(op.skill), key) : s); const swap = (s) => inside(s).replace(re, op.to); /* inside は、DB の中の名前だけを、swap は、文の中の名前も替える */ op.替え方 = { key, others, inside, swap }; for (const r of reads) insert(db, 'need_read', { ...r, skill: key, place: moved(r.place), body: swap(r.body) }); const count = {}; let left = 0;
  for (const c of q(db, 'SELECT p.name, c.body, p.owner_skill FROM component p JOIN content_body c ON c.hash = p.hash')) { if (c.owner_skill ? others.has(c.owner_skill) : at.place) { if (!c.owner_skill && Buffer.from(c.body).toString('utf8').search(re) >= 0) log.push(`読んで決める所: 共通の部品 ${c.name} に、名前「${at.name}」がある(いつもの置き場のスキルを指すとみて、置き換えていない)`); continue; } const b = Buffer.from(c.body); if (b.includes(0)) continue; const text = b.toString('utf8'); const now = swap(text); if (now !== text) { setContent(db, c.name, Buffer.from(now)); count['部品のファイル'] = (count['部品のファイル'] ?? 0) + 1; } }
  for (const { name: t } of OWN.filter((o) => o.type === 'table' && !NAME_IN_RECORD.test(o.name) && !ruleTables.has(o.name))) {
    const info = q(db, 'SELECT name, type, pk FROM pragma_table_info(?)', t); const pk = info.filter((c) => c.pk).map((c) => c.name); if (!pk.length) continue;
    if (t === 'sf_skill_place') continue; const whose = ['skill', 'owner_skill'].find((x) => info.some((c) => c.name === x)) ?? null; const points = new Set(q(db, 'SELECT "from" c FROM pragma_foreign_key_list(?)', t).map((r) => r.c));
    for (const { name: c } of info.filter((x) => x.type === 'TEXT')) for (const r of q(db, `SELECT * FROM "${t}" WHERE instr("${c}", ?) > 0`, at.name)) {
      const far = whose && r[whose] != null ? others.has(r[whose]) : at.place || (points.has(c) && r[c] === at.name); /* 外部キーの値は、CASCADE がもう付け替えた */ const now = far || (at.place && points.has(c)) ? inside(r[c]) : swap(r[c]); if (now === r[c]) continue; db.exec('SAVEPOINT rename_row');
      try { db.prepare(`UPDATE "${t}" SET "${c}" = ? WHERE ${pk.map((k) => `"${k}" IS ?`).join(' AND ')}`).run(now, ...pk.map((k) => r[k])); count[`${t}.${c}`] = (count[`${t}.${c}`] ?? 0) + 1; } catch (e) { db.exec('ROLLBACK TO rename_row'); left++; log.push(`読んで決める所: ${t}.${c} の「${r[c].slice(0, 60)}」に、前の名前が残っている(${e.message})`); } db.exec('RELEASE rename_row'); } }
  log.push(`${op.skill} の名前を ${op.to} に変えた。字を置き換えた所: ${Object.entries(count).map(([k, n]) => `${k} ${n}`).join('、') || 'なし'}。残った所: ${left}`);
}
// 直しの種類「sql」の 1 文を動かして、その文が書き換えたか消した行の、動かす前の中身を返す。今ある行を変えない INSERT は、空を返す。どの表を変える文かを読めないときは、動かさずに止まる
// 行は { 表, 値 }。値は、行の全部の列(中身のデータの列は、その SHA-256)。step_line など、文を番号で持つ表は、文を戻すビューの列で持つ
export function runSql(db, s) {
  const sql = String(s); if (/^\s*INSERT\b/i.test(sql) && !/\bDO\s+UPDATE\b/i.test(sql.replace(/'(?:[^']|'')*'/g, "''"))) { db.prepare(sql).run(); return []; }
  const t = /^\s*(?:INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE(?:\s+OR\s+(?:ROLLBACK|ABORT|REPLACE|FAIL|IGNORE))?|DELETE\s+FROM)\s+"?(\w+)"?(?=[\s(;]|$)/i.exec(sql)?.[1]; if (!t || !db.prepare("SELECT 1 FROM sqlite_master WHERE type IN ('table', 'view') AND name = ? COLLATE NOCASE").get(t)) stop(`直しの種類「sql」が、どの表を変えるかを読めない(文の始めを UPDATE <表>、DELETE FROM <表>、INSERT INTO <表> の形で書く): ${sql.slice(0, 80)}`);
  const rows = () => db.prepare(`SELECT * FROM "${asRead(t.toLowerCase())}"`).all().map((r) => JSON.stringify(r, (k, v) => (v instanceof Uint8Array ? `sha256:${sha(Buffer.from(v))}` : v)));
  const was = rows(); db.prepare(sql).run(); const n = new Map(); for (const r of rows()) n.set(r, (n.get(r) ?? 0) + 1);
  return was.filter((r) => { const k = n.get(r) ?? 0; if (k) n.set(r, k - 1); return !k; }).sort().map((r) => ({ 表: t.toLowerCase(), 値: JSON.parse(r) }));
}
// 列の順が違うだけの行は、同じと見る
const rowText = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const rowSet = (rows) => (Array.isArray(rows) ? rows.map(rowText).sort().join('\n') : null);
// 置き場のあるスキルのファイルは、ほかのスキルと共通の部品にまとめない(取り込みの loadComponents と同じ)
const apart = (db, ...skills) => skills.some((s) => skillPlace(db, s).place);
// 直しの欄 置き場: 欄 skill の名前を、その置き場のスキルの、DB の中の名前に替える。前の名前は、欄 名前 に残す。欄 置き場 を書かない直しは、いつもの置き場のスキルを指す
export function usePlace(op) {
  if (op.置き場 == null || op.名前 != null) return; if (op.skill == null || typeof op.置き場 !== 'string' || !op.置き場) stop(`直し「${op.op}」の欄 置き場 は、欄 skill と一緒に、置き場の名前を書く`);
  if (op.op === 'sql') stop('直しの種類「sql」には、欄 置き場 を書けない(文の中に、DB の中の名前を書く)');
  op.名前 = op.skill; op.skill = placedKey(op.名前, op.置き場);
}
// 部品の名前と持ち主を変える。調べない部品の登録(表 need_test_part)は、名前の変更に付いていかず、登録したままでは名前を変えられないので、消してから、新しい名前で登録し直す
function movePart(db, from, to, owner) {
  const part = db.prepare('SELECT kind FROM need_test_part WHERE component = ?').get(from); db.prepare('DELETE FROM need_test_part WHERE component = ?').run(from);
  db.prepare('UPDATE component SET name = ?, owner_skill = ? WHERE name = ?').run(to, owner, from); if (part) insert(db, 'need_test_part', { component: to, kind: part.kind });
}
function apply(db, op, log) {
  const need = (...keys) => { for (const k of keys) if (op[k] == null) stop(`直し「${op.op}」に、欄 ${k} がない`); };
  if (SWITCH_OPS.includes(op.op)) { need('skill', 'reason'); applySwitch(db, op, log, stop); return; }
  if (op.op === '新しいスキルを始める') { need('skill', 'form', 'rows'); born(db, op); return; }
  if (op.op === 'sql') { // 直しの種類「sql」は、行を変える 1 文(INSERT、UPDATE、DELETE)だけを通す。PRAGMA、DROP、CREATE、ALTER、ATTACH と、2 つ以上の文は、通さない
    need('sql'); const old = []; let writes = false; for (const s of [].concat(op.sql)) { const bare = String(s).replace(/'(?:[^']|'')*'/g, "''").replace(/;\s*$/, ''); if (!/^\s*(INSERT|UPDATE|DELETE)\s/i.test(bare) || bare.includes(';') || /\b(PRAGMA|ATTACH|DETACH|DROP|CREATE|ALTER|VACUUM|REINDEX)\b/i.test(bare) || /^\s*INSERT\s+OR\s+REPLACE\b|^\s*REPLACE\b/i.test(bare)) stop(`直しの種類「sql」は、INSERT、UPDATE、DELETE の 1 文だけを通す(置き換えの INSERT は、通さない): ${String(s).slice(0, 80)}`); if (/^\s*INSERT\b[^(]*\btarget_word\b/i.test(bare)) stop('対象の語は、op「対象の語を加える」で加える(近い語を見てから)');
      if (/^\s*(INSERT|UPDATE|DELETE)\b[^(]*?\bsentence_op(_form|_use)?\b/i.test(bare)) stop('操作は、直し「操作を加える」で加える(近い操作を見てから)');
      if (/^\s*INSERT\b[^(]*\b(dup_reason|sentence_op_reason)\b/i.test(bare)) refreshDup(db); // 同じ直しの中で書いた文や step も、理由の行の相手になるように、先に計算し直す
      if (/^\s*(INSERT|UPDATE|DELETE)\b[^(]*?\bback_file\b/i.test(bare)) stop('旧へ戻したスキルのファイルは、直し「旧のスキルをフォルダに合わせる」で直す(欄 before を見てから)');
      old.push(...runSql(db, s)); if (!/^\s*INSERT\b/i.test(bare) || /\bDO\s+UPDATE\b/i.test(bare)) writes = true; }
    // 今ある行を書き換えるか消す文には、変わる行の今の中身を、欄 before に必ず書く(「文を直す」と同じ。文が 2 つ以上のときは、全部の文の分を並べる。変わる行がないときは、空の配列)
    if (writes || op.before !== undefined) { if (op.before === undefined) stop(`直し「sql」に、欄 before(この文が書き換えるか消す行の、今の中身)がない: ${[].concat(op.sql).map((s) => String(s).slice(0, 80)).join(' / ')}。今の行: ${JSON.stringify(old)}`);
      if (rowSet(op.before) !== rowSet(old)) stop(`直し「sql」の、書き換えるか消す行の今の中身が、欄 before と違う(ほかの直しが、先に入っている)。今の行: ${JSON.stringify(old)}`); }
    return; }
  if (op.op === 'step を追加する') {
    need('skill', 'phase', 'key', 'name', 'kind', 'lines'); const num = numberer(db, op.skill);
    const after = op.after ? db.prepare('SELECT seq FROM step WHERE skill = ? AND step_key = ? AND phase_key = ?').get(op.skill, op.after, op.phase)?.seq ?? stop(`step ${op.after} が、phase ${op.phase} にない`) : 0;
    // ずらす数は、その phase の今の一番大きい番号より小さくしない。いつも 100000 だと、同じ phase に 2 回目を加えるとき、1 回目にずらした行とぶつかる
    db.prepare('UPDATE step SET seq = seq + (SELECT max(100000, max(s.seq)) FROM step s WHERE s.skill = ? AND s.phase_key = ?) WHERE skill = ? AND phase_key = ? AND seq > ?').run(op.skill, op.phase, op.skill, op.phase, after);
    insert(db, 'step', { skill: op.skill, step_key: op.key, phase_key: op.phase, seq: after + 1, name: op.name, kind: op.kind, place: op.place ?? 'SKILL.md' });
    op.lines.forEach((l, k) => insertLine(db, op.skill, op.key, k + 1, typeof l === 'string' ? { kind: '文', text: l } : l, num));
    for (const t of op.tools ?? []) insert(db, 'skill_tool_step', { skill: op.skill, tool: t, step_key: op.key });
    if (op.work) addWork(db, op.skill, op.key, op.work);
    return;
  }
  if (op.op === '操作を加える') { log.push(addOp(db, op)); return; }
  if (op.op === '新しい定型文') { log.push(`新しい定型文 ${newType(db, op, stop)} を登録した: ${op.定型文}`); return; }
  if (op.op === '対象の語を加える') { need('語'); log.push(addWord(db, op)); return; }
  if (op.op === '同じと登録する') { need('same'); log.push(teachSame(db, op)); return; }
  if (op.op === '文を直す') {
    need('skill', 'table', 'where', 'column', 'text'); const keys = TEXT_TABLES[op.table] ?? stop(`表 ${op.table} の文は、この直しで直せない`);
    const where = { ...(op.table === 'skill' ? { name: op.skill } : { skill: op.skill }), ...op.where }; for (const k of keys) if (where[k] == null) stop(`直し「文を直す」の where に、${k} がない`);
    if (!/^[a-z_]+$/.test(op.column) || !db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name = ?').get(op.table, op.column)) stop(`直し「文を直す」の column が、表 ${op.table} の列でない: ${op.column}`);
    const cond = keys.map((k) => `${k} = ?`).join(' AND '); const vals = keys.map((k) => where[k]);
    const old = db.prepare(`SELECT ${op.column} AS v FROM ${asRead(op.table)} WHERE ${cond}`).get(...vals); if (!old) stop(`直す行がない: ${op.table} ${JSON.stringify(op.where)}`);
    // 今ある文を直すときは、直す前の文を、欄 before に必ず書く(同じ所の直しが 2 つ重なったときに、あとの直しが、前の直しを黙って消さない)。今の文がない(NULL)列では、null を書く
    const was = symbolizer(db, op.skill)(old.v) ?? null; if (op.before === undefined) stop(`直し「${op.から ?? op.op}」に、欄 before(直す前の文)がない: ${op.skill} ${op.table} ${JSON.stringify(op.where)}。今の文: ${JSON.stringify(was)}`);
    if (was !== op.before) stop(`直す前の文が、欄 before と違う: ${op.table} ${JSON.stringify(op.where)}`);
    const text = numberer(db, op.skill)(op.text, op.table === 'step_line' ? where.step_key : null);
    db.prepare(`UPDATE ${op.table} SET ${op.column} = ? WHERE ${cond}`).run(text, ...vals);
    for (const m of String(old.v ?? '').matchAll(/⟦(\d+)⟧/g)) db.prepare('DELETE FROM ref WHERE skill = ? AND ref_no = ?').run(op.skill, Number(m[1]));
    return;
  }
  if (op.op === '型で文を直す') { // 型の穴に引数を入れた文で、行を書き換える
    need('skill', 'table', 'seq', ...(op.文 ? ['文'] : ['型', '引数'])); const col = op.table === 'step_line' ? 'step_key' : 'section';
    if (!['step_line', 'skill_bullet', 'skill_text'].includes(op.table)) stop(`直し「型で文を直す」の table が違う: ${op.table}`);
    apply(db, { op: '文を直す', skill: op.skill, table: op.table, where: { [col]: op[col], seq: op.seq }, column: 'text', before: op.before, から: op.op, text: fillLine(db, op.skill, op.文 ?? [{ 型: op.型, 引数: op.引数 }], stop) }, log); return;
  }
  if (op.op === '共通の文を直す') { // text_body の 1 行を書き換える。指すスキルの全部が変わる。1 本だけを直すときは「文を直す」。番号の参照記号は ⟦⟧ で書く
    need('before', 'text');
    if (db.prepare('UPDATE text_body SET body = ? WHERE body = ?').run(op.text, op.before).changes !== 1) stop(`直す前の文が、text_body にない: ${op.before}`);
    return;
  }
  if (op.op === 'ファイルの名前を変える') {
    need('skill', 'from', 'to'); const f = db.prepare('SELECT component FROM skill_file WHERE skill = ? AND path = ?').get(op.skill, op.from) ?? stop(`${op.skill} に ${op.from} がない`);
    const c = db.prepare('SELECT owner_skill FROM component WHERE name = ?').get(f.component);
    if (!c.owner_skill) stop(`${op.from} は共通の部品なので、1 本のスキルの中だけでは名前を変えられない`);
    // 共通のファイルが、この名前を字で持つとき(例: 名前の決まった表を読むスクリプト)は、1 本のスキルの中だけでは変えられない。同じ名前のファイルが共通のフォルダにもあるときは、その名前は共通の側の物なので、見ない
    const base = path.posix.basename(op.from); if (base !== path.posix.basename(op.to) && !db.prepare("SELECT 1 FROM sf_common_file WHERE path = ?1 OR path GLOB '*/' || ?1").get(base)) for (const c of q(db, 'SELECT DISTINCT u.path, c.body FROM sf_skill_common u JOIN content_body c ON c.hash = u.hash WHERE u.skill = ?', op.skill)) if (wordRe(base).test(Buffer.from(c.body).toString('utf8'))) stop(`共通のファイル ${c.path} の中身が ${base} を指すので、1 本のスキルの中だけでは名前を変えられない`);
    // テストの登録の行と、人が読んで通した行は、書き換えられないので、消してから、名前だけを変えて入れる(renameSkill と同じ)
    const part = db.prepare('SELECT kind FROM need_test_part WHERE component = ?').get(f.component); db.prepare('DELETE FROM need_test_part WHERE component = ?').run(f.component); const reads = q(db, "SELECT * FROM need_read WHERE skill = ?1 AND place GLOB ?1 || '/*'", op.skill); db.prepare("DELETE FROM need_read WHERE skill = ?1 AND place GLOB ?1 || '/*'").run(op.skill); const reword = renamer(db, op);
    db.prepare('UPDATE skill_file SET path = ? WHERE skill = ? AND path = ?').run(op.to, op.skill, op.from);
    db.prepare('UPDATE component SET name = ? WHERE name = ?').run(`${op.skill}/${op.to}`, f.component); if (part) insert(db, 'need_test_part', { component: `${op.skill}/${op.to}`, kind: part.kind });
    for (const r of reads) insert(db, 'need_read', { ...r, place: r.place === f.component ? `${op.skill}/${op.to}` : r.place, body: reword(moveTokens(r.body, op)) });
    // ほかの部品の中身が、このファイルを指す参照記号を、新しいパスに付け替える(SKILL.md の文の中の参照は、外部キーの ON UPDATE CASCADE が付け替える)
    for (const c of q(db, "SELECT DISTINCT p.name, c.body, (SELECT count(DISTINCT skill) FROM skill_file x WHERE x.component = p.name) AS users FROM component_ref r JOIN component p ON p.name = r.component JOIN content_body c ON c.hash = p.hash JOIN skill_file f ON f.component = p.name WHERE f.skill = ? AND r.target <> 'step' AND r.key = ?", op.skill, op.from)) {
      if (c.users > 1) stop(`共通の部品 ${c.name} の中身が ${op.from} を指すので、1 本のスキルの中だけでは名前を変えられない`);
      setContent(db, c.name, Buffer.from(moveTokens(Buffer.from(c.body).toString('utf8'), op)));
      log.push(`${c.name.slice(op.skill.length + 1)} の中の、${op.from} への参照を付け替えた`);
    }
    renamePath(db, op, log); return;
  }
  if (op.op === 'スキルの名前を変える') { need('skill', 'to'); renameSkill(db, op, log); return; }
  if (op.op === 'スキルの中の語を置き換える') {
    need('skill', 'from', 'to'); let n = 0;
    for (const f of q(db, "SELECT f.path, f.component, c.body, (SELECT count(DISTINCT skill) FROM skill_file x WHERE x.component = f.component) AS users FROM skill_file f JOIN component p ON p.name = f.component JOIN content_body c ON c.hash = p.hash WHERE f.skill = ?", op.skill)) {
      const body = Buffer.from(f.body); if (body.includes(0)) continue; const text = body.toString('utf8'); if (!text.includes(op.from)) continue;
      setContent(db, f.component, Buffer.from(text.split(op.from).join(op.to))); n++;
      log.push(`${f.path} の中の「${op.from}」を置き換えた${f.users > 1 ? `(共通の部品。${f.users} 本のスキルで変わる)` : ''}`);
    }
    if (!n) stop(`${op.skill} のファイルに、「${op.from}」を持つものがない`);
    return;
  }
  if (op.op === 'ファイルの中身を入れ替える') { // スキルの 1 つのファイル(部品)の中身を、渡されたファイル(op.file)の中身にする。同じパスで同じ中身の部品が、ほかのスキルにあるときは、共通の部品(shared/<パス>)の 1 つにまとめて、両方のスキルが、その部品を指す
    need('skill', 'path', 'file'); const body = getFile(op.file); if (!body) stop(`入れ替える中身のファイルがない: ${op.file}`); const h = sha(body);
    const cur = db.prepare('SELECT f.component, p.hash, p.owner_skill, p.purpose FROM skill_file f JOIN component p ON p.name = f.component WHERE f.skill = ? AND f.path = ?').get(op.skill, op.path) ?? stop(`${op.skill} に、部品のファイル ${op.path} がない`);
    // 中身は、書き出すときの字で比べる(部品の中身は、ファイルの名前や step の番号を、参照記号に置き換えて持つことがある)
    const shown = (skill, c) => { const r = db.prepare('SELECT p.templated, x.body FROM component p JOIN content_body x ON x.hash = p.hash WHERE p.name = ?').get(c); return componentBody(db, skill, c, r.body, r.templated); };
    const was = sha(shown(op.skill, cur.component)); if (op.before == null) stop(`直し「ファイルの中身を入れ替える」に、欄 before(直す前の中身の値)がない: ${op.skill} の ${op.path}。今の中身の値: ${was}`);
    if (op.before !== was) stop(`${op.skill} の ${op.path} の今の中身が、欄 before と違う(ほかの直しが、先に入っている)。before: ${op.before}、今の中身の値: ${was}`);
    if (shown(op.skill, cur.component).equals(body)) stop(`${op.skill} の ${op.path} は、もう同じ中身である`);
    const sharedName = `shared/${op.path}`; const shared = db.prepare('SELECT name, hash FROM component WHERE name = ?').get(sharedName);
    const users = (c) => db.prepare('SELECT count(DISTINCT skill) n FROM skill_file WHERE component = ?').get(c).n;
    const drop = (c) => { if (c.startsWith('shared/') || users(c)) return; for (const t of q(db, "SELECT m.name FROM sqlite_master m WHERE m.type = 'table' AND EXISTS (SELECT 1 FROM pragma_table_info(m.name) i WHERE i.name = 'component') AND m.name NOT IN ('skill_file', 'component')")) db.prepare(`DELETE FROM ${t.name} WHERE component = ?`).run(c); db.prepare('DELETE FROM component_need WHERE needed = ?').run(c); db.prepare('DELETE FROM component WHERE name = ?').run(c); };
    const point = (to) => { db.prepare('UPDATE skill_file SET component = ? WHERE skill = ? AND path = ?').run(to, op.skill, op.path); drop(cur.component); };
    const fits = (c) => shown(op.skill, c).equals(body); // その部品を、このスキルのファイルとして書き出したときの字が、渡された中身と同じか
    if (shared && !apart(db, op.skill) && fits(sharedName)) { point(sharedName); log.push(`${op.path} を、共通の部品 ${sharedName} に付け替えた(中身が同じ)`); return; }
    const twin = q(db, 'SELECT f.skill, p.name FROM skill_file f JOIN component p ON p.name = f.component WHERE f.path = ? AND f.skill <> ? AND p.owner_skill IS NOT NULL', op.path, op.skill).find((t) => !apart(db, op.skill, t.skill) && shown(t.skill, t.name).equals(body) && fits(t.name));
    if (twin) { if (shared) stop(`${op.path} は、中身の違う共通の部品 ${sharedName} がもうあるので、共通の部品にまとめられない`);
      movePart(db, twin.name, sharedName, null); point(sharedName); log.push(`${op.path} を、ほかのスキルの同じ中身の部品とまとめて、共通の部品 ${sharedName} にした`); return; }
    if (cur.owner_skill === op.skill) { setContent(db, cur.component, marked(db, op.skill, op.path, body)); log.push(`${op.path} の中身を入れ替えた`); return; }
    // 今は共通の部品を指していて、このスキルだけ中身を変える: このスキルの部品を作って、付け替える
    const own = `${op.skill}/${op.path}`; const kept = marked(db, op.skill, op.path, body); const kh = sha(kept); db.prepare('INSERT INTO content(hash, size, body) VALUES(?,?,?) ON CONFLICT DO NOTHING').run(kh, kept.length, kept); db.prepare('INSERT INTO component(name, owner_skill, hash, purpose) VALUES(?,?,?,?)').run(own, op.skill, kh, cur.purpose);
    db.prepare('INSERT INTO need_test_part(component, kind) SELECT ?, kind FROM need_test_part WHERE component = ?').run(own, cur.component); setComponentRefs(db, own, kept.toString('utf8'));
    db.prepare('UPDATE skill_file SET component = ? WHERE skill = ? AND path = ?').run(own, op.skill, op.path); log.push(`${op.path} を、共通の部品から外して、このスキルの部品 ${own} にした(ほかのスキルの中身は、変わらない)`);
    // 共通の部品を指すスキルが 1 本だけになったときは、その部品を、残ったスキルの専用の部品に戻す(1 本のスキルしか使わない共通の部品は、置けない)
    const left = q(db, 'SELECT DISTINCT skill FROM skill_file WHERE component = ?', cur.component); if (left.length === 1) { movePart(db, cur.component, `${left[0].skill}/${op.path}`, left[0].skill); log.push(`共通の部品 ${cur.component} は、${left[0].skill} だけが使うので、専用の部品に戻した`); }
    return; }
  if (op.op === 'スキルのフォルダに合わせる') { // スキルのフォルダ(op.dir)を渡して、増えたファイル、減ったファイル、中身が変わったファイルを、まとめて直す。部品のファイルだけを直す。DB の行から組み立てるファイル(SKILL.md など)が違うときは、止めて、違うファイルを出す
    need('skill', 'dir'); if (!fs.existsSync(op.dir)) stop(`スキルのフォルダがない: ${op.dir}`);
    const have = new Map(q(db, 'SELECT path, source, component FROM skill_file WHERE skill = ?', op.skill).map((r) => [r.path, r])); if (!have.size) stop(`${op.skill} に、ファイルの行がない`);
    const was = db.prepare('SELECT content_hash h FROM skill_current WHERE skill = ?').get(op.skill)?.h; if (op.before == null) stop(`直し「スキルのフォルダに合わせる」に、欄 before(フォルダを書き出したときの、中身の値)がない: ${op.skill}。今の中身の値: ${was}`); if (op.before !== was) stop(`${op.skill} の今の中身が、欄 before と違う(ほかの直しが、先に入っている)。before: ${op.before}、今の中身の値: ${was}`);
    const files = walkFiles(op.dir).filter((p) => !p.split('/').some((x) => ['.tools', 'node_modules', '.DS_Store'].includes(x))).flatMap((p) => (partOf(`${p}/x`) ? split(fs.readFileSync(path.join(op.dir, p), 'utf8'), p).map(([n]) => `${p}/${n}`) : [p])); const now = new Map(buildSkillFiles(db, op.skill)); const stuck = []; const n = { 変えた: 0, 追加した: 0, 消した: 0 };
    const users = (c) => db.prepare('SELECT count(DISTINCT skill) n FROM skill_file WHERE component = ?').get(c).n;
    const shown = (c) => { const r = db.prepare('SELECT p.templated, x.body FROM component p JOIN content_body x ON x.hash = p.hash WHERE p.name = ?').get(c); return componentBody(db, op.skill, c, r.body, r.templated); };
    const tidy = (c, p) => { // 使うスキルがなくなった専用の部品は消し、1 本だけが使う共通の部品は、専用の部品に戻す
      const left = q(db, 'SELECT DISTINCT skill FROM skill_file WHERE component = ?', c);
      if (!left.length && !c.startsWith('shared/')) { for (const t of q(db, "SELECT m.name FROM sqlite_master m WHERE m.type = 'table' AND EXISTS (SELECT 1 FROM pragma_table_info(m.name) i WHERE i.name = 'component') AND m.name NOT IN ('skill_file', 'component')")) db.prepare(`DELETE FROM ${t.name} WHERE component = ?`).run(c); db.prepare('DELETE FROM component_need WHERE needed = ?').run(c); db.prepare('DELETE FROM component WHERE name = ?').run(c); }
      if (left.length === 1 && c.startsWith('shared/')) movePart(db, c, `${left[0].skill}/${p}`, left[0].skill); };
    for (const p of files) { const body = getFile(path.join(op.dir, p)); const h = have.get(p);
      if (h && h.source !== '部品') { if (h.source === '組み立て' && p !== 'assets/guide/認定.json' && now.has(p) && !now.get(p).equals(body)) stuck.push(p); continue; }
      if (h) { if (!now.get(p).equals(body)) { apply(db, { op: 'ファイルの中身を入れ替える', skill: op.skill, path: p, file: path.join(op.dir, p), before: sha(now.get(p)) }, log); n.変えた++; } continue; }
      // 増えたファイル。同じパスで同じ字の部品が、ほかのスキルにあるときは、共通の部品にまとめる
      const sharedName = `shared/${p}`; const link = (c) => insert(db, 'skill_file', { skill: op.skill, path: p, source: '部品', component: c });
      if (apart(db, op.skill)) setComponentFile(db, op.skill, p, body);
      else if (db.prepare('SELECT 1 FROM component WHERE name = ?').get(sharedName)) { if (!shown(sharedName).equals(body)) stop(`${p} は、中身の違う共通の部品 ${sharedName} がもうあるので、追加できない`); link(sharedName); }
      else { const twin = q(db, 'SELECT f.skill, p.name FROM skill_file f JOIN component p ON p.name = f.component WHERE f.path = ? AND f.skill <> ? AND p.owner_skill IS NOT NULL', p, op.skill).find((t) => !apart(db, t.skill) && shown(t.name).equals(body));
        if (twin) { movePart(db, twin.name, sharedName, null); link(sharedName); } else setComponentFile(db, op.skill, p, body); }
      log.push(`${p} を追加した`); n.追加した++; }
    for (const [p, h] of have) if (h.source === '部品' && !files.includes(p)) { db.prepare('DELETE FROM skill_file WHERE skill = ? AND path = ?').run(op.skill, p); tidy(h.component, p); log.push(`${p} を消した`); n.消した++; }
    if (stuck.length) stop(`DB の行から組み立てるファイルが、渡されたフォルダと違う(行を直す直しを、先に入れる): ${stuck.join('、')}`);
    if (!n.変えた && !n.追加した && !n.消した) stop(`${op.skill} は、渡されたフォルダと、もう同じである`);
    log.push(`フォルダに合わせた(変えた ${n.変えた}、追加した ${n.追加した}、消した ${n.消した})`); return; }
  if (op.op === 'ファイルの事実を書く') { // 公開する物の置き場(op.base)の下に、動画と表紙のファイルが、実際にあるかを見て、見た結果(大きさ。ないときは 0)を書く。合否は、書かない(DB のビュー sf_page_block が決める)
    need('base'); const at = nowStamp(); let n = 0; for (const r of q(db, 'SELECT video AS p FROM sf_goal_video UNION SELECT poster FROM sf_goal_video')) { const f = path.join(op.base, r.p); const bytes = fs.existsSync(f) && fs.statSync(f).isFile() ? fs.statSync(f).size : 0; db.prepare('INSERT INTO sf_file_fact(path, bytes, seen_at) VALUES(?,?,?) ON CONFLICT(path) DO UPDATE SET bytes = excluded.bytes, seen_at = excluded.seen_at').run(r.p, bytes, at); n++; }
    log.push(`動画と表紙のファイル ${n} 個を見て、事実を書いた`); return; }
  if (op.op === '検査の事実を登録する') {
    // 検査のプログラムが渡すのは、事実(検査のプログラムを動かしたことと、見つけた所)だけ。合否と、条件ごとの結果は、DB のビューが計算した値を、そのまま行にする
    need('skill', 'kind', 'facts'); const cur = db.prepare('SELECT version, content_hash FROM skill_current WHERE skill = ?').get(op.skill) ?? stop(`${op.skill} に、版の行がない`); writeFacts(db, op.skill, cur.content_hash, op.facts);
    const k = db.prepare('SELECT result, passed, failed, undecided FROM check_calc WHERE skill = ? AND kind = ?').get(op.skill, op.kind); const ranAt = op.ran_at ?? nowStampSec();
    if (k.result === '判定できない') { log.push(`${op.skill} の${op.kind}の検査は、DB の計算で「判定できない」(事実の足りない条件 ${k.undecided} 個)。検査の結果は、登録していない(事実は、登録した)`); return; }
    insert(db, 'sf_check', { skill: op.skill, ran_at: ranAt, kind: op.kind, content_hash: cur.content_hash, version: cur.version, result: k.result, passed: k.passed, failed: k.failed, undecided: 0, skipped: 0, record: null });
    for (const p of q(db, "SELECT s.item, s.evidence, m.cond FROM check_item_state s JOIN must_check m ON m.id = s.item WHERE s.skill = ? AND s.kind = ? AND s.state = '外れ'", op.skill, op.kind)) insert(db, 'sf_check_problem', { skill: op.skill, ran_at: ranAt, kind: op.kind, case_no: `条件 ${p.item}`, result: '不合格', reason: `${p.cond}: ${p.evidence}`.slice(0, 400) });
    log.push(`${op.skill} の版 ${cur.version}(中身の値 ${cur.content_hash})の、${op.kind}の検査の事実を登録した。DB が計算した結果は「${k.result}」(合う ${k.passed}、外れ ${k.failed})`); return;
  }
  if (op.op === '検査を登録する') {
    // 検査の結果を、今の版の中身の検査として登録する。中身の値と版の番号は、DB の今の版から取る
    need('skill', 'kind', 'result', 'passed'); const cur = db.prepare('SELECT version, content_hash FROM skill_current WHERE skill = ?').get(op.skill) ?? stop(`${op.skill} に、版の行がない`);
    // 動作確認の結果は、確定したテスト計画書があるスキルだけに登録できる(ケースの番号の照らし合わせは、トリガー check_problem_needs_case)
    if (op.kind === 'テスト' && !db.prepare("SELECT 1 FROM test_plan WHERE skill = ? AND status <> '下書き'").get(op.skill)) stop(`${op.skill} に、確定したテスト計画書がない。先に、op「テスト計画書を登録する」で、計画書を登録する`);
    const ranAt = op.ran_at ?? nowStampSec();
    insert(db, 'sf_check', { skill: op.skill, ran_at: ranAt, kind: op.kind, content_hash: cur.content_hash, version: cur.version, result: op.result, passed: op.passed, failed: op.failed ?? 0, undecided: op.undecided ?? 0, skipped: op.skipped ?? 0, record: op.record ?? null });
    if (op.test) insert(db, 'sf_check_test', { skill: op.skill, ran_at: ranAt, ...op.test });
    for (const p of op.problems ?? []) insert(db, 'sf_check_problem', { skill: op.skill, ran_at: ranAt, kind: op.kind, ...p });
    // 件数と明細が合わない検査と、テストの数のないテストの検査は、登録しない(子の行は後から入るので、DB の制約でなく、ここで止める)
    const und = (op.problems ?? []).filter((p) => p.result === '判定できない').length, bad = (op.problems ?? []).length - und;
    if ((op.failed ?? 0) !== bad || (op.undecided ?? 0) !== und) stop(`${op.skill} の ${op.kind} の検査の件数(不合格 ${op.failed ?? 0}、判定できない ${op.undecided ?? 0})と、明細(problems)の行の数(不合格と指摘 ${bad}、判定できない ${und})が違う`);
    if (op.kind === 'テスト' && !op.test) stop(`${op.skill} のテストの検査に、テストの数(test)がない`);
    // 条件ごとの結果(安全性と品質の検査)
    for (const it of op.items ?? []) insert(db, 'sf_check_item', { skill: op.skill, ran_at: ranAt, kind: op.kind, item: it.item, ok: it.ok, evidence: it.evidence });
    log.push(`${op.skill} の版 ${cur.version}(中身の値 ${cur.content_hash})に、${op.kind} の検査の結果「${op.result}」を登録した`);
    return;
  }
  if (op.op === '雛形の文書を入れる') { need('form', 'file'); const r = importDoc(db, op.form, fs.readFileSync(op.file, 'utf8')); log.push(`${op.form} の型の雛形の文書を ${r.rows} 行入れた。書き出す先は、${SAVED}/雛形/${op.form}.md`); return; }
  if (op.op === '一覧のデータを取り込む') { const root = op.root ?? toolkit(); if (!root) stop('一覧のデータを取り込むには、公開用のリポジトリの写しの場所(root か LIST_TOOLKIT)が要る'); const r = importToolkit(db, root); log.push(`一覧のデータを取り込んだ: 目的 ${r.goals} 件、出力 ${r.outputs} 行、紹介動画 ${r.videos} 件${r.outside.length ? `。DB にないので、元の形のまま持つスキル ${r.outside.length} 本: ${r.outside.join('、')}` : ''}`); return; }
  if (hooks.ops?.[op.op]) { hooks.ops[op.op](db, op); return; }
  if (op.op === '物の形のファイルを決める') { need('skill', 'thing', 'form'); const cur = db.prepare('SELECT schema_path v FROM data_thing WHERE skill = ? AND name = ?').get(op.skill, op.thing) ?? stop(`${op.skill} に、物「${op.thing}」の登録がない`);
    // 今の形のファイルを、欄 before に必ず書く。まだ決めていない(NULL)ときは、null を書く
    if (op.before === undefined) stop(`直し「物の形のファイルを決める」に、欄 before(今の形のファイル)がない: ${op.skill} の「${op.thing}」。今の値: ${JSON.stringify(cur.v)}`);
    if (op.before !== cur.v) stop(`${op.skill} の「${op.thing}」の今の形のファイルが、欄 before と違う(ほかの直しが、先に入っている)。今の値: ${JSON.stringify(cur.v)}`);
    db.prepare('UPDATE data_thing SET schema_path = ? WHERE skill = ? AND name = ?').run(op.form, op.skill, op.thing); log.push(`${op.skill} の「${op.thing}」の形のファイルを ${op.form} にした`); return; }
  stop(`知らない直し: ${op.op}`);
}

// ---- 直すコマンドの本体。1 回の直しを 1 つのトランザクションで行う ----
// 直しを当てて、文の検査の結果を、表 finding に書く(まだ、版は登録しない)。直すコマンドと、下書きが使う
function prepare(db, ops, log) {
    for (const op of ops) usePlace(op);
    const textBefore = snapshot(db); // 直す前の、文を持つ行の全部。直しのあとに、文が変わった行だけを、外部の lint(textlint)と、切れたリンクの検査にかける
    const isCheck = (o) => o.op === '検査を登録する' || o.op === '検査の事実を登録する'; if (ops.some(isCheck) && ops.some((o) => !isCheck(o))) stop('検査の登録と、中身の直しは、1 回の直しに混ぜられない(検査は、直す前の中身の結果である)');
    // 切り替えと、旧と新を比べた記録だけを書く直しは、文を変えないので、共通の step をほどかない(ほどいた途中の状態では、切り替えの条件のトリガー skill_switch_ready が、ないはずの違反を見て断る)
    if (ops.some((o) => SWITCH_OPS.includes(o.op)) && ops.some((o) => !SWITCH_OPS.includes(o.op))) stop('旧と新の切り替えと、中身の直しは、1 回の直しに混ぜられない');
    const onlyRecord = (op) => SWITCH_OPS.includes(op.op) || op.op === 'sql' && [op.sql].flat().every((x) => /^\s*INSERT\s+INTO\s+(skill_switch|behavior_case|behavior_run|behavior_diff|violation_fix)\b/.test(x));
    if (ops.some((op) => !onlyRecord(op) && !['新しいスキルを始める', '同じと登録する', '対象の語を加える', '操作を加える'].includes(op.op))) unfoldSteps(db);
    const typed = beforeTypes(db); const fromType = new Set(ops.filter((o) => o.op === '型で文を直す').map((o) => JSON.stringify([o.skill, o.table, o.step_key ?? null, o.section ?? null, o.seq])));
    for (const op of ops) if (op.op === '新しい定型文') apply(db, op, log); // 新しい定型文は、ほかの直しより先に入れる
    for (const op of ops) if (op.op !== '新しい定型文') apply(db, op, log);
    for (const op of ops) for (const k of op.型から ?? []) fromType.add(k); // 拡張の操作が、型の番号から作った行
    for (const op of ops) if (op.op === 'スキルの名前を変える') renameBefore(db, typed, op);
    const given = new Map(ops.filter((o) => o.op === '文を直す' && o.column === 'text').map((o) => [JSON.stringify([o.skill, o.table, o.where?.step_key ?? null, o.where?.section ?? null, o.where?.seq]), o.before])); syncTypes(db, typed, fromType, stop, given, symbolizer); // 型の引数から文を作り直し、型があるのに直に書いた新しい文を止める
    foldSteps(db);
    refreshFacts(db); refreshCommonLinks(db);
    // 規約の条件を止めるための表を、直したあとの文とファイルの中身から作り直す(決まった行をなくした step は、違反の一覧に出る)
    fillRuleColumns(db);
    const fk = q(db, 'PRAGMA foreign_key_check'); if (fk.length) stop(`外部キーの検査に違反がある: ${fk.slice(0, 3).map((r) => `${r.table}(${r.parent})`).join('、')}`);
    const wrong = badHashes(db); if (wrong.length) stop(`中身の行の hash が、中身の SHA-256 と違う: ${wrong.slice(0, 3).map((h) => h.slice(0, 12)).join('、')}`);
    checkChanged(db, textBefore); // 文が変わった行を、textlint と、パスの先の検査にかけて、表 finding を入れ替える。止めるかどうかは、ここでは決めない
}
// 版を登録する。中身の値が変わったスキルの中身を、ツールで調べて、結果を表に書いてから、版の行を追加する。版の登録を止めるのは、DB のトリガー(規約違反を止めるDB制約)だけである。
// トリガーが止めたときは、止めた理由の全部を、表から読んで、Stop に付けて投げる
// look は、ツールの結果を書いたあと、版の行を追加する前に、中身の値が変わる新のスキルの一覧を渡して呼ぶ関数(下書きを書く register が使う)
// tell は、書き込む前に、中身が変わるスキル(新と旧)の名前の一覧を渡して呼ぶ関数
// keepText は、直しが文の行を変えないこと(旧と新の切り替え)。似た文の表は、前の直しが計算した物のままで合うので、計算し直さない(kuromojin も要らない)。旧へ戻している間に、ほかのスキルも使う部品が変わったときは、切り替えでも文が変わるので、計算し直す
function stamp(db, reason, extra, before, look, keepText = false, tell = null) {
  const news = new Set(q(db, "SELECT skill FROM skill_side WHERE side = '新'").map((r) => r.skill)); // 版を登録するときに旧の側から外れるスキルは、入れない
  let pending = []; let added;
  try { added = stampVersions(db, reason, nowStamp(), (list) => { pending = list; tell?.(list.map((p) => p.skill)); writeScans(db, list, extra); if (!keepText || q(db, 'SELECT 1 FROM calc_dirty LIMIT 1').length) refreshDup(db, { skip: true }); writeNeedRuns(db, list); look?.(db, list.filter((p) => news.has(p.skill))); }); }
  catch (e) { if (!/規約違反を止めるDB制約|規約に合わない所が残っている/.test(e.message)) throw e;
    const why = pending.flatMap((p) => blockers(db, p.skill, p.hash).map((b) => `${p.skill} | ${b}`)); const err = new Stop(`${e.message}\n${why.map((w) => `  - ${w}`).join('\n')}`); err.blockers = why; throw err; }
  // 版が変わらない直し(検査の登録など)が作った違反は、版の行のトリガーに当たらない。ここだけは、コマンドが、直す前と比べて止める(SQLite に、トランザクションの終わりに動くトリガーがないため)
  // 直す前の違反は、違反が残ったときにだけ聞く(まだコミットしていないので、別の接続からは、直す前の DB が見える)
  // 版を登録したときは、関所が、同じ中身の違反を全部計算して、ほかのスキルの分を表 skill_version_left に書いてある。1 行もなければ、もう一度は計算しない。版の登録では止まらない抜け(looseRows)は、関所が見ないので、いつも聞く
  const seen = added.length && !db.prepare('SELECT 1 FROM skill_version_left LIMIT 1').get(); const hit = new Set();
  const left = [...(seen ? [] : [...violations(db, { hit })].filter((v) => !added.some((a) => v.split(' | ')[1] === a.skill))), ...looseRows(db)]; const old = left.length ? before(hit) : new Set(); const fresh = left.filter((v) => !old.has(v)); if (fresh.length) stop(`直しが、新しい違反を作った:\n${fresh.map((v) => `  - ${v}${workFix(db, v)}`).join('\n')}`);
  return added;
}
// 一覧のページを作れない理由(ページがあるときは null)
const listWhy = (home) => { const f = path.join(home, LIST_DIR, LIST_WHY); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim() : null; };
// コミット済みの DB(直す前の中身)を、読むだけの別の接続で開いて、関数に見せる
function committed(home, look) { const db = fast(openForms(dbPath(home), { readOnly: true })); defineFileBody(db, home); try { return look(db); } finally { db.close(); } }
// 一覧のページを、作る部品がないので、確かめるコマンドが比べていないか
export const listUnchecked = (home) => { if (toolkit()) return false; const db = open(home); try { return hasList(db); } finally { db.close(); } };
// 直す前の違反に、スキルの名前を変える直しのあとの字も加える。名前だけが変わった前からの違反を、新しい違反と数えない
function renamedToo(ops, old) { for (const op of ops) if (op.op === 'スキルの名前を変える' && op.替え方) { const { key, others, inside, swap } = op.替え方; for (const v of [...old]) { const [rule, skill, ...rest] = v.split(' | '); old.add([rule, skill === op.skill ? key : skill, ...rest.map((x) => (others.has(skill) ? inside(x) : swap(x)))].join(' | ')); } } return old; }
export function edit(home, ops, opt = {}) {
  const db = open(home); const log = []; db.exec('BEGIN IMMEDIATE');
  try {
    const hand = handEdits(home, db); const back = backRows(db); const reads = q(db, 'SELECT count(*) n FROM script_read')[0].n; prepare(db, ops, log); refuseBackRows(db, back, stop, log); if (q(db, 'SELECT count(*) n FROM script_read')[0].n !== reads) stop('スクリプトを読んだ結果の表(script_read)は、直しの sql で書けない');
    if (opt.links?.length) recordChecks(db, opt.links, new Date().toISOString().slice(0, 10)); // 直しの前に開いたリンクの結果は、直しと同じトランザクションで書く(直しが失敗したら、この記録も、案内の記録も、前のまま)
    // 中身の値が変わったスキルに、新しい版を追加する。新しい版は、検査の行を持たないので、3 つの検査は「未実行」に戻る
    for (const v of stamp(db, ops.map((o) => o.reason ?? o.op).join('、'), opt.scans, (hit) => renamedToo(ops, committed(home, (d) => new Set([...violations(d, { only: hit }), ...looseRows(d)]))), opt.look, ops.every((o) => ['旧へ戻す', '新へ切り替える'].includes(o.op)), opt.tell)) log.push(`${v.skill} の中身が変わったので、版 ${v.version}(中身の値 ${v.content_hash})を追加した。この中身の検査の行がなければ、3 つの検査は「未実行」になる`);
    // 切れているリンク(404 か 410)は、版の登録を断らずに、URL の一覧で知らせる(規則順-2、要件 H6)
    { const cut = q(db, "SELECT skill, url FROM url_bad WHERE why = '切れている' ORDER BY skill, url"); if (cut.length) log.push(`切れているリンク(断らない。直す URL の一覧): ${cut.length} 件\n${cut.map((r) => `  - ${r.skill} | ${r.url}`).join('\n')}`); }
    if (process.env.FAIL_AT === 'コミット') throw new Error('確かめのために、コミットの前で失敗させた');
    publish(home, db, () => db.exec('COMMIT'), { hand });
    const why = listWhy(home); if (why) log.push(`一覧のページを作れなかった(直しは通した。公開の前の確かめは止まる): ${why}`);
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch { /* もう終わっている */ }
    db.close(); throw e;
  }
  db.close(); return log;
}

// ---- 作り直すコマンドの本体。保存用のテキストから DB を作り、書き出しをそろえる ----
// つなぐ先の DB の、ほかの表には、触らない。DB のファイルを差し替えずに、この設計の表、ビュー、トリガーだけを、1 つのトランザクションの中で消して、作り直す。失敗したら、DB は、作り直す前のまま
export function rebuild(home) {
  if (!fs.existsSync(path.join(home, SAVED, 'skills')) && !fs.existsSync(path.join(home, SAVED, '検証の記録.jsonl'))) stop(`${path.join(home, SAVED)} に、保存用のテキストがない`);
  // 前の DB が開けるときは、前の DB の中身とも違うファイル(手で直した物)だけを、消える物とみる。開けないとき(ない、表の形の版が違う)は、作った中身と違うファイルの全部をみる
  let hand = null; if (fs.existsSync(dbPath(home))) { let old = null; try { old = open(home); hand = handEdits(home, old); } catch { hand = null; } finally { old?.close(); } }
  const file = dbPath(home); fs.mkdirSync(path.dirname(file), { recursive: true }); const db = connect(file, home); let began = false;
  try {
    if (!hasOurs(db)) { const c = clashes(db); if (c.length) stop(`つなぐ先の DB(${file})に、この設計の表と同じ名前の物がある: ${c.slice(0, 8).join('、')}。何も書いていない`); }
    // 外部キーの確かめは、表を消す間だけ止める(トランザクションの中では、切り替えられないので、先に止める)
    db.exec('PRAGMA foreign_keys = OFF; PRAGMA recursive_triggers = ON; BEGIN IMMEDIATE'); began = true;
    const have = new Map(q(db, 'SELECT name, type FROM sqlite_master').map((r) => [r.name, r.type]));
    for (const type of ['trigger', 'view', 'table']) for (const o of OWN) if (o.type === type && have.get(o.name) === type) db.exec(`DROP ${type.toUpperCase()} "${o.name}"`);
    db.exec(SCHEMA); loadSource(path.join(home, SAVED), db, { tx: false });
    if (q(db, "SELECT 1 FROM violation_known WHERE fix_owner = '確かめ用' LIMIT 1").length) stop('確かめ用の DB の、前からある違反の行がある。確かめ用の DB は、登録できない(章 99)');
    // 保存用のテキストを取り込みで合わせたあとは、中身が、どの版とも違うことがある。そのときは、新しい版にする
    // 旧のファイルの行は、旧のフォルダのファイルから入れ直す(中身は、保存用のテキストでなく、旧のフォルダが持つ)
    { const f = path.join(home, SAVED, '旧のファイル.jsonl'); const saved = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x)) : [];
      for (const l of q(db, 'SELECT skill FROM legacy_skill')) registerLegacyFiles(db, home, l.skill, saved.filter((r) => r.skill === l.skill && r.path.startsWith(`${COMMON_DIR}/`)).map((r) => r.path));
      const want = saved.map((r) => `${r.skill}/${r.path}/${r.hash}`).sort().join('\n');
      const got = q(db, 'SELECT skill, path, hash FROM legacy_file').map((r) => `${r.skill}/${r.path}/${r.hash}`).sort().join('\n'); if (want !== got) stop('旧のフォルダのファイルが、保存したときの記録(保存用の 旧のファイル.jsonl)と違う。旧のフォルダを、git の記録から戻してください。'); }
    storeFindings(db);
    // ツールの結果(表 scan_run と scan_hit)は、保存用のテキストに書かない(中身の値を持つので、2 つのブランチの直しが、同じ行でぶつかる)。作り直すたびに、今の版の中身を、ツールで調べ直す
    writeScans(db, q(db, 'SELECT skill, content_hash AS hash FROM skill_current'));
    // 外部キーを止めた接続での版の登録は、トリガーが断る。作り直しは、COMMIT の前に、下の PRAGMA foreign_key_check で確かめるので、その間だけ、記録(表 sf_fk_check_later)を入れる
    // 共通の step は、loadSource がもうまとめている(取り込み中の記録がある間)。まとめていない保存用のテキストのときだけ、ここでまとめる
    if (!q(db, 'SELECT 1 FROM step_common LIMIT 1').length) foldSteps(db);
    refreshDup(db, { skip: true }); db.exec('INSERT INTO sf_fk_check_later(id) VALUES(1)'); stampVersions(db, '保存用のテキストからの作り直し', nowStamp(), (list) => writeScans(db, list)); db.exec('DELETE FROM sf_fk_check_later');
    const fk = q(db, 'PRAGMA foreign_key_check').filter((r) => OWN.some((o) => o.name === r.table)); if (fk.length) stop(`保存用のテキストが、外部キーの検査に違反する: ${fk.slice(0, 3).map((r) => `${r.table}(${r.parent})`).join('、')}`);
    publish(home, db, () => db.exec('COMMIT'), { hand, keep: true }); began = false; db.exec('PRAGMA foreign_keys = ON'); db.close();
  } catch (e) { try { if (began) db.exec('ROLLBACK'); } catch { /* もう終わっている */ } try { db.close(); } catch { /* 閉じている */ } throw e; }
}

// ---- 旧の保存。取り込みの元のスキルのフォルダの全ファイルを、旧として、DB(legacy_skill、legacy_file)と、フォルダ 旧/ の両方に残す(書き出しは、guide.html を作り直し、認定.json を DB の検査の結果から作るので、元と同じでない) ----
const walkFiles = (base, rel = '') => (fs.existsSync(path.join(base, rel)) ? fs.readdirSync(path.join(base, rel), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkFiles(base, path.posix.join(rel, e.name)) : [path.posix.join(rel, e.name)])) : []);
const legacyDir = (skill) => path.posix.join(OLD, 'スキル', skill);
// 旧のスキルが読む共通のファイルは、旧/スキル/共通/ に 1 つだけ置き(旧のスキルが ../共通/ で読める)、行のパスは「共通/<パス>」にする
const legacyFile = (dir, p) => path.join(p.startsWith(`${COMMON_DIR}/`) ? path.dirname(dir) : dir, p);
function registerLegacyFiles(db, home, skill, common) {
  const dir = path.join(home, db.prepare('SELECT git_path FROM legacy_skill WHERE skill = ?').get(skill).git_path); /* 名前を変えたスキルの旧のフォルダは、保存した時の名前のまま */ const ins = db.prepare('INSERT INTO legacy_file(skill, path, hash) VALUES(?,?,?)');
  for (const p of [...walkFiles(dir), ...common.filter((c) => fs.existsSync(legacyFile(dir, c)))].sort()) { const body = fs.readFileSync(legacyFile(dir, p)); const h = sha(body); db.prepare('INSERT INTO content(hash, size, body) VALUES(?,?,?) ON CONFLICT DO NOTHING').run(h, body.length, body); ins.run(skill, p, h); }
}
// source は、取り込みの元 { dirs: スキルのフォルダの一覧, root: 共通のフォルダがある所 }
export function saveLegacy(home, db, { dirs, root, keys = dirs.map((d) => path.basename(path.resolve(d)).normalize('NFC')) }) {
  const shared = path.join(home, OLD, 'スキル', COMMON_DIR); if (!fs.existsSync(shared)) copySource(path.join(root, COMMON_DIR), shared); const at = new Map(dirs.map((d, i) => [keys[i], d]));
  for (const s of q(db, "SELECT c.skill, c.version, c.content_hash FROM skill_current c JOIN skill k ON k.name = c.skill WHERE k.status = '現役' AND NOT EXISTS (SELECT 1 FROM legacy_skill l WHERE l.skill = c.skill)")) {
    const from = at.get(s.skill.normalize('NFC')); if (!from) continue; const to = path.join(home, legacyDir(s.skill));
    fs.rmSync(to, { recursive: true, force: true }); copySource(from, to);
    // 検査の結果も、旧として残す
    const checks = path.join(home, SAVED, 'skills', s.skill, '検査'); if (fs.existsSync(checks)) fs.cpSync(checks, path.join(home, OLD, '検査', s.skill), { recursive: true });
    insert(db, 'legacy_skill', { skill: s.skill, version: s.version, content_hash: s.content_hash, saved_at: nowStamp(), git_path: legacyDir(s.skill) });
    registerLegacyFiles(db, home, s.skill, q(db, 'SELECT path FROM sf_skill_common WHERE skill = ?', s.skill).map((r) => `${COMMON_DIR}/${r.path}`));
  }
}
// 旧のフォルダのファイルが、DB の旧のファイルの行と同じかを確かめる
function legacyDiffs(db, home) {
  const out = [];
  for (const l of q(db, 'SELECT skill, git_path FROM legacy_skill')) {
    const dir = path.join(home, l.git_path); const want = new Map(q(db, 'SELECT path, hash FROM legacy_file WHERE skill = ?', l.skill).map((r) => [r.path, r.hash])); const have = new Set(walkFiles(dir));
    for (const [p, h] of want) { if (!(p.startsWith(`${COMMON_DIR}/`) ? fs.existsSync(legacyFile(dir, p)) : have.has(p))) out.push(`${l.git_path}/${p}: 旧のファイルがない`); else if (sha(fs.readFileSync(legacyFile(dir, p))) !== h) out.push(`${l.git_path}/${p}: 旧のファイルが、保存したときの中身と違う`); }
    for (const p of have) if (!want.has(p)) out.push(`${l.git_path}/${p}: 保存したときにないファイルが、旧のフォルダにある`);
  }
  return out;
}

// ---- 始めるコマンドの本体。取り込んだ DB を、置き場に置き、取り込んだ版を、旧として保存する ----
// 関所の、検査のプログラムの決まり。違反のビューが 0 件になったあとで、検査のプログラムと事実の収集を、新として動かし、当たりを返す
export function gateTools(db) {
  const list = pendingVersions(db); writeScans(db, list); writeNeedRuns(db, list); const facts = factBad(db); // 版の行は、関所を通ったあとで入れる
  // 返すのは [{ rule, skill, target }]。違反を探すビューは、関所(行.mjs の allRules)がもう見ているので、見ない
  return list.flatMap((s) => blockers(db, s.skill, s.hash, { views: false, facts }).map((b) => { const [kind, rule, ...rest] = b.split(' | '); return { rule: kind === '外れ' ? rule : `${kind}: ${rule}`, skill: s.skill, target: rest.join(' | ') || '(場所なし)' }; }));
}
// 版を入れる直前に、検査のプログラムと事実の収集を書く(版のトリガーが、この記録を読む)
// 取り込みは、今の版がないので、禁止語の指摘の全部を「新しく増えた」と見る。kept(スキルの名前) は、直す前の中身にあった指摘のキーの一覧を、{ textlint, 書かない語 } で返す関数。今の中身に禁止語の指摘があるときだけ呼ぶ。返した指摘は断らない
// 参照の番号(⟦3⟧)は、前の step で参照を 1 つ増やすと、後ろの文の全部でずれる。番号だけが違う文は、直していない文なので、前からある指摘と見る
const noRef = (hit) => hit.replace(/⟦\d+⟧/g, '⟦⟧'); const WORD_TOOLS = ['textlint', '書かない語'];
export const beforeStamp = (db, list, kept = () => null) => {
  storeFindings(db); writeScans(db, list); writeNeedRuns(db, list); // 先に文を調べる。表 finding が空のまま検査のプログラムの結果を書くと、指摘が 0 件だと記録される
  const freshWords = ({ skill, hash }) => q(db, "SELECT tool, hit FROM scan_hit_fresh WHERE skill = ? AND content_hash = ? AND tool IN ('textlint', '書かない語') ORDER BY tool, hit", skill, hash);
  for (const s of list) {
    const { skill, hash } = s; const now = freshWords(s); const before = now.length ? kept(skill) : null; if (!before) continue; const old = sha(`直す前の中身\n${hash}`).slice(0, 12);
    for (const tool of WORD_TOOLS) {
      const kept0 = before[tool] ?? []; if (!kept0.length) continue; const same = new Set(kept0.map(noRef)); const hits = [...kept0, ...now.filter((r) => r.tool === tool && same.has(noRef(r.hit))).map((r) => r.hit)];
      db.prepare('INSERT INTO scan_run(skill, content_hash, tool, ran_at, tool_version) VALUES(?,?,?,?,?)').run(skill, old, tool, nowStamp(), toolVersion(tool)); const put = db.prepare('INSERT INTO scan_hit(skill, content_hash, tool, hit) VALUES(?,?,?,?)'); for (const h of new Set(hits)) put.run(skill, old, tool, h);
    }
  }
  // 断るのは、版のトリガー(skill_version_no_fresh_hit)。トリガーの文には場所が出ないので、ここで、場所を全部そろえて止める
  const rows = list.flatMap((s) => freshWords(s).map(({ hit }) => { const { tbl, col, text, message, at } = findingAt(db, hit); return `違反が残っている | ${s.skill} | 新しく増えた禁止語 | ${tbl} の ${at?.pk ?? '?'}(${col}): ${text} → ${message}`; }));
  if (rows.length) throw Object.assign(new Error(`禁止語がある文が ${rows.length} 件あるので、登録できない。`), { rows });
};
// 直しでなくなった、言葉を選ぶ語の指摘を、表 word_gone に書く。何を指していたかとどう直したかの記録を、表 word_fix に書く。候補にない物、候補と違う言葉、足りない記録は、全部そろえて止める
// before は、直しを当てる前の、このスキルの文の行(textRows の戻り値)。entries は、直しの JSON の「言葉の選び」。1 件は { 前, 指す物, 後 } か、文ごと消したときの { 前, 消した: true }
export function writeWordFixes(db, skill, hash, before, entries) {
  const rowsNow = textRows(db, { bodies: true }).filter((r) => r.skill === skill); const same = new Set(rowsNow.map((r) => `${r.tbl}\t${r.col}\t${noRef(r.text)}`)); const changed = before.filter((r) => !same.has(`${r.tbl}\t${r.col}\t${noRef(r.text)}`));
  const messages = q(db, 'SELECT DISTINCT message FROM word_choice').map((r) => r.message); const now = new Set(q(db, "SELECT hit FROM scan_hit WHERE skill = ? AND content_hash = ? AND tool = 'textlint'", skill, hash).map((r) => noRef(r.hit))); const rows = []; const used = new Set();
  const gone = [...new Set(lintRows(changed)?.map(lintKey) ?? [])].filter((h) => !now.has(noRef(h))).flatMap((hit) => { const [, , text, rest] = hit.split('\t'); const message = messages.find((m) => rest === m || (rest.startsWith(`${m}(`) && / か所目\)$/.test(rest))); return message ? [{ hit, text, message }] : []; });
  const shown = rowsNow.map((r) => noRef(r.text)); const no = (why) => rows.push(`違反が残っている | ${skill} | 言葉の選び | ${why}`);
  for (const e of entries) { const extra = Object.keys(e).filter((k) => !['前', '指す物', '後', '消した'].includes(k)); if (extra.length || !e.前 || (e.消した === true) === Boolean(e.指す物 || e.後)) no(`1 件は { 前, 指す物, 後 } か { 前, 消した: true } の形で書く: ${JSON.stringify(e)}`); else if (e.後 && !shown.some((t) => t.includes(noRef(e.後)))) no(`直した後の文が、スキルの中にない: ${e.後}`); }
  const put = db.prepare('INSERT INTO word_gone(skill, content_hash, hit, message) VALUES(?,?,?,?)'); const fix = db.prepare('INSERT INTO word_fix(skill, content_hash, hit, message, before, thing, after) VALUES(?,?,?,?,?,?,?)');
  if (!rows.length) for (const g of gone) {
    put.run(skill, hash, g.hit, g.message); const list = q(db, 'SELECT thing, use_word FROM word_choice WHERE message = ?', g.message); const near = entries.filter((e) => g.text.includes(e.前)); near.forEach((e) => used.add(e));
    const e = near.find((x) => list.some((c) => c.thing === x.指す物)) ?? near[0]; const which = `候補: ${list.map((c) => `${c.thing}=「${c.use_word}」`).join('、')}`;
    if (!e) { no(`なくなった語の、指している物の記録がない: ${g.text} → ${which}`); continue; }
    try { fix.run(skill, hash, g.hit, g.message, e.前, e.指す物 ?? null, e.後 ?? null); } catch (x) { no(`${/FOREIGN KEY/.test(x.message) ? `候補にない物を書いた(${e.指す物})` : x.message}: ${e.前} → ${e.後}。${which}`); }
  }
  if (!rows.length) for (const e of entries) if (!used.has(e)) no(`直しでなくなった語のない文を書いた: ${e.前}`);
  if (rows.length) throw Object.assign(new Error(`指している物で言葉を選ぶ語の記録が ${rows.length} 件合わないので、登録できない。`), { rows });
}
// source は、取り込みの元(旧として残すフォルダ)。取り込みなしで始めるときは、渡さない
export function start(home, fill, source = null) {
  fs.mkdirSync(home, { recursive: true });
  const file = dbPath(home); const fresh = !fs.existsSync(file); const db = attach(file, home); let done = false; try { fill(db); storeFindings(db); const list = q(db, 'SELECT skill, content_hash AS hash FROM skill_current'); writeScans(db, list); writeNeedRuns(db, list); /* 関所が動かした記録は、関所の終わりに取り消されるので、取り込んだあとに、もう一度動かして書く */ publish(home, db, () => {}, { keep: true }); if (source) { saveLegacy(home, db, source); publish(home, db, () => {}); } done = true; } finally { if (!done) dropOurs(db); db.close(); if (!done && fresh) for (const x of ['', '-wal', '-shm']) fs.rmSync(file + x, { force: true }); }
}
// 取り込みを断ったときは、attach が作った表を片付ける。残すと、同じ置き場でのやり直しが「もう、この設計の表がある」で止まる。つなぐ先の DB の、ほかの表には触らない
function dropOurs(db) {
  if (db.isTransaction) db.exec('ROLLBACK'); db.exec('PRAGMA foreign_keys = OFF; BEGIN'); const have = new Map(q(db, 'SELECT name, type FROM sqlite_master').map((r) => [r.name, r.type]));
  for (const type of ['trigger', 'view', 'table']) for (const o of OWN) if (o.type === type && have.get(o.name) === type) db.exec(`DROP ${type.toUpperCase()} "${o.name}"`); db.exec('COMMIT');
}

// 決まりを持つ表(schema.sql が行を入れる表)の、最初の行が、全部残っているかを見る。行の追加は見ない
export function lostRules(db) {
  const base = openForms(':memory:'); base.exec(SCHEMA); const out = [];
  for (const t of [...new Set([...SCHEMA.matchAll(/^INSERT (?:OR IGNORE )?INTO (\w+)/gm)].map((m) => m[1]))]) {
    const rows = base.prepare(`SELECT * FROM "${t}"`).all(); if (!rows.length) continue;
    const has = db.prepare(`SELECT 1 FROM "${t}" WHERE ${Object.keys(rows[0]).map((c) => `"${c}" IS ?`).join(' AND ')}`);
    const lost = rows.filter((r) => !has.get(...Object.values(r))).length; if (lost) out.push(`skills.db: 決まりの表 ${t} の行が ${lost} 行、schema.sql と違うか、消えている`);
  }
  base.close(); return out;
}
// ---- 確かめるコマンドの本体。書き出しと保存用が、DB から作った中身と同じかを比べる ----
export function check(home) {
  const db = open(home); const diffs = []; const staged = fs.mkdtempSync(path.join(home, '.確かめ-'));
  try {
    // 画面のファイル: DB が持つパスのファイルが、あって、DB のハッシュと同じか。違う物は、ここで全部出して、残りの確かめは、今のファイルの中身で続ける。本文が DB に残っていないかも見る
    { const bad = new Map(); defineFileBody(db, home, bad); q(db, 'SELECT hash, length(body) n FROM content_body'); for (const [f, why] of [...bad].sort()) diffs.push(`${f}: ${why}`); }
    for (const r of q(db, 'SELECT s.file FROM sf_screen_file s JOIN content c ON c.hash = s.hash WHERE c.file IS NOT s.file ORDER BY s.file')) diffs.push(`skills.db: 画面のファイル ${r.file} の本文が、DB に入っているか、パスが違う`);
    for (const h of badHashes(db)) diffs.push(`skills.db: 中身の行 ${h.slice(0, 12)} の hash が、中身の SHA-256 と違う`);
    // CHECK、NOT NULL、外部キーを、DB に見直させる(制約を外して入れた行を、見つける)
    { const names = new Set(OWN.map((o) => o.name)); for (const r of q(db, 'PRAGMA integrity_check')) { const m = Object.values(r)[0]; if (m !== 'ok' && [...names].some((n) => String(m).includes(n))) diffs.push(`skills.db: 制約に合わない行がある: ${String(m).slice(0, 120)}`); } for (const r of q(db, 'PRAGMA foreign_key_check')) if (names.has(r.table)) diffs.push(`skills.db: 表 ${r.table} の行が指す、表 ${r.parent} の行がない`); }
    for (const v of q(db, 'SELECT rule, skill, target FROM violation')) if (STOP_RULES.has(v.rule)) diffs.push(`skills.db: ${v.rule}: ${v.skill} ${v.target}`);
    diffs.push(...legacyDiffs(db, home));
    diffs.push(...lostRules(db));
    // 古い guide.html(作ったあとに、中身、検査の結果、ひな形のどれかが変わった)
    for (const g of q(db, 'SELECT skill, reason FROM guide_stale')) diffs.push(`書き出し/${skillDir(db, g.skill)}/guide.html: 古い(${g.reason})`);
    for (const g of q(db, 'SELECT bundle, reason FROM bundle_guide_stale')) diffs.push(`${DIST}/${bundleGuideName(g.bundle)}: 古い(${g.reason})`);
    for (const g of q(db, 'SELECT bundle, template_version v FROM bundle_guide_build')) if (g.v !== bundleGuideVersion()) diffs.push(`${DIST}/${bundleGuideName(g.bundle)}: 古い(作ったあとに、ひな形が変わった)`);
    const tv = db.prepare('SELECT version v FROM guide_template WHERE id = 1').get()?.v; if (tv && tv !== templateVersion()) diffs.push(`guide.html のひな形(作るスクリプトと、その CSS と JS)が、guide.html を作ったあとに変わった。作り直すコマンドで、作り直してください。`);
    render(db, staged);
    const walk = (base, rel = '') => (fs.existsSync(path.join(base, rel)) ? fs.readdirSync(path.join(base, rel), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(base, path.posix.join(rel, e.name)) : [path.posix.join(rel, e.name)])) : []);
    // 一覧のページは、作る部品(LIST_TOOLKIT)がないと比べられない。ここでは比べず、公開の前の確かめ(releaseCheck)が止める
    for (const name of [OUT, DIST, SAVED, ...(hasList(db) && toolkit() ? [LIST_DIR] : [])]) {
      const want = new Set(walk(path.join(staged, name))); const have = new Set(walk(path.join(home, name)));
      for (const p of [...want].sort()) {
        if (!have.has(p)) { diffs.push(`${name}/${p}: ファイルがない`); continue; }
        const a = fs.readFileSync(path.join(staged, name, p)); const b = fs.readFileSync(path.join(home, name, p)); if (a.equals(b)) continue;
        const x = a.toString('utf8').split('\n'); const y = b.toString('utf8').split('\n'); const i = x.findIndex((l, k) => l !== y[k]);
        const line = i < 0 ? x.length + 1 : i + 1;
        diffs.push(`${name}/${p}:${line}: DB から作った中身と違う\n    DB から作った行: ${(x[line - 1] ?? '(行がない)').slice(0, 100)}\n    ファイルの行: ${(y[line - 1] ?? '(行がない)').slice(0, 100)}`);
      }
      for (const p of [...have].sort()) if (!want.has(p)) diffs.push(`${name}/${p}: DB にないファイルがある`);
    }
  } finally { fs.rmSync(staged, { recursive: true, force: true }); db.close(); }
  return diffs;
}
// 確かめるコマンドが、外れにせずに、一覧に出す行。どのスキルも使わない共通のファイルを置かないことは、規約の原文が求めていないので、終了コードを変えない(規則順-2)
export function checkList(home) { const db = open(home); try { return q(db, 'SELECT path FROM sf_common_unused ORDER BY path').map((r) => `どのスキルも使わない共通のファイル: ${r.path}`); } finally { db.close(); } }
// 確かめるコマンドが、1 行でもあれば知らせる決まり(取り込んだ実物のスキルで、違反が 0 行の決まりだけ)
export const STOP_RULES = new Set(['必ず要るファイルがない', '持たなくてよい理由があるのに、ファイルがある', 'ref の行のない ⟦番号⟧', 'component_ref の行のない参照記号', 'どの部品も指さない中身', 'テストの数のないテストの検査', '指摘の行のない不合格の検査']);
export { ETC };

// ---- 公開の前の確かめ。書き出したファイルが DB と 1 字も違わないこと、公開を止める決まりに当たらないこと、直していない危険の検査の指摘がないことを見る ----
export function releaseCheck(home) {
  const diffs = check(home); const db = open(home);
  try {
    return { diffs, blocks: [...q(db, 'SELECT skill, reason FROM skill_release_block').map((r) => `${r.skill}: ${r.reason}`), ...(listUnchecked(home) ? ['(一覧のページ): 確かめられない: 公開用のリポジトリの写しの場所(環境変数か設定の LIST_TOOLKIT)がない'] : []), ...(listWhy(home) ? [`(一覧のページ): 作れない: ${listWhy(home)}`] : [])] };
  } finally { db.close(); }
}

// ---- 下書き。直しを当てた DB を、コミットせずに、渡された関数に見せる。関数が終わったら、直しを取り消す(DB は、直す前のまま) ----
export async function draft(home, ops, look) {
  const db = open(home); const log = []; db.exec('BEGIN IMMEDIATE');
  try { prepare(db, ops, log); return await look(db); } finally { try { db.exec('ROLLBACK'); } catch { /* もう終わっている */ } db.close(); }
}
// 直しのない書き込み(検査の結果、読んだ記録、リンクの確かめの結果)を、1 つのトランザクションで行い、保存用のテキストを書き出す
export function record(home, write) {
  const db = open(home); db.exec('BEGIN IMMEDIATE');
  try { const hand = handEdits(home, db); const r = write(db); publish(home, db, () => db.exec('COMMIT'), { hand }); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch { /* もう終わっている */ } throw e; } finally { db.close(); }
}
export { stop };
