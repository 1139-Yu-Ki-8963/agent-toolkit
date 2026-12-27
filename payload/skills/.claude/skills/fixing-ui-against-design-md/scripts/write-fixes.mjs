#!/usr/bin/env node
// 目的: 直しの案の JSON の files のうち status が「書く」の画面のファイルごとに、書く前に直しの査読の合格の記録と今の中身が同じかを確かめ、apply-fixes.js を --write で実行して直しの組を書き、書けたかを確かめ、1 件以上書いたときは、直した指摘(番号と、一覧の指紋と規則)と直した行を 直した行.json に記録する。書く前に、直しの案、直しの組、既にある 直した行.json を形のファイルで確かめ、直した行.json に書く番号が直しの案の fixes と直す対象の一覧にあることを確かめ、書いた直後に、画面のファイルと 直した行.json を読み直して、書くはずだった中身とバイト単位で同じかを確かめる
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/直しの案.json と、その files の edits が指す直しの組の json、files の path の画面のファイル。「書く」のファイルがあるときの <一時フォルダのパス>/査読/合格.json(check-fix-review.mjs が書く)。apply-fixes.js の出力(子のプロセスで実行する)。直しの案の folder の直下の 調べ直し-<回>/調べ直しの結果.json の名前(直す対象の一覧を決めるため)と、「書く」のファイルがあるときの直す対象の一覧(番号の指紋と規則を引くため)。直しの案の folder に既にある 直した行.json。形の確かめのための references/ の 直しの案.schema.json、直しの組.schema.json、査読の合格.schema.json、元のファイルの一覧.schema.json、直した行.schema.json、指摘の一覧.schema.json(check-shape.mjs が、.tools/node_modules の Ajv 一式と一緒に読む)と、つながりの一覧 直した行.つながり.json(check-links.mjs が読む)。部品の check-fix-review.mjs(reviewKey)、sarif-findings.js、verify-data.js、checked-json.js
// 書くもの: files の status が「書く」の画面のファイル(apply-fixes.js が書く)と、書く前の画面のファイルの写し(<一時フォルダのパス>/元のファイル/<連番> と 元のファイルの一覧.json)と、直した行.json の形を確かめるための <一時フォルダのパス>/直した行の候補.json と、1 件以上書いたときの <直しの案の folder>/直した行.json({"target", "fixed_numbers", "files": [{"path", "file", "lines": [[始め, 終わり], ...]}]}。lines は、直した後の中身での、前の文から実際に変わった行。fixed_numbers は {"number", "fingerprint", "ruleId"} の件の、番号の小さい順の配列。同じ target の記録が既にあるときは、前の fixed_numbers と、今回書いていない画面のファイルの組を残す。前の形の、番号だけの件は、番号が一覧にあれば指紋と規則を足し、なければ番号だけのまま残す)。標準出力に、書いたファイルごとの「書いた: <パス>」の行と、直した行.json を書いたときの「直した行の記録: <パス>」の行。中身が今と同じファイルは書かず、画面のファイルは「変更がない: <パス>」で始まる行を出し、直した行.json は「直した行の記録: 」の行の終わりに、変更がないことを書く。止まるときは、標準エラーに「理由: 」(書けないファイルで止まったときは、それまでに書いたファイルのパスを持つ)と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は「書く」のファイルをすべて書いたか、中身が今と同じなので書かなかった(0 件を含む)。1 は書けないファイルがあったか、直しの査読に合格していないか、査読のあとに直しの組か画面のファイルが変わったか、既にある 直した行.json が形に合わないか、同じ一覧の指摘とつながらない(後ろの 4 つのときは 1 つも書かない)。2 は呼び出しの誤りか、直しの案の JSON か直しの組の json を読めないか形に合わないか、直しの組の番号が直しの案の fixes にないか、直す対象の一覧を読めないか形に合わないか、直しの組の番号が一覧にないか、想定していない誤り
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { reviewKey } from './check-fix-review.mjs';
import { Trouble, failure, misfits, mustFit, onUnexpected, readChecked, stop, writeBytes, writeChecked } from './checked-json.js';

