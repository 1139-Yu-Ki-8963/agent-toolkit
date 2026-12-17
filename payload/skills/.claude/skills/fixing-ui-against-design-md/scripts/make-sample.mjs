#!/usr/bin/env node
// 目的: テストの架空の入力で apply-fixes.js を流し、直した画面のファイルと直さないと決めた箇所の一覧の見本を書く(見本を作るコマンド)
// 引数: "<見本のフォルダ>"
// 読むもの: なし(apply-fixes.js を子のプロセスで実行する)
// 書くもの: <見本のフォルダ>/src/pages/login.css、<見本のフォルダ>/ui-check-results/直さないと決めた箇所の一覧.json。環境変数 TMPDIR の下の一時フォルダ(直しの組の json を置き、終わる前に消す)
// 終了コード: 0 は書いた。1 は apply-fixes.js が書けなかった。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fileQuote } from './fingerprint.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const out = process.argv[2];
if (!out || process.argv.length !== 3) {
  console.error('理由: make-sample.mjs の引数が、見本のフォルダ 1 つでない。');
  console.error('ユーザーが次にすること: node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。');
  process.exit(2);
}
// 架空のプロジェクトの画面のファイル。指摘 1 と 3 を直し、指摘 4 を直さないと決めた形にする。
const css = ['.login {', '  color: #999999;', '  border-radius: 2px;', '}', '.login input:focus {', '  outline: none;', '  box-shadow: 0 0 0 2px #1A1A1C;', '}', ''].join('\n');
const screen = path.join(out, 'src', 'pages', 'login.css');
fs.mkdirSync(path.dirname(screen), { recursive: true });
fs.writeFileSync(screen, css);
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fixing-ui-sample-'));
try {
  const edits = path.join(tmp, '直しの組-1.json');
  fs.writeFileSync(edits, JSON.stringify([
    { numbers: [1], kind: 'replace', quote: 'color: #999999;', occurrence: 1, before: 'color: #999999;', after: 'color: #1A1A1C;' },
    { numbers: [3], kind: 'replace', quote: 'border-radius: 2px;', occurrence: 1, before: 'border-radius: 2px;', after: 'border-radius: 8px;' },
  ]));
  const r = spawnSync(process.execPath, [path.join(HERE, 'apply-fixes.js'), screen, edits, '--write'], { encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(`理由: 見本の画面のファイルを apply-fixes.js で書けない(終了コード ${r.status})。`);
    console.error('ユーザーが次にすること: apply-fixes.js のテストを実行して確かめてから、もう一度実行する。');
    process.exit(1);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
const list = path.join(out, 'ui-check-results', '直さないと決めた箇所の一覧.json');
fs.mkdirSync(path.dirname(list), { recursive: true });
// 指紋は、指摘の一覧の指紋と同じ作り方(fingerprint.mjs の fileQuote)で作る。決めた日は、見本が流すたびに同じ中身になるよう、決まった日付にする
fs.writeFileSync(list, JSON.stringify({
  記録: [{ 指摘の番号: 4, ファイル: 'src/pages/login.css', 行: 6, 引用: 'outline: none;', 規則: 'Accessibility-03', 理由: '独自のフォーカスの表示を box-shadow で持つため', 指紋: fileQuote('src/pages/login.css', 'outline: none;'), 決めた日: '2026-12-17' }],
  場所の決まらない記録: [],
}, null, 2) + '\n');
process.exit(0);
