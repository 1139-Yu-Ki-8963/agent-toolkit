#!/usr/bin/env node
// 目的: スキルのフォルダが決まったファイルとフォルダだけを持つか、references/ のファイルが外に出してよい理由に当たるか、step が AI に assets/ を読ませていないか、ファイルを出すスキルが見本を作るコマンドの行を持つかを確かめる。
// 引数: "<対象のスキルのフォルダ>/SKILL.md"
// 読むもの: <SKILL.md のパス>、そのフォルダの直下と references/ のファイルの一覧と、references/ の .md の行の数
// 書くもの: なし(外れた箇所を、雛形の照合の表の行の形で標準出力に出す)
// 終了コード: 0 は外れなし。1 は外れあり。2 は引数の誤りか、SKILL.md を読めない
import fs from 'node:fs';
import path from 'node:path';

const F = process.argv[2];
let text;
try {
  if (process.argv.length !== 3) throw new Error();
  text = fs.readFileSync(F, 'utf8');
} catch {
  console.error(`使い方: node ${process.argv[1]} "<対象のスキルのフォルダ>/SKILL.md"。SKILL.md のパスを確かめてください。`);
  process.exit(2);
}
const dir = path.dirname(F);
const lines = text.replace(/\r\n/g, '\n').split('\n');
const rows = [];
const row = (rule, where, what) => rows.push(`| スキルのフォルダ | 規約集 skill-writing-rule の規則「${rule}」 | ${where} | ${what} |`);
const FOLDER = 'スキルのフォルダの中のファイルとフォルダ';
const REASON = 'リファレンスに外に出してよい理由';
const REASONS = ['全スキル共通の決まり', '委任の指示文', '読まない実行がある資料', '真似る完成例'];
const LICENSES = ['LICENSE', 'LICENSE.txt', 'LICENSE.md', 'LICENSE.rst', 'LICENCE', 'LICENCE.txt', 'COPYING', 'COPYING.txt'];
// 作業のフォルダの中のスキルが並べて持つ、段階のスキルの成果物。SKILL.md の step 3-3 で照合の対象から外すものと同じ。
const WORK = ['tests', 'ui', '要件定義書.md', '分割設計書.md', '構成の案.md', '依頼の一覧.md'];
const ALLOWED = { 'SKILL.md': 'file', 'guide.html': 'file', references: 'dir', scripts: 'dir', assets: 'dir' };
const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// 名前が . で始まるもの(.tools/ と、AI の実行環境が作るフォルダ)は、この確かめの対象の外とする。
for (const name of fs.readdirSync(dir).sort(byCode)) {
  if (name.startsWith('.') || WORK.includes(name) || LICENSES.includes(name)) continue;
  const isDir = fs.statSync(path.join(dir, name)).isDirectory();
  if (ALLOWED[name] !== (isDir ? 'dir' : 'file')) row(FOLDER, path.join(dir, name), 'SKILL.md、guide.html、references/、scripts/、assets/、.tools/ のほかのファイルかフォルダがある');
}

// 使用するリファレンスの表を、見出しの行の列の名前で読む。
const start = lines.findIndex((l) => l.trim() === '## 使用するリファレンス');
const table = [];
if (start >= 0) {
  let head = null;
  for (let i = start + 1; i < lines.length && !lines[i].startsWith('## '); i++) {
    if (!lines[i].startsWith('|')) continue;
    const cells = lines[i].split('|').slice(1, -1).map((c) => c.trim());
    if (!head) { head = cells; continue; }
    if (/^-+$/.test(cells[0])) continue;
    table.push({ line: i + 1, ...Object.fromEntries(head.map((h, k) => [h, cells[k] ?? ''])) });
  }
}
const refDir = path.join(dir, 'references');
const refs = fs.existsSync(refDir) ? fs.readdirSync(refDir).filter((n) => !n.startsWith('.')).sort(byCode) : [];
for (const name of refs) {
  const rel = `references/${name}`;
  const full = path.join(refDir, name);
  if (fs.statSync(full).isDirectory() || !name.endsWith('.md')) { row(REASON, full, 'references/ に .md でないファイルかフォルダがある'); continue; }
  const mine = table.filter((r) => (r['パス'] || '').replace(/`/g, '') === rel);
  if (!mine.length) { row(REASON, full, '使用するリファレンスの表に、このファイルの行がない'); continue; }
  const reasons = [...new Set(mine.map((r) => r['外に出す理由'] || ''))];
  const where = `${F}:${mine[0].line}`;
  if (reasons.length !== 1) { row(REASON, where, `同じファイルの行の外に出す理由が 1 つでない(${reasons.join('、')})`); continue; }
  const reason = reasons[0];
  if (!REASONS.includes(reason)) { row(REASON, where, `外に出す理由が 4 つの値のどれでもない(${reason || '列「外に出す理由」がない'})`); continue; }
  if ((reason === '全スキル共通の決まり') !== (name === '全スキル共通の決まり.md')) row(REASON, where, '外に出す理由「全スキル共通の決まり」と、ファイル references/全スキル共通の決まり.md が対応しない');
  if (reason === '委任の指示文' && mine.some((r) => r['章の種類'] !== '委任の指示文')) row(REASON, where, '外に出す理由が「委任の指示文」なのに、章の種類が「委任の指示文」でない行がある');
  if (reason === '読まない実行がある資料' || reason === '真似る完成例') {
    const n = fs.readFileSync(full, 'utf8').replace(/\n$/, '').split('\n').length;
    if (n < 100) row(REASON, where, `外に出す理由が「${reason}」なのに、行の数が 100 より少ない(${n} 行)`);
  }
  const step = (r) => r['使う step'] ?? r['読む場面'] ?? '';
  if (!mine.some((r) => step(r) && step(r) !== 'なし')) row(REASON, where, 'どの step からも読まれていない(使う step が空か「なし」)');
}

// phase の章の中で、assets/ のファイルを AI に読ませる行(ファイルを読むツールか「全文読む」を持つ行)を探す。
let inPhase = false;
lines.forEach((l, i) => {
  if (/^## /.test(l)) inPhase = /^## phase /.test(l);
  if (inPhase && l.includes('assets/') && (l.includes('ファイルを読むツール') || l.includes('全文読む'))) row(FOLDER, `${F}:${i + 1}`, 'step が、AI に assets/ のファイルを読ませている');
});

// 最終出力の表に「ファイル」か「フォルダ」の行を持つスキルは、見本を作るコマンドの行を 1 つ持つ。
const finalStart = lines.findIndex((l) => l.trim() === '### 最終出力');
let writesFiles = false;
for (let i = finalStart + 1; finalStart >= 0 && i < lines.length && !lines[i].startsWith('#'); i++) {
  const cells = lines[i].split('|').slice(1, -1).map((c) => c.trim());
  if (cells[1] === 'ファイル' || cells[1] === 'フォルダ') writesFiles = true;
}
const sampleLines = lines.filter((l) => l.startsWith('見本を作るコマンド: `node scripts/') && l.includes('"<見本のフォルダ>"'));
if (writesFiles && sampleLines.length !== 1) row('guide.html と見本を作るコマンド', F, `最終出力にファイルかフォルダがあるのに、「見本を作るコマンド: \`node scripts/<名前> "<見本のフォルダ>"\`」の行が 1 つでない(${sampleLines.length} 行)`);

for (const r of rows) console.log(r);
process.exit(rows.length ? 1 : 0);
