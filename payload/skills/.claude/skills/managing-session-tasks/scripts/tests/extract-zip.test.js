#!/usr/bin/env node
// 目的: extract-zip.js が、テストの中で組み立てた zip を展開し、決めた終了コードで終わるかを確かめる。
// 引数: なし
// 読むもの: なし
// 書くもの: 一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は失敗あり
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'extract-zip.js');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'extract-zip-test-'));
let failures = 0;

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(items) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const item of items) {
    const name = Buffer.from(item.name, 'utf8');
    const content = Buffer.from(item.content || '', 'utf8');
    const method = item.method === undefined ? 0 : item.method;
    const body = method === 8 ? zlib.deflateRawSync(content) : content;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc32(content), 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, body);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc32(content), 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(content.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += local.length + name.length + body.length;
  }
  const centralSize = centrals.reduce((sum, b) => sum + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(items.length, 8);
  end.writeUInt16LE(items.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

function run(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}

function check(title, ok, detail) {
  if (ok) {
    process.stdout.write('合格: ' + title + '\n');
  } else {
    failures++;
    process.stdout.write('失敗: ' + title + '(' + detail + ')\n');
  }
}

function writeZip(name, items) {
  const file = path.join(base, name);
  fs.writeFileSync(file, buildZip(items));
  return file;
}

try {
  const goodZip = writeZip('good.zip', [
    { name: 'a.txt', content: '無圧縮の中身', method: 0 },
    { name: 'dir/', content: '', method: 0 },
    { name: 'dir/sub/b.txt', content: 'deflate の中身\n'.repeat(20), method: 8 },
    { name: '日本語/記録.jsonl', content: '{"role":"assistant","text":"週報を書いた"}\n', method: 8 },
  ]);
  const out = path.join(base, 'out');
  const good = run([goodZip, out]);
  check('正しい zip の終了コードが 0', good.status === 0, 'status=' + good.status + ' ' + good.stderr);
  const read = (p) => (fs.existsSync(path.join(out, p)) ? fs.readFileSync(path.join(out, p), 'utf8') : null);
  check('無圧縮の項目の中身が一致する', read('a.txt') === '無圧縮の中身', String(read('a.txt')));
  check('deflate の項目の中身が一致する', read('dir/sub/b.txt') === 'deflate の中身\n'.repeat(20), 'dir/sub/b.txt');
  check('日本語の名前の項目の中身が一致する', read('日本語/記録.jsonl') === '{"role":"assistant","text":"週報を書いた"}\n', '日本語/記録.jsonl');
  check('フォルダの項目がフォルダになる', fs.existsSync(path.join(out, 'dir')) && fs.statSync(path.join(out, 'dir')).isDirectory(), 'dir');
  const written = good.stdout.split('\n').filter((l) => l.startsWith('書いた: '));
  check('標準出力の「書いた:」の行が 3 行', written.length === 3, good.stdout);

  const slipZip = writeZip('slip.zip', [{ name: '../evil.txt', content: '外', method: 0 }]);
  const slip = run([slipZip, path.join(base, 'slip-out')]);
  check('展開先の外を指す項目で終了コードが 1', slip.status === 1 && slip.stderr.startsWith('失敗: '), 'status=' + slip.status);
  check('展開先の外にファイルを書かない', !fs.existsSync(path.join(base, 'evil.txt')), 'evil.txt');

  const absZip = writeZip('abs.zip', [{ name: '/abs.txt', content: '外', method: 0 }]);
  const abs = run([absZip, path.join(base, 'abs-out')]);
  check('絶対パスの項目で終了コードが 1', abs.status === 1, 'status=' + abs.status);

  const notZip = path.join(base, 'not.zip');
  fs.writeFileSync(notZip, 'これは zip でない');
  const bad = run([notZip, path.join(base, 'bad-out')]);
  check('zip でないファイルで終了コードが 1', bad.status === 1 && bad.stderr.startsWith('失敗: '), 'status=' + bad.status);

  const methodZip = writeZip('method.zip', [{ name: 'c.txt', content: 'x', method: 12 }]);
  const method = run([methodZip, path.join(base, 'method-out')]);
  check('方式 0 と 8 以外の項目で終了コードが 1', method.status === 1 && method.stderr.startsWith('失敗: '), 'status=' + method.status);

  check('引数が 0 個で終了コードが 2', run([]).status === 2, 'status');
  check('引数が 1 個で終了コードが 2', run([goodZip]).status === 2, 'status');
  check('引数が 3 個で終了コードが 2', run([goodZip, out, 'x']).status === 2, 'status');
} finally {
  fs.rmSync(base, { recursive: true, force: true });
}

process.exit(failures === 0 ? 0 : 1);
