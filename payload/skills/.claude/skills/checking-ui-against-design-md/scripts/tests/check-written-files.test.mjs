#!/usr/bin/env node
// 目的: check-written-files.mjs が、スクリプトが最終の置き場に書いた一覧のファイル(json、md、html)を確かめ、書く先のファイルがないこと、md のリンク先がないことを終了コード 1 にし(バッククォートの中の文字はリンクにしない)、textlint か禁止語の辞書がない環境では、禁止語の確かめを飛ばしたことと理由を標準出力に出し、書いたあとの確かめ.json に残して終了コード 0 で続け、禁止語があるときは終了コード 1 にすることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-written-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { brokenLinks, checkFiles, main } from '../check-written-files.mjs';

const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-written-files-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
let n = 0;
// 一時フォルダと、結果のフォルダの 3 つのファイルを作る
function make(md = '# 指摘の一覧\n\n本文\n') {
  const root = path.join(dir, `c${++n}`);
  const tmp = path.join(root, 'tmp');
  const res = path.join(root, 'res');
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(res, { recursive: true });
  fs.writeFileSync(path.join(tmp, '確定した入力.json'), JSON.stringify({ 調べ直しか: '最初の照合', 結果のフォルダ: res, 書く先のフォルダ: res }));
  for (const [e, t] of [['json', '{}'], ['md', md], ['html', '<!doctype html>']]) fs.writeFileSync(path.join(res, `指摘の一覧.${e}`), t);
  return { tmp, res };
}
// 標準出力と終了コードを集めて main を呼ぶ
const call = (tmp, env) => {
  const out = [];
  const err = [];
  const so = process.stdout.write.bind(process.stdout);
  const se = process.stderr.write.bind(process.stderr);
  process.stdout.write = (t) => { out.push(t); return true; };
  process.stderr.write = (t) => { err.push(t); return true; };
  try { return { code: main([tmp], env), stdout: out.join(''), stderr: err.join('') }; } finally { process.stdout.write = so; process.stderr.write = se; }
};
const NO_TEXTLINT = { TEXTLINT_JS: '/ない/textlint.js', TEXTLINT_DIR: path.join(dir, 'ない') };

test('textlint がない環境では、禁止語の確かめを飛ばしたことと理由を標準出力に出し、書いたあとの確かめ.json に残して終了コード 0', () => {
  const c = make();
  const r = call(c.tmp, NO_TEXTLINT);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /^禁止語の確かめ: 飛ばした\(textlint が .*textlint\.js にない\)\n確かめた: 3 ファイル\n$/);
  const saved = JSON.parse(fs.readFileSync(path.join(c.tmp, '書いたあとの確かめ.json'), 'utf8'));
  assert.equal(saved.禁止語の確かめ, '飛ばした');
  assert.match(saved.理由, /textlint が/);
});

test('辞書がない環境でも、禁止語の確かめを飛ばした理由を出す', () => {
  const c = make();
  const fake = path.join(dir, 'fake-textlint.js');
  fs.writeFileSync(fake, 'process.exit(0)');
  const r = call(c.tmp, { TEXTLINT_JS: fake, TEXTLINT_DIR: path.join(dir, 'ない') });
  assert.match(r.stdout, /^禁止語の確かめ: 飛ばした\(禁止語の辞書 .*ai-words-dict\.json か .*\.textlintrc\.json がない\)\n/);
});

test('textlint と辞書があるときは、禁止語がなければ合格(行を出さない)、あれば終了コード 1', () => {
  const textlintDir = path.join(dir, 'textlint');
  fs.mkdirSync(textlintDir, { recursive: true });
  fs.writeFileSync(path.join(textlintDir, '.textlintrc.json'), '{}');
  fs.writeFileSync(path.join(textlintDir, 'ai-words-dict.json'), '{}');
  const ok = path.join(dir, 'textlint-ok.js');
  const ng = path.join(dir, 'textlint-ng.js');
  fs.writeFileSync(ok, 'process.exit(0)');
  fs.writeFileSync(ng, "console.log('禁止語: 全て'); process.exit(1)");
  const c = make();
  const pass = call(c.tmp, { TEXTLINT_JS: ok, TEXTLINT_DIR: textlintDir });
  assert.equal(pass.code, 0, pass.stderr);
  assert.ok(!pass.stdout.includes('禁止語の確かめ: 飛ばした'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(c.tmp, '書いたあとの確かめ.json'), 'utf8')).禁止語の確かめ, '合格');
  const fail = call(c.tmp, { TEXTLINT_JS: ng, TEXTLINT_DIR: textlintDir });
  assert.equal(fail.code, 1);
  assert.match(fail.stderr, /^理由: .*checkBannedWords/);
});

test('md のリンク先がないときと、書く先のファイルがないときは終了コード 1。バッククォートの中のリンクの形は、リンクにしない', () => {
  const bad = make('[a](ない.md)\n');
  const r = call(bad.tmp, NO_TEXTLINT);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /checkLinks.*ない\.md/);
  assert.deepEqual(brokenLinks('`a[0](b)` と ``x[1](y)``\n', path.join(dir, 'x.md')), []);
  assert.deepEqual(brokenLinks('[ok](https://example.com) [ok2](#h) [ng](z.md)\n', path.join(dir, 'x.md')), ['z.md']);
  const missing = make();
  fs.rmSync(path.join(missing.res, '指摘の一覧.html'));
  const m = call(missing.tmp, NO_TEXTLINT);
  assert.equal(m.code, 1);
  assert.match(m.stderr, /書く先のファイルがある.*ファイルがない/);
  assert.deepEqual(checkFiles([path.join(dir, 'ない.json')], NO_TEXTLINT).problems.length, 1);
});

test('引数がないときと確定した入力がないときは、終了コード 2 と標準エラーの 2 行', () => {
  for (const a of [[], [path.join(dir, '空')]]) {
    const err = [];
    const se = process.stderr.write.bind(process.stderr);
    process.stderr.write = (t) => { err.push(t); return true; };
    let code;
    try { code = main(a, NO_TEXTLINT); } finally { process.stderr.write = se; }
    assert.equal(code, 2);
    assert.match(err.join(''), /^理由: [^\n]+\nユーザーが次にすること: [^\n]+\n$/);
  }
});
