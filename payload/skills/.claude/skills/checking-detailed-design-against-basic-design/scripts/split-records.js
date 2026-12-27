#!/usr/bin/env node
// 目的: 基本設計の資料の見出しと空行を除くすべての行を、決まった区切りで記載に切り、見出しの範囲で観点を付けて、記載の場所.json に書く。
// 引数: --dir "<一時フォルダ>" --repo "<リポジトリのフォルダ>" --form "<形のファイル>" と、確かめるだけのときの --check
// 読むもの: <一時フォルダ> の観点と資料の場所.json と資料の一覧.json、<形のファイル>、<リポジトリのフォルダ> の下の基本設計の資料
// 書くもの: <一時フォルダ> の記載の場所.json(--check のときは、なし)
// 終了コード: 0 は正常。2 は呼び出しの誤り
'use strict';
const fs = require('fs');
const path = require('path');

const LINE_FILES = ['.html', '.xml', '.json', '.yaml', '.yml'];
const ROW_FILES = ['.csv', '.tsv'];

function fail(message) {
  process.stderr.write(message + '\n');
  process.exit(2);
}

function readArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--check') args.check = true;
    else { args[argv[i].replace(/^--/, '')] = argv[i + 1]; i += 1; }
  }
  return args;
}

function readJson(dir, name) {
  let value;
  try {
    value = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
  } catch (error) {
    fail(name + ' を読めない: ' + path.join(dir, name));
  }
  if (!Array.isArray(value)) fail(name + ' が配列でない');
  return value;
}

function nfc(text) {
  return String(text == null ? '' : text).normalize('NFC');
}

