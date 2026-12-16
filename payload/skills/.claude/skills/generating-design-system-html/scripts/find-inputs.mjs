#!/usr/bin/env node
// 目的: step 2-2 で、プロジェクトのフォルダの DESIGN.md、DESIGN.mdの決定の記録.md、名前が最も新しい画面の見た目の現状調査結果のフォルダの 画面の見た目の現状調査結果.json を決め、DESIGN.md が読めるか、画面の見た目の現状調査結果.json のファイルごとの sha256 が今のファイルと合うかを確かめ、画面の見た目の現状調査結果.json の外部の読み込みのうち、種類が stylesheet でリポジトリの中が true の css のパスを決める。step 3-1 も、同じ関数 findInputs を使う
// 引数: "<プロジェクトのフォルダ>"
// 読むもの: <プロジェクトのフォルダ>/DESIGN.md、<プロジェクトのフォルダ>/DESIGN.mdの決定の記録.md、<プロジェクトのフォルダ>/design-inventory-results/ の下の最も新しいフォルダの 画面の見た目の現状調査結果.json、画面の見た目の現状調査結果.json が挙げるファイルと css
// 書くもの: なし(標準出力に {"DESIGN.md", "決定の記録"(ないときは null), "画面の見た目の現状調査結果.json", "css"(パスの配列), "版"(3 つのファイルの sha256 の先頭 12 桁)} の 1 行の JSON。パスの区切りは /。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は決めた。1 は DESIGN.md か画面の見た目の現状調査結果がないか読めない、画面の見た目の現状調査結果の sha256 が今のファイルと違う、css の読み込みの先がプロジェクトの中にない。2 は呼び出しの誤り
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDesign } from './read-design-md.mjs';

export class InputStop extends Error {
  constructor(reason, next) { super(reason); this.reason = reason; this.next = next; }
}
const slash = (p) => p.split(path.sep).join('/');
export const sha12 = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
const sha64 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const REINVENTORY = 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直してから、もう一度依頼する。';

// プロジェクトの中の、node_modules と .git と結果のフォルダを除くすべてのファイル(プロジェクトからの相対パス、名前の順)。
const SKIP = new Set(['node_modules', '.git', 'design-inventory-results', 'design-system-results']);
function listFiles(root, rel = '') {
  return fs.readdirSync(path.join(root, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((d) => {
    const r = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) return SKIP.has(d.name) ? [] : listFiles(root, r);
    return d.isFile() ? [r] : [];
  });
}

// 読み込みの先(? と # の後ろを除く)のファイルを、読み込んだファイルのフォルダから、プロジェクトのフォルダから、パスの末尾の一致の順に探す。
function findCss(project, from, to) {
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
  const designPath = path.join(project, 'DESIGN.md');
  if (!fs.existsSync(designPath)) throw new InputStop(`DESIGN.md ${slash(designPath)} がない。`, 'generating-design-md-from-inventory で DESIGN.md を作ってから、もう一度依頼する。');
  let design;
  try {
    design = readDesign(fs.readFileSync(designPath, 'utf8'));
  } catch (e) {
    throw new InputStop(e.reason ? e.reason.replace(/。$/, '') + '。' : `DESIGN.md を読めない(${e.message})。`, e.next ?? 'generating-design-md-from-inventory で DESIGN.md を作り直してから、もう一度依頼する。');
  }
  const decisionPath = path.join(project, 'DESIGN.mdの決定の記録.md');
  const decision = fs.existsSync(decisionPath) ? decisionPath : null;
  const resultsDir = path.join(project, 'design-inventory-results');
  const folders = fs.existsSync(resultsDir) ? fs.readdirSync(resultsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort().reverse() : [];
  if (folders.length === 0) throw new InputStop(`画面の見た目の現状調査結果のフォルダ ${slash(resultsDir)} の下にフォルダがない。`, 'reporting-repository-design-inventory で画面の見た目の現状調査をしてから、もう一度依頼する。');
  const invPath = path.join(resultsDir, folders[0], '画面の見た目の現状調査結果.json');
  if (!fs.existsSync(invPath)) throw new InputStop(`最も新しい画面の見た目の現状調査結果のフォルダ ${slash(path.join(resultsDir, folders[0]))} に 画面の見た目の現状調査結果.json がない。`, 'reporting-repository-design-inventory で画面の見た目の現状調査をしてから、もう一度依頼する。');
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
  if (changed.length > 0) throw new InputStop(`画面の見た目の現状調査結果.json の sha256 が今のファイルと違う(${changed.slice(0, 5).join('、')}${changed.length > 5 ? `ほか ${changed.length - 5} 件` : ''})。`, REINVENTORY);
  const css = [];
  for (const r of inv['外部']?.['読み込み'] ?? []) {
    if (r['種類'] !== 'stylesheet' || r['リポジトリの中'] !== true) continue;
    const hit = findCss(project, r['ファイル'], r['先']);
    if (!hit) throw new InputStop(`css ${r['先']}(${r['ファイル']}:${r['行']})がプロジェクトの中に見つからない。`, `画面の見た目の現状調査結果.json の外部の読み込みの ${r['先']} と、そのファイルがプロジェクトの中にあるかを確かめる。`);
    if (!css.includes(slash(hit))) css.push(slash(hit));
  }
  return {
    design,
    inventory: inv,
    paths: {
      'DESIGN.md': slash(designPath),
      決定の記録: decision ? slash(decision) : null,
      '画面の見た目の現状調査結果.json': slash(invPath),
      css,
      版: { 'DESIGN.md': sha12(fs.readFileSync(designPath)), 決定の記録: decision ? sha12(fs.readFileSync(decision)) : 'なし', '画面の見た目の現状調査結果.json': sha12(fs.readFileSync(invPath)) },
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
