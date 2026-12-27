#!/usr/bin/env node
// 目的: 記載の場所の JSON の 1 件ごとに、ファイルの行の範囲を切り出し、突き合わせる語句が範囲にあるかを確かめる。
// 引数: --base "<リポジトリのフォルダ>" --in "<記載の場所の JSON>" --out "<書く JSON>"
// 読むもの: <記載の場所の JSON>、<リポジトリのフォルダ> の下の、JSON が指すファイル
// 書くもの: <書く JSON>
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

function squash(text) {
  return String(text).replace(/\s+/g, '');
}

function cut(base, place) {
  const result = Object.assign({}, place, { state: '判定できない', reason: '', text: '' });
  const full = path.resolve(base, String(place.file || ''));
  if (!place.file || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
    result.reason = 'ファイル ' + place.file + ' がない';
    return result;
  }
  const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
  const start = Number(place.start);
  const end = Number(place.end);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || end > lines.length) {
    result.reason = '行の範囲 ' + place.start + '〜' + place.end + ' 行目がファイルの外にある';
    return result;
  }
  const text = lines.slice(start - 1, end).join('\n');
  if (!place.phrase || !squash(text).includes(squash(place.phrase))) {
    result.reason = '突き合わせる語句「' + place.phrase + '」が ' + start + '〜' + end + ' 行目にない';
    return result;
  }
  result.state = '切り出せた';
  result.text = text;
  return result;
}

const args = readArgs(process.argv.slice(2));
if (!args.base || !args.in || !args.out) fail('使い方: node cut-source.js --base <フォルダ> --in <JSON> --out <JSON>');
let places;
try {
  places = JSON.parse(fs.readFileSync(args.in, 'utf8'));
} catch (error) {
  fail('場所の JSON を読めない: ' + args.in);
}
if (!Array.isArray(places)) fail('場所の JSON が配列でない: ' + args.in);
const results = places.map((place) => cut(args.base, place));
try {
  fs.writeFileSync(args.out, JSON.stringify(results, null, 2) + '\n');
} catch (error) {
  fail('切り出した JSON を書けない: ' + args.out);
}
