#!/usr/bin/env node
// 目的: テストの結果のファイルの結果の 5 列を、テストケースの md に書き戻し、テスト仕様書の HTML を作り直す。
// 引数: <結果のファイル> [--md <書き戻すテストケースの md>]
// 読むもの: 結果のファイル、テストケースの md、md のフォルダのテストケースの md の名前の一覧、結果のファイルと同じフォルダの突き合わせ.md(あるかだけ)
// 書くもの: テストケースの md と、render-html.js を通して、md のフォルダの「テスト仕様書.html」
// 終了コード: 0 は書けた。1 は確かめに合わず、何も書かずに止めた。2 は呼び出しの誤りか、読むファイルがない。3 は md を書いたが、HTML を作り直せない
//
// 結果のファイルの形は、行「- テストケース: <md のパス>」と、ID と結果の 5 列の表。行「- テストケースの中身の指紋: <値>」と行「- テスト環境: <名前> <版>」は、ないことがある。
// 結果のファイルにある ID の行だけに 5 列を書く。md の行の 5 列のどれかに値があるときは、その行を書き換えない。
// --md がないときは、結果のファイルの行「- テストケース:」が指す md に書く。
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

// ── 指紋の関数。テストの実行のスキルの fingerprint.mjs と同じ中身を持つ ──
const crypto = require('node:crypto');
const RESULT_COLS = ['結果(合格、不合格、保留)', '結果(合格、不合格、未実施)', '実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
const WRITTEN_LINES = /^- (テスト環境|突き合わせの表):/;
function fingerprint(text) {
  const cells = (l) => l.trim().split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let drop = null;
  for (const line of lines) {
    if (!line.trim().startsWith('|')) {
      drop = null;
      if (!WRITTEN_LINES.test(line) && line.trim() !== '') out.push(line.trimEnd());
      continue;
    }
    const row = cells(line);
    if (drop === null) drop = row.includes('ID') ? row.map((c, i) => (RESULT_COLS.includes(c) ? i : -1)).filter((i) => i >= 0) : [];
    const kept = row.filter((_, i) => !drop.includes(i));
    out.push(`|${kept.map((c) => (/^:?-+:?$/.test(c) ? '---' : c)).join('|')}|`);
  }
  return crypto.createHash('sha256').update(out.join('\n'), 'utf8').digest('hex').slice(0, 16);
}
// ── 指紋の関数、ここまで ──

const RESULT_HEAD = '結果(合格、不合格、保留)';
// 前の版が書いた列の名前の md にも書けるようにするため。
const OLD_RESULT_HEAD = '結果(合格、不合格、未実施)';
const REST = ['実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
const MD_NAME = /^テストケース-(単体|結合|総合)(?:-(\d+))?\.md$/;

function stop(code, reason, next) {
  process.stderr.write('理由: ' + reason + '\nユーザーが次にすること: ' + next + '\n');
  process.exit(code);
}

function read(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch (e) { return stop(2, file + ' を読めない(' + e.code + ')。', 'パスと権限を確かめてから、もう一度依頼する。'); }
}

// 行を、エスケープしていない | で区切る。セルの文は、エスケープしたまま扱い、そのまま書き写す。
const cells = (line) => line.trim().split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());

// 列「ID」を持つ最初の表の、見出しの列と、データの行の番号を返す。ないときは null。
function firstTable(lines) {
  for (let i = 0; i + 1 < lines.length; i++) {
    if (!lines[i].startsWith('|') || !/^\|[\s:|-]+\|\s*$/.test(lines[i + 1])) continue;
    const head = cells(lines[i]);
    const rows = [];
    let j = i + 2;
    for (; j < lines.length && lines[j].startsWith('|'); j++) rows.push(j);
    if (head.includes('ID')) return { head, rows };
    i = j - 1;
  }
  return null;
}

// 結果の 5 列の、表の中の列の番号。1 つでもないときは、止める。
function resultColumns(file, head) {
  const names = [head.includes(RESULT_HEAD) ? RESULT_HEAD : OLD_RESULT_HEAD, ...REST];
  const at = names.map((n) => head.indexOf(n));
  if (at.includes(-1)) stop(1, file + ' の表に、列「' + names.filter((_, i) => at[i] < 0).join('」「') + '」がない。', '表の見出しの行を確かめてから、もう一度依頼する。');
  return at;
}

const args = process.argv.slice(2);
if (!(args.length === 1 || (args.length === 3 && args[1] === '--md')) || args[0].startsWith('--')) {
  stop(2, '呼び出しの誤り。', 'node write-results-back.js <結果のファイル> [--md <書き戻すテストケースの md>] の形で呼ぶ。');
}
const resultPath = path.resolve(args[0]);
const resultLines = read(resultPath).replace(/^\uFEFF/, '').split(/\r?\n/);
// 結果のファイルの行「- <名前>: <値>」の値を返す。行がないときは空の文字。
const resultMeta = (name) => (resultLines.find((l) => l.startsWith('- ' + name + ':')) || '').slice(name.length + 3).trim();

const results = firstTable(resultLines);
if (!results) stop(1, resultPath + ' に、列「ID」を持つ表がない。', 'テストの実行が書いた結果のファイルを指定して、もう一度依頼する。');
const resultAt = resultColumns(resultPath, results.head);
const byId = new Map();
for (const i of results.rows) {
  const row = cells(resultLines[i]);
  const id = row[results.head.indexOf('ID')];
  if (row.length !== results.head.length) stop(1, resultPath + ' の行「' + id + '」のセルが ' + row.length + ' 個で、' + results.head.length + ' 個でない。', 'セルの中の「|」を「\\|」にしてから、もう一度依頼する。');
  if (byId.has(id)) stop(1, resultPath + ' に、ID「' + id + '」の行が 2 つ以上ある。', '1 行にしてから、もう一度依頼する。');
  byId.set(id, resultAt.map((k) => row[k]));
}

const target = args.length === 3 ? args[2] : resultMeta('テストケース');
if (!target) stop(1, resultPath + ' に、行「- テストケース:」がない。', '--md で書き戻すテストケースの md を指定して、もう一度依頼する。');
const mdPath = path.resolve(target);
const mdText = read(mdPath);

const name = path.basename(mdPath).match(MD_NAME);
if (!name) stop(1, mdPath + ' の名前が、テストケース-<工程>.md か テストケース-<工程>-<番号>.md の形でない。', 'このスキルが書いたテストケースの md を指定して、もう一度依頼する。');
// 番号のないファイルは 1 とする。テスト仕様書の HTML は番号の最も大きい md だけを出すので、ほかの md には書かない。
const newest = fs.readdirSync(path.dirname(mdPath))
  .map((n) => n.match(MD_NAME))
  .filter((m) => m && m[1] === name[1])
  .sort((a, b) => Number(b[2] || 1) - Number(a[2] || 1))[0];
if (newest[0] !== name[0]) stop(1, mdPath + ' は、' + name[1] + 'の番号の最も大きいテストケースの md(' + newest[0] + ')でない。', newest[0] + ' でテストを実行し直すか、書き戻す先が正しいかを確かめてから、もう一度依頼する。');

const expected = resultMeta('テストケースの中身の指紋');
if (expected && fingerprint(mdText) !== expected) stop(1, mdPath + ' の中身が、テストを実行したときと違う(指紋が、結果のファイルは ' + expected + '、md は ' + fingerprint(mdText) + ')。', '今の md でテストを実行し直してから、もう一度依頼する。');

// 改行の字を奇数番目に残して分け、書かない行と改行を 1 字も変えずに戻す。
const parts = mdText.split(/(\r?\n)/);
const eol = parts[1] || '\n';
const lines = parts.filter((_, i) => i % 2 === 0);
const ends = parts.filter((_, i) => i % 2 === 1);

const table = firstTable(lines);
if (!table) stop(1, mdPath + ' に、列「ID」を持つテストケースの表がない。', 'このスキルが書いたテストケースの md を指定して、もう一度依頼する。');
const mdAt = resultColumns(mdPath, table.head);
const written = [];
const kept = [];
const seen = new Set();
for (const i of table.rows) {
  const row = cells(lines[i]);
  const id = row[table.head.indexOf('ID')];
  if (row.length !== table.head.length) stop(1, mdPath + ' の行「' + id + '」のセルが ' + row.length + ' 個で、' + table.head.length + ' 個でない。', '表の行を確かめてから、もう一度依頼する。');
  const values = byId.get(id);
  if (!values) continue;
  seen.add(id);
  if (mdAt.some((k) => row[k] !== '')) { kept.push(id); continue; }
  if (values.every((v) => v === '')) continue;
  const raw = lines[i].split(/(?<!\\)\|/);
  mdAt.forEach((k, n) => { raw[k + 1] = values[n] ? ' ' + values[n] + ' ' : ' '; });
  lines[i] = raw.join('|');
  written.push(id);
}
const unknown = [...byId.keys()].filter((id) => !seen.has(id));

// 頭の行「- <名前>: <値>」を置き換える。ないときは、after の行の次に、after もないときは頭の最後の「- 」の行の次に置く。
// 頭は、最初の表と最初の節の前の行とする。
function setHead(label, value, after) {
  let end = lines.findIndex((l) => l.startsWith('|') || l.startsWith('## '));
  if (end < 0) end = lines.length;
  const find = (n) => lines.slice(0, end).findIndex((l) => l.startsWith('- ' + n + ':'));
  const line = '- ' + label + ': ' + value;
  const at = find(label);
  if (at >= 0) { lines[at] = line; return; }
  let prev = after ? find(after) : -1;
  if (prev < 0) prev = lines.slice(0, end).reduce((last, l, i) => (l.startsWith('- ') ? i : last), 0);
  lines.splice(prev + 1, 0, line);
  ends.splice(prev, 0, eol);
}
const env = resultMeta('テスト環境');
if (env) setHead('テスト環境', env);
const matchPath = path.join(path.dirname(resultPath), '突き合わせ.md');
if (fs.existsSync(matchPath)) setHead('突き合わせの表', matchPath, 'テスト環境');

const out = lines.map((l, i) => l + (ends[i] || '')).join('');
if (out !== mdText) {
  try { fs.writeFileSync(mdPath, out); } catch (e) { stop(2, mdPath + ' を書けない(' + e.code + ')。', 'フォルダとファイルの権限を確かめてから、もう一度依頼する。'); }
}
const list = (ids) => ids.length + ' 件' + (ids.length ? '(' + ids.join('、') + ')' : '');
process.stdout.write('書き戻した: ' + mdPath + '(結果を書いた行 ' + list(written) + '、値が既にあり書き換えなかった行 ' + list(kept) + '、md にない ID ' + list(unknown) + ')\n');

const render = spawnSync(process.execPath, [path.join(__dirname, 'render-html.js'), path.dirname(mdPath)], { encoding: 'utf8' });
process.stdout.write(render.stdout || '');
process.stderr.write(render.stderr || '');
if (render.status !== 0) stop(3, mdPath + ' は書いたが、テスト仕様書の HTML を作り直せない。', '標準エラーの「失敗:」の行の原因を直してから、もう一度依頼する(結果を書いた行は書き換えず、HTML を作り直す)。');
