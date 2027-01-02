// 目的: 置き場の DB と、書き出した途中のスキルのフォルダから、一覧のページ「スキルと規約の一覧.html」を作る部品(要件 F8)。直すコマンドが、直しと同じトランザクションの中で呼ぶ。
// 引数: なし(import して使う)
// 読むもの: DB、書き出した途中のスキルのフォルダ、環境変数 LIST_TOOLKIT のフォルダ(公開用のリポジトリの写し。計算の部品 scripts/、catalog/、規約と zip を持つ payload/、今のページの CSS と JS)
// 書くもの: 呼び出し側が渡したフォルダの 一覧/ と、一時フォルダ(終わる前に消す)
// 終了コード: なし。作れないときも投げない(一覧のデータの誤りと、LIST_TOOLKIT がないことで、直しと版の登録を断らないため。規則順-2)。ページの代わりに、理由のファイルを書く。理由のファイルがある間は、公開の前の確かめ(releaseCheck)が止める
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { DIR, q } from '../確かめ/lib.mjs';
import { buildList, checkListData, LIST_TEMPLATE, unfill, writeFiles } from './作る.mjs';
import { exportList, importList } from './一覧のデータ.mjs';
import { DATA_FILES, goalVideos, readJson, toolVideos } from './入力.mjs';

export const LIST_DIR = '一覧'; export const LIST_PAGE = 'スキルと規約の一覧.html'; export const LIST_WHY = '作れない理由.txt';
// 外部ツールの紹介動画は、目的を指す表 sf_goal_video に入らないので、表 list_setting の 1 行に持つ
const TOOL_VIDEOS_KEY = '外部ツールの紹介動画';
export const toolkit = () => { const r = process.env.LIST_TOOLKIT; return r && fs.existsSync(path.join(r, 'scripts/goal-scene.mjs')) ? path.resolve(r) : null; };
// 一覧のデータを取り込んだ DB か(取り込みが、必ず書く設定の行で見る)
export const hasList = (db) => q(db, "SELECT 1 FROM list_setting WHERE key = '出力の並び'").length > 0;

// 公開用のリポジトリの写しの、一覧のデータ(14 個の JSON、skill-catalog.json、紹介動画の一覧)を、表に入れる。スキルは、先に DB に入れておく。
// 写しの payload にあって DB にないスキルの行は、元の形のまま持つ(一覧のデータ.mjs の OUTSIDE_KEY)。DB にも payload にもないスキルは、名前の誤りなので止まる
export function importToolkit(db, root) {
  const data = Object.fromEntries(DATA_FILES.map((n) => [n, readJson(path.join(root, 'catalog/データ', n))])); const conf = readJson(path.join(root, 'scripts/skill-catalog.json'));
  const apart = conf.folders.flatMap((f) => f.skills.map((s) => ({ dir: f.dir, name: s.name }))).filter((s) => !q(db, 'SELECT 1 FROM skill WHERE name = ?', s.name).length);
  const none = apart.filter((s) => !fs.existsSync(path.join(root, 'payload', s.dir, '.claude/skills', s.name, 'SKILL.md'))); if (none.length) throw new Error(`一覧のデータにあるスキルが、DB にも、写しの payload にもない: ${none.map((s) => s.name).join('、')}`);
  const stat = importList(db, data, conf, new Set(apart.map((s) => s.name)));
  const videos = Object.entries(goalVideos(root));
  for (const [goal, v] of videos) db.prepare('INSERT INTO sf_goal_video(goal, video, poster, seconds) VALUES(?,?,?,?)').run(goal, v.video, v.poster, v.seconds);
  db.prepare('INSERT INTO list_setting(key, value) VALUES(?, ?)').run(TOOL_VIDEOS_KEY, JSON.stringify(toolVideos(root)));
  importPack(db, root, conf);
  return { goals: q(db, 'SELECT count(*) n FROM goal')[0].n, outputs: stat.outputs.rows, videos: videos.length, outside: apart.map((s) => s.name) };
}

