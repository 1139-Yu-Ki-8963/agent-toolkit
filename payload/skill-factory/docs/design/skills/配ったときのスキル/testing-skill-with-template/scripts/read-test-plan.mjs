#!/usr/bin/env node
// 目的: テスト計画書を読み、6 つの章(対象と環境、テストケースの一覧、前提の状況として置くファイルとコマンド、テストの対象の一覧、合否と中断の基準、シナリオテストの表)を取り出し、流す行を決め、テスト対象のスキルの SKILL.md とスクリプトで確かめるケースのコマンドの形を確かめて、テスト計画書の内容.json に書く
// 引数: "<テスト計画書のパス>" "<流すシナリオの番号の一覧>"(語句「流すとしたすべての行」か、シナリオの番号を読点で区切った一覧) "<一時フォルダのパス>"
// 読むもの: <テスト計画書のパス>、テスト対象のスキルのフォルダの SKILL.md と scripts/tests/ の下のテストのファイル(あるかだけ)
// 書くもの: <一時フォルダのパス>/テスト計画書の内容.json(テスト計画書のパスとテスト対象のスキルのフォルダは、先頭の「~」をホームのフォルダにした形)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は中止(読めない、流す行にない番号、章がないか流す行が 0 行、SKILL.md がない、スクリプトで確かめるケースのコマンドの形が違う)。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const CHAPTERS = ['対象と環境', 'テストケースの一覧', '前提の状況として置くファイルとコマンド', 'テストの対象の一覧', '合否と中断の基準', 'シナリオテストの表'];

