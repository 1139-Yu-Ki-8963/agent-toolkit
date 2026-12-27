#!/usr/bin/env node
// 目的: 書き出した記録の zip を、展開先のフォルダに展開する。
// 引数: "<zip のパス>" "<展開先のフォルダのパス>"
// 読むもの: <zip のパス>
// 書くもの: <展開先のフォルダのパス> の下の、展開したファイル
// 終了コード: 0 は展開できた。1 は zip でないか読めないか、展開先の外を指す項目がある。2 は引数の数の誤り
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function fail(message) {
  process.stderr.write('失敗: ' + message + '\n');
  process.exit(1);
}

function findEnd(buf) {
  const last = Math.max(0, buf.length - 22 - 65535);
  for (let i = buf.length - 22; i >= last; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) return i;
  }
  return -1;
}

function readEntries(buf, end) {
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const entries = [];
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) fail('中央ディレクトリを読めない');
    const nameLength = buf.readUInt16LE(p + 28);
    entries.push({
      method: buf.readUInt16LE(p + 10),
      size: buf.readUInt32LE(p + 20),
      local: buf.readUInt32LE(p + 42),
      name: buf.toString('utf8', p + 46, p + 46 + nameLength),
    });
    p += 46 + nameLength + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return entries;
}

function checkEntries(entries, outDir) {
  for (const e of entries) {
    if (e.method !== 0 && e.method !== 8) fail('方式 ' + e.method + ' の項目がある(' + e.name + ')');
    const target = path.resolve(outDir, e.name);
    const inside = target === outDir || target.startsWith(outDir + path.sep);
    if (path.isAbsolute(e.name) || !inside) fail('展開先の外を指す項目がある(' + e.name + ')');
  }
}

function writeEntry(buf, e, outDir) {
  const target = path.resolve(outDir, e.name);
  if (e.name.endsWith('/')) {
    fs.mkdirSync(target, { recursive: true });
    return;
  }
  if (buf.readUInt32LE(e.local) !== 0x04034b50) fail('ローカルヘッダを読めない(' + e.name + ')');
  const start = e.local + 30 + buf.readUInt16LE(e.local + 26) + buf.readUInt16LE(e.local + 28);
  const raw = buf.subarray(start, start + e.size);
  const data = e.method === 0 ? raw : zlib.inflateRawSync(raw);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, data);
  process.stdout.write('書いた: ' + target + '\n');
}

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 2) {
    process.stderr.write('使い方: extract-zip.js <zip のパス> <展開先のフォルダのパス>\n');
    process.exit(2);
  }
  const buf = fs.readFileSync(args[0]);
  const outDir = path.resolve(args[1]);
  const end = buf.length >= 22 ? findEnd(buf) : -1;
  if (end < 0) fail('zip でない(中央ディレクトリの終わりの記録がない)');
  const entries = readEntries(buf, end);
  checkEntries(entries, outDir);
  fs.mkdirSync(outDir, { recursive: true });
  for (const e of entries) writeEntry(buf, e, outDir);
}

try {
  main();
} catch (err) {
  fail('zip を展開できない(' + err.message + ')');
}
