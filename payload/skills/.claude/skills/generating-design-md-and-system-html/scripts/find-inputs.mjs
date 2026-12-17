#!/usr/bin/env node
// 目的: step 2-2 で、プロジェクトのフォルダの DESIGN.mdの決定の記録.json を読んで決めた形に合うかを確かめ、名前が最も新しい画面の見た目の現状調査結果のフォルダの 画面の見た目の現状調査結果.json を決め、ファイルごとの sha256 が今の画面のファイルと合うかと、画面のファイルが追加されたり消えたりしていないかと、画面の見た目の現状調査結果.json の外部の読み込みのうち、種類が stylesheet でリポジトリの中が true の css のパスがプロジェクトの中にあるかを確かめる。決定の記録がないときは、generating-design-decision-record を先に流す案内で、sha256 が合わないときと、画面のファイルが追加されたか消えたときは、reporting-repository-design-inventory を流し直す案内で止まる。step 4-1 も、同じ関数 findInputs を使う
// 引数: "<プロジェクトのフォルダ>"
// 読むもの: <プロジェクトのフォルダ>/DESIGN.mdの決定の記録.json、<プロジェクトのフォルダ>/design-inventory-results/ の下の最も新しいフォルダの 画面の見た目の現状調査結果.json、画面の見た目の現状調査結果.json が挙げるファイルと css
// 書くもの: なし(標準出力に {"決定の記録", "画面の見た目の現状調査結果.json", "css"(パスの配列), "版"(2 つのファイルの sha256 の先頭 12 桁)} の 1 行の JSON。パスの区切りは /。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は決めた。1 は決定の記録か画面の見た目の現状調査結果がないか読めない、決定の記録が決めた形と合わない、画面の見た目の現状調査結果の sha256 が今のファイルと違う、画面のファイルが追加されたか消えた、css の読み込みの先がプロジェクトの中にない。2 は呼び出しの誤り
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRecord, recordProblems } from './decision-record.mjs';

export class InputStop extends Error {
  constructor(reason, next) { super(reason); this.reason = reason; this.next = next; }
}
const slash = (p) => p.split(path.sep).join('/');
export const sha12 = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
const sha64 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const REINVENTORY = 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直し、generating-design-decision-record で決め直してから、もう一度依頼する。';
const DECIDE_FIRST = 'generating-design-decision-record を先に流して、決定の記録を作ってから、もう一度依頼する。';

// reporting-repository-design-inventory の scripts/project-files.mjs の SKIP、listFiles、findCss と同じ中身。調べる側と同じ順で読み込みの先を探すため、変えない。
// プロジェクトの中の、node_modules と .git と結果のフォルダを除くすべてのファイル(プロジェクトからの相対パス、名前の順)。
const SKIP = new Set(['node_modules', '.git', 'design-inventory-results', 'design-system-results', 'design-decision-results']);
function listFiles(root, rel = '') {
  return fs.readdirSync(path.join(root, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((d) => {
    const r = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) return SKIP.has(d.name) ? [] : listFiles(root, r);
    return d.isFile() ? [r] : [];
  });
}

// reporting-repository-design-inventory の scripts/project-files.mjs が画面のファイルを選ぶ決まり(拡張子、外すフォルダ、外すファイル)と同じ中身。調べる側と同じファイルの一覧を作るため、変えない。
const UI_EXTS = new Set(['.html', '.htm', '.xhtml', '.jsx', '.tsx', '.vue', '.svelte', '.astro', '.js', '.ts', '.mjs', '.cjs', '.css', '.scss', '.sass', '.less', '.php', '.erb', '.ejs', '.hbs', '.twig', '.jsp', '.cshtml']);
const RESULT_DIRS = ['design-inventory-results', 'design-system-results', 'design-md-results', 'design-decision-results', 'ui-check-results'];
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '__pycache__', '.next', '.nuxt', 'vendor', 'coverage', '.claude', ...RESULT_DIRS]);
const UI_SKIP_DIRS = new Set(['mockups', 'mocks', '__mocks__', 'e2e', 'docs', 'tests', 'test', '__tests__', 'stories', '.storybook', 'storybook-static', 'fixtures']);
const UI_FILE_SKIP = /(\.(test|spec|stories)\.[^.]+|\.min\.(js|css)|\.d\.ts)$/i;
const isSecret = (name) => /^\.env/.test(name) || /\.(pem|key|p12|pfx)$/i.test(name) || /^id_(rsa|ed25519|ecdsa|dsa)/.test(name) || /^credentials/i.test(name);

export function isScreenFile(rel) {
  const dirs = rel.split('/');
  const name = dirs.pop();
  if (dirs.some((d) => SKIP_DIRS.has(d) || UI_SKIP_DIRS.has(d)) || isSecret(name)) return false;
  const ext = path.extname(name).toLowerCase();
  if (/^tailwind\.config\./.test(name) || (ext === '.json' && /token|theme/i.test(name))) return false;
  return UI_EXTS.has(ext) && !UI_FILE_SKIP.test(name);
}

function screenFiles(root, rel = '') {
  return fs.readdirSync(path.join(root, rel), { withFileTypes: true }).flatMap((d) => {
    const r = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) return SKIP_DIRS.has(d.name) || UI_SKIP_DIRS.has(d.name) ? [] : screenFiles(root, r);
    return d.isFile() && isScreenFile(r) ? [r] : [];
  });
}

