#!/usr/bin/env node
// 目的: プロジェクトのフォルダの DESIGN.mdの決定の記録.json と画面の見た目の現状調査結果.json を、読む前に、形のファイルとつながりの一覧で共通の確かめのスクリプトが確かめ(外れたときは止まる)、名前が最も新しい画面の見た目の現状調査結果のフォルダの 画面の見た目の現状調査結果.json を決め、ファイルごとの sha256 が今の画面のファイルと合うかと、画面のファイルが追加されたり消えたりしていないか(画面のファイルを選ぶ決まりは、設定の JSON の assets/画面のファイルの書き方.json から読む)と、画面の見た目の現状調査結果.json の外部の読み込みのうち、種類が stylesheet でリポジトリの中が true の css のパスがプロジェクトの中にあるかを確かめる。決定の記録がないときは、generating-design-decision-record を先に流す案内で、sha256 が合わないときと、画面のファイルが追加されたか消えたときは、reporting-repository-design-inventory を流し直す案内で止まる。step 4-1 も、同じ関数 findInputs を使う
// 引数: "<プロジェクトのフォルダ>"
// 読むもの: <プロジェクトのフォルダ>/DESIGN.mdの決定の記録.json、<プロジェクトのフォルダ>/design-inventory-results/ の下の最も新しいフォルダの 画面の見た目の現状調査結果.json、画面の見た目の現状調査結果.json が挙げるファイルと css と、スキルの references/ の形のファイル(DESIGN.mdの決定の記録.schema.json、画面の見た目の現状調査結果.schema.json)とつながりの一覧(<形の名前>.つながり.json)、assets/画面のファイルの書き方.json と references/画面のファイルの書き方.schema.json(read-asset.mjs 経由。reporting-repository-design-inventory と 1 字も違わない写し)
// 書くもの: なし(標準出力に {"決定の記録", "画面の見た目の現状調査結果.json", "css"(パスの配列), "版"(2 つのファイルの sha256 の先頭 12 桁)} の 1 行の JSON。パスの区切りは /。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は決めた。1 は決定の記録か画面の見た目の現状調査結果がないか読めないか古い形である、決定の記録が決めた形と合わない、画面の見た目の現状調査結果の sha256 が今のファイルと違う、画面のファイルが追加されたか消えた、css の読み込みの先がプロジェクトの中にない。2 は呼び出しの誤り(決定の記録と画面の見た目の現状調査結果.json の形かつながりが外れたときも、読む直前の確かめで止まる)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DECIDE_FIRST, inputStop, latestInventory, REINVENTORY } from './check-inputs.mjs';
import { parseRecord, recordProblems } from './decision-record.mjs';
import { expandInventory } from './inventory-file.mjs';
import { AssetError, once, readAsset } from './read-asset.mjs';