const require = createRequire(import.meta.url);
const { findTarget, identitiesOf } = require('./sarif-findings.js');
const V = require('./verify-data.js');
const HERE = path.dirname(fileURLToPath(import.meta.url));
onUnexpected('write-fixes.mjs');
const AGAIN = { next: 'step 3-2 から、もう一度返事をする。' };
const [tmp, ...rest] = process.argv.slice(2);
if (!tmp || rest.length) stop(2, 'write-fixes.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/write-fixes.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
const planPath = path.join(tmp, '直しの案.json');
const plan = readChecked(planPath, '直しの案', AGAIN);
// 査読に合格した直しだけを書くために、書く前に 1 回だけ、合格の記録の「直し」と今の中身の値を比べる(1 つ書くと、値が変わるため)
if (plan.files.some((f) => f.status === '書く')) {
  const passPath = path.join(tmp, '査読', '合格.json');
  let ok = false;
  if (fs.existsSync(passPath)) {
    // 読めないファイルがあるときも、合格した中身と同じと言えないので、書かない
    let lines = [];
    try { lines = misfits(passPath, '査読の合格'); } catch (e) { lines = e.lines ?? [String(e.message)]; }
    for (const l of lines) console.error(l);
    try { ok = !lines.length && JSON.parse(fs.readFileSync(passPath, 'utf8')).直し === reviewKey(plan); } catch { ok = false; }
  }
  if (!ok) stop(1, '直しの査読に合格していないか、査読のあとに直しの組か画面のファイルが変わった(それまでに書いたファイル: なし)。', 'step 3-3 の査読から、もう一度実行する。');
}
// target は、直す対象の一覧の JSON(回の数が最も大きい調べ直しの結果.json、なければ 指摘の一覧.json)の絶対パスとする
const folder = path.resolve(plan.folder);
const target = findTarget(folder);
const record = path.join(folder, '直した行.json');
// 形に外れた直しの組か前の記録で、画面のファイルを書いたあとに止まらないように、書く前にすべて確かめる
const targets = plan.files.filter((f) => f.status === '書く');
const editsOf = new Map(targets.map((f) => [f, readChecked(f.edits, '直しの組', AGAIN)]));
// 直した行.json の番号のつながり。記録に書く番号(直しの組の numbers)が、直しの案のそのファイルの fixes にあることを、書く前に確かめる
const loose = targets.flatMap((f) => [...new Set(editsOf.get(f).flatMap((e) => e.numbers))].filter((n) => !f.fixes.some((x) => x.number === n)).map((n) => `${f.edits} の番号 ${n} が、直しの案の ${f.path} の fixes にない。直し方: 直しの組の numbers と fixes の番号をそろえる`));
if (loose.length) stop(2, '直しの組の番号が、直しの案の fixes とつながらない(それまでに書いたファイル: なし)。', AGAIN.next, loose);
const prev = targets.length && fs.existsSync(record) ? readChecked(record, '直した行', { code: 1, next: `${record} の外れの行の欄を直すか、別の名前に退避してから、もう一度返事をする。` }) : null;
// 直した行の件が、target の一覧の同じ 1 件の指摘を指すかの、外れの行を返す。確かめを実行できないときは、誤りを投げる
const mustLink = (rec, file, next) => {
  const r = V.fixedLinks(rec);
  if (r.code !== 0) throw new Trouble(r.code === 2 ? 2 : 1, `${file} の直した指摘が、一覧 ${rec.target} の指摘とつながらない`, next, r.lines);
};
// 直した行.json は、番号だけでなく指紋と規則でも指摘を指すので、画面のファイルを書く前に、直す対象の一覧から 2 つを引けることを確かめる
const identityOf = new Map(targets.length ? identitiesOf(readChecked(target, '指摘の一覧', { next: 'checking-ui-against-design-md で突き合わせ、指摘の一覧のフォルダを確かめてから、もう一度依頼する。' })).map((x) => [x.number, x]) : []);
const unlisted = targets.flatMap((f) => [...new Set(editsOf.get(f).flatMap((e) => e.numbers))].filter((n) => !identityOf.has(n)).map((n) => `${f.edits} の番号 ${n} が、直す対象の一覧 ${target} にない。直し方: 直しの組の numbers を、一覧の番号にそろえる`));
if (unlisted.length) stop(2, '直しの組の番号が、直す対象の一覧にない(それまでに書いたファイル: なし)。', AGAIN.next, unlisted);
if (prev && prev.target === target) mustLink(prev, record, `${record} の外れの行の欄を直すか、別の名前に退避してから、もう一度返事をする。`);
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
const sofar = () => `それまでに書いたファイル: ${written.join('、') || 'なし'}`;
// 写真の確かめで「崩れている」となった直しを元に戻せるように、書く前の画面のファイルを一時フォルダに取っておく
const backups = [];
for (const f of targets) {
  try {
    const backup = path.join(tmp, '元のファイル', String(backups.length + 1));
    fs.mkdirSync(path.dirname(backup), { recursive: true });
    writeBytes(backup, fs.readFileSync(f.path));
    backups.push({ path: f.path, backup });
    writeChecked(path.join(tmp, '元のファイルの一覧.json'), backups, '元のファイルの一覧');
  } catch (e) { const t = failure(e, 'write-fixes.mjs'); stop(1, `${f.path} の元のファイルを一時フォルダに取っておけない(${t.reason}${sofar()})。`, '一時フォルダに書けるかと、ファイルの権限を確かめてから、もう一度返事をする。', t.lines); }
  const r = spawnSync(process.execPath, [path.join(HERE, 'apply-fixes.js'), f.path, f.edits, '--write'], { encoding: 'utf8' });
  let out = null;
  // apply-fixes.js は、標準出力の 1 行に結果の JSON を出す
  try { out = JSON.parse((r.stdout || '').trim().split('\n').at(-1)); } catch { out = null; }
  if (r.status === 1) stop(1, `${f.path} を書けない。step 3-2 のあとにファイルの中身が変わり、直しの組の位置が決まらない(${sofar()})。`, 'step 3-2 から、もう一度返事をする。');
  if (r.status !== 0 || !out) {
    // 終了コード 2 の原因と直し方は、apply-fixes.js の 2 行が持つ
    const line = (head) => (r.stderr || '').split('\n').find((l) => l.startsWith(head))?.slice(head.length);
    stop(1, `${f.path} を書けない(apply-fixes.js の終了コード ${r.status}: ${line('理由: ') ?? '理由の行がない'}${sofar()})。`, line('ユーザーが次にすること: ') ?? 'ファイルの権限と中身を確かめてから、もう一度返事をする。');
  }
  backups[backups.length - 1].written = crypto.createHash('sha256').update(fs.readFileSync(f.path)).digest('hex');
  writeChecked(path.join(tmp, '元のファイルの一覧.json'), backups, '元のファイルの一覧');
  // 「書く」の組を当てた中身が今と同じファイルは、apply-fixes.js が書かない
  if (!out.written) { console.log(`変更がない: ${f.path}(直した中身が今と同じなので、書かなかった)`); continue; }
  written.push(f.path);
  console.log(`書いた: ${f.path}`);
  // 書いた組の番号と、直した後の中身での、変わった行を、組ごとに集める
  const edits = editsOf.get(f);
  const lines = new Set();
  out.edits.forEach((a, i) => {
    const e = edits[i];
    if (!e || a.status !== '書く') return;
    (e.numbers || []).forEach((n) => fixedNumbers.add(n));
    // CRLF の文でも行の数が合うように、LF にそろえ、末尾の改行が作る空の 1 行を除く
    const after = String(e.after ?? '').replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
    // 改行の種類だけの違いを、変わった行に数えないために、前の文も LF にそろえる
    const idx = e.kind === 'insert' ? after.map((_, j) => j) : changedIndexes(String(e.before ?? '').replace(/\r\n/g, '\n').split('\n'), after);
    idx.forEach((j) => lines.add(a.line_after + j));
  });
  // 続く行を 1 つの範囲にして、小さい順に並べる
  const ranges = [];
  // 続く行をまとめるために、小さい順に見る
  for (const n of [...lines].sort((x, y) => x - y)) { const last = ranges.at(-1); if (last && n === last[1] + 1) last[1] = n; else ranges.push([n, n]); }
  // 形が、行の範囲を 1 件以上持つ画面のファイルだけを求めるので、変わった行が 0 件のファイルは記録に入れない
  if (ranges.length) recordFiles.push({ path: f.path, file: f.file || f.path, lines: ranges });
}
// 1 件以上書いたときだけ、直した行.json を直しの案の folder に書く
if (written.length) {
  // 同じ直す対象の一覧を直した記録が既にあるときは、前に直した番号と、今回書いていない画面のファイルの行を残す(直した番号を失うと、調べ直しが直した指摘を「残っている」にするため)。ほかの一覧の記録は引き継がない
  if (prev && prev.target === target) {
    prev.fixed_numbers.forEach((x) => fixedNumbers.add(typeof x === 'object' ? x.number : x));
    for (const pf of prev.files) if (!recordFiles.some((x) => x.path === pf.path)) recordFiles.push(pf);
  }
  // 直した番号を、記録の形の決まりのとおり小さい順に並べる
  const next = { target, fixed_numbers: [...fixedNumbers].sort((x, y) => x - y).map((n) => identityOf.get(n) ?? n), files: recordFiles };
  const body = JSON.stringify(next, null, 2) + '\n';
  // 外れた記録で、前の記録を置き換えないために、一時フォルダの候補を形とつながりで確かめてから書き、書いた中身を読み直して確かめる
  let wrote = false;
  try {
    const candidate = path.join(tmp, '直した行の候補.json');
    writeBytes(candidate, body);
    mustFit(candidate, '直した行');
    mustLink(next, candidate, AGAIN.next);
    wrote = writeBytes(record, body);
  } catch (e) { const t = failure(e, 'write-fixes.mjs'); stop(1, `直した行の記録 ${record} を書けない(${t.reason}${sofar()})。`, t.next, t.lines); }
  console.log(`直した行の記録: ${record}${wrote ? '' : '(変更がない。中身が今と同じなので、書かなかった)'}`);
}
process.exit(0);
