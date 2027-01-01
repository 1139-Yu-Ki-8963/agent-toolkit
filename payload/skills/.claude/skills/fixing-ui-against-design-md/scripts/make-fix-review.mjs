#!/usr/bin/env node
// 目的: 直しの案の「書く」のファイルの直しを一時フォルダの写しに当て、直す前と直したあとの中身、差分、直した指摘の問題と案の変更、DESIGN.md のパスを査読の材料に書き、査読者 2 人の指示文を書く(step 3-3)。画面のファイルは書き換えない。reviewKey(直しの案)と editKey(直しの組 1 つ)と instruction(指示文の章の名前, 返す書式の章の名前, 空欄の値)を export する
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/直しの案.json、選んだ指摘.json(plans、changes、looks)、選んだ指摘の中身.json、直しの案の files の path の画面のファイルと edits の直しの組の json、直しの案の folder の 指摘の一覧.json(DESIGN.md のパス)と DESIGN.md、references/直しの査読.md の「査読の委任の指示文」と「査読の返す書式」の章。apply-fixes.js の出力(子のプロセスで実行する)。5 回を超えたときの <一時フォルダのパス>/査読/5/問題.json。形の確かめのための references/ の 直しの案.schema.json、直しの組.schema.json、選んだ指摘.schema.json、選んだ指摘の中身.schema.json、直しの材料.schema.json、最初の直し.schema.json、直しの問題.schema.json(確かめる.mjs の形 がと一緒に読む)。部品の 決まり/まとめ.sql/check-fix-review.sql、sarif-findings.js、共通/scripts/shared/確かめる.mjs(writeChanged の文は 共通/scripts/shared/まとめ.sql/書いた中身.sql)。止まる条件と、理由と次にすることの文と、終了コードは、決まり/まとめ.sql/make-fix-review.sql が決める
// 書くもの: 初めに、前の合格の記録 <一時フォルダのパス>/査読/合格.json を消す。<一時フォルダのパス>/査読/<回>/ に、前/<連番>-<名前>、後/<連番>-<名前>、差分/<連番>-<名前>.diff、材料.json(書いた直後に形を確かめる)、指示文-1.md、指示文-2.md、作業-1/、作業-2/(終了コード 2 と 127 のときは、この回のフォルダを消す。回の数を増やさないため)。1 回目だけ <一時フォルダのパス>/査読/最初の直し.json(書いた直後に形を確かめる)。標準出力に「指示文のファイル: <パス>」の 2 行(書くファイルが 0 件のときは、そのことの 1 行)。終了コード 1、2、127 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は材料と指示文を書いた。1 は査読の回が 5 回を超えた。2 は引数の誤り、読めないファイル(DESIGN.md を含む)、当てられない直し、読む JSON か材料の形の外れ、想定していない誤り。127 は形の確かめを動かせない。5 は「書く」のファイルが 0 件
import スキル from '../../共通/scripts/スキル.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { judgeSync, runShape, writeChanged, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const require = createRequire(import.meta.url);
const { designPath, readSarif } = require('../../共通/scripts/sarif-findings.js');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAX_ROUNDS = 5;
// 差分に付ける、変わった行の前後の行の数
const CONTEXT = 3;

const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');
// 改行の種類だけが違う中身を、査読のあとに変わった中身としないために、apply-fixes.js と同じ形(LF、末尾の "\r" なし)にそろえる
const lf = (s) => String(s ?? '').replace(/\r\n/g, '\n').replace(/\r$/, '');

// 止まるかを 決まり/まとめ.sql/make-fix-review.sql に聞き、止まるときは {場所, 理由, 直し方, 終了} を返す。NUL と片方だけのサロゲートは、SQL を通すと欠けるので、私用領域の字に替えて渡し、戻す
function judge(材料) {
  const { 替える, 戻す } = 字を替える(材料);
  const sent = 替える(材料);
  const [p] = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/make-fix-review.sql'), inputs: { 材料: { 中身: sent } } }).問題;
  return p && 戻す(p);
}

// 指示文の雛形の形が違うときは、例外を投げる
function demand(材料) {
  const p = judge(材料);
  if (p) throw new Error(p.理由);
}

