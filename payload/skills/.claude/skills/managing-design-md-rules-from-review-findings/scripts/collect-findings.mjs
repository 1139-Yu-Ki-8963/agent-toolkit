#!/usr/bin/env node
// 目的: 3 つの出どころ(DESIGN.md との突き合わせの指摘の一覧、lint の検査、外部の検査の指摘)の指摘を、回に正規化して、記録の置き場の指摘の回の記録.json に追記する
// 引数: "<プロジェクトのフォルダ>" "<記録の置き場>" [--ui "<結果のフォルダ>"]... [--ui-root "<結果の置き場>"]... [--lint] [--external "<外部の検査の指摘.json>"]... [--除く <回の識別>]...
// 読むもの: 結果のフォルダの指摘の一覧.json(--ui-root は、結果の置き場の直下の、名前が <YYYY-MM-DD-HHMM> で指摘の一覧.json を持つフォルダをすべて読む)、プロジェクトの DESIGN.md と画面のファイル、.design-md-lint/check-file.mjs(--lint のとき)、外部の検査の指摘.json、記録の置き場の指摘の回の記録.json
// 書くもの: <記録の置き場>/指摘の回の記録.json(追記だけ。回の識別が既にある回は書かない)。標準出力に追加した回と既にあった回の JSON
// 終了コード: 0 は書いたか、追加する回がなかった。1 は入力の形かつながりの外れ(形、DESIGN.md にない規則の番号、今のファイルにない引用)。2 は引数の誤りか、読めないファイル、lint の仕組みがない
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fileQuote } from './fingerprint.mjs';
import { StopError, guardLinks, guardShape, main, nowStamp, norm, parseArgs, readJson, readShaped, sha256, writeJson } from './common.mjs';

const UI = 'checking-ui-against-design-md';
const SCREEN_EXTS = new Set(['css', 'scss', 'html', 'htm', 'jsx', 'tsx']);

// 引用が、ファイルの startLine から endLine の行にあるかを確かめる。ないときは理由の文を返す
function quoteProblem(projectDir, file, startLine, endLine, quote) {
  const abs = path.resolve(projectDir, file);
  let lines;
  try { lines = fs.readFileSync(abs, 'utf8').split('\n'); } catch { return `${file} を読めない`; }
  const slice = lines.slice(startLine - 1, endLine ?? startLine).join('\n');
  return norm(slice).includes(norm(quote)) ? null : `${file}:${startLine} に引用「${norm(quote).slice(0, 30)}」がない`;
}