// 読み込みの先(? と # の後ろを除く)のファイルを、読み込んだファイルのフォルダから、プロジェクトのフォルダから、パスの末尾の一致の順に探す。
export function findCss(project, from, to) {
  const target = String(to).replace(/[?#].*$/, '');
  const bare = target.replace(/^(?:\.\/|\/)+/, '');
  const inside = (p) => !path.relative(project, p).startsWith('..') && fs.existsSync(p) && fs.statSync(p).isFile();
  const direct = [path.join(project, path.dirname(String(from ?? '.')), target), path.join(project, bare)].find(inside);
  if (direct || !bare) return direct ?? null;
  const tail = listFiles(project).find((f) => `/${f}`.endsWith(`/${bare}`));
  return tail ? path.join(project, tail) : null;
}

// プロジェクトのフォルダから入力を決める。決められないときは InputStop を投げる。
export function findInputs(project) {
  const recordPath = path.join(project, 'DESIGN.mdの決定の記録.json');
  if (!fs.existsSync(recordPath)) throw new InputStop(`決定の記録 ${slash(recordPath)} がない。`, DECIDE_FIRST);
  const problems = recordProblems(parseRecord(fs.readFileSync(recordPath, 'utf8')));
  if (problems.length > 0) throw new InputStop(`決定の記録 ${slash(recordPath)} が、決めた形と合わない(${problems.slice(0, 3).join('。')})。`, DECIDE_FIRST);
  const resultsDir = path.join(project, 'design-inventory-results');
  const folders = fs.existsSync(resultsDir) ? fs.readdirSync(resultsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort().reverse() : [];
  if (folders.length === 0) throw new InputStop(`画面の見た目の現状調査結果のフォルダ ${slash(resultsDir)} の下にフォルダがない。`, REINVENTORY);
  const invPath = path.join(resultsDir, folders[0], '画面の見た目の現状調査結果.json');
  if (!fs.existsSync(invPath)) throw new InputStop(`最も新しい画面の見た目の現状調査結果のフォルダ ${slash(path.join(resultsDir, folders[0]))} に 画面の見た目の現状調査結果.json がない。`, REINVENTORY);
  let inv;
  try { inv = JSON.parse(fs.readFileSync(invPath, 'utf8')); } catch (e) { throw new InputStop(`画面の見た目の現状調査結果.json ${slash(invPath)} を JSON として読めない(${String(e.message).split('\n')[0]})。`, REINVENTORY); }
  const range = inv['調べた範囲'] ?? {};
  const raw = range['ファイル'] ?? range['ファイルごとの sha256'] ?? [];
  const entries = Array.isArray(raw) ? raw.map((e) => [e['パス'] ?? e['ファイル'] ?? e.path, e.sha256]) : Object.entries(raw);
  const changed = [];
  for (const [rel, sum] of entries) {
    const full = path.resolve(project, String(rel));
    if (!fs.existsSync(full) || sha64(fs.readFileSync(full)) !== sum) changed.push(String(rel));
  }
  // 調べた範囲の一覧には文書と読み込んだ css も入るので、画面のファイルだけに絞る。読めなかった画面のファイルは、一覧でなく保留にある。
  const recorded = new Set([...entries.map(([rel]) => String(rel)), ...(inv['保留'] ?? []).filter((h) => h['種類'] === '読めないファイル').map((h) => String(h['ファイル']))].filter(isScreenFile));
  const current = screenFiles(project).sort();
  const added = current.filter((f) => !recorded.has(f));
  const removed = [...recorded].filter((f) => !current.includes(f)).sort();
  if (added.length + removed.length > 0) throw new InputStop(`画面のファイルが、画面の見た目の現状調査結果の調べた範囲と違う(追加されたファイル: ${added.join('、') || 'なし'}。消えたファイル: ${removed.join('、') || 'なし'})。`, REINVENTORY);
  if (changed.length > 0) throw new InputStop(`画面の見た目の現状調査結果.json の sha256 が今の画面のファイルと違う(${changed.slice(0, 5).join('、')}${changed.length > 5 ? `ほか ${changed.length - 5} 件` : ''})。`, REINVENTORY);
  const css = [];
  for (const r of inv['外部']?.['読み込み'] ?? []) {
    if (r['種類'] !== 'stylesheet' || r['リポジトリの中'] !== true) continue;
    const hit = findCss(project, r['ファイル'], r['先']);
    if (!hit) throw new InputStop(`css ${r['先']}(${r['ファイル']}:${r['行']})がプロジェクトの中に見つからない。`, `画面の見た目の現状調査結果.json の外部の読み込みの ${r['先']} と、そのファイルがプロジェクトの中にあるかを確かめる。`);
    if (!css.includes(slash(hit))) css.push(slash(hit));
  }
  return {
    inventory: inv,
    paths: {
      決定の記録: slash(recordPath),
      '画面の見た目の現状調査結果.json': slash(invPath),
      css,
      版: { 決定の記録: sha12(fs.readFileSync(recordPath)), '画面の見た目の現状調査結果.json': sha12(fs.readFileSync(invPath)) },
    },
  };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 1 || !argv[0]) return stop(2, 'find-inputs.mjs の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/find-inputs.mjs" "<プロジェクトのフォルダ>" の形で、もう一度実行する。');
  try {
    process.stdout.write(JSON.stringify(findInputs(path.resolve(argv[0])).paths) + '\n');
    return 0;
  } catch (e) {
    if (e instanceof InputStop) return stop(1, e.reason, e.next);
    return stop(2, `find-inputs.mjs が思わぬ誤りで止まった(${String(e?.message ?? e).split('\n')[0]})`, '入力のファイルを確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
