#!/usr/bin/env node
// 目的: スキルのフォルダが規約の木の図にあるファイルとフォルダ(assets/guide/構成.md と assets/手順の進め方/ を含む。samples/ は直下に .txt か .html のファイルだけを持つ)だけを持つか、references/ のファイルが外に出してよい理由と章と主題の名前とリンクの決まりに当たり、使用するリファレンス(SKILL.md か assets/guide/構成.md の一方)の表が決まった列と値を持ち、列「章」が見出しと合うか、100 行を超える references/ と assets/ の .md が決まった形の目次を持つか、SKILL.md の相対パスのリンクの先があるか、step が AI に assets/ を読ませていないか、ファイルを出すスキルが見本を作るコマンドの行を SKILL.md か構成.md に 1 つ持つか、必ず出すチャットの成果物の行ごとに見本があるかを確かめる。
// 引数: "<対象のスキルのフォルダ>/SKILL.md"
// 読むもの: <SKILL.md のパス>、そのフォルダの下のファイルとフォルダの一覧、references/ と assets/ の .md、.tools/.gitignore。list-target-files.mjs(作業のフォルダの成果物の一覧だけを使う)。generate-guide.mjs(check-guide.mjs と同じ探し方で探し、見本を作るコマンドの行を読む関数と、見本がないチャットの行を返す関数だけを使う)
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
const LAYOUT = path.join(dir, 'assets', 'guide', '構成.md');
const layoutLines = fs.existsSync(LAYOUT) ? fs.readFileSync(LAYOUT, 'utf8').replace(/\r\n/g, '\n').split('\n') : null;
const rows = [];
const row = (rule, where, what) => rows.push(`| スキルのフォルダ | 規約集 skill-writing-rule の規則「${rule}」 | ${where} | ${what} |`);
const FOLDER = 'スキルのフォルダの中のファイルとフォルダ';
const REASON = 'リファレンスに外に出してよい理由';
const TABLE = 'SKILL.md の使用するリファレンスの表';
const RULE81 = 'リファレンスの章と主題の名前';
const REASONS = ['全スキル共通の決まり', '委任の指示文', '読まない実行がある資料', '真似る完成例', '判断の基準と結果の形'];
const LICENSES = ['LICENSE', 'LICENSE.txt', 'LICENSE.md', 'LICENSE.rst', 'LICENCE', 'LICENCE.txt', 'COPYING', 'COPYING.txt'];
const COMMON = '全スキル共通の決まり.md';
// 作業のフォルダ(output/<開始日時>/)の中のスキルのフォルダだけが持てる、段階のスキルの成果物(tests/、構成の案.md、依頼の一覧.md)。
// ui/、要件定義書.md、分割設計書.md は作業のフォルダの直下に置くもので、スキルのフォルダには置けない。
const WORK = WORK_ARTIFACTS;
const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const isDir = (p) => fs.statSync(p).isDirectory();
const list = (d) => (fs.existsSync(d) ? fs.readdirSync(d).sort(byCode) : []);
// 作業のフォルダの中のスキルのフォルダは、<作業のフォルダ>/skills/<スキルの名前>/ の形のパスにある。
const real = fs.realpathSync(dir).split(path.sep).join('/');
const inWork = /\/output\/[^/]+\/skills\/[^/]+$/.test(real);
// output/<スキルの名前>/ のスキルのフォルダは、直下に tests/ だけを持てる(hook skill-guard.js が、output/<スキルの名前>/tests/テスト計画書.md を持つスキルを守るため)。
const inOutput = /\/output\/[^/]+$/.test(real);

