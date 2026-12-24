#!/usr/bin/env node
// 目的: 直しの案の JSON の files のうち status が「書く」の画面のファイルごとに、書く前に直しの査読の合格の記録と今の中身が同じかを確かめ、apply-fixes.js を --write で実行して直しの組を書き、書けたかを確かめ、1 件以上書いたときは、直した番号と直した行を 直した行.json に記録する(書く前に、共通の確かめ(形)を行う)
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/直しの案.json と、その files の edits が指す直しの組の json、files の path の画面のファイル。「書く」のファイルがあるときの <一時フォルダのパス>/査読/合格.json(check-fix-review.mjs が書く)。apply-fixes.js の出力(子のプロセスで実行する)。直しの案の folder の直下の 調べ直し-<回>/調べ直しの結果.json の名前(直す対象の一覧を決めるため)
// 書くもの: files の status が「書く」の画面のファイル(apply-fixes.js が書く)と、書く前の画面のファイルの写し(<一時フォルダのパス>/元のファイル/<連番> と 元のファイルの一覧.json)と、1 件以上書いたときの <直しの案の folder>/直した行.json({"target", "fixed_numbers", "files": [{"path", "file", "lines": [[始め, 終わり], ...]}]}。lines は、直した後の中身での、前の文から実際に変わった行。同じ target の記録が既にあるときは、前の fixed_numbers と、今回書いていない画面のファイルの組を残す)。標準出力に、書いたファイルごとの「書いた: <パス>」の行と、直した行.json を書いたときの「直した行の記録: <パス>」の行。止まるときは、標準エラーに「理由: 」(書けないファイルで止まったときは、それまでに書いたファイルのパスを持つ)と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は「書く」のファイルをすべて書いた(0 件を含む)。1 は書けないファイルがあったか、直しの査読に合格していないか、査読のあとに直しの組か画面のファイルが変わった(このときは 1 つも書かない)。2 は呼び出しの誤りか、直しの案の JSON を読めない
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { reviewKey } from './check-fix-review.mjs';