// 理由の行の前の行と、2 行を出して終わる
function quit({ code, reason, next, 場所 = null }) {
  if (場所 !== null) console.error(場所);
  console.error(止まる文(reason, next));
  process.exit(code);
}

const stopOf = (p) => ({ code: p.終了, reason: p.理由, next: p.直し方, 場所: p.場所 });

// 止まるときは、その場で終わる
function halt(材料) {
  const p = judge(材料);
  if (!p) return;
  if (p.終了 !== 5) quit(stopOf(p));
  console.log(p.理由);
  process.exit(5);
}

// 止まるときは、writeChanged と同じ形の例外を投げる。終わるときの後始末も失敗する場面の終了コードを変えないために、形を確かめる読み書きは、例外を経て終わる
function refuse(材料) {
  const p = judge(材料);
  if (p) throw Object.assign(new Error(p.理由), stopOf(p));
}

// references/ の形のファイルで確かめる
function mustFit(file, name, next) {
  refuse({ 形: { 道: file, 名: name, 次: next, 外れ: runShape(path.join(スキル.dir(), 'references', `${name}.schema.json`), file) } });
}

// JSON を、形を確かめて読む
function readChecked(file, name, next) {
  let text, value;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { refuse({ 読めない: { 道: file, 符号: String(e.code), 次: next } }); }
  try { value = JSON.parse(text); } catch (e) { refuse({ 壊れ: { 道: file, 誤り: e.message, 次: next } }); }
  mustFit(file, name, next);
  return value;
}

// JSON を書き、書いた直後に形を確かめる
function writeChecked(file, value, name, next) {
  writeChanged(file, `${JSON.stringify(value, null, 2)}\n`);
  mustFit(file, name, next);
}

// 直しの案の「書く」のファイルごとの、画面のファイルと直しの組の json の、パスと中身から作る sha256。読めないファイルがあるときは、例外を投げる
export function reviewKey(plan) {
  return sha(JSON.stringify(plan.files.filter((f) => f.status === '書く').map((f) => [f.path, sha(fs.readFileSync(f.path)), f.edits, sha(fs.readFileSync(f.edits))])));
}

// 直しの組 1 つの中身から作る sha256。numbers は、同じ組にほかの番号が増えても値が変わらないように、入れない
export function editKey(e) {
  return sha(JSON.stringify([e.kind ?? 'replace', lf(e.quote), e.occurrence ?? 1, lf(e.before), lf(e.insert_after), lf(e.after)]));
}

