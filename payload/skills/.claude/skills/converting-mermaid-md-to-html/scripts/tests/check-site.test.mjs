#!/usr/bin/env node
// 目的: site.mjs の check が、正しい変換のフォルダで 0 と確かめの値を返し、md のコピー、設定ファイル、テーマ、HTML の外れごとに 1 と、外れに合う直し方を出し、md のコピーのリンク先と禁止語の外れでは 0 のまま件数を出すかを確かめる
// 引数: なし
// 読むもの: assets/ の hugo.toml、theme-sekkei.css、start.html、custom-header.html
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyMarkdown, createFolders, writeSettings } from '../site.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-site-'));
const run = (args, file = script, env = {}) => spawnSync(process.execPath, [file, 'check', ...args], { encoding: 'utf8', env: { ...process.env, TEXTLINT_JS: '', TEXTLINT_DIR: '', ...env } });
try {
  const md = path.join(tmp, 'flow.md');
  const out = path.join(tmp, 'out');
  const draft = path.join(tmp, 'draft');
  const at = (rel) => path.join(out, rel);
  // 外れを 1 つだけ持つフォルダを毎回作り直し、ほかの外れが混ざらないようにする。
  const make = (text = '# 流れ\n') => {
    for (const d of [out, draft]) fs.rmSync(d, { recursive: true, force: true });
    fs.writeFileSync(md, text);
    createFolders(draft);
    writeSettings(draft, '流れ');
    copyMarkdown(md, draft);
    fs.mkdirSync(path.join(draft, 'themes/hugo-theme-relearn'));
    fs.writeFileSync(path.join(draft, 'themes/hugo-theme-relearn/theme.toml'), '');
    fs.mkdirSync(path.join(draft, 'public'));
    fs.writeFileSync(path.join(draft, 'public/index.html'), '<p>x</p>');
    fs.cpSync(draft, out, { recursive: true });
  };
  make();
  const ok = run([md, draft, out]);
  assert.equal(ok.status, 0, ok.stderr);
  // スクリプトは、どの OS でも「/」区切りの相対パスを出すので、期待する値も同じ形にそろえる。
  assert.deepEqual(JSON.parse(ok.stdout), { 確かめたファイル: path.relative(process.cwd(), at('content/_index.md')).split(path.sep).join('/'), ファイルがないリンク先: '0 件', 禁止語: '確かめていない(辞書か textlint がない)' });
  assert.ok(ok.stderr.includes('検査を飛ばした: 禁止語'));
  const cases = [
    [() => fs.appendFileSync(at('content/_index.md'), 'x'), '_index.md が ', '実行の間に md を書き換えていないか'],
    [() => fs.rmSync(md), `${md} を読めない`, `${md} があるか`],
    [() => fs.writeFileSync(at('layouts/partials/heading.html'), '\n'), 'heading.html が、作った中身と同じでない', `${out} の中身を確かめて消してから`],
    [() => fs.rmSync(at('hugo.toml')), 'hugo.toml が、作った中身と同じでない', `${out} の中身を確かめて消してから`],
    [() => fs.rmSync(at('themes/hugo-theme-relearn/theme.toml')), 'theme.toml がない', 'github.com に接続できるか'],
    [() => fs.writeFileSync(at('themes/hugo-theme-relearn/CLAUDE.md'), ''), '除くはずの', `${out} の中身を確かめて消してから`],
    [() => fs.writeFileSync(at('public/index.html'), ''), 'index.html がないか、空である', 'md 側を直し'],
    [() => fs.rmSync(at('public/index.html')), 'index.html がないか、空である', 'md 側を直し'],
  ];
  for (const [breakIt, reason, next] of cases) {
    make();
    breakIt();
    const r = run([md, draft, out]);
    assert.equal(r.status, 1, reason);
    const [first, second] = r.stderr.split('\n');
    assert.ok(first.startsWith('理由: ') && first.includes(reason), r.stderr);
    assert.ok(second.startsWith('ユーザーが次にすること: ') && second.includes(next), r.stderr);
  }
  make();
  writeSettings(out, '別の題名');
  assert.equal(run([md, draft, out]).status, 1, '題名が違う設定を見つける');
  // md のコピーの外れは、終了コードを変えずに件数で出す。コピーのフォルダにない相対パスだけを数える。
  make('# 流れ\n[a](a%20b.png) [b](https://example.com/x) [c](#d) [e](/f) [g](_index.md#h) [i](%zz.md)\n');
  const links = run([md, draft, out]);
  assert.equal(links.status, 0, links.stderr);
  assert.equal(JSON.parse(links.stdout).ファイルがないリンク先, '2 件(a%20b.png、%zz.md)');
  // 禁止語は、偽の textlint が返す JSON の件数を出す。結果を読めないときは、確かめていないとする。
  const lint = path.join(tmp, 'lint');
  fs.mkdirSync(lint);
  for (const f of ['.textlintrc.json', 'ai-words-dict.json']) fs.writeFileSync(path.join(lint, f), '{}');
  const words = (body) => {
    fs.writeFileSync(path.join(lint, 'textlint.cjs'), body);
    return run([md, draft, out], script, { TEXTLINT_JS: path.join(lint, 'textlint.cjs'), TEXTLINT_DIR: lint });
  };
  const two = words("console.log(JSON.stringify([{messages:[1,2]}]));process.exitCode=1");
  assert.equal(two.status, 0);
  assert.equal(JSON.parse(two.stdout).禁止語, '2 件');
  const broken = words('console.error("設定を読めない");process.exitCode=2');
  assert.equal(broken.status, 0);
  assert.equal(JSON.parse(broken.stdout).禁止語, '確かめていない(textlint が結果を返さなかった)');
  assert.ok(broken.stderr.includes('検査を飛ばした: 禁止語(textlint が結果を返さなかった)。') && broken.stderr.includes('設定を読めない'), broken.stderr);
  // 偽の textlint が、受け取った --rulesdir の次の値を指摘の数で返す。辞書が banned-words.sql のときだけ、そのフォルダを渡す。
  const echo = `const i = process.argv.indexOf('--rulesdir'); console.log(JSON.stringify([{ messages: i < 0 ? [] : process.argv[i + 1] === ${JSON.stringify(lint)} ? [1, 2, 3] : [1] }]))`;
  assert.equal(JSON.parse(words(echo).stdout).禁止語, '0 件', 'ai-words-dict.json の辞書では --rulesdir を渡さない');
  fs.renameSync(path.join(lint, 'ai-words-dict.json'), path.join(lint, 'banned-words.sql'));
  assert.equal(JSON.parse(words(echo).stdout).禁止語, '3 件', 'banned-words.sql の辞書では --rulesdir を渡す');
  fs.rmSync(path.join(lint, 'banned-words.sql'));
  assert.equal(JSON.parse(words(echo).stdout).禁止語, '確かめていない(辞書か textlint がない)');
  const gone = run([md, path.join(tmp, 'none'), out]);
  assert.equal(gone.status, 5);
  assert.ok(gone.stderr.includes('理由: 変換の下書きか出力先のフォルダを読めない。') && gone.stderr.includes('ユーザーが次にすること: '), gone.stderr);
  assert.equal(run([md, out]).status, 2);
  // シンボリックリンクを通ったパスで実行しても、確かめが素通りしない。
  fs.symlinkSync(path.dirname(script), path.join(tmp, 'link'), 'junction');
  fs.rmSync(at('hugo.toml'));
  assert.equal(run([md, draft, out], path.join(tmp, 'link', 'site.mjs')).status, 1, 'リンク越しでも動く');
  console.log('check-site.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
