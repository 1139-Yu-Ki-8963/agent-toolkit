#!/usr/bin/env node
// 目的: スキルのフォルダが規約の木の図にあるファイルとフォルダだけを持つか、references/ のファイルが外に出してよい理由と章と主題の名前とリンクの決まりに当たり、使用するリファレンスの表が決まった列と値を持ち、列「章」が見出しと合うか、SKILL.md の相対パスのリンクの先があるか、step が AI に assets/ を読ませていないか、ファイルを出すスキルが見本を作るコマンドの行を 1 つ持つかを確かめる。
// 引数: "<対象のスキルのフォルダ>/SKILL.md"
// 読むもの: <SKILL.md のパス>、そのフォルダの下のファイルとフォルダの一覧、references/ の .md、.tools/.gitignore。list-target-files.mjs(作業のフォルダの成果物の一覧だけを使う)。generate-guide.mjs(check-guide.mjs と同じ探し方で探し、見本を作るコマンドの行を読む関数だけを使う)
// 書くもの: なし(外れた箇所を、雛形の照合の表の行の形で標準出力に出す)
// 終了コード: 0 は外れなし。1 は外れあり(generate-guide.mjs が見つからないときを含む)。2 は引数の誤りか、SKILL.md を読めない
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { findGuideGenerator } from './check-guide.mjs';
import { WORK_ARTIFACTS } from './list-target-files.mjs';

const F = process.argv[2];
let text;
try {
  if (process.argv.length !== 3) throw new Error();
  text = fs.readFileSync(F, 'utf8');
} catch {
  console.error('使い方: node "<SKILL.md があるフォルダ>/scripts/check-folder-and-references.mjs" "<対象のスキルのフォルダ>/SKILL.md"。SKILL.md のパスを確かめてください。');
  process.exit(2);
}
const dir = path.dirname(F);
const lines = text.replace(/\r\n/g, '\n').split('\n');
const rows = [];
const row = (rule, where, what) => rows.push(`| スキルのフォルダ | 規約集 skill-writing-rule の規則「${rule}」 | ${where} | ${what} |`);
const FOLDER = 'スキルのフォルダの中のファイルとフォルダ';
const REASON = 'リファレンスに外に出してよい理由';
const TABLE = 'SKILL.md の使用するリファレンスの表';
const REASONS = ['全スキル共通の決まり', '委任の指示文', '読まない実行がある資料', '真似る完成例', '判断の基準と結果の形'];
const LICENSES = ['LICENSE', 'LICENSE.txt', 'LICENSE.md', 'LICENSE.rst', 'LICENCE', 'LICENCE.txt', 'COPYING', 'COPYING.txt'];
// 作業のフォルダ(output/<開始日時>/)の中のスキルのフォルダだけが持てる、段階のスキルの成果物(tests/、構成の案.md、依頼の一覧.md)。
// ui/、要件定義書.md、分割設計書.md は作業のフォルダの直下に置くもので、スキルのフォルダには置けない。
const WORK = WORK_ARTIFACTS;
const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const isDir = (p) => fs.statSync(p).isDirectory();
const list = (d) => (fs.existsSync(d) ? fs.readdirSync(d).sort(byCode) : []);
// 作業のフォルダの中のスキルのフォルダは、<作業のフォルダ>/skills/<スキルの名前>/ の形のパスにある。
const real = fs.realpathSync(dir).split(path.sep).join('/');
const inWork = /\/output\/[^/]+\/skills\/[^/]+$/.test(real);

