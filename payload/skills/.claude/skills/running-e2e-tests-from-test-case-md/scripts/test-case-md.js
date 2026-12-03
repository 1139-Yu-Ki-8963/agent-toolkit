#!/usr/bin/env node
// テストケースの md を全文読まずに扱うためのスクリプト。
// extract: 形を確かめ、HTML を作るスクリプト(render-html.js)が読める形かを確かめ、仕分けの材料(行ごとの ID と 4 列の JSON Lines)と節「仮に決めた点」と md の SHA-256 を一時フォルダに書く。
// excerpt: ID のファイルに並べた ID の行と、節「仮に決めた点」だけを持つ抜粋の md を書く。
// check: md が extract のときから変わっていないかを確かめる。
// write: 結果の JSON から、結果の 5 列と「- テスト環境:」の行だけを差し替える。ほかのバイトは 1 つも変えない。
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { spawnSync } = require('child_process');

const HEADER = ['ID', '対象', 'テスト観点', '確かめること', 'テスト技法', '前提条件', '準備', '手順', '期待結果', '結果(合格、不合格、未実施)', '実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
const COVERAGE_HEADER = ['確かめるべきもの', '種類', 'テストケース', '網羅', '確かめていない理由'];
const SORT_KEYS = ['前提条件', '準備', '手順', '期待結果'];
const RESULT_FROM = 9; // 結果の 5 列は、10 列目から 14 列目
const RESULT_KINDS = ['合格', '不合格', '未実施'];
const HASH_FILE = '元の md の SHA-256.txt';
// md の名前の形。経験ベースでない形は scripts/render-html.js の findMds と、経験ベースの形は
// designing-experience-based-test-cases の scripts/render-html.js の NAME_RE と、同じ正規表現にする
const NAME_RE = /^テストケース-(単体|結合|総合)(?:-(\d+))?\.md$/;
const EXP_NAME_RE = /^テストケース-(単体|結合|総合)-経験ベース(?:-\d+)?\.md$/;
// md の 1 行目の形
const TITLE_RE = /^# (単体|結合|総合)のテストケース$/;
// HTML を作るスクリプトが、表の行と区切りの行を見分ける正規表現と、なければ止まる節と、節「仮に決めた点」の表の見出し。
// このスキルの scripts/render-html.js と、designing-experience-based-test-cases の scripts/render-html.js と、同じ値にする
const RENDER_ROW_RE = /^\|/;
const RENDER_SEP_RE = /^\|\s*-/;
const REQUIRED = ['網羅', '仮に決めた点'];
const TENTATIVE_HEADER = ['番号', 'テストベースのどこが読めなかったか', '仮に決めた中身', '確かめる相手', '指摘の番号'];
const SECTION_HEADER = { '網羅': COVERAGE_HEADER, '仮に決めた点': TENTATIVE_HEADER };
// HTML を作るスクリプトが読む、指摘のデータを持つ HTML の名前(今の名前と、前の形の名前)
const STORE_HTML = ['テスト仕様書.html', 'テストベースへの指摘.html'];

function fail(message, code) {
  process.stderr.write('失敗: ' + message + '\n');
  process.exit(code);
}

// 1 行を、改行を除いた中身と改行(\r\n、\n、なし)に分けた配列にする。
function splitLines(text) {
  const out = [];
  const re = /([^\n]*?)(\r?\n|$)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m[0] === '' && re.lastIndex >= text.length) break;
    out.push({ body: m[1], eol: m[2] });
    if (m[2] === '') break;
  }
  return out;
}

// 表の行を、区切りの縦棒の位置で分ける。`\|` は区切りにしない(GFM の表と同じ)。
// 返す値: 行の頭(縦棒の前)、セルごとの [始まり, 終わり] の位置、行の末尾(最後の縦棒の後ろ)。
function cellSpans(line) {
  const first = line.indexOf('|');
  const pipes = [];
  for (let i = first; i < line.length; i++) {
    if (line[i] === '\\' && line[i + 1] === '|') { i++; continue; }
    if (line[i] === '|') pipes.push(i);
  }
  const last = pipes[pipes.length - 1];
  const closed = line.slice(last + 1).trim() === '';
  const ends = closed ? pipes : pipes.concat([line.length]);
  const spans = [];
  for (let k = 0; k + 1 < ends.length; k++) spans.push([ends[k] + 1, ends[k + 1]]);
  return { spans, closed };
}

