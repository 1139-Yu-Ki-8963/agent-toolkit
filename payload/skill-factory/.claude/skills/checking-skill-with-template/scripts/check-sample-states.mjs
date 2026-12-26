#!/usr/bin/env node
// 目的: スキルの samples/ の見本(.html と .txt)のすべてが、assets/guide/構成.md の章「## 見本を作るコマンド」の表(列「見本」「読む人に分からせること」「見る所」「見せる字」)に行を持ち、見せる字が、見本の見る所に出ているかを確かめる。.html の見本は、ブラウザで開いた最初の画面で、見る所の CSS セレクタに当たる見える要素のうち、文字の全体が見せる字と同じものを探す。
// 引数: "<対象のスキルのフォルダ>/SKILL.md"
// 読むもの: 対象のスキルのフォルダの samples/ と assets/guide/構成.md。.html の見せる字があるときは Playwright(環境変数 NODE_PATH、テストの道具の置き場の一覧 ../../../テストの道具の置き場.local.json か環境変数 TEST_TOOLS_LIST のファイル、同じ置き場のスキルの .tools の順に探す)
// 書くもの: なし(外れた箇所を、雛形の照合の表の行の形で標準出力に出す)
// 終了コード: 0 は外れなし。1 は外れあり(ブラウザで開けないときを含む)。2 は引数の誤りか、SKILL.md がない
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HEAD = ['見本', '読む人に分からせること', '見る所', '見せる字'];
const WHOLE = '全文';
const NONE = 'なし';
const VIEW = { width: 1200, height: 900 };
// 名前の濁点の持ち方は OS で違うので、比べる前に NFC にそろえる
const nfc = (s) => s.normalize('NFC');
const plain = (s) => s.trim().replace(/^`(.*)`$/, '$1').replace(/\\\|/g, '|').trim();

// 章「## 見本を作るコマンド」の、4 つの列を持つ表の行を返す。章か表がないときは空にする
export function stateRows(layoutText) {
  const lines = String(layoutText).replace(/\r\n/g, '\n').split('\n');
  const start = lines.indexOf('## 見本を作るコマンド');
  if (start < 0) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^#{1,3} /.test(l));
  const cells = (end < 0 ? rest : rest.slice(0, end)).map((l) => (l.startsWith('|') ? l.split(/(?<!\\)\|/).slice(1, -1).map(plain) : null));
  const head = cells.findIndex((c) => c && HEAD.every((h, i) => c[i] === h));
  if (head < 0) return [];
  const body = cells.slice(head + 2);
  const stop = body.findIndex((c) => !c);
  return (stop < 0 ? body : body.slice(0, stop)).map(([sample, aim, where, text]) => ({ sample: nfc(sample), aim: aim ?? '', where: where ?? '', text: text ?? '' }));
}

export function findPlaywright(env = process.env) {
  const here = path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
  const list = env.TEST_TOOLS_LIST || path.join(here, '../../../テストの道具の置き場.local.json');
  const listed = fs.existsSync(list) ? Object.values(JSON.parse(fs.readFileSync(list, 'utf8'))).map((p) => p.replace(/^~(?=\/)/, os.homedir())) : [];
  const skills = path.join(here, '../..');
  const near = fs.readdirSync(skills).sort().map((n) => path.join(skills, n, '.tools/node_modules'));
  for (const dir of [...(env.NODE_PATH || '').split(path.delimiter).filter(Boolean), ...listed, ...near]) {
    for (const name of ['playwright', 'playwright-core']) if (fs.existsSync(path.join(dir, name))) return createRequire(path.join(dir, 'x.js'))(name);
  }
  return null;
}

// 画面で見える要素のうち、文字の全体が見せる字と同じものがあるかを、行ごとに返す。CSS セレクタの誤りは文で返す
async function look(file, rows, browser) {
  const page = await browser.newPage({ viewport: VIEW });
  try {
    await page.goto(pathToFileURL(file).href);
    return await page.evaluate((list) => list.map(({ where, text }) => {
      const flat = (s) => s.replace(/\s+/g, ' ').trim();
      let found;
      try { found = [...document.querySelectorAll(where)]; } catch { return `見る所「${where}」が、CSS セレクタとして読めない`; }
      if (found.some((e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && flat(e.innerText ?? e.textContent) === flat(text))) return '';
      return `最初の画面の「${where}」に、見せる字「${text}」だけを持つ見える要素がない`;
    }), rows);
  } finally { await page.close(); }
}

export async function check(dir) {
  const found = [];
  const samples = path.join(dir, 'samples');
  const layout = path.join(dir, 'assets', 'guide', '構成.md');
  const names = fs.existsSync(samples) ? fs.readdirSync(samples).filter((n) => /\.(html|txt)$/.test(n)).sort() : [];
  const rows = fs.existsSync(layout) ? stateRows(fs.readFileSync(layout, 'utf8')) : [];
  for (const r of rows) {
    if (!names.some((n) => nfc(n) === r.sample)) found.push([layout, `表の見本「${r.sample}」が samples/ にない`]);
    if (!r.aim) found.push([layout, `見本「${r.sample}」の行の、列「読む人に分からせること」が空`]);
    if (!r.text) found.push([layout, `見本「${r.sample}」の行の、列「見せる字」が空(状態を持たない見本は「${NONE}」と書く)`]);
  }
  const pages = [];
  for (const n of names) {
    const file = path.join(samples, n);
    const mine = rows.filter((r) => r.sample === nfc(n));
    if (!mine.length) { found.push([file, `見本の行が、assets/guide/構成.md の章「## 見本を作るコマンド」の表(列「${HEAD.join('」「')}」)にない`]); continue; }
    const shown = mine.filter((r) => r.text && r.text !== NONE);
    if (n.endsWith('.html')) { if (shown.length) pages.push([file, shown]); continue; }
    const text = fs.readFileSync(file, 'utf8');
    for (const r of shown) {
      if (r.where !== WHOLE) found.push([file, `.txt の見本の列「見る所」が「${WHOLE}」でない`]);
      else if (!text.split('\n').some((l) => l.includes(r.text))) found.push([file, `見せる字「${r.text}」を持つ行がない`]);
    }
  }
  if (!pages.length) return found;
  let browser;
  try {
    const tool = findPlaywright();
    if (!tool) throw new Error('Playwright が見つからない');
    browser = await tool.chromium.launch();
    for (const [file, shown] of pages) for (const m of await look(file, shown, browser)) if (m) found.push([file, m]);
  } catch (e) {
    found.push([pages[0][0], `HTML の見本をブラウザで開けない(${e.message.split('\n')[0].slice(0, 200)})`]);
  } finally { await browser?.close(); }
  return found;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const F = process.argv[2];
  if (process.argv.length !== 3 || !fs.existsSync(F)) {
    console.error('使い方: node "<SKILL.md があるフォルダ>/scripts/check-sample-states.mjs" "<対象のスキルのフォルダ>/SKILL.md"。SKILL.md のパスを確かめてください。');
    process.exitCode = 2;
  } else {
    const found = await check(path.dirname(path.resolve(F)));
    for (const [where, what] of found) console.log(`| 見本が見せる状態 | 規約集 skill-writing-rule の規則「guide.html と見本を作るコマンド」 | ${where} | ${what.replace(/\|/g, '\\|')} |`);
    process.exitCode = found.length ? 1 : 0;
  }
}