// 規則の識別と日時の決め方は、出どころごとに違う。ここでは 1 件の回の記録の形にそろえる
function fromUi(folder, projectDir, exclude) {
  const base = path.basename(folder.replace(/\/$/, ''));
  // 結果のフォルダの名前 <YYYY-MM-DD-HHMM> を、回の日時にするために分ける
  const m = base.match(/^(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})$/);
  if (!m) throw new StopError(2, `結果のフォルダの名前 ${base} が <YYYY-MM-DD-HHMM> の形でない`, '結果のフォルダを、名前が日時の形のフォルダにする');
  const file = path.join(folder, '指摘の一覧.json');
  const sarif = readJson(file, '指摘の一覧');
  const id = `ui-${sha256(fs.readFileSync(file, 'utf8')).slice(0, 16)}`;
  // --除く で外した回は、形とつながりと引用を確かめずに飛ばす
  if (exclude.includes(id)) return null;
  guardShape('指摘の一覧', file);
  guardLinks('指摘の一覧', file, projectDir);
  const run = sarif.runs[0];
  const ruleText = new Map(run.tool.driver.rules.map((r) => [r.id, r.fullDescription.text]));
  const problems = [];
  const findings = [];
  for (const r of run.results) {
    const p = r.properties;
    // 前の回の写し(なくなった)と、直さないと決めた箇所は、今回の繰り返しに数えない
    if (p['前の回との比較'] === 'なくなった' || p['直さない記録との照合'] === '直さないと決めた') continue;
    const loc = r.locations?.[0]?.physicalLocation;
    const fileName = loc?.artifactLocation.uri ?? null;
    const start = loc?.region.startLine ?? null;
    const quote = loc?.region.snippet.text ?? null;
    // 行を持たない指摘の snippet は、引用の代わりの文(ファイルのパスか URL と場所)のことがある。回の記録の引用は、規則の「違反の例」になるので、行を持つ指摘の引用だけを残す
    let real = start !== null;
    if (fileName && start && quote && p.kind !== 'insert') {
      const bad = quoteProblem(projectDir, fileName, start, loc.region.endLine ?? start, quote);
      // 推し量ったファイルの画面の指摘は、突き合わせの側が引用を確かめずに書くので、合わなくても止めず、行と引用を空にして残す
      if (bad && p['画面']?.file_guessed === true) real = false;
      else if (bad) problems.push(`指摘 ${p.number}: ${bad}`);
    }
    // 引用のないコードの指摘は、引用の代わりの文が同じファイルで同じになる。別の行の指摘を 1 箇所と数えないように、突き合わせの側がファイルと行から作った指紋の値を識別に使う。前の版は、この指紋も fileQuote/v1 の名前で書くので、名前でなく、行を持たないことで見分ける
    const byLine = fileName && start === null && p['画面'] === undefined ? Object.values(r.partialFingerprints)[0].split(':')[1] : null;
    findings.push({
      識別: byLine ? `fileQuote/v1:${byLine}` : fileQuote(fileName ?? r.ruleId, quote ?? r.message.text), 番号: '', 単位: r.ruleId, 規則の文: ruleText.get(r.ruleId),
      重さ: p['重さ'], ファイル: fileName, 行: real ? start : null, 引用: real ? quote : null, 画面の指摘: p['画面'] !== undefined, 文: r.message.text,
    });
  }
  if (problems.length) throw new StopError(1, `${base} の指摘の一覧が、今のファイルと合わない:\n${problems.join('\n')}`, `その回を --除く ${id} で外して実行し直す`);
  return { 回の識別: id, 出どころ: UI, 日時: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`, 元のファイル: path.relative(projectDir, file), 指摘: findings };
}

// lint のメッセージの、値(引用符の中、色の値、数値と単位)を <値> にして、繰り返しを数える単位にする
export function lintUnit(message) {
  return message.replace(/"[^"]*"/g, '"<値>"').replace(/#[0-9a-fA-F]{3,8}\b/g, '<値>').replace(/\b\d+(\.\d+)?(px|rem|em|%)?/g, '<値>').trim();
}

function screenFiles(projectDir) {
  let names;
  try { names = execFileSync('git', ['-C', projectDir, 'ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean); } catch {
    names = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (['node_modules', '.git', '.design-md-lint'].includes(e.name)) continue;
        if (e.isDirectory()) walk(path.join(dir, e.name)); else names.push(path.relative(projectDir, path.join(dir, e.name)));
      }
    };
    walk(projectDir);
  }
  return names.filter((n) => SCREEN_EXTS.has(path.extname(n).slice(1).toLowerCase()) && !n.split('/').includes('node_modules') && !n.startsWith('.design-md-lint/')).sort();
}

function fromLint(projectDir) {
  const checker = path.join(projectDir, '.design-md-lint', 'check-file.mjs');
  if (!fs.existsSync(checker)) throw new StopError(2, `${checker} がない。lint の仕組みが入っていない`, 'スキル setting-up-design-md-lint-hook を流して lint を入れてから、もう一度実行する');
  const findings = [];
  const raw = [];
  for (const rel of screenFiles(projectDir)) {
    const abs = path.join(projectDir, rel);
    const r = spawnSync(process.execPath, [checker], { input: JSON.stringify({ tool_input: { file_path: abs }, cwd: projectDir }), encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir } });
    if (r.status === 1) throw new StopError(2, `lint を動かせなかった(${rel}): ${r.stderr.trim().slice(0, 200)}`, 'lint のパッケージを入れ直してから、もう一度実行する');
    for (const line of r.stderr.split('\n')) {
      // hook の検査が出す「- <パス>:<行>:<列> <メッセージ>」の行を、パスと位置とメッセージに分ける
      const m = line.match(/^- (.+?):(\d+):(\d+) (.+)$/);
      if (!m) continue;
      const lineNo = Number(m[2]);
      const text = (fs.readFileSync(abs, 'utf8').split('\n')[lineNo - 1] ?? '').trim();
      raw.push(`${m[1]}:${m[2]}:${m[3]} ${m[4]}`);
      findings.push({
        識別: fileQuote(m[1], text || m[4]), 番号: '', 単位: `lint:${lintUnit(m[4])}`, 規則の文: lintUnit(m[4]), 重さ: '直す',
        ファイル: m[1], 行: lineNo, 引用: text || null, 画面の指摘: false, 文: m[4],
      });
    }
  }
  raw.sort();
  return { 回の識別: `lint-${sha256(raw.join('\n')).slice(0, 16)}`, 出どころ: 'lint', 日時: nowStamp(), 元のファイル: null, 指摘: findings };
}

function fromExternal(file, projectDir, exclude) {
  const data = readJson(file, '外部の検査の指摘');
  const id = `${data.出どころ === 'axe-core' ? 'axe' : 'vrt'}-${sha256(fs.readFileSync(file, 'utf8')).slice(0, 16)}`;
  if (exclude.includes(id)) return null;
  guardShape('外部の検査の指摘', file);
  const problems = [];
  const findings = data.指摘.map((f) => {
    if (f.ファイル && f.行 && f.引用) {
      const bad = quoteProblem(projectDir, f.ファイル, f.行, f.行, f.引用);
      if (bad) problems.push(bad);
    }
    return {
      識別: fileQuote(f.ファイル ?? f.単位, f.引用 ?? f.文), 番号: '', 単位: f.単位, 規則の文: f.規則の文, 重さ: f.重さ,
      ファイル: f.ファイル, 行: f.行, 引用: f.引用, 画面の指摘: f.画面の指摘, 文: f.文,
    };
  });
  if (problems.length) throw new StopError(1, `${file} の指摘が、今のファイルと合わない:\n${problems.join('\n')}`, `その回を --除く ${id} で外して実行し直す`);
  return { 回の識別: id, 出どころ: data.出どころ, 日時: data.日時, 元のファイル: path.relative(projectDir, file), 指摘: findings };
}

// 結果の置き場の直下から、名前が <YYYY-MM-DD-HHMM> で、指摘の一覧.json を持つフォルダを、名前の順に集める。見つからないときは 0 件
export function uiFoldersIn(root) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).filter((n) => /^\d{4}-\d{2}-\d{2}-\d{4}$/.test(n) && fs.existsSync(path.join(root, n, '指摘の一覧.json'))).sort().map((n) => path.join(root, n));
}

export function collect(projectDir, recordDir, opts) {
  const uiFolders = [...(opts.ui ?? []), ...(opts.uiRoot ?? []).flatMap(uiFoldersIn)];
  if (!uiFolders.length && !opts.lint && !(opts.external ?? []).length) throw new StopError(2, '取り込む出どころが 0 件(結果の置き場に指摘の一覧.json を持つフォルダがない)', '--ui か --ui-root か --lint か --external に、指摘がある出どころを渡す');
  const exclude = opts.除く ?? [];
  const runs = [
    ...uiFolders.map((f) => fromUi(f, projectDir, exclude)),
    ...(opts.lint ? [fromLint(projectDir)] : []),
    ...(opts.external ?? []).map((f) => fromExternal(f, projectDir, exclude)),
  ].filter((r) => r !== null && !exclude.includes(r.回の識別));
  const recordPath = path.join(recordDir, '指摘の回の記録.json');
  const record = fs.existsSync(recordPath) ? readShaped('指摘の回の記録', recordPath, '指摘の回の記録') : { 回: [] };
  const have = new Set(record.回.map((r) => r.回の識別));
  const added = [];
  const existing = [];
  for (const r of runs) {
    if (have.has(r.回の識別)) { existing.push(r.回の識別); continue; }
    // 番号は、回の中の通し番号。同じ識別の指摘が回の中に 2 件以上あっても、番号で見分ける
    r.指摘.forEach((f, i) => { f.番号 = `F${String(i + 1).padStart(3, '0')}`; });
    record.回.push(r);
    have.add(r.回の識別);
    added.push(r.回の識別);
  }
  // 日時の順、同じ日時は回の識別の順に並べ、取り込む順に依らず同じ並びにする
  record.回.sort((a, b) => (a.日時 < b.日時 ? -1 : a.日時 > b.日時 ? 1 : a.回の識別 < b.回の識別 ? -1 : 1));
  if (added.length) {
    writeJson(recordPath, record);
    guardShape('指摘の回の記録', recordPath);
  }
  return { 追加した回: added, 既にあった回: existing };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(() => {
    const { positional, named } = parseArgs(process.argv.slice(2), ['lint']);
    if (positional.length !== 2) throw new StopError(2, '引数が足りない', 'node collect-findings.mjs "<プロジェクトのフォルダ>" "<記録の置き場>" [--ui <結果のフォルダ>] [--lint] [--external <ファイル>] の形で実行する');
    if (!named.ui && !named['ui-root'] && !named.lint && !named.external) throw new StopError(2, '出どころの指定がない', '--ui、--ui-root、--lint、--external のどれかを 1 つ以上付ける');
    const result = collect(path.resolve(positional[0]), path.resolve(positional[1]), { ui: named.ui?.map((f) => path.resolve(f)), uiRoot: named['ui-root']?.map((f) => path.resolve(f)), lint: named.lint, external: named.external?.map((f) => path.resolve(f)), 除く: named['除く'] });
    console.log(JSON.stringify(result));
  });
}
