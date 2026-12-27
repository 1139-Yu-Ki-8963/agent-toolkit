#!/usr/bin/env node
// 目的: 状態「切り出せた」の記載を記載の一覧の順に決まった件数ずつの組に分け、組ごとの判定の委任の指示文を書く。
// 引数: --dir "<一時フォルダ>" --template "<判定の委任.md>" --feature "<機能の名前>" --repo "<リポジトリのフォルダ>" --form "<形のファイル>" --size <組の件数>
// 読むもの: <一時フォルダ> の記載の一覧.json と資料の一覧.json、<判定の委任.md>、<形のファイル>
// 書くもの: <一時フォルダ> の下の、判定の依頼-<番号>.txt と組の一覧.json
// 終了コード: 0 は正常。2 は呼び出しの誤り
'use strict';
const fs = require('fs');
const path = require('path');

function readArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) args[argv[i].replace(/^--/, '')] = argv[i + 1];
  return args;
}

function fail(message) {
  process.stderr.write(message + '\n');
  process.exit(2);
}

function readJson(file) {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(value)) return value;
  } catch (error) {
    fail('JSON を読めない: ' + file);
  }
  fail('JSON が配列でない: ' + file);
}

function blocks(text, heading) {
  const start = text.indexOf('\n' + heading + '\n');
  if (start < 0) fail('雛形に見出し「' + heading + '」がない');
  const rest = text.slice(start + heading.length + 2);
  const next = rest.search(/\n## /);
  const section = next < 0 ? rest : rest.slice(0, next);
  return [...section.matchAll(/````text\n([\s\S]*?)\n````/g)].map((match) => match[1]);
}

function fill(template, values) {
  return template.replace(/<([^<>\n]+)>/g, (whole, name) => (Object.prototype.hasOwnProperty.call(values, name) ? values[name] : whole));
}

const args = readArgs(process.argv.slice(2));
for (const name of ['dir', 'template', 'feature', 'repo', 'form', 'size']) if (!args[name]) fail('使い方: node make-batches.js --dir <フォルダ> --template <md> --feature <名前> --repo <フォルダ> --form <md> --size <数>');
const size = Number(args.size);
if (!Number.isInteger(size) || size < 1) fail('組の件数が 1 以上の整数でない: ' + args.size);
let template;
try {
  template = fs.readFileSync(args.template, 'utf8');
} catch (error) {
  fail('雛形を読めない: ' + args.template);
}
const [instruction, record] = blocks(template, '## 判定の委任の指示文');
if (!instruction || !record) fail('雛形の「判定の委任の指示文」の章に、指示文と記載の塊のコードブロックがない');
const records = readJson(path.join(args.dir, '記載の一覧.json')).filter((item) => item.state === '切り出せた');
const sources = readJson(path.join(args.dir, '資料の一覧.json'));
const detailed = [...new Set(sources.filter((entry) => entry.side === '詳細設計' && entry.readable === true && !entry.excluded).map((entry) => String(entry.file)))].sort();
const detailedList = detailed.length ? detailed.map((file) => '- ' + file).join('\n') : 'なし';
const groups = [];
for (let i = 0; i < records.length; i += size) groups.push(records.slice(i, i + size));
const batches = groups.map((group, index) => {
  const no = String(index + 1).padStart(3, '0');
  const body = group.map((item) => fill(record, {
    '記載の識別の値': String(item.id),
    '基本設計の場所': item.file + ' の ' + item.start + '〜' + item.end + ' 行目',
    '基本設計の原文': String(item.text)
  })).join('\n\n');
  const text = fill(instruction, {
    '機能の名前': args.feature,
    'リポジトリのフォルダ': args.repo,
    '形のファイルのパス': args.form,
    '組の番号': String(index + 1),
    '組の数': String(groups.length),
    '記載の件数': String(group.length),
    '詳細設計の資料の一覧': detailedList,
    '記載の塊の並び': body
  });
  const file = '判定の依頼-' + no + '.txt';
  try {
    fs.writeFileSync(path.join(args.dir, file), text + '\n');
  } catch (error) {
    fail('判定の依頼を書けない: ' + file);
  }
  return { no: no, request: file, ids: group.map((item) => String(item.id)) };
});
try {
  fs.writeFileSync(path.join(args.dir, '組の一覧.json'), JSON.stringify(batches, null, 2) + '\n');
} catch (error) {
  fail('組の一覧.json を書けない');
}
process.stdout.write('組の数: ' + batches.length + '\n');
process.stdout.write('詳細設計の資料: ' + detailed.length + ' 件\n');
for (const batch of batches) process.stdout.write(batch.request + '\n');