const require = createRequire(import.meta.url);
const { findTarget } = require('./sarif-findings.js');
const V = require('./verify-data.js');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const [tmp, ...rest] = process.argv.slice(2);
if (!tmp || rest.length) stop(2, 'write-fixes.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/write-fixes.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
const planPath = path.join(tmp, '直しの案.json');
let plan;
try { plan = JSON.parse(fs.readFileSync(planPath, 'utf8')); } catch { stop(2, `${planPath} を読めないか、JSON として読めない。`, 'step 3-2 から、もう一度返事をする。'); }
if (!plan || !Array.isArray(plan.files) || plan.files.some((f) => !f || typeof f.path !== 'string' || !['書く', '変更なし'].includes(f.status) || (f.status === '書く' && typeof f.edits !== 'string'))) {
  stop(2, `${planPath} の files が、path と status(「書く」か「変更なし」)と、「書く」のときの edits を持つ配列でない。`, 'step 3-2 から、もう一度返事をする。');
}
// 査読に合格した直しだけを書くために、書く前に 1 回だけ、合格の記録の「直し」と今の中身の値を比べる(1 つ書くと、値が変わるため)
if (plan.files.some((f) => f.status === '書く')) {
  const passPath = path.join(tmp, '査読', '合格.json');
  let ok = false;
  if (fs.existsSync(passPath)) {
    const checked = V.shape('査読の合格.schema.json', passPath);
    for (const l of checked.lines) console.error(l);
    // 読めないファイルがあるときも、合格した中身と同じと言えないので、書かない
    try { ok = checked.code === 0 && JSON.parse(fs.readFileSync(passPath, 'utf8')).直し === reviewKey(plan); } catch { ok = false; }
  }
  if (!ok) stop(1, '直しの査読に合格していないか、査読のあとに直しの組か画面のファイルが変わった(それまでに書いたファイル: なし)。', 'step 3-3 の査読から、もう一度実行する。');
}
// 行を、字下げと行末の空白を除いて比べる
const key = (l) => l.trim();
// 前の文の行と後の文の行を、最長の共通の部分の並びで比べ、後の文の行のうち、共通の並びに入らず、空でなく、前の文の行を中身を変えずに別の位置へ移しただけでもない行の番号(0 から)を返す
const changedIndexes = (beforeLines, afterLines) => {
  const b = beforeLines.map(key), a = afterLines.map(key);
  const dp = Array.from({ length: b.length + 1 }, () => new Array(a.length + 1).fill(0));
  for (let i = b.length - 1; i >= 0; i--) for (let j = a.length - 1; j >= 0; j--) dp[i][j] = b[i] === a[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const common = new Set();
  const left = new Map();
  b.forEach((l) => left.set(l, (left.get(l) || 0) + 1));
  for (let i = 0, j = 0; i < b.length && j < a.length;) {
    if (b[i] === a[j]) { common.add(j); left.set(b[i], left.get(b[i]) - 1); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
  }
  const out = [];
  a.forEach((l, j) => {
    if (common.has(j) || l === '') return;
    // 前の文にあった行が、共通の並びに入らずに残っているときは、別の位置へ移しただけの行とする
    if ((left.get(l) || 0) > 0) { left.set(l, left.get(l) - 1); return; }
    out.push(j);
  });
  return out;
};
// 直した番号と直した行を集める
const fixedNumbers = new Set();
const recordFiles = [];
// 途中のファイルで止まったときに、中止の表示の「中止までの成果物」に書けるように、それまでに書いたファイルを覚える
const written = [];
// 写真の確かめで「崩れている」となった直しを元に戻せるように、書く前の画面のファイルを一時フォルダに取っておく
const backups = [];
for (const f of plan.files.filter((x) => x.status === '書く')) {
  try {
    const backup = path.join(tmp, '元のファイル', String(backups.length + 1));
    fs.mkdirSync(path.dirname(backup), { recursive: true });
    fs.copyFileSync(f.path, backup);
    backups.push({ path: f.path, backup });
    fs.writeFileSync(path.join(tmp, '元のファイルの一覧.json'), `${JSON.stringify(backups, null, 2)}\n`);
  } catch { stop(1, `${f.path} の元のファイルを一時フォルダに取っておけない(それまでに書いたファイル: ${written.length ? written.join('、') : 'なし'})。`, '一時フォルダに書けるかと、ファイルの権限を確かめてから、もう一度返事をする。'); }
  const r = spawnSync(process.execPath, [path.join(HERE, 'apply-fixes.js'), f.path, f.edits, '--write'], { encoding: 'utf8' });
  let out = null;
  // apply-fixes.js は、標準出力の 1 行に結果の JSON を出す
  try { out = JSON.parse((r.stdout || '').trim().split('\n').at(-1)); } catch { out = null; }
  if (r.status !== 0 || !out || out.written !== true) {
    stop(1, `${f.path} を書けないか、step 3-2 のあとにファイルの中身が変わった(apply-fixes.js の終了コード ${r.status}。それまでに書いたファイル: ${written.length ? written.join('、') : 'なし'})。`, 'ファイルの権限と中身を確かめてから、もう一度返事をする。');
  }
  written.push(f.path);
  console.log(`書いた: ${f.path}`);
  // 書いた組の番号と、直した後の中身での、変わった行を、組ごとに集める
  let edits = [];
  try { edits = JSON.parse(fs.readFileSync(f.edits, 'utf8')); } catch { edits = []; }
  const lines = new Set();
  out.edits.forEach((a, i) => {
    const e = edits[i];
    if (!e || a.status !== '書く') return;
    (e.numbers || []).forEach((n) => fixedNumbers.add(n));
    const after = String(e.after ?? '').replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
    const idx = e.kind === 'insert' ? after.map((_, j) => j) : changedIndexes(String(e.before ?? '').replace(/\r\n/g, '\n').split('\n'), after);
    idx.forEach((j) => lines.add(a.line_after + j));
  });
  // 続く行を 1 つの範囲にして、小さい順に並べる
  const ranges = [];
  for (const n of [...lines].sort((x, y) => x - y)) { const last = ranges.at(-1); if (last && n === last[1] + 1) last[1] = n; else ranges.push([n, n]); }
  // 形が、行の範囲を 1 件以上持つ画面のファイルだけを求めるので、変わった行が 0 件のファイルは記録に入れない
  if (ranges.length) recordFiles.push({ path: f.path, file: f.file || f.path, lines: ranges });
}
// 1 件以上書いたときだけ、直した行.json を直しの案の folder に書く。target は、直す対象の一覧の JSON(回の数が最も大きい調べ直しの結果.json、なければ 指摘の一覧.json)の絶対パスとする
if (written.length && typeof plan.folder === 'string' && plan.folder !== '') {
  const folder = path.resolve(plan.folder);
  const target = findTarget(folder);
  const record = path.join(folder, '直した行.json');
  // 同じ直す対象の一覧を直した記録が既にあるときは、前に直した番号と、今回書いていない画面のファイルの行を残す(直した番号を失うと、調べ直しが直した指摘を「残っている」にするため)。ほかの一覧の記録は引き継がない
  let prev = null;
  try { prev = JSON.parse(fs.readFileSync(record, 'utf8')); } catch { prev = null; }
  if (prev && prev.target === target) {
    (Array.isArray(prev.fixed_numbers) ? prev.fixed_numbers : []).forEach((n) => fixedNumbers.add(n));
    for (const pf of Array.isArray(prev.files) ? prev.files : []) if (!recordFiles.some((x) => x.path === pf.path)) recordFiles.push(pf);
  }
  const body = JSON.stringify({ target, fixed_numbers: [...fixedNumbers].sort((x, y) => x - y), files: recordFiles }, null, 2) + '\n';
  // 書いた直後に、共通の確かめ(形)で確かめる。形に外れた記録で、前の記録を置き換えないために、一時フォルダの候補を確かめてから書く
  const candidate = path.join(tmp, '直した行の候補.json');
  try { fs.writeFileSync(candidate, body); } catch { stop(1, `${candidate} を書けない(それまでに書いたファイル: ${written.join('、')})。`, '一時フォルダに書けるかを確かめてから、もう一度返事をする。'); }
  const checked = V.shape('直した行.schema.json', candidate);
  if (checked.code !== 0) { for (const l of checked.lines) console.error(l); stop(1, `直した行.json の中身が、形に合わない(それまでに書いたファイル: ${written.join('、')})。`, '標準エラーの外れの行を確かめ、step 3-2 から、もう一度返事をする。'); }
  try { fs.writeFileSync(record, body); } catch { stop(1, `${record} を書けない(それまでに書いたファイル: ${written.join('、')})。`, 'フォルダの権限を確かめてから、もう一度返事をする。'); }
  console.log(`直した行の記録: ${record}`);
}
process.exit(0);