const cellText = raw => raw.trim().replace(/\\\|/g, '|');
const cellsOf = line => cellSpans(line).spans.map(([a, b]) => line.slice(a, b));
const isRow = line => /^\s*\|/.test(line);
const isSep = line => /^\s*\|\s*:?-/.test(line);
const sha256 = text => crypto.createHash('sha256').update(text, 'utf8').digest('hex');

function parse(text, label) {
  const lines = splitLines(text);
  const bodies = lines.map(l => l.body);
  const head = bodies.findIndex((l, i) => isRow(l) && cellsOf(l).map(cellText).join('|') === HEADER.join('|') && isSep(bodies[i + 1] || ''));
  if (head < 0) fail(label + ' が、14 列のテストケースの表の見出しの行を持たない', 1);
  const envIndex = bodies.findIndex(l => /^- テスト環境:/.test(l));
  if (envIndex < 0) fail(label + ' が、「- テスト環境:」の行を持たない', 1);
  let section = '';
  let covHead = -1;
  for (let i = 0; i < bodies.length && covHead < 0; i++) {
    if (/^## /.test(bodies[i])) section = bodies[i].slice(3).trim();
    else if (section === '網羅' && isRow(bodies[i]) && cellsOf(bodies[i]).map(cellText).join('|') === COVERAGE_HEADER.join('|')) covHead = i;
  }
  if (covHead < 0) fail(label + ' が、節「網羅」の 5 列の表の見出しの行を持たない', 1);
  const rows = [];
  for (let i = head + 2; i < bodies.length && isRow(bodies[i]); i++) {
    const { spans } = cellSpans(bodies[i]);
    if (spans.length !== HEADER.length) fail(label + ' の ' + (i + 1) + ' 行目のセルが ' + spans.length + ' 個で、14 個でない', 1);
    rows.push({ index: i, spans, id: cellText(bodies[i].slice(spans[0][0], spans[0][1])) });
  }
  if (rows.length === 0) fail(label + ' のテストケースの表の行が 0 件', 1);
  const seen = new Set();
  for (const r of rows) {
    if (seen.has(r.id)) fail(label + ' のテストケースの表に、ID「' + r.id + '」が 2 行ある', 1);
    seen.add(r.id);
  }
  return { lines, bodies, head, envIndex, rows };
}

function readMd(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch (e) { return fail(file + ' を読めない(' + e.code + ')', 1); }
}

// 節「仮に決めた点」の見出しから、次の「## 」の見出しの前までの行
function tentativeSection(md) {
  const start = md.bodies.findIndex(l => /^## 仮に決めた点\s*$/.test(l));
  if (start < 0) return '';
  let end = start + 1;
  while (end < md.bodies.length && !/^## /.test(md.bodies[end])) end++;
  return md.bodies.slice(start, end).join('\n').replace(/\n+$/, '') + '\n';
}

// md の名前、1 行目の見出し、名前と 1 行目の工程、同じフォルダのもっと新しい md を確かめる
function checkNameAndTitle(mdFile, md) {
  const name = path.basename(mdFile);
  const plain = name.match(NAME_RE);
  const exp = name.match(EXP_NAME_RE);
  if (!plain && !exp) fail(mdFile + ' の名前が テストケース-<工程>.md、テストケース-<工程>-<番号>.md、テストケース-<工程>-経験ベース.md、テストケース-<工程>-経験ベース-<番号>.md のどれでもない', 1);
  const nameStage = (plain || exp)[1];
  const first = (md.bodies[0] || '').replace(/^﻿/, '').trim();
  const title = first.match(TITLE_RE);
  if (!title) fail(mdFile + ' の 1 行目が「# <工程>のテストケース」でない', 1);
  if (title[1] !== nameStage) fail(mdFile + ' の 1 行目の工程「' + title[1] + '」が、名前の工程「' + nameStage + '」と違う', 1);
  if (!plain) return;
  const no = plain[2] ? +plain[2] : 1;
  const dir = path.dirname(mdFile);
  let names;
  try { names = fs.readdirSync(dir); } catch (e) { return fail(dir + ' を読めない(' + e.code + ')', 1); }
  for (const n of names) {
    const m = n.match(NAME_RE);
    if (m && m[1] === nameStage && (m[2] ? +m[2] : 1) > no) fail(mdFile + ' より新しい ' + n + ' が同じフォルダにあり、テスト仕様書.html には ' + n + ' が入る', 1);
  }
}

// HTML を作るスクリプトの splitRow と同じ分け方で、表の行をセルに分ける
function renderCells(line) {
  const t = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = [];
  let cur = '';
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\' && t[i + 1] === '|') { cur += '|'; i++; continue; }
    if (t[i] === '|') { cells.push(cur.trim()); cur = ''; continue; }
    cur += t[i];
  }
  cells.push(cur.trim());
  return cells;
}

// HTML を作るスクリプトと同じ見分け方で、節ごとの表(見出しの行の位置と、行の位置の一覧)を集める
function renderSections(bodies) {
  const sections = [{ heading: null, tables: [] }];
  for (let i = 0; i < bodies.length; i++) {
    if (/^## /.test(bodies[i])) { sections.push({ heading: bodies[i].slice(3).trim(), tables: [] }); continue; }
    if (!(RENDER_ROW_RE.test(bodies[i]) && i + 1 < bodies.length && RENDER_SEP_RE.test(bodies[i + 1]))) continue;
    const table = { head: i, rows: [] };
    for (i += 2; i < bodies.length && RENDER_ROW_RE.test(bodies[i]); i++) table.rows.push(i);
    sections[sections.length - 1].tables.push(table);
    i--;
  }
  return sections;
}

// HTML を作るスクリプトが読める形かを、行の番号を挙げて確かめる(読めない形は、結果を書いたあとの HTML の作成で止まるか、行を黙って落とすため)
function checkRenderable(mdFile, md) {
  const b = md.bodies;
  if ((b[0] || '').startsWith('﻿')) fail(mdFile + ' の 1 行目の前に BOM がある(HTML を作るスクリプトは、1 行目の見出しを読めない)', 1);
  const indented = [];
  let fence = false;
  b.forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; return; }
    if (!fence && /^\s+\|/.test(l)) indented.push(i + 1);
  });
  if (indented.length) fail(mdFile + ' の ' + indented.slice(0, 10).join('、') + ' 行目' + (indented.length > 10 ? 'ほか、全 ' + indented.length + ' 行' : '') + 'が、行の頭の「|」から始まらない表の行(HTML を作るスクリプトは、行の頭に空白がある行から後ろを表に入れない)', 1);
  if (!RENDER_SEP_RE.test(b[md.head + 1])) fail(mdFile + ' の ' + (md.head + 2) + ' 行目の、テストケースの表の区切りの行が「|---」の形でない(HTML を作るスクリプトは、表と見なさない)', 1);
  const sections = renderSections(b);
  const main = sections[0].tables[0];
  if (!main || main.head !== md.head) fail(mdFile + ' の ' + (md.head + 1) + ' 行目のテストケースの表が、最初の「## 」の見出しより前の最初の表でない(HTML を作るスクリプトは、その最初の表をテストケースの表とする)', 1);
  for (const name of REQUIRED) {
    const want = SECTION_HEADER[name];
    const sec = sections.find(s => s.heading === name);
    if (!sec) fail(mdFile + ' が、節「## ' + name + '」を持たない', 1);
    const t = sec.tables[0];
    if (!t || renderCells(b[t.head]).join('|') !== want.join('|')) fail(mdFile + ' の節「' + name + '」の最初の表の見出しの行が「| ' + want.join(' | ') + ' |」でない' + (t ? '(' + (t.head + 1) + ' 行目)' : '(表がない)'), 1);
    for (const r of t.rows) {
      const n = renderCells(b[r]).length;
      if (n !== want.length) fail(mdFile + ' の ' + (r + 1) + ' 行目(節「' + name + '」の表の行)のセルが ' + n + ' 個で、' + want.length + ' 個でない', 1);
    }
  }
}

