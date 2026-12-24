#!/usr/bin/env node
// 目的: 一時フォルダの DESIGN.md の下書きを、Google の検査の道具の lint と、classify-contrast-findings.js、check-existing-lines-kept.js、check-token-merge.js、check-record-reflected.mjs で検査し、5 つの条件(lint の errors が 0、contrast-ratio の new(決めた値を指す既にある部品の分を除く)が 0 件、既にある行の missing が 0 件、violations が 0 件、unreflected が 0 件)がすべて成り立つかを JSON の 1 行で出す。決定の記録の値の決定は、既にある DESIGN.md の値より優先するので、決めたトークンの violations と、決めた値と組み立てが書き換えた既にある行の missing は数えない
// 引数: --tools "<ツールのフォルダのパス>" --tmp "<一時フォルダのパス>" --project "<プロジェクトのフォルダ>" [--last](検査の指摘を直したあとの検査し直しのとき)
// 読むもの: <一時フォルダのパス>/DESIGN.mdの下書き.md と 組み立ての記録.json、<プロジェクトのフォルダ>/DESIGN.mdの決定の記録.json と DESIGN.md(あるときだけ)、assets/雛形の一覧.json と、その行が指すスキルの references/ の雛形(記録が雛形を使うときだけ)、ツールのフォルダの @google/design.md、子のプロセスで実行するスクリプトの出力 と、スキルの references/ の形のファイル(DESIGN.mdの決定の記録.schema.json、画面の見た目の現状調査結果.schema.json)とつながりの一覧(<形の名前>.つながり.json)、一時フォルダの JSON の形のファイル(組み立ての記録、直した箇所、検査の結果 の .schema.json)
// 書くもの: <一時フォルダのパス>/検査の結果.json(標準出力と同じ中身)、lint-draft.json、lint-existing.json、lint-template.json、既にある行の期待.md。標準出力に JSON の 1 行(errors、warnings、errorFindings、contrast、decidedContrast、otherWarnings、missing、violations、unreflected、pass)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は 5 つの条件がすべて成り立つ。5 は成り立たない条件がある(--last なし)。1 は --last で成り立たない条件があるか、決定の記録か画面の見た目の現状調査結果.json の形かつながりが外れた。2 は呼び出しの誤りか、道具かスクリプトで検査できない(読むファイルがない、一時フォルダの JSON が形に合わない、既にある DESIGN.md か雛形を lint できない、を含む)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { inputStop } from './check-inputs.mjs';
import { frontTokensOf, parseRecord } from './decision-record.mjs';
import { splitBlocks, splitDocument, splitSections } from './front-matter.mjs';
import { formOf } from './read-existing-design.mjs';
import { BUILD_NAME, DRAFT_NAME, RECORD_NAME, sha256 } from './build-design-md.mjs';
import { readTemp, RETRY, TempError, writeTemp } from './temp-json.mjs';
import { readTemplates, templateFor, templatePath } from './template-list.mjs';
import { unreflected } from './check-record-reflected.mjs';
import { FIXED_NAME, RESULT_NAME } from './fix-draft.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };

const USAGE = 'node "<SKILL.md があるフォルダ>/scripts/run-checks.mjs" --tools "<ツールのフォルダのパス>" --tmp "<一時フォルダのパス>" --project "<プロジェクトのフォルダ>" の形で、もう一度実行する。';
// 一時フォルダの JSON を、形のファイルで確かめて読むか書く。外れたときは、理由を出して止まる。
const guarded = (work) => { try { return work(); } catch (e) { if (e instanceof TempError) return stop(2, e.reason, e.next); throw e; } };

const a = { tools: null, tmp: null, project: null, last: false };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--tools') a.tools = argv[++i];
  else if (argv[i] === '--tmp') a.tmp = argv[++i];
  else if (argv[i] === '--project') a.project = argv[++i];
  else if (argv[i] === '--last') a.last = true;
  else stop(2, `知らない引数 ${argv[i]} を渡した。`, USAGE);
}
if (!a.tools || !a.tmp || !a.project) stop(2, '--tools、--tmp、--project がそろっていない。', USAGE);
const draftPath = path.join(a.tmp, DRAFT_NAME);
const readOpt = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
const draftText = readOpt(draftPath);
const recordText = readOpt(path.join(a.project, RECORD_NAME));
if (draftText === null || recordText === null) stop(2, `${draftText === null ? draftPath : path.join(a.project, RECORD_NAME)} がない。`, RETRY);
const report = guarded(() => readTemp('組み立ての記録', path.join(a.tmp, BUILD_NAME)));
// 読む直前に、決定の記録と画面の見た目の現状調査結果の形とつながりを、共通の確かめのスクリプトで確かめる。
const badInputs = inputStop(a.project);
if (badInputs) stop(1, badInputs.reason, badInputs.next);
const rec = parseRecord(recordText);
const existingPath = path.join(a.project, 'DESIGN.md');
const existingText = readOpt(existingPath);

