#!/usr/bin/env node
// 目的: テスト計画書を全文読み、コードブロックの外の「## 」の行で章に区切って、章「テストケースの一覧」の確かめ方が「スキルを流して確かめる」の行と「スクリプトで確かめる」の行の番号、章「前提の状況として置くファイルとコマンド」の見出しと組、章「対象と環境」のテスト対象のスキルのフォルダ、章「合否と中断の基準」の最初に流すケース、章「シナリオテストの表」の有無を取り出し、要る章と行がないときに中止する
// 引数: "<テスト計画書のパス>" "<一時フォルダのパス>"
// 読むもの: <テスト計画書のパス>
// 書くもの: <一時フォルダのパス>/読んだテスト計画書.md(読んだ全文の写し)と <一時フォルダのパス>/読んだテスト計画書.json。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は取り出した。1 は中止(読めない、要る章がない、スキルを流して確かめる行が 0 行、最初に流すケースの行が 1 行でないか、その値がスキルを流して確かめる行の番号でない)。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FILES, stop, usage, writeJson, joinList, splitChapters, readTable } from './lib-scenarios.mjs';

const [planPath, tmp] = process.argv.slice(2);
if (!planPath || !tmp) usage('引数が足りない。node scripts/read-test-plan.mjs "<テスト計画書のパス>" "<一時フォルダのパス>" の形で実行してください。');

let text;
try { text = fs.readFileSync(planPath, 'utf8'); } catch { stop(`${planPath} を読めない。`, 'テスト計画書のパスを確かめてから、もう一度実行する。'); }
const lines = text.split('\n');
const { marked, chapters } = splitChapters(lines);
const chapter = (title) => chapters.find((c) => c.title === title);

// 要る章は 3 つ。「対象と環境」と「シナリオテストの表」は、ないときも続ける
const NEEDED = ['テストケースの一覧', '前提の状況として置くファイルとコマンド', '合否と中断の基準'];
const missing = NEEDED.filter((t) => !chapter(t));
const caseRows = chapter('テストケースの一覧') ? readTable(marked, chapter('テストケースの一覧')) : [];
const runRows = caseRows.filter((r) => r['確かめ方'] === 'スキルを流して確かめる');
if (missing.length > 0 || runRows.length === 0) {
  stop(`テスト計画書に、章 ${joinList(missing)} がないか、確かめ方が「スキルを流して確かめる」のテストケースが 0 行である。`, 'designing-skill-test-cases でテスト計画書を作り直してから、もう一度実行する。');
}

// 最初に流すケースは、章「合否と中断の基準」のコードブロックの外の「- 最初に流すケース:」の行の値
const basis = chapter('合否と中断の基準');
const firstLines = [];
for (let i = basis.start + 1; i < basis.end; i++) {
  const m = !marked[i].inCode && lines[i].match(/^- 最初に流すケース:\s*(.*)$/);
  if (m) firstLines.push(m[1].trim());
}
const runNumbers = runRows.map((r) => r['番号']);
if (firstLines.length !== 1 || !runNumbers.includes(firstLines[0])) {
  stop(`最初に流すケース ${firstLines.length === 0 ? '行がない' : firstLines.join('、')} が、1 つのスキルを流して確かめるテストケースの番号でない。`, 'designing-skill-test-cases でテスト計画書を作り直してから、もう一度実行する。');
}

// 前提の状況の見出しごとに、組(「- パス:」の行と「- 中身:」か「- 元のファイル:」の行)を集める。
// 「- 中身:」の組は、step 3-2 で全文かを見る範囲(「- 中身:」の行から、コードブロックを開く行の前まで)の行を持つ
const setup = chapter('前提の状況として置くファイルとコマンド');
const setups = [];
let cur = null;
let filePath = null;
for (let i = setup.start + 1; i < setup.end; i++) {
  if (marked[i].inCode) continue;
  const l = lines[i];
  if (l.startsWith('### ')) { cur = { 名前: l.slice(4).trim(), 組: [] }; setups.push(cur); filePath = null; continue; }
  if (!cur) continue;
  const p = l.match(/^- パス:\s*(.*)$/);
  if (p) { filePath = p[1].trim(); continue; }
  if (/^- 元のファイル:/.test(l)) { cur.組.push({ パス: filePath ?? 'なし', 種類: '元のファイル', 行: i + 1, 見る範囲: [l] }); continue; }
  if (/^- 中身:/.test(l)) {
    const seen = [];
    for (let k = i; k < setup.end && !marked[k].inCode; k++) if (lines[k].trim() !== '') seen.push({ 行: k + 1, 文: lines[k] });
    cur.組.push({ パス: filePath ?? 'なし', 種類: '中身', 行: i + 1, 見る範囲: seen });
  }
}

// テスト対象のスキルのフォルダは、章「対象と環境」の「- テスト対象のスキルのフォルダ:」の行の値。
// ホームの記号で始まる値はホームのフォルダから、絶対パスでない値は、このスクリプトを実行しているフォルダ(作業フォルダ)からのパスとして読む
let target = '行がない';
const env = chapter('対象と環境');
if (env) {
  for (let i = env.start + 1; i < env.end; i++) {
    const m = !marked[i].inCode && lines[i].match(/^- テスト対象のスキルのフォルダ:\s*(.*)$/);
    if (m) { target = m[1].trim(); break; }
  }
}
let targetSkill = '行がない';
if (target !== '行がない') {
  const abs = target.startsWith('~') ? path.join(os.homedir(), target.slice(1)) : path.resolve(process.cwd(), target);
  targetSkill = path.join(abs, 'SKILL.md').split(path.sep).join('/');
}

const scenarioChapter = chapter('シナリオテストの表');
try {
  fs.writeFileSync(path.join(tmp, FILES.original), text);
  writeJson(tmp, FILES.plan, {
    テスト計画書のパス: planPath,
    テスト対象のスキルのフォルダ: target,
    'テスト対象のスキルの SKILL.md': targetSkill,
    スキルを流して確かめる行: runRows.map((r) => ({
      番号: r['番号'], phase: r['phase'], 前提の状況: r['前提の状況'], 依頼の文: r['依頼の文'], 回答: r['回答'], 実行の回数: r['実行の回数'], 期待する結果: r['期待する結果'],
    })),
    スクリプトで確かめる行の番号: caseRows.filter((r) => r['確かめ方'] === 'スクリプトで確かめる').map((r) => r['番号']),
    前提の状況: setups,
    最初に流すケース: firstLines[0],
    シナリオテストの表の章: scenarioChapter ? 'ある' : 'ない',
  });
} catch { stop(`${tmp} に書けない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。'); }
