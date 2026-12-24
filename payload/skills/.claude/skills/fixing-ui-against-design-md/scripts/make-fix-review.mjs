#!/usr/bin/env node
// 目的: 直しの案の「書く」のファイルの直しを一時フォルダの写しに当て、直す前と直したあとの中身、差分、直した指摘の問題と案の変更、DESIGN.md のパスを査読の材料に書き、査読者 2 人の指示文を書く(step 3-3)。画面のファイルは書き換えない
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/直しの案.json、選んだ指摘.json(plans、changes、looks)、選んだ指摘の中身.json、直しの案の files の path の画面のファイルと edits の直しの組の json、直しの案の folder の 指摘の一覧.json(DESIGN.md のパス)と DESIGN.md、references/直しの査読.md の「査読の指示文」と「査読の返す書式」の章。apply-fixes.js の出力(子のプロセスで実行する)
// 書くもの: 初めに、前の合格の記録 <一時フォルダのパス>/査読/合格.json を消す。<一時フォルダのパス>/査読/<回>/ に、前/<連番>-<名前>、後/<連番>-<名前>、差分/<連番>-<名前>.diff、材料.json、指示文-1.md、指示文-2.md、作業-1/、作業-2/(終了コード 2 のときは、この回のフォルダを消す。回の数を増やさないため)。1 回目だけ <一時フォルダのパス>/査読/最初の直し.json。標準出力に「指示文のファイル: <パス>」の 2 行(書くファイルが 0 件のときは、そのことの 1 行)。終了コード 1 と 2 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は材料と指示文を書いた。1 は査読の回が 5 回を超えた。2 は引数の誤り、読めないファイル(DESIGN.md を含む)、当てられない直し、形に合わない材料。3 は「書く」のファイルが 0 件
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { reviewKey, editKey, instruction } from './check-fix-review.mjs';

const require = createRequire(import.meta.url);
const V = require('./verify-data.js');
const { readSarif } = require('./sarif-findings.js');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAX_ROUNDS = 5;
// 差分に付ける、変わった行の前後の行の数
const CONTEXT = 3;

const stop = (code, reason, next, lines = []) => { for (const l of lines) console.error(l); console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const PLAN_AGAIN = 'step 3-2 から、もう一度返事をする。';

// 中身を行の並びにする。改行の種類の違いは、差分に出さない
const toLines = (s) => { const l = s.split(/\r?\n/); if (l.at(-1) === '') l.pop(); return l; };

// 直す前の行と直したあとの行を、最も少ない変更の並び(Myers の方法)で比べ、[印, 文] の並びを返す。印は「 」「-」「+」
function compare(a, b) {
  const max = a.length + b.length;
  const trace = [];
  // v の k 番目(中央からの位置)は、差が k の線の上を進んだ行の数。まだ進んでいない線は -1。各回は、使う幅だけを写しておく
  const mid = max + 1;
  const v = new Int32Array(2 * max + 3).fill(-1);
  v[mid + 1] = 0;
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice(mid - d - 1, mid + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[mid + k - 1] < v[mid + k + 1]) ? v[mid + k + 1] : v[mid + k - 1] + 1;
      while (x < a.length && x - k < b.length && a[x] === b[x - k]) x++;
      v[mid + k] = x;
      if (x >= a.length && x - k >= b.length) return walkBack(a, b, trace);
    }
  }
  return [];
}
function walkBack(a, b, trace) {
  const out = [];
  let x = a.length, y = b.length;
  for (let d = trace.length - 1; d >= 0; d--) {
    const k = x - y, at = (q) => trace[d][q + d + 1];
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const px = d === 0 ? 0 : at(down ? k + 1 : k - 1);
    const py = d === 0 ? 0 : px - (down ? k + 1 : k - 1);
    while (x > px && y > py) { out.push([' ', a[--x]]); y--; }
    if (d === 0) break;
    if (down) out.push(['+', b[--y]]); else out.push(['-', a[--x]]);
  }
  return out.reverse();
}

// 変わった行の前後 3 行を付けた差分の文を作る。ひと続きの塊の頭に、行の番号の行「@@ -<始め>,<行の数> +<始め>,<行の数> @@」を置く
export function makeDiff(before, after) {
  const rows = compare(toLines(before), toLines(after));
  const keep = new Set();
  rows.forEach(([mark], i) => { if (mark !== ' ') for (let j = Math.max(0, i - CONTEXT); j <= Math.min(rows.length - 1, i + CONTEXT); j++) keep.add(j); });
  const out = [];
  let oldLine = 1, newLine = 1, head = null;
  rows.forEach(([mark, text], i) => {
    if (keep.has(i)) {
      if (!keep.has(i - 1)) { head = { at: out.length, oldLine, newLine, olds: 0, news: 0 }; out.push(''); }
      out.push(`${mark}${text}`);
      if (mark !== '+') head.olds++;
      if (mark !== '-') head.news++;
      out[head.at] = `@@ -${head.oldLine},${head.olds} +${head.newLine},${head.news} @@`;
    }
    if (mark !== '+') oldLine++;
    if (mark !== '-') newLine++;
  });
  return out.length ? `${out.join('\n')}\n` : '';
}