// 目的ごとの zip の行(表 bundle)と、スキルのほかに zip に入れるファイルの中身(表 pack_file)を入れる。zip に何が入るかは、DB のビュー bundle_item が決める
export function importPack(db, root, conf) {
  const put = db.prepare('INSERT INTO pack_file(path, rule, body) VALUES(?,?,?)'); const text = (f) => fs.readFileSync(f, 'utf8');
  for (const n of ['LICENSE', 'NOTICE.md']) { const f = path.join(root, 'payload/skills', n); if (fs.existsSync(f)) put.run(n, null, text(f)); }
  // 規約集の文書と、同じフォルダの雛形とデータ(md と json)。案内の guide.html は、AI が読まないので入れない(公開版の scripts/set-parts.mjs の rulesOf と同じ選び方)
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  for (const f of conf.folders) for (const r of f.rules) { const base = path.join(root, 'payload', f.dir, '.claude/rules');
    for (const top of new Set(r.docs.map((d) => d.split('/')[0]))) { const at = path.join(base, top); if (fs.existsSync(at)) for (const x of (fs.statSync(at).isDirectory() ? walk(at) : [at])) if (/\.(md|json)$/.test(x)) put.run(`rules/${path.relative(base, x).normalize('NFC')}`, r.name, text(x)); } }
  // zip の名前。公開版の一覧(scripts/download-sets.mjs)にある目的は、その名前。ない目的は、守る規約集か、流れの 1 つ目の物の名前
  const file = path.join(root, 'scripts/download-sets.mjs'); const sets = fs.existsSync(file) ? createRequire(import.meta.url)(file) : { PLUGINS: [], FOLDERS: [] };
  const named = new Map([...sets.PLUGINS, ...sets.FOLDERS].map((x) => [x.goal, x.name])); const add = db.prepare('INSERT INTO bundle(name, goal) VALUES(?, ?)');
  for (const g of q(db, 'SELECT name FROM goal ORDER BY seq')) { const n = named.get(g.name) ?? q(db, 'SELECT rule n FROM goal_rule WHERE goal = ?1 ORDER BY seq LIMIT 1', g.name)[0]?.n ?? q(db, 'SELECT coalesce(skill, item) n FROM goal_step WHERE goal = ?1 AND human IS NULL ORDER BY seq LIMIT 1', g.name)[0]?.n;
    if (!n) throw new Error(`目的「${g.name}」の zip の名前を決められない(scripts/download-sets.mjs に行を加える)`); add.run(n.replace(/^\//, ''), g.name); }
}

// 計算の部品が読むフォルダを作る。写しの中身へのリンクを並べ、DB にあるスキルのフォルダだけを、DB から書き出した物に差し替える(SKILL.md の説明、最終出力の表、見本を、DB の中身で読ませるため)。DB にないスキル(names にない名前)は、写しのフォルダを読む
function stage(root, skillsDir, conf, tmp, names) {
  const link = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.symlinkSync(from, to); };
  const own = new Map(conf.folders.map((f) => [f.dir, f.skills.map((s) => s.name)]));
  for (const n of fs.readdirSync(root)) if (n !== 'payload' && n !== '.git') link(path.join(root, n), path.join(tmp, n));
  const pay = path.join(root, 'payload'); for (const n of fs.readdirSync(pay)) if (!own.has(n)) link(path.join(pay, n), path.join(tmp, 'payload', n));
  for (const [dir, skills] of own) {
    const rules = path.join(pay, dir, '.claude/rules'); if (fs.existsSync(rules)) link(rules, path.join(tmp, 'payload', dir, '.claude/rules'));
    for (const s of skills) {
      const from = names.has(s) ? path.join(skillsDir, s) : path.join(pay, dir, '.claude/skills', s); const to = path.join(tmp, 'payload', dir, '.claude/skills', s);
      // 見本を作るスクリプトは、リンクを通した起動では、見本を作らずに終わるので、持つスキルはコピーで置く。スキルごとのツールは、共有の置き場につなぐ
      if (!['scripts/make-sample.mjs', 'scripts/tests/見本/手順.json'].some((p) => fs.existsSync(path.join(from, p)))) { link(from, to); continue; }
      fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true }); const shared = path.join(process.env.SKILL_DATA_CHECK_TOOLS ?? '/run/current-system/sw/share/skill-tools', 'node_modules');
      if (!fs.existsSync(path.join(to, '.tools')) && fs.existsSync(shared)) link(shared, path.join(to, '.tools/node_modules'));
    }
    const common = path.join(skillsDir, '共通'); if (skills.some((s) => names.has(s)) && fs.existsSync(common)) link(common, path.join(tmp, 'payload', dir, '.claude/skills/共通'));
  }
}

// 一覧のページか、作れない理由を、dir の 一覧/ に書く。一覧のデータがない DB では、何も書かない
export function writeListPage(db, dir, skillsDir) {
  if (!hasList(db)) return; let files;
  try { files = buildPage(db, skillsDir); } catch (e) { files = { [LIST_WHY]: `${e.message}\n` }; }
  writeFiles(path.join(dir, LIST_DIR), files);
}
function buildPage(db, skillsDir) {
  const root = toolkit(); if (!root) throw new Error('公開用のリポジトリの写しの場所(環境変数か設定の LIST_TOOLKIT)がない'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'list-page-'));
  try {
    const at = path.join(tmp, 'root'); const { data, conf } = exportList(db); stage(root, path.resolve(skillsDir), conf, at, new Set(q(db, 'SELECT name FROM skill').map((r) => r.name)));
    const videos = Object.fromEntries(q(db, 'SELECT v.goal, v.video, v.poster, v.seconds FROM sf_goal_video v JOIN goal g ON g.name = v.goal ORDER BY g.seq').map(({ goal, ...v }) => [goal, v])); Object.assign(videos, JSON.parse(q(db, 'SELECT value FROM list_setting WHERE key = ?', TOOL_VIDEOS_KEY)[0]?.value ?? '{}'));
    const from = path.join(tmp, '入力.json'); const to = path.join(tmp, '結果.json'); const linked = {}; for (const r of q(db, 'SELECT skill, skill_output_name AS name FROM list_output WHERE skill_output_name IS NOT NULL AND (sample IS NOT NULL OR sample_seq IS NOT NULL) ORDER BY skill, seq')) (linked[r.skill] ??= []).push(r.name);
    fs.writeFileSync(from, JSON.stringify({ root: at, data, conf, videos, linked }));
    const r = spawnSync(process.execPath, ['--no-warnings', path.join(DIR, '..', 'ページ', '一覧を計算する.mjs'), from, to], { encoding: 'utf8', maxBuffer: 1e9 });
    if (r.status !== 0) throw new Error(`一覧のページの値を計算できない(終了コード ${r.status}): ${(r.stderr || '').trim().split('\n').find((l) => /Error/.test(l)) ?? (r.stderr || '').trim().split('\n').pop()}`.replaceAll(at, '<写し>'));
    const result = readJson(to); if (result.errors.length) throw new Error(`一覧のページを作れない。一覧のデータの誤り ${result.errors.length} 件:\n${result.errors.slice(0, 20).map((e) => `  - ${e}`).join('\n')}`);
    checkListData(db, result);
    const parts = unfill(LIST_TEMPLATE, fs.readFileSync(path.join(root, 'payload', LIST_PAGE), 'utf8')); // CSS と JS だけを使う
    return buildList(result, parts, '1 ファイル').files;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
