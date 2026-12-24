#!/usr/bin/env node
// 目的: 返信待ちが増えたことを、macOS の通知で 1 回知らせる(step 11-4)
// 引数: <通知する名前のファイルのパス>
// 読むもの: <通知する名前のファイルのパス>(中身はセッションの名前の文字列の JSON の配列)
// 書くもの: なし(標準出力に、通知の結果の 1 行を出す)
// 終了コード: 0 は通知を出したか macOS でないので出さなかった。1 は名前のファイルを読めないか、中身の形が違うか、osascript が失敗した。2 は引数の数の誤り
'use strict';
const fs = require('fs');
const { execFileSync } = require('child_process');

function fail(message) {
  process.stderr.write('失敗: ' + message + '\n');
  process.exit(1);
}

const args = process.argv.slice(2);
if (args.length !== 1) {
  process.stderr.write('使い方: notify-macos.js <通知する名前のファイルのパス>\n');
  process.exit(2);
}
let titles;
try {
  titles = JSON.parse(fs.readFileSync(args[0], 'utf8'));
} catch (err) {
  fail('名前のファイルを読めない(' + err.message.split('\n')[0] + ')');
}
const ok = Array.isArray(titles) && titles.length > 0 && titles.every((t) => typeof t === 'string');
if (!ok) fail('名前のファイルが、1 つ以上の文字列の JSON の配列でない');
if (process.platform !== 'darwin') {
  process.stdout.write('通知なし: macOS でない\n');
  process.exit(0);
}
const text = titles.map((t) => t.replace(/[\r\n]+/g, ' ')).join('、');
const script = 'display notification ("返信待ちが増えました: " & item 1 of argv) with title "triaging-sessions"';
try {
  execFileSync('osascript', ['-e', 'on run argv', '-e', script, '-e', 'end run', text], { stdio: ['ignore', 'ignore', 'pipe'] });
} catch (err) {
  fail('osascript で通知を出せない(' + err.message.split('\n')[0] + ')');
}
process.stdout.write('通知した: 返信待ちが増えました: ' + text + '\n');