function textLines(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function headingOf(line) {
  const found = line.match(/^(#{1,6})\s+(.*)$/);
  return found ? { level: found[1].length, text: nfc(found[2].replace(/\s+#+\s*$/, '').trim()) } : null;
}

function normalize(heading) {
  return nfc(String(heading == null ? '' : heading).replace(/^#{1,6}\s*/, '').trim());
}

const ITEM = /^\s*([-*+]|\d+[.)])\s+/;
const FENCE = /^\s*(```|~~~)/;
const PIPE = /(^|[^\\])\|/;

function cellsOf(line) {
  return line.trim().replace(/^\|/, '').replace(/([^\\])\|$/, '$1').split(/(?<!\\)\|/);
}

function isSeparator(line) {
  return line !== undefined && PIPE.test(line) && cellsOf(line).every((cell) => /^\s*:?-+:?\s*$/.test(cell));
}

function lineKind(lines, index) {
  const line = lines[index];
  if (line.trim() === '') return 'blank';
  if (headingOf(line) || /^={1,6}\s+\S/.test(line)) return 'heading';
  if (FENCE.test(line)) return 'fence';
  if (line.trim().startsWith('|')) {
    if (isSeparator(line) || isSeparator(lines[index + 1])) return 'skip';
    return 'row';
  }
  if (ITEM.test(line)) return 'item';
  return 'text';
}

function lineKinds(lines) {
  const kinds = lines.map((line, index) => lineKind(lines, index));
  for (let i = 0; i < lines.length; i += 1) {
    if (kinds[i] === 'fence') {
      i += 1;
      while (i < lines.length && kinds[i] !== 'fence') i += 1;
      continue;
    }
    if (kinds[i] !== 'text' || !isSeparator(lines[i + 1]) || cellsOf(lines[i]).length !== cellsOf(lines[i + 1]).length) continue;
    kinds[i] = 'skip';
    kinds[i + 1] = 'skip';
    let j = i + 2;
    while (j < lines.length && kinds[j] === 'text' && PIPE.test(lines[j])) { kinds[j] = 'row'; j += 1; }
    i = j - 1;
  }
  return kinds;
}

function splitMarkdown(lines) {
  const kinds = lineKinds(lines);
  const records = [];
  let i = 0;
  while (i < lines.length) {
    const kind = kinds[i];
    if (kind === 'blank' || kind === 'heading' || kind === 'skip') { i += 1; continue; }
    if (kind === 'fence') {
      let end = i + 1;
      while (end < lines.length && !FENCE.test(lines[end])) end += 1;
      end = Math.min(end, lines.length - 1);
      records.push([i + 1, end + 1]);
      i = end + 1;
      continue;
    }
    if (kind === 'row') { records.push([i + 1, i + 1]); i += 1; continue; }
    let end = i;
    if (kind === 'item') {
      while (end + 1 < lines.length && kinds[end + 1] === 'text' && /^\s/.test(lines[end + 1])) end += 1;
    } else {
      while (end + 1 < lines.length && kinds[end + 1] === 'text') end += 1;
    }
    records.push([i + 1, end + 1]);
    i = end + 1;
  }
  return records;
}

function splitLines(lines, ext) {
  const records = [];
  lines.forEach((line, index) => {
    const text = line.trim();
    if (text === '') return;
    if (ROW_FILES.includes(ext) && index === 0) return;
    if (LINE_FILES.includes(ext) && (/^[\[\]{}(),;]*$/.test(text) || /^<\/?[\w:-]+[^>]*>$/.test(text) || /^<!--.*-->$/.test(text))) return;
    records.push([index + 1, index + 1]);
  });
  return records;
}

function ranges(lines, heading) {
  if (heading === '') return [[1, lines.length]];
  const found = [];
  lines.forEach((line, index) => {
    const head = headingOf(line);
    if (!head || head.text !== heading) return;
    let end = index + 1;
    while (end < lines.length) {
      const next = headingOf(lines[end]);
      if (next && next.level <= head.level) break;
      end += 1;
    }
    found.push([index + 1, end]);
  });
  return found;
}

function placeMode(form) {
  let inside = false;
  for (const line of fs.readFileSync(form, 'utf8').split(/\r?\n/)) {
    if (/^## /.test(line)) { inside = line.trim() === '## 置き場の決め方'; continue; }
    if (inside && line.includes('依頼で指定した資料')) return 'specified';
    if (inside && line.includes('リポジトリから探した')) return 'searched';
  }
  return fail('形のファイルの置き場の決め方が「依頼で指定した資料」でも「リポジトリから探した」でもない: ' + form);
}

const args = readArgs(process.argv.slice(2));
if (!args.dir || !args.repo || !args.form) fail('使い方: node split-records.js --dir <一時フォルダ> --repo <リポジトリのフォルダ> --form <形のファイル> [--check]');
const mode = placeMode(args.form);
const catalog = readJson(args.dir, '資料の一覧.json');
const viewpoints = readJson(args.dir, '観点と資料の場所.json').filter((viewpoint) => viewpoint.scope === '対象');
const excluded = new Set(readJson(args.dir, '除いた資料.json').map((entry) => nfc(entry.file)));
const basicOf = (viewpoint) => (viewpoint.basic || []).filter((entry) => entry.readable !== false);
const chosen = mode === 'specified'
  ? catalog.filter((entry) => entry.side === '基本設計' && entry.readable === true).map((entry) => nfc(entry.file))
  : viewpoints.flatMap((viewpoint) => basicOf(viewpoint).map((entry) => nfc(entry.file)));
const targets = [...new Set(chosen)].filter((file) => !excluded.has(file)).sort();
const linesOf = new Map();
for (const file of targets) {
  const full = path.resolve(args.repo, file);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) fail('基本設計の資料がない: ' + file);
  linesOf.set(file, textLines(full));
}
const covers = [];
for (const viewpoint of viewpoints) {
  for (const entry of basicOf(viewpoint)) {
    const file = nfc(entry.file);
    if (!linesOf.has(file)) continue;
    if (normalize(entry.heading) === '' && linesOf.get(file).some((line) => headingOf(line))) fail('観点 ' + viewpoint.id + ' の ' + entry.file + ' の見出しが空で、ファイルは見出しを持つ');
    const found = ranges(linesOf.get(file), normalize(entry.heading));
    if (!found.length) fail('観点 ' + viewpoint.id + ' の見出し「' + entry.heading + '」が ' + entry.file + ' にない');
    for (const [start, end] of found) covers.push({ id: String(viewpoint.id), file: file, start: start, end: end });
  }
}
const order = new Map(viewpoints.map((viewpoint, index) => [String(viewpoint.id), index]));
const records = [];
for (const file of targets) {
  const lines = linesOf.get(file);
  const ext = path.extname(file).toLowerCase();
  const parts = LINE_FILES.includes(ext) || ROW_FILES.includes(ext) ? splitLines(lines, ext) : splitMarkdown(lines);
  for (const [start, end] of parts) {
    const ids = [...new Set(covers.filter((cover) => cover.file === file && cover.start <= start && start <= cover.end).map((cover) => cover.id))].sort((a, b) => order.get(a) - order.get(b));
    const first = lines.slice(start - 1, end).find((line) => line.trim() !== '').trim();
    records.push({ id: 'r' + (records.length + 1), viewpoint: ids[0] || '', viewpoints: ids, file: file, start: start, end: end, phrase: first.slice(0, 60) });
  }
}
const none = records.filter((record) => record.viewpoints.length === 0).length;
if (!args.check) fs.writeFileSync(path.join(args.dir, '記載の場所.json'), JSON.stringify(records, null, 2) + '\n');
process.stdout.write((args.check ? '確かめた: ' : '書いた: ') + '基本設計の資料 ' + targets.length + ' 本、記載 ' + records.length + ' 件(観点なし ' + none + ' 件)\n');