// references/直しの査読.md の指示文の章の text のコードブロックの空欄を values で埋め、「## 返す書式」の見出しと返す書式の章を続けた文を返す。章か空欄が決めた形と違うときは、例外を投げる
export function instruction(name, formName, values) {
  const file = path.join(HERE, '..', 'references', '直しの査読.md');
  // 章の見出しの行「## <名前>」で、名前と中身が交互に並ぶ配列に分ける。CRLF のファイルでも同じに分けるために、LF にそろえる
  const parts = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split(/^## (.+)$/m);
  const chapter = (n) => {
    const i = parts.indexOf(n);
    demand({ 章: { 道: file, 名: n, ある: i >= 0 } });
    return parts[i + 1].trim();
  };
  // 指示文の雛形は、章の中の text のコードブロックにだけあるため
  const block = /^```text\n([\s\S]*?)\n```$/m.exec(chapter(name));
  demand({ 囲み: { 道: file, 名: name, ある: Boolean(block) } });
  // 埋める値(パス)が { } や「$」を持つことがあるので、空欄の名前は埋める前の雛形で確かめ、1 回の置き換えで埋める
  const names = new Set([...block[1].matchAll(/\{([^{}\n]*)\}/g)].map((m) => m[1]));
  demand({ 空欄: { 道: file, 名: name, 雛形: [...names], 値: Object.keys(values) } });
  // 値の中の「$」を置き換えの記号として読まないように、関数で返す
  return `${block[1].replace(/\{([^{}\n]*)\}/g, (_, n) => values[n])}\n\n## 返す書式\n\n${chapter(formName)}\n`;
}

const PLAN_AGAIN = 'step 3-2 から、もう一度返事をする。';
const SELECT_AGAIN = 'step 3-1 から、もう一度返事をする。';

// 中身を行の並びにする。改行の種類の違いは、差分に出さない
const toLines = (s) => { const l = s.split(/\r?\n/); if (l.at(-1) === '') l.pop(); return l; };

// 直す前の行と直したあとの行を、最も少ない変更の並び(Myers の方法)で比べ、[記号, 文] の並びを返す。記号は「 」「-」「+」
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
  halt({ 引数: { 数: argv.length, 空: !argv[0] } });
  // 査読者に渡すパスを絶対パスにする
  const tmp = path.resolve(argv[0]);
  const reviews = path.join(tmp, '査読');
  // 前の合格の記録で、今回の直しを書かないように、初めに消す
  try { fs.rmSync(path.join(reviews, '合格.json'), { force: true }); } catch { halt({ 消せない: path.join(reviews, '合格.json') }); }

  const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return halt({ 読めない字: { 道: file } }); } };
  const planPath = path.join(tmp, '直しの案.json');
  const plan = readChecked(planPath, '直しの案', PLAN_AGAIN);
  const targets = plan.files.filter((f) => f.status === '書く');
  // 回のフォルダを作る前に返す(書くファイルがないときに、回の数を増やさないため)
  halt({ 書くファイル: targets.length });

  let count = 0;
  // 同じフォルダの、つながりの確かめなどのフォルダを回に数えないために、名前が数字だけのものを回のフォルダとする
  try { count = fs.readdirSync(reviews, { withFileTypes: true }).filter((e) => e.isDirectory() && /^\d+$/.test(e.name)).length; } catch { count = 0; }
  const round = count + 1;
  const over = { 番: round, 上限: MAX_ROUNDS };
  if (judge({ 回: over })) {
    // 中止すると一時フォルダを消すので、最後の回に挙がった問題の番号を、理由の行に書く
    const last = path.join(reviews, String(MAX_ROUNDS), '問題.json');
    // 番号は小さい順に並べる(返事に書く番号を探しやすくするため)
    const numbers = fs.existsSync(last) ? [...new Set(readChecked(last, '直しの問題', PLAN_AGAIN).problems.flatMap((p) => p.numbers))].sort((x, y) => x - y) : [];
    halt({ 回: { ...over, 番号: numbers.map(String) } });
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
  const cannotWrite = (file) => halt({ 書けない: file });
  try { fs.mkdirSync(reviews, { recursive: true }); fs.mkdirSync(dir); made = true; } catch { cannotWrite(dir); }
  const at = (...names) => path.join(dir, ...names);
  const folders = [at('前'), at('後'), at('差分'), at('作業-1'), at('作業-2')];
  try { for (const d of folders) fs.mkdirSync(d); } catch { cannotWrite(dir); }

  const edits = new Map(plan.files.map((f) => [f, readChecked(f.edits, '直しの組', PLAN_AGAIN)]));
  const keyNow = () => { try { return reviewKey(plan); } catch { return halt({ 組を読めない: true }); } };
  const key = keyNow();
  // 材料の番号を、査読者が探しやすいように小さい順に並べる
  const numbersOf = (list) => [...new Set(list.flatMap((f) => edits.get(f).flatMap((e) => e.numbers)))].sort((x, y) => x - y);

  const files = targets.map((f, i) => {
    // 名前の同じファイルが重ならないように連番を付け、apply-fixes.js が見る拡張子を残す
    const name = `${i + 1}-${path.basename(f.path)}`;
    const before = at('前', name), after = at('後', name), diff = at('差分', `${name}.diff`);
    try { fs.copyFileSync(f.path, before); fs.copyFileSync(f.path, after); } catch { halt({ 写せない: f.path }); }
    const r = spawnSync(process.execPath, [path.join(HERE, '../../共通/scripts/apply-fixes.js'), after, f.edits, '--write'], { encoding: 'utf8' });
    let out = null;
    try { out = JSON.parse((r.stdout || '').trim().split('\n').at(-1)); } catch { out = null; }
    halt({ 当て: { 画面: f.path, 組: f.edits, 終了: r.status, 出力: Boolean(out), 書いた: Boolean(out?.written), 状態: out?.edits?.map((e) => e.status) } });
    writeChanged(diff, makeDiff(readText(before), readText(after)));
    return { file: f.file || f.path, before, after, diff, numbers: numbersOf([f]) };
  });

  const sel = readChecked(path.join(tmp, '選んだ指摘.json'), '選んだ指摘', SELECT_AGAIN);
  const contents = readChecked(path.join(tmp, '選んだ指摘の中身.json'), '選んだ指摘の中身', SELECT_AGAIN);
  // 空の値の欄を除く
  const filled = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  const picked = numbersOf(targets).map((n) => {
    const x = contents.find((c) => c.number === n);
    if (!x) return { n };
    const chosen = sel.plans[n] ?? 1;
    return { n, x, chosen, fixAfter: Array.isArray(x.fix_after) ? x.fix_after[chosen - 1] : x.fix_after };
  });
  halt({ 指摘: picked.map((p) => ({ 番号: String(p.n), あり: Boolean(p.x), 案: String(p.chosen), 型: typeof p.fixAfter })) });
  const findings = picked.map(({ n, x, fixAfter }) => {
    const first = { file: x.file, before: x.kind === 'insert' ? '' : x.fix_before, after: fixAfter };
    const others = sel.changes?.[n] ?? [];
    return filled({
      number: n,
      rule: x.rule_id,
      problem: x.problem,
      changes: [first, ...others].map((c) => filled({ file: c.file, before: c.before, after: c.after })),
      look: plan.looks?.[n] || sel.looks?.[n],
    });
  });

  const listPath = path.join(plan.folder, '指摘の一覧.json');
  const design = designPath(readSarif(listPath), plan.project);
  halt({ 設計の道: { 一覧: listPath, ある: design !== null } });
  try { fs.readFileSync(design); } catch { halt({ 設計を読めない: design }); }

  // 写しを作る間に画面のファイルか直しの組が変わると、写しと違う中身の値を材料に書くので、止める
  halt({ 直し: { 前: key, 後: keyNow() } });
  writeChecked(at('材料.json'), { project: path.resolve(plan.project), design, 直し: key, files, findings }, '直しの材料', PLAN_AGAIN);

  for (const k of [1, 2]) {
    let body;
    // 2 人が同じ場所に書くと片方が上書きされるので、作業用のフォルダと返り値のファイルを分ける
    try { body = instruction('査読の委任の指示文', '査読の返す書式', { 作業用のフォルダのパス: at(`作業-${k}`), 材料のパス: at('材料.json'), プロジェクトのフォルダ: path.resolve(plan.project), 'DESIGN.md のパス': design, 返り値のパス: at(`査読-${k}.json`) }); } catch (e) { halt({ 指示文の誤り: String(e.message) }); }
    writeChanged(at(`指示文-${k}.md`), body);
  }
  // 査読のあとに中身を変えた番号を決める元なので、1 回目だけ書き、2 回目からは書き換えない
  if (round === 1) writeChecked(firstPath, { files: plan.files.map((f) => ({ path: f.path, edits: edits.get(f).map((e) => ({ numbers: e.numbers, 中身: editKey(e) })) })) }, '最初の直し', PLAN_AGAIN);
  done = true;
  for (const k of [1, 2]) console.log(`指示文のファイル: ${at(`指示文-${k}.md`)}`);
}

// スキルのフォルダがリンク越しに呼ばれても本体が動くように、実体のパスで比べる
if (直接か(import.meta.url)) {
  // 想定していない誤りも、2 行の表示と終了コード 2 で返す。理由の行を 1 行に収めるため、誤りの文は 1 行目だけを使う
  process.on('uncaughtException', (e) => {
    if (e?.reason) quit(e);
    const stack = String(e && e.stack);
    if (/\n\s+at /.test(stack)) console.error(`誤りの場所: ${stack.split('\n').find((l) => /^\s+at /.test(l)).trim()}`);
    console.error(止まる文(`make-fix-review.mjs が、想定していない誤りで止まった(${String((e && e.message) || e).split('\n')[0]})。`, '理由の行の誤りが指すファイルを読み書きできるかを確かめてから、もう一度返事をする。'));
    process.exit(2);
  });
  main(process.argv.slice(2));
}