// 道具の本体を node で呼ぶ。シェルを通さずに、コマンドの名前と引数の配列で実行する。
const tool = path.join(a.tools, 'node_modules', '@google', 'design.md', 'dist', 'index.js');
function lint(file, out) {
  const r = spawnSync(process.execPath, [tool, 'lint', '--format', 'json', file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  let j = null;
  try { j = JSON.parse(r.stdout); } catch { j = null; }
  const ok = (r.status === 0 || r.status === 1) && j && Array.isArray(j.findings) && j.summary;
  if (ok) fs.writeFileSync(out, r.stdout);
  return { ok, first: String(r.stdout || r.stderr || '出力なし').split('\n')[0] };
}
const lintDraft = path.join(a.tmp, 'lint-draft.json');
const d = lint(draftPath, lintDraft);
if (!d.ok) {
  if (a.last) stop(1, `DESIGN.md の下書きが、Google の検査の道具とスクリプトの検査を通らない(${d.first})。`, `${draftPath} を確かめてから、もう一度依頼する。`);
  stop(2, `DESIGN.md の下書きを Google の検査の道具で検査できない(${d.first})。`, `${a.tools} を消してから、もう一度依頼し、@google/design.md を入れ直す。`);
}
const lintExisting = path.join(a.tmp, 'lint-existing.json');
// 前の版の形と文章の形の DESIGN.md は、道具が読むトークンを持たないので、lint できないときは、比べる値がないものとする。今の形の DESIGN.md を lint できないときは、比べないまま通さないために止まる。
const existingLint = existingText === null ? { ok: false } : lint(existingPath, lintExisting);
if (existingText !== null && !existingLint.ok && formOf(existingText) === 'front matter のトークンの形') stop(2, `既にある ${existingPath} を Google の検査の道具で検査できない(${existingLint.first})。`, 'その DESIGN.md の front matter を直すか、別の名前に変えてから、もう一度依頼する。');
const useExisting = existingLint.ok;
const lintTemplate = path.join(a.tmp, 'lint-template.json');
let templateRow = null;
if (rec.template?.state === '使う') {
  try { templateRow = templateFor(rec.template, readTemplates()); } catch (e) { stop(2, `雛形の一覧 assets/雛形の一覧.json を読めない(${e.message})。`, 'スキルを入れ直してから、もう一度依頼する。'); }
  if (templateRow === null) stop(2, '雛形の一覧 assets/雛形の一覧.json に、決定の記録の雛形の行がない。', 'スキルを入れ直すか、generating-design-decision-record を流して決定の記録を作り直してから、もう一度依頼する。');
  const t = lint(templatePath(templateRow), lintTemplate);
  if (!t.ok) stop(2, `雛形 ${templatePath(templateRow)} を Google の検査の道具で検査できない(${t.first})。`, 'スキルを入れ直してから、もう一度依頼する。');
}
const useTemplate = templateRow !== null;

function backdrop(text) {
  const fm = text.startsWith('---\n') ? text.slice(4, text.indexOf('\n---', 4)) : '';
  // 色のトークンの行だけを取り、ほかの組の surface に当たらないようにする。
  const colors = fm.match(/^colors:\n((?:[ \t]+.*\n?)*)/m);
  // 半透明の色を重ねる背景は、不透明の 6 桁の色だけを使える。
  const m = colors && colors[1].match(/^[ \t]+surface:[ \t]*["']?(#[0-9A-Fa-f]{6})["']?[ \t]*$/m);
  return m ? m[1] : '#FFFFFF';
}
function child(name, args) {
  const r = spawnSync(process.execPath, [path.join(HERE, name), ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0 && r.status !== 1) { process.stderr.write(r.stderr || `理由: ${name} が終了コード ${r.status} で止まった。\nユーザーが次にすること: スキルを入れ直してから、もう一度依頼する。\n`); process.exit(2); }
  return JSON.parse(r.stdout.trim().split('\n').at(-1));
}
const contrast = child('classify-contrast-findings.js', ['--draft', lintDraft, '--backdrop', backdrop(draftText), ...(useExisting ? ['--existing', lintExisting] : []), ...(useTemplate ? ['--rule', lintTemplate] : [])]);

// 既にある DESIGN.md のうち、組み立てが決めた通りに置き換えたか消した行(置き換えた規則の塊、消す規則の塊、決めた値の行、版更新と決定の記録の出典の行)を除いた行が、下書きに 1 字も変わらずに残るかを比べる。前の版の形は、今の形に移すので、比べない。
function expectedLines(text) {
  const { front, body } = splitDocument(text);
  const gone = new Set([...(report.置き換えた規則 ?? []), ...(report.消した規則 ?? [])]);
  const decidedKeys = rec.values.map((v) => ({ key: v.token.split('.').at(-1), value: v.value }));
  const keep = [];
  if (front) keep.push('---', ...front.filter((l) => !decidedKeys.some((k) => l.trim().startsWith(`${k.key}:`) && !l.includes(k.value))), '---');
  const sp = splitSections(body);
  keep.push(...sp.pre);
  const replacedRows = new Set(rec.sources.filter((s) => s.state === '版更新' || s.state === '決定の記録').map((s) => s.id));
  for (const s of sp.sections) {
    keep.push(`## ${s.title}`);
    const { pre, blocks } = splitBlocks(s.lines);
    // 版更新と決定の記録の出典の行は、組み立てが version を書き換えるので、比べる行から除く。
    keep.push(...pre.filter((l) => !(s.title === 'Sources' && replacedRows.has(l.match(/^- (S\d+): /)?.[1]))));
    // 規則の見出し「### Colors-01: 」の番号だけを取る。置き換えた規則と消した規則は、比べる行から除く。
    for (const b of blocks) { const id = b.heading.match(/^###\s+(\S+?-\d{2,}): /)?.[1]; if (!gone.has(id)) keep.push(b.heading, ...b.lines); }
  }
  return keep.join('\n') + '\n';
}
let missing = [];
if (existingText !== null && formOf(existingText) !== '前の版の形') {
  const expected = path.join(a.tmp, '既にある行の期待.md');
  fs.writeFileSync(expected, expectedLines(existingText));
  missing = child('check-existing-lines-kept.js', [expected, draftPath]).missing;
}
// fix-draft.mjs が直した箇所は、決まった直し方で既にある値と変えたものなので、missing と violations に数えない。
const fixedPath = path.join(a.tmp, FIXED_NAME);
const fixes = fs.existsSync(fixedPath) ? guarded(() => readTemp('直した箇所', fixedPath)) : [];
missing = missing.filter((m) => !fixes.some((f) => f.古い行.some((l) => l.replace(/"/g, '') === m.text.trim().replace(/"/g, ''))));
const decidedNames = new Set(rec.values.map((v) => v.token));
// 決めた値を指す既にある部品は、解決した値が変わるので、既にある部品の値の変わりを数えない。
const existingRefs = (name) => frontTokensOf(existingText ?? '').filter((t) => t.name.startsWith(`components.${name}.`)).some((t) => [...String(t.value).matchAll(/\{([^}]+)\}/g)].some((m) => decidedNames.has(m[1])));
const violations = child('check-token-merge.js', ['--tools', a.tools, '--draft', draftPath, ...(useExisting ? ['--existing', existingPath] : [])]).violations
  .filter((v) => !decidedNames.has(v.path) && !decidedNames.has(v.existing) && !(report.同じ値で名前が違うトークン ?? []).some((s) => s.startsWith(`${v.path} `))
    && !(v.kind === '既にある部品の値が変わった' && existingRefs(v.path.split('.')[1]))
    && !fixes.some((f) => v.path === f.path || v.path.startsWith(`${f.path}.`)));
// 決めた値を指す既にある部品が、決めた値で色の比を下回った warning は、既にある DESIGN.md の行を変えずには直せないので、承認の材料に並べ、条件には数えない。
const existingComps = new Set(frontTokensOf(existingText ?? '').map((t) => t.name.split('.')[1]).filter(Boolean));
// 部品の全体を指す場所だけを、部品の指摘として扱う。
const decidedContrast = contrast.items.filter((x) => x.category === 'new' && /^components\.[^.]+$/.test(x.path) && existingComps.has(x.path.split('.')[1]) && existingRefs(x.path.split('.')[1])).map((x) => x.path);
const notReflected = unreflected(draftText, recordText, report, sha256(recordText));

const lintJson = JSON.parse(fs.readFileSync(lintDraft, 'utf8'));
const result = {
  errors: lintJson.summary.errors,
  warnings: lintJson.summary.warnings,
  errorFindings: lintJson.findings.filter((f) => f.severity === 'error').map((f) => ({ rule: f.rule, path: f.path, message: f.message })),
  contrast,
  decidedContrast,
  otherWarnings: lintJson.findings.filter((f) => f.severity === 'warning' && f.rule !== 'contrast-ratio').map((f) => ({ rule: f.rule, path: f.path })),
  missing,
  violations,
  unreflected: notReflected,
};
result.pass = result.errors === 0 && contrast.counts.new - decidedContrast.length === 0 && missing.length === 0 && violations.length === 0 && notReflected.length === 0;
guarded(() => writeTemp('検査の結果', path.join(a.tmp, RESULT_NAME), result));
console.log(JSON.stringify(result));
if (result.pass) process.exit(0);
if (!a.last) process.exit(5);
const left = [
  ...result.errorFindings.map((f) => `${f.rule} ${f.path} ${f.message}`),
  ...contrast.items.filter((x) => x.category === 'new' && !decidedContrast.includes(x.path)).map((x) => `contrast-ratio ${x.path} ${x.message}`),
  ...missing.map((m) => `missing ${m.line} ${m.text}`),
  ...violations.map((v) => `${v.kind} ${v.path}`),
  ...notReflected.map((u) => `unreflected ${u}`),
];
stop(1, `DESIGN.md の下書きが、Google の検査の道具とスクリプトの検査を通らない(${left.join('、')})。`, `${draftPath} を確かめてから、もう一度依頼する。`);
