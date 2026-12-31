#!/usr/bin/env node
// 目的: site.mjs の place が、設定ファイル 6 本と Hugo のビルドのロックのほかを 1 字も変えずに写し、中身が同じファイルを書かず、--yes がないときは上書きせずに 4 と一覧を出し、書けないときに 5 で終わるかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'place-site-'));
const run = (args, file = script) => spawnSync(process.execPath, [file, 'place', ...args], { encoding: 'utf8' });
try {
  const draft = path.join(tmp, 'draft');
  const out = path.join(tmp, 'out');
  const files = { 'hugo.toml': 'x', 'layouts/partials/heading.html': '', 'content/_index.md': '\uFEFF# 流れ\r\n', 'public/index.html': '<p>x</p>', '.hugo_build.lock': '' };
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(draft, rel)), { recursive: true });
    fs.writeFileSync(path.join(draft, rel), text);
  }
  const r = run([draft, out]);
  assert.equal(r.status, 0, r.stderr);
  for (const rel of ['content/_index.md', 'public/index.html']) assert.ok(fs.readFileSync(path.join(out, rel)).equals(fs.readFileSync(path.join(draft, rel))), `${rel} を 1 字も変えずに写す`);
  for (const rel of ['hugo.toml', 'layouts/partials/heading.html', '.hugo_build.lock']) assert.ok(!fs.existsSync(path.join(out, rel)), `${rel} は、ファイルを書くツールで書くので写さない`);
  // 中身が同じファイルは、更新日時も変わらない。
  const page = path.join(out, 'public/index.html');
  fs.utimesSync(page, 1000, 1000);
  fs.writeFileSync(path.join(out, 'content/_index.md'), '前の版');
  fs.writeFileSync(path.join(draft, 'public/new.js'), 'x');
  const ask = run([draft, out]);
  assert.equal(ask.status, 4, ask.stderr);
  // スクリプトは、どの OS でも「/」区切りの相対パスを出すので、期待する値も同じ形にそろえる。
  assert.equal(ask.stdout, `${path.relative(process.cwd(), path.join(out, 'content/_index.md')).split(path.sep).join('/')}\n`);
  assert.equal(fs.readFileSync(path.join(out, 'content/_index.md'), 'utf8'), '前の版', '許可がなければ上書きしない');
  assert.ok(!fs.existsSync(path.join(out, 'public/new.js')), '終了コード 4 のときは、どこにも書かない');
  assert.equal(run([draft, out, '--yes']).status, 0);
  assert.equal(run([draft, out]).status, 3, '写すファイルがすべて同じ中身なら 3');
  assert.ok(fs.existsSync(path.join(out, 'public/new.js')));
  assert.equal(fs.statSync(page).mtimeMs, 1000 * 1000, '中身が同じファイルを書かない');
  assert.equal(fs.readFileSync(path.join(out, 'content/_index.md'), 'utf8'), files['content/_index.md'], '中身が違うファイルを書く');
  const bad = run([draft, page]);
  assert.equal(bad.status, 5);
  assert.ok(bad.stderr.includes(`理由: ${page} に変換のフォルダの中身を書けない。`) && bad.stderr.includes('ユーザーが次にすること: '), bad.stderr);
  assert.equal(run([draft]).status, 2);
  assert.equal(run([draft, out, '--no']).status, 2);
  // シンボリックリンクを通ったパスで実行しても、写さずに終わらない。
  fs.symlinkSync(path.dirname(script), path.join(tmp, 'link'), 'junction');
  assert.equal(run([draft, page], path.join(tmp, 'link', 'site.mjs')).status, 5, 'リンク越しでも動く');
  console.log('place-site.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
