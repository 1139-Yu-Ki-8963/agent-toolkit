#!/usr/bin/env node
// 目的: notify-macos.js を、引数を記録する偽の osascript を PATH の先頭に置いて動かし、本物の通知を出さずに確かめる
// 引数: なし
// 読むもの: scripts/notify-macos.js
// 書くもの: 一時フォルダの中の、偽の osascript、引数の記録、名前のファイル(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'notify-macos.js');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'notify-macos-test-'));
const record = path.join(base, 'args.json');
let failures = 0;

function check(name, ok) {
  process.stdout.write((ok ? '合格: ' : '不合格: ') + name + '\n');
  if (!ok) failures++;
}

function makeFake(exitCode) {
  const fake = path.join(base, 'osascript');
  const body = '#!/usr/bin/env node\n'
    + "require('fs').writeFileSync(" + JSON.stringify(record) + ', JSON.stringify(process.argv.slice(2)));\n'
    + 'process.exit(' + exitCode + ');\n';
  fs.writeFileSync(fake, body);
  fs.chmodSync(fake, 0o755);
}

function names(list) {
  const file = path.join(base, 'names.json');
  fs.writeFileSync(file, JSON.stringify(list));
  return file;
}

function run(args) {
  const env = Object.assign({}, process.env, { PATH: base + path.delimiter + process.env.PATH });
  return spawnSync(process.execPath, [SCRIPT].concat(args), { env, encoding: 'utf8' });
}

try {
  check('引数がないときは終了コード 2', run([]).status === 2);
  const broken = run([names({ title: '価格表' })]);
  check('名前のファイルが配列でないときは終了コード 1', broken.status === 1 && broken.stderr.startsWith('失敗: '));
  if (process.platform === 'darwin') {
    makeFake(0);
    const ok = run([names(['価格表\n修正', 'say "$(date)" の資料'])]);
    const args = JSON.parse(fs.readFileSync(record, 'utf8'));
    check('通知を出したときは終了コード 0', ok.status === 0);
    check('名前は改行を空白にし、読点でつないで 1 つの引数で渡す', args[args.length - 1] === '価格表 修正、say "$(date)" の資料');
    check('osascript に on run argv の形で渡す', args[1] === 'on run argv' && args[5] === 'end run');
    check('標準出力に通知した文を書く', ok.stdout.startsWith('通知した: 返信待ちが増えました: '));
    makeFake(1);
    const ng = run([names(['価格表'])]);
    check('osascript が失敗したときは終了コード 1', ng.status === 1 && ng.stderr.startsWith('失敗: '));
  } else {
    const skip = run([names(['価格表'])]);
    check('macOS でないときは通知を出さずに終了コード 0', skip.status === 0 && skip.stdout.startsWith('通知なし: '));
  }
} finally {
  fs.rmSync(base, { recursive: true, force: true });
}
process.exit(failures === 0 ? 0 : 1);