// 結果を書いたあとの step と同じ HTML を作るスクリプトを、md の写しを置いた一時フォルダで流し、HTML を作れるかと、テストケースの件数が同じかを確かめる
function checkByRenderScript(mdFile, md) {
  const name = path.basename(mdFile);
  const dir = path.dirname(mdFile);
  const exp = EXP_NAME_RE.test(name);
  const script = exp ? path.join(__dirname, '..', '..', 'designing-experience-based-test-cases', 'scripts', 'render-html.js') : path.join(__dirname, 'render-html.js');
  if (!fs.existsSync(script)) { process.stdout.write('HTML の確かめを飛ばした: ' + script + ' がない\n'); return; }
  const stage = name.match(exp ? EXP_NAME_RE : NAME_RE)[1];
  let copies = [name];
  if (!exp) {
    // HTML を作るスクリプトが読む、工程ごとに番号の最も大きい md と、指摘のデータを持つ HTML
    let names;
    try { names = fs.readdirSync(dir); } catch (e) { return fail(dir + ' を読めない(' + e.code + ')', 1); }
    const best = {};
    for (const n of names) {
      const m = n.match(NAME_RE);
      if (m && (!best[m[1]] || (m[2] ? +m[2] : 1) > best[m[1]].no)) best[m[1]] = { no: m[2] ? +m[2] : 1, file: n };
    }
    copies = Object.values(best).map(x => x.file).concat(STORE_HTML.filter(n => names.includes(n)));
  }
  let tmp;
  try { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-html-check-')); } catch (e) { return fail(os.tmpdir() + ' に、HTML の確かめの一時フォルダを作れない(' + e.code + ')', 1); }
  let problem = '';
  let count = -1;
  try {
    copies.forEach(n => fs.copyFileSync(path.join(dir, n), path.join(tmp, n)));
    const r = spawnSync(process.execPath, [script, exp ? path.join(tmp, name) : tmp], { encoding: 'utf8' });
    if (r.error) problem = script + ' を起動できない(' + r.error.code + ')';
    else if (r.status !== 0) {
      const lines = String(r.stderr).split('\n').filter(l => l.trim() !== '');
      const line = lines.find(l => l.startsWith('失敗:')) || lines[0] || '終了コード ' + r.status;
      problem = line.replace(/^失敗:\s*/, '').split(tmp).join(dir);
    } else {
      const html = fs.readFileSync(path.join(tmp, exp ? name.replace(/\.md$/, '.html') : STORE_HTML[0]), 'utf8');
      const m = html.match(/<script id="summary" type="application\/json">([\s\S]*?)<\/script>/);
      const summary = m ? JSON.parse(m[1]) : null;
      count = summary ? (exp ? summary.cases : (summary.stages[stage] || {}).cases) : undefined;
    }
  } catch (e) {
    problem = 'HTML の確かめの一時フォルダで、写すか読むかができない(' + (e.code || e.message) + ')';
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  if (problem) fail(mdFile + ' から、HTML を作るスクリプト ' + script + ' が HTML を作れない(' + problem + ')', 1);
  if (count !== md.rows.length) fail(mdFile + ' のテストケースの表の行が ' + md.rows.length + ' 件で、HTML を作るスクリプトが数えた ' + count + ' 件と違う', 1);
}

// 経験ベースでない md の同じフォルダに、テストベースへの指摘のデータの欄を持つ HTML があるかを確かめる
// (ないまま流すと、結果を書いたあとの step 7-4 が、指摘のない テスト仕様書.html を書くため)
function checkFindingsData(mdFile) {
  if (EXP_NAME_RE.test(path.basename(mdFile))) return;
  const dir = path.dirname(mdFile);
  const found = STORE_HTML.map(n => path.join(dir, n)).find(p => fs.existsSync(p));
  const where = 'テストケースの md と同じフォルダ ' + dir + ' に置く、名前が ' + STORE_HTML[0] + ' の HTML(designing-black-box-test-cases が書く)';
  if (!found) fail('テストベースへの指摘のデータがない。' + where + ' がない', 1);
  let html;
  try { html = fs.readFileSync(found, 'utf8'); } catch (e) { return fail(found + ' を読めない(' + e.code + ')', 1); }
  if (!/<script id="data" type="application\/json">[\s\S]*?<\/script>/.test(html)) fail('テストベースへの指摘のデータがない。' + found + ' が、指摘のデータの欄(<script id="data">)を持たない。指摘のデータは、' + where + ' に入る', 1);
}

function extract(mdFile, outDir) {
  const text = readMd(mdFile);
  const md = parse(text, mdFile);
  checkNameAndTitle(mdFile, md);
  checkRenderable(mdFile, md);
  checkFindingsData(mdFile);
  checkByRenderScript(mdFile, md);
  const cell = (r, k) => cellText(md.bodies[r.index].slice(...r.spans[HEADER.indexOf(k)]));
  const jsonl = md.rows.map(r => {
    const o = { ID: r.id };
    SORT_KEYS.forEach(k => { o[k] = cell(r, k); });
    return JSON.stringify(o);
  }).join('\n') + '\n';
  try {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, '仕分けの材料.jsonl'), jsonl);
    fs.writeFileSync(path.join(outDir, '仮に決めた点.md'), tentativeSection(md) || 'なし\n');
    fs.writeFileSync(path.join(outDir, HASH_FILE), sha256(text) + '\n');
  } catch (e) { fail(outDir + ' に書けない(' + e.code + ')', 1); }
  process.stdout.write('行の数: ' + md.rows.length + '\n');
}

