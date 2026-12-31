#!/usr/bin/env node
// 目的: プロジェクトのフォルダの DESIGN.mdの決定の記録.json と画面の見た目の現状調査結果.json を、読む前に、形のファイルとつながりの一覧で共通の確かめのスクリプトが確かめ(外れたときは止まる)、名前が最も新しい画面の見た目の現状調査結果のフォルダの 画面の見た目の現状調査結果.json を決め、ファイルごとの sha256 が今の画面のファイルと合うかと、画面のファイルが追加されたり消えたりしていないか(画面のファイルを選ぶ決まりは、設定の JSON の ../共通/assets/画面のファイルの書き方.json から読む)と、画面の見た目の現状調査結果.json の外部の読み込みのうち、種類が stylesheet でリポジトリの中が true の css のパスがプロジェクトの中にあるかを確かめる。決定の記録がないときは、generating-design-decision-record を先に流す案内で、sha256 が合わないときと、画面のファイルが追加されたか消えたときは、reporting-repository-design-inventory を流し直す案内で止まる。step 4-1 も、同じ関数 findInputs を使う
// 引数: "<プロジェクトのフォルダ>"
// 読むもの: <プロジェクトのフォルダ>/DESIGN.mdの決定の記録.json、<プロジェクトのフォルダ>/design-inventory-results/ の下の最も新しいフォルダの 画面の見た目の現状調査結果.json、画面の見た目の現状調査結果.json が挙げるファイルと css と、スキルの references/ の形のファイル(DESIGN.mdの決定の記録.schema.json、画面の見た目の現状調査結果.schema.json)とつながりの一覧(<形の名前>.つながり.json)、../共通/assets/画面のファイルの書き方.json と ../共通/references/画面のファイルの書き方.schema.json(read-asset.mjs 経由。reporting-repository-design-inventory と 1 字も違わない写し)
// 書くもの: なし(標準出力に {"決定の記録", "画面の見た目の現状調査結果.json", "css"(パスの配列), "版"(2 つのファイルの sha256 の先頭 12 桁)} の 1 行の JSON。パスの区切りは /。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は決めた。1 は決定の記録か画面の見た目の現状調査結果がないか読めないか古い形である、決定の記録が決めた形と合わない、画面の見た目の現状調査結果の sha256 が今のファイルと違う、画面のファイルが追加されたか消えた、css の読み込みの先がプロジェクトの中にない。2 は呼び出しの誤り(決定の記録と画面の見た目の現状調査結果.json の形かつながりが外れたときも、読む直前の確かめで止まる)
import スキル from '../../共通/scripts/スキル.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { recordProblems } from './decision-record.mjs';
import { expandInventory, INVENTORY_NAME, inventoryLinks, oldFormStop, referenceProblems } from '../../共通/scripts/inventory-file.mjs';
import { AssetError, once, readAsset } from '../../共通/scripts/read-asset.mjs';
import { migrateRecord } from './read-decisions.mjs';
import { judgeSync, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

export class InputStop extends Error {
  constructor(reason, next) { super(reason); this.reason = reason; this.next = next; }
}
const slash = (p) => p.split(path.sep).join('/');
export const sha12 = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
const sha64 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
export const REINVENTORY = 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直し、generating-design-decision-record で決め直してから、もう一度依頼する。';
export const REMEASURE = 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直し、reporting-measured-screen-appearance で画面を測り直し、generating-design-decision-record で決め直してから、もう一度依頼する。';
export const DECIDE_FIRST = 'generating-design-decision-record を先に流して、決定の記録を作ってから、もう一度依頼する。';
export const RECORD_NAME = 'DESIGN.mdの決定の記録.json';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const form = (name) => path.join(HERE, '..', 'references', `${name}.schema.json`);

// 最も新しい画面の見た目の現状調査結果.json の場所。結果のフォルダの名前を逆順に並べた先頭とする。なければ file は null。
export function latestInventory(project) {
  const dir = path.join(project, 'design-inventory-results');
  const names = fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort().reverse() : [];
  const file = names.length ? path.join(dir, names[0], INVENTORY_NAME) : null;
  return { root: dir, dir: names.length ? path.join(dir, names[0]) : null, file: file && fs.existsSync(file) ? file : null };
}

// 決定の記録と画面の見た目の現状調査結果の外れ(問題。{場所, 理由, 直し方(次にすること)} の配列)と、止めるときの { reason, next }(止める。通るときは null)。あるか、つながり、番号の合否と、止める理由の文は、決まり/まとめ.sql/入力の確かめ.sql が決める。形は形のファイルで確かめる。phase は shape(形)、links(つながり)、all(両方)のどれか。
function judgeInputs(project, phase) {
  const latest = latestInventory(project);
  const values = { 段: phase, プロジェクト: project, 形の道: form('DESIGN.mdの決定の記録'), 区切り: path.sep, 決め直す: DECIDE_FIRST, 調べ直す: REINVENTORY, 測り直す: REMEASURE };
  const run = (made, schemas) => judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/入力の確かめ.sql'), schemas, inputs: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { 値: v }])), made });
  const tidy = (rows) => { const { そろえた: 問題, 止める } = run({ 挙がった: rows }).出す物; return { 問題, 止める }; };
  const before = run({ 調査: { フォルダ: slash(latest.root), 最新: latest.dir && slash(latest.dir), ファイル: latest.file }, 古い形: latest.file ? oldFormStop(latest.file) : null }).問題;
  if (before.length) return tidy(before);
  // 組でも配列でもない中身は null にそろえ、形の外れとして出す
  const read = (f) => { try { const x = JSON.parse(fs.readFileSync(f, 'utf8')); return typeof x === 'object' ? x : null; } catch { return null; } };
  // 形に合わない中身では、部品が途中で止まることがある。形の外れは、決まりより先に出る
  // 例外は、その文を {誤り} で渡し、外れに数えるかは 決まり/まとめ.sql/入力の確かめ.sql が決める
  const facts = (f) => { try { return f(); } catch (e) { return { 誤り: String(e?.message ?? e) }; } };
  const inv = read(latest.file);
  const made = { 決定の記録: migrateRecord(read(path.join(project, RECORD_NAME))), 画面の見た目の現状調査結果: inv, 引用の番号の外れ: facts(() => referenceProblems(inv)), 引用の外れ: phase === 'shape' ? [] : facts(() => inventoryLinks(latest.file, project).lines) };
  return tidy(run(made, { 決定の記録: form('DESIGN.mdの決定の記録'), 画面の見た目の現状調査結果: form('画面の見た目の現状調査結果') }).問題);
}
export const inputProblems = (project, phase = 'all') => judgeInputs(project, phase).問題;
// プロジェクトの入力を確かめ、止めるときは { reason, next }、通るときは null を返す。
export const inputStop = (project, phase = 'all') => judgeInputs(project, phase).止める;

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

// 画面のファイルを選ぶ決まり(拡張子、外すフォルダ、外すファイル、値を決める設定のファイル)は、設定の JSON(../共通/assets/画面のファイルの書き方.json。reporting-repository-design-inventory と 1 字も違わない写し)から読む。調べる側と同じファイルの一覧を作るため、調べる側と同じ JSON を読む。
const RULES = once(() => readAsset('画面のファイルの書き方'));
// 画面のファイルの候補。決まりが決めた「外すフォルダ」の下へは入らない(プロジェクトからの相対パス)。どれが画面のファイルかは、決まり/まとめ.sql/画面のファイルの確かめ.sql が決める。
function walk(root, skip, rel = '') {
  return fs.readdirSync(path.join(root, rel), { withFileTypes: true }).flatMap((d) => {
    const r = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) return skip.has(d.name) ? [] : walk(root, skip, r);
    return d.isFile() ? [r] : [];
  });
}
// 候補のパスを、[パス, 判定に使う拡張子] にする。順は JavaScript の字の順(重なりは除く)。
const candidates = (list) => [...new Set(list)].sort().map((rel) => [rel, path.extname(rel.split('/').pop()).toLowerCase()]);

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
  // 画面のファイルと決定の記録の食い違いの合否と止まる文は、決まり/まとめ.sql/画面のファイルの確かめ.sql が決める。
  // NUL の字と片方だけのサロゲートは SQL の字にできないので、渡す事実にない私用領域の字に 1 種ずつ替えて渡し、止まる文で戻す。
  const decide = (facts) => {
    const { 替える, 戻す: back } = 字を替える(facts);
    const sent = 替える(facts);
    const values = { 決め直す: { 値: DECIDE_FIRST }, 調べ直す: { 値: REINVENTORY } };
    const { 問題: [p], 出す物 } = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/画面のファイルの確かめ.sql'), inputs: { ...values, 事実: { 中身: sent } } });
    if (p) {
      throw new InputStop(back(p.理由), back(p.直し方));
    }
    return 出す物;
  };
  const problems = recordProblems(fs.readFileSync(recordPath, 'utf8'));
  if (problems.length > 0) decide({ 記録の道: slash(recordPath), 記録の外れ: problems.slice(0, 3) });
  const invPath = latestInventory(project).file;
  // 引用の文を元の場所に戻した形で、あとの処理に渡す。
  const inv = expandInventory(JSON.parse(fs.readFileSync(invPath, 'utf8')));
  const range = inv['調べた範囲'] ?? {};
  const raw = range['ファイル'] ?? range['ファイルごとの sha256'] ?? [];
  const entries = Array.isArray(raw) ? raw.map((e) => [e['パス'] ?? e['ファイル'] ?? e.path, e.sha256]) : Object.entries(raw);
  // 記録した sha256 と比べる、今のファイルの sha256(ないときは null)。読めないファイルは、ここで誤りになる。
  const sums = entries.map(([rel, sum]) => { const full = path.resolve(project, String(rel)); return [String(rel), fs.existsSync(full) ? sha64(fs.readFileSync(full)) : null, sum]; });
  // 調べた範囲の一覧には文書と読み込んだ css も入るので、画面のファイルだけに絞る。読めなかった画面のファイルは、一覧でなく保留にある。
  const recorded = [...entries.map(([rel]) => String(rel)), ...(inv['保留'] ?? []).filter((h) => h['種類'] === '読めないファイル').map((h) => String(h['ファイル']))];
  const rules = RULES();
  const skip = new Set(decide({ 書き方: rules }).外すフォルダ);
  // 画面のファイルの絞り込み、調べたときの一覧との差と、sha256 の違いは、決まり/まとめ.sql/画面のファイルの確かめ.sql が決める。
  decide({ 書き方: rules, 記録: sums, 調べた候補: candidates(recorded), 今の候補: candidates(walk(project, skip)) });
  // 形を通した 2 つのファイルについて、つながり(番号が指す先、引用の行)を確かめる。
  const linked = inputStop(project, 'links');
  if (linked) throw new InputStop(linked.reason, linked.next);
  const loads = (inv['外部']?.['読み込み'] ?? []).filter((r) => r['種類'] === 'stylesheet' && r['リポジトリの中'] === true)
    .map((r) => ({ ファイル: r['ファイル'], 行: r['行'], 先: r['先'], 見つけた先: findCss(project, r['ファイル'], r['先']) }));
  decide({ css: loads });
  const css = [...new Set(loads.map((r) => slash(r.見つけた先)))];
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
  const stop = (code, reason, next) => { process.stderr.write(`${止まる文(reason, next)}\n`); return code; };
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

if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
