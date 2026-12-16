#!/usr/bin/env node
// 目的: 一時フォルダの DESIGN.md の下書きを、Google の検査の道具の lint と、classify-contrast-findings.js、check-existing-lines-kept.js、check-token-merge.js と、read-rule-document.js の引用の照らし方と、check-decided-tokens.mjs と、check-placed-sentences.mjs で検査し、7 つの条件(lint の errors が 0、contrast-ratio の new が 0 件、missing が 0 件、violations が 0 件、uncovered が 0 件、undecided が 0 件、unplaced が 0 件)がすべて成り立つかを JSON の 1 行で出す。--decisions の決めた値は、既にある DESIGN.md とルールの文書の値より優先し、決めたトークンの violations と、決めた値に置き換えた行の missing は数えない
// 引数: --tools "<ツールのフォルダのパス>" --tmp "<一時フォルダのパス>" --result "<結果のフォルダ>" [--existing "<既にある DESIGN.md のパス>"] [--rule-json "<一時フォルダのパス>/rule-<番号>.json"]...(作り直さないと雛形を使うでない件ごとに 1 つ) [--decisions "<結果のフォルダ>/決定.json"] [--last](検査の指摘を直したあとの検査し直しのとき)
// 読むもの: <一時フォルダのパス>/DESIGN.mdの下書き.md、<一時フォルダのパス>/DESIGN.mdに入れなかった決まり.md(あるときだけ。空のファイルは、ないものとする)、--existing のファイル、--decisions の JSON、<結果のフォルダ>/決定の候補.json と 決定の選択.json(ないときは中止する)、--rule-json の JSON と、その texts のうち 1 行目が --- のファイル、ツールのフォルダの @google/design.md、子のプロセスで実行する 3 本のスクリプトの出力
// 書くもの: <一時フォルダのパス>/lint-draft.json、lint-existing.json、lint-rule-<番号>.json、existing-after-drop.md。作りが 1 つになったまとまりの部品の規則があるときは、一時フォルダの下書きのその塊を見出し「(消した規則)」だけにする。検査の前に、<結果のフォルダ>/DESIGN.mdの下書き.md と DESIGN.mdに入れなかった決まり.md(一時フォルダに空でないファイルがあるときだけ書き、ないときは結果のフォルダのそのファイルを消す)。標準出力に JSON の 1 行(errors、warnings、errorFindings(severity が error の指摘の rule、path、message)、contrast(classify-contrast-findings.js の出力)、otherWarnings(contrast-ratio でない warning の rule と path)、missing、violations、uncovered、undecided、unplaced、pass)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は 7 つの条件がすべて成り立つ。3 は成り立たない条件がある(--last なし)。1 は --last で成り立たない条件がある。2 は呼び出しの誤りか、道具かスクリプトで検査できない
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { quotesOf, uncovered } = require('./read-rule-document.js');
import { undecided } from './check-decided-tokens.mjs';
import { deleteDroppedRules, frontTokens, CANDIDATES_NAME } from './choices.mjs';
import { unplacedIn } from './check-placed-sentences.mjs';
const DRAFT = 'DESIGN.mdの下書き.md';
const EXCLUDED = 'DESIGN.mdに入れなかった決まり.md';
const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };

const a = { tools: null, tmp: null, result: null, existing: null, decisions: null, ruleJson: [], last: false };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--tools') a.tools = argv[++i];
  else if (argv[i] === '--tmp') a.tmp = argv[++i];
  else if (argv[i] === '--result') a.result = argv[++i];
  else if (argv[i] === '--existing') a.existing = argv[++i];
  else if (argv[i] === '--rule-json') a.ruleJson.push(argv[++i]);
  else if (argv[i] === '--last') a.last = true;
  else if (argv[i] === '--decisions') a.decisions = argv[++i];
  else stop(2, `知らない引数 ${argv[i]} を渡した。`, 'SKILL.md の step 6-4 のコマンドの形で、もう一度実行する。');
}
if (!a.tools || !a.tmp || !a.result) stop(2, '--tools、--tmp、--result がそろっていない。', 'SKILL.md の step 6-4 のコマンドの形で、もう一度実行する。');
const draft = path.join(a.tmp, DRAFT);
const excluded = path.join(a.tmp, EXCLUDED);
if (!fs.existsSync(draft)) stop(2, `${draft} を読めない。`, 'DESIGN.md の下書きを一時フォルダに書く step を確かめてから、もう一度依頼する。');
// 実行者は、入れなかった決まりが 0 件になったときに、一時フォルダのファイルを空の中身で書くので、空のファイルは、ないファイルと同じに扱う。
const hasExcluded = fs.existsSync(excluded) && fs.readFileSync(excluded, 'utf8').trim() !== '';
// 作りが 1 つになったまとまりの部品の規則は、下書きでも見出し「(消した規則)」だけにする。
let drop;
try {
  drop = JSON.parse(fs.readFileSync(path.join(a.result, CANDIDATES_NAME), 'utf8')).drop ?? [];
  const text = fs.readFileSync(draft, 'utf8');
  const deleted = deleteDroppedRules(text, drop);
  if (deleted !== text) fs.writeFileSync(draft, deleted);
} catch (e) {
  stop(2, `結果のフォルダの決定の候補を読めないか、下書きを書き直せない(${e.code ?? 'JSON の形でない'})。`, 'このスキルをもう一度実行して、選び直す。');
}
// 検査の前に、一時フォルダの下書きと入れなかった決まりを結果のフォルダに写す。検査を通らずに中止するときも、検査できずに中止するときも、中止までの成果物として、検査した下書きが結果のフォルダに残る。入れなかった決まりが 0 件になった回は、結果のフォルダの前の回のファイルを消す。
try {
  fs.copyFileSync(draft, path.join(a.result, DRAFT));
  if (hasExcluded) fs.copyFileSync(excluded, path.join(a.result, EXCLUDED));
  else fs.rmSync(path.join(a.result, EXCLUDED), { force: true });
} catch (e) {
  stop(2, `結果のフォルダ ${a.result} に DESIGN.md の下書きを書けない(${e.code ?? e.message})。`, 'フォルダの権限を確かめてから、もう一度依頼する。');
}

