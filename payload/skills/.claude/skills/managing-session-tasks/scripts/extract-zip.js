#!/usr/bin/env node
// 目的: 書き出した記録の zip を、展開先のフォルダに展開する。
// 引数: "<zip のパス>" "<展開先のフォルダのパス>"
// 読むもの: <zip のパス>、同じフォルダの 決まり/展開の外れ.sql(項目の外れを決める決まり)
// 書くもの: <展開先のフォルダのパス> の下の、展開したファイル
// 終了コード: 0 は展開できた。1 は zip でないか読めないか、展開先の外を指す項目がある。2 は引数の数の誤り
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
require('../../共通/scripts/スキル.js').needSql(); // require() で ESM を読めない版の Node.js では、理由を出して止まる
const { judgeSync } = require('../../共通/scripts/shared/確かめる.mjs');

function fail(message, code = 1) {
  process.stderr.write('失敗: ' + message + '\n');
  process.exit(code);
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
    // 記録が zip の終わりをはみ出すと読めないので、そこで打ち切る。合否は 決まり/展開の外れ.sql が印で決める
    if (p + 46 > buf.length) { entries.push({ sign: null, method: 0, name: '' }); break; }
    const nameLength = buf.readUInt16LE(p + 28);
    entries.push({
      sign: buf.readUInt32LE(p),
      method: buf.readUInt16LE(p + 10),
      size: buf.readUInt32LE(p + 20),
      local: buf.readUInt32LE(p + 42),
      name: buf.toString('utf8', p + 46, p + 46 + nameLength),
    });
    p += 46 + nameLength + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return entries;
}

// zip の形と項目の外れは 決まり/展開の外れ.sql が決める。名前に NUL の字があっても字が切れないように、道と名前は hex で渡す
// ローカルヘッダの印の外れは、書いている途中のその項目で止めるので、項目の番号ごとの文にして返す
function checkEntries(buf, end, entries, outDir) {
  const hex = (s) => Buffer.from(s, 'utf8').toString('hex');
  // ローカルヘッダの印か、読めないとき(zip の外を指す)は誤りの文。フォルダの項目は読まない
  const local = (e) => {
    if (e.sign === null || e.name.endsWith('/')) return {};
    try { return { ローカル: buf.readUInt32LE(e.local) }; } catch (err) { return { 誤り: hex(err.message) }; }
  };
  const 並び = entries.map((e) => ({ 印: e.sign, ...local(e), 方式: e.method, 名: hex(e.name), 絶対: path.isAbsolute(e.name), 行き先: hex(path.resolve(outDir, e.name)) }));
  const { 外れ, ローカル外れ } = judgeSync({ rules: path.join(__dirname, '決まり/展開の外れ.sql'), inputs: { 項目: { 中身: { 終わり: end, 先: hex(outDir), 先の下: hex(outDir + path.sep), 並び } } } }).出す物;
  const text = (h) => Buffer.from(h, 'hex').toString('utf8');
  if (外れ.length > 0) fail(text(外れ[0]));
  return new Map(ローカル外れ.map(([i, h, 終了]) => [i, { 文: text(h), 終了 }]));
}

function writeEntry(buf, e, outDir, broken) {
  const target = path.resolve(outDir, e.name);
  if (e.name.endsWith('/')) {
    fs.mkdirSync(target, { recursive: true });
    return;
  }
  if (broken !== undefined) fail(broken.文, broken.終了);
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
  const entries = end < 0 ? [] : readEntries(buf, end);
  const broken = checkEntries(buf, end, entries, outDir);
  fs.mkdirSync(outDir, { recursive: true });
  entries.forEach((e, i) => writeEntry(buf, e, outDir, broken.get(i)));
}

try {
  main();
} catch (err) {
  fail('zip を展開できない(' + err.message + ')');
}
