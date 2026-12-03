#!/usr/bin/env node
// リポジトリのフォルダの一覧か、資料の置き場の資料の一覧を、全文を読まずに 1 回で読める大きさのファイルに書く。資料の一覧では、別の機能の文書を文字で見分けて除く。
// 使い方: node list-headings.js --folders --repo <リポジトリのフォルダ> --out-dir <一時フォルダ>
// 使い方: node list-headings.js --files --repo <リポジトリのフォルダ> --form <形のファイル> --feature <機能の名前> --out-dir <一時フォルダ>
// 終了コード: 0 正常、2 呼び出しの誤り
'use strict';
const fs = require('fs');
const path = require('path');

const TEXT = ['.md', '.txt', '.html', '.csv', '.tsv', '.adoc', '.rst', '.xml', '.json', '.yaml', '.yml'];
const SIDES = ['基本設計', '詳細設計', '共通'];
const ROWS = 100;
const FEATURE_DOC = /(画面|機能|処理|帳票|バッチ|API|基本設計|詳細設計|外部設計|内部設計|設計書|仕様書|仕様)$/;
const COMMON = /(共通|一覧|ルール|規約|標準|定義|用語|全体|索引|目次)/;
const OTHER = '別の機能の文書';

function fail(message) {
  process.stderr.write(message + '\n');
  process.exit(2);
}

function readArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--folders' || argv[i] === '--files') args.mode = argv[i].slice(2);
    else { args[argv[i].replace(/^--/, '')] = argv[i + 1]; i += 1; }
  }
  return args;
}

function nfc(text) {
  return String(text == null ? '' : text).normalize('NFC');
}

function secret(name) {
  const lower = name.toLowerCase();
  return lower.startsWith('.env') || ['.pem', '.key', '.p12', '.pfx'].includes(path.extname(lower)) || lower.startsWith('id_rsa') || lower.startsWith('id_ed25519') || lower.includes('credential');
}