// 道具の本体を node で呼ぶ。zsh は変数の中の空白で語を分けないので、シェルを通さずに、コマンドの名前と引数の配列で実行する。
const tool = path.join(a.tools, 'node_modules', '@google', 'design.md', 'dist', 'index.js');
function lint(file, out) {
  const r = spawnSync(process.execPath, [tool, 'lint', '--format', 'json', file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  let j = null;
  try { j = JSON.parse(r.stdout); } catch { j = null; }
  // 道具の lint は、summary.errors が 0 のときは 0 を、1 以上のときは 1 を返すので、ほかの終了コードと、findings と summary を持たない出力は、検査できなかったとする。
  const ok = (r.status === 0 || r.status === 1) && j && Array.isArray(j.findings) && j.summary;
  if (ok) fs.writeFileSync(out, r.stdout);
  return { ok, first: String(r.stdout || r.stderr || '出力なし').split('\n')[0] };
}

const lintDraft = path.join(a.tmp, 'lint-draft.json');
const d = lint(draft, lintDraft);
if (!d.ok && a.last) {
  // 検査し直しで道具が検査できないときは、検査を通らないとして中止する(下書きは、検査の前に結果のフォルダに写してある)。
  stop(1, `DESIGN.md の下書きが、Google の検査の道具とスクリプトの検査を通らない(${d.first})。`, `${path.join(a.result, DRAFT)} と、指摘が指すルールの文書の値を確かめてから、もう一度依頼する。`);
}
if (!d.ok) stop(2, `DESIGN.md の下書きを Google の検査の道具で検査できない(${d.first})。`, `${a.tools} を消してから、もう一度依頼し、@google/design.md を入れ直す。`);

// 既にある DESIGN.md とルールの文書の lint は、contrast-ratio の warning の出どころを分けるためだけに使うので、検査できないときは、その JSON とファイルを使わない。
const lintExisting = path.join(a.tmp, 'lint-existing.json');
const useExisting = a.existing && fs.existsSync(a.existing) && lint(a.existing, lintExisting).ok;
const ruleFiles = [];
const ruleLints = [];
const docs = [];
for (const j of a.ruleJson) {
  let doc;
  try { doc = JSON.parse(fs.readFileSync(j, 'utf8')); } catch (e) { stop(2, `${j} を読めない(${e.message.split('\n')[0]})。`, 'step 4-6 でルールの文書を読み直してから、もう一度依頼する。'); }
  docs.push(doc);
  for (const t of doc.texts ?? []) {
    // front matter を持つファイルだけが、道具で読めるトークンを持つ。URL のページは HTML なので、lint しない。
    if (/^https?:\/\//.test(t.file) || !/^---\r?\n/.test(String(t.text))) continue;
    const out = path.join(a.tmp, `lint-rule-${ruleLints.length + 1}.json`);
    if (lint(t.file, out).ok) { ruleLints.push(out); ruleFiles.push(t.file); }
  }
}

// 半透明の色は、下書きの colors.surface に重ねて比を出し直す。surface が #RRGGBB でないときは、白に重ねる。
function backdrop(text) {
  const fm = text.startsWith('---\n') ? text.slice(4, text.indexOf('\n---', 4)) : '';
  const colors = fm.match(/^colors:\n((?:[ \t]+.*\n?)*)/m);
  const m = colors && colors[1].match(/^[ \t]+surface:[ \t]*["']?(#[0-9A-Fa-f]{6})["']?[ \t]*$/m);
  return m ? m[1] : '#FFFFFF';
}
const draftText = fs.readFileSync(draft, 'utf8');

function child(name, args) {
  const r = spawnSync(process.execPath, [path.join(HERE, name), ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0 && r.status !== 1) {
    process.stderr.write(r.stderr || `理由: ${name} が終了コード ${r.status} で止まった。\nユーザーが次にすること: スキルを入れ直してから、もう一度依頼する。\n`);
    process.exit(2);
  }
  // このスキルのスクリプトは、標準出力の最後の行に JSON を出す。
  return JSON.parse(r.stdout.trim().split('\n').at(-1));
}

const contrast = child('classify-contrast-findings.js', ['--draft', lintDraft, '--backdrop', backdrop(draftText), ...(useExisting ? ['--existing', lintExisting] : []), ...ruleLints.flatMap((f) => ['--rule', f])]);
// 既にある DESIGN.md の行が残るかは、消す部品の規則を消した後の形と比べる。
function existingAfterDrop() {
  const out = path.join(a.tmp, 'existing-after-drop.md');
  fs.writeFileSync(out, deleteDroppedRules(fs.readFileSync(a.existing, 'utf8'), drop));
  return out;
}
const allMissing = a.existing && fs.existsSync(a.existing) ? child('check-existing-lines-kept.js', [existingAfterDrop(), draft]).missing : [];
// --existing と --rule は、lint の JSON を使うときと同じ条件で渡す。
const allViolations = child('check-token-merge.js', ['--tools', a.tools, '--draft', draft, ...(useExisting ? ['--existing', a.existing] : []), ...ruleFiles.flatMap((f) => ['--rule', f])]).violations;
// 人が決めた値は、既にある DESIGN.md とルールの文書の値より優先するので、決めたトークンの違反と、決めた値に置き換えた行は数えない。
let decisions = null;
if (a.decisions) {
  try { decisions = JSON.parse(fs.readFileSync(a.decisions, 'utf8')); } catch (e) { stop(2, `${a.decisions} を読めない(${e.code ?? 'JSON の形でない'})。`, 'step 5-5 で決定の記録の下書きを書き直してから、もう一度依頼する。'); }
}
const decidedValues = decisions?.['値'] ?? [];
const decidedPaths = new Set(decidedValues.map((d) => d.token.split('.').slice(0, 2).join('.')));
const oldTokens = a.existing && fs.existsSync(a.existing) ? frontTokens(fs.readFileSync(a.existing, 'utf8')) : new Map();
const replaced = decidedValues.filter((d) => oldTokens.has(d.token) && oldTokens.get(d.token) !== d.value).map((d) => ({ key: d.token.split('.').at(-1), old: oldTokens.get(d.token) }));
const violations = allViolations.filter((v) => !decidedPaths.has(v.path));
const missing = allMissing.filter((m) => !replaced.some((r) => m.text.trim().startsWith(`${r.key}:`) && m.text.includes(r.old)));
const notDecided = decisions ? undecided(draftText, decisions) : [];
const quotes = quotesOf(draftText);
if (hasExcluded) quotes.push(...quotesOf(fs.readFileSync(excluded, 'utf8')));
const notQuoted = docs.flatMap((doc) => uncovered(doc.sentences ?? [], quotes));

let unplaced;
try {
  unplaced = unplacedIn(a.result, draftText, hasExcluded ? fs.readFileSync(excluded, 'utf8') : '');
} catch (e) {
  stop(2, `結果のフォルダの決定の候補か選択を読めない(${e.code ?? 'JSON の形でない'})。`, 'このスキルをもう一度実行して、選び直す。');
}

const lintJson = JSON.parse(fs.readFileSync(lintDraft, 'utf8'));
const result = {
  errors: lintJson.summary.errors,
  warnings: lintJson.summary.warnings,
  errorFindings: lintJson.findings.filter((f) => f.severity === 'error').map((f) => ({ rule: f.rule, path: f.path, message: f.message })),
  contrast,
  otherWarnings: lintJson.findings.filter((f) => f.severity === 'warning' && f.rule !== 'contrast-ratio').map((f) => ({ rule: f.rule, path: f.path })),
  missing,
  violations,
  uncovered: notQuoted,
  undecided: notDecided,
  unplaced,
};
result.pass = result.errors === 0 && contrast.counts.new === 0 && missing.length === 0 && violations.length === 0 && notQuoted.length === 0 && notDecided.length === 0 && unplaced.length === 0;
console.log(JSON.stringify(result));
if (result.pass) process.exit(0);
if (!a.last) process.exit(3);
const left = [
  ...lintJson.findings.filter((f) => f.severity === 'error').map((f) => `${f.rule} ${f.path} ${f.message}`),
  ...contrast.items.filter((x) => x.category === 'new').map((x) => `contrast-ratio ${x.path} ${x.message}`),
  ...missing.map((m) => `missing ${m.line} ${m.text}`),
  ...violations.map((v) => `${v.kind} ${v.path}`),
  ...notQuoted.map((u) => `uncovered ${u.file}:${u.line} ${u.text}`),
  ...notDecided.map((u) => `undecided ${u}`),
  ...unplaced.map((u) => `unplaced ${u.file}:${u.line} ${u.text}(引用にある回数 ${u.found})`),
];
stop(1, `DESIGN.md の下書きが、Google の検査の道具とスクリプトの検査を通らない(${left.join('、')})。`, `${path.join(a.result, DRAFT)} と、指摘が指すルールの文書の値を確かめてから、もう一度依頼する。`);