export class InputStop extends Error {
  constructor(reason, next) { super(reason); this.reason = reason; this.next = next; }
}
const slash = (p) => p.split(path.sep).join('/');
export const sha12 = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
const sha64 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// reporting-repository-design-inventory の scripts/project-files.mjs の SKIP、listFiles、findCss と同じ中身。調べる側と同じ順で読み込みの先を探すため、変えない。
// プロジェクトの中の、node_modules と .git と結果のフォルダを除くすべてのファイル(プロジェクトからの相対パス、名前の順)。
const SKIP = new Set(['node_modules', '.git', 'design-inventory-results', 'design-system-results', 'design-decision-results']);
function listFiles(root, rel = '') {
  // 追加されたファイルの一覧の順が、OS で変わらないように、名前の順に並べる。
  return fs.readdirSync(path.join(root, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((d) => {
    const r = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) return SKIP.has(d.name) ? [] : listFiles(root, r);
    return d.isFile() ? [r] : [];
  });
}

// 画面のファイルを選ぶ決まり(拡張子、外すフォルダ、外すファイル、値を決める設定のファイル)は、設定の JSON(assets/画面のファイルの書き方.json。reporting-repository-design-inventory と 1 字も違わない写し)から読む。調べる側と同じファイルの一覧を作るため、調べる側と同じ JSON を読む。
const RULES = once(() => readAsset('画面のファイルの書き方'));
// 拡張子は、JSON の「画面のファイルの拡張子」のすべての種類の和。
const UI_EXTS = once(() => new Set(Object.values(RULES()['画面のファイルの拡張子']).flat().map((e) => e.toLowerCase())));
const RESULT_DIRS = ['design-inventory-results', 'design-system-results', 'design-md-results', 'design-decision-results', 'ui-check-results'];
const SKIP_DIRS = once(() => new Set([...RULES()['依存と作った物のフォルダ'], ...RESULT_DIRS]));
const UI_SKIP_DIRS = once(() => new Set(RULES()['見本とテストのフォルダ']));
// 設定の JSON の名前の形を、大文字と小文字を分けずに当てる。
const UI_FILE_SKIP = once(() => RULES()['見本とテストのファイルの名前の形'].map((p) => new RegExp(p, 'i')));
// ファイルの名前の形は、設定の JSON が持つ文字列から作る。
const CONFIG_FILE = once(() => RULES()['値を決める設定のファイルの名前の形'].map((p) => new RegExp(p)));
// 秘密の情報のファイルを開かないように、名前だけで見分ける。
const isSecret = (name) => /^\.env/.test(name) || /\.(pem|key|p12|pfx)$/i.test(name) || /^id_(rsa|ed25519|ecdsa|dsa)/.test(name) || /^credentials/i.test(name);

export function isScreenFile(rel) {
  const dirs = rel.split('/');
  const name = dirs.pop();
  if (dirs.some((d) => SKIP_DIRS().has(d) || UI_SKIP_DIRS().has(d)) || isSecret(name)) return false;
  const ext = path.extname(name).toLowerCase();
  // 色や大きさの値を持つ JSON は、名前に token か theme を持つ。
  if (CONFIG_FILE().some((re) => re.test(name)) || (ext === '.json' && /token|theme/i.test(name))) return false;
  return UI_EXTS().has(ext) && !UI_FILE_SKIP().some((re) => re.test(name));
}

function screenFiles(root, rel = '') {
  return fs.readdirSync(path.join(root, rel), { withFileTypes: true }).flatMap((d) => {
    const r = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) return SKIP_DIRS().has(d.name) || UI_SKIP_DIRS().has(d.name) ? [] : screenFiles(root, r);
    return d.isFile() && isScreenFile(r) ? [r] : [];
  });
}

// 読み込みの先(? と # の後ろを除く)のファイルを、読み込んだファイルのフォルダから、プロジェクトのフォルダから、パスの末尾の一致の順に探す。
export function findCss(project, from, to) {
  // 読み込みの先の「?v=1」や「#…」は、ファイルの名前に入らない。
  const target = String(to).replace(/[?#].*$/, '');
  // 「/css/a.css」と「./css/a.css」を、同じファイルとして探す。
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
  // 読む直前に、形(形のファイル)を共通の確かめのスクリプトで確かめる。つながりは、画面のファイルの変更を挙げたあとに確かめる。
  const shape = inputStop(project, 'shape');
  if (shape) throw new InputStop(shape.reason, shape.next);
  const problems = recordProblems(parseRecord(fs.readFileSync(recordPath, 'utf8')));
  if (problems.length > 0) throw new InputStop(`決定の記録 ${slash(recordPath)} が、決めた形と合わない(${problems.slice(0, 3).join('。')})。`, DECIDE_FIRST);
  const invPath = latestInventory(project).file;
  // 引用の文を元の場所に戻した形で、あとの処理に渡す。
  const inv = expandInventory(JSON.parse(fs.readFileSync(invPath, 'utf8')));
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
  // 調べたときの一覧との差を、いつも同じ順で出す。
  const current = screenFiles(project).sort();
  const added = current.filter((f) => !recorded.has(f));
  // 消えたファイルの一覧も、いつも同じ順で出す。
  const removed = [...recorded].filter((f) => !current.includes(f)).sort();
  if (added.length + removed.length > 0) throw new InputStop(`画面のファイルが、画面の見た目の現状調査結果の調べた範囲と違う(追加されたファイル: ${added.join('、') || 'なし'}。消えたファイル: ${removed.join('、') || 'なし'})。`, REINVENTORY);
  if (changed.length > 0) throw new InputStop(`画面の見た目の現状調査結果.json の sha256 が今の画面のファイルと違う(${changed.slice(0, 5).join('、')}${changed.length > 5 ? `ほか ${changed.length - 5} 件` : ''})。`, REINVENTORY);
  // 形を通した 2 つのファイルについて、つながり(番号が指す先、引用の行)を確かめる。
  const linked = inputStop(project, 'links');
  if (linked) throw new InputStop(linked.reason, linked.next);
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
    if (e instanceof AssetError) return stop(2, e.reason, e.next);
    return stop(2, `find-inputs.mjs が思わぬ誤りで止まった(${String(e?.message ?? e).split('\n')[0]})`, '入力のファイルを確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