const stop = (reason, todo) => {
  process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${todo}\n`);
  process.exit(1);
};

// 先頭の `~` を、ホームのフォルダの絶対パスに置き換える
export const expandHome = (p) => (p === '~' || (p[0] === '~' && p[1] === '/') ? path.join(os.homedir(), p.slice(1)) : p);
// 前後を 1 組の逆引用符で囲んだ値は、囲みを外す(表のセルと行の値に、コードの書式で書くことがあるため)
export const unquote = (s) => {
  const t = String(s ?? '').trim();
  return /^`[^`]+`$/.test(t) ? t.slice(1, -1).trim() : t;
};

// 逆引用符の囲みの中の行を、見出しとして読まないために、行ごとに囲みの中かを印す
export function markFences(lines) {
  let fence = null;
  return lines.map((line) => {
    if (fence) {
      if (line.trim() === fence) fence = null;
      return { line, inFence: true };
    }
    const m = /^\s*(`{3,})/.exec(line);
    if (m) {
      fence = m[1];
      return { line, inFence: true };
    }
    return { line, inFence: false };
  });
}

// 「<level> <名前>」の見出しごとに、次の同じか浅い見出しまでの行を分ける
export function sections(lines, level) {
  const marked = markFences(lines);
  const out = new Map();
  let name = null;
  for (const { line, inFence } of marked) {
    const h = !inFence && /^(#+) (.+?)\s*$/.exec(line);
    if (h && h[1].length <= level) {
      name = h[1].length === level ? h[2] : null;
      if (name !== null && !out.has(name)) out.set(name, []);
      continue;
    }
    if (name !== null) out.get(name).push(line);
  }
  return out;
}

// 表の見出しの行の列の名前から、行ごとの { 列の名前: 値 } を作る。セルの中の `\|` は縦線の文字とする
export function readTable(lines) {
  const split = (l) => l.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim().replace(/\\\|/g, '|'));
  const start = lines.findIndex((l) => l.trim().startsWith('|'));
  if (start < 0) return [];
  const names = split(lines[start].trim());
  const rows = [];
  for (let i = start + 2; i < lines.length && lines[i].trim().startsWith('|'); i++) {
    const cells = split(lines[i].trim());
    rows.push(Object.fromEntries(names.map((n, j) => [n, cells[j] ?? ''])));
  }
  return rows;
}

// 「- 中身:」のような行の後ろの、最初の逆引用符の行から、同じ数の逆引用符だけの行までの間の行
function fencedAfter(lines, i) {
  for (let j = i + 1; j < lines.length; j++) {
    const m = /^\s*(`{3,})/.exec(lines[j]);
    if (!m) {
      if (lines[j].trim() === '') continue;
      return { text: null, next: j };
    }
    const body = [];
    for (let k = j + 1; k < lines.length; k++) {
      if (lines[k].trim() === m[1]) return { text: body.join('\n'), next: k + 1 };
      body.push(lines[k]);
    }
    return { text: body.join('\n'), next: lines.length };
  }
  return { text: null, next: lines.length };
}

// 前提の状況の見出し 1 つの行から、状態、コマンド、置くファイルを取り出す
export function readSituation(lines) {
  const s = { 状態: [], コマンド: [], ファイル: [] };
  let file = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let m;
    if ((m = /^- 状態: (ない|読めない|ある): (.+)$/.exec(l))) s.状態.push({ 状態: m[1], パス: unquote(m[2]) });
    else if ((m = /^- コマンド: (.+)$/.exec(l))) s.コマンド.push(unquote(m[1]));
    else if ((m = /^- パス: (.+)$/.exec(l))) { file = { パス: unquote(m[1]), 置き換え: [] }; s.ファイル.push(file); }
    else if (file && /^- 中身:/.test(l)) { const f = fencedAfter(lines, i); file.中身 = f.text ?? ''; i = f.next - 1; }
    else if (file && (m = /^- 元のファイル: (.+)$/.exec(l))) file.元のファイル = unquote(m[1]);
    else if (file && /^- 変える前の文:/.test(l)) { const f = fencedAfter(lines, i); file.置き換え.push({ 前: f.text ?? '', 後: null }); i = f.next - 1; }
    else if (file && /^- 変えた後の文:/.test(l)) {
      const f = fencedAfter(lines, i);
      const last = file.置き換え[file.置き換え.length - 1];
      if (last && last.後 === null) last.後 = f.text ?? '';
      i = f.next - 1;
    }
  }
  return s;
}

const num = (s) => (/^\d+$/.test(String(s)) ? Number(s) : Infinity);
export const byCase = (a, b) => num(a) - num(b) || String(a).localeCompare(String(b));

function main(argv) {
  const [planPath, wanted, tmp] = argv;
  if (!planPath || !wanted || !tmp || !fs.existsSync(tmp)) {
    process.stderr.write('呼び出しの誤り: node scripts/read-test-plan.mjs "<テスト計画書のパス>" "<流すシナリオの番号の一覧>" "<一時フォルダのパス>" の形で、ある一時フォルダを渡して実行してください。\n');
    return 2;
  }
  let text;
  try {
    text = fs.readFileSync(expandHome(planPath), 'utf8');
  } catch {
    stop(`${planPath} を読めない。`, 'テスト計画書のパスを確かめてから、もう一度実行する。');
  }
  const lines = text.split(/\r?\n/);
  const chapters = sections(lines, 2);
  const target = (chapters.get('対象と環境') ?? []).map((l) => /^- テスト対象のスキルのフォルダ: (.+)$/.exec(l)).find(Boolean);
  const got = new Set(CHAPTERS.filter((c) => chapters.has(c) && (c !== '対象と環境' || target)));
  const scenarios = readTable(chapters.get('シナリオテストの表') ?? []);

  // 流す行は、「流すか」が「流す」の行を、「流す順」の小さい行から並べる
  let runRows = scenarios.filter((r) => r['流すか'] === '流す').sort((a, b) => num(a['流す順']) - num(b['流す順']));
  if (wanted !== '流すとしたすべての行') {
    const ids = wanted.split(/[、,\s]+/).filter(Boolean);
    const known = new Set(runRows.map((r) => r['シナリオの番号']));
    const missing = ids.filter((id) => !known.has(id));
    if (missing.length > 0) stop(`流すシナリオの番号 ${missing.join('、')} が、テスト計画書のシナリオテストの表の「流す」の行にない。`, 'シナリオテストの表の「シナリオの番号」と「流すか」の列を見て、流すシナリオの番号を直してから、もう一度実行する。');
    runRows = runRows.filter((r) => ids.includes(r['シナリオの番号']));
  }
  const lacking = CHAPTERS.filter((c) => !got.has(c));
  if (lacking.length > 0 || runRows.length === 0) {
    stop(`テスト計画書に、章 ${lacking.length > 0 ? lacking.join('、') : 'なし'} がないか、流すシナリオが 0 行である。`, 'テスト計画書の章と、シナリオテストの表の「流すか」の列を確かめてから、もう一度実行する。');
  }

  const skillDir = expandHome(unquote(target[1])).replace(/\/+$/, '');
  if (!fs.existsSync(path.join(skillDir, 'SKILL.md'))) {
    stop(`${skillDir}/SKILL.md がない。`, 'テスト計画書の「対象と環境」の章のフォルダを確かめてから、もう一度実行する。');
  }

  const cases = readTable(chapters.get('テストケースの一覧'));
  const scriptCases = [];
  const badForm = [];
  for (const c of cases.filter((r) => r['確かめ方'] === 'スクリプトで確かめる').sort((a, b) => byCase(a['番号'], b['番号']))) {
    const command = unquote(c['依頼の文']);
    if (command.startsWith('scripts/tests/')) {
      const file = path.join(skillDir, command);
      // テストのファイルがない行は、実行せずに「判定できない」とする
      scriptCases.push(fs.existsSync(file) ? { ケース: c['番号'], コマンド: `node "${file}"`, 根拠: null } : { ケース: c['番号'], コマンド: null, 根拠: 'テストのファイルがない' });
    } else if (command.startsWith('node ')) {
      scriptCases.push({ ケース: c['番号'], コマンド: command, 根拠: null });
    } else badForm.push(c['番号']);
  }
  if (badForm.length > 0) {
    stop(`テスト計画書のテストケースの一覧の確かめ方が「スクリプトで確かめる」の行 ${badForm.join('、')} の依頼の文が、\`node \` で始まるコマンドでも \`scripts/tests/\` で始まるパスでもなく、規約集 skill-template-rule の規則「テストケースは確かめ方を 1 つ持つ」のスクリプトで確かめるテストケースのコマンドと合わない。`, 'designing-skill-test-cases でテスト計画書を作り直してから、もう一度実行する。');
  }

  const situations = {};
  for (const [name, body] of sections(chapters.get('前提の状況として置くファイルとコマンド'), 3)) situations[name] = readSituation(body);
  const stopLine = (chapters.get('合否と中断の基準') ?? []).map((l) => /^- 中断する step の番号: (.+)$/.exec(l)).find(Boolean);
  const stopSteps = stopLine ? stopLine[1].split(/[、,\s]+/).map((s) => s.replace(/^step/, '').trim()).filter((s) => /^\d+-\d+$/.test(s)) : [];

  const content = {
    テスト計画書のパス: expandHome(planPath),
    テスト対象のスキルのフォルダ: skillDir,
    テスト対象のスキルの名前: path.basename(skillDir),
    テストケースの一覧: cases,
    テストの対象の一覧: readTable(chapters.get('テストの対象の一覧')),
    シナリオテストの表: scenarios,
    流す行: runRows,
    前提の状況: situations,
    '中断する step の番号': stopSteps,
    スクリプトで確かめるケース: scriptCases,
  };
  fs.writeFileSync(path.join(tmp, 'テスト計画書の内容.json'), JSON.stringify(content, null, 2) + '\n');
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
