#!/usr/bin/env node
// 目的: スキルを、スキル管理 DB に登録できるかで確かめる。DB の制約に断られたスキルは、取り込みも公開もしない。integrate.mjs と publish.mjs が呼ぶ。
// 使い方: node tools/cloud/register-db.mjs <スキルのフォルダ>... [--keep <フォルダ>]
//   今あるファイルを DB の行として読み込み、制約と安全性の検出を通して版を登録し、DB から書き出したファイルが元と 1 字も違わないことを確かめる。
//   登録データから作ったスキル(登録データが docs/design/skills/登録データ/<スキル>/ にある)は、今あるファイルを読み込む代わりに、その登録データをもう一度登録し、書き出したファイルを比べる。
//   登録データの欄には、ファイルに出ない行(出力を作る step など)もあるので、ファイルだけを読み込むより多くの決まりを掛けられる。登録データから登録する入口は form.mjs が持つ。
//   禁止語は、md のほかに、スクリプト、SQL、HTML、JSON の読まれる文も調べる。断るのは、新しく増えた分だけである。比べる相手は、origin/main にある、同じ名前のスキルとする。そこにない新しいスキルは、禁止語が 1 つでもあれば断る。
//   登録は一時フォルダで行い、スキルのフォルダは変えない。--keep を付けると、断られた理由と DB を、そのフォルダに残す。
//   スキル管理 DB に登録するスクリプトは node 22.23.2 だけで動く(別の版の SQLite では、決まりのビューを読めない)ので、setup.mjs が入れた node で動かす。
// 終了コード: 0 は全部のスキルを登録できた。1 は断られたスキルがあるか、登録のスクリプトが動かない(理由を出す)
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DB_NODE, DB_TOOLS, FORBIDDEN, HOME_REPO, PUBLIC_SKILLS, SHIPPED, TEST_SAMPLES, TEXTLINT_BIN } from './setup.mjs';

const FACTORY_DIR = path.join(HOME_REPO, 'docs/design/skills/新しいskillファクトリー');
const REGISTER = path.join(FACTORY_DIR, '試し/登録する.mjs');
// 案内と検査の記録は、中身の登録のあとに案内を作るスクリプトが作る
const LATER = new Set(['guide.html', 'assets/guide/認定.json']);
// 作る作業の記録。作業のフォルダのスキルは横に持つが、正本には移さないので、正本では違いとして断る
const RECORDS = /^(構成の案\.md|依頼の一覧\.md|tests\/.*)$/;
const AT_ONCE = 3;
export const FORMS = 'docs/design/skills/登録データ';
const FORM_NAME = /^登録データ-([123])\.jsonc$/;
// 登録データのほかに、登録が読むファイル。状態、記録、置き場は、登録のたびに作り直す
export const isForm = (f) => FORM_NAME.test(f) || f === '新しい定型文.json' || /\.(mjs|js)$/.test(f);