function main(argv) {
  if (argv.length !== 1 || !argv[0]) stop(2, 'make-fix-review.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/make-fix-review.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  // 査読者に渡すパスを絶対パスにする
  const tmp = path.resolve(argv[0]);
  const reviews = path.join(tmp, '査読');
  // 前の合格の記録で、今回の直しを書かないように、初めに消す
  try { fs.rmSync(path.join(reviews, '合格.json'), { force: true }); } catch { stop(2, `${path.join(reviews, '合格.json')} を消せない。`, '一時フォルダに書けるかを確かめてから、もう一度返事をする。'); }

  const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return stop(2, `${file} を読めない。`, PLAN_AGAIN); } };
  const readJson = (file) => { const t = readText(file); try { return JSON.parse(t); } catch { return stop(2, `${file} を JSON として読めない。`, PLAN_AGAIN); } };
  const planPath = path.join(tmp, '直しの案.json');
  const plan = readJson(planPath);
  const text = (v) => typeof v === 'string' && v !== '';
  if (!plan || !text(plan.folder) || !text(plan.project) || !Array.isArray(plan.files) || plan.files.some((f) => !f || !text(f.path) || !text(f.edits) || !['書く', '変更なし'].includes(f.status))) {
    stop(2, `${planPath} が、folder と project と、path と edits と status(「書く」か「変更なし」)の files を持つ形でない。`, PLAN_AGAIN);
  }
  const targets = plan.files.filter((f) => f.status === '書く');
  // 回のフォルダを作る前に返す(書くファイルがないときに、回の数を増やさないため)
  if (!targets.length) { console.log('書くファイルが 0 件なので、査読の材料を作らない'); process.exit(3); }

  let count = 0;
  try { count = fs.readdirSync(reviews, { withFileTypes: true }).filter((e) => e.isDirectory() && /^\d+$/.test(e.name)).length; } catch { count = 0; }
  const round = count + 1;
  if (round > MAX_ROUNDS) {
    // 中止すると一時フォルダを消すので、最後の回に挙がった問題の番号を、理由の行に書く
    let numbers = [];
    try { numbers = [...new Set(JSON.parse(fs.readFileSync(path.join(reviews, String(MAX_ROUNDS), '問題.json'), 'utf8')).problems.flatMap((p) => p.numbers))].sort((x, y) => x - y); } catch { numbers = []; }
    stop(1, `直しの査読を ${MAX_ROUNDS} 回行っても、査読に合格する直しにならない(画面のファイルは書き換えていない。最後の回に問題が挙がった指摘の番号: ${numbers.join('、') || 'なし'})。`, '理由の行の番号の指摘を直さない番号にして、もう一度返事をする。番号が「なし」のときは、そのままもう一度返事をする。');
  }

  // 材料を作れずに止まった回のフォルダを、終わるときに消す(process.exit では finally が動かないため)
  const dir = path.join(reviews, String(round));
  const firstPath = path.join(reviews, '最初の直し.json');
  let done = false, made = false;
  process.on('exit', () => {
    if (done || !made) return;
    fs.rmSync(dir, { recursive: true, force: true });
    if (round === 1) fs.rmSync(firstPath, { force: true });
  });
  const cannotWrite = (file) => stop(2, `${file} を書けない。`, '一時フォルダに書けるかを確かめてから、もう一度返事をする。');
  try { fs.mkdirSync(reviews, { recursive: true }); fs.mkdirSync(dir); made = true; } catch { cannotWrite(dir); }
  const at = (...names) => path.join(dir, ...names);
  const write = (file, body) => { try { fs.writeFileSync(file, body); } catch { cannotWrite(file); } };
  // 書いた直後に、形のファイルで確かめる
  const writeChecked = (file, v, schema) => {
    write(file, `${JSON.stringify(v, null, 2)}\n`);
    const r = V.shape(schema, file);
    if (r.code === 2) stop(2, `${file} の形の確かめを実行できない。`, 'スキルの前提ツールのインストールを確かめてから、もう一度返事をする。', r.lines);
    if (r.code !== 0) stop(2, `${file} の中身が、形に合わない。`, PLAN_AGAIN, r.lines);
  };
  const folders = [at('前'), at('後'), at('差分'), at('作業-1'), at('作業-2')];
  try { for (const d of folders) fs.mkdirSync(d); } catch { cannotWrite(dir); }

  const editsOf = (f) => {
    const list = readJson(f.edits);
    if (!Array.isArray(list) || !list.every((e) => e && Array.isArray(e.numbers))) stop(2, `${f.edits} が、直しの組の配列でない。`, PLAN_AGAIN);
    return list;
  };
  const edits = new Map(plan.files.map((f) => [f, editsOf(f)]));
  const keyNow = () => { try { return reviewKey(plan); } catch { return stop(2, '直しの組か画面のファイルを読めない。', PLAN_AGAIN); } };
  const key = keyNow();
  const numbersOf = (list) => [...new Set(list.flatMap((f) => edits.get(f).flatMap((e) => e.numbers)))].sort((x, y) => x - y);

  const files = targets.map((f, i) => {
    // 名前の同じファイルが重ならないように連番を付け、apply-fixes.js が見る拡張子を残す
    const name = `${i + 1}-${path.basename(f.path)}`;
    const before = at('前', name), after = at('後', name), diff = at('差分', `${name}.diff`);
    try { fs.copyFileSync(f.path, before); fs.copyFileSync(f.path, after); } catch { stop(2, `${f.path} を読めないか、一時フォルダに写せない。`, 'ファイルの権限と、一時フォルダに書けるかを確かめてから、もう一度返事をする。'); }
    const r = spawnSync(process.execPath, [path.join(HERE, 'apply-fixes.js'), after, f.edits, '--write'], { encoding: 'utf8' });
    let out = null;
    try { out = JSON.parse((r.stdout || '').trim().split('\n').at(-1)); } catch { out = null; }
    if (r.status !== 0 || !out || out.written !== true) stop(2, `${f.path} に ${f.edits} の直しを当てられない(apply-fixes.js の終了コード ${r.status})。`, PLAN_AGAIN);
    write(diff, makeDiff(readText(before), readText(after)));
    return { file: f.file || f.path, before, after, diff, numbers: numbersOf([f]) };
  });

  const sel = readJson(path.join(tmp, '選んだ指摘.json'));
  const contents = readJson(path.join(tmp, '選んだ指摘の中身.json'));
  // 空の値の欄を除く
  const filled = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  const findings = numbersOf(targets).map((n) => {
    const x = Array.isArray(contents) ? contents.find((c) => c?.number === n) : null;
    if (!x) return stop(2, `選んだ指摘の中身.json に、直しの組の番号 ${n} の指摘がない。`, PLAN_AGAIN);
    const chosen = sel?.plans?.[n] ?? 1;
    const fixAfter = Array.isArray(x.fix_after) ? x.fix_after[chosen - 1] : x.fix_after;
    // 案の文がないまま材料にすると、削除の変更に読めるので、止める
    if (typeof fixAfter !== 'string') return stop(2, `指摘 ${n} の案 ${chosen} の文が、選んだ指摘の中身.json にない。`, PLAN_AGAIN);
    const first = { file: x.file, before: x.kind === 'insert' ? '' : x.fix_before, after: fixAfter };
    const others = Array.isArray(sel?.changes?.[n]) ? sel.changes[n] : [];
    return filled({
      number: n,
      rule: x.rule_id,
      problem: x.problem,
      changes: [first, ...others].map((c) => filled({ file: c.file, before: c.before, after: c.after })),
      look: plan.looks?.[n] || sel?.looks?.[n],
    });
  });

  const listPath = path.join(plan.folder, '指摘の一覧.json');
  const design = V.designPath(readSarif(listPath), plan.project);
  if (design === null) stop(2, `${listPath} を読めないか、DESIGN.md のパスがない。`, 'checking-ui-against-design-md で突き合わせ、指摘の一覧のフォルダを確かめてから、もう一度依頼する。');
  try { fs.readFileSync(design); } catch { stop(2, `DESIGN.md(${design})を読めない。`, 'DESIGN.md の場所と権限を確かめてから、もう一度返事をする。'); }

  // 写しを作る間に画面のファイルか直しの組が変わると、写しと違う中身の値を材料に書くので、止める
  if (keyNow() !== key) stop(2, '査読の材料を作る間に、直しの組か画面のファイルが変わった。', PLAN_AGAIN);
  writeChecked(at('材料.json'), { project: path.resolve(plan.project), design, 直し: key, files, findings }, '直しの材料.schema.json');

  for (const k of [1, 2]) {
    let body;
    // 2 人が同じ場所に書くと片方が上書きされるので、作業用のフォルダと返り値のファイルを分ける
    try { body = instruction('査読の指示文', '査読の返す書式', { 作業用のフォルダのパス: at(`作業-${k}`), 材料のパス: at('材料.json'), プロジェクトのフォルダ: path.resolve(plan.project), 'DESIGN.md のパス': design, 返り値のパス: at(`査読-${k}.json`) }); } catch (e) { stop(2, `査読の指示文を作れない(${String(e.message).split('\n')[0]})。`, 'スキルのフォルダの references/直しの査読.md を確かめてから、もう一度返事をする。'); }
    write(at(`指示文-${k}.md`), body);
  }
  // 査読のあとに中身を変えた番号を決める元なので、1 回目だけ書き、2 回目からは書き換えない
  if (round === 1) writeChecked(firstPath, { files: plan.files.map((f) => ({ path: f.path, edits: edits.get(f).map((e) => ({ numbers: e.numbers, 中身: editKey(e) })) })) }, '最初の直し.schema.json');
  done = true;
  for (const k of [1, 2]) console.log(`指示文のファイル: ${at(`指示文-${k}.md`)}`);
}

// スキルのフォルダが symlink 経由で呼ばれても本体が動くように、実体のパスで比べる
const isMain = () => { try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (isMain()) main(process.argv.slice(2));