function readIds(idFile) {
  let t;
  try { t = fs.readFileSync(idFile, 'utf8'); } catch (e) { return fail(idFile + ' を読めない(' + e.code + ')', 1); }
  const ids = t.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (ids.length === 0) fail(idFile + ' に ID が 1 つもない', 1);
  return ids;
}

function excerpt(mdFile, outFile, idFile) {
  const md = parse(readMd(mdFile), mdFile);
  const ids = readIds(idFile);
  const known = new Set(md.rows.map(r => r.id));
  const missing = ids.filter(id => !known.has(id));
  if (missing.length) fail(mdFile + ' に、ID「' + missing.join('、') + '」の行がない', 1);
  const want = new Set(ids);
  const out = [md.bodies[md.head], md.bodies[md.head + 1], ...md.rows.filter(r => want.has(r.id)).map(r => md.bodies[r.index])];
  const tentative = tentativeSection(md);
  const body = out.join('\n') + '\n' + (tentative ? '\n' + tentative : '');
  try { fs.mkdirSync(path.dirname(outFile), { recursive: true }); fs.writeFileSync(outFile, body); } catch (e) { fail(outFile + ' に書けない(' + e.code + ')', 1); }
  process.stdout.write('抜粋の行の数: ' + want.size + '\n');
}