// スキル管理 DB に登録するスクリプトに渡す環境変数。この PC だけの設定を読まずに、同梱の写しを使う
export function toolEnv(temp) {
  const names = path.join(temp, '名前.json');
  fs.writeFileSync(names, JSON.stringify(JSON.parse(fs.readFileSync(FORBIDDEN, 'utf8')).forbiddenContent));
  return {
    ...process.env, PATH: `${path.dirname(DB_NODE)}${path.delimiter}${process.env.PATH}`, SKILL_DATA_CHECK_TOOLS: DB_TOOLS, TEXTLINT_BIN, DANGER_NAME_LIST: names,
    GUIDE_GENERATOR: path.join(FACTORY_DIR, '同梱/generating-skill-guide/scripts/generate-guide.mjs'), TEXTLINT_CONFIG: path.join(FACTORY_DIR, '同梱/textlint/.textlintrc.json'), SKILL_OUTPUT_CSS: path.join(FACTORY_DIR, '同梱/skill-output.css'),
  };
}
// 直す前のスキルと共通のフォルダを、git の記録から temp に取り出す。戻り値は、スキルのフォルダ。記録にない新しいスキルのフォルダは空で、隣に 共通 だけがある
const HOMES = ['payload/skills/.claude/skills', 'skills', 'skills-pool', 'imported-skills'];
export function beforeOf(skillDir, temp, { root = HOME_REPO, ref = 'origin/main' } = {}) {
  const git = (...a) => spawnSync('git', ['-C', root, ...a], { maxBuffer: 1 << 30 }); const name = path.basename(skillDir);
  if (git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`).status !== 0) throw new Error(`直す前の中身を読めない: ${ref} がない。git fetch origin main を流す`);
  const at = HOMES.find((h) => git('cat-file', '-e', `${ref}:${h}/${name}/SKILL.md`).status === 0); // リンクで置いたスキルは、リンクの先の側で見つかる
  // 新しいスキルは、共通のフォルダだけを取り出す。共通の前からある禁止語では断らず、スキルの文の禁止語は全部を断る
  const out = path.join(temp, '直す前'); fs.mkdirSync(path.join(out, name), { recursive: true }); const shared = [at, HOMES[0]].find((h) => h && git('cat-file', '-e', `${ref}:${h}/共通/scripts`).status === 0); // skills/共通 はリンクなので、実物の側を取り出す
  for (const [from, take] of [[at, name], [shared, '共通']]) { if (!from) continue;
    const tar = git('archive', '--format=tar', `${ref}:${from}`, take); if (tar.status !== 0) throw new Error(`直す前の中身を取り出せない: ${String(tar.stderr).trim().slice(0, 300)}`);
    const r = spawnSync('tar', ['-xf', '-', '-C', out], { input: tar.stdout }); if (r.status !== 0) throw new Error(`直す前の中身を取り出せない: ${String(r.stderr).trim().slice(0, 300)}`); }
  return path.join(out, name);
}
// 配る版の、直す前のスキル。配ったときの中身を temp に写す。自分で作った新しいスキルのフォルダは空にする
function shippedOf(skillDir, temp) {
  const name = path.basename(skillDir); const out = path.join(temp, '直す前'); fs.mkdirSync(path.join(out, name), { recursive: true });
  for (const n of [name, '共通']) if (fs.existsSync(path.join(SHIPPED, n))) fs.cpSync(path.join(SHIPPED, n), path.join(out, n), { recursive: true });
  return path.join(out, name);
}
const run = (command, args, o) => new Promise((done, fail) => {
  const p = spawn(command[0], [...command.slice(1), ...args], { ...o, stdio: ['ignore', 'pipe', 'pipe'] }); let text = '';
  for (const s of [p.stdout, p.stderr]) { s.setEncoding('utf8'); s.on('data', (x) => { text += x; }); }
  p.on('error', fail); p.on('close', (status) => done({ status, text: text.trim() }));
});
export const COMMAND = [DB_NODE, '--no-warnings', REGISTER];

// 登録データのフォルダを登録する。DB は temp の下に作る。戻り値の out は、登録できたときの書き出しのフォルダ
export async function runForms(work, temp, command = COMMAND, more = {}) {
  const at = (...p) => path.join(temp, 'DB', ...p); fs.rmSync(at(), { recursive: true, force: true }); fs.mkdirSync(at(), { recursive: true });
  const env = { ...toolEnv(temp), XDG_CONFIG_HOME: at('設定'), XDG_DATA_HOME: at('置き場'), SKILL_FACTORY_CONFIG: at('なし.json'), SKILL_DESIGN_DIR: path.join(HOME_REPO, 'docs/design/skills/スキルをDBで組み立てる設計'), SKILLS_ROOT: path.join(HOME_REPO, PUBLIC_SKILLS), ...more };
  const r = await run(command, ['登録データ', work], { cwd: temp, env }); const out = at('置き場/skill-factory/書き出し');
  return { ...r, out: r.status === 0 && fs.existsSync(out) ? out : null };
}
// 残した登録データを、1 回目から順に確かめ直して登録する。最後の回だけを動かすと、前の回の登録データの文の指摘(使わない語など)を見ないまま登録できてしまう
export async function runKept(work, temp, command, more) {
  fs.writeFileSync(path.join(work, '状態.json'), JSON.stringify({ round: 1, done: false, hashes: {} }));
  for (let n = 1; ; n++) { const r = await runForms(work, temp, command, more); if (r.status !== 0 || r.out || n === 3) return r; }
}
async function registerForms(forms, skillDir, temp, command) {
  const name = path.basename(skillDir); const work = path.join(temp, '登録データ'); fs.mkdirSync(work);
  const files = fs.readdirSync(forms).filter(isForm); for (const f of files) fs.copyFileSync(path.join(forms, f), path.join(work, f));
  if (!files.some((f) => FORM_NAME.test(f))) return [`登録データの JSON ファイルがない: ${forms}`];
  const r = await runKept(work, temp, command);
  if (!r.out) return [`登録データの JSON ファイルを登録できない(${FORMS}/${name}): ${r.text}`];
  // 登録データが作る構成と共通の部品は、登録データを登録するスクリプトが持つので、スキルのフォルダだけを比べる
  return fs.existsSync(path.join(r.out, name)) ? differences(r.out, skillDir, false) : [`登録データの JSON ファイルが作るスキルの名前が、${name} でない`];
}

export const filesOf = (dir) => new Map(fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
  .map((e) => path.join(e.parentPath, e.name)).map((f) => [path.relative(dir, f).split(path.sep).join('/').normalize('NFC'), f])
  .filter(([rel]) => !LATER.has(rel) && !/(^|\/)(\.tools|node_modules)(\/|$)/.test(rel)));

// まとめ.sql は、このスキルが使う決まりだけが書き出されるので、書き出された決まりが 1 件ずつ元にあるかを比べる
const parts = (f) => new Set(fs.readFileSync(f, 'utf8').split(/^(?=-- ■ )/m).map((x) => x.trimEnd()).filter((x) => x.startsWith('-- ■ ')));
const partsIn = (made, from) => { const all = parts(from); const some = [...parts(made)]; return some.length > 0 && some.every((x) => all.has(x)); };

// DB から書き出したファイルと、元のファイルの違い。共通のフォルダは、このスキルが使うファイルだけが書き出される
export function differences(outDir, skillDir, withCommon = true) {
  const name = path.basename(skillDir); const bad = [];
  const same = (a, b) => fs.readFileSync(a).equals(fs.readFileSync(b));
  const [made, from] = [filesOf(path.join(outDir, name)), filesOf(skillDir)];
  if (!fs.realpathSync(skillDir).startsWith(fs.realpathSync(HOME_REPO) + path.sep)) for (const rel of from.keys()) if (RECORDS.test(rel)) from.delete(rel);
  for (const rel of new Set([...made.keys(), ...from.keys()])) if (!made.has(rel) || !from.has(rel) || !same(made.get(rel), from.get(rel))) bad.push(`DB から書き出した中身と違う: ${name}/${rel}`);
  const common = path.join(outDir, '共通');
  if (withCommon && fs.existsSync(common)) for (const [rel, f] of filesOf(common)) { const at = path.join(skillDir, '../共通', rel); if (!fs.existsSync(at) || !(path.basename(rel) === 'まとめ.sql' ? partsIn(f, at) : same(f, at))) bad.push(`DB から書き出した中身と違う: 共通/${rel}`); }
  return bad;
}

// 戻り値は、断られた理由の行。空なら登録できた。登録のスクリプトが動かないときは、合格にせずに止まる
// 共通のテストは、隣のスキルの見本も読む。配る版には隣のスキルがないので、スキルと共通のフォルダの写しの隣に、見本を並べる
function withSamples(at, temp) {
  const shared = path.join(at, '../共通'); const name = path.basename(at);
  if (!TEST_SAMPLES || !fs.existsSync(shared)) return at;
  const root = path.join(temp, '並べたスキル'); const filter = (f) => !['.tools', 'node_modules'].includes(path.basename(f));
  for (const n of fs.readdirSync(TEST_SAMPLES)) if (n !== name) fs.cpSync(path.join(TEST_SAMPLES, n), path.join(root, n), { recursive: true });
  fs.cpSync(fs.realpathSync(shared), path.join(root, '共通'), { recursive: true, filter });
  fs.cpSync(at, path.join(root, name), { recursive: true, filter });
  return path.join(root, name);
}
export async function registerDb(skillDir, { keep, command = COMMAND, forms = path.join(HOME_REPO, FORMS), before = SHIPPED ? shippedOf : beforeOf } = {}) {
  const at = path.resolve(skillDir); const name = path.basename(at);
  if (!fs.existsSync(command[0])) throw new Error(`スキル管理 DB に登録するスクリプトを動かす node がない: ${command[0]}。先に node tools/cloud/setup.mjs を流す`);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-register-')); const work = keep ? path.join(path.resolve(keep), name) : path.join(temp, '作業');
  try {
    // 直し.json が残っていると、元のファイルと違う中身を登録するので、毎回、空から始める
    if (keep) fs.rmSync(work, { recursive: true, force: true });
    if (fs.existsSync(path.join(forms, name))) return await registerForms(path.join(forms, name), at, temp, command);
    const old = before(at, temp); // 比べる相手。null なら、共通の文も含めて、禁止語の全部を断る
    const r = await run(command, ['直し', work, withSamples(at, temp)], { cwd: temp, env: { ...toolEnv(temp), ...(old ? { SKILL_BEFORE: old } : {}) } });
    const why = path.join(work, '断った理由.txt');
    if (r.status === 1 && fs.existsSync(why)) return [...new Set(fs.readFileSync(why, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean))];
    const out = path.join(work, '置き場/書き出し');
    if (r.status !== 0 || !fs.existsSync(path.join(work, '置き場/skills.db')) || !fs.existsSync(path.join(out, name))) throw new Error(`${name} の DB への登録が動かない(終了コード ${r.status}): ${r.text.slice(-800)}`);
    return differences(out, at);
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}

// 何本かを、同時に 3 本まで登録する。戻り値は、スキルのフォルダごとの断られた理由
export async function registerAll(dirs, o = {}) {
  const left = [...dirs]; const out = new Map();
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, left.length) }, async () => { while (left.length) { const d = left.shift(); out.set(d, await registerDb(d, o)); } }));
  return new Map(dirs.map((d) => [d, out.get(d)]));
}

// 断られたスキルがあれば、スキルごとに先頭の数行を並べて止める
export async function mustRegister(dirs, o = {}) {
  const bad = [...await registerAll(dirs, o)].filter(([, lines]) => lines.length);
  if (bad.length) throw new Error(`スキル管理 DB に登録できないスキルがある:\n${bad.map(([d, lines]) => `${path.basename(d)}: ${lines.length} 件\n${lines.slice(0, 20).map((l) => `  ${l.slice(0, 400)}`).join('\n')}`).join('\n')}\n全部の理由は node tools/cloud/register-db.mjs <スキルのフォルダ> --keep <フォルダ> で出す`);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2); const i = args.indexOf('--keep'); const keep = i >= 0 ? args.splice(i, 2)[1] : undefined;
  if (!args.length || (i >= 0 && !keep)) { console.error('引数が足りない: <スキルのフォルダ>... [--keep <フォルダ>]'); process.exitCode = 1; }
  else registerAll(args.map((d) => path.resolve(d)), { keep }).then((all) => {
    for (const [d, lines] of all) { console.log(lines.length ? `断られた: ${path.basename(d)}(${lines.length} 件)` : `登録できた: ${path.basename(d)}`); for (const l of lines) console.log(`  ${l}`); if (lines.length) process.exitCode = 1; }
  }).catch((e) => { console.error(`停止した: ${e.message}`); process.exitCode = 1; });
}