// 直下: 木の図の SKILL.md、guide.html、references/、scripts/、assets/、.tools/ と、ライセンスと、作業のフォルダの中のスキルだけが持つもの。
const ROOT = { 'SKILL.md': 'file', 'guide.html': 'file', references: 'dir', scripts: 'dir', assets: 'dir', '.tools': 'dir' };
for (const name of list(dir)) {
  const full = path.join(dir, name);
  if (LICENSES.includes(name) && !isDir(full)) continue;
  if (inWork && WORK.includes(name)) continue;
  // 名前が . で始まるもののうち、.tools/ のほか(AI の実行環境が作るフォルダ)は、この確かめの対象の外とする。
  if (name.startsWith('.') && name !== '.tools') continue;
  if (ROOT[name] !== (isDir(full) ? 'dir' : 'file')) row(FOLDER, full, inWork ? '木の図と作業のフォルダの成果物にないファイルかフォルダがある' : '木の図にないファイルかフォルダがある(作業のフォルダの成果物は、作業のフォルダの中のスキルだけが持てる)');
}
// scripts/: 直下のファイルと tests/。tests/: 直下のファイルと、テストの見本のフォルダ(中身は見ない)。
const scriptsDir = path.join(dir, 'scripts');
if (fs.existsSync(scriptsDir)) {
  const names = list(scriptsDir).filter((n) => !n.startsWith('.'));
  if (!names.some((n) => !isDir(path.join(scriptsDir, n)))) row(FOLDER, scriptsDir, 'scripts/ の直下にファイルがない');
  for (const n of names) if (isDir(path.join(scriptsDir, n)) && n !== 'tests') row(FOLDER, path.join(scriptsDir, n), 'scripts/ の下に tests/ のほかのフォルダがある');
}
// assets/: 直下のファイル(型)と guide/。guide/: 直下の .html だけ。
const assetsDir = path.join(dir, 'assets');
for (const n of list(assetsDir).filter((x) => !x.startsWith('.'))) {
  const full = path.join(assetsDir, n);
  if (!isDir(full)) continue;
  if (n !== 'guide') { row(FOLDER, full, 'assets/ の下に guide/ のほかのフォルダがある'); continue; }
  for (const g of list(full).filter((x) => !x.startsWith('.'))) {
    if (isDir(path.join(full, g)) || !g.endsWith('.html')) row(FOLDER, path.join(full, g), 'assets/guide/ に .html でないファイルかフォルダがある');
  }
}
// .tools/: 直下に、「*」の 1 行だけを持つ .gitignore を持つ。
const toolsDir = path.join(dir, '.tools');
if (fs.existsSync(toolsDir)) {
  const gi = path.join(toolsDir, '.gitignore');
  if (!fs.existsSync(gi) || fs.readFileSync(gi, 'utf8').replace(/\r?\n$/, '') !== '*') row(FOLDER, toolsDir, '.tools/ の直下に「*」の 1 行だけを持つ .gitignore がない');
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
const refs = list(refDir).filter((n) => !n.startsWith('.'));
// 表は、列「パス」「章」「章の種類」「外に出す理由」と、読む場面の列を持つ。リファレンスがないときは、表の代わりに「なし」の 1 行とする。
const KINDS = ['雛形', '判定の基準', '完成例', '対応表', '委任の指示文', '全スキル共通の決まり'];
if (start >= 0) {
  let i = start + 1;
  while (i < lines.length && lines[i].trim() === '') i++;
  const first = lines[i] || '';
  if (!first.startsWith('|') && first.trim() !== 'なし') row(TABLE, `${F}:${i + 1}`, '章「## 使用するリファレンス」が、表か「なし」の 1 行を持たない');
  if (first.startsWith('|')) {
    const head = first.split('|').slice(1, -1).map((c) => c.trim());
    const need = ['パス', '章', '章の種類', '外に出す理由'].filter((h) => !head.includes(h));
    if (!head.includes('使う step') && !head.includes('読む場面')) need.push('使う step か 読む場面');
    if (need.length) row(TABLE, `${F}:${i + 1}`, `表が列「${need.join('」「')}」を持たない`);
  }
  for (const r of table) if ('章の種類' in r && !KINDS.includes(r['章の種類'])) row(TABLE, `${F}:${r.line}`, `列「章の種類」の値「${r['章の種類']}」が、雛形の決まった値の一覧の値でない`);
}
// 主題の名前に使わない語(数字だけの名前を含む)。
const BAD_THEME = ['資料', 'メモ', 'その他', '一時', '手順', '一覧', 'まとめ'];
// SKILL.md の相対パスのリンクの先は、同じスキルの references/ か scripts/ の下のファイル(README.md を除く)とする。
const LINK = /\[[^\]]*\]\(([^)\s]+)\)/g;
const isRel = (t) => !/^[a-z]+:|^#|^\//i.test(t);
lines.forEach((l, i) => {
  for (const m of l.matchAll(LINK)) {
    const t = m[1].split('#')[0];
    if (!isRel(t) || !t) continue;
    if (!/^(references|scripts)\//.test(t) || /(^|\/)README\.md$/i.test(t) || !fs.existsSync(path.join(dir, t))) row('SKILL.md から 1 段で届くリファレンス', `${F}:${i + 1}`, `相対パスのリンクの先「${t}」が、同じスキルの references/ か scripts/ の下にあるファイルでない`);
  }
});
for (const name of refs) {
  const rel = `references/${name}`;
  const full = path.join(refDir, name);
  if (isDir(full) || !name.endsWith('.md')) { row(REASON, full, 'references/ に .md でないファイルかフォルダがある'); continue; }
  const mine = table.filter((r) => (r['パス'] || '').replace(/`/g, '') === rel);
  if (!mine.length) { row(REASON, full, '使用するリファレンスの表に、このファイルの行がない'); continue; }
  const reasons = [...new Set(mine.map((r) => r['外に出す理由'] || ''))];
  const where = `${F}:${mine[0].line}`;
  const body = fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n');
  // 列「章」の値は、そのリファレンスの「## 」の見出しの 1 つと同じ名前とする(ファイル全体を読む行を除く)。
  const headings = body.split('\n').filter((l) => l.startsWith('## ')).map((l) => l.slice(3).trim());
  const RULE81 = 'リファレンスの章と主題の名前';
  const stem = name.replace(/\.md$/, '');
  if (BAD_THEME.includes(stem) || /^[0-9]+$/.test(stem)) row(RULE81, full, `主題の名前「${stem}」が、使わない名前(${BAD_THEME.join('、')}、数字だけ)に当たる`);
  if (!headings.length) row(RULE81, full, '「## 」の章がない');
  if (headings.some((h) => h.includes('目次'))) row(RULE81, full, '目次の章がある');
  body.split('\n').forEach((l, i) => {
    for (const m of l.matchAll(LINK)) {
      const t = m[1].split('#')[0];
      if (t && isRel(t) && t !== '../SKILL.md') row('SKILL.md から 1 段で届くリファレンス', `${full}:${i + 1}`, `リファレンスの相対パスのリンクの先「${t}」が ../SKILL.md でない`);
    }
  });
  if (mine.some((r) => r['章'] === 'なし(ファイル全体)') && mine.length > 1) row(TABLE, `${F}:${mine[0].line}`, '章が「なし(ファイル全体)」の行を持つファイルが、章ごとの行も持つ');
  for (const r of mine) {
    const ch = r['章'] || '';
    if (ch !== 'なし(ファイル全体)' && !headings.includes(ch)) row(TABLE, `${F}:${r.line}`, `列「章」の値「${ch}」が、${rel} の「## 」の見出しにない`);
  }
  if (reasons.length !== 1) { row(REASON, where, `同じファイルの行の外に出す理由が 1 つでない(${reasons.join('、')})`); continue; }
  const reason = reasons[0];
  if (!REASONS.includes(reason)) { row(REASON, where, `外に出す理由が ${REASONS.length} つの値のどれでもない(${reason || '列「外に出す理由」がない'})`); continue; }
  if ((reason === '全スキル共通の決まり') !== (name === '全スキル共通の決まり.md')) row(REASON, where, '外に出す理由「全スキル共通の決まり」と、ファイル references/全スキル共通の決まり.md が対応しない');
  if (reason === '委任の指示文' && mine.some((r) => r['章の種類'] !== '委任の指示文')) row(REASON, where, '外に出す理由が「委任の指示文」なのに、章の種類が「委任の指示文」でない行がある');
  if (reason === '判断の基準と結果の形' && mine.some((r) => !['判定の基準', '雛形'].includes(r['章の種類']))) row(REASON, where, '外に出す理由が「判断の基準と結果の形」なのに、章の種類が「判定の基準」か「雛形」でない行がある');
  const step = (r) => r['使う step'] ?? r['読む場面'] ?? '';
  if (reason === '読まない実行がある資料' || reason === '真似る完成例') {
    const n = body.replace(/\n$/, '').split('\n').length;
    if (n < 100) row(REASON, where, `外に出す理由が「${reason}」なのに、行の数が 100 より少ない(${n} 行)`);
  }
  // 「読まない実行がある資料」は、使う step の値が「すべて」でないリファレンスとする。
  if (reason === '読まない実行がある資料' && mine.some((r) => step(r) === 'すべて')) row(REASON, where, '外に出す理由が「読まない実行がある資料」なのに、使う step が「すべて」の行がある');
  if (!mine.some((r) => step(r) && step(r) !== 'なし')) row(REASON, where, 'どの step からも読まれていない(使う step が空か「なし」)');
}

// phase の章の中で、手順の文の形で assets/ のファイルを AI に読ませる文を探す。
// 当てる形は「<assets/ のパス> を、ファイルを読むツールで全文読む。」「<assets/ のパス> を読み、…」の形とし、
// 「読まない」「読ませない」の否定の文と、スクリプトが読む文は外す。
const READ = /assets\/[^。]*?を、?(?:ファイルを読むツールで)?(?:全文)?読(?:む(?:。|$)|み、)/;
let inPhase = false;
let fence = '';
lines.forEach((l, i) => {
  if (!fence && /^`{3,}/.test(l)) { fence = l.match(/^`+/)[0]; return; }
  if (fence) { if (l === fence) fence = ''; return; }
  if (/^## /.test(l)) inPhase = /^## phase /.test(l);
  if (!inPhase || !l.includes('assets/')) return;
  for (const s of l.split(/(?<=。)/)) {
    if (!s.includes('assets/') || /読ま(?:ない|せない)/.test(s) || /スクリプトが|scripts\/\S+ が/.test(s)) continue;
    if (READ.test(s)) { row(FOLDER, `${F}:${i + 1}`, 'step が、AI に assets/ のファイルを読ませている'); break; }
  }
});

// 最終出力の表に「ファイル」か「フォルダ」の行(ツールのフォルダの行を除く)を持つスキルは、見本を作るコマンドの行を 1 つ持つ。
// 行の読み方は generate-guide.mjs の findSampleCommand と同じにし、案内が見本の章を出せる行だけを通す。
const finalStart = lines.findIndex((l) => l.trim() === '### 最終出力');
let writesFiles = false;
for (let i = finalStart + 1; finalStart >= 0 && i < lines.length && !lines[i].startsWith('#'); i++) {
  const cells = lines[i].split('|').slice(1, -1).map((c) => c.trim());
  if ((cells[1] === 'ファイル' || cells[1] === 'フォルダ') && cells[0] !== 'ツールのフォルダ') writesFiles = true;
}
const SAMPLE_RULE = 'guide.html と見本を作るコマンド';
const gen = findGuideGenerator();
const findSampleCommand = gen ? (await import(pathToFileURL(gen).href)).findSampleCommand : null;
if (typeof findSampleCommand !== 'function') {
  if (writesFiles || lines.some((l) => l.startsWith('見本を作るコマンド:'))) row(SAMPLE_RULE, F, '見本を作るコマンドの行を確かめられない(案内を作るスクリプトか、その関数 findSampleCommand が見つからない)');
} else {
  const r = findSampleCommand(text);
  if (!r.ok) row(SAMPLE_RULE, F, `見本を作るコマンドの行が決まった形でない(${r.reason})`);
  else if (writesFiles && r.line === null) row(SAMPLE_RULE, F, '最終出力にファイルかフォルダがあるのに、「見本を作るコマンド: `node scripts/<名前> "<見本のフォルダ>"`」の行がない');
}

for (const r of rows) console.log(r);
process.exit(rows.length ? 1 : 0);