function walk(root, full, found) {
  for (const entry of fs.readdirSync(full, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    const child = path.join(full, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '.git' || entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      walk(root, child, found);
    } else if (entry.isFile() && !secret(entry.name)) found.push(path.relative(root, child).split(path.sep).join('/'));
  }
  return found;
}

function textLines(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function heading(file, lines) {
  const ext = path.extname(file).toLowerCase();
  for (const line of lines) {
    if ((ext === '.md' || ext === '.rst' || ext === '.txt') && /^#{1,6}\s+\S/.test(line)) return line.replace(/^#{1,6}\s+/, '').trim();
    if (ext === '.adoc' && /^={1,6}\s+\S/.test(line)) return line.replace(/^={1,6}\s+/, '').trim();
    const html = line.match(/<h[1-6][^>]*>(.*?)<\/h[1-6]>/i);
    if (ext === '.html' && html) return html[1].replace(/<[^>]*>/g, '').trim();
  }
  return '';
}

function summary(lines) {
  const line = lines.find((text) => text.trim() !== '' && !/^\s*(#{1,6}|={1,6})\s/.test(text) && !/^\s*\|?\s*:?-{3,}/.test(text) && !/^\s*<\/?h[1-6]/i.test(text) && !/^\s*---\s*$/.test(text));
  return line ? line.trim().slice(0, 100) : '';
}

function otherFeature(entry) {
  return !entry.named && entry.readable && entry.side !== '共通' && !entry.feature && FEATURE_DOC.test(nfc(entry.heading)) && !COMMON.test(nfc(entry.heading));
}

function cell(text) {
  return String(text).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function writeChunks(outDir, prefix, head, rows) {
  const files = [];
  for (let i = 0; i === 0 || i < rows.length; i += ROWS) {
    const name = prefix + '-' + String(files.length + 1).padStart(3, '0') + '.md';
    fs.writeFileSync(path.join(outDir, name), head.concat(rows.slice(i, i + ROWS)).join('\n') + '\n');
    files.push(name);
  }
  return files;
}

function placements(form) {
  const rows = [];
  let inside = false;
  for (const line of fs.readFileSync(form, 'utf8').split(/\r?\n/)) {
    if (/^## /.test(line)) { inside = line.trim() === '## 資料の置き場'; continue; }
    if (!inside || !line.startsWith('|') || /^\|\s*-/.test(line) || /^\|\s*フォルダ/.test(line)) continue;
    const cells = line.slice(1, line.endsWith('|') ? -1 : undefined).split('|').map((text) => text.trim());
    rows.push({ place: cells[0].replace(/^\.\//, '').replace(/\/$/, ''), side: cells[1] });
  }
  return rows;
}

const args = readArgs(process.argv.slice(2));
if (!args.mode || !args.repo || !args['out-dir'] || (args.mode === 'files' && (!args.form || !args.feature))) fail('使い方: node list-headings.js --folders --repo <フォルダ> --out-dir <フォルダ> か、node list-headings.js --files --repo <フォルダ> --form <形のファイル> --feature <機能の名前> --out-dir <フォルダ>');
const repo = path.resolve(args.repo);
if (!fs.existsSync(repo) || !fs.statSync(repo).isDirectory()) fail('リポジトリのフォルダがない: ' + args.repo);
const outDir = args['out-dir'];
if (!fs.existsSync(outDir) || !fs.statSync(outDir).isDirectory()) fail('書く先のフォルダがない: ' + outDir);
if (args.mode === 'folders') {
  const byFolder = new Map();
  for (const file of walk(repo, repo, []).filter((name) => TEXT.includes(path.extname(name).toLowerCase()))) {
    const folder = path.posix.dirname(file);
    if (!byFolder.has(folder)) byFolder.set(folder, []);
    byFolder.get(folder).push(file);
  }
  const rows = [...byFolder.keys()].sort().map((folder) => {
    const files = byFolder.get(folder);
    const heads = files.slice(0, 3).map((file) => path.posix.basename(file) + ': ' + (heading(file, textLines(path.join(repo, file))) || 'なし'));
    return '| ' + cell(folder) + ' | ' + files.length + ' | ' + cell(heads.join(' / ')) + ' |';
  });
  const written = writeChunks(outDir, 'フォルダの一覧', ['| フォルダ | 文書の数 | 先頭の 3 ファイルの最初の見出し |', '|---|---|---|'], rows);
  process.stdout.write('フォルダ ' + rows.length + ' 件、一覧のファイル ' + written.join('、') + '\n');
} else {
  const entries = [];
  const seen = new Set();
  for (const row of placements(args.form)) {
    if (!SIDES.includes(row.side)) fail('形のファイルの資料の置き場の別が、基本設計、詳細設計、共通のどれでもない: ' + row.place + ' ' + row.side);
    const full = path.resolve(repo, row.place);
    if (!fs.existsSync(full)) fail('形のファイルの資料の置き場がない: ' + row.place);
    const isFile = fs.statSync(full).isFile();
    const files = isFile ? (secret(path.basename(full)) ? [] : [path.relative(repo, full).split(path.sep).join('/')]) : walk(repo, full, []);
    for (const file of files) {
      if (seen.has(file)) continue;
      seen.add(file);
      const readable = TEXT.includes(path.extname(file).toLowerCase());
      const lines = readable ? textLines(path.join(repo, file)) : [];
      const first = readable ? heading(file, lines) : '';
      const about = readable ? summary(lines) : '';
      const feature = [file, first, about].some((text) => nfc(text).includes(nfc(args.feature)));
      const entry = { file: file, side: row.side, readable: readable, named: isFile, lines: readable ? lines.length : null, heading: first, summary: about, feature: feature };
      entries.push(Object.assign(entry, { excluded: otherFeature(entry) ? OTHER : '' }));
    }
  }
  fs.writeFileSync(path.join(outDir, '資料の一覧.json'), JSON.stringify(entries, null, 2) + '\n');
  const dropped = entries.filter((entry) => entry.excluded);
  fs.writeFileSync(path.join(outDir, '除いた資料.json'), JSON.stringify(dropped.map((entry) => ({ file: entry.file, lines: entry.lines, reason: entry.excluded })), null, 2) + '\n');
  const kept = entries.filter((entry) => !entry.excluded);
  const rows = kept.map((entry) => '| ' + cell(entry.file) + ' | ' + entry.side + ' | ' + (entry.readable ? '読める' : '読めない') + ' | ' + (entry.named ? 'はい' : 'いいえ') + ' | ' + (entry.lines == null ? 'なし' : entry.lines) + ' | ' + cell(entry.heading || 'なし') + ' | ' + cell(entry.summary || 'なし') + ' | ' + (entry.feature ? 'はい' : 'いいえ') + ' |');
  const written = writeChunks(outDir, '資料の一覧', ['| パス | 別 | 読めるか | 名指しの指定 | 行の数 | 最初の見出し | 概要 | 機能の名前を持つか |', '|---|---|---|---|---|---|---|---|'], rows);
  const reasons = [...new Set(dropped.map((entry) => entry.excluded))].map((reason) => reason + ' ' + dropped.filter((entry) => entry.excluded === reason).length + ' 件');
  process.stdout.write('資料 ' + entries.length + ' 件、一覧に残した資料 ' + kept.length + ' 件、除いた資料 ' + dropped.length + ' 件(' + (reasons.join('、') || 'なし') + ')、一覧のファイル ' + written.join('、') + '\n');
}