// 直下: 木の図の SKILL.md、guide.html、references/、scripts/、assets/、.tools/ と、ライセンスと、作業のフォルダの中のスキルだけが持つもの。
const ROOT = { 'SKILL.md': 'file', 'guide.html': 'file', samples: 'dir', references: 'dir', scripts: 'dir', assets: 'dir', '.tools': 'dir' };
for (const name of list(dir)) {
  const full = path.join(dir, name);
  if (LICENSES.includes(name) && !isDir(full)) continue;
  if (inWork && WORK.includes(name)) continue;
  if (inOutput && name === 'tests') continue;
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
// assets/: 直下のファイル(型と合格の条件.md)と guide/ と 手順の進め方/。guide/: 直下の 構成.md と 認定.json だけ。手順の進め方/: 直下の .md(流れ.md と、スクリプトが出す表示の型)だけ。
const assetsDir = path.join(dir, 'assets');
const SUB = { guide: (g) => g === '構成.md' || g === '認定.json', 手順の進め方: (g) => g.endsWith('.md') };
for (const n of list(assetsDir).filter((x) => !x.startsWith('.'))) {
  const full = path.join(assetsDir, n);
  if (!isDir(full)) continue;
  if (!SUB[n]) { row(FOLDER, full, 'assets/ の下に guide/ と 手順の進め方/ のほかのフォルダがある'); continue; }
  for (const g of list(full).filter((x) => !x.startsWith('.'))) {
    if (isDir(path.join(full, g)) || !SUB[n](g)) row(FOLDER, path.join(full, g), n === 'guide' ? 'assets/guide/ に、構成.md と 認定.json のほかのファイルかフォルダがある' : 'assets/手順の進め方/ に、.md でないファイルかフォルダがある');
  }
}
// samples/: 直下に .txt か .html のファイルだけを置く。フォルダと、ほかの拡張子のファイルは外れとする。
const samplesDir = path.join(dir, 'samples');
if (fs.existsSync(samplesDir) && isDir(samplesDir)) {
  for (const n of list(samplesDir).filter((x) => !x.startsWith('.'))) {
    const full = path.join(samplesDir, n);
    if (isDir(full) || !/\.(txt|html)$/.test(n)) row(FOLDER, full, 'samples/ の直下に、.txt と .html のファイルのほかのファイルかフォルダがある');
  }
}
// .tools/: 直下に、「*」の 1 行だけを持つ .gitignore を持つ。
const toolsDir = path.join(dir, '.tools');
if (fs.existsSync(toolsDir)) {
  const gi = path.join(toolsDir, '.gitignore');
  if (!fs.existsSync(gi) || fs.readFileSync(gi, 'utf8').replace(/\r?\n$/, '') !== '*') row(FOLDER, toolsDir, '.tools/ の直下に「*」の 1 行だけを持つ .gitignore がない');
}

// 使用するリファレンスの表は、SKILL.md か assets/guide/構成.md の一方の章「## 使用するリファレンス」にある。見出しの行の列の名前で読む。
const findSec = (ls) => (ls ? ls.findIndex((l) => l.trim() === '## 使用するリファレンス') : -1);
const sSkill = findSec(lines), sLayout = findSec(layoutLines);
if (sSkill >= 0 && sLayout >= 0) row(TABLE, `${LAYOUT}:${sLayout + 1}`, '章「## 使用するリファレンス」が、SKILL.md と assets/guide/構成.md の両方にある(一方に置く)');
if (sSkill < 0 && sLayout < 0) row(TABLE, F, '章「## 使用するリファレンス」が、SKILL.md にも assets/guide/構成.md にもない');
const [TF, TL, start] = sSkill >= 0 ? [F, lines, sSkill] : [LAYOUT, layoutLines || [], sLayout];
const table = [];
if (start >= 0) {
  let head = null;
  for (let i = start + 1; i < TL.length && !TL[i].startsWith('## '); i++) {
    if (!TL[i].startsWith('|')) continue;
    const cells = TL[i].split('|').slice(1, -1).map((c) => c.trim());
    if (!head) { head = cells; continue; }
    if (/^-+$/.test(cells[0])) continue;
    table.push({ line: i + 1, ...Object.fromEntries(head.map((h, k) => [h, cells[k] ?? ''])) });
  }
}
const refDir = path.join(dir, 'references');
const refs = list(refDir).filter((n) => !n.startsWith('.') && !/\.schema\.json$/.test(n) && !/\.つながり\.json$/.test(n));
// 表は、列「パス」「章」「章の種類」「外に出す理由」と、読む場面の列を持つ。リファレンスがないときは、表の代わりに「なし」の 1 行とする。
const KINDS = ['雛形', '判定の基準', '完成例', '対応表', '委任の指示文', '全スキル共通の決まり'];
if (start >= 0) {
  let i = start + 1;
  while (i < TL.length && TL[i].trim() === '') i++;
  const first = TL[i] || '';
  if (!first.startsWith('|') && first.trim() !== 'なし') row(TABLE, `${TF}:${i + 1}`, '章「## 使用するリファレンス」が、表か「なし」の 1 行を持たない');
  if (first.startsWith('|')) {
    const head = first.split('|').slice(1, -1).map((c) => c.trim());
    const need = ['パス', '章', '章の種類', '外に出す理由'].filter((h) => !head.includes(h));
    if (!head.includes('使う step') && !head.includes('読む場面')) need.push('使う step か 読む場面');
    if (need.length) row(TABLE, `${TF}:${i + 1}`, `表が列「${need.join('」「')}」を持たない`);
  }
  for (const r of table) if ('章の種類' in r && !KINDS.includes(r['章の種類'])) row(TABLE, `${TF}:${r.line}`, `列「章の種類」の値「${r['章の種類']}」が、雛形の決まった値の一覧の値でない`);
}

// 100 行を超える .md は、題名の次の章に「## 目次」を持ち、目次の章は、「## 目次」を除く「## 」の見出しの文を、見出しの順に「- <見出しの文>」の形で持つ。
// 100 行以下の .md の目次は任意とし、あるときだけ形を確かめる。コードブロックの中の見出しは数えない。
const checkToc = (full, body, rule) => {
  const ls = body.replace(/\n$/, '').split('\n');
  let fe = '';
  const hs = [];
  ls.forEach((s, i) => {
    if (!fe && /^`{3,}/.test(s)) { fe = s.match(/^`+/)[0]; return; }
    if (fe) { if (s === fe) fe = ''; return; }
    const m = s.match(/^(#{1,6}) (.*)$/);
    if (m) hs.push({ lv: m[1].length, t: m[2].trim(), l: i + 1 });
  });
  const t = hs.findIndex((h) => h.lv === 2 && h.t === '目次');
  if (t === -1) { if (ls.length > 100) row(rule, full, `行の数が 100 を超える(${ls.length} 行)のに、「## 目次」の章がない`); return; }
  if (t !== 1 || hs[0].lv !== 1) row(rule, `${full}:${hs[t].l}`, '「## 目次」が、題名の次の章でない');
  // 目次の行は、目次の章の「- 」で始まる行とする(雛形の全スキル共通の決まりのように、一覧のあとに文を持つ章がある)。
  // 目次の行は、「## 目次」を除くすべての「## 」の見出しの文を、見出しの順に持つ。「### 」より深い見出しの文は、並べてもよく、並べるときは見出しの順の位置に置く。
  const all = hs.filter((h, k) => k !== t && !(k === 0 && h.lv === 1));
  const endAt = t + 1 < hs.length ? hs[t + 1].l - 1 : ls.length;
  const got = ls.slice(hs[t].l, endAt).filter((s) => s.startsWith('- ')).map((s) => s.slice(2).trim());
  // 目次の行を前から 1 つずつ見出しに当て、当てる前に飛ばした見出しに「## 」があれば、その見出しが目次にない。
  let at = 0;
  let wrong = '';
  for (const g of got) {
    let x = at;
    while (x < all.length && all[x].t !== g) x++;
    if (x === all.length) { wrong = `目次「${g}」、見出し「${all[at]?.t ?? 'なし'}」`; break; }
    const skipped = all.slice(at, x).find((h) => h.lv === 2);
    if (skipped) { wrong = `目次に「${skipped.t}」がない`; break; }
    at = x + 1;
  }
  if (!wrong) { const rest = all.slice(at).find((h) => h.lv === 2); if (rest) wrong = `目次に「${rest.t}」がない`; }
  if (wrong) row(rule, `${full}:${hs[t].l}`, `目次の行が、見出しの文の並びと合わない(${wrong})`);
};
const walkMd = (d) => list(d).filter((x) => !x.startsWith('.')).flatMap((x) => { const p = path.join(d, x); return isDir(p) ? walkMd(p) : x.endsWith('.md') ? [p] : []; });
for (const p of walkMd(assetsDir)) checkToc(p, fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n'), FOLDER);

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
  const body = fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n');
  checkToc(full, body, RULE81);
  const mine = table.filter((r) => (r['パス'] || '').replace(/`/g, '') === rel);
  if (!mine.length) { row(REASON, full, '使用するリファレンスの表に、このファイルの行がない'); continue; }
  const reasons = [...new Set(mine.map((r) => r['外に出す理由'] || ''))];
  const where = `${TF}:${mine[0].line}`;
  // 列「章」の値は、そのリファレンスの「## 」の見出しの 1 つと同じ名前とする(全スキル共通の決まり.md の 1 行を除く)。
  const headings = body.split('\n').filter((l) => l.startsWith('## ')).map((l) => l.slice(3).trim());
  const stem = name.replace(/\.md$/, '');
  if (BAD_THEME.includes(stem) || /^[0-9]+$/.test(stem)) row(RULE81, full, `主題の名前「${stem}」が、使わない名前(${BAD_THEME.join('、')}、数字だけ)に当たる`);
  if (!headings.filter((h) => h !== '目次').length) row(RULE81, full, '「## 」の章がない');
  body.split('\n').forEach((l, i) => {
    for (const m of l.matchAll(LINK)) {
      const t = m[1].split('#')[0];
      if (t && isRel(t) && t !== '../SKILL.md') row('SKILL.md から 1 段で届くリファレンス', `${full}:${i + 1}`, `リファレンスの相対パスのリンクの先「${t}」が ../SKILL.md でない`);
    }
  });
  // references/全スキル共通の決まり.md は、列「章」が「なし(ファイル全体)」の 1 行だけを持つ。ほかのリファレンスの行の列「章」は、「## 」の見出しの 1 つとする。
  if (name === COMMON) {
    if (mine.length !== 1 || mine[0]['章'] !== 'なし(ファイル全体)') row(TABLE, where, `${rel} の行が、列「章」を「なし(ファイル全体)」とした 1 行だけでない`);
  } else {
    for (const r of mine) {
      const ch = r['章'] || '';
      if (ch === 'なし(ファイル全体)') row(TABLE, `${TF}:${r.line}`, `列「章」の「なし(ファイル全体)」は、${COMMON} の行だけが持つ`);
      else if (!headings.includes(ch)) row(TABLE, `${TF}:${r.line}`, `列「章」の値「${ch}」が、${rel} の「## 」の見出しにない`);
    }
  }
  if (reasons.length !== 1) { row(REASON, where, `同じファイルの行の外に出す理由が 1 つでない(${reasons.join('、')})`); continue; }
  const reason = reasons[0];
  if (!REASONS.includes(reason)) { row(REASON, where, `外に出す理由が ${REASONS.length} つの値のどれでもない(${reason || '列「外に出す理由」がない'})`); continue; }
  if ((reason === '全スキル共通の決まり') !== (name === COMMON)) row(REASON, where, '外に出す理由「全スキル共通の決まり」と、ファイル references/全スキル共通の決まり.md が対応しない');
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

// 最終出力の表に「ファイル」か「フォルダ」の行(ツールのフォルダの行を除く)を持つスキルは、見本を作るコマンドの行を、SKILL.md か assets/guide/構成.md に 1 つ持つ。
// 行の読み方は generate-guide.mjs の findSampleCommand と同じにし、案内が見本の章を出せる行だけを通す。
const finalStart = lines.findIndex((l) => l.trim() === '### 最終出力');
let writesFiles = false;
for (let i = finalStart + 1; finalStart >= 0 && i < lines.length && !lines[i].startsWith('#'); i++) {
  const cells = lines[i].split('|').slice(1, -1).map((c) => c.trim());
  if ((cells[1] === 'ファイル' || cells[1] === 'フォルダ') && cells[0] !== 'ツールのフォルダ') writesFiles = true;
}
const SAMPLE_RULE = 'guide.html と見本を作るコマンド';
const gen = findGuideGenerator();
const { findSampleCommand, chatRowsWithoutSample } = gen ? await import(pathToFileURL(gen).href) : {};
const sources = [[F, text], ...(layoutLines ? [[LAYOUT, layoutLines.join('\n')]] : [])];
if (typeof findSampleCommand !== 'function') {
  if (writesFiles || sources.some(([, t]) => t.split('\n').some((l) => l.startsWith('見本を作るコマンド:')))) row(SAMPLE_RULE, F, '見本を作るコマンドの行を確かめられない(案内を作るスクリプトか、その関数 findSampleCommand が見つからない)');
} else {
  let found = 0;
  for (const [file, t] of sources) {
    const r = findSampleCommand(t);
    if (!r.ok) row(SAMPLE_RULE, file, `見本を作るコマンドの行が決まった形でない(${r.reason})`);
    else if (r.line !== null) found++;
  }
  if (found > 1) row(SAMPLE_RULE, LAYOUT, '見本を作るコマンドの行が、SKILL.md と assets/guide/構成.md の両方にある(1 つだけにする)');
  if (writesFiles && found === 0) row(SAMPLE_RULE, F, '最終出力にファイルかフォルダがあるのに、SKILL.md にも assets/guide/構成.md にも「見本を作るコマンド: `node scripts/<名前> "<見本のフォルダ>"`」の行がない');
}

if (typeof chatRowsWithoutSample === 'function') for (const name of chatRowsWithoutSample(dir) ?? []) row(SAMPLE_RULE, F, `最終出力「${name}」の見本が samples/ にない(ファイル名を、最終出力の表の「名前」に合わせる)`);

for (const r of rows) console.log(r);
process.exit(rows.length ? 1 : 0);
