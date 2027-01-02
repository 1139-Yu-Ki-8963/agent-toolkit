#!/usr/bin/env node
// 目的: 決まり 決まり/まとめ.sql/check-written-files.sql が、書いたファイルの有無、.md のリンク先の有無、禁止語(textlint がある環境とない環境)を確かめ、合わないファイルのパスと検査の名前を標準エラーの「理由: 」の行に出して終了コード 1 で終わることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/まとめ.sql/check-written-files.sql、tool-facts.mjs、shared/書き出す.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const W = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '書き出す.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'test-check-written-files-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const NONE = { TEXTLINT_JS: path.join(D, 'ない.js'), TEXTLINT_DIR: path.join(D, 'ない') };
const run = (args, env = NONE) => spawnSync(process.execPath, [W, '決まり/まとめ.sql/check-written-files.sql', '--事実', 'tool-facts.mjs', ...args.map((a) => `書いた:=${a}`)], { encoding: 'utf8', env: { ...process.env, ...env } });

test('リンク先がある .md と、リンクのない .md は合格し、textlint がないときは禁止語の確かめを飛ばしたことと理由を標準出力の行に出す', () => {
  fs.writeFileSync(path.join(D, 'a.md'), '# 題\n\n[別の文書](b.md#章)と[外](https://example.com/x)と[絶対](/x)と[電話](tel:0000)\n');
  fs.writeFileSync(path.join(D, 'b.md'), '本文\n');
  const r = run([path.join(D, 'a.md')]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.split('\n').slice(0, 2), ['書いたファイルの確かめ: 合格(1 ファイル)', `禁止語の確かめ: 飛ばした(textlint がない(${NONE.TEXTLINT_JS}))`]);
  assert.equal(r.stderr, '');
});

test('リンク先のファイルがない .md は、ファイルのパスと検査の名前を持つ理由の行を出して終了コード 1 で終わる', () => {
  const f = path.join(D, 'c.md');
  fs.writeFileSync(f, '[ない](ない%20ファイル.md)\n');
  const r = run([f]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, new RegExp(`^理由: ${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} の検査「checkLinks」`));
  assert.match(r.stderr, /ユーザーが次にすること: /);
  fs.writeFileSync(path.join(D, 'q.md'), '[x](y.md) [z](#a) [w](http://example.com)');
  assert.match(run([path.join(D, 'q.md')]).stderr, /リンク先のファイルがない: y\.md\)/);
});

test('書く先のファイルがないときは、終了コード 1 で終わる', () => {
  const r = run([path.join(D, 'ない.md')]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /検査「書く先のファイルがある」/);
});

test('textlint と辞書があるときは、textlint の終了コードで禁止語の合否を決める', () => {
  const dir = path.join(D, 'tl');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.textlintrc.json'), '{}\n');
  fs.writeFileSync(path.join(dir, 'ai-words-dict.json'), '{"entries":[]}\n');
  // 偽の textlint: 対象のファイルに「禁止」の語があるときだけ、標準出力に指摘を出して終了コード 1 で終わる。
  const fake = path.join(dir, 'fake-textlint.js');
  fs.writeFileSync(fake, "const t = require('fs').readFileSync(process.argv.at(-1), 'utf8'); if (t.includes('禁止')) { console.log('禁止語がある'); process.exit(1); }\n");
  const env = { TEXTLINT_JS: fake, TEXTLINT_DIR: dir };
  fs.writeFileSync(path.join(D, 'ok.md'), '普通の文\n');
  fs.writeFileSync(path.join(D, 'ng.md'), '禁止の語\n');
  const ok = run([path.join(D, 'ok.md')], env);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout, '書いたファイルの確かめ: 合格(1 ファイル)\n禁止語の確かめ: 通った\n');
  const ng = run([path.join(D, 'ng.md')], env);
  assert.equal(ng.status, 1);
  assert.match(ng.stderr, /検査「checkBannedWords」/);
});

test('禁止語の辞書が banned-words.sql のときだけ、そのフォルダを --rulesdir で渡し、textlint が結果を出さずに終わったときは合格にしない', () => {
  const dir = path.join(D, 'sql');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.textlintrc.json'), '{}\n');
  fs.writeFileSync(path.join(dir, 'banned-words.sql'), '');
  // 偽の textlint: --rulesdir でこのフォルダを受け取ったときだけ、標準出力に指摘を出して終了コード 1 で終わる。
  const fake = path.join(dir, 'fake-textlint.cjs');
  fs.writeFileSync(fake, `const i = process.argv.indexOf('--rulesdir'); if (i > 0 && process.argv[i + 1] === ${JSON.stringify(dir)}) { console.log('規則を読んだ'); process.exit(1); }\n`);
  const env = { TEXTLINT_JS: fake, TEXTLINT_DIR: dir };
  const f = path.join(D, 'sql.md');
  fs.writeFileSync(f, '本文\n');
  const sql = run([f], env);
  assert.equal(sql.status, 1);
  assert.match(sql.stderr, /検査「checkBannedWords」に合わない\(規則を読んだ\)/);
  fs.renameSync(path.join(dir, 'banned-words.sql'), path.join(dir, 'ai-words-dict.json'));
  const json = run([f], env);
  assert.equal(json.status, 0, json.stderr);
  assert.match(json.stdout, /禁止語の確かめ: 通った/);
  fs.writeFileSync(fake, 'process.exit(2);\n');
  const silent = run([f], env);
  assert.equal(silent.status, 1);
  assert.match(silent.stderr, /textlint が結果を出さずに終わった/);
});

test('.md でないファイルは、ファイルの有無だけを確かめる。引数がないときは終了コード 2 で終わる', () => {
  fs.writeFileSync(path.join(D, 'd.html'), '<a href="ない.md">x</a>[x](ない.md)\n');
  const html = run([path.join(D, 'd.html')]);
  assert.equal(html.status, 0);
  assert.match(html.stdout, /禁止語の確かめ: 対象なし\(.md のファイルがない\)/);
  const r = run([]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
});

test('禁止語の確かめを飛ばす理由は、環境変数 TEXTLINT_JS か TEXTLINT_DIR がないとき、辞書がないときも標準出力の行に出す', () => {
  fs.writeFileSync(path.join(D, 'e.md'), '本文\n');
  const noBin = run([path.join(D, 'e.md')], { TEXTLINT_JS: '', TEXTLINT_DIR: D });
  assert.equal(noBin.status, 0);
  assert.match(noBin.stdout, /禁止語の確かめ: 飛ばした\(環境変数 TEXTLINT_JS/);
  const noDir = run([path.join(D, 'e.md')], { TEXTLINT_JS: path.join(D, 'ない.js'), TEXTLINT_DIR: '' });
  assert.equal(noDir.status, 0);
  assert.match(noDir.stdout, /禁止語の確かめ: 飛ばした\(環境変数 TEXTLINT_DIR/);
  const dir = path.join(D, 'nodict');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.textlintrc.json'), '{}\n');
  fs.writeFileSync(path.join(dir, 'fake.js'), '');
  const noDict = run([path.join(D, 'e.md')], { TEXTLINT_JS: path.join(dir, 'fake.js'), TEXTLINT_DIR: dir });
  assert.equal(noDict.status, 0);
  assert.match(noDict.stdout, /禁止語の確かめ: 飛ばした\(禁止語の辞書がない/);
});