function sameAsExtract(mdFile, workDir, text) {
  let saved;
  try { saved = fs.readFileSync(path.join(workDir, HASH_FILE), 'utf8').trim(); } catch (e) { return fail(path.join(workDir, HASH_FILE) + ' を読めない(' + e.code + ')', 1); }
  if (saved !== sha256(text)) fail(mdFile + ' が、extract のときから変わっている', 1);
}

function check(mdFile, workDir) {
  sameAsExtract(mdFile, workDir, readMd(mdFile));
  process.stdout.write('変わっていない: ' + mdFile + '\n');
}

const toCell = v => ' ' + v.replace(/\r?\n/g, ' ').replace(/\\\|/g, '|').replace(/\|/g, '\\|') + ' ';

function write(mdFile, resultFile, workDir) {
  const text = readMd(mdFile);
  sameAsExtract(mdFile, workDir, text);
  const md = parse(text, mdFile);
  let result;
  try { result = JSON.parse(fs.readFileSync(resultFile, 'utf8')); } catch (e) { fail(resultFile + ' を JSON として読めない(' + (e.code || e.message) + ')', 1); }
  if (!result || typeof result['テスト環境'] !== 'string' || typeof result['結果'] !== 'object' || result['結果'] === null) fail(resultFile + ' が「テスト環境」の文字列と「結果」の表を持たない', 1);
  const byId = result['結果'];
  for (const r of md.rows) {
    const v = byId[r.id];
    if (!Array.isArray(v) || v.length !== 5 || !v.every(x => typeof x === 'string')) fail(resultFile + ' の「結果」が、ID「' + r.id + '」の 5 つの文字列を持たない', 1);
    if (!RESULT_KINDS.includes(v[0])) fail(resultFile + ' の ID「' + r.id + '」の結果「' + v[0] + '」が、合格、不合格、未実施のどれでもない', 1);
  }
  const extra = Object.keys(byId).filter(id => !md.rows.some(r => r.id === id));
  if (extra.length) fail(resultFile + ' の「結果」に、md にない ID「' + extra.join('、') + '」がある', 1);
  const bodies = md.bodies.slice();
  bodies[md.envIndex] = '- テスト環境: ' + result['テスト環境'].replace(/\r?\n/g, ' ');
  for (const r of md.rows) {
    const line = md.bodies[r.index];
    const a = r.spans[RESULT_FROM][0];
    const b = r.spans[HEADER.length - 1][1];
    bodies[r.index] = line.slice(0, a) + byId[r.id].map(toCell).join('|') + line.slice(b);
  }
  const newText = md.lines.map((l, i) => bodies[i] + l.eol).join('');
  // 書いた全文を読み直し、差し替えた範囲の外が元と同じかを確かめる
  const again = parse(newText, mdFile + '(書いたあと)');
  if (again.lines.length !== md.lines.length) fail(mdFile + ' の行の数が変わる', 1);
  for (let i = 0; i < md.lines.length; i++) {
    if (again.lines[i].eol !== md.lines[i].eol) fail(mdFile + ' の ' + (i + 1) + ' 行目の改行が変わる', 1);
    if (i === md.envIndex) continue;
    const row = md.rows.find(r => r.index === i);
    const before = md.bodies[i];
    const after = again.bodies[i];
    if (!row) { if (before !== after) fail(mdFile + ' の ' + (i + 1) + ' 行目が変わる', 1); continue; }
    const r2 = again.rows.find(x => x.index === i);
    const keepBefore = before.slice(0, row.spans[RESULT_FROM][0]) + '\u0000' + before.slice(row.spans[HEADER.length - 1][1]);
    const keepAfter = after.slice(0, r2.spans[RESULT_FROM][0]) + '\u0000' + after.slice(r2.spans[HEADER.length - 1][1]);
    if (keepBefore !== keepAfter) fail(mdFile + ' の ' + (i + 1) + ' 行目の、結果の 5 列のほかが変わる', 1);
  }
  const tmp = mdFile + '.tmp-' + process.pid;
  try { fs.writeFileSync(tmp, newText); fs.renameSync(tmp, mdFile); } catch (e) { try { fs.rmSync(tmp, { force: true }); } catch (_) { /* 消せないときは残す */ } fail(mdFile + ' に書けない(' + e.code + ')', 1); }
  try { fs.writeFileSync(path.join(workDir, HASH_FILE), sha256(newText) + '\n'); } catch (_) { /* 次の check のための写し。書けなくても md は書けている */ }
  const count = k => md.rows.filter(r => byId[r.id][0] === k).length;
  process.stdout.write('件数: 合格 ' + count('合格') + ' 件、不合格 ' + count('不合格') + ' 件、未実施 ' + count('未実施') + ' 件\n');
}

module.exports = { NAME_RE, EXP_NAME_RE, TITLE_RE, RENDER_ROW_RE, RENDER_SEP_RE, REQUIRED, TENTATIVE_HEADER };

function main() {
  const [command, a, b, c, ...rest] = process.argv.slice(2);
  if (rest.length) fail('引数が多い', 2);
  if (command === 'extract' && a && b && !c) extract(a, b);
  else if (command === 'excerpt' && a && b && c) excerpt(a, b, c);
  else if (command === 'check' && a && b && !c) check(a, b);
  else if (command === 'write' && a && b && c) write(a, b, c);
  else fail('呼び方: test-case-md.js extract <md> <一時フォルダ> | excerpt <md> <抜粋のファイル> <ID のファイル> | check <md> <一時フォルダ> | write <md> <結果の JSON> <一時フォルダ>', 2);
}

if (require.main === module) main();
